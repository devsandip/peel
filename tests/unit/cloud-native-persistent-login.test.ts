import { afterEach, expect, it, vi } from "vitest";
import {
  CloudNativePersistentLogin,
  NATIVE_SIGN_OUT_DEADLINE_MS,
} from "../../apps/web/src/cloud-native-persistent-login";
import { NATIVE_LOGIN_DEADLINE_MS } from "../../apps/web/src/cloud-native-login";
import type { NativeCredentialRecord } from "../../packages/storage/src/native-cloud-credentials";
import {
  syntheticAccessToken,
  syntheticCognito,
  syntheticPublicJwks,
} from "../fixtures/cloud-auth";
type Record = NativeCredentialRecord;
type WriteHook = (
  expected: string | null,
  next: Record,
  commit: () => boolean,
) => Promise<boolean>;
class Store {
  value: Record | null = null;
  writes: { expected: string | null; next: Record }[] = [];
  beforeRead: (() => Promise<void>) | null = null;
  hook: WriteHook | null = null;
  async read() {
    if (this.beforeRead) await this.beforeRead();
    return structuredClone(this.value);
  }
  commit(expected: string | null, next: Record) {
    if ((this.value?.revision ?? null) !== expected) return false;
    this.value = structuredClone(next);
    return true;
  }
  async write(expected: string | null, next: Record) {
    const captured = structuredClone(next);
    this.writes.push({ expected, next: captured });
    const commit = () => this.commit(expected, captured);
    return this.hook ? this.hook(expected, captured, commit) : commit();
  }
}
const error =
  /^Cloud account is unavailable\. Your notes remain on this device\.$/;
