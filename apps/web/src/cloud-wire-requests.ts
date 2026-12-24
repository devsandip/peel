import { verifyMutationHash } from "../../../packages/cloud-protocol/src/index";
import type { CloudMutationRequest } from "../../../packages/cloud-protocol/src/server";
import { validatePullLocation } from "../../../packages/cloud-protocol/src/pull";
import type { CloudDownloadRequest } from "./cloud-library-download";
import type { EncodedCloudRequest } from "./cloud-json";
function fields(value: object, keys: string[], unavailable: () => Error) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(value, key))
  )
    throw unavailable();
}

export async function encodeCloudMutationRequest(
  request: CloudMutationRequest,
  unavailable: () => Error,
): Promise<EncodedCloudRequest> {
  const keys = ["version", "collectionId", "modeGeneration", "mutation"];
  if (
    !request ||
    typeof request !== "object" ||
    Array.isArray(request) ||
    Object.keys(request).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(request, key)) ||
    request.version !== 1 ||
    typeof request.collectionId !== "string" ||
    !/^[a-zA-Z0-9-]{1,128}$/.test(request.collectionId) ||
    !Number.isSafeInteger(request.modeGeneration) ||
    request.modeGeneration < 1 ||
    (request.mutation?.snapshot &&
      request.mutation.snapshot.collectionId !== request.collectionId) ||
    !(await verifyMutationHash(request.mutation))
  )
    throw unavailable();
  return { path: "/v1/mutations", body: JSON.stringify(request) };
}
export function encodeCloudDownloadRequest(
  request: CloudDownloadRequest,
  unavailable: () => Error,
): EncodedCloudRequest {
  let path: string, body: string | undefined;
  if (request.kind === "bootstrap") {
    fields(request, ["kind", "scope"], unavailable);
    fields(
      request.scope,
      ["version", "collectionId", "modeGeneration"],
      unavailable,
    );
    if (
      request.scope.version !== 1 ||
      typeof request.scope.collectionId !== "string" ||
      !/^[a-zA-Z0-9-]{1,128}$/.test(request.scope.collectionId) ||
      !Number.isSafeInteger(request.scope.modeGeneration) ||
      request.scope.modeGeneration < 1
    )
      throw unavailable();
    path = "/v1/sync/bootstrap";
    body = JSON.stringify(request.scope);
  } else if (request.kind === "resume") {
    fields(request, ["kind", "checkpoint"], unavailable);
    if (
      typeof request.checkpoint !== "string" ||
      !request.checkpoint.length ||
      request.checkpoint.length > 4096
    )
      throw unavailable();
    path = `/v1/sync?${new URLSearchParams({ after: request.checkpoint })}`;
  } else if (request.kind === "page") {
    fields(request, ["kind", "location"], unavailable);
    const location = validatePullLocation(request.location);
    path = `${location.kind === "heads" ? "/v1/notes" : "/v1/sync"}?${new URLSearchParams({ pageToken: location.token, limit: "32" })}`;
  } else throw unavailable();
  return { path, body };
}
