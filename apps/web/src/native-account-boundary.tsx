import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useState, type ReactNode } from "react";
import type { NativeAccountRuntime } from "./native-account-runtime";
import type { NativeCloudAccountProps } from "./native-cloud-ui";
type Loader = (signal: AbortSignal) => Promise<NativeAccountRuntime | null>;
/** Local content renders immediately. Only a captured native profile can supply account controls. */
export function NativeAccountBoundary({
  children,
  load,
}: {
  children: (account?: NativeCloudAccountProps) => ReactNode;
  load?: Loader;
}) {
  const [state, setState] = useState<{
    load: Loader | undefined;
    runtime: NativeAccountRuntime | null;
    failed: boolean;
  }>({ load, runtime: null, failed: false });
  useEffect(() => {
    const controller = new AbortController();
    let owned: NativeAccountRuntime | null = null;
    const start: Loader =
      load ??
      (async (signal) => {
        if (!isTauri()) return null;
        const { loadNativeAccountRuntime } =
          await import("./native-account-runtime");
        signal.throwIfAborted();
        return loadNativeAccountRuntime(signal);
      });
    setState({ load, runtime: null, failed: false });
    void Promise.resolve()
      .then(() => start(controller.signal))
      .then((runtime) => {
        if (controller.signal.aborted) {
          runtime?.dispose();
          return;
        }
        owned = runtime;
        setState({ load, runtime, failed: false });
        if (runtime) void runtime.restore().catch(() => {});
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setState({ load, runtime: null, failed: true });
      });
    return () => {
      controller.abort();
      owned?.dispose();
    };
  }, [load]);
  const selected = state.load === load ? state : null;
  return (
    <>
      {children(selected?.runtime?.account)}
      {selected?.failed && (
        <p role="status">
          Cloud account is unavailable. Your Local notes remain available.
        </p>
      )}
    </>
  );
}
