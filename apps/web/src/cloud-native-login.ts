import { CLOUD_NATIVE_CALLBACKS } from "../../../packages/cloud-protocol/src/native-auth-config";
import { CognitoJwtVerifier } from "aws-jwt-verify";
import { SimpleJwksCache } from "aws-jwt-verify/jwk";
import type { CloudNativeSession } from "./cloud-native-http";
import { createCloudJSONSender } from "./cloud-json";

export const NATIVE_CALLBACKS = CLOUD_NATIVE_CALLBACKS;
export interface CloudNativeLoginConfig {
  providerOrigin: string;
  userPoolId: string;
  clientId: string;
  requiredScope: string;
  callbackUri: string;
}
export type NativeAuthorize = (
  url: string,
  callbackUri: string,
  signal: AbortSignal,
) => Promise<string>;
export type NativeLoginView = Readonly<{
  kind:
    | "signed-out"
    | "signing-in"
    | "signed-in"
    | "sign-in-required"
    | "unavailable"
    | "canceled";
  ownerSubject?: string;
}>;
const unavailable = () =>
  Error("Could not sign in to Cloud. Your notes remain on this device.");
const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
export const NATIVE_LOGIN_DEADLINE_MS = 300_000;

/** Owns one volatile account session. Native browser/HTTP and configuration are caller-owned. */
export class CloudNativeLogin {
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
    try {
      this.config = structuredClone(input);
      const c = this.config,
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
    } catch {
      throw unavailable();
    }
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
      check();
      const c = this.config,
        state = random(),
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
        this.authorize(url.href, c.callbackUri, signal),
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
        this.fetcher,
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
      const issuer = `https://cognito-idp.us-east-1.amazonaws.com/${c.userPoolId}`;
      const jwksSender = createCloudJSONSender(
        {
          origin: new URL(issuer).origin,
          lifetime: signal,
          credentials: "omit",
          mode: "cors",
          headers: () => ({}),
        },
        () => ({ path: `/${c.userPoolId}/.well-known/jwks.json` }),
        unavailable,
        this.fetcher,
      );
      const cache = new SimpleJwksCache({
        fetcher: {
          fetch: async (uri) => {
            if (uri !== `${issuer}/.well-known/jwks.json`) throw unavailable();
            const value = await jwksSender(null, signal);
            check();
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
          typeof payload.sub !== "string" ||
          !/^[a-zA-Z0-9][a-zA-Z0-9:_-]{0,255}$/.test(payload.sub) ||
          !Number.isSafeInteger(payload.iat) ||
          !Number.isSafeInteger(payload.exp) ||
          Number(payload.iat) < 0 ||
          Number(payload.iat) > now ||
          Number(payload.iat) >= Number(payload.exp) ||
          Number(payload.exp) <= now
        )
          throw unavailable();
      };
      const id = CognitoJwtVerifier.create(
        {
          userPoolId: c.userPoolId,
          clientId: c.clientId,
          tokenUse: "id",
          includeRawJwtInErrors: false,
          graceSeconds: 0,
          customJwtCheck: (jwt) => {
            claims(jwt);
            if (jwt.payload.nonce !== nonce) throw unavailable();
          },
        },
        { jwksCache: cache },
      );
      const access = CognitoJwtVerifier.create(
        {
          userPoolId: c.userPoolId,
          clientId: c.clientId,
          tokenUse: "access",
          scope: c.requiredScope,
          includeRawJwtInErrors: false,
          graceSeconds: 0,
          customJwtCheck: claims,
        },
        { jwksCache: cache },
      );
      const [identity, credential] = await Promise.race([
        Promise.all([
          id.verify(tokens.id_token),
          access.verify(tokens.access_token),
        ]),
        aborted,
      ]);
      check();
      if (identity.sub !== credential.sub) throw unavailable();
      const expiresAt = Math.min(identity.exp, credential.exp) * 1000;
      let accessToken = tokens.access_token,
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
