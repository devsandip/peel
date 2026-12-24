import { afterEach, expect, it, vi } from "vitest";
import {
  createCloudNativeRefresh,
  type CloudNativeRefreshInput,
} from "../../apps/web/src/cloud-native-refresh";
import { CLOUD_HTTP_DEADLINE_MS } from "../../apps/web/src/cloud-json";
import {
  syntheticAccessToken,
  syntheticCognito,
  syntheticPublicJwks,
} from "../fixtures/cloud-auth";
const owner = "synthetic-refresh-owner";
const refreshCredential = "synthetic-opaque+refresh/credential=&";
const nonce = "n".repeat(43);
const config = () => ({
  providerOrigin: "https://synthetic.auth.us-east-1.amazoncognito.com",
  userPoolId: syntheticCognito.userPoolId,
  clientId: syntheticCognito.clientIds[0],
  requiredScope: syntheticCognito.requiredScope,
});
const input = (): CloudNativeRefreshInput => ({
  ownerSubject: owner,
  refreshCredential,
});
const tokens = (id: object = {}, access: object = {}) => ({
  token_type: "Bearer",
  id_token: syntheticAccessToken(owner, {
    token_use: "id",
    client_id: undefined,
    scope: undefined,
    aud: config().clientId,
    ...id,
  }),
  access_token: syntheticAccessToken(owner, access),
});
const error = /^Could not renew native Cloud credentials\.$/;
function transport(
  reply: () => Response | Promise<Response> = () => Response.json(tokens()),
) {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const target = String(url);
    expect(init?.credentials).toBe("omit");
    expect(init?.redirect).toBe("error");
    expect(new Headers(init?.headers).get("cookie")).toBeNull();
    expect(new Headers(init?.headers).get("authorization")).toBeNull();
    if (target === config().providerOrigin + "/oauth2/token") {
      expect(init?.method).toBe("POST");
      expect(new Headers(init?.headers).get("content-type")).toBe(
        "application/x-www-form-urlencoded",
      );
      expect(
        Object.fromEntries(new URLSearchParams(String(init?.body))),
      ).toEqual({
        grant_type: "refresh_token",
        client_id: config().clientId,
        refresh_token: refreshCredential,
      });
      return reply();
    }
    expect(target).toBe(
      `https://cognito-idp.us-east-1.amazonaws.com/${config().userPoolId}/.well-known/jwks.json`,
    );
    return Response.json(syntheticPublicJwks());
  });
}
afterEach(() => {
  vi.useRealTimers();
});
it.each([false, true])(
  "verifies one same-owner refresh exchange; rotated=%s",
  async (rotated) => {
    const identityExpiry = Math.floor(Date.now() / 1000) + 60;
    const pair = tokens({ exp: identityExpiry }, { exp: identityExpiry + 60 });
    const fetcher = transport(() =>
      Response.json({
        ...pair,
        expires_in: 999999999,
        ...(rotated ? { refresh_token: "synthetic-rotated-secret" } : {}),
      }),
    );
    const result = await createCloudNativeRefresh(config(), fetcher)(
      input(),
      new AbortController().signal,
    );
    expect(result).toEqual({
      ownerSubject: owner,
      accessToken: pair.access_token,
      refreshCredential: rotated
        ? "synthetic-rotated-secret"
        : refreshCredential,
      expiresAt: identityExpiry * 1000,
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.keys(result).sort()).toEqual([
      "accessToken",
      "expiresAt",
      "ownerSubject",
      "refreshCredential",
    ]);
    expect(
      fetcher.mock.calls.filter(([url]) =>
        String(url).endsWith("/oauth2/token"),
      ),
    ).toHaveLength(1);
  },
);
it("captures public configuration and refresh input before asynchronous work", async () => {
  const c = config(),
    supplied = input(),
    fetcher = transport();
  const exchange = createCloudNativeRefresh(c, fetcher);
  c.providerOrigin = "https://replacement.invalid";
  c.clientId = "replacement";
  const pending = exchange(supplied, new AbortController().signal);
  supplied.ownerSubject = "replacement-owner";
  supplied.refreshCredential = "replacement-secret";
  expect((await pending).ownerSubject).toBe(owner);
});
it.each([
  ["HTTP", { providerOrigin: "http://synthetic.invalid" }],
  ["path", { providerOrigin: config().providerOrigin + "/token" }],
  ["credentials", { providerOrigin: "https://secret@synthetic.invalid" }],
  ["pool", { userPoolId: "wrong" }],
  ["client", { clientId: "" }],
  ["scope", { requiredScope: "openid" }],
  ["extra", { surprise: true }],
])("refuses invalid configuration %s before dispatch", (_name, patch) => {
  const fetcher = transport();
  expect(() =>
    createCloudNativeRefresh({ ...config(), ...patch }, fetcher),
  ).toThrow(error);
  expect(fetcher).not.toHaveBeenCalled();
});
it.each([
  { ownerSubject: "wrong owner" },
  { refreshCredential: "" },
  { refreshCredential: "x".repeat(16385) },
  { refreshCredential: "secret\n" },
  { originalNonce: undefined },
  { originalNonce: "wrong" },
  { surprise: true },
])("refuses malformed captured input before dispatch (%j)", async (patch) => {
  const fetcher = transport();
  await expect(
    createCloudNativeRefresh(config(), fetcher)(
      { ...input(), ...patch } as CloudNativeRefreshInput,
      new AbortController().signal,
    ),
  ).rejects.toThrow(error);
  expect(fetcher).not.toHaveBeenCalled();
});
it.each(["id", "access", "scope", "expired", "signature"])(
  "refuses invalid returned credentials: %s",
  async (kind) => {
    const pair = tokens(
      kind === "id" ? { sub: "foreign-owner" } : {},
      kind === "access"
        ? { sub: "foreign-owner" }
        : kind === "scope"
          ? { scope: "openid" }
          : kind === "expired"
            ? { exp: 1 }
            : {},
    );
    if (kind === "signature")
      pair.access_token = pair.access_token.slice(0, -10) + "broken-signature";
    const fetcher = transport(() => Response.json(pair));
    await expect(
      createCloudNativeRefresh(config(), fetcher)(
        input(),
        new AbortController().signal,
      ),
    ).rejects.toThrow(error);
    expect(
      fetcher.mock.calls.filter(([url]) =>
        String(url).endsWith("/oauth2/token"),
      ),
    ).toHaveLength(1);
  },
);
it.each([true, false])(
  "requires matching captured nonce when returned: %s",
  async (matches) => {
    const fetcher = transport(() => Response.json(tokens({ nonce })));
    const task = createCloudNativeRefresh(config(), fetcher)(
      { ...input(), ...(matches ? { originalNonce: nonce } : {}) },
      new AbortController().signal,
    );
    if (matches) expect((await task).ownerSubject).toBe(owner);
    else await expect(task).rejects.toThrow(error);
  },
);
it.each([
  [
    "rejected",
    () =>
      Response.json({ error: "private-provider-description" }, { status: 400 }),
  ],
  ["redirect", () => Response.json(tokens(), { status: 302 })],
  ["array", () => Response.json([])],
  ["type", () => Response.json({ ...tokens(), token_type: "Other" })],
  ["missing ID", () => Response.json({ ...tokens(), id_token: undefined })],
  [
    "large ID",
    () => Response.json({ ...tokens(), id_token: "x".repeat(16385) }),
  ],
  [
    "large access",
    () => Response.json({ ...tokens(), access_token: "x".repeat(8186) }),
  ],
  ["empty rotation", () => Response.json({ ...tokens(), refresh_token: "" })],
  ["null rotation", () => Response.json({ ...tokens(), refresh_token: null })],
  [
    "large rotation",
    () => Response.json({ ...tokens(), refresh_token: "x".repeat(16385) }),
  ],
  [
    "invalid rotation",
    () => Response.json({ ...tokens(), refresh_token: "secret\n" }),
  ],
  ["wrong content", () => new Response("private-provider-description")],
  [
    "oversized",
    () =>
      Response.json(tokens(), { headers: { "content-length": "999999999" } }),
  ],
  [
    "network",
    () => {
      throw Error("private-provider-description");
    },
  ],
] as const)(
  "refuses %s without retry or credential/error disclosure",
  async (_name, response) => {
    const fetcher = transport(response);
    await expect(
      createCloudNativeRefresh(config(), fetcher)(
        input(),
        new AbortController().signal,
      ),
    ).rejects.toThrow(error);
    expect(fetcher).toHaveBeenCalledTimes(1);
  },
);
it("does not dispatch an already canceled request", async () => {
  const controller = new AbortController();
  controller.abort();
  const fetcher = transport();
  await expect(
    createCloudNativeRefresh(config(), fetcher)(input(), controller.signal),
  ).rejects.toThrow(error);
  expect(fetcher).not.toHaveBeenCalled();
});
it("cancels an uncooperative exchange and ignores its late result", async () => {
  let reply!: (value: Response) => void;
  const fetcher = transport(
    () =>
      new Promise((resolve) => {
        reply = resolve;
      }),
  );
  const controller = new AbortController();
  const task = createCloudNativeRefresh(config(), fetcher)(
    input(),
    controller.signal,
  );
  const refusal = expect(task).rejects.toThrow(error);
  controller.abort();
  await refusal;
  reply(Response.json(tokens()));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("uses one whole-operation deadline across exchange and stalled JWKS", async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn(async (url: string | URL | Request) => {
    if (String(url).endsWith("/oauth2/token")) {
      await new Promise((resolve) => setTimeout(resolve, 8000));
      return Response.json(tokens());
    }
    return await new Promise<Response>(() => {});
  });
  const task = createCloudNativeRefresh(config(), fetcher)(
    input(),
    new AbortController().signal,
  );
  const refusal = expect(task).rejects.toThrow(error);
  await vi.advanceTimersByTimeAsync(8001);
  expect(
    fetcher.mock.calls.some(([url]) => String(url).includes("jwks.json")),
  ).toBe(true);
  await vi.advanceTimersByTimeAsync(CLOUD_HTTP_DEADLINE_MS - 8001);
  await refusal;
});
it("withholds a result canceled during JWKS dispatch", async () => {
  const controller = new AbortController();
  const fetcher = vi.fn(async (url: string | URL | Request) => {
    if (String(url).endsWith("/oauth2/token")) return Response.json(tokens());
    controller.abort();
    return Response.json(syntheticPublicJwks());
  });
  await expect(
    createCloudNativeRefresh(config(), fetcher)(input(), controller.signal),
  ).rejects.toThrow(error);
});
