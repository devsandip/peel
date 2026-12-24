import {
  createCloudJSONSender,
  CLOUD_HTTP_DEADLINE_MS,
  type EncodedCloudRequest,
} from "./cloud-json";

export const CLOUD_WEB_DEADLINE_MS = CLOUD_HTTP_DEADLINE_MS;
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

/** Internal shared browser JSON transport. The parent owns authenticated context. */
export function createCloudWebJSONSender<T>(
  input: { origin: string; csrfToken: string },
  encode: (request: T) => EncodedCloudRequest | Promise<EncodedCloudRequest>,
  unavailable: () => Error,
  fetcher: typeof fetch = globalThis.fetch.bind(globalThis),
): (
  request: T,
  signal: AbortSignal,
) => Promise<{ status: number; body: unknown }> {
  const config = structuredClone(input);
  fields(config, ["origin", "csrfToken"], unavailable);
  let origin: URL;
  try {
    origin = new URL(config.origin);
  } catch {
    throw unavailable();
  }
  if (
    origin.origin !== config.origin ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash ||
    (origin.protocol !== "https:" &&
      !(
        origin.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)
      )) ||
    typeof config.csrfToken !== "string" ||
    !/^[a-zA-Z0-9_-]{43}$/.test(config.csrfToken) ||
    typeof fetcher !== "function"
  )
    throw unavailable();
  return createCloudJSONSender(
    {
      origin: config.origin,
      credentials: "same-origin",
      mode: "same-origin",
      headers: () => ({ "x-peel-csrf": config.csrfToken }),
    },
    encode,
    unavailable,
    fetcher,
  );
}
