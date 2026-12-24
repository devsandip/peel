import { afterEach, expect, it, vi } from "vitest";
import {
  loadNativeAccountRuntime,
  NATIVE_CAPABILITY_DEADLINE_MS,
  type NativeAccountRuntime,
} from "../../apps/web/src/native-account-runtime";
import type { NativeCloudInvoke } from "../../packages/storage/src/native-cloud";
import type { NativeCredentialRecord } from "../../packages/storage/src/native-cloud-credentials";
import {
  syntheticAccessToken,
  syntheticCognito,
  syntheticPublicJwks,
} from "../fixtures/cloud-auth";
import { cloudScope } from "../fixtures/cloud-durable-contract";
const config = () => ({
  version: 1,
  profileId: "p".repeat(43),
  providerOrigin: "https://login.synthetic.invalid",
  userPoolId: syntheticCognito.userPoolId,
  clientId: syntheticCognito.clientIds[0],
  apiOrigin: "https://api.synthetic.invalid",
  callbackUri: "app.synkies.iphone:/auth/callback",
  requiredScope: "peel/sync",
});
const error =
  /^Cloud account is unavailable\. Your Local notes remain available\.$/;
const runtimes: NativeAccountRuntime[] = [];
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function fixture() {
  const value = config();
  const calls: { command: string; args: any }[] = [];
  const requests = new Map<string, any>(),
    auth = new Map<string, URL>();
  let stored: NativeCredentialRecord | null = null;
  const invoke: NativeCloudInvoke = async <T>(
    command: string,
    args: any,
  ): Promise<T> => {
    calls.push({ command, args: structuredClone(args) });
    if (command === "native_cloud_capability")
      return structuredClone(value) as T;
    if (command === "native_cloud_credential_read") {
      expect(args.profileId).toBe("p".repeat(43));
      return structuredClone(stored) as T;
    }
    if (command === "native_cloud_credential_write") {
      expect(args.profileId).toBe("p".repeat(43));
      if ((stored?.revision ?? null) !== args.expectedRevision)
        return false as T;
      stored = structuredClone(args.record);
      return true as T;
    }
    if (command === "native_cloud_begin_authorize") {
      auth.set(args.requestId, new URL(args.url));
      return null as T;
    }
    if (command === "native_cloud_finish_authorize") {
      const url = auth.get(args.requestId)!;
      return `${url.searchParams.get("redirect_uri")}?state=${url.searchParams.get("state")}&code=synthetic` as T;
    }
    if (
      command === "native_cloud_cancel_authorize" ||
      command === "native_cloud_cancel_http"
    )
      return null as T;
    if (command === "native_cloud_begin_http") {
      requests.set(args.requestId, args.request);
      return null as T;
    }
    if (command === "native_cloud_finish_http") {
      const request = requests.get(args.requestId)!,
        url = new URL(request.url);
      let body: unknown;
      if (url.pathname === "/oauth2/token") {
        const form = new URLSearchParams(request.body),
          refresh = form.get("grant_type") === "refresh_token";
        const nonce = refresh
          ? "n".repeat(43)
          : [...auth.values()].at(-1)!.searchParams.get("nonce");
        body = {
          token_type: "Bearer",
          refresh_token: "r2",
          access_token: syntheticAccessToken(cloudScope.ownerSubject),
          id_token: syntheticAccessToken(cloudScope.ownerSubject, {
            token_use: "id",
            client_id: undefined,
            scope: undefined,
            aud: syntheticCognito.clientIds[0],
            nonce,
          }),
        };
      } else if (url.pathname.endsWith("/.well-known/jwks.json"))
        body = syntheticPublicJwks();
      else if (
        url.href === "https://api.synthetic.invalid/v1/library-context"
      ) {
        expect(request.headers.authorization).toMatch(/^Bearer /);
        body = cloudScope;
      } else throw Error("Synthetic unexpected destination");
      return {
        url: request.url,
        status: 200,
        contentType: "application/json",
        contentLength: null,
        bodyBase64: btoa(JSON.stringify(body)),
      } as T;
    }
    throw Error("Synthetic unexpected IPC command");
  };
  return {
    value,
    calls,
    invoke,
    stored: () => stored,
    seed: (record: NativeCredentialRecord) => {
      stored = record;
    },
  };
}
afterEach(() => {
  for (const runtime of runtimes) runtime.dispose();
  runtimes.length = 0;
  vi.restoreAllMocks();
  vi.useRealTimers();
});
it("does not use IPC or plain Fetch in the default browser path", async () => {
  const fetcher = vi.spyOn(globalThis, "fetch");
  expect(
    await loadNativeAccountRuntime(new AbortController().signal),
  ).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});
