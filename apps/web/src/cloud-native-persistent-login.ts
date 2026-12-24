import {
  validateNativeCredentialRecord,
  type NativeCredentialRecord,
  type NativeCloudCredentialStore,
} from "../../../packages/storage/src/native-cloud-credentials";
import type { CloudNativeSession } from "./cloud-native-http";
import { createCloudNativeRefresh } from "./cloud-native-refresh";
import {
  captureCloudNativeLoginConfig,
  exchangeCloudNativeSignIn,
  type CloudNativeLoginConfig,
  type NativeAuthorize,
} from "./cloud-native-grant";
import {
  NATIVE_LOGIN_DEADLINE_MS,
  type NativeAccountController,
  type NativeLoginView,
} from "./cloud-native-login";

export const NATIVE_SIGN_OUT_DEADLINE_MS = 10_000;
export const NATIVE_RESTORE_DEADLINE_MS = 10_000;
type Store = Pick<NativeCloudCredentialStore, "read" | "write">;
type Hint = { sessionId: string; revision: string };
const unavailable = () =>
  Error("Cloud account is unavailable. Your notes remain on this device.");
const fence = (sessionId: string): NativeCredentialRecord =>
  Object.freeze({
    version: 1,
    phase: "signed-out",
    ownerSubject: null,
    sessionId,
    revision: crypto.randomUUID(),
    refreshToken: null,
  });

