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

import {
  CloudLibraryPageBuilder,
  type CloudLibraryStateStore,
  type CloudLibraryRequest,
  type CloudLibraryPage,
} from "../../cloud-protocol/src/library-local";

export type NativeCloudInvoke = <T>(
  command: string,
  args: Record<string, unknown>,
) => Promise<T>;
/** Native retention only. The authenticated caller supplies the captured scope. */
export class NativeCloudStateStore
  implements CloudPullStateStore, CloudLibraryStateStore
{
  private readonly scope: CloudScope;
  private closed = false;
  private readonly scans = new Set<string>();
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
  async listLibrary(
    scope: CloudScope,
    request: CloudLibraryRequest,
  ): Promise<CloudLibraryPage> {
    this.checkScope(scope);
    const builder = new CloudLibraryPageBuilder(this.scope, request);
    const raw = structuredClone(
      await this.call<unknown>("begin_cloud_library_scan", {
        scope: structuredClone(this.scope),
      }),
    );
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      throw Error("Invalid native Cloud library snapshot.");
    const start = raw as { scanId: string; progress: CloudPullProgress | null };
    if (
      typeof start.scanId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
        start.scanId,
      )
    )
      throw Error("Invalid native Cloud library snapshot.");
    const scanId = start.scanId;
    this.scans.add(scanId);
    let page: CloudLibraryPage;
    try {
      if (Object.keys(raw).sort().join() !== "progress,scanId")
        throw Error("Invalid native Cloud library snapshot.");
      const progress =
        start.progress === null ? null : validatePullProgress(start.progress);
      let after: string | null = null;
      for (;;) {
        this.checkScope(scope);
        const raw = structuredClone(
          await this.call<unknown>("next_cloud_library_scan", {
            scope: structuredClone(this.scope),
            scanId,
          }),
        );
        this.checkScope(scope);
        if (
          !raw ||
          typeof raw !== "object" ||
          Array.isArray(raw) ||
          Object.keys(raw).sort().join() !== "next,states"
        )
          throw Error("Invalid native Cloud library frame.");
        const frame = raw as {
          states: CloudClientState[];
          next: string | null;
        };
        if (
          !Array.isArray(frame.states) ||
          frame.states.length > CLOUD_PAGE_ITEMS
        )
          throw Error("Invalid native Cloud library frame.");
        for (const input of frame.states) {
          const state = cloudStateInScope(this.scope, input?.noteId, input);
          if (after !== null && state.noteId <= after)
            throw Error("Invalid native Cloud library scan order.");
          builder.add(state.noteId, state);
          after = state.noteId;
        }
        if (frame.next === null) break;
        if (
          !frame.states.length ||
          typeof frame.next !== "string" ||
          frame.next !== after
        )
          throw Error("Invalid native Cloud library scan cursor.");
      }
      page = builder.finish(progress);
    } finally {
      this.scans.delete(scanId);
      await this.endScan(scanId);
    }
    this.checkScope(scope);
    return page;
  }
  private async endScan(scanId: string) {
    try {
      await this.call("end_cloud_library_scan", {
        scope: structuredClone(this.scope),
        scanId,
      });
    } catch {
      /* Native expiry also bounds abandoned readers. */
    }
  }
  async close() {
    this.closed = true;
    const scans = [...this.scans];
    this.scans.clear();
    await Promise.all(scans.map((scanId) => this.endScan(scanId)));
  }
}
