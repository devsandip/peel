import { invoke } from "@tauri-apps/api/core";
import { CLOUD_PAGE_WIRE_BYTES } from "../../../packages/cloud-protocol/src/pull";
import { MAX_CLOUD_REQUEST_BYTES } from "../../../packages/cloud-protocol/src/server-http";
type Call = <T>(command: string, args: Record<string, unknown>) => Promise<T>;
export const APPLE_HTTP_DEADLINE_MS = 10_000;
const unavailable = () => Error("Native Cloud HTTP unavailable.");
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
/** Native bundled public configuration grants destinations; IPC never supplies that policy. */
export function createAppleNativeFetch(call: Call = invoke): typeof fetch {
  return async (input, init) => {
    let registered = false;
    const requestId = crypto.randomUUID();
    const controller = new AbortController();
    let signal: AbortSignal | null | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let rejectAbort!: () => void;
    const aborted = new Promise<never>((_, reject) => {
      rejectAbort = () => reject(unavailable());
    });
    void aborted.catch(() => {});
    const cancel = async () => {
      try {
        await call<void>("native_cloud_cancel_http", { requestId });
      } catch {
        /* Cleanup never exposes platform errors. */
      }
    };
    const stop = () => {
      controller.abort();
      rejectAbort();
      if (registered) void cancel();
    };
    try {
      if (
        (typeof input !== "string" && !(input instanceof URL)) ||
        !init ||
        Object.keys(init).some(
          (key) =>
            ![
              "method",
              "headers",
              "body",
              "signal",
              "credentials",
              "mode",
              "redirect",
              "referrerPolicy",
              "cache",
            ].includes(key),
        ) ||
        init.credentials !== "omit" ||
        init.mode !== "cors" ||
        init.redirect !== "error" ||
        init.referrerPolicy !== "no-referrer" ||
        init.cache !== "no-store" ||
        !["GET", "POST"].includes(init.method ?? "") ||
        (init.body !== undefined && typeof init.body !== "string") ||
        (init.method === "GET" && init.body !== undefined)
      )
        throw unavailable();
      const url = new URL(String(input));
      if (
        url.protocol !== "https:" ||
        url.href !== String(input) ||
        url.username ||
        url.password ||
        url.hash ||
        url.href.length > 16384
      )
        throw unavailable();
      const headers = Object.fromEntries(new Headers(init.headers));
      if (
        Object.keys(headers).some(
          (key) => !["accept", "content-type", "authorization"].includes(key),
        ) ||
        Object.values(headers).some((value) => value.length > 8192) ||
        (typeof init.body === "string" &&
          new TextEncoder().encode(init.body).length > MAX_CLOUD_REQUEST_BYTES)
      )
        throw unavailable();
      const request = {
        url: url.href,
        method: init.method,
        headers,
        body: init.body ?? null,
      };
      const candidate = init.signal;
      if (
        candidate != null &&
        (typeof candidate.aborted !== "boolean" ||
          typeof candidate.addEventListener !== "function" ||
          typeof candidate.removeEventListener !== "function")
      )
        throw unavailable();
      signal = candidate;
      signal?.addEventListener("abort", stop, { once: true });
      timer = setTimeout(stop, APPLE_HTTP_DEADLINE_MS);
      if (signal?.aborted) stop();
      controller.signal.throwIfAborted();
      const result = Promise.resolve(
        call<unknown>("native_cloud_begin_http", { requestId, request }),
      ).then(async (ack) => {
        registered = true;
        if (ack != null || controller.signal.aborted) {
          await cancel();
          throw unavailable();
        }
        return call<unknown>("native_cloud_finish_http", { requestId });
      });
      const reply = structuredClone(await Promise.race([result, aborted])) as {
        url: string;
        status: number;
        contentType: string | null;
        contentLength: string | null;
        bodyBase64: string;
      };
      controller.signal.throwIfAborted();
      fields(reply, [
        "url",
        "status",
        "contentType",
        "contentLength",
        "bodyBase64",
      ]);
      if (
        reply.url !== request.url ||
        !Number.isInteger(reply.status) ||
        reply.status < 200 ||
        reply.status > 599 ||
        (reply.status >= 300 && reply.status < 400) ||
        (reply.contentType !== null &&
          (typeof reply.contentType !== "string" ||
            reply.contentType.length > 256)) ||
        (reply.contentLength !== null &&
          (typeof reply.contentLength !== "string" ||
            !/^\d{1,20}$/.test(reply.contentLength) ||
            Number(reply.contentLength) > CLOUD_PAGE_WIRE_BYTES)) ||
        typeof reply.bodyBase64 !== "string" ||
        reply.bodyBase64.length > Math.ceil(CLOUD_PAGE_WIRE_BYTES / 3) * 4
      )
        throw unavailable();
      const binary = atob(reply.bodyBase64);
      if (
        binary.length > CLOUD_PAGE_WIRE_BYTES ||
        btoa(binary) !== reply.bodyBase64
      )
        throw unavailable();
      const body = Uint8Array.from(binary, (character) =>
        character.charCodeAt(0),
      );
      const responseHeaders = new Headers();
      if (reply.contentType !== null)
        responseHeaders.set("content-type", reply.contentType);
      if (reply.contentLength !== null)
        responseHeaders.set("content-length", reply.contentLength);
      if ([204, 205].includes(reply.status) && body.length !== 0)
        throw unavailable();
      const response = new Response(
        [204, 205].includes(reply.status) ? null : body,
        { status: reply.status, headers: responseHeaders },
      );
      Object.defineProperty(response, "url", { value: reply.url });
      controller.signal.throwIfAborted();
      return response;
    } catch {
      throw unavailable();
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
      if (registered) void cancel();
    }
  };
}
