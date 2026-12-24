import { CLOUD_PAGE_WIRE_BYTES } from "../../../packages/cloud-protocol/src/pull";
import { MAX_CLOUD_REQUEST_BYTES } from "../../../packages/cloud-protocol/src/server-http";

export const CLOUD_HTTP_DEADLINE_MS = 10_000;
export type EncodedCloudRequest = {
  path: string;
  body?: string;
  method?: "GET" | "POST";
};
/** Internal I/O engine. Wrappers validate and capture their authentication policy. */
export function createCloudJSONSender<T>(
  config: {
    origin: string;
    credentials: RequestCredentials;
    mode: RequestMode;
    headers: (
      signal: AbortSignal,
    ) => Record<string, string> | Promise<Record<string, string>>;
    lifetime?: AbortSignal;
  },
  encode: (request: T) => EncodedCloudRequest | Promise<EncodedCloudRequest>,
  unavailable: () => Error,
  fetcher: typeof fetch,
): (
  request: T,
  signal: AbortSignal,
) => Promise<{ status: number; body: unknown }> {
  const origin = new URL(config.origin);
  return async (inputRequest, signal) => {
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    const controller = new AbortController();
    let rejectAbort!: () => void;
    const aborted = new Promise<never>((_, reject) => {
      rejectAbort = () => reject(unavailable());
    });
    void aborted.catch(() => {});
    const stop = () => {
      controller.abort();
      rejectAbort();
      void reader?.cancel().catch(() => {});
    };
    const timer = setTimeout(stop, CLOUD_HTTP_DEADLINE_MS);
    signal.addEventListener("abort", stop, { once: true });
    config.lifetime?.addEventListener("abort", stop, { once: true });
    try {
      if (signal.aborted || config.lifetime?.aborted) stop();
      controller.signal.throwIfAborted();
      const prepared = encode(structuredClone(inputRequest));
      // Keep synchronous download dispatch unchanged; mutations verify hashes asynchronously.
      const encoded =
        prepared instanceof Promise
          ? await Promise.race([prepared, aborted])
          : prepared;
      controller.signal.throwIfAborted();
      const target = new URL(encoded.path, origin),
        body = encoded.body,
        method = encoded.method ?? (body === undefined ? "GET" : "POST");
      if (
        (encoded.method !== undefined &&
          !["GET", "POST"].includes(encoded.method)) ||
        (method === "GET" && body !== undefined) ||
        !encoded.path.startsWith("/") ||
        encoded.path.startsWith("//") ||
        target.origin !== config.origin ||
        target.username ||
        target.password ||
        target.hash ||
        (body !== undefined &&
          (typeof body !== "string" ||
            new TextEncoder().encode(body).length > MAX_CLOUD_REQUEST_BYTES))
      )
        throw unavailable();
      const preparedHeaders = config.headers(controller.signal);
      const headers =
        preparedHeaders instanceof Promise
          ? await Promise.race([preparedHeaders, aborted])
          : preparedHeaders;
      controller.signal.throwIfAborted();
      const received = Promise.resolve(
        fetcher(target.href, {
          method,
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            ...headers,
          },
          ...(body === undefined ? {} : { body }),
          credentials: config.credentials,
          mode: config.mode,
          redirect: "error",
          referrerPolicy: "no-referrer",
          cache: "no-store",
          signal: controller.signal,
        }),
      );
      void received.then(
        (response) => {
          if (controller.signal.aborted)
            void response.body?.cancel().catch(() => {});
        },
        () => {},
      );
      const response = await Promise.race([received, aborted]);
      controller.signal.throwIfAborted();
      if (response.body) reader = response.body.getReader();
      const length = response.headers.get("content-length");
      if (
        response.redirected ||
        (response.status >= 300 && response.status < 400) ||
        (response.url && new URL(response.url).origin !== config.origin) ||
        !/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8")\s*)?$/i.test(
          response.headers.get("content-type") ?? "",
        ) ||
        (length !== null &&
          (!/^\d+$/.test(length) || Number(length) > CLOUD_PAGE_WIRE_BYTES)) ||
        !reader
      )
        throw unavailable();
      const bytes = new Uint8Array(CLOUD_PAGE_WIRE_BYTES);
      const bodyReader = reader;
      // Race one whole body operation, not each chunk: abort handlers stay bounded.
      const consume = async () => {
        let size = 0;
        for (;;) {
          const chunk = await bodyReader.read();
          controller.signal.throwIfAborted();
          if (chunk.done) break;
          if (size + chunk.value.byteLength > bytes.length) throw unavailable();
          bytes.set(chunk.value, size);
          size += chunk.value.byteLength;
        }
        return JSON.parse(
          new TextDecoder("utf-8", { fatal: true }).decode(
            bytes.subarray(0, size),
          ),
        );
      };
      const responseBody = await Promise.race([consume(), aborted]);
      controller.signal.throwIfAborted();
      return { status: response.status, body: responseBody };
    } catch {
      stop();
      throw unavailable();
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      config.lifetime?.removeEventListener("abort", stop);
      try {
        reader?.releaseLock();
      } catch {
        /* A canceled pending read may already have released the reader. */
      }
    }
  };
}
