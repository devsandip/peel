import type {
  CloudDownloadRequest,
  CloudDownloadSender,
} from "./cloud-library-download";
import { encodeCloudDownloadRequest } from "./cloud-wire-requests";
import {
  createCloudWebJSONSender,
  CLOUD_WEB_DEADLINE_MS,
} from "./cloud-web-json";

export const CLOUD_DOWNLOAD_DEADLINE_MS = CLOUD_WEB_DEADLINE_MS;
const unavailable = () => Error("Cloud download transport unavailable");
/** Browser transport only. The parent supplies its trusted origin and issued CSRF. */
export function createCloudDownloadWebSender(
  input: { origin: string; csrfToken: string },
  fetcher: typeof fetch = globalThis.fetch.bind(globalThis),
): CloudDownloadSender {
  return createCloudWebJSONSender<CloudDownloadRequest>(
    input,
    (request) => encodeCloudDownloadRequest(request, unavailable),
    unavailable,
    fetcher,
  );
}
