import { createHash } from "node:crypto";
import { expect, it, vi } from "vitest";
import {
  CloudNativeLogin,
  NATIVE_CALLBACKS,
  NATIVE_LOGIN_DEADLINE_MS,
  type NativeAuthorize,
} from "../../apps/web/src/cloud-native-login";
import {
  syntheticAccessToken,
  syntheticCognito,
  syntheticPublicJwks,
} from "../fixtures/cloud-auth";
const failure =
  /^Could not sign in to Cloud\. Your notes remain on this device\.$/;
const config = () => ({
  providerOrigin: "https://synthetic-login.example",
  userPoolId: syntheticCognito.userPoolId,
  clientId: syntheticCognito.clientIds[0],
  requiredScope: syntheticCognito.requiredScope,
  callbackUri: NATIVE_CALLBACKS[0],
});
const defer = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
function fixture(
  change: {
    callback?: (url: URL) => string;
    access?: object;
    id?: object;
    tokenOwner?: string;
    tokenStatus?: number;
  } = {},
) {
  let nonce = "",
    challenge = "",
    authorization!: URL;
  const browser = vi.fn(async (value: string) => {
    authorization = new URL(value);
    nonce = authorization.searchParams.get("nonce")!;
    challenge = authorization.searchParams.get("code_challenge")!;
    return (
      change.callback?.(authorization) ??
      `${config().callbackUri}?state=${authorization.searchParams.get("state")}&code=synthetic-code`
    );
  });
  const fetcher = vi.fn(async (value, init) => {
    expect(init.credentials).toBe("omit");
    expect(init.redirect).toBe("error");
    expect(new Headers(init.headers).get("cookie")).toBeNull();
    const url = new URL(value);
    if (url.pathname === "/oauth2/token") {
      expect(url.origin).toBe(config().providerOrigin);
      expect(new Headers(init.headers).get("content-type")).toBe(
        "application/x-www-form-urlencoded",
      );
      const form = new URLSearchParams(init.body);
      expect(form.get("client_secret")).toBeNull();
      expect(form.get("grant_type")).toBe("authorization_code");
      expect(form.get("redirect_uri")).toBe(config().callbackUri);
      expect(
        createHash("sha256")
          .update(form.get("code_verifier")!)
          .digest("base64url"),
      ).toBe(challenge);
      const id = syntheticAccessToken("synthetic-owner-a", {
        token_use: "id",
        aud: config().clientId,
        client_id: undefined,
        scope: undefined,
        nonce,
        ...change.id,
      });
      return Response.json(
        {
          token_type: "Bearer",
          id_token: id,
          access_token: syntheticAccessToken(
            change.tokenOwner ?? "synthetic-owner-a",
            change.access,
          ),
          refresh_token: "unused-synthetic-refresh",
        },
        { status: change.tokenStatus ?? 200 },
      );
    }
    expect(url.href).toBe(
      `https://cognito-idp.us-east-1.amazonaws.com/${config().userPoolId}/.well-known/jwks.json`,
    );
    return Response.json(syntheticPublicJwks());
  }) as unknown as typeof fetch;
  const login = new CloudNativeLogin(config(), browser, fetcher);
  return { login, browser, fetcher, authorization: () => authorization };
}

it("runs public-client S256 code exchange and actual ID/access signature validation, then binds a volatile session", async () => {
  const f = fixture();
  const observer = vi.fn();
  f.login.subscribe(observer);
  const a = f.login.signIn(),
    b = f.login.signIn();
  expect(a).toBe(b);
  const session = await a;
  expect(f.browser).toHaveBeenCalledTimes(1);
  expect(f.authorization().searchParams.get("scope")).toBe("openid peel/sync");
  expect(f.authorization().searchParams.get("code_challenge_method")).toBe(
    "S256",
  );
  expect(f.login.current()).toBe(session);
  expect(f.login.snapshot()).toEqual({
    kind: "signed-in",
    ownerSubject: "synthetic-owner-a",
  });
  const credential = await session.credential(new AbortController().signal);
  expect(credential).toMatchObject({
    ownerSubject: session.ownerSubject,
    sessionId: session.sessionId,
  });
  expect(credential.accessToken).toMatch(/^[^.]+\.[^.]+\.[^.]+$/);
  expect(JSON.stringify(f.login.snapshot())).not.toContain("token");
  f.login.signOut();
  expect(session.signal.aborted).toBe(true);
  expect(f.login.current()).toBeNull();
  await expect(
    session.credential(new AbortController().signal),
  ).rejects.toThrow();
  expect(observer).toHaveBeenCalled();
});

