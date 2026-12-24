import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { NativeAccountController } from "./cloud-native-login";
import type { CloudNativeSession } from "./cloud-native-http";
import type { CloudNativeWorkspaceSession } from "./cloud-native-workspace-session";
import {
  CloudWorkspace,
  type CloudWorkspaceConnectionKind,
} from "./cloud-workspace";

export interface NativeCloudAccountProps {
  login: NativeAccountController;
  workspace: (session: CloudNativeSession) => CloudNativeWorkspaceSession;
  /** Readiness notification only. It must not implicitly activate or upload a Local library. */
  onPrepared?: (workspace: CloudNativeWorkspaceSession) => void;
}
/** Account preparation does not change this installation's selected storage tier. */
export function NativeCloudAccount({
  login,
  workspace,
  onPrepared,
}: NativeCloudAccountProps) {
  const view = useSyncExternalStore(login.subscribe, login.snapshot);
  const hasAccount =
    view.kind === "signed-in" || view.kind === "sign-in-required";
  const [busy, setBusy] = useState(false),
    [prepared, setPrepared] = useState<string | null>(null),
    [error, setError] = useState<"prepare" | "sign-out" | null>(null),
    [leaving, setLeaving] = useState(false);
  const binding = useRef({ login, workspace, onPrepared, epoch: 0 });
  if (
    binding.current.login !== login ||
    binding.current.workspace !== workspace
  )
    binding.current = {
      login,
      workspace,
      onPrepared,
      epoch: binding.current.epoch + 1,
    };
  binding.current.onPrepared = onPrepared;
  const running = useRef(false),
    exiting = useRef(false);
  useEffect(() => {
    running.current = false;
    exiting.current = false;
    setBusy(false);
    setLeaving(false);
    setPrepared(null);
    setError(null);
  }, [login, workspace]);
  useEffect(
    () => () => {
      binding.current.epoch++;
    },
    [],
  );
  const signIn = async () => {
    if (running.current || exiting.current) return;
    running.current = true;
    const epoch = ++binding.current.epoch;
    setBusy(true);
    setError(null);
    setPrepared(null);
    try {
      const session = await login.signIn();
      if (epoch !== binding.current.epoch || session.signal.aborted) return;
      const model = workspace(session);
      await model.prepare();
      if (
        epoch !== binding.current.epoch ||
        session.signal.aborted ||
        login.current() !== session
      )
        return;
      setPrepared(session.sessionId);
      binding.current.onPrepared?.(model);
    } catch {
      if (epoch === binding.current.epoch) setError("prepare");
    } finally {
      if (epoch === binding.current.epoch) {
        running.current = false;
        setBusy(false);
      }
    }
  };
  const signOut = async () => {
    if (exiting.current) return;
    exiting.current = true;
    const epoch = ++binding.current.epoch;
    running.current = false;
    setPrepared(null);
    setBusy(false);
    setLeaving(true);
    setError(null);
    try {
      await login.signOut();
    } catch {
      if (epoch === binding.current.epoch) setError("sign-out");
    } finally {
      if (epoch === binding.current.epoch) {
        exiting.current = false;
        setLeaving(false);
      }
    }
  };
  const restoring = view.kind === "restoring";
  const signingOut = leaving || view.kind === "signing-out";
  const logoutFailed =
    error === "sign-out" || view.kind === "sign-out-unavailable";
  return (
    <section aria-label="Cloud account">
      <h2>Cloud account</h2>
      <p role="status">
        {signingOut
          ? "Signing out…"
          : logoutFailed
            ? "Sign-out did not finish. Retry before leaving."
            : restoring
              ? "Restoring your Cloud account…"
              : busy
                ? "Preparing your Cloud account…"
                : view.kind === "signed-in"
                  ? prepared
                    ? "Signed in. Local storage is still selected."
                    : "Signed in to Cloud."
                  : view.kind === "sign-in-required"
                    ? "Sign in again to access Cloud. Your cached drafts remain available on this device."
                    : "Sign in to prepare your Cloud library."}
      </p>
      {(error || logoutFailed) && (
        <p role="alert">
          {logoutFailed
            ? "Could not finish signing out. Retry."
            : "Could not prepare Cloud. Your notes and pending drafts remain on this device."}
        </p>
      )}
      <button
        disabled={busy || restoring || signingOut || logoutFailed}
        onClick={() => void signIn()}
      >
        {hasAccount ? "Sign in again" : "Sign in to Cloud"}
      </button>
      {(busy ||
        restoring ||
        hasAccount ||
        signingOut ||
        logoutFailed ||
        view.kind === "unavailable") && (
        <button disabled={signingOut} onClick={() => void signOut()}>
          {signingOut
            ? "Signing out…"
            : logoutFailed
              ? "Retry sign out"
              : busy || restoring
                ? "Cancel sign-in"
                : "Sign out"}
        </button>
      )}
      <p>
        Cloud storage activation is not available in this build. Signing in does
        not upload your Local notes.
      </p>
    </section>
  );
}

/** Render only after the parent has explicitly selected a supported Cloud tier/context. */
export function NativeCloudWorkspace({
  session,
  onSignIn,
}: {
  session: CloudNativeWorkspaceSession;
  onSignIn?: () => void | Promise<void>;
}) {
  const view = useSyncExternalStore(session.subscribe, session.snapshot);
  const prepared = session.current();
  useEffect(() => {
    if (prepared) void prepared.download.download().catch(() => {});
  }, [session, prepared]);
  if (!prepared)
    return (
      <p role="status">
        Cloud library unavailable. Sign in again to continue. Your cached drafts
        remain on this device.
      </p>
    );
  const download = prepared.download.snapshot();
  const connection: CloudWorkspaceConnectionKind =
    download.kind === "downloading" || download.kind === "more"
      ? "syncing"
      : download.kind === "sign-in-required"
        ? "sign-in-required"
        : download.kind === "paused" || download.kind === "snapshot-required"
          ? "paused"
          : "cached";
  return (
    <CloudWorkspace
      context={prepared.context}
      signal={session.signal}
      refreshKey={view.refreshKey}
      connection={{ kind: connection }}
      onOpen={prepared.owners.open}
      onCreate={prepared.owners.create}
      onPutAway={prepared.owners.putAway}
      conflictOwners={prepared.owners}
      onRetrySync={async () => {
        await prepared.download.download();
      }}
      onSignIn={
        onSignIn
          ? async () => {
              await onSignIn();
            }
          : undefined
      }
    />
  );
}