it("an absent native capability performs only the public metadata read", async () => {
  const call = vi.fn(async () => null) as NativeCloudInvoke;
  expect(
    await loadNativeAccountRuntime(new AbortController().signal, call),
  ).toBeNull();
  expect(call).toHaveBeenCalledExactlyOnceWith("native_cloud_capability", {});
});
it.each([
  "extra",
  "version",
  "profile",
  "pool",
  "client",
  "scope",
  "callback",
  "http",
  "path",
  "same-origin",
  "issuer",
])(
  "refuses malformed %s capability before credential, cache or HTTP IPC",
  async (kind) => {
    const value: any = config();
    if (kind === "extra") value.extra = true;
    if (kind === "version") value.version = 2;
    if (kind === "profile") value.profileId = "../profile";
    if (kind === "pool") value.userPoolId = "us-west-2_other";
    if (kind === "client") value.clientId = "bad client";
    if (kind === "scope") value.requiredScope = "openid";
    if (kind === "callback") value.callbackUri = "foreign:/callback";
    if (kind === "http") value.apiOrigin = "http://api.synthetic.invalid";
    if (kind === "path") value.apiOrigin += "/path";
    if (kind === "same-origin") value.apiOrigin = value.providerOrigin;
    if (kind === "issuer")
      value.providerOrigin = "https://cognito-idp.us-east-1.amazonaws.com";
    const call = vi.fn(async () => value) as NativeCloudInvoke;
    await expect(
      loadNativeAccountRuntime(new AbortController().signal, call),
    ).rejects.toThrow(error);
    expect(call).toHaveBeenCalledTimes(1);
  },
);
it("normalizes missing metadata, accessor/clone and native diagnostic failures", async () => {
  for (const value of [undefined, { ...config(), extra: () => {} }])
    await expect(
      loadNativeAccountRuntime(
        new AbortController().signal,
        (async () => value) as NativeCloudInvoke,
      ),
    ).rejects.toThrow(error);
  await expect(
    loadNativeAccountRuntime(new AbortController().signal, async () => {
      throw Error("Synthetic private native diagnostic");
    }),
  ).rejects.toThrow(error);
});
it("pre-aborted and canceled metadata cannot construct or restore an account", async () => {
  const controller = new AbortController();
  controller.abort();
  const call = vi.fn(async () => config()) as NativeCloudInvoke;
  await expect(
    loadNativeAccountRuntime(controller.signal, call),
  ).rejects.toThrow(error);
  expect(call).not.toHaveBeenCalled();
  const held = deferred<unknown>(),
    next = new AbortController(),
    slow = vi.fn(async () => held.promise) as NativeCloudInvoke;
  const task = loadNativeAccountRuntime(next.signal, slow),
    refusal = expect(task).rejects.toThrow(error);
  next.abort();
  await refusal;
  held.resolve(config());
  await new Promise((done) => setTimeout(done, 0));
  expect(slow).toHaveBeenCalledTimes(1);
});
it("bounds an uncooperative metadata read and ignores its late capability", async () => {
  vi.useFakeTimers();
  const held = deferred<unknown>(),
    call = vi.fn(async () => held.promise) as NativeCloudInvoke;
  const task = loadNativeAccountRuntime(new AbortController().signal, call),
    refusal = expect(task).rejects.toThrow(error);
  await vi.advanceTimersByTimeAsync(NATIVE_CAPABILITY_DEADLINE_MS);
  await refusal;
  held.resolve(config());
  await vi.advanceTimersByTimeAsync(0);
  expect(call).toHaveBeenCalledTimes(1);
});
it("composes interactive system authorization, native HTTP, profile credentials and scoped workspace without Local/cache transfer", async () => {
  const f = fixture(),
    fetcher = vi.spyOn(globalThis, "fetch");
  const runtime = (await loadNativeAccountRuntime(
    new AbortController().signal,
    f.invoke,
  ))!;
  runtimes.push(runtime);
  expect(f.calls.map((x) => x.command)).toEqual(["native_cloud_capability"]);
  f.value.apiOrigin = "https://changed.synthetic.invalid";
  f.value.profileId = "q".repeat(43);
  const session = await runtime.account.login.signIn();
  expect(session.ownerSubject).toBe(cloudScope.ownerSubject);
  expect(f.stored()?.phase).toBe("active");
  const workspace = runtime.account.workspace(session),
    prepared = await workspace.prepare();
  expect(prepared.context.scope).toEqual(cloudScope);
  expect(
    f.calls.some((x) =>
      /cloud_draft|cloud_pull|cloud_library_scan/.test(x.command),
    ),
  ).toBe(false);
  expect(fetcher).not.toHaveBeenCalled();
  await runtime.account.login.signOut();
  expect(f.stored()?.phase).toBe("signed-out");
  expect(workspace.current()).toBeNull();
});
it("restores only its captured profile and disposal preserves the acknowledged stored login", async () => {
  const f = fixture();
  f.seed({
    version: 1,
    phase: "active",
    ownerSubject: cloudScope.ownerSubject,
    sessionId: crypto.randomUUID(),
    revision: crypto.randomUUID(),
    refreshToken: "r",
    originalNonce: "n".repeat(43),
  });
  const runtime = (await loadNativeAccountRuntime(
    new AbortController().signal,
    f.invoke,
  ))!;
  runtimes.push(runtime);
  const session = (await runtime.restore())!,
    record = structuredClone(f.stored());
  expect(session.ownerSubject).toBe(cloudScope.ownerSubject);
  expect(f.calls.some((x) => x.command.includes("authorize"))).toBe(false);
  runtime.dispose();
  expect(session.signal.aborted).toBe(true);
  expect(f.stored()).toEqual(record);
});