it.each([
  "state",
  "duplicate-state",
  "scheme",
  "fragment",
  "error",
  "extra",
  "empty-code",
])("refuses a %s callback before any token exchange", async (kind) => {
  const f = fixture({
    callback: (url) => {
      const state = url.searchParams.get("state");
      const suffix =
        kind === "state"
          ? "state=other&code=synthetic"
          : kind === "duplicate-state"
            ? `state=${state}&state=${state}&code=synthetic`
            : kind === "error"
              ? `state=${state}&error=access_denied&code=synthetic`
              : kind === "extra"
                ? `state=${state}&code=synthetic&ownerSubject=forged`
                : `state=${state}&code=${kind === "empty-code" ? "" : "synthetic"}`;
      return `${kind === "scheme" ? "app.synkies.iphone" : "com.peelnotes.desktop"}:/auth/callback?${suffix}${kind === "fragment" ? "#fragment" : ""}`;
    },
  });
  await expect(f.login.signIn()).rejects.toThrow(failure);
  expect(f.fetcher).not.toHaveBeenCalled();
  expect(f.login.current()).toBeNull();
});

it.each([
  "nonce",
  "audience",
  "scope",
  "access-client",
  "issuer",
  "expiry",
  "token-use",
  "owner",
  "iat",
])("refuses a verified-token contract mismatch: %s", async (kind) => {
  const f = fixture({
    id:
      kind === "nonce"
        ? { nonce: "wrong" }
        : kind === "audience"
          ? { aud: "otherClient" }
          : {},
    access:
      kind === "scope"
        ? { scope: "openid" }
        : kind === "access-client"
          ? { client_id: "otherClient" }
          : kind === "issuer"
            ? { iss: "https://other.example" }
            : kind === "expiry"
              ? { exp: 1 }
              : kind === "token-use"
                ? { token_use: "id" }
                : kind === "iat"
                  ? { iat: Math.floor(Date.now() / 1000) + 300 }
                  : {},
    tokenOwner: kind === "owner" ? "other-owner" : undefined,
  });
  await expect(f.login.signIn()).rejects.toThrow(failure);
  expect(f.login.current()).toBeNull();
  expect(f.login.snapshot().kind).toBe("unavailable");
});

