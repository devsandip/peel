import { expect, it, vi } from "vitest";
import fixture from "../fixtures/native-cloud-draft.json";
import {
  NativeCloudStateStore,
  type NativeCloudInvoke,
} from "../../packages/storage/src/native-cloud";
import {
  DurableCloudClient,
  type CloudScope,
} from "../../packages/cloud-protocol/src/durable";
import {
  cloudStatus,
  validateCloudClientState,
  type CloudClientState,
} from "../../packages/cloud-protocol/src/index";
const scope: CloudScope = {
  version: 1,
  ownerSubject: "synthetic:owner",
  collectionId: "cloud-fixture",
  modeGeneration: 1,
};
function ipc() {
  const rows = new Map<string, CloudClientState>();
  const calls = vi.fn(
    async (command: string, args: Record<string, unknown>) => {
      const key = JSON.stringify([args.scope, args.noteId]);
      if (command === "read_cloud_draft")
        return structuredClone(rows.get(key) ?? null);
      if (command !== "commit_cloud_draft")
        throw Error("Unexpected IPC command");
      const previous = rows.get(key);
      if ((previous?.generation ?? null) !== args.expectedGeneration)
        return false;
      rows.set(key, structuredClone(args.next as CloudClientState));
      return true;
    },
  );
  return { rows, calls, call: calls as NativeCloudInvoke };
}
it("uses the shared Rust fixture and retains queued work through a new native bridge", async () => {
  const wire = ipc();
  const store = new NativeCloudStateStore(scope, wire.call);
  const client = new DurableCloudClient(store, scope);
  const state = validateCloudClientState(fixture as CloudClientState);
  await client.save("draft-1", state.current!, null);
  expect(await client.get("draft-1")).toEqual(state);
  const queued = await client.prepare("draft-1", 1, "operation-1");
  expect(queued.inFlight?.snapshot?.bodyMarkdown).toBe(
    "Synthetic native Cloud draft\nनोट 中文 café\n- [ ] ##work",
  );
  expect(cloudStatus(queued)).toBe("waiting");
  await store.close();
  const reopened = new DurableCloudClient(
    new NativeCloudStateStore(scope, wire.call),
    scope,
  );
  expect(await reopened.get("draft-1")).toEqual(queued);
});
it("captures scope, rejects cross-account or closed requests before IPC", async () => {
  const wire = ipc(),
    captured = structuredClone(scope);
  const store = new NativeCloudStateStore(captured, wire.call);
  captured.ownerSubject = "changed";
  await store.read(scope, "draft-1");
  expect(wire.calls.mock.calls[0][1].scope).toEqual(scope);
  for (const other of [
    { ...scope, ownerSubject: "other" },
    { ...scope, collectionId: "other" },
    { ...scope, modeGeneration: 2 },
  ]) {
    await expect(store.read(other, "draft-1")).rejects.toThrow();
  }
  expect(wire.calls).toHaveBeenCalledTimes(1);
  await store.close();
  await expect(store.read(scope, "draft-1")).rejects.toThrow("closed");
  expect(wire.calls).toHaveBeenCalledTimes(1);
});
it("refuses stale writes while retaining the previously committed draft", async () => {
  const wire = ipc();
  const first = new DurableCloudClient(
    new NativeCloudStateStore(scope, wire.call),
    scope,
  );
  const second = new DurableCloudClient(
    new NativeCloudStateStore(scope, wire.call),
    scope,
  );
  await first.save(
    "draft-1",
    validateCloudClientState(fixture as CloudClientState).current!,
    null,
  );
  await expect(
    second.save(
      "draft-1",
      validateCloudClientState(fixture as CloudClientState).current!,
      null,
    ),
  ).rejects.toThrow("generation changed");
  expect(
    await new NativeCloudStateStore(scope, wire.call).commit(
      scope,
      "draft-1",
      null,
      fixture as CloudClientState,
    ),
  ).toBe(false);
  expect(await first.get("draft-1")).toEqual(fixture);
});
it("does not convert malformed data, ambiguous acknowledgements or storage errors into retained success", async () => {
  const invalidRead = new NativeCloudStateStore(scope, (async () => ({
    ...fixture,
    noteId: "other",
  })) as NativeCloudInvoke);
  await expect(invalidRead.read(scope, "draft-1")).rejects.toThrow();
  for (const reply of [null, {}, "true", 1]) {
    const store = new NativeCloudStateStore(
      scope,
      (async () => reply) as NativeCloudInvoke,
    );
    await expect(
      store.commit(scope, "draft-1", null, fixture as CloudClientState),
    ).rejects.toThrow("acknowledgement");
  }
  const failure = new NativeCloudStateStore(scope, async () => {
    throw Error("Synthetic storage refusal");
  });
  await expect(
    failure.commit(scope, "draft-1", null, fixture as CloudClientState),
  ).rejects.toThrow("storage refusal");
});
