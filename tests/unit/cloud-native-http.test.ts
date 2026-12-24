import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import {
  createCloudNativeHTTP,
  type CloudNativeSession,
} from "../../apps/web/src/cloud-native-http";
import { CLOUD_HTTP_DEADLINE_MS } from "../../apps/web/src/cloud-json";
import { cloudDraft, cloudScope } from "../fixtures/cloud-durable-contract";
import {
  createCloudClient,
  saveCloudDraft,
  startCloudMutation,
} from "../../packages/cloud-protocol/src/index";
import {
  CloudMutationService,
  CloudServerError,
} from "../../packages/cloud-protocol/src/server";
import { createCloudMutationHandler } from "../../packages/cloud-protocol/src/server-http";
import { SQLiteCloudServerStore } from "../../packages/cloud-protocol/src/server-sqlite";
import {
  CLOUD_PAGE_WIRE_BYTES,
  CloudCursorSigner,
  CloudPullService,
  type CloudPullStart,
  type CloudPullPage,
  type PullLocation,
} from "../../packages/cloud-protocol/src/pull";

const origin = "https://synthetic.example";
const tokenFor = (owner = cloudScope.ownerSubject, label = "synthetic") =>
  `${label}.${Buffer.from(JSON.stringify({ sub: owner })).toString("base64url")}.signature`;
const token = tokenFor(); // Fixture only, never a verified credential.
const failure = /^Cloud native transport unavailable$/;
const signal = () => new AbortController().signal;
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
};
function session(lifetime = new AbortController()) {
  const value = {
    ownerSubject: cloudScope.ownerSubject,
    sessionId: "synthetic-session",
    accessToken: token,
  };
  const credential = vi.fn(async () => ({ ...value }));
  const config: CloudNativeSession = {
    ownerSubject: value.ownerSubject,
    sessionId: value.sessionId,
    signal: lifetime.signal,
    credential,
  };
  return { config, credential, value, lifetime };
}
const fake = (run: (url: string, options: RequestInit) => Promise<Response>) =>
  vi.fn(run) as unknown as typeof fetch;
async function mutation() {
  const state = await startCloudMutation(
    saveCloudDraft(
      createCloudClient(cloudScope.collectionId, "synthetic-note"),
      { kind: "upsert", snapshot: cloudDraft("Synthetic native HTTP source") },
    ),
    "synthetic-native-operation",
  );
  return {
    version: 1 as const,
    collectionId: cloudScope.collectionId,
    modeGeneration: 1,
    mutation: state.inFlight!,
  };
}
const bootstrap = {
  kind: "bootstrap" as const,
  scope: {
    version: 1 as const,
    collectionId: cloudScope.collectionId,
    modeGeneration: 1,
  },
};

