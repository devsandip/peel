import { expect, it, vi } from "vitest";
import {
  verifyCloudNativeTokenClaims,
  type CloudNativeTokenPolicy,
} from "../../apps/web/src/cloud-native-tokens";
import {
  syntheticAccessToken,
  syntheticCognito,
  syntheticPublicJwks,
} from "../fixtures/cloud-auth";
const owner = "synthetic-refresh-owner",
  nonce = "n".repeat(43);
const config = () => ({
  userPoolId: syntheticCognito.userPoolId,
  clientId: syntheticCognito.clientIds[0],
  requiredScope: syntheticCognito.requiredScope,
});
const failure = /^Could not verify native Cloud credentials\.$/;
function pair(id: object = {}, access: object = {}) {
  return {
    idToken: syntheticAccessToken(owner, {
      token_use: "id",
      client_id: undefined,
      scope: undefined,
      aud: config().clientId,
      ...id,
    }),
    accessToken: syntheticAccessToken(owner, access),
  };
}
const fetcher = () =>
  vi.fn(async (url, init) => {
    expect(String(url)).toBe(
      `https://cognito-idp.us-east-1.amazonaws.com/${config().userPoolId}/.well-known/jwks.json`,
    );
    expect(init.credentials).toBe("omit");
    expect(init.redirect).toBe("error");
    expect(new Headers(init.headers).get("cookie")).toBeNull();
    return Response.json(syntheticPublicJwks());
  }) as unknown as typeof fetch;
const verify = (
  tokens = pair(),
  policy: CloudNativeTokenPolicy = { kind: "refresh", ownerSubject: owner },
  request = fetcher(),
) =>
  verifyCloudNativeTokenClaims(
    config(),
    tokens,
    policy,
    request,
    new AbortController().signal,
  );
it("returns immutable minimal claims for a same-owner verified refresh pair without retaining tokens", async () => {
  const tokens = pair(),
    result = await verify(tokens);
  expect(result.map((x) => x.sub)).toEqual([owner, owner]);
  expect(
    result.every(
      (x) => Number.isSafeInteger(x.exp) && x.exp > Date.now() / 1000,
    ),
  ).toBe(true);
  expect(Object.isFrozen(result)).toBe(true);
  expect(result.every(Object.isFrozen)).toBe(true);
  expect(result.map(Object.keys)).toEqual([
    ["sub", "exp"],
    ["sub", "exp"],
  ]);
  expect(JSON.stringify(result)).not.toContain(tokens.accessToken);
});
it.each([
  ["initial matching", { kind: "sign-in", nonce }, nonce, true],
  ["initial absent", { kind: "sign-in", nonce }, undefined, false],
  ["initial different", { kind: "sign-in", nonce }, "m".repeat(43), false],
  [
    "refresh matching captured",
    { kind: "refresh", ownerSubject: owner, originalNonce: nonce },
    nonce,
    true,
  ],
  [
    "refresh absent with captured",
    { kind: "refresh", ownerSubject: owner, originalNonce: nonce },
    undefined,
    true,
  ],
  [
    "refresh unexpected",
    { kind: "refresh", ownerSubject: owner },
    nonce,
    false,
  ],
  [
    "refresh different captured",
    { kind: "refresh", ownerSubject: owner, originalNonce: nonce },
    "m".repeat(43),
    false,
  ],
] as const)(
  "applies explicit nonce policy: %s",
  async (_name, policy, claim, passes) => {
    const task = verify(pair({ nonce: claim }), policy);
    if (passes) expect((await task)[0].sub).toBe(owner);
    else await expect(task).rejects.toThrow(failure);
  },
);
it.each(["id", "access", "both"])(
  "refuses a different signed owner in %s",
  async (part) => {
    const id = part === "id" || part === "both" ? { sub: "other-owner" } : {};
    const access =
      part === "access" || part === "both" ? { sub: "other-owner" } : {};
    await expect(verify(pair(id, access))).rejects.toThrow(failure);
  },
);
it.each([
  "signature",
  "scope",
  "client",
  "expiry",
  "future-issued",
  "token-use",
])("preserves standard-library rejection: %s", async (kind) => {
  let tokens = pair();
  if (kind === "scope") tokens = pair({}, { scope: "other/scope" });
  if (kind === "client") tokens = pair({ aud: "otherClient" });
  if (kind === "expiry")
    tokens = pair({}, { exp: Math.floor(Date.now() / 1000) - 1 });
  if (kind === "future-issued")
    tokens = pair({}, { iat: Math.floor(Date.now() / 1000) + 60 });
  if (kind === "token-use") tokens = pair({}, { token_use: "id" });
  if (kind === "signature") {
    const parts = tokens.accessToken.split(".");
    parts[2] = (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1);
    tokens.accessToken = parts.join(".");
  }
  await expect(verify(tokens)).rejects.toThrow(failure);
});
it("refuses malformed configuration, bounds and policies before JWKS I/O", async () => {
  const call = fetcher(),
    tokens = pair();
  const cases: [any, any, any][] = [
    [
      { ...config(), clientSecret: "synthetic-never-allowed" },
      tokens,
      { kind: "refresh", ownerSubject: owner },
    ],
    [
      { ...config(), userPoolId: "other-region_pool" },
      tokens,
      { kind: "refresh", ownerSubject: owner },
    ],
    [
      config(),
      { ...tokens, accessToken: "x".repeat(8186) },
      { kind: "refresh", ownerSubject: owner },
    ],
    [
      config(),
      { ...tokens, idToken: "x".repeat(16385) },
      { kind: "refresh", ownerSubject: owner },
    ],
    [config(), tokens, { kind: "refresh" }],
    [
      config(),
      tokens,
      { kind: "refresh", ownerSubject: owner, originalNonce: "" },
    ],
    [config(), tokens, { kind: "sign-in", nonce, ownerSubject: owner }],
  ];
  for (const [c, t, p] of cases)
    await expect(
      verifyCloudNativeTokenClaims(c, t, p, call, new AbortController().signal),
    ).rejects.toThrow(failure);
  expect(call).not.toHaveBeenCalled();
});
it("cancels stalled JWKS without publishing a late verified owner", async () => {
  let entered!: () => void;
  const start = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const controller = new AbortController();
  const call = vi.fn(async () => {
    entered();
    return new Promise<Response>(() => {});
  }) as unknown as typeof fetch;
  const task = verifyCloudNativeTokenClaims(
    config(),
    pair(),
    { kind: "refresh", ownerSubject: owner },
    call,
    controller.signal,
  );
  const check = expect(task).rejects.toThrow(failure);
  await start;
  controller.abort();
  await check;
});
