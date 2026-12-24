import type { CloudMutationSender } from "./cloud-note-upload";
import { createCloudWebJSONSender } from "./cloud-web-json";
import { encodeCloudMutationRequest } from "./cloud-wire-requests";
import type { CloudMutationRequest } from "../../../packages/cloud-protocol/src/server";

const unavailable = () => Error("Cloud upload transport unavailable");
/** No session/paid grant: the parent binds this sender to its authenticated lifetime. */
export function createCloudMutationWebSender(
  input: { origin: string; csrfToken: string },
  fetcher: typeof fetch = globalThis.fetch.bind(globalThis),
): CloudMutationSender {
  return createCloudWebJSONSender<CloudMutationRequest>(
    input,
    (request) => encodeCloudMutationRequest(request, unavailable),
    unavailable,
    fetcher,
  );
}
