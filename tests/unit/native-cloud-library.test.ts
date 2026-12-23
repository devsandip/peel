import { expect, it } from "vitest";
import {
  NativeCloudStateStore,
  type NativeCloudInvoke,
} from "../../packages/storage/src/native-cloud";
import {
  validateCloudLibraryPage,
  type CloudLibraryRequest,
} from "../../packages/cloud-protocol/src/library-local";
import {
  createCloudClient,
  saveCloudDraft,
  startCloudMutation,
  acknowledgeCloudMutation,
  conflictCloudMutation,
  type CloudClientState,
  type CloudDraft,
} from "../../packages/cloud-protocol/src/index";
import {
  cloudDraft,
  cloudScope,
  cloudAck,
} from "../fixtures/cloud-durable-contract";
const scanId = "11111111-1111-4111-8111-111111111111";
const request = (
  collection: CloudLibraryRequest["collection"] = "notes",
  limit = 3,
): CloudLibraryRequest => ({ collection, limit, cursor: null });
function draft(id: string, body: string, extra: Partial<CloudDraft> = {}) {
  return saveCloudDraft(createCloudClient(cloudScope.collectionId, id), {
    kind: "upsert",
    snapshot: { ...cloudDraft(body), noteId: id, ...extra },
  });
}
function driver(input: CloudClientState[]) {
  const states = structuredClone(input).sort((a, b) =>
    a.noteId < b.noteId ? -1 : a.noteId > b.noteId ? 1 : 0,
  );
  const calls: string[] = [];
  let offset = 0;
  const call = (async (command: string) => {
    calls.push(command);
    if (command === "begin_cloud_library_scan") {
      offset = 0;
      return { scanId, progress: null };
    }
    if (command === "next_cloud_library_scan") {
      const frame = states.slice(offset, offset + 32);
      offset += frame.length;
      return {
        states: structuredClone(frame),
        next: frame.length === 32 ? frame.at(-1)!.noteId : null,
      };
    }
    if (command === "end_cloud_library_scan") return;
    throw Error("Unexpected synthetic IPC command");
  }) as NativeCloudInvoke;
  return { call, calls };
}
it("sorts across late frames and applies shared library pagination without returning bodies", async () => {
  const data = Array.from({ length: 35 }, (_, n) =>
    draft(
      `note-${String(n).padStart(2, "0")}`,
      `Title ${n}\nHidden synthetic body`,
      {
        updatedAt: new Date(
          Date.UTC(2026, 11, 23, 0, Math.floor(n / 2)),
        ).toISOString(),
      },
    ),
  );
  const wire = driver(data),
    store = new NativeCloudStateStore(cloudScope, wire.call);
  const first = await store.listLibrary(cloudScope, request());
  expect(validateCloudLibraryPage(cloudScope, request(), first)).toEqual(first);
  expect(first.entries.map((e) => e.noteId)).toEqual([
    "note-34",
    "note-32",
    "note-33",
  ]);
  expect(first.entries.every((e) => e.status === "Pending upload")).toBe(true);
  expect(JSON.stringify(first)).not.toContain("Hidden synthetic body");
  const second = await store.listLibrary(cloudScope, {
    ...request(),
    cursor: first.next,
  });
  expect(second.entries.map((e) => e.noteId)).toEqual([
    "note-30",
    "note-31",
    "note-28",
  ]);
  expect(
    wire.calls.filter((c) => c === "next_cloud_library_scan"),
  ).toHaveLength(4);
  expect(wire.calls.filter((c) => c === "end_cloud_library_scan")).toHaveLength(
    2,
  );
});
it("reuses truthful status, collection and recovery-title rules", async () => {
  const pending = draft("pending", "Pending title\nHidden body"),
    prepared = await startCloudMutation(
      draft("confirmed", "Confirmed title"),
      "confirmed-op",
    ),
    confirmed = acknowledgeCloudMutation(prepared, cloudAck(prepared));
  const deletedAt = "2026-12-23T00:00:00.000Z",
    purgeAfter = "2027-01-22T00:00:00.000Z";
  const recoveryPrepared = await startCloudMutation(
    draft("recovery", "Do not expose recovery title"),
    "recovery-op",
  );
  const recovery = conflictCloudMutation(recoveryPrepared, {
    ...cloudAck(recoveryPrepared),
    revision: 2,
    snapshot: null,
  });
  const wire = driver([
    pending,
    confirmed,
    draft("archive", "Archive title", { state: "archived" }),
    draft("trash", "Trash title", { state: "trashed", deletedAt, purgeAfter }),
    recovery,
  ]);
  const store = new NativeCloudStateStore(cloudScope, wire.call);
  const notes = await store.listLibrary(cloudScope, request("notes", 32));
  expect(notes.entries.map((e) => [e.noteId, e.status])).toEqual([
    ["confirmed", "Saved in Cloud"],
    ["pending", "Pending upload"],
  ]);
  expect(
    (await store.listLibrary(cloudScope, request("archive"))).entries.map(
      (e) => e.noteId,
    ),
  ).toEqual(["archive"]);
  expect(
    (await store.listLibrary(cloudScope, request("trash"))).entries.map(
      (e) => e.noteId,
    ),
  ).toEqual(["trash"]);
  expect(
    (await store.listLibrary(cloudScope, request("attention"))).entries[0],
  ).toMatchObject({
    noteId: "recovery",
    title: null,
    status: "Conflict",
    kind: "recovery",
  });
});
it("ends known scans after malformed start or frame responses", async () => {
  for (const badStart of [true, false]) {
    const calls: string[] = [];
    const call = (async (command: string) => {
      calls.push(command);
      if (command === "begin_cloud_library_scan")
        return badStart
          ? { scanId, progress: null, extra: true }
          : { scanId, progress: null };
      if (command === "next_cloud_library_scan")
        return { states: [], next: "not-progressing" };
      return;
    }) as NativeCloudInvoke;
    await expect(
      new NativeCloudStateStore(cloudScope, call).listLibrary(
        cloudScope,
        request(),
      ),
    ).rejects.toThrow();
    expect(calls.at(-1)).toBe("end_cloud_library_scan");
  }
});
it("rejects duplicate or oversized frames and always ends the scan", async () => {
  for (const states of [
    [draft("same", "One"), draft("same", "One")],
    Array.from({ length: 33 }, (_, n) => draft(`note-${n}`, "Synthetic")),
  ]) {
    const calls: string[] = [];
    const call = (async (command: string) => {
      calls.push(command);
      if (command === "begin_cloud_library_scan")
        return { scanId, progress: null };
      if (command === "next_cloud_library_scan") return { states, next: null };
      return;
    }) as NativeCloudInvoke;
    await expect(
      new NativeCloudStateStore(cloudScope, call).listLibrary(
        cloudScope,
        request(),
      ),
    ).rejects.toThrow();
    expect(calls.at(-1)).toBe("end_cloud_library_scan");
  }
});
it("closing during an in-flight frame prevents late library publication", async () => {
  let release!: (value: unknown) => void, started!: () => void;
  const waiting = new Promise<void>((resolve) => {
    started = resolve;
  });
  const calls: string[] = [];
  const call = ((command: string) => {
    calls.push(command);
    if (command === "begin_cloud_library_scan")
      return Promise.resolve({ scanId, progress: null });
    if (command === "next_cloud_library_scan") {
      started();
      return new Promise<unknown>((resolve) => {
        release = resolve;
      });
    }
    return Promise.resolve();
  }) as NativeCloudInvoke;
  const store = new NativeCloudStateStore(cloudScope, call),
    pending = store.listLibrary(cloudScope, request());
  await waiting;
  await store.close();
  release({ states: [draft("note", "Synthetic")], next: null });
  await expect(pending).rejects.toThrow("closed");
  expect(
    calls.filter((c) => c === "end_cloud_library_scan").length,
  ).toBeGreaterThanOrEqual(1);
});
it("foreign scopes and invalid cursors never start a native scan", async () => {
  const wire = driver([]),
    store = new NativeCloudStateStore(cloudScope, wire.call);
  await expect(
    store.listLibrary({ ...cloudScope, ownerSubject: "other" }, request()),
  ).rejects.toThrow();
  await expect(
    store.listLibrary(cloudScope, {
      ...request(),
      cursor: {
        scope: { ...cloudScope, modeGeneration: 2 },
        collection: "notes",
        noteId: "note",
        updatedAt: null,
      },
    }),
  ).rejects.toThrow();
  expect(wire.calls).toEqual([]);
});
