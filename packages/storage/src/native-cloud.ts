import { invoke, isTauri } from "@tauri-apps/api/core";
import type { CloudClientState } from "../../cloud-protocol/src/index";
import {
  assertCloudScope,
  cloudStateInScope,
  cloudStateWrite,
  validateCloudNoteId,
  validateCloudScope,
  type CloudScope,
  type CloudStateStore,
} from "../../cloud-protocol/src/durable";

export type NativeCloudInvoke = <T>(
  command: string,
  args: Record<string, unknown>,
) => Promise<T>;
/** Native retention only. The authenticated caller supplies the captured scope. */
export class NativeCloudStateStore implements CloudStateStore {
  private readonly scope: CloudScope;
  private closed = false;
  constructor(
    scope: CloudScope,
    private readonly call: NativeCloudInvoke = invoke,
  ) {
    if (call === invoke && !isTauri())
      throw Error("Native Cloud storage is unavailable.");
    this.scope = validateCloudScope(scope);
  }
  private check(scope: CloudScope, noteId: string) {
    if (this.closed) throw Error("Native Cloud storage is closed.");
    assertCloudScope(this.scope, validateCloudScope(scope));
    validateCloudNoteId(noteId);
  }
  async read(scope: CloudScope, noteId: string) {
    this.check(scope, noteId);
    const state = await this.call<CloudClientState | null>("read_cloud_draft", {
      scope: structuredClone(this.scope),
      noteId,
    });
    return state === null ? null : cloudStateInScope(this.scope, noteId, state);
  }
  async commit(
    scope: CloudScope,
    noteId: string,
    expectedGeneration: number | null,
    input: CloudClientState,
  ) {
    this.check(scope, noteId);
    const next = cloudStateWrite(this.scope, noteId, expectedGeneration, input);
    const committed = await this.call<unknown>("commit_cloud_draft", {
      scope: structuredClone(this.scope),
      noteId,
      expectedGeneration,
      next,
    });
    if (typeof committed !== "boolean")
      throw Error("Invalid native Cloud storage acknowledgement.");
    return committed;
  }
  async close() {
    this.closed = true;
  }
}
