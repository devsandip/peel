import { CLOUD_NATIVE_CALLBACKS } from "../../../packages/cloud-protocol/src/native-auth-config";
import {
  verifyCloudNativeTokenClaims,
  type CloudNativeTokenConfig,
} from "./cloud-native-tokens";
import { createCloudJSONSender } from "./cloud-json";
export const NATIVE_CALLBACKS = CLOUD_NATIVE_CALLBACKS;
export interface CloudNativeLoginConfig extends CloudNativeTokenConfig {
  providerOrigin: string;
  callbackUri: string;
}
export type NativeAuthorize = (
  url: string,
  callbackUri: string,
  signal: AbortSignal,
) => Promise<string>;
const unavailable = () =>
  Error("Could not sign in to Cloud. Your notes remain on this device.");
const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
export function captureCloudNativeLoginConfig(
  input: CloudNativeLoginConfig,
  authorize: NativeAuthorize,
  fetcher: typeof fetch,
): CloudNativeLoginConfig {
  try {
    const config = structuredClone(input);
    const c = config,
      url = new URL(c.providerOrigin);
    if (
      Object.keys(c).length !== 5 ||
      url.protocol !== "https:" ||
      url.origin !== c.providerOrigin ||
      c.providerOrigin.length > 2048 ||
      url.username ||
      url.password ||
      typeof c.userPoolId !== "string" ||
      !/^us-east-1_[a-zA-Z0-9]+$/.test(c.userPoolId) ||
      typeof c.clientId !== "string" ||
      !/^[a-zA-Z0-9]{1,128}$/.test(c.clientId) ||
      typeof c.requiredScope !== "string" ||
      !/^[a-zA-Z0-9._:/-]{1,256}$/.test(c.requiredScope) ||
      c.requiredScope === "openid" ||
      !NATIVE_CALLBACKS.some((value) => value === c.callbackUri) ||
      typeof authorize !== "function" ||
      typeof fetcher !== "function"
    )
      throw unavailable();
    return Object.freeze(config);
  } catch {
    throw unavailable();
  }
}

export type VerifiedNativeGrant = Readonly<{
  claims: Awaited<ReturnType<typeof verifyCloudNativeTokenClaims>>;
  accessToken: string;
  nonce: string;
  refreshToken?: string;
}>;
/** Privileged verified grant only. The caller owns deadlines, storage and account publication. */
export async function exchangeCloudNativeSignIn(
  input: CloudNativeLoginConfig,
  authorize: NativeAuthorize,
  fetcher: typeof fetch,
  signal: AbortSignal,
  requireRefresh = false,
): Promise<VerifiedNativeGrant> {
  const c = captureCloudNativeLoginConfig(input, authorize, fetcher);
  let rejectAbort!: () => void;
  const aborted = new Promise<never>((_, reject) => {
    rejectAbort = () => reject(unavailable());
  });
  void aborted.catch(() => {});
  const check = () => signal.throwIfAborted();
  signal.addEventListener("abort", rejectAbort, { once: true });
  try {
    check();
    const state = random(),
      verifier = random(),
      nonce = random();
    const challenge = base64url(
      new Uint8Array(
        await Promise.race([
          crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
          aborted,
        ]),
      ),
    );
    check();
    const url = new URL("/oauth2/authorize", c.providerOrigin);
    url.search = new URLSearchParams({
      response_type: "code",
      client_id: c.clientId,
      redirect_uri: c.callbackUri,
      scope: `openid ${c.requiredScope}`,
      state,
      nonce,
      code_challenge_method: "S256",
      code_challenge: challenge,
    }).toString();
    const callback = await Promise.race([
      authorize(url.href, c.callbackUri, signal),
      aborted,
    ]);
    check();
    if (
      typeof callback !== "string" ||
      callback.length > 8192 ||
      /[\u0000-\u0020\u007f]/.test(callback)
    )
      throw unavailable();
    const reply = new URL(callback);
    if (
      reply.href.includes("#") ||
      reply.href.split("?")[0] !== c.callbackUri ||
      reply.searchParams.get("state") !== state
    )
      throw unavailable();
    const allowed = [
      "state",
      "code",
      "error",
      "error_description",
      "error_uri",
    ];
    for (const name of reply.searchParams.keys())
      if (
        !allowed.includes(name) ||
        reply.searchParams.getAll(name).length !== 1
      )
        throw unavailable();
    const code = reply.searchParams.get("code");
    if (
      !code ||
      !/^[\x21-\x7e]{1,4096}$/.test(code) ||
      ["error", "error_description", "error_uri"].some((name) =>
        reply.searchParams.has(name),
      )
    )
      throw unavailable();
    const policy = {
      origin: c.providerOrigin,
      lifetime: signal,
      credentials: "omit" as const,
      mode: "cors" as const,
      headers: () => ({
        "Content-Type": "application/x-www-form-urlencoded",
      }),
    };
    const exchange = createCloudJSONSender(
      policy,
      () => ({
        path: "/oauth2/token",
        body: new URLSearchParams({
          grant_type: "authorization_code",
          client_id: c.clientId,
          redirect_uri: c.callbackUri,
          code,
          code_verifier: verifier,
        }).toString(),
      }),
      unavailable,
      fetcher,
    );
    const tokenReply = await exchange(null, signal);
    check();
    const tokens = tokenReply.body as Record<string, unknown>;
    if (
      tokenReply.status !== 200 ||
      !tokens ||
      typeof tokens !== "object" ||
      Array.isArray(tokens) ||
      typeof tokens.access_token !== "string" ||
      tokens.access_token.length > 8185 ||
      typeof tokens.id_token !== "string" ||
      tokens.id_token.length > 16384 ||
      tokens.token_type !== "Bearer"
    )
      throw unavailable();
    const [identity, credential] = await Promise.race([
      verifyCloudNativeTokenClaims(
        {
          userPoolId: c.userPoolId,
          clientId: c.clientId,
          requiredScope: c.requiredScope,
        },
        { idToken: tokens.id_token, accessToken: tokens.access_token },
        { kind: "sign-in", nonce },
        fetcher,
        signal,
      ),
      aborted,
    ]);
    check();
    if (identity.sub !== credential.sub) throw unavailable();

    if (
      requireRefresh &&
      (typeof tokens.refresh_token !== "string" ||
        !/^[\x21-\x7e]{1,8192}$/.test(tokens.refresh_token))
    )
      throw unavailable();
    return Object.freeze({
      claims: Object.freeze([identity, credential] as const),
      accessToken: tokens.access_token,
      nonce,
      ...(requireRefresh
        ? { refreshToken: tokens.refresh_token as string }
        : {}),
    });
  } catch {
    throw unavailable();
  } finally {
    signal.removeEventListener("abort", rejectAbort);
  }
}