it("runs context, mutation, bootstrap, pages and resume through the actual server routes with synthetic caller authority", async () => {
  const folder = mkdtempSync(join(tmpdir(), "synkies-native-http-"));
  const store = new SQLiteCloudServerStore(join(folder, "server.sqlite3"));
  const now = 1800000000000;
  try {
    await store.seedAccount({
      ...cloudScope,
      status: "active",
      entitlement: "active",
      revision: 1,
      sequence: 0,
      wall: 0,
    });
    const signingKey = await crypto.subtle.importKey(
      "raw",
      new Uint8Array(32).fill(7),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"],
    );
    const handler = createCloudMutationHandler(
      new CloudMutationService(store, () => now),
      async (request) => {
        if (request.headers.get("authorization") !== `Bearer ${token}`)
          throw new CloudServerError("unauthorized", 401);
        return cloudScope.ownerSubject;
      },
      new CloudPullService(
        store,
        new CloudCursorSigner(signingKey, () => now),
        () => now,
      ),
    );
    const requests: Request[] = [];
    const fetcher = fake(async (url, options) => {
      expect(options).toMatchObject({
        credentials: "omit",
        mode: "cors",
        redirect: "error",
        cache: "no-store",
        referrerPolicy: "no-referrer",
      });
      const request = new Request(url, options);
      expect(request.headers.get("cookie")).toBeNull();
      expect(request.headers.get("x-peel-csrf")).toBeNull();
      requests.push(request);
      return handler(request);
    });
    const s = session();
    const http = createCloudNativeHTTP({ origin }, s.config, fetcher);
    const scope = await http.readContext(signal());
    expect(scope).toEqual(cloudScope);
    expect(Object.isFrozen(scope)).toBe(true);
    const reply = await http.mutationSender(scope)(await mutation(), signal());
    expect(reply.status).toBe(200);
    expect((reply.body as any).receipt.outcome).toBe("applied");
    const download = http.downloadSender(scope);
    const started = await download(bootstrap, signal());
    expect(started.status).toBe(200);
    let location: PullLocation | null = (started.body as CloudPullStart).next;
    let checkpoint: string | null = null;
    const bodies: string[] = [];
    for (let count = 0; location; count++) {
      expect(count).toBeLessThan(4);
      const page = await download({ kind: "page", location }, signal());
      expect(page.status).toBe(200);
      bodies.push(JSON.stringify(page.body));
      location = (page.body as CloudPullPage).next;
      checkpoint = (page.body as CloudPullPage).checkpoint;
    }
    expect(bodies.join(" ")).toContain("Synthetic native HTTP source");
    expect(checkpoint).toBeTruthy();
    expect(
      (await download({ kind: "resume", checkpoint: checkpoint! }, signal()))
        .status,
    ).toBe(200);
    expect(s.credential).toHaveBeenCalledTimes(requests.length);
    // The server, not this adapter, rejects an expired/invalid fixture credential.
    s.value.accessToken = tokenFor(cloudScope.ownerSubject, "invalid");
    await expect(http.readContext(signal())).rejects.toMatchObject({
      kind: "sign-in-required",
    });
    expect(await store.readAccount(cloudScope.ownerSubject)).toMatchObject({
      sequence: 1,
    });
  } finally {
    await store.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

it.each([
  "ownerSubject",
  "sessionId",
  "accessToken",
  "token-owner",
  "oversize",
  "extra",
])(
  "refuses mismatched or malformed credential %s before dispatch",
  async (kind) => {
    const s = session(),
      fetcher = vi.fn();
    const http = createCloudNativeHTTP({ origin }, s.config, fetcher);
    if (kind === "ownerSubject") s.value.ownerSubject = "other-owner";
    if (kind === "sessionId") s.value.sessionId = "same-owner-new-session";
    if (kind === "token-owner") s.value.accessToken = tokenFor("other-owner");
    if (kind === "accessToken")
      s.value.accessToken = "private\r\nCookie: unwanted";
    if (kind === "oversize") s.value.accessToken = "x".repeat(8182) + ".a.b";
    if (kind === "extra") (s.value as any).paid = true;
    await expect(http.readContext(signal())).rejects.toThrow(failure);
    expect(fetcher).not.toHaveBeenCalled();
  },
);

it("captures origin, provider and scope before caller mutation, but accepts same-session token rotation", async () => {
  const s = session(),
    config = { origin },
    scope = { ...cloudScope };
  const calls: RequestInit[] = [];
  const fetcher = fake(async (url, options) => {
    expect(url).toBe(`${origin}/v1/sync/bootstrap`);
    calls.push(options);
    return Response.json({});
  });
  const http = createCloudNativeHTTP(config, s.config, fetcher);
  const send = http.downloadSender(scope);
  config.origin = "https://other.example";
  s.config.credential = async () => {
    throw Error("must not replace provider");
  };
  s.config.ownerSubject = "other-owner";
  s.config.sessionId = "other-session";
  scope.collectionId = "other-library";
  await send(bootstrap, signal());
  s.value.accessToken = tokenFor(cloudScope.ownerSubject, "rotated");
  await send(bootstrap, signal());
  expect(new Headers(calls[0].headers).get("authorization")).toBe(
    `Bearer ${token}`,
  );
  expect(new Headers(calls[1].headers).get("authorization")).toBe(
    `Bearer ${tokenFor(cloudScope.ownerSubject, "rotated")}`,
  );
});

it("refuses foreign scopes and foreign library generations before credentials or payload dispatch", async () => {
  const s = session(),
    fetcher = vi.fn();
  const http = createCloudNativeHTTP({ origin }, s.config, fetcher);
  expect(() =>
    http.mutationSender({ ...cloudScope, ownerSubject: "other-owner" }),
  ).toThrow(failure);
  const outgoing = await mutation();
  for (const change of [
    { collectionId: "other-library" },
    { modeGeneration: 2 },
  ]) {
    await expect(
      http.mutationSender(cloudScope)({ ...outgoing, ...change }, signal()),
    ).rejects.toThrow(failure);
    await expect(
      http.downloadSender(cloudScope)(
        { ...bootstrap, scope: { ...bootstrap.scope, ...change } },
        signal(),
      ),
    ).rejects.toThrow(failure);
  }
  expect(s.credential).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});

it("refuses a foreign server context before a caller can open that library", async () => {
  const http = createCloudNativeHTTP(
    { origin },
    session().config,
    fake(async () =>
      Response.json({ ...cloudScope, ownerSubject: "other-owner" }),
    ),
  );
  await expect(http.readContext(signal())).rejects.toThrow(failure);
});

it.each([
  "http://localhost:49152",
  "http://remote.example",
  `${origin}/`,
  `${origin}/path`,
  `${origin}?q`,
  `${origin}#x`,
  "https://user:private@synthetic.example",
])("refuses noncanonical native origin %s", (value) => {
  expect(() =>
    createCloudNativeHTTP({ origin: value }, session().config, vi.fn()),
  ).toThrow(failure);
});

it.each(["lifetime", "request"])(
  "settles cancellation during credential acquisition and ignores the late result: %s",
  async (kind) => {
    const s = session(),
      request = new AbortController(),
      pending = deferred<any>(),
      entered = deferred<void>(),
      fetcher = vi.fn();
    s.config.credential = async () => {
      entered.resolve();
      return pending.promise;
    };
    const http = createCloudNativeHTTP({ origin }, s.config, fetcher);
    const task = http.readContext(request.signal),
      check = expect(task).rejects.toThrow(failure);
    await entered.promise;
    (kind === "lifetime" ? s.lifetime : request).abort("private reason");
    await check;
    pending.resolve(s.value);
    await Promise.resolve();
    expect(fetcher).not.toHaveBeenCalled();
    if (kind === "lifetime")
      await expect(http.readContext(signal())).rejects.toThrow(failure);
  },
);

it("includes an uncooperative credential provider in the operation deadline", async () => {
  vi.useFakeTimers();
  try {
    const s = session(),
      fetcher = vi.fn();
    s.config.credential = () => new Promise(() => {});
    const task = createCloudNativeHTTP(
      { origin },
      s.config,
      fetcher,
    ).readContext(signal());
    const check = expect(task).rejects.toThrow(failure);
    await vi.advanceTimersByTimeAsync(CLOUD_HTTP_DEADLINE_MS + 1);
    await check;
    expect(fetcher).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

it.each([
  "redirect",
  "redirect-status",
  "foreign-url",
  "oversize",
  "malformed-json",
  "fetch-error",
])(
  "refuses unsafe native response %s with no diagnostic leakage or retry",
  async (kind) => {
    const response =
      kind === "oversize"
        ? new Response(new Uint8Array(CLOUD_PAGE_WIRE_BYTES + 1), {
            headers: { "content-type": "application/json" },
          })
        : new Response(
            kind === "malformed-json" ? "private diagnostic" : "{}",
            {
              status: kind === "redirect-status" ? 302 : 200,
              headers: { "content-type": "application/json" },
            },
          );
    if (kind === "redirect")
      Object.defineProperty(response, "redirected", { value: true });
    if (kind === "foreign-url")
      Object.defineProperty(response, "url", {
        value: "https://other.example/private",
      });
    const fetcher = fake(async () => {
      if (kind === "fetch-error") throw Error("private bearer diagnostic");
      return response;
    });
    await expect(
      createCloudNativeHTTP({ origin }, session().config, fetcher).readContext(
        signal(),
      ),
    ).rejects.toThrow(failure);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(response.body?.locked).toBe(false);
  },
);

it("cancels the native body reader on session end and suppresses late response publication", async () => {
  const s = session(),
    entered = deferred<void>(),
    canceled = vi.fn();
  const response = new Response(
    new ReadableStream({
      cancel: canceled,
    }),
    { headers: { "content-type": "application/json" } },
  );
  const getReader = response.body!.getReader.bind(response.body!);
  vi.spyOn(response.body!, "getReader").mockImplementation(() => {
    entered.resolve();
    return getReader();
  });
  const task = createCloudNativeHTTP(
    { origin },
    s.config,
    fake(async () => response),
  ).readContext(signal());
  const check = expect(task).rejects.toThrow(failure);
  // The stream can pull eagerly; wait for the transport to acquire the reader.
  await entered.promise;
  s.lifetime.abort();
  await check;
  expect(canceled).toHaveBeenCalledTimes(1);
  expect(response.body!.locked).toBe(false);
});
