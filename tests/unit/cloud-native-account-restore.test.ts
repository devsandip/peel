import { afterEach, expect, it, vi } from "vitest";
import {
  CloudNativePersistentLogin,
  NATIVE_RESTORE_DEADLINE_MS,
} from "../../apps/web/src/cloud-native-persistent-login";
import type { NativeCredentialRecord } from "../../packages/storage/src/native-cloud-credentials";
import {
  syntheticAccessToken,
  syntheticCognito,
  syntheticPublicJwks,
} from "../fixtures/cloud-auth";
type Record = NativeCredentialRecord;
const fresh = (): Record => ({
  version: 1,
  phase: "active",
  ownerSubject: "synthetic-owner",
  sessionId: crypto.randomUUID(),
  revision: crypto.randomUUID(),
  refreshToken: "r",
  originalNonce: "n".repeat(43),
});
class Store {
  value: Record | null = fresh();
  reads = 0;
  writes: Record[] = [];
  readHook: (() => Promise<void>) | null = null;
  hook: ((next: Record, commit: () => boolean) => Promise<boolean>) | null =
    null;
  async read() {
    this.reads++;
    await this.readHook?.();
    return structuredClone(this.value);
  }
  async write(expected: string | null, next: Record) {
    this.writes.push(structuredClone(next));
    const commit = () => {
      if ((this.value?.revision ?? null) !== expected) return false;
      this.value = structuredClone(next);
      return true;
    };
    return this.hook ? this.hook(next, commit) : commit();
  }
}
const error =
  /^Cloud account is unavailable\. Your notes remain on this device\.$/;
