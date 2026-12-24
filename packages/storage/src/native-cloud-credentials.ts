import { invoke, isTauri } from "@tauri-apps/api/core";
export type NativeCredentialRecord = Readonly<{
  version: 1;
  phase: "pending" | "active" | "signed-out";
  ownerSubject: string | null;
  sessionId: string;
  revision: string;
  refreshToken: string | null;
  originalNonce?: string;
}>;
type Call = <T>(command: string, args: Record<string, unknown>) => Promise<T>;
const unavailable = () =>
  Error(
    "Cloud credential storage is unavailable. Your notes remain on this device.",
  );
const uuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
    value,
  );
export function validateNativeCredentialRecord(
  input: unknown,
): NativeCredentialRecord {
  try {
    const value = structuredClone(input) as NativeCredentialRecord,
      hasNonce = !!value && Object.hasOwn(value, "originalNonce"),
      keys = [
        "version",
        "phase",
        "ownerSubject",
        "sessionId",
        "revision",
        "refreshToken",
        ...(hasNonce ? ["originalNonce"] : []),
      ];
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      Object.keys(value).length !== keys.length ||
      keys.some((k) => !Object.hasOwn(value, k)) ||
      value.version !== 1 ||
      !uuid(value.sessionId) ||
      !uuid(value.revision) ||
      !["pending", "active", "signed-out"].includes(value.phase)
    )
      throw unavailable();
    if (
      hasNonce &&
      (value.phase !== "active" ||
        typeof value.originalNonce !== "string" ||
        !/^[a-zA-Z0-9_-]{43}$/.test(value.originalNonce))
    )
      throw unavailable();
    if (value.phase === "active") {
      if (
        typeof value.ownerSubject !== "string" ||
        !/^[a-zA-Z0-9][a-zA-Z0-9:_-]{0,255}$/.test(value.ownerSubject) ||
        typeof value.refreshToken !== "string" ||
        !/^\S+$/.test(value.refreshToken) ||
        value.refreshToken.length > 8192 ||
        /[^\x21-\x7e]/.test(value.refreshToken)
      )
        throw unavailable();
    } else if (value.ownerSubject !== null || value.refreshToken !== null)
      throw unavailable();
    return Object.freeze(value);
  } catch {
    throw unavailable();
  }
}
/** Secure storage only. Normal logout writes a signed-out revision fence before stopping writers. */
export class NativeCloudCredentialStore {
  private profileId: string;
  constructor(
    profileId: string,
    private call: Call = invoke,
  ) {
    if (
      typeof profileId !== "string" ||
      !/^[a-zA-Z0-9_-]{43}$/.test(profileId) ||
      (call === invoke && !isTauri())
    )
      throw unavailable();
    this.profileId = profileId;
  }
  async read(): Promise<NativeCredentialRecord | null> {
    try {
      const value = await this.call<unknown>("native_cloud_credential_read", {
        profileId: this.profileId,
      });
      return value === null ? null : validateNativeCredentialRecord(value);
    } catch {
      throw unavailable();
    }
  }
  async write(
    expectedRevision: string | null,
    input: NativeCredentialRecord,
  ): Promise<boolean> {
    try {
      const next = validateNativeCredentialRecord(input);
      if (
        expectedRevision !== null &&
        (!uuid(expectedRevision) || expectedRevision === next.revision)
      )
        throw unavailable();
      const result = await this.call<unknown>("native_cloud_credential_write", {
        profileId: this.profileId,
        expectedRevision,
        record: next,
      });
      if (typeof result !== "boolean") throw unavailable();
      return result;
    } catch {
      throw unavailable();
    }
  }
  /** Explicit cleanup after all writers stop; logout uses a tombstone, not absent storage. */
  async delete(expectedRevision: string): Promise<boolean> {
    try {
      if (!uuid(expectedRevision)) throw unavailable();
      const result = await this.call<unknown>(
        "native_cloud_credential_delete",
        { profileId: this.profileId, expectedRevision },
      );
      if (typeof result !== "boolean") throw unavailable();
      return result;
    } catch {
      throw unavailable();
    }
  }
}
