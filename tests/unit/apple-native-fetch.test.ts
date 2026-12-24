import { afterEach, expect, it, vi } from "vitest";
import {
  APPLE_HTTP_DEADLINE_MS,
  createAppleNativeFetch,
} from "../../apps/web/src/apple-native-fetch";
import { CLOUD_PAGE_WIRE_BYTES } from "../../packages/cloud-protocol/src/pull";
import { MAX_CLOUD_REQUEST_BYTES } from "../../packages/cloud-protocol/src/server-http";
type Call = NonNullable<Parameters<typeof createAppleNativeFetch>[0]>;
const url = "https://api.synthetic.invalid/v1/library-context";
const error = /^Native Cloud HTTP unavailable\.$/;
function options(signal?: AbortSignal): RequestInit {
  return {
    method: "GET",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: "Bearer synthetic.payload.signature",
    },
    credentials: "omit",
    mode: "cors",
    redirect: "error",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    ...(signal ? { signal } : {}),
  };
}
function reply(patch: object = {}) {
  return {
    url,
    status: 200,
    contentType: "application/json",
    contentLength: null,
    bodyBase64: btoa("{}"),
    ...patch,
  };
}
function bridge(response: unknown = reply()) {
  return vi.fn(async (command: string) =>
    command === "native_cloud_finish_http" ? response : undefined,
  );
}
afterEach(() => {
  vi.useRealTimers();
});
it("captures request/options and returns exact UTF8 bytes through a standard Response", async () => {
  const text = "synthetic café\nline";
  const bytes = new TextEncoder().encode(text);
  const call = bridge(
    reply({ bodyBase64: btoa(String.fromCharCode(...bytes)) }),
  );
  const init = options(),
    target = new URL(url);
  const task = createAppleNativeFetch(call as Call)(target, init);
  target.hostname = "foreign.invalid";
  init.headers = { Cookie: "forbidden" };
  const response = await task;
  expect(response).toBeInstanceOf(Response);
  expect(response.url).toBe(url);
  expect(response.status).toBe(200);
  expect(response.redirected).toBe(false);
  expect(response.headers.get("content-type")).toBe("application/json");
  expect(await response.text()).toBe(text);
  const begin = call.mock.calls.find(
    ([command]) => command === "native_cloud_begin_http",
  )!;
  const args = (
    begin as unknown as [string, { requestId: string; request: unknown }]
  )[1];
  expect(args.requestId).toMatch(/^[a-f0-9-]{36}$/);
  expect(args.request).toEqual({
    url,
    method: "GET",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      authorization: "Bearer synthetic.payload.signature",
    },
    body: null,
  });
  expect(
    call.mock.calls.filter(
      ([command]) => command === "native_cloud_begin_http",
    ),
  ).toHaveLength(1);
  expect(
    call.mock.calls.filter(
      ([command]) => command === "native_cloud_finish_http",
    ),
  ).toHaveLength(1);
});
it("preserves a bounded POST body without JSON reserialization", async () => {
  const call = bridge();
  const body = '{"synthetic":"exact\\ntext"}';
  await createAppleNativeFetch(call as Call)(url, {
    ...options(),
    method: "POST",
    body,
  });
  const args = (
    call.mock.calls[0] as unknown as [string, { request: { body: string } }]
  )[1];
  expect(args.request.body).toBe(body);
});
it.each([
  { credentials: "include" },
  { redirect: "follow" },
  { cache: "default" },
  { mode: "no-cors" },
  { referrerPolicy: "unsafe-url" },
  { keepalive: true },
  { method: "DELETE" },
  { body: "not allowed on GET" },
  { headers: { Cookie: "forbidden" } },
  { signal: {} },
])("refuses unsupported request policy before IPC (%j)", async (patch) => {
  const call = bridge();
  await expect(
    createAppleNativeFetch(call as Call)(url, {
      ...options(),
      ...patch,
    } as RequestInit),
  ).rejects.toThrow(error);
  expect(call).not.toHaveBeenCalled();
});
it.each([
  "http://api.synthetic.invalid/v1/library-context",
  "https://secret@api.synthetic.invalid/v1/library-context",
  "https://api.synthetic.invalid/v1/library-context#fragment",
  "/relative",
])("refuses malformed URL before IPC: %s", async (target) => {
  const call = bridge();
  await expect(
    createAppleNativeFetch(call as Call)(target, options()),
  ).rejects.toThrow(error);
  expect(call).not.toHaveBeenCalled();
});
it("bounds UTF8 request bytes before dispatch", async () => {
  const call = bridge();
  await expect(
    createAppleNativeFetch(call as Call)(url, {
      ...options(),
      method: "POST",
      body: "é".repeat(MAX_CLOUD_REQUEST_BYTES / 2 + 1),
    }),
  ).rejects.toThrow(error);
  expect(call).not.toHaveBeenCalled();
});
it.each([
  { url: "https://foreign.invalid" },
  { status: 302 },
  { status: 199 },
  { status: 600 },
  { contentType: "x".repeat(257) },
  { contentLength: "999999999" },
  { contentLength: "2.5" },
  { bodyBase64: "A===" },
  { bodyBase64: "AB==" },
  { bodyBase64: "A".repeat(Math.ceil(CLOUD_PAGE_WIRE_BYTES / 3) * 4) },
  { extra: true },
])("refuses malformed/foreign/oversized native replies", async (patch) => {
  const call = bridge(reply(patch));
  await expect(
    createAppleNativeFetch(call as Call)(url, options()),
  ).rejects.toThrow(error);
  expect(
    call.mock.calls.some(([command]) => command === "native_cloud_cancel_http"),
  ).toBe(true);
});
it("does not dispatch an already canceled request", async () => {
  const controller = new AbortController();
  controller.abort();
  const call = bridge();
  await expect(
    createAppleNativeFetch(call as Call)(url, options(controller.signal)),
  ).rejects.toThrow(error);
  expect(call).not.toHaveBeenCalled();
});
it("late registration after cancellation is canceled without starting HTTP", async () => {
  let acknowledge!: (value: undefined) => void;
  const call = vi.fn((command: string) =>
    command === "native_cloud_begin_http"
      ? new Promise((resolve) => {
          acknowledge = resolve;
        })
      : Promise.resolve(),
  );
  const controller = new AbortController(),
    task = createAppleNativeFetch(call as Call)(
      url,
      options(controller.signal),
    );
  const refusal = expect(task).rejects.toThrow(error);
  controller.abort();
  await refusal;
  acknowledge(undefined);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(
    call.mock.calls.some(([command]) => command === "native_cloud_finish_http"),
  ).toBe(false);
  expect(
    call.mock.calls.some(([command]) => command === "native_cloud_cancel_http"),
  ).toBe(true);
});
it("withholds a late response after request cancellation", async () => {
  let complete!: (value: unknown) => void;
  const call = vi.fn((command: string) =>
    command === "native_cloud_finish_http"
      ? new Promise((resolve) => {
          complete = resolve;
        })
      : Promise.resolve(),
  );
  const controller = new AbortController(),
    task = createAppleNativeFetch(call as Call)(
      url,
      options(controller.signal),
    );
  await Promise.resolve();
  await Promise.resolve();
  const refusal = expect(task).rejects.toThrow(error);
  controller.abort();
  await refusal;
  complete(reply());
});
it("uses a deadline including uncooperative registration", async () => {
  vi.useFakeTimers();
  const call = vi.fn(() => new Promise(() => {}));
  const task = createAppleNativeFetch(call as Call)(url, options());
  const refusal = expect(task).rejects.toThrow(error);
  await vi.advanceTimersByTimeAsync(APPLE_HTTP_DEADLINE_MS);
  await refusal;
  expect(call).toHaveBeenCalledTimes(1);
});
it("rejects malformed registration before finish and hides cleanup errors", async () => {
  const call = vi.fn((command: string) => {
    if (command === "native_cloud_cancel_http")
      throw Error("synthetic private native error");
    return Promise.resolve(
      command === "native_cloud_begin_http" ? { unexpected: true } : reply(),
    );
  });
  await expect(
    createAppleNativeFetch(call as Call)(url, options()),
  ).rejects.toThrow(error);
  expect(
    call.mock.calls.some(([command]) => command === "native_cloud_finish_http"),
  ).toBe(false);
});
it("does not let a synchronous cleanup error replace a successful result", async () => {
  const call = vi.fn((command: string) => {
    if (command === "native_cloud_cancel_http")
      throw Error("synthetic private native error");
    return Promise.resolve(
      command === "native_cloud_finish_http" ? reply() : undefined,
    );
  });
  expect(
    (await createAppleNativeFetch(call as Call)(url, options())).status,
  ).toBe(200);
});
