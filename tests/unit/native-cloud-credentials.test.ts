import { expect, it, vi } from "vitest";
import {
  NativeCloudCredentialStore,
  validateNativeCredentialRecord,
  type NativeCredentialRecord,
} from "../../packages/storage/src/native-cloud-credentials";
const profile = "p".repeat(43);
const fresh = (): NativeCredentialRecord => ({
  version: 1,
  phase: "active",
  ownerSubject: "synthetic-owner",
  sessionId: crypto.randomUUID(),
  revision: crypto.randomUUID(),
  refreshToken: "synthetic-refresh-only",
});
const failure =
  /^Cloud credential storage is unavailable\. Your notes remain on this device\.$/;
it("captures profile scope and clones records across the IPC boundary", async () => {
  const calls: { command: string; args: any }[] = [];
  let stored: NativeCredentialRecord | null = null;
  const call = async <T>(command: string, args: any): Promise<T> => {
    calls.push({ command, args });
    if (command.endsWith("read")) return stored as T;
    if (command.endsWith("write")) stored = args.record;
    return true as T;
  };
  const store = new NativeCloudCredentialStore(profile, call);
  expect(await store.read()).toBeNull();
  const input = fresh();
  expect(await store.write(null, input)).toBe(true);
  const result = await store.read();
  expect(result).toEqual(input);
  expect(result).not.toBe(input);
  expect(Object.isFrozen(result)).toBe(true);
  expect(calls.every((c) => c.args.profileId === profile)).toBe(true);
  expect(calls[1].args.record).not.toBe(input);
  expect(Object.isFrozen(calls[1].args.record)).toBe(true);
});
it("requires exact records and separate fresh revision markers before writing", async () => {
  const call = vi.fn(async () => true) as any;
  const store = new NativeCloudCredentialStore(profile, call);
  const good = fresh();
  const missing = { ...good } as any;
  delete missing.refreshToken;
  for (const invalid of [
    { ...good, version: 2 },
    { ...good, phase: "signed-out" },
    { ...good, ownerSubject: "bad owner" },
    { ...good, refreshToken: "bad token" },
    { ...good, refreshToken: "x".repeat(8193) },
    { ...good, refreshToken: "synthetic\0suffix" },
    { ...good, extra: true },
    { ...good, revision: good.revision.toUpperCase() },
    missing,
  ])
    await expect(store.write(null, invalid as any)).rejects.toThrow(failure);
  await expect(store.write(good.revision, good)).rejects.toThrow(failure);
  await expect(store.delete("invalid")).rejects.toThrow(failure);
  expect(call).not.toHaveBeenCalled();
});
it("keeps signed-out fences and conditional conflicts explicit", async () => {
  const calls: any[] = [];
  const call = async <T>(_command: string, args: any): Promise<T> => {
    calls.push(args);
    return false as T;
  };
  const store = new NativeCloudCredentialStore(profile, call);
  const prior = crypto.randomUUID();
  const fence: NativeCredentialRecord = {
    ...fresh(),
    phase: "signed-out",
    ownerSubject: null,
    refreshToken: null,
  };
  expect(await store.write(prior, fence)).toBe(false);
  expect(await store.delete(prior)).toBe(false);
  expect(calls.map((c) => c.expectedRevision)).toEqual([prior, prior]);
  expect(calls[0].record.phase).toBe("signed-out");
});
it("refuses malformed reads and acknowledgements with fixed errors", async () => {
  for (const result of [{ ...fresh(), extra: true }, undefined, [], false]) {
    const call = async <T>(): Promise<T> => result as T;
    const store = new NativeCloudCredentialStore(profile, call);
    await expect(store.read()).rejects.toThrow(failure);
  }
  for (const result of [null, "true", {}, 1]) {
    const call = async <T>(): Promise<T> => result as T;
    const store = new NativeCloudCredentialStore(profile, call);
    await expect(store.write(null, fresh())).rejects.toThrow(failure);
    await expect(store.delete(crypto.randomUUID())).rejects.toThrow(failure);
  }
  const fail = async <T>(): Promise<T> => {
    throw Error("synthetic private diagnostic");
  };
  await expect(
    new NativeCloudCredentialStore(profile, fail).read(),
  ).rejects.toThrow(failure);
});
it("rejects foreign profile shapes and refuses browser fallback", () => {
  const call = vi.fn() as any;
  for (const value of [
    "",
    "../profile",
    "p".repeat(42),
    "p".repeat(44),
    "x ".repeat(22),
  ])
    expect(() => new NativeCloudCredentialStore(value, call)).toThrow(failure);
  expect(() => new NativeCloudCredentialStore(profile)).toThrow(failure);
  expect(call).not.toHaveBeenCalled();
});
it("keeps legacy records nonce-less and roundtrips an active original nonce", async () => {
  let stored: NativeCredentialRecord | null = null;
  const call = async <T>(command: string, args: any): Promise<T> => {
    if (command.endsWith("read")) return stored as T;
    stored = args.record;
    return true as T;
  };
  const store = new NativeCloudCredentialStore(profile, call),
    legacy = fresh();
  await store.write(null, legacy);
  expect(Object.hasOwn((await store.read())!, "originalNonce")).toBe(false);
  const active = { ...fresh(), originalNonce: "n".repeat(43) };
  await store.write(legacy.revision, active);
  expect(await store.read()).toEqual(active);
});
it("rejects null, malformed and non-active nonce context before IPC", async () => {
  const call = vi.fn(async () => true) as any,
    store = new NativeCloudCredentialStore(profile, call);
  for (const originalNonce of [
    null,
    undefined,
    "",
    "n".repeat(42),
    "n".repeat(44),
    "bad nonce",
  ])
    await expect(
      store.write(null, { ...fresh(), originalNonce } as any),
    ).rejects.toThrow(failure);
  for (const phase of ["pending", "signed-out"] as const)
    await expect(
      store.write(null, {
        ...fresh(),
        phase,
        ownerSubject: null,
        refreshToken: null,
        originalNonce: "n".repeat(43),
      }),
    ).rejects.toThrow(failure);
  expect(call).not.toHaveBeenCalled();
});
it("refuses malformed nonce metadata returned by the native store", async () => {
  for (const originalNonce of [null, 17, "short"]) {
    const call = async <T>(): Promise<T> =>
      ({ ...fresh(), originalNonce }) as T;
    await expect(
      new NativeCloudCredentialStore(profile, call).read(),
    ).rejects.toThrow(failure);
  }
});

it("normalizes cloning and accessor failures before returning credential metadata", () => {
  const value = fresh();
  Object.defineProperty(value, "refreshToken", {
    enumerable: true,
    get() {
      throw Error("Synthetic private accessor diagnostic");
    },
  });
  for (const input of [value, { ...fresh(), unexpected: () => {} }])
    expect(() => validateNativeCredentialRecord(input)).toThrow(failure);
});
