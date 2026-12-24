import "@vitejs/plugin-react/preamble";
import "../../apps/web/src/styles.css";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { deleteDB } from "idb";
import { NativeAccountBoundary } from "../../apps/web/src/native-account-boundary";
import { loadNativeAccountRuntime } from "../../apps/web/src/native-account-runtime";
import type { NativeCloudInvoke } from "../../packages/storage/src/native-cloud";
import {
  CloudNativeLogin,
  NATIVE_CALLBACKS,
  type NativeAccountController,
  type NativeLoginView,
} from "../../apps/web/src/cloud-native-login";
import { CloudNativePersistentLogin } from "../../apps/web/src/cloud-native-persistent-login";
import type { NativeCredentialRecord } from "../../packages/storage/src/native-cloud-credentials";
import { CloudNativeWorkspaceSession } from "../../apps/web/src/cloud-native-workspace-session";
import {
  NativeCloudAccount,
  NativeCloudWorkspace,
} from "../../apps/web/src/native-cloud-ui";
import { IndexedDBCloudStateStore } from "../../packages/cloud-protocol/src/store-idb";
import type { CloudScope } from "../../packages/cloud-protocol/src/durable";
import type { CloudNativeSession } from "../../apps/web/src/cloud-native-http";
const config = Reflect.get(window, "nativeCloudConfig") as {
  api: string;
  token: string;
  scope: CloudScope;
  jwks: unknown;
};
const prefix = new URL(location.href).searchParams.get("db");
if (
  !prefix ||
  !/^peel-m0-cloud-native-wiring-[a-z0-9-]+$/.test(prefix) ||
  new URL(config.api).hostname !== "127.0.0.1"
)
  throw Error("Owned native Cloud fixture required");
const persistent = new URL(location.href).searchParams.get("restore") === "1";
const nativeRuntime =
  new URL(location.href).searchParams.get("runtime") === "1";
const originalNonce = "n".repeat(43);
let storedCredential: NativeCredentialRecord | null = {
  version: 1,
  phase: "active",
  ownerSubject: config.scope.ownerSubject,
  sessionId: crypto.randomUUID(),
  revision: crypto.randomUUID(),
  refreshToken: "r",
  originalNonce,
};
if (nativeRuntime && !persistent) storedCredential = null;
let heldActive = false,
  releaseActive: (() => void) | null = null;
const store = {
  read: async () => structuredClone(storedCredential),
  write: async (expected: string | null, next: NativeCredentialRecord) => {
    const commit = () => {
      if ((storedCredential?.revision ?? null) !== expected) return false;
      storedCredential = structuredClone(next);
      return true;
    };
    if (persistent && next.phase === "active") {
      heldActive = true;
      return new Promise<boolean>((done) => {
        releaseActive = () => {
          heldActive = false;
          done(commit());
        };
      });
    }
    return commit();
  },
};
let browserEntered = false;
let nonce = "",
  releaseBrowser: (() => void) | null = null,
  holdBrowser = false;
const stores: IndexedDBCloudStateStore[] = [];
const fetcher: typeof fetch = async (value, init) => {
  const url = new URL(String(value));
  if (url.pathname === "/oauth2/token") {
    const refresh =
      new URLSearchParams(String(init?.body)).get("grant_type") ===
      "refresh_token";
    return Response.json(
      await window.syntheticNativeTokens(refresh ? originalNonce : nonce),
    );
  }
  if (url.pathname.endsWith("/.well-known/jwks.json"))
    return Response.json(config.jwks);
  if (url.origin !== "https://synthetic-api.example")
    throw Error("Fixture destination refused");
  // Explicit test-only native HTTP proxy: real SQLite server, injected fixture caller authority.
  const headers = new Headers(init?.headers);
  headers.delete("authorization");
  headers.set("x-synthetic-fixture", config.token);
  const response = await fetch(new URL(url.pathname + url.search, config.api), {
    ...init,
    headers,
    mode: "cors",
    credentials: "omit",
  });
  return new Response(await response.arrayBuffer(), {
    status: response.status,
    headers: response.headers,
  });
};
const Login = persistent ? CloudNativePersistentLogin : CloudNativeLogin;
const login = new Login(
  {
    providerOrigin: "https://synthetic-login.example",
    userPoolId: "us-east-1_Synthetic",
    clientId: "syntheticNative",
    requiredScope: "peel/sync",
    callbackUri: NATIVE_CALLBACKS[0],
  },
  async (url) => {
    browserEntered = true;
    const auth = new URL(url);
    nonce = auth.searchParams.get("nonce")!;
    if (holdBrowser)
      await new Promise<void>((done) => {
        releaseBrowser = done;
      });
    return `${NATIVE_CALLBACKS[0]}?state=${auth.searchParams.get("state")}&code=synthetic`;
  },
  fetcher,
  store,
);
let holdSignOut = false,
  failSignOut = false,
  releaseSignOut: (() => void) | null = null;
