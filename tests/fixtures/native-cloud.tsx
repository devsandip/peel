import "@vitejs/plugin-react/preamble";
import "../../apps/web/src/styles.css";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { deleteDB } from "idb";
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
const root = createRoot(document.getElementById("fixture")!);
root.render(<Harness />);
window.nativeCloudFixture = {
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
