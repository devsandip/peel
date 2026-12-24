import type { CloudNativeSession } from "./cloud-native-http";
import {
  captureCloudNativeLoginConfig,
  exchangeCloudNativeSignIn,
  type CloudNativeLoginConfig,
  type NativeAuthorize,
} from "./cloud-native-grant";
export { NATIVE_CALLBACKS } from "./cloud-native-grant";
export type {
  CloudNativeLoginConfig,
  NativeAuthorize,
} from "./cloud-native-grant";
export type NativeLoginView = Readonly<{
  kind:
    | "signed-out"
    | "signing-in"
    | "restoring"
    | "signed-in"
    | "sign-in-required"
    | "unavailable"
    | "canceled"
    | "signing-out"
    | "sign-out-unavailable";
  ownerSubject?: string;
}>;
const unavailable = () =>
  Error("Could not sign in to Cloud. Your notes remain on this device.");
export const NATIVE_LOGIN_DEADLINE_MS = 300_000;

export interface NativeAccountController {
  snapshot: () => NativeLoginView;
  current: () => CloudNativeSession | null;
  subscribe: (listener: () => void) => () => void;
  signIn: () => Promise<CloudNativeSession>;
  signOut: () => void | Promise<void>;
}

/** Owns one volatile account session. Native browser/HTTP and configuration are caller-owned. */
export class CloudNativeLogin implements NativeAccountController {
  private config: CloudNativeLoginConfig;
  private generation = 0;
  private attempt: AbortController | null = null;
  private active: CloudNativeSession | null = null;
  private task: Promise<CloudNativeSession> | null = null;
  private view: NativeLoginView = Object.freeze({ kind: "signed-out" });
  private listeners = new Set<() => void>();
  constructor(
    input: CloudNativeLoginConfig,
    private authorize: NativeAuthorize,
    private fetcher: typeof fetch,
  ) {
    this.config = captureCloudNativeLoginConfig(input, authorize, fetcher);
  }
  snapshot = () => this.view;
  current = () => (this.active?.signal.aborted ? null : this.active);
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
        /* UI observers do not own authentication. */
      }
    }
  }
  signOut = () => {
    this.generation++;
    this.attempt?.abort();
    this.attempt = null;
    this.task = null;
    this.active = null;
    this.publish({ kind: "signed-out" });
  };
  signIn = (): Promise<CloudNativeSession> => {
    if (this.task) return this.task;
    this.signOut();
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
      if (generation !== this.generation) throw unavailable();
    };
    this.publish({ kind: "signing-in" });
    const pending = Promise.resolve().then(async () => {
      const grant = await exchangeCloudNativeSignIn(
        this.config,
        this.authorize,
        this.fetcher,
        signal,
      );
      check();
      const [identity, credential] = grant.claims;
      const expiresAt = Math.min(identity.exp, credential.exp) * 1000;
      let accessToken = grant.accessToken,
        expired = false;
      signal.addEventListener(
        "abort",
        () => {
          accessToken = "";
        },
        { once: true },
      );
      const session = Object.freeze({
        ownerSubject: identity.sub,
        sessionId: crypto.randomUUID(),
        signal,
        credential: async (requestSignal: AbortSignal) => {
          requestSignal.throwIfAborted();
          check();
          if (expired || Date.now() >= expiresAt) {
            if (!expired) {
              expired = true;
              accessToken = "";
              this.publish({
                kind: "sign-in-required",
                ownerSubject: identity.sub,
              });
            }
            throw unavailable();
          }
          return {
            ownerSubject: identity.sub,
            sessionId: session.sessionId,
            accessToken,
          };
        },
      });
      this.active = session;
      this.publish({ kind: "signed-in", ownerSubject: identity.sub });
      check();
      return session;
    });
    const task = Promise.race([pending, aborted])
      .catch(() => {
        controller.abort();
        if (generation === this.generation) {
          this.active = null;
          this.publish({ kind: "unavailable" });
        }
        throw unavailable();
      })
      .finally(() => {
        clearTimeout(timer);
        signal.removeEventListener("abort", rejectAbort);
        if (this.task === task) this.task = null;
      });
    this.task = task;
    return task;
  };
}