const controllers: CloudNativePersistentLogin[] = [];
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function harness(store = new Store()) {
  const options = {
    owner: "synthetic-owner",
    nonce: "n".repeat(43) as string | undefined,
    rotation: "r2" as string | undefined,
  };
  let authNonce = "";
  const authorize = vi.fn(async (url: string, callback: string) => {
    const query = new URL(url).searchParams;
    authNonce = query.get("nonce")!;
    return `${callback}?state=${query.get("state")}&code=synthetic`;
  });
  const fetcher = vi.fn(
    async (
      url: string | URL | Request,
      init?: RequestInit,
    ): Promise<Response> => {
      if (String(url) === "https://login.synthetic.invalid/oauth2/token") {
        const form = new URLSearchParams(String(init?.body)),
          refresh = form.get("grant_type") === "refresh_token";
        expect(init?.credentials).toBe("omit");
        expect(init?.redirect).toBe("error");
        if (refresh) expect(form.get("refresh_token")).toBe("r");
        const nonce = refresh ? options.nonce : authNonce;
        return Response.json({
          token_type: "Bearer",
          access_token: syntheticAccessToken(options.owner),
          id_token: syntheticAccessToken(options.owner, {
            token_use: "id",
            client_id: undefined,
            scope: undefined,
            aud: syntheticCognito.clientIds[0],
            ...(nonce === undefined ? {} : { nonce }),
          }),
          ...(options.rotation === undefined
            ? {}
            : { refresh_token: options.rotation }),
        });
      }
      expect(String(url)).toBe(
        `https://cognito-idp.us-east-1.amazonaws.com/${syntheticCognito.userPoolId}/.well-known/jwks.json`,
      );
      return Response.json(syntheticPublicJwks());
    },
  );
  const login = new CloudNativePersistentLogin(
    {
      providerOrigin: "https://login.synthetic.invalid",
      userPoolId: syntheticCognito.userPoolId,
      clientId: syntheticCognito.clientIds[0],
      requiredScope: syntheticCognito.requiredScope,
      callbackUri: "app.synkies.iphone:/auth/callback",
    },
    authorize,
    fetcher,
    store,
  );
  controllers.push(login);
  return { login, store, options, authorize, fetcher };
}
afterEach(() => {
  for (const login of controllers) login.dispose();
  controllers.length = 0;
  vi.restoreAllMocks();
  vi.useRealTimers();
});
it.each(["absent", "pending", "signed-out"])(
  "restores no account from %s storage without provider or write access",
  async (phase) => {
    const h = harness();
    expect(h.store.reads).toBe(0);
    expect(h.fetcher).not.toHaveBeenCalled();
    h.store.value =
      phase === "absent"
        ? null
        : {
            ...fresh(),
            phase: phase as "pending" | "signed-out",
            ownerSubject: null,
            refreshToken: null,
          };
    if (h.store.value) delete (h.store.value as any).originalNonce;
    expect(await h.login.restore()).toBeNull();
    expect(h.login.snapshot()).toEqual({ kind: "signed-out" });
    expect(h.store.writes).toEqual([]);
    expect(h.fetcher).not.toHaveBeenCalled();
  },
);
it("claims the original credential before dispatch and waits for rotated active acknowledgement before publication", async () => {
  const h = harness(),
    original = h.store.value!,
    claim = deferred<boolean>(),
    active = deferred<boolean>();
  let releaseClaim!: () => void, releaseActive!: () => void;
  h.store.hook = async (next, commit) => {
    if (next.phase === "pending") {
      releaseClaim = () => claim.resolve(commit());
      return claim.promise;
    }
    if (next.phase === "active") {
      releaseActive = () => active.resolve(commit());
      return active.promise;
    }
    return commit();
  };
  const task = h.login.restore();
  expect(h.login.restore()).toBe(task);
  await expect(h.login.signIn()).rejects.toThrow(error);
  await vi.waitFor(() => expect(releaseClaim).toBeTypeOf("function"));
  expect(h.store.value).toEqual(original);
  expect(h.fetcher).not.toHaveBeenCalled();
  expect(h.login.current()).toBeNull();
  releaseClaim();
  await vi.waitFor(() => expect(releaseActive).toBeTypeOf("function"));
  expect(h.store.value?.phase).toBe("pending");
  expect(h.login.current()).toBeNull();
  expect(h.login.snapshot()).toEqual({ kind: "restoring" });
  releaseActive();
  const session = (await task)!;
  expect(session.ownerSubject).toBe(original.ownerSubject);
  expect(session.sessionId).not.toBe(original.sessionId);
  expect(h.store.value?.refreshToken).toBe("r2");
  expect(h.store.value?.originalNonce).toBe(original.originalNonce);
  expect(h.store.value?.revision).not.toBe(original.revision);
  expect(h.authorize).not.toHaveBeenCalled();
  expect(
    (await session.credential(new AbortController().signal)).ownerSubject,
  ).toBe(original.ownerSubject);
  expect(h.login.snapshot()).toEqual({
    kind: "signed-in",
    ownerSubject: original.ownerSubject,
  });
});
it("acknowledges a new revision even without provider rotation", async () => {
  const h = harness(),
    original = h.store.value!;
  h.options.rotation = undefined;
  const session = await h.login.restore();
  expect(session).not.toBeNull();
  expect(h.store.value?.refreshToken).toBe(original.refreshToken);
  expect(h.store.value?.revision).not.toBe(original.revision);
  expect(h.store.writes.map((x) => x.phase)).toEqual(["pending", "active"]);
});
it("only one concurrent restore claims and spends an original credential", async () => {
  const store = new Store(),
    a = harness(store),
    b = harness(store);
  const results = await Promise.allSettled([
    a.login.restore(),
    b.login.restore(),
  ]);
  expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  expect(results.filter((x) => x.status === "rejected")).toHaveLength(1);
  expect(
    a.fetcher.mock.calls.filter(([u]) => String(u).endsWith("/oauth2/token"))
      .length +
      b.fetcher.mock.calls.filter(([u]) => String(u).endsWith("/oauth2/token"))
        .length,
  ).toBe(1);
  expect(store.value?.phase).toBe("active");
  expect(store.value?.refreshToken).toBe("r2");
});
it.each([
  "foreign-owner",
  "wrong-nonce",
  "legacy-unexpected-nonce",
  "oversized-rotation",
])(
  "refuses %s before active persistence or account publication",
  async (kind) => {
    const h = harness();
    if (kind === "foreign-owner") h.options.owner = "synthetic-foreign";
    if (kind === "wrong-nonce") h.options.nonce = "z".repeat(43);
    if (kind === "legacy-unexpected-nonce")
      delete (h.store.value as any).originalNonce;
    if (kind === "oversized-rotation") h.options.rotation = "r".repeat(8193);
    await expect(h.login.restore()).rejects.toThrow(error);
    expect(h.login.current()).toBeNull();
    expect(h.login.snapshot()).toEqual({ kind: "unavailable" });
    expect(h.store.writes.some((x) => x.phase === "active")).toBe(false);
    expect(h.store.value?.phase).toBe("signed-out");
    expect(h.store.value?.refreshToken).toBeNull();
  },
);
it("does not invent nonce context for a legacy record or a nonce-less refresh result", async () => {
  const h = harness();
  delete (h.store.value as any).originalNonce;
  h.options.nonce = undefined;
  expect(await h.login.restore()).not.toBeNull();
  expect(Object.hasOwn(h.store.value!, "originalNonce")).toBe(false);
});
it.each(["refused", "throw-before", "throw-after"])(
  "performs no grant after a %s reservation",
  async (mode) => {
    const h = harness();
    h.store.hook = async (next, commit) => {
      if (next.phase !== "pending") return commit();
      if (mode === "throw-after") commit();
      if (mode !== "refused")
        throw Error("Synthetic private storage diagnostic");
      return false;
    };
    await expect(h.login.restore()).rejects.toThrow(error);
    expect(h.fetcher).not.toHaveBeenCalled();
    expect(h.login.current()).toBeNull();
    expect(h.store.value?.phase).toBe(
      mode === "throw-after" ? "signed-out" : "active",
    );
  },
);
it.each(["refused", "throw-after"])(
  "fences its own %s active write without publishing",
  async (mode) => {
    const h = harness();
    h.store.hook = async (next, commit) => {
      if (next.phase !== "active") return commit();
      if (mode === "throw-after") {
        commit();
        throw Error("Synthetic private storage diagnostic");
      }
      return false;
    };
    await expect(h.login.restore()).rejects.toThrow(error);
    expect(h.login.current()).toBeNull();
    expect(h.store.value?.phase).toBe("signed-out");
  },
);
it("bounds a stuck read and refuses its late reservation", async () => {
  const h = harness(),
    read = deferred<void>();
  h.store.readHook = () => read.promise;
  vi.useFakeTimers();
  const task = h.login.restore(),
    refusal = expect(task).rejects.toThrow(error);
  await vi.advanceTimersByTimeAsync(NATIVE_RESTORE_DEADLINE_MS);
  await refusal;
  read.resolve();
  await vi.advanceTimersByTimeAsync(0);
  expect(h.store.writes).toEqual([]);
  expect(h.fetcher).not.toHaveBeenCalled();
  expect(h.login.snapshot().kind).toBe("unavailable");
});
it("cleans a late committed reservation after the whole-operation timeout without dispatch", async () => {
  const h = harness(),
    claim = deferred<boolean>();
  let release!: () => void;
  h.store.hook = async (next, commit) => {
    if (next.phase === "pending") {
      release = () => claim.resolve(commit());
      return claim.promise;
    }
    return commit();
  };
  vi.useFakeTimers();
  const task = h.login.restore(),
    refusal = expect(task).rejects.toThrow(error);
  await vi.advanceTimersByTimeAsync(0);
  expect(release).toBeTypeOf("function");
  await vi.advanceTimersByTimeAsync(NATIVE_RESTORE_DEADLINE_MS);
  await refusal;
  release();
  await vi.advanceTimersByTimeAsync(0);
  expect(h.store.value?.phase).toBe("signed-out");
  expect(h.fetcher).not.toHaveBeenCalled();
  expect(h.login.current()).toBeNull();
});
it("sign-out cancels an uncooperative grant and withholds its late result", async () => {
  const h = harness(),
    response = deferred<Response>();
  const original = h.fetcher.getMockImplementation()!;
  h.fetcher.mockImplementation(async (url, init) =>
    String(url).endsWith("/oauth2/token")
      ? response.promise
      : original(url, init),
  );
  const task = h.login.restore(),
    refusal = expect(task).rejects.toThrow(error);
  await vi.waitFor(() => expect(h.fetcher).toHaveBeenCalledTimes(1));
  await h.login.signOut();
  await refusal;
  response.resolve(Response.json({ token_type: "Bearer" }));
  await new Promise((done) => setTimeout(done, 0));
  expect(h.login.snapshot().kind).toBe("signed-out");
  expect(h.login.current()).toBeNull();
  expect(h.store.value?.phase).toBe("signed-out");
});
it("a late active acknowledgement cannot clear or publish over a newer interactive account", async () => {
  const h = harness(),
    held = deferred<boolean>();
  let release!: () => void,
    first = true;
  h.store.hook = async (next, commit) => {
    if (next.phase === "active" && first) {
      first = false;
      const ack = commit();
      release = () => held.resolve(ack);
      return held.promise;
    }
    return commit();
  };
  const old = h.login.restore(),
    refusal = expect(old).rejects.toThrow(error);
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  await h.login.signOut();
  await refusal;
  const newer = harness(h.store);
  newer.options.owner = "synthetic-new-owner";
  const session = await newer.login.signIn(),
    revision = h.store.value?.revision;
  release();
  await new Promise((done) => setTimeout(done, 0));
  expect(h.store.value?.revision).toBe(revision);
  expect(h.store.value?.ownerSubject).toBe(session.ownerSubject);
  expect(h.login.current()).toBeNull();
  expect(newer.login.current()).toBe(session);
});
it("disposal preserves acknowledged restored credentials and invalidates in-process access", async () => {
  const h = harness(),
    session = (await h.login.restore())!,
    record = structuredClone(h.store.value),
    count = h.store.writes.length;
  h.login.dispose();
  expect(session.signal.aborted).toBe(true);
  expect(h.store.value).toEqual(record);
  expect(h.store.writes).toHaveLength(count);
  await expect(h.login.restore()).rejects.toThrow(error);
});
it("restored access expiry is permanent across clock rollback while the account lifetime survives", async () => {
  const h = harness(),
    session = (await h.login.restore())!,
    now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now + 3600_000);
  await expect(
    session.credential(new AbortController().signal),
  ).rejects.toThrow(error);
  expect(session.signal.aborted).toBe(false);
  expect(h.login.current()).toBe(session);
  expect(h.login.snapshot()).toEqual({
    kind: "sign-in-required",
    ownerSubject: session.ownerSubject,
  });
  clock.mockReturnValue(now);
  await expect(
    session.credential(new AbortController().signal),
  ).rejects.toThrow(error);
});
it("assigns one restore task before reentrant observers and publishes metadata only", async () => {
  const h = harness();
  let repeated: Promise<unknown> | undefined;
  const views: unknown[] = [];
  h.login.subscribe(() => {
    views.push(h.login.snapshot());
    if (h.login.snapshot().kind === "restoring") repeated = h.login.restore();
  });
  const task = h.login.restore();
  expect(repeated).toBe(task);
  await task;
  for (const view of views)
    expect(
      Object.keys(view as object).every((key) =>
        ["kind", "ownerSubject"].includes(key),
      ),
    ).toBe(true);
});
it("bounds an uncooperative refresh request and never publishes its late response", async () => {
  const h = harness(),
    response = deferred<Response>();
  h.fetcher.mockImplementation(async () => response.promise);
  vi.useFakeTimers();
  const task = h.login.restore(),
    refusal = expect(task).rejects.toThrow(error);
  await vi.advanceTimersByTimeAsync(0);
  expect(h.fetcher).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(NATIVE_RESTORE_DEADLINE_MS);
  await refusal;
  response.resolve(Response.json({ token_type: "Bearer" }));
  await vi.advanceTimersByTimeAsync(0);
  expect(h.login.current()).toBeNull();
  expect(h.login.snapshot().kind).toBe("unavailable");
  expect(h.store.value?.phase).toBe("signed-out");
});
it("withholds an active write acknowledgement after the restore deadline and cleans its own late commit", async () => {
  const h = harness(),
    held = deferred<boolean>();
  let release!: () => void;
  h.store.hook = async (next, commit) => {
    if (next.phase === "active") {
      release = () => held.resolve(commit());
      return held.promise;
    }
    return commit();
  };
  vi.useFakeTimers();
  const task = h.login.restore(),
    refusal = expect(task).rejects.toThrow(error);
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  await vi.advanceTimersByTimeAsync(NATIVE_RESTORE_DEADLINE_MS);
  await refusal;
  release();
  await vi.advanceTimersByTimeAsync(0);
  expect(h.login.current()).toBeNull();
  expect(h.login.snapshot().kind).toBe("unavailable");
  expect(h.store.value?.phase).toBe("signed-out");
});
it("disposal before an active acknowledgement fences the unpublished late credential", async () => {
  const h = harness(),
    held = deferred<boolean>();
  let release!: () => void;
  h.store.hook = async (next, commit) => {
    if (next.phase === "active") {
      release = () => held.resolve(commit());
      return held.promise;
    }
    return commit();
  };
  const task = h.login.restore(),
    refusal = expect(task).rejects.toThrow(error);
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  h.login.dispose();
  await refusal;
  release();
  await new Promise((done) => setTimeout(done, 0));
  expect(h.login.current()).toBeNull();
  expect(h.store.value?.phase).toBe("signed-out");
});