// Synthetic async-controller boundary. Actual persistent CAS races have unit coverage.
let restoring = false;
const restoringView: NativeLoginView = Object.freeze({ kind: "restoring" });
const restoreListeners = new Set<() => void>();
const account: NativeAccountController = {
  snapshot: () => (restoring ? restoringView : login.snapshot()),
  current: login.current,
  subscribe: (listener) => {
    restoreListeners.add(listener);
    const stop = login.subscribe(listener);
    return () => {
      stop();
      restoreListeners.delete(listener);
    };
  },
  signIn: login.signIn,
  signOut: async () => {
    restoring = false;
    await login.signOut();
    if (holdSignOut)
      await new Promise<void>((done) => {
        releaseSignOut = done;
      });
    if (failSignOut) throw Error("Synthetic logout refusal");
  },
};
let prepared: CloudNativeWorkspaceSession | null = null;
const workspace = (session: CloudNativeSession) =>
  new CloudNativeWorkspaceSession(
    { origin: "https://synthetic-api.example" },
    session,
    async () => {
      const store = new IndexedDBCloudStateStore(`${prefix}-${stores.length}`);
      stores.push(store);
      return store;
    },
    fetcher,
  );
function Harness() {
  const [model, setModel] = useState<CloudNativeWorkspaceSession | null>(null),
    [open, setOpen] = useState(false);
  return (
    <>
      <NativeCloudAccount
        login={account}
        workspace={workspace}
        onPrepared={(model) => {
          prepared = model;
          setModel(model);
        }}
      />
      {model && !open && (
        <button onClick={() => setOpen(true)}>
          Open synthetic Cloud workspace
        </button>
      )}
      {model && open && <NativeCloudWorkspace session={model} />}
    </>
  );
}
const runtimeCommands: string[] = [];
const capabilityMode = new URL(location.href).searchParams.get("cap");
let runtimeDisposals = 0;
let metadataHeld = false,
  releaseMetadata: (() => void) | null = null,
  unmountRuntime = () => {};
const httpRequests = new Map<
  string,
  {
    url: string;
    method: string;
    headers: Record<string, string>;
    body: string | null;
  }
