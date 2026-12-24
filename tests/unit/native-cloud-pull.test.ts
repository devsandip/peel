import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import {
  NativeCloudStateStore,
  type NativeCloudInvoke,
} from "../../packages/storage/src/native-cloud";
import { SQLiteCloudStateStore } from "../../packages/cloud-protocol/src/store-sqlite";
import type { CloudScope } from "../../packages/cloud-protocol/src/durable";
import type { CloudClientState } from "../../packages/cloud-protocol/src/index";
import type {
  CloudPullProgress,
  CloudPageStateWrite,
} from "../../packages/cloud-protocol/src/pull-local";
import { runCloudPullContract } from "../fixtures/cloud-pull-contract";
import { cloudScope } from "../fixtures/cloud-durable-contract";

it("runs the existing resumable-pull contract through the native IPC bridge", async () => {
  const folder = mkdtempSync(join(tmpdir(), "synkies-native-pull-bridge-"));
  const backends = new Set<SQLiteCloudStateStore>();
  try {
    const result = await runCloudPullContract((name, hook) => {
      const backend = new SQLiteCloudStateStore(
        join(folder, `${name}.sqlite3`),
        hook,
      );
      backends.add(backend);
      const call = (async (command: string, args: Record<string, unknown>) => {
        const scope = args.scope as CloudScope;
        switch (command) {
          case "read_cloud_draft":
            return backend.read(scope, args.noteId as string);
          case "commit_cloud_draft":
            return backend.commit(
              scope,
              args.noteId as string,
              args.expectedGeneration as number | null,
              args.next as CloudClientState,
            );
          case "read_cloud_pull":
            return backend.readPull(scope, args.noteIds as string[]);
          case "commit_cloud_pull":
            return backend.commitPull(
              scope,
              args.expectedGeneration as number | null,
              args.next as CloudPullProgress,
              args.writes as CloudPageStateWrite[],
            );
          default:
            throw Error("Unexpected native IPC command");
        }
      }) as NativeCloudInvoke;
      const bridge = new NativeCloudStateStore(cloudScope, call);
      const close = bridge.close.bind(bridge);
      bridge.close = async () => {
        await close();
        await backend.close();
        backends.delete(backend);
      };
      return bridge;
    });
    expect(Object.keys(result.checks)).toHaveLength(4);
    expect(Object.values(result.checks).every(Boolean)).toBe(true);
  } finally {
    for (const backend of backends) await backend.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
it("rejects invalid page sets, foreign scopes and closed requests before IPC", async () => {
  const call = vi.fn(async () => ({
    progress: null,
    states: {},
  })) as unknown as NativeCloudInvoke;
  const bridge = new NativeCloudStateStore(cloudScope, call);
  await expect(
    bridge.readPull(cloudScope, ["duplicate", "duplicate"]),
  ).rejects.toThrow();
  await expect(
    bridge.readPull(
      cloudScope,
      Array.from({ length: 33 }, (_, n) => `note-${n}`),
    ),
  ).rejects.toThrow();
  await expect(
    bridge.readPull({ ...cloudScope, ownerSubject: "other" }, []),
  ).rejects.toThrow();
  expect(call).not.toHaveBeenCalled();
  await bridge.close();
  await expect(bridge.readPull(cloudScope, [])).rejects.toThrow("closed");
  expect(call).not.toHaveBeenCalled();
});
it("refuses missing, additional or malformed returned rows instead of hiding them", async () => {
  for (const reply of [
    { progress: null, states: {} },
    { progress: null, states: { note: null, other: null } },
    { progress: {}, states: { note: null } },
    { progress: null, states: { note: {} } },
  ]) {
    const bridge = new NativeCloudStateStore(
      cloudScope,
      (async () => reply) as NativeCloudInvoke,
    );
    await expect(bridge.readPull(cloudScope, ["note"])).rejects.toThrow();
  }
});
it("captures requested IDs while the native snapshot is pending", async () => {
  let release!: (value: unknown) => void;
  const call = vi.fn(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const bridge = new NativeCloudStateStore(
    cloudScope,
    call as NativeCloudInvoke,
  );
  const ids = ["note"],
    pending = bridge.readPull(cloudScope, ids);
  ids[0] = "changed";
  expect(call.mock.calls[0]).toEqual([
    "read_cloud_pull",
    { scope: cloudScope, noteIds: ["note"] },
  ]);
  release({ progress: null, states: { note: null } });
  expect(await pending).toEqual({ progress: null, states: { note: null } });
});