it("refuses an invalid token exchange response without leaking upstream diagnostics", async () => {
  const f = fixture({ tokenStatus: 401 });
  await expect(f.login.signIn()).rejects.toThrow(failure);
  expect(f.login.current()).toBeNull();
});
it("ends the original account session before replacement sign-in and creates a fresh session identity", async () => {
  const f = fixture(),
    first = await f.login.signIn();
  const next = f.login.signIn();
  expect(first.signal.aborted).toBe(true);
  const second = await next;
  expect(second.ownerSubject).toBe(first.ownerSubject);
  expect(second.sessionId).not.toBe(first.sessionId);
  f.login.signOut();
});
it("sign-out settles an uncooperative system browser and suppresses its late callback", async () => {
  const entered = defer<void>(),
    callback = defer<string>();
  let auth!: URL;
  const browser: NativeAuthorize = async (url) => {
    auth = new URL(url);
    entered.resolve();
    return callback.promise;
  };
  const fetcher = vi.fn(),
    login = new CloudNativeLogin(config(), browser, fetcher);
  const task = login.signIn(),
    check = expect(task).rejects.toThrow(failure);
  await entered.promise;
  login.signOut();
  await check;
  callback.resolve(
    `${config().callbackUri}?state=${auth.searchParams.get("state")}&code=synthetic`,
  );
  await Promise.resolve();
  expect(fetcher).not.toHaveBeenCalled();
  expect(login.snapshot().kind).toBe("signed-out");
});
it("does not let an old canceled attempt clear or publish over a newer successful attempt", async () => {
  const f = fixture(),
    entered = defer<void>(),
    callback = defer<string>();
  f.browser.mockImplementationOnce(async () => {
    entered.resolve();
    return callback.promise;
  });
  const old = f.login.signIn(),
    check = expect(old).rejects.toThrow(failure);
  await entered.promise;
  f.login.signOut();
  const next = f.login.signIn();
  await check;
  const session = await next;
  callback.resolve("private old callback");
  await Promise.resolve();
  expect(f.login.current()).toBe(session);
  f.login.signOut();
});
it("bounds the interactive browser attempt even if the platform ignores cancellation", async () => {
  vi.useFakeTimers();
  try {
    const login = new CloudNativeLogin(
      config(),
      async () => new Promise(() => {}),
      vi.fn(),
    );
    const task = login.signIn(),
      check = expect(task).rejects.toThrow(failure);
    await vi.advanceTimersByTimeAsync(NATIVE_LOGIN_DEADLINE_MS + 1);
    await check;
    expect(vi.getTimerCount()).toBe(0);
    expect(login.current()).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});
it("drops expired credentials while retaining the original account until explicit sign-out", async () => {
  const f = fixture();
  const session = await f.login.signIn();
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 3600_000);
  try {
    await expect(
      session.credential(new AbortController().signal),
    ).rejects.toThrow(failure);
    expect(session.signal.aborted).toBe(false);
    expect(f.login.current()).toBe(session);
    expect(f.login.snapshot()).toEqual({
      kind: "sign-in-required",
      ownerSubject: session.ownerSubject,
    });
    clock.mockRestore();
    await expect(
      session.credential(new AbortController().signal),
    ).rejects.toThrow(failure);
    expect(f.browser).toHaveBeenCalledTimes(1);
    f.login.signOut();
    expect(session.signal.aborted).toBe(true);
    expect(f.login.current()).toBeNull();
  } finally {
    clock.mockRestore();
    f.login.signOut();
  }
});
it.each(["http", "origin-path", "callback", "pool", "secret"])(
  "refuses invalid trusted configuration: %s",
  (kind) => {
    const c: any = config();
    if (kind === "http") c.providerOrigin = "http://synthetic.example";
    if (kind === "origin-path") c.providerOrigin += "/path";
    if (kind === "callback") c.callbackUri = "https://callback.example";
    if (kind === "pool") c.userPoolId = "invalid";
    if (kind === "secret") c.clientSecret = "forbidden";
    expect(() => new CloudNativeLogin(c, vi.fn(), vi.fn())).toThrow(failure);
  },
);

it.each(["token", "jwks"])(
  "sign-out settles stalled %s I/O without publishing a late identity",
  async (phase) => {
    const f = fixture(),
      entered = defer<void>(),
      late = defer<Response>();
    const original = vi.mocked(f.fetcher).getMockImplementation()!;
    vi.mocked(f.fetcher).mockImplementation(async (url, init) => {
      if (
        String(url).includes(
          phase === "token" ? "/oauth2/token" : "/.well-known/jwks.json",
        )
      ) {
        entered.resolve();
        return late.promise;
      }
      return original(url, init);
    });
    const task = f.login.signIn(),
      check = expect(task).rejects.toThrow(failure);
    await entered.promise;
    f.login.signOut();
    await check;
    late.resolve(Response.json({ private: "synthetic late data" }));
    await Promise.resolve();
    expect(f.login.current()).toBeNull();
    expect(f.login.snapshot().kind).toBe("signed-out");
  },
);
it("captures trusted configuration before caller mutation", async () => {
  const f = fixture(),
    c = config(),
    login = new CloudNativeLogin(c, f.browser, f.fetcher);
  c.providerOrigin = "https://other.example";
  c.clientId = "otherclient";
  expect((await login.signIn()).ownerSubject).toBe("synthetic-owner-a");
  login.signOut();
});

it("replacement after expiry aborts the original lifetime and creates a separately verified account session", async () => {
  const f = fixture(),
    old = await f.login.signIn();
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 3600_000);
  try {
    await expect(old.credential(new AbortController().signal)).rejects.toThrow(
      failure,
    );
  } finally {
    clock.mockRestore();
  }
  const next = await f.login.signIn();
  expect(old.signal.aborted).toBe(true);
  expect(next.signal.aborted).toBe(false);
  expect(next.sessionId).not.toBe(old.sessionId);
  expect(f.login.current()).toBe(next);
  expect(f.browser).toHaveBeenCalledTimes(2);
  await expect(old.credential(new AbortController().signal)).rejects.toThrow();
  f.login.signOut();
});
