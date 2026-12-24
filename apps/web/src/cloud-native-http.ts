import {
  validateCloudScope,
  type CloudScope,
} from "../../../packages/cloud-protocol/src/durable";
import type { CloudMutationSender } from "./cloud-note-upload";
import type { CloudDownloadSender } from "./cloud-library-download";
import { CloudLibraryContextReadError } from "./cloud-library-context-web";
import { createCloudJSONSender } from "./cloud-json";
import {
  encodeCloudDownloadRequest,
  encodeCloudMutationRequest,
} from "./cloud-wire-requests";

export interface CloudNativeCredential {
  ownerSubject: string;
  sessionId: string;
  accessToken: string;
}
export interface CloudNativeSession {
  ownerSubject: string;
  sessionId: string;
  signal: AbortSignal;
  credential: (signal: AbortSignal) => Promise<CloudNativeCredential>;
}
const unavailable = () => Error("Cloud native transport unavailable");
function fields(value: object, keys: string[]) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(value, key))
  )
    throw unavailable();
}

/** Caller owns native HTTP/authentication. Abort the lifetime on every sign-out or account switch. */
export function createCloudNativeHTTP(
  input: { origin: string },
  session: CloudNativeSession,
  fetcher: typeof fetch,
) {
  let origin: string,
    ownerSubject: string,
    sessionId: string,
    lifetime: AbortSignal,
    credential: CloudNativeSession["credential"];
  try {
    fields(input, ["origin"]);
    const url = new URL(input.origin);
    fields(session, ["ownerSubject", "sessionId", "signal", "credential"]);
    if (
      url.protocol !== "https:" ||
      url.origin !== input.origin ||
      url.username ||
      url.password ||
      typeof fetcher !== "function" ||
      typeof session.sessionId !== "string" ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(session.sessionId) ||
      typeof session.credential !== "function" ||
      typeof session.signal?.aborted !== "boolean" ||
      typeof session.signal.addEventListener !== "function" ||
      typeof session.signal.removeEventListener !== "function"
    )
      throw unavailable();
    ownerSubject = validateCloudScope({
      version: 1,
      ownerSubject: session.ownerSubject,
      collectionId: "scope-validation",
      modeGeneration: 1,
    }).ownerSubject;
    origin = input.origin;
    sessionId = session.sessionId;
    lifetime = session.signal;
    credential = session.credential;
  } catch {
    throw unavailable();
  }
  const policy = {
    origin,
    lifetime,
    credentials: "omit" as const,
    mode: "cors" as const,
    headers: async (signal: AbortSignal) => {
      signal.throwIfAborted();
      const value = structuredClone(await credential(signal));
      signal.throwIfAborted();
      fields(value, ["ownerSubject", "sessionId", "accessToken"]);
      // Binding metadata comes from the caller's authenticated credential provider.
      // It is not a grant; the server verifies the token and entitlement.
      if (
        value.ownerSubject !== ownerSubject ||
        value.sessionId !== sessionId ||
        typeof value.accessToken !== "string" ||
        value.accessToken.length > 8185 ||
        !/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/.test(
          value.accessToken,
        )
      )
        throw unavailable();
      // Defensive routing check only. The server remains the token verifier.
      const payload = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(
          Uint8Array.from(
            atob(
              value.accessToken
                .split(".")[1]
                .replace(/-/g, "+")
                .replace(/_/g, "/"),
            ),
            (character) => character.charCodeAt(0),
          ),
        ),
      );
      if (
        !payload ||
        typeof payload !== "object" ||
        Array.isArray(payload) ||
        payload.sub !== ownerSubject
      )
        throw unavailable();
      return { Authorization: `Bearer ${value.accessToken}` };
    },
  };
  function captureScope(inputScope: CloudScope) {
    try {
      const scope = validateCloudScope(inputScope);
      if (scope.ownerSubject !== ownerSubject || lifetime.aborted)
        throw unavailable();
      return Object.freeze(scope);
    } catch {
      throw unavailable();
    }
  }
  const context = createCloudJSONSender<null>(
    policy,
    () => ({ path: "/v1/library-context" }),
    unavailable,
    fetcher,
  );
  return Object.freeze({
    async readContext(signal: AbortSignal): Promise<Readonly<CloudScope>> {
      const reply = await context(null, signal);
      if (signal.aborted || lifetime.aborted) throw unavailable();
      if (reply.status !== 200)
        throw new CloudLibraryContextReadError(
          reply.status === 401 ? "sign-in-required" : "paused",
        );
      return captureScope(reply.body as CloudScope);
    },
    mutationSender(inputScope: CloudScope): CloudMutationSender {
      const scope = captureScope(inputScope);
      return createCloudJSONSender(
        policy,
        (request) => {
          if (
            request?.collectionId !== scope.collectionId ||
            request.modeGeneration !== scope.modeGeneration
          )
            throw unavailable();
          return encodeCloudMutationRequest(request, unavailable);
        },
        unavailable,
        fetcher,
      );
    },
    downloadSender(inputScope: CloudScope): CloudDownloadSender {
      const scope = captureScope(inputScope);
      return createCloudJSONSender(
        policy,
        (request) => {
          if (
            request?.kind === "bootstrap" &&
            (request.scope?.collectionId !== scope.collectionId ||
              request.scope.modeGeneration !== scope.modeGeneration)
          )
            throw unavailable();
          return encodeCloudDownloadRequest(request, unavailable);
        },
        unavailable,
        fetcher,
      );
    },
  });
}