/** Explicit interactive login or cold restore. Runtime/tier selection remains caller-owned. */
export class CloudNativePersistentLogin implements NativeAccountController {
  private readonly config: CloudNativeLoginConfig;
  private readonly readCredential: Store["read"];
  private readonly writeCredential: Store["write"];
  private readonly renew: ReturnType<typeof createCloudNativeRefresh>;
  private generation = 0;
  private retired = false;
  private attempt: AbortController | null = null;
  private live: {
    controller: AbortController;
    session: CloudNativeSession;
  } | null = null;
  private task: Promise<CloudNativeSession> | null = null;
  private restoreTask: Promise<CloudNativeSession | null> | null = null;
  private logoutTask: Promise<void> | null = null;
  private rejectLogout: (() => void) | null = null;
  private view: NativeLoginView = Object.freeze({ kind: "signed-out" });
  private listeners = new Set<() => void>();
  constructor(
    input: CloudNativeLoginConfig,
    private authorize: NativeAuthorize,
    private fetcher: typeof fetch,
    store: Store,
  ) {
    try {
      this.config = captureCloudNativeLoginConfig(input, authorize, fetcher);
      const { callbackUri: _callback, ...refreshConfig } = this.config;
      this.renew = createCloudNativeRefresh(refreshConfig, fetcher);
      if (
        typeof store?.read !== "function" ||
        typeof store.write !== "function"
      )
        throw unavailable();
      this.readCredential = store.read.bind(store);
      this.writeCredential = store.write.bind(store);
    } catch {
      throw unavailable();
    }
  }
  snapshot = () => this.view;
  current = () =>
    this.live?.session.signal.aborted ? null : (this.live?.session ?? null);
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(view: NativeLoginView) {
    this.view = Object.freeze(view);
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        /* Observers cannot own or approve credential persistence. */
      }
    }
  }
  private stopMemory() {
    this.generation++;
    this.attempt?.abort();
    this.attempt = null;
    this.live?.controller.abort();
    this.live = null;
    this.task = null;
    this.restoreTask = null;
  }
  private async read() {
    const value = await this.readCredential();
    return value === null ? null : validateNativeCredentialRecord(value);
  }
  private async write(expected: string | null, value: NativeCredentialRecord) {
    const result = await this.writeCredential(
      expected,
      validateNativeCredentialRecord(value),
    );
    if (typeof result !== "boolean") throw unavailable();
    return result;
  }
  private async cleanCandidates(candidates: readonly Hint[]) {
    // Let the explicit logout fence win before this attempt's best-effort cleanup.
    // Otherwise both can race on the same revision and unnecessarily refuse logout.
    const logout = this.logoutTask;
    if (logout) await logout.catch(() => {});
    // No absent insert, deletion or read-following retry. Only this attempt's revisions.
    for (const hint of [...candidates].reverse()) {
      try {
        if (await this.write(hint.revision, fence(hint.sessionId))) return;
      } catch {
        /* A late or ambiguous result must never grant an account session. */
      }
    }
  }
  private installSession(
    controller: AbortController,
    generation: number,
    ownerSubject: string,
    sessionId: string,
    credential: string,
    expiresAt: number,
  ): CloudNativeSession {
    const signal = controller.signal;
    let accessToken = credential,
      expired = false;
    signal.addEventListener(
      "abort",
      () => {
        accessToken = "";
      },
      { once: true },
    );
    const session: CloudNativeSession = Object.freeze({
      ownerSubject,
      sessionId,
      signal,
      credential: async (requestSignal: AbortSignal) => {
        requestSignal.throwIfAborted();
        signal.throwIfAborted();
        if (this.retired || generation !== this.generation) throw unavailable();
        if (expired || Date.now() >= expiresAt) {
          if (!expired) {
            expired = true;
            accessToken = "";
            this.publish({ kind: "sign-in-required", ownerSubject });
          }
          throw unavailable();
        }
        return { ownerSubject, sessionId, accessToken };
      },
    });
    this.live = { controller, session };
    return session;
  }
  /** One cold restore, including claim and rotated-credential acknowledgement. No retry. */
  restore = (): Promise<CloudNativeSession | null> => {
    if (this.restoreTask) return this.restoreTask;
    if (
      this.retired ||
      this.task ||
      this.live ||
      this.logoutTask ||
      this.view.kind === "sign-out-unavailable"
    )
      return Promise.reject(unavailable());
    this.stopMemory();
    const generation = this.generation,
      controller = new AbortController(),
      signal = controller.signal;
    this.attempt = controller;
    let rejectAbort!: () => void;
    const aborted = new Promise<never>((_, reject) => {
      rejectAbort = () => reject(unavailable());
    });
    void aborted.catch(() => {});
    signal.addEventListener("abort", rejectAbort, { once: true });
    const timer = setTimeout(
      () => controller.abort(),
      NATIVE_RESTORE_DEADLINE_MS,
    );
    const check = () => {
      signal.throwIfAborted();
      if (this.retired || generation !== this.generation) throw unavailable();
    };
    const candidates: Hint[] = [];
    let published = false;
    const pending = Promise.resolve().then(async () => {
      try {
        check();
        const prior = await this.read();
        check();
        if (!prior || prior.phase !== "active") {
          this.publish({ kind: "signed-out" });
          check();
          return null;
        }
        const sessionId = crypto.randomUUID();
        const reserved: NativeCredentialRecord = Object.freeze({
          version: 1,
          phase: "pending",
          ownerSubject: null,
          sessionId,
          revision: crypto.randomUUID(),
          refreshToken: null,
        });
        candidates.push({ sessionId, revision: reserved.revision });
        const reservedAck = await this.write(prior.revision, reserved);
        check();
        if (!reservedAck) throw unavailable();
        const grant = await this.renew(
          {
            ownerSubject: prior.ownerSubject!,
            refreshCredential: prior.refreshToken!,
            ...(prior.originalNonce
              ? { originalNonce: prior.originalNonce }
              : {}),
          },
          signal,
        );
        check();
        if (
          grant.ownerSubject !== prior.ownerSubject ||
          Date.now() >= grant.expiresAt
        )
          throw unavailable();
        const active = validateNativeCredentialRecord({
          version: 1,
          phase: "active",
          ownerSubject: grant.ownerSubject,
          sessionId,
          revision: crypto.randomUUID(),
          refreshToken: grant.refreshCredential,
          ...(prior.originalNonce
            ? { originalNonce: prior.originalNonce }
            : {}),
        });
        candidates.push({ sessionId, revision: active.revision });
        const activeAck = await this.write(reserved.revision, active);
        check();
        if (!activeAck || Date.now() >= grant.expiresAt) throw unavailable();
        const session = this.installSession(
          controller,
          generation,
          grant.ownerSubject,
          sessionId,
          grant.accessToken,
          grant.expiresAt,
        );
        published = true;
        this.publish({ kind: "signed-in", ownerSubject: grant.ownerSubject });
        check();
        return session;
      } catch {
        if (!published) await this.cleanCandidates(candidates);
        throw unavailable();
      }
    });
    const task = Promise.race([pending, aborted])
      .catch(() => {
        controller.abort();
        if (generation === this.generation && !this.retired) {
          this.live = null;
          this.publish({ kind: "unavailable" });
        }
        throw unavailable();
      })
      .finally(() => {
        clearTimeout(timer);
        signal.removeEventListener("abort", rejectAbort);
        if (this.restoreTask === task) this.restoreTask = null;
        if (this.attempt === controller) this.attempt = null;
        if (this.live?.controller !== controller) controller.abort();
      });
    this.restoreTask = task;
    this.publish({ kind: "restoring" });
    return task;
  };
  signIn = (): Promise<CloudNativeSession> => {
    if (
      this.retired ||
      this.restoreTask ||
      this.logoutTask ||
      this.view.kind === "sign-out-unavailable"
    )
      return Promise.reject(unavailable());
    if (this.task) return this.task;
    this.stopMemory();
    const generation = this.generation;
    const controller = new AbortController(),
      signal = controller.signal;
    this.attempt = controller;
    let rejectAbort!: () => void;
    const aborted = new Promise<never>((_, reject) => {
      rejectAbort = () => reject(unavailable());
    });
    void aborted.catch(() => {});
    signal.addEventListener("abort", rejectAbort, { once: true });
    const timer = setTimeout(
      () => controller.abort(),
      NATIVE_LOGIN_DEADLINE_MS,
    );
    const check = () => {
      signal.throwIfAborted();
      if (this.retired || generation !== this.generation) throw unavailable();
    };
    const candidates: Hint[] = [];
    let published = false;
    const pending = Promise.resolve().then(async () => {
      try {
        check();
        const prior = await this.read();
        check();
        const sessionId = crypto.randomUUID();
        const reserved: NativeCredentialRecord = Object.freeze({
          version: 1,
          phase: "pending",
          ownerSubject: null,
          sessionId,
          revision: crypto.randomUUID(),
          refreshToken: null,
        });
        candidates.push({ sessionId, revision: reserved.revision });
        const reservedAck = await this.write(prior?.revision ?? null, reserved);
        check();
        if (!reservedAck) throw unavailable();
        const grant = await exchangeCloudNativeSignIn(
          this.config,
          this.authorize,
          this.fetcher,
          signal,
          true,
        );
        check();
        const ownerSubject = grant.claims[0].sub;
        const expiresAt =
          Math.min(grant.claims[0].exp, grant.claims[1].exp) * 1000;
        if (!grant.refreshToken || Date.now() >= expiresAt) throw unavailable();
        const active: NativeCredentialRecord = Object.freeze({
          version: 1,
          phase: "active",
          ownerSubject,
          sessionId,
          revision: crypto.randomUUID(),
          refreshToken: grant.refreshToken,
          originalNonce: grant.nonce,
        });
        candidates.push({ sessionId, revision: active.revision });
        const activeAck = await this.write(reserved.revision, active);
        check();
        if (!activeAck || Date.now() >= expiresAt) throw unavailable();
        const session = this.installSession(
          controller,
          generation,
          ownerSubject,
          sessionId,
          grant.accessToken,
          expiresAt,
        );
        published = true;
        this.publish({ kind: "signed-in", ownerSubject });
        check();
        return session;
      } catch {
        if (!published) await this.cleanCandidates(candidates);
        throw unavailable();
      }
    });
    const task = Promise.race([pending, aborted])
      .catch(() => {
        controller.abort();
        if (generation === this.generation && !this.retired) {
          this.live = null;
          this.publish({ kind: "unavailable" });
        }
        throw unavailable();
      })
      .finally(() => {
        clearTimeout(timer);
        signal.removeEventListener("abort", rejectAbort);
        if (this.task === task) this.task = null;
        if (this.attempt === controller) this.attempt = null;
      });
    this.task = task;
    this.publish({ kind: "signing-in" });
    return task;
  };
  signOut = (): Promise<void> => {
    if (this.retired) return Promise.reject(unavailable());
    if (this.logoutTask) return this.logoutTask;
    this.stopMemory();
    const generation = this.generation;
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<never>((_, reject) => {
      this.rejectLogout = () => reject(unavailable());
      timer = setTimeout(() => {
        timedOut = true;
        reject(unavailable());
      }, NATIVE_SIGN_OUT_DEADLINE_MS);
    });
    void deadline.catch(() => {});
    const check = () => {
      if (timedOut || this.retired || generation !== this.generation)
        throw unavailable();
    };
    const pending = Promise.resolve().then(async () => {
      check();
      const prior = await this.read();
      check();
      const acknowledged = await this.write(
        prior?.revision ?? null,
        fence(prior?.sessionId ?? crypto.randomUUID()),
      );
      check();
      if (!acknowledged) throw unavailable();
      this.publish({ kind: "signed-out" });
    });
    const task = Promise.race([pending, deadline])
      .catch(() => {
        if (generation === this.generation && !this.retired)
          this.publish({ kind: "sign-out-unavailable" });
        throw unavailable();
      })
      .finally(() => {
        clearTimeout(timer!);
        if (this.logoutTask === task) {
          this.logoutTask = null;
          this.rejectLogout = null;
        }
      });
    this.logoutTask = task;
    this.publish({ kind: "signing-out" });
    return task;
  };
  /** Process/UI disposal is not a durable logout of a fully published login. */
  dispose = () => {
    if (this.retired) return;
    this.retired = true;
    this.stopMemory();
    this.rejectLogout?.();
    this.publish({ kind: "unavailable" });
  };
}
