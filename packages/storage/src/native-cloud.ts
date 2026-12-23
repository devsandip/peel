import { invoke, isTauri } from "@tauri-apps/api/core";
import type { CloudClientState } from "../../cloud-protocol/src/index";
import {
  assertCloudScope,
  cloudStateInScope,
  cloudStateWrite,
  validateCloudNoteId,
  validateCloudScope,
  type CloudScope,
} from "../../cloud-protocol/src/durable";

import {
  validatePullProgress,
  validatePullWrite,
  type CloudPullProgress,
  type CloudPageStateWrite,
  type CloudPullStateStore,
} from "../../cloud-protocol/src/pull-local";
import { CLOUD_PAGE_ITEMS } from "../../cloud-protocol/src/pull";

export type NativeCloudInvoke = <T>(
  command: string,
  args: Record<string, unknown>,
) => Promise<T>;
/** Native retention only. The authenticated caller supplies the captured scope. */
export class NativeCloudStateStore implements CloudPullStateStore {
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
  private checkScope(scope: CloudScope) {
    if (this.closed) throw Error("Native Cloud storage is closed.");
    assertCloudScope(this.scope, validateCloudScope(scope));
  }
  private check(scope: CloudScope, noteId: string) {
    this.checkScope(scope);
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
  async readPull(scope: CloudScope, inputIds: string[]) {
    this.checkScope(scope);
    const noteIds = [...inputIds];
    if (
      noteIds.length > CLOUD_PAGE_ITEMS ||
      new Set(noteIds).size !== noteIds.length
    )
      throw Error("Invalid native Cloud page note set.");
    noteIds.forEach(validateCloudNoteId);
    const raw = structuredClone(
      await this.call<unknown>("read_cloud_pull", {
        scope: structuredClone(this.scope),
        noteIds,
      }),
    );
    if (
      !raw ||
      typeof raw !== "object" ||
      Array.isArray(raw) ||
      Object.keys(raw).sort().join() !== "progress,states"
    )
      throw Error("Invalid native Cloud page snapshot.");
    const snapshot = raw as {
      progress: CloudPullProgress | null;
      states: Record<string, CloudClientState | null>;
    };
    if (
      !snapshot.states ||
      typeof snapshot.states !== "object" ||
      Array.isArray(snapshot.states) ||
      Object.keys(snapshot.states).length !== noteIds.length ||
      noteIds.some((id) => !Object.hasOwn(snapshot.states, id))
    )
      throw Error("Invalid native Cloud page snapshot.");
    const states: Record<string, CloudClientState | null> = Object.create(null);
    for (const id of noteIds)
      states[id] =
        snapshot.states[id] === null
          ? null
          : cloudStateInScope(this.scope, id, snapshot.states[id]!);
    return {
      progress:
        snapshot.progress === null
          ? null
          : validatePullProgress(snapshot.progress),
      states,
    };
  }
  async commitPull(
    scope: CloudScope,
    expectedGeneration: number | null,
    inputProgress: CloudPullProgress,
    inputWrites: CloudPageStateWrite[],
  ) {
    this.checkScope(scope);
    const { next, writes } = validatePullWrite(
      this.scope,
      expectedGeneration,
      inputProgress,
      inputWrites,
    );
    const committed = await this.call<unknown>("commit_cloud_pull", {
      scope: structuredClone(this.scope),
      expectedGeneration,
      next,
      writes,
    });
    if (typeof committed !== "boolean")
      throw Error("Invalid native Cloud storage acknowledgement.");
    return committed;
  }
  async close() {
    this.closed = true;
  }
}
