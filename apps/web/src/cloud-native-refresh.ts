import { CLOUD_HTTP_DEADLINE_MS, createCloudJSONSender } from "./cloud-json";
import {
  verifyCloudNativeTokenClaims,
  type CloudNativeTokenConfig,
} from "./cloud-native-tokens";

export interface CloudNativeRefreshConfig extends CloudNativeTokenConfig {
  providerOrigin: string;
}
export interface CloudNativeRefreshInput {
  ownerSubject: string;
  refreshCredential: string;
  originalNonce?: string;
}
export type CloudNativeRefreshResult = Readonly<{
  ownerSubject: string;
  accessToken: string;
  refreshCredential: string;
  expiresAt: number;
}>;
const unavailable = () => Error("Could not renew native Cloud credentials.");
const opaque = (value: unknown): value is string =>
  typeof value === "string" && /^[\x21-\x7e]{1,16384}$/.test(value);
function fields(value: unknown, keys: string[]) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(value, key))
  )
    throw unavailable();
}

/** Privileged I/O boundary. The caller owns Keychain CAS and session publication. */
export function createCloudNativeRefresh(
  input: CloudNativeRefreshConfig,
  fetcher: typeof fetch,
) {
  let config: CloudNativeRefreshConfig;
  try {
    fields(input, [
      "providerOrigin",
      "userPoolId",
      "clientId",
      "requiredScope",
    ]);
    config = structuredClone(input);
    const url = new URL(config.providerOrigin);
    if (
      url.protocol !== "https:" ||
      url.origin !== config.providerOrigin ||
      config.providerOrigin.length > 2048 ||
      url.username ||
      url.password ||
      typeof config.userPoolId !== "string" ||
      !/^us-east-1_[a-zA-Z0-9]+$/.test(config.userPoolId) ||
      typeof config.clientId !== "string" ||
      !/^[a-zA-Z0-9]{1,128}$/.test(config.clientId) ||
      typeof config.requiredScope !== "string" ||
      !/^[a-zA-Z0-9._:/-]{1,256}$/.test(config.requiredScope) ||
      config.requiredScope === "openid" ||
      typeof fetcher !== "function"
    )
      throw unavailable();
  } catch {
    throw unavailable();
  }
  return async (
    supplied: CloudNativeRefreshInput,
    signal: AbortSignal,
  ): Promise<CloudNativeRefreshResult> => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let rejectAbort!: () => void;
    const aborted = new Promise<never>((_, reject) => {
      rejectAbort = () => reject(unavailable());
    });
    void aborted.catch(() => {});
    const stop = () => {
      controller.abort();
      rejectAbort();
    };
    try {
      const hasNonce = Object.hasOwn(supplied, "originalNonce");
      fields(
        supplied,
        hasNonce
          ? ["ownerSubject", "refreshCredential", "originalNonce"]
          : ["ownerSubject", "refreshCredential"],
      );
      const value = structuredClone(supplied);
      if (
        typeof value.ownerSubject !== "string" ||
        !/^[a-zA-Z0-9][a-zA-Z0-9:_-]{0,255}$/.test(value.ownerSubject) ||
        !opaque(value.refreshCredential) ||
        (hasNonce &&
          (typeof value.originalNonce !== "string" ||
            !/^[a-zA-Z0-9_-]{43}$/.test(value.originalNonce)))
      )
        throw unavailable();
      signal.addEventListener("abort", stop, { once: true });
      timer = setTimeout(stop, CLOUD_HTTP_DEADLINE_MS);
      if (signal.aborted) stop();
      const check = () => controller.signal.throwIfAborted();
      check();
      const exchange = createCloudJSONSender(
        {
          origin: config.providerOrigin,
          lifetime: controller.signal,
          credentials: "omit",
          mode: "cors",
          headers: () => ({
            "Content-Type": "application/x-www-form-urlencoded",
          }),
        },
        () => ({
          path: "/oauth2/token",
          body: new URLSearchParams({
            grant_type: "refresh_token",
            client_id: config.clientId,
            refresh_token: value.refreshCredential,
          }).toString(),
        }),
        unavailable,
        fetcher,
      );
      const pending = (async () => {
        const reply = await exchange(null, controller.signal);
        check();
        const tokens = reply.body as Record<string, unknown>;
        if (
          reply.status !== 200 ||
          !tokens ||
          typeof tokens !== "object" ||
          Array.isArray(tokens) ||
          tokens.token_type !== "Bearer" ||
          typeof tokens.access_token !== "string" ||
          typeof tokens.id_token !== "string" ||
          (Object.hasOwn(tokens, "refresh_token") &&
            !opaque(tokens.refresh_token))
        )
          throw unavailable();
        const [identity, access] = await verifyCloudNativeTokenClaims(
          {
            userPoolId: config.userPoolId,
            clientId: config.clientId,
            requiredScope: config.requiredScope,
          },
          { idToken: tokens.id_token, accessToken: tokens.access_token },
          {
            kind: "refresh",
            ownerSubject: value.ownerSubject,
            ...(hasNonce ? { originalNonce: value.originalNonce! } : {}),
          },
          fetcher,
          controller.signal,
        );
        check();
        const expiresAt = Math.min(identity.exp, access.exp) * 1000;
        if (Date.now() >= expiresAt) throw unavailable();
        return Object.freeze({
          ownerSubject: identity.sub,
          accessToken: tokens.access_token,
          refreshCredential: Object.hasOwn(tokens, "refresh_token")
            ? (tokens.refresh_token as string)
            : value.refreshCredential,
          expiresAt,
        });
      })();
      return await Promise.race([pending, aborted]);
    } catch {
      throw unavailable();
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
      controller.abort();
    }
  };
}