const controllers: CloudNativePersistentLogin[] = [];
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
async function tick() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}
function harness(store = new Store()) {
  const options = {
    owner: "synthetic-owner",
    nonceWrong: false,
    accessOwner: "",
    refresh: true,
    lifetime: 3600,
  };
  const config = {
    providerOrigin: "https://login.synthetic.invalid",
    userPoolId: syntheticCognito.userPoolId,
    clientId: syntheticCognito.clientIds[0],
    requiredScope: syntheticCognito.requiredScope,
    callbackUri: "app.synkies.iphone:/auth/callback",
  };
  const grants = new Map<
    string,
    { owner: string; nonce: string; exp: number }
  >();
  let count = 0;
  const authorize = vi.fn(
    async (url: string, callback: string, _signal: AbortSignal) => {
      const query = new URL(url).searchParams,
        code = `synthetic-${++count}`;
      grants.set(code, {
        owner: options.owner,
        nonce: query.get("nonce")!,
        exp: Math.floor(Date.now() / 1000) + options.lifetime,
      });
      return `${callback}?state=${query.get("state")}&code=${code}`;
    },
  );
  const destination = { ...config };
  const fetcher = vi.fn(
    async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url) === destination.providerOrigin + "/oauth2/token") {
        expect(init?.credentials).toBe("omit");
        expect(init?.redirect).toBe("error");
        const form = new URLSearchParams(String(init?.body));
        expect(form.get("grant_type")).toBe("authorization_code");
        const grant = grants.get(form.get("code")!)!;
        return Response.json({
          token_type: "Bearer",
          id_token: syntheticAccessToken(grant.owner, {
            token_use: "id",
            client_id: undefined,
            scope: undefined,
            aud: destination.clientId,
            nonce: options.nonceWrong ? "z".repeat(43) : grant.nonce,
            exp: grant.exp,
          }),
          access_token: syntheticAccessToken(
            options.accessOwner || grant.owner,
            { exp: grant.exp },
          ),
          ...(options.refresh ? { refresh_token: "r" } : {}),
        });
      }
      expect(String(url)).toBe(
        `https://cognito-idp.us-east-1.amazonaws.com/${destination.userPoolId}/.well-known/jwks.json`,
      );
      return Response.json(syntheticPublicJwks());
    },
  );
  const login = new CloudNativePersistentLogin(
    config,
    authorize,
    fetcher,
    store,
  );
  controllers.push(login);
  return { login, store, options, config, authorize, fetcher, grants };
}
afterEach(() => {
  for (const login of controllers) login.dispose();
  controllers.length = 0;
  vi.restoreAllMocks();
  vi.useRealTimers();
});
it("waits for pending and active acknowledgements before publishing a verified session", async () => {
  const h = harness();
  let reserve!: () => void, activate!: () => void;
  h.store.hook = async (_expected, next, commit) => {
    if (next.phase === "pending")
      return new Promise((resolve) => {
        reserve = () => resolve(commit());
      });
    if (next.phase === "active")
      return new Promise((resolve) => {
        activate = () => resolve(commit());
      });
    return commit();
  };
  const task = h.login.signIn();
  expect(h.login.signIn()).toBe(task);
  await vi.waitFor(() => expect(reserve).toBeTypeOf("function"));
  expect(h.authorize).not.toHaveBeenCalled();
  expect(h.login.current()).toBeNull();
  reserve();
  await vi.waitFor(() => expect(activate).toBeTypeOf("function"));
  expect(h.login.snapshot().kind).toBe("signing-in");
  expect(h.login.current()).toBeNull();
  activate();
  const session = await task;
  expect(h.login.current()).toBe(session);
  expect(h.store.value?.phase).toBe("active");
  expect(h.store.value?.ownerSubject).toBe(session.ownerSubject);
  expect(h.store.value?.sessionId).toBe(session.sessionId);
  expect(h.store.value?.originalNonce).toBe([...h.grants.values()][0].nonce);
  expect(h.store.value?.refreshToken).toBe("r");
  expect(Object.keys(h.login.snapshot()).sort()).toEqual([
    "kind",
    "ownerSubject",
  ]);
  expect(Object.keys(session).sort()).toEqual([
    "credential",
    "ownerSubject",
    "sessionId",
    "signal",
  ]);
  expect(
    (await session.credential(new AbortController().signal)).ownerSubject,
  ).toBe(session.ownerSubject);
});
it.each(["missing-refresh", "nonce", "foreign-access"])(
  "rejects %s before active storage/publication",
  async (kind) => {
    const h = harness();
    if (kind === "missing-refresh") h.options.refresh = false;
    if (kind === "nonce") h.options.nonceWrong = true;
    if (kind === "foreign-access") h.options.accessOwner = "foreign-owner";
    await expect(h.login.signIn()).rejects.toThrow(error);
    expect(h.store.writes.some((w) => w.next.phase === "active")).toBe(false);
    expect(h.login.current()).toBeNull();
    expect(h.store.value?.refreshToken).toBeNull();
  },
);
it("refuses a lost reservation without authorizing or overwriting another revision", async () => {
  const h = harness();
  let foreign: Record | null = null;
  h.store.hook = async (expected, next, commit) => {
    if (next.phase === "pending") {
      foreign = { ...next, phase: "signed-out", revision: crypto.randomUUID() };
      h.store.value = foreign;
    }
    return commit();
  };
  await expect(h.login.signIn()).rejects.toThrow(error);
  expect(h.authorize).not.toHaveBeenCalled();
  expect(h.store.value).toEqual(foreign);
});
it.each(["refused", "throw-before", "throw-after"])(
  "never publishes on an %s active write",
  async (kind) => {
    const h = harness();
    h.store.hook = async (_expected, next, commit) => {
      if (next.phase === "active") {
        if (kind === "refused") return false;
        if (kind === "throw-after") commit();
        throw Error("synthetic private native detail");
      }
      return commit();
    };
    await expect(h.login.signIn()).rejects.toThrow(error);
    expect(h.login.current()).toBeNull();
    expect(h.login.snapshot().kind).toBe("unavailable");
    expect(h.store.value?.phase).toBe("signed-out");
    expect(h.store.value?.refreshToken).toBeNull();
    expect(h.authorize).toHaveBeenCalledTimes(1);
  },
);
it("a signed-out absent fence defeats a delayed pending insert", async () => {
  const h = harness();
  let release!: () => void;
  h.store.hook = async (_expected, next, commit) =>
    next.phase === "pending"
      ? new Promise((resolve) => {
          release = () => resolve(commit());
        })
      : commit();
  const task = h.login.signIn(),
    refusal = expect(task).rejects.toThrow(error);
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  await h.login.signOut();
  await refusal;
  const fenced = h.store.value?.revision;
  release();
  await tick();
  expect(h.store.value?.phase).toBe("signed-out");
  expect(h.store.value?.revision).toBe(fenced);
  expect(h.authorize).not.toHaveBeenCalled();
});
it("cancellation after active commit withholds its late acknowledgement", async () => {
  const h = harness();
  let release!: () => void;
  h.store.hook = async (_expected, next, commit) => {
    if (next.phase === "active") {
      const result = commit();
      return new Promise((resolve) => {
        release = () => resolve(result);
      });
    }
    return commit();
  };
  const task = h.login.signIn(),
    refusal = expect(task).rejects.toThrow(error);
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  await h.login.signOut();
  await refusal;
  release();
  await tick();
  expect(h.login.current()).toBeNull();
  expect(h.login.snapshot().kind).toBe("signed-out");
  expect(h.store.value?.refreshToken).toBeNull();
});
it("an old active write cannot overwrite a newly signed-in account", async () => {
  const h = harness();
  let release!: () => void,
    held = false;
  h.store.hook = async (_expected, next, commit) => {
    if (next.phase === "active" && !held) {
      held = true;
      return new Promise((resolve) => {
        release = () => resolve(commit());
      });
    }
    return commit();
  };
  const old = h.login.signIn(),
    refusal = expect(old).rejects.toThrow(error);
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  await h.login.signOut();
  await refusal;
  h.options.owner = "synthetic-new-owner";
  const current = await h.login.signIn(),
    revision = h.store.value?.revision;
  release();
  await tick();
  expect(h.login.current()).toBe(current);
  expect(h.store.value?.revision).toBe(revision);
  expect(h.store.value?.ownerSubject).toBe("synthetic-new-owner");
  expect(
    (await current.credential(new AbortController().signal)).ownerSubject,
  ).toBe("synthetic-new-owner");
});
it("reports sign-out only after a durable fence acknowledgement", async () => {
  const h = harness(),
    session = await h.login.signIn();
  let release!: () => void;
  h.store.hook = async (_expected, next, commit) =>
    next.phase === "signed-out"
      ? new Promise((resolve) => {
          release = () => resolve(commit());
        })
      : commit();
  const task = h.login.signOut();
  expect(h.login.signOut()).toBe(task);
  expect(session.signal.aborted).toBe(true);
  expect(h.login.current()).toBeNull();
  expect(h.login.snapshot().kind).toBe("signing-out");
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  expect(h.store.value?.phase).toBe("active");
  release();
  await task;
  expect(h.login.snapshot().kind).toBe("signed-out");
  expect(h.store.value?.phase).toBe("signed-out");
  expect(Object.hasOwn(h.store.value!, "originalNonce")).toBe(false);
});
it.each([false, true])(
  "keeps a refused/failed logout visible and explicitly retryable (throw=%s)",
  async (throws) => {
    const h = harness();
    await h.login.signIn();
    h.store.hook = async (_expected, next, commit) => {
      if (next.phase === "signed-out") {
        if (throws) throw Error("synthetic private diagnostic");
        return false;
      }
      return commit();
    };
    await expect(h.login.signOut()).rejects.toThrow(error);
    expect(h.login.snapshot().kind).toBe("sign-out-unavailable");
    expect(h.store.value?.phase).toBe("active");
    await expect(h.login.signIn()).rejects.toThrow(error);
    h.store.hook = null;
    await h.login.signOut();
    expect(h.login.snapshot().kind).toBe("signed-out");
  },
);
it("withholds a late sign-out acknowledgement after its deadline", async () => {
  const h = harness();
  await h.login.signIn();
  vi.useFakeTimers();
  let release!: () => void;
  h.store.hook = async (_expected, next, commit) =>
    new Promise((resolve) => {
      release = () => resolve(commit());
    });
  const task = h.login.signOut(),
    refusal = expect(task).rejects.toThrow(error);
  await vi.advanceTimersByTimeAsync(0);
  expect(release).toBeTypeOf("function");
  await vi.advanceTimersByTimeAsync(NATIVE_SIGN_OUT_DEADLINE_MS);
  await refusal;
  expect(h.login.snapshot().kind).toBe("sign-out-unavailable");
  release();
  await vi.advanceTimersByTimeAsync(0);
  expect(h.login.snapshot().kind).toBe("sign-out-unavailable");
  h.store.hook = null;
  await h.login.signOut();
  expect(h.login.snapshot().kind).toBe("signed-out");
});
it("expired access keeps the original owner lifetime and refuses after clock rollback", async () => {
  const h = harness(),
    session = await h.login.signIn();
  const now = Date.now(),
    expiry = [...h.grants.values()][0].exp * 1000;
  const clock = vi.spyOn(Date, "now").mockReturnValue(expiry + 1);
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
it("does not publish a grant that expired during the active storage write", async () => {
  const h = harness();
  let release!: () => void;
  h.store.hook = async (_expected, next, commit) =>
    next.phase === "active"
      ? new Promise((resolve) => {
          release = () => resolve(commit());
        })
      : commit();
  const task = h.login.signIn(),
    refusal = expect(task).rejects.toThrow(error);
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  vi.spyOn(Date, "now").mockReturnValue(
    [...h.grants.values()][0].exp * 1000 + 1,
  );
  release();
  await refusal;
  expect(h.login.current()).toBeNull();
  expect(h.store.value?.phase).toBe("signed-out");
});
it("disposal aborts in-process access but keeps a fully published stored login", async () => {
  const h = harness(),
    session = await h.login.signIn(),
    record = structuredClone(h.store.value),
    writes = h.store.writes.length;
  h.login.dispose();
  expect(session.signal.aborted).toBe(true);
  expect(h.login.current()).toBeNull();
  expect(h.store.value).toEqual(record);
  expect(h.store.writes).toHaveLength(writes);
  await expect(h.login.signIn()).rejects.toThrow(error);
  await expect(h.login.signOut()).rejects.toThrow(error);
});
it("disposal settles an uncooperative logout without claiming durable success", async () => {
  const h = harness();
  await h.login.signIn();
  h.store.beforeRead = () => new Promise(() => {});
  const task = h.login.signOut(),
    refusal = expect(task).rejects.toThrow(error);
  h.login.dispose();
  await refusal;
  expect(h.login.snapshot().kind).toBe("unavailable");
});
it("publishes a single in-flight task before reentrant observers run", async () => {
  const h = harness();
  let repeated: Promise<unknown> | undefined;
  h.login.subscribe(() => {
    if (h.login.snapshot().kind === "signing-in") repeated = h.login.signIn();
  });
  h.login.subscribe(() => {
    throw Error("synthetic observer failure");
  });
  const first = h.login.signIn();
  expect(repeated).toBe(first);
  await first;
  expect(h.login.snapshot().kind).toBe("signed-in");
});

it("captures public configuration and credential-store methods before callers mutate their inputs", async () => {
  const h = harness();
  h.config.providerOrigin = "https://changed.synthetic.invalid";
  h.config.clientId = "changedClient";
  h.store.read = async () => {
    throw Error("Synthetic replaced method");
  };
  h.store.write = async () => {
    throw Error("Synthetic replaced method");
  };
  const session = await h.login.signIn();
  expect(new URL(h.authorize.mock.calls[0][0]).origin).toBe(
    "https://login.synthetic.invalid",
  );
  expect(
    new URL(h.authorize.mock.calls[0][0]).searchParams.get("client_id"),
  ).toBe(syntheticCognito.clientIds[0]);
  expect(session.ownerSubject).toBe("synthetic-owner");
  await h.login.signOut();
  expect(h.store.value?.phase).toBe("signed-out");
});
it("bounds an uncooperative initial read and refuses its late reservation after the deadline", async () => {
  const h = harness(),
    read = deferred<void>();
  h.store.beforeRead = () => read.promise;
  vi.useFakeTimers();
  const task = h.login.signIn(),
    refusal = expect(task).rejects.toThrow(error);
  await vi.advanceTimersByTimeAsync(NATIVE_LOGIN_DEADLINE_MS);
  await refusal;
  expect(h.login.snapshot().kind).toBe("unavailable");
  read.resolve();
  await vi.advanceTimersByTimeAsync(0);
  expect(h.store.writes).toEqual([]);
  expect(h.authorize).not.toHaveBeenCalled();
});
it("lets explicit logout fence a canceled browser attempt before best-effort cleanup", async () => {
  const h = harness(),
    browser = deferred<string>();
  h.authorize.mockImplementation(async () => browser.promise);
  const task = h.login.signIn(),
    refusal = expect(task).rejects.toThrow(error);
  await vi.waitFor(() => expect(h.authorize).toHaveBeenCalledTimes(1));
  await h.login.signOut();
  await refusal;
  browser.resolve("app.synkies.iphone:/auth/callback?code=late");
  await tick();
  expect(h.login.snapshot().kind).toBe("signed-out");
  expect(h.store.value?.phase).toBe("signed-out");
  expect(h.fetcher).not.toHaveBeenCalled();
});
