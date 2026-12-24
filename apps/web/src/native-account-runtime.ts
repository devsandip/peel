import { invoke, isTauri } from "@tauri-apps/api/core";
import { NativeCloudCredentialStore } from "../../../packages/storage/src/native-cloud-credentials";
import {
  NativeCloudStateStore,
  type NativeCloudInvoke,
} from "../../../packages/storage/src/native-cloud";
import { createAppleNativeAuthorize } from "./apple-native-authorize";
import { createAppleNativeFetch } from "./apple-native-fetch";
import { NATIVE_CALLBACKS } from "./cloud-native-login";
import { CloudNativePersistentLogin } from "./cloud-native-persistent-login";
import { CloudNativeWorkspaceSession } from "./cloud-native-workspace-session";
import type { CloudNativeSession } from "./cloud-native-http";
import type { NativeCloudAccountProps } from "./native-cloud-ui";
export const NATIVE_CAPABILITY_DEADLINE_MS = 5_000;
export type NativeAccountRuntime = Readonly<{
  account: NativeCloudAccountProps;
  restore: () => Promise<CloudNativeSession | null>;
  dispose: () => void;
}>;
type Capability = {
  version: 1;
  profileId: string;
  providerOrigin: string;
  userPoolId: string;
  clientId: string;
  apiOrigin: string;
  callbackUri: string;
  requiredScope: string;
};
const unavailable = () =>
  Error("Cloud account is unavailable. Your Local notes remain available.");
function capability(input: unknown): Readonly<Capability> {
  const value = structuredClone(input) as Capability;
  const keys = [
    "version",
    "profileId",
    "providerOrigin",
    "userPoolId",
    "clientId",
    "apiOrigin",
    "callbackUri",
    "requiredScope",
  ];
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(value, key)) ||
    value.version !== 1 ||
    typeof value.profileId !== "string" ||
    !/^[a-zA-Z0-9_-]{43}$/.test(value.profileId) ||
    typeof value.userPoolId !== "string" ||
    !/^us-east-1_[a-zA-Z0-9]{1,128}$/.test(value.userPoolId) ||
    typeof value.clientId !== "string" ||
    !/^[a-zA-Z0-9]{1,128}$/.test(value.clientId) ||
    value.requiredScope !== "peel/sync" ||
    !NATIVE_CALLBACKS.some((uri) => uri === value.callbackUri)
  )
    throw unavailable();
  for (const text of [value.providerOrigin, value.apiOrigin]) {
    if (typeof text !== "string" || text.length > 2048) throw unavailable();
    const url = new URL(text);
    if (
      url.protocol !== "https:" ||
      url.origin !== text ||
      url.username ||
      url.password ||
      text === "https://cognito-idp.us-east-1.amazonaws.com"
    )
      throw unavailable();
  }
  if (value.providerOrigin === value.apiOrigin) throw unavailable();
  return Object.freeze(value);
}
/** Bundled public policy only. Construction does not read credentials, select a tier or migrate notes. */
export async function loadNativeAccountRuntime(
  signal: AbortSignal,
  call: NativeCloudInvoke = invoke,
): Promise<NativeAccountRuntime | null> {
  if (call === invoke && !isTauri()) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rejectAbort!: () => void;
  const aborted = new Promise<never>((_, reject) => {
    rejectAbort = () => reject(unavailable());
  });
  void aborted.catch(() => {});
  try {
    signal.throwIfAborted();
    if (typeof call !== "function") throw unavailable();
    signal.addEventListener("abort", rejectAbort, { once: true });
    const deadline = performance.now() + NATIVE_CAPABILITY_DEADLINE_MS;
    timer = setTimeout(rejectAbort, NATIVE_CAPABILITY_DEADLINE_MS);
    const raw = await Promise.race([
      call<unknown>("native_cloud_capability", {}),
      aborted,
    ]);
    signal.throwIfAborted();
    if (performance.now() >= deadline) throw unavailable();
    if (raw === null) return null;
    const config = capability(raw);
    const fetcher = createAppleNativeFetch(call);
    const login = new CloudNativePersistentLogin(
      {
        providerOrigin: config.providerOrigin,
        userPoolId: config.userPoolId,
        clientId: config.clientId,
        callbackUri: config.callbackUri,
        requiredScope: config.requiredScope,
      },
      createAppleNativeAuthorize(call),
      fetcher,
      new NativeCloudCredentialStore(config.profileId, call),
    );
    const account: NativeCloudAccountProps = Object.freeze({
      login,
      workspace: (session: CloudNativeSession) =>
        new CloudNativeWorkspaceSession(
          { origin: config.apiOrigin },
          session,
          async (scope) => new NativeCloudStateStore(scope, call),
          fetcher,
        ),
    });
    return Object.freeze({
      account,
      restore: login.restore,
      dispose: login.dispose,
    });
  } catch {
    throw unavailable();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", rejectAbort);
  }
}
