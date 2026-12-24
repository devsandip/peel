import { CognitoJwtVerifier } from "aws-jwt-verify";
import { SimpleJwksCache } from "aws-jwt-verify/jwk";
import { createCloudJSONSender } from "./cloud-json";

export interface CloudNativeTokenConfig {
  userPoolId: string;
  clientId: string;
  requiredScope: string;
}
export type CloudNativeTokenPolicy =
  | { kind: "sign-in"; nonce: string }
  | { kind: "refresh"; ownerSubject: string; originalNonce?: string };
type Claims = Readonly<{ sub: string; exp: number }>;
const unavailable = () => Error("Could not verify native Cloud credentials.");
const owner = (s: unknown): s is string =>
  typeof s === "string" && /^[a-zA-Z0-9][a-zA-Z0-9:_-]{0,255}$/.test(s);
const nonce = (s: unknown): s is string =>
  typeof s === "string" && /^[a-zA-Z0-9_-]{43}$/.test(s);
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
/** Verified claims only. The caller owns exchange, secure persistence and account lifetime. */
export async function verifyCloudNativeTokenClaims(
  input: CloudNativeTokenConfig,
  tokenInput: { idToken: string; accessToken: string },
  policyInput: CloudNativeTokenPolicy,
  fetcher: typeof fetch,
  signal: AbortSignal,
): Promise<readonly [Claims, Claims]> {
  try {
    fields(input, ["userPoolId", "clientId", "requiredScope"]);
    fields(tokenInput, ["idToken", "accessToken"]);
    const { userPoolId, clientId, requiredScope } = input;
    const { idToken, accessToken } = tokenInput;
    if (
      typeof userPoolId !== "string" ||
      !/^us-east-1_[a-zA-Z0-9]+$/.test(userPoolId) ||
      typeof clientId !== "string" ||
      !/^[a-zA-Z0-9]{1,128}$/.test(clientId) ||
      typeof requiredScope !== "string" ||
      !/^[a-zA-Z0-9._:/-]{1,256}$/.test(requiredScope) ||
      requiredScope === "openid" ||
      typeof idToken !== "string" ||
      !idToken ||
      idToken.length > 16384 ||
      typeof accessToken !== "string" ||
      !accessToken ||
      accessToken.length > 8185 ||
      typeof fetcher !== "function"
    )
      throw unavailable();
    let policy: CloudNativeTokenPolicy;
    if (policyInput?.kind === "sign-in") {
      fields(policyInput, ["kind", "nonce"]);
      if (!nonce(policyInput.nonce)) throw unavailable();
      policy = { kind: "sign-in", nonce: policyInput.nonce };
    } else if (policyInput?.kind === "refresh") {
      const hasNonce = Object.hasOwn(policyInput, "originalNonce");
      fields(
        policyInput,
        hasNonce
          ? ["kind", "ownerSubject", "originalNonce"]
          : ["kind", "ownerSubject"],
      );
      if (
        !owner(policyInput.ownerSubject) ||
        (hasNonce && !nonce(policyInput.originalNonce))
      )
        throw unavailable();
      policy = {
        kind: "refresh",
        ownerSubject: policyInput.ownerSubject,
        ...(hasNonce ? { originalNonce: policyInput.originalNonce } : {}),
      };
    } else throw unavailable();
    signal.throwIfAborted();
    const issuer = `https://cognito-idp.us-east-1.amazonaws.com/${userPoolId}`;
    const jwksSender = createCloudJSONSender(
      {
        origin: new URL(issuer).origin,
        lifetime: signal,
        credentials: "omit",
        mode: "cors",
        headers: () => ({}),
      },
      () => ({ path: `/${userPoolId}/.well-known/jwks.json` }),
      unavailable,
      fetcher,
    );
    const cache = new SimpleJwksCache({
      fetcher: {
        fetch: async (uri) => {
          if (uri !== `${issuer}/.well-known/jwks.json`) throw unavailable();
          const value = await jwksSender(null, signal);
          signal.throwIfAborted();
          if (value.status !== 200) throw unavailable();
          const bytes = new TextEncoder().encode(JSON.stringify(value.body));
          if (bytes.length > 128 * 1024) throw unavailable();
          return bytes.buffer;
        },
      },
    });
    const claims = ({
      header,
      payload,
    }: {
      header: { alg?: unknown };
      payload: { sub?: unknown; iat?: unknown; exp?: unknown };
    }) => {
      const now = Math.floor(Date.now() / 1000);
      if (
        header.alg !== "RS256" ||
        !owner(payload.sub) ||
        !Number.isSafeInteger(payload.iat) ||
        !Number.isSafeInteger(payload.exp) ||
        Number(payload.iat) < 0 ||
        Number(payload.iat) > now ||
        Number(payload.iat) >= Number(payload.exp) ||
        Number(payload.exp) <= now
      )
        throw unavailable();
      if (policy.kind === "refresh" && payload.sub !== policy.ownerSubject)
        throw unavailable();
    };
    const identity = CognitoJwtVerifier.create(
      {
        userPoolId,
        clientId,
        tokenUse: "id",
        includeRawJwtInErrors: false,
        graceSeconds: 0,
        customJwtCheck: (jwt) => {
          claims(jwt);
          if (policy.kind === "sign-in") {
            if (jwt.payload.nonce !== policy.nonce) throw unavailable();
          } else if (
            jwt.payload.nonce !== undefined &&
            (policy.originalNonce === undefined ||
              jwt.payload.nonce !== policy.originalNonce)
          )
            throw unavailable();
        },
      },
      { jwksCache: cache },
    );
    const credential = CognitoJwtVerifier.create(
      {
        userPoolId,
        clientId,
        tokenUse: "access",
        scope: requiredScope,
        includeRawJwtInErrors: false,
        graceSeconds: 0,
        customJwtCheck: claims,
      },
      { jwksCache: cache },
    );
    const [id, access] = await Promise.all([
      identity.verify(idToken),
      credential.verify(accessToken),
    ]);
    signal.throwIfAborted();
    if (id.sub !== access.sub) throw unavailable();
    return Object.freeze([
      Object.freeze({ sub: id.sub, exp: id.exp }),
      Object.freeze({ sub: access.sub, exp: access.exp }),
    ] as const);
  } catch {
    throw unavailable();
  }
}
