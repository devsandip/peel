import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import {
  CloudNativeLogin,
  NATIVE_CALLBACKS,
} from "../../apps/web/src/cloud-native-login";
import { CloudDraftSession } from "../../apps/web/src/cloud-draft-session";
import { CloudNativeWorkspaceSession } from "../../apps/web/src/cloud-native-workspace-session";
import { SQLiteCloudStateStore } from "../../packages/cloud-protocol/src/store-sqlite";
import { SQLiteCloudServerStore } from "../../packages/cloud-protocol/src/server-sqlite";
import { createCognitoCallerResolver } from "../../packages/cloud-protocol/src/cognito-auth";
import { CloudMutationService } from "../../packages/cloud-protocol/src/server";
import { createCloudMutationHandler } from "../../packages/cloud-protocol/src/server-http";
import {
  CloudCursorSigner,
  CloudPullService,
} from "../../packages/cloud-protocol/src/pull";
import { DurableCloudClient } from "../../packages/cloud-protocol/src/durable";
import { cloudScope } from "../fixtures/cloud-durable-contract";
import {
  syntheticAccessToken,
  syntheticCognito,
  syntheticJwks,
  syntheticPublicJwks,
} from "../fixtures/cloud-auth";
const origin = "https://synthetic-api.example";
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
async function fixture(
  run: (f: Awaited<ReturnType<typeof create>>) => Promise<void>,
) {
  const f = await create();
  try {
    await run(f);
  } finally {
    await f.close();
  }
}
async function create() {
  const folder = mkdtempSync(join(tmpdir(), "synkies-native-workspace-")),
    remote = new SQLiteCloudServerStore(join(folder, "server.sqlite3")),
    stores: SQLiteCloudStateStore[] = [];
  let nonce = "",
    after:
      null | ((request: Request, response: Response) => Promise<Response>) =
      null;
  const requests: Request[] = [];
  await remote.seedAccount({
    ...cloudScope,
    status: "active",
    entitlement: "active",
    revision: 1,
    sequence: 0,
    wall: 0,
  });
  const key = await crypto.subtle.generateKey(
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
  const handler = createCloudMutationHandler(
    new CloudMutationService(remote),
    createCognitoCallerResolver(syntheticCognito, {
      jwksCache: syntheticJwks(),
    }),
    new CloudPullService(remote, new CloudCursorSigner(key)),
  );
  const fetcher = vi.fn(async (url, init) => {
    const target = new URL(String(url));
    if (target.pathname === "/oauth2/token")
      return Response.json({
        token_type: "Bearer",
        access_token: syntheticAccessToken(cloudScope.ownerSubject),
        id_token: syntheticAccessToken(cloudScope.ownerSubject, {
          token_use: "id",
          client_id: undefined,
          scope: undefined,
          aud: syntheticCognito.clientIds[0],
          nonce,
        }),
      });
    if (target.pathname.endsWith("/.well-known/jwks.json"))
      return Response.json(syntheticPublicJwks());
    expect(target.origin).toBe(origin);
    expect(init.credentials).toBe("omit");
    const request = new Request(url, init);
    requests.push(request.clone());
    const response = await handler(request);
    return after ? after(request, response) : response;
  }) as unknown as typeof fetch;
  const login = new CloudNativeLogin(
    {
      providerOrigin: "https://synthetic-login.example",
      userPoolId: syntheticCognito.userPoolId,
      clientId: syntheticCognito.clientIds[0],
      requiredScope: syntheticCognito.requiredScope,
      callbackUri: NATIVE_CALLBACKS[0],
    },
    async (url) => {
      const auth = new URL(url);
      nonce = auth.searchParams.get("nonce")!;
      return `${NATIVE_CALLBACKS[0]}?state=${auth.searchParams.get("state")}&code=synthetic`;
    },
    fetcher,
  );
  const session = await login.signIn();
  const resolver = vi.fn(async () => {
    const store = new SQLiteCloudStateStore(
      join(folder, `cache-${stores.length}.sqlite3`),
    );
    stores.push(store);
    return store;
  });
  const model = () =>
    new CloudNativeWorkspaceSession({ origin }, session, resolver, fetcher);
  return {
    login,
    session,
    model,
    resolver,
    requests,
    remote,
    stores,
    setAfter: (value: typeof after) => {
      after = value;
    },
    fetcher,
    close: async () => {
      login.signOut();
      await Promise.all(stores.map((s) => s.close()));
      await remote.close();
      rmSync(folder, { recursive: true, force: true });
    },
  };
}
it("composes a real verified native session, server-selected cache and owners without transferring notes on sign-in", async () =>
  fixture(async (f) => {
    const model = f.model(),
      a = model.prepare(),
      b = model.prepare();
    expect(a).toBe(b);
    const ready = await a;
    expect(ready.context.scope).toEqual(cloudScope);
    expect(f.requests.map((r) => new URL(r.url).pathname)).toEqual([
      "/v1/library-context",
    ]);
    expect(f.resolver).toHaveBeenCalledTimes(1);
    expect(model.current()).toBe(ready);
    expect(
      (await f.remote.readAccount(cloudScope.ownerSubject))?.sequence,
    ).toBe(0);
  }));
it("keeps a retained native draft Pending through Put away until the matching server reply, then downloads it into another cache", async () =>
  fixture(async (f) => {
    const entered = deferred<void>(),
      release = deferred<void>();
    f.setAfter(async (request, response) => {
      if (new URL(request.url).pathname === "/v1/mutations") {
        entered.resolve();
        await release.promise;
      }
      return response;
    });
    const model = f.model(),
      ready = await model.prepare(),
      upload = ready.owners.create(ready.context);
    upload.session.edit("Synthetic native composed draft");
    await upload.session.flush();
    const task = upload.upload();
    try {
      await entered.promise;
      expect(upload.session.snapshot().status).toBe("Pending upload");
      await upload.session.putAway();
      ready.owners.putAway({
        context: ready.context,
        upload,
        session: upload.session,
      });
      expect(ready.owners.retainedOwners()).toContain(upload);
    } finally {
      release.resolve();
    }
    await task;
    const noteId = upload.session.snapshot().noteId;
    expect(
      (
        await new DurableCloudClient(ready.context.store, cloudScope).get(
          noteId,
        )
      )?.pending,
    ).toBeNull();
    f.setAfter(null);
    const second = await f.model().prepare();
    expect((await second.download.download()).kind).toBe("complete");
    expect(
      (
        await new DurableCloudClient(second.context.store, cloudScope).get(
          noteId,
        )
      )?.current?.snapshot?.bodyMarkdown,
    ).toBe("Synthetic native composed draft");
  }));
it("sign-out hides the old workspace immediately while retaining its original pending draft for recovery", async () =>
  fixture(async (f) => {
    const model = f.model(),
      ready = await model.prepare(),
      upload = ready.owners.create(ready.context);
    upload.session.edit("Original account recovery");
    await upload.session.flush();
    f.login.signOut();
    expect(model.current()).toBeNull();
    expect(model.retained()).toBe(ready);
    expect(model.snapshot().kind).toBe("canceled");
    expect(upload.session.snapshot()).toMatchObject({
      bodyMarkdown: "Original account recovery",
      status: "Pending upload",
      retained: true,
    });
    await upload.upload();
    expect(f.requests).toHaveLength(1);
    expect(
      (await f.remote.readAccount(cloudScope.ownerSubject))?.sequence,
    ).toBe(0);
  }));
it("rejects a foreign server scope before resolving any cache", async () =>
  fixture(async (f) => {
    f.setAfter(async () =>
      Response.json({ ...cloudScope, ownerSubject: "other-owner" }),
    );
    await expect(f.model().prepare()).rejects.toThrow();
    expect(f.resolver).not.toHaveBeenCalled();
  }));
it("cancels uncooperative context reads and does not open a cache after a late reply", async () =>
  fixture(async (f) => {
    const entered = deferred<void>(),
      release = deferred<void>();
    f.setAfter(async (_, response) => {
      entered.resolve();
      await release.promise;
      return response;
    });
    const model = f.model(),
      task = model.prepare(),
      check = expect(task).rejects.toThrow();
    await entered.promise;
    f.login.signOut();
    await check;
    release.resolve();
    await Promise.resolve();
    expect(model.current()).toBeNull();
    expect(f.resolver).not.toHaveBeenCalled();
  }));

it("expired credentials preserve cached editing and Put away without dispatch, until explicit sign-out", async () =>
  fixture(async (f) => {
    const model = f.model(),
      ready = await model.prepare();
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 3600_000);
    try {
      await expect(
        f.session.credential(new AbortController().signal),
      ).rejects.toThrow();
    } finally {
      clock.mockRestore();
    }
    expect(f.login.snapshot()).toMatchObject({
      kind: "sign-in-required",
      ownerSubject: cloudScope.ownerSubject,
    });
    expect(model.current()).toBe(ready);
    expect(model.signal.aborted).toBe(false);
    const upload = ready.owners.create(ready.context);
    upload.session.edit("Synthetic cached draft after credential expiry");
    await upload.session.flush();
    await upload.upload();
    await upload.session.putAway();
    ready.owners.putAway({
      context: ready.context,
      upload,
      session: upload.session,
    });
    const noteId = upload.session.snapshot().noteId;
    expect(upload.session.snapshot()).toMatchObject({
      status: "Pending upload",
      retained: true,
    });
    expect(
      (
        await new DurableCloudClient(ready.context.store, cloudScope).get(
          noteId,
        )
      )?.current?.snapshot?.bodyMarkdown,
    ).toBe("Synthetic cached draft after credential expiry");
    const reopened = await CloudDraftSession.open(
      ready.context.store,
      cloudScope,
      noteId,
    );
    expect(reopened.snapshot()).toMatchObject({
      bodyMarkdown: "Synthetic cached draft after credential expiry",
      status: "Pending upload",
      retained: true,
      canEdit: true,
    });
    expect(f.requests).toHaveLength(1);
    expect(
      (await f.remote.readAccount(cloudScope.ownerSubject))?.sequence,
    ).toBe(0);
    f.login.signOut();
    expect(model.current()).toBeNull();
    expect(model.signal.aborted).toBe(true);
    expect(model.retained()).toBe(ready);
  }));
