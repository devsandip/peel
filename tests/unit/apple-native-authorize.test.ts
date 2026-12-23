import { expect, it, vi } from "vitest";
import { createAppleNativeAuthorize } from "../../apps/web/src/apple-native-authorize";
const callback =
  "com.peelnotes.desktop:/auth/callback?state=synthetic&code=synthetic";
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
const failure =
  /^Could not open Cloud sign-in\. Your notes remain on this device\.$/;
it("registers before presentation and cleans up only its captured request ID", async () => {
  const calls: { name: string; args: any }[] = [];
  const call = async <T>(name: string, args: any) => {
    calls.push({ name, args });
    return (
      name === "native_cloud_finish_authorize" ? callback : undefined
    ) as T;
  };
  expect(
    await createAppleNativeAuthorize(call)(
      "https://synthetic.example/oauth2/authorize",
      "com.peelnotes.desktop:/auth/callback",
      new AbortController().signal,
    ),
  ).toBe(callback);
  expect(calls.map((x) => x.name)).toEqual([
    "native_cloud_begin_authorize",
    "native_cloud_finish_authorize",
    "native_cloud_cancel_authorize",
  ]);
  expect(new Set(calls.map((x) => x.args.requestId)).size).toBe(1);
});
it("cancellation before registration acknowledgement prevents late native presentation", async () => {
  const begin = deferred<void>(),
    calls: string[] = [];
  const call = async <T>(name: string) => {
    calls.push(name);
    if (name === "native_cloud_begin_authorize") await begin.promise;
    return undefined as T;
  };
  const controller = new AbortController(),
    task = createAppleNativeAuthorize(call)(
      "synthetic",
      "synthetic",
      controller.signal,
    ),
    check = expect(task).rejects.toThrow(failure);
  controller.abort();
  await check;
  begin.resolve();
  await Promise.resolve();
  await Promise.resolve();
  expect(calls).not.toContain("native_cloud_finish_authorize");
  expect(calls).toContain("native_cloud_cancel_authorize");
});
it("cancellation during the native browser settles promptly and suppresses late callback", async () => {
  const finish = deferred<unknown>(),
    entered = deferred<void>(),
    calls: string[] = [];
  const call = async <T>(name: string) => {
    calls.push(name);
    if (name === "native_cloud_finish_authorize") {
      entered.resolve();
      return (await finish.promise) as T;
    }
    return undefined as T;
  };
  const controller = new AbortController(),
    task = createAppleNativeAuthorize(call)(
      "synthetic",
      "synthetic",
      controller.signal,
    ),
    check = expect(task).rejects.toThrow(failure);
  await entered.promise;
  controller.abort();
  await check;
  finish.resolve(callback);
  await Promise.resolve();
  expect(
    calls.filter((x) => x === "native_cloud_cancel_authorize").length,
  ).toBeGreaterThan(0);
});
it("refuses pre-canceled calls without invoking native code", async () => {
  const controller = new AbortController();
  controller.abort();
  const call = vi.fn();
  await expect(
    createAppleNativeAuthorize(call)(
      "synthetic",
      "synthetic",
      controller.signal,
    ),
  ).rejects.toThrow(failure);
  expect(call).not.toHaveBeenCalled();
});
it("sanitizes native failures without exposing callback diagnostics", async () => {
  const call = async <T>(): Promise<T> => {
    throw Error("private callback code and URL");
  };
  await expect(
    createAppleNativeAuthorize(call)(
      "synthetic",
      "synthetic",
      new AbortController().signal,
    ),
  ).rejects.toThrow(failure);
});