>();
const authorizeRequests = new Map<string, URL>();
const runtimeCall: NativeCloudInvoke = async <T,>(
  command: string,
  args: any,
): Promise<T> => {
  runtimeCommands.push(command);
  if (command === "native_cloud_capability") {
    if (capabilityMode === "held" || capabilityMode === "late-runtime") {
      metadataHeld = true;
      await new Promise<void>((done) => {
        releaseMetadata = done;
      });
      metadataHeld = false;
    }
    if (capabilityMode === "absent") return null as T;
    if (capabilityMode === "error")
      throw Error("Synthetic private capability diagnostic");
    return {
      version: 1,
      profileId: "p".repeat(43),
      providerOrigin: "https://synthetic-login.example",
      apiOrigin: "https://synthetic-api.example",
      userPoolId: "us-east-1_Synthetic",
      clientId: "syntheticNative",
      callbackUri: NATIVE_CALLBACKS[0],
      requiredScope: "peel/sync",
    } as T;
  }
  if (command === "native_cloud_credential_read")
    return (await store.read()) as T;
  if (command === "native_cloud_credential_write")
    return (await store.write(args.expectedRevision, args.record)) as T;
  if (command === "native_cloud_begin_authorize") {
    const url = new URL(args.url);
    authorizeRequests.set(args.requestId, url);
    nonce = url.searchParams.get("nonce")!;
    browserEntered = true;
    return null as T;
  }
  if (command === "native_cloud_finish_authorize") {
    if (holdBrowser)
      await new Promise<void>((done) => {
        releaseBrowser = done;
      });
    const url = authorizeRequests.get(args.requestId)!;
    return `${url.searchParams.get("redirect_uri")}?state=${url.searchParams.get("state")}&code=synthetic` as T;
  }
  if (
    command === "native_cloud_cancel_authorize" ||
    command === "native_cloud_cancel_http"
  )
    return null as T;
  if (command === "native_cloud_begin_http") {
    httpRequests.set(args.requestId, args.request);
    return null as T;
  }
  if (command === "native_cloud_finish_http") {
    const request = httpRequests.get(args.requestId)!;
    const response = await fetcher(request.url, {
      method: request.method,
      headers: request.headers,
      ...(request.body === null ? {} : { body: request.body }),
    });
    const bytes = new Uint8Array(await response.arrayBuffer());
    return {
      url: request.url,
      status: response.status,
      contentType: response.headers.get("content-type"),
      contentLength: null,
      bodyBase64: btoa(String.fromCharCode(...bytes)),
    } as T;
  }
  throw Error("Synthetic unexpected runtime IPC");
};
const runtimeLoad = async (signal: AbortSignal) => {
  const runtime = await loadNativeAccountRuntime(
    capabilityMode === "late-runtime" ? new AbortController().signal : signal,
    runtimeCall,
  );
  return runtime
    ? {
        ...runtime,
        dispose: () => {
          runtimeDisposals++;
          runtime.dispose();
        },
      }
    : null;
};
function RuntimeHarness() {
  const [mounted, setMounted] = useState(true),
    [count, setCount] = useState(0);
  unmountRuntime = () => setMounted(false);
  return mounted ? (
    <NativeAccountBoundary load={runtimeLoad}>
      {(cloudAccount) => (
        <>
          <button onClick={() => setCount((n) => n + 1)}>
            Local fixture action
          </button>
          <p>Local fixture count: {count}</p>
          {cloudAccount && <NativeCloudAccount {...cloudAccount} />}
        </>
      )}
    </NativeAccountBoundary>
  ) : (
    <p>Runtime fixture removed</p>
  );
}
const root = createRoot(document.getElementById("fixture")!);
root.render(nativeRuntime ? <RuntimeHarness /> : <Harness />);
window.nativeCloudFixture = {
  runtimeCommands: () => [...runtimeCommands],
  runtimeDisposals: () => runtimeDisposals,
  metadataHeld: () => metadataHeld,
  releaseMetadata: () => {
    releaseMetadata?.();
    releaseMetadata = null;
  },
  unmountRuntime: () => unmountRuntime(),
  browserEntered: () => browserEntered,
  holdBrowser: () => {
    browserEntered = false;
    holdBrowser = true;
  },
  releaseBrowser: () => {
    releaseBrowser?.();
    releaseBrowser = null;
    holdBrowser = false;
  },
  downloadKind: () => prepared?.current()?.download.snapshot().kind,
  expireCredentials: async () => {
    const account = login.current();
    if (!account) throw Error("Synthetic account required");
    const now = Date.now;
    Date.now = () => now() + 3600_000;
    try {
      await account.credential(new AbortController().signal);
    } catch {
      /* The fixture expects refusal, asserted by observable state in the UI test. */
    } finally {
      Date.now = now;
    }
  },
  startRealRestore: () => {
    if (!(login instanceof CloudNativePersistentLogin))
      throw Error("Persistent fixture required");
    void login.restore().catch(() => {});
  },
  heldActive: () => heldActive,
  releaseActive: () => {
    releaseActive?.();
    releaseActive = null;
  },
  credentialPhase: () => storedCredential?.phase,
  credentialRotated: () => storedCredential?.refreshToken === "r2",
  startRestore: () => {
    restoring = true;
    for (const listener of restoreListeners) listener();
  },
  holdSignOut: (fail: boolean) => {
    holdSignOut = true;
    failSignOut = fail;
  },
  releaseSignOut: () => {
    releaseSignOut?.();
    releaseSignOut = null;
    holdSignOut = false;
  },
  signOut: login.signOut,
  destroy: async () => {
    releaseBrowser?.();
    releaseSignOut?.();
    releaseActive?.();
    releaseMetadata?.();
    root.unmount();
    if (login instanceof CloudNativePersistentLogin) login.dispose();
    else login.signOut();
    await Promise.all(
      (prepared?.retained()?.owners.retainedOwners() ?? []).map((x) =>
        x.session.flush().catch(() => {}),
      ),
    );
    await Promise.all(stores.map((s) => s.close()));
    await Promise.all(stores.map((_, i) => deleteDB(`${prefix}-${i}`)));
  },
};
declare global {
  interface Window {
    syntheticNativeTokens: (nonce: string) => Promise<unknown>;
    nativeCloudFixture: {
      runtimeCommands: () => string[];
      runtimeDisposals: () => number;
      metadataHeld: () => boolean;
      releaseMetadata: () => void;
      unmountRuntime: () => void;
      browserEntered: () => boolean;
      holdBrowser: () => void;
      releaseBrowser: () => void;
      downloadKind: () => string | undefined;
      expireCredentials: () => Promise<void>;
      startRealRestore: () => void;
      heldActive: () => boolean;
      releaseActive: () => void;
      credentialPhase: () => string | undefined;
      credentialRotated: () => boolean;
      startRestore: () => void;
      holdSignOut: (fail: boolean) => void;
      releaseSignOut: () => void;
      signOut: () => void;
      destroy: () => Promise<void>;
    };
  }
}
