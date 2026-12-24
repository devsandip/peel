import { invoke } from "@tauri-apps/api/core";
type Call = <T>(command: string, args: Record<string, unknown>) => Promise<T>;
const unavailable = () =>
  Error("Could not open Cloud sign-in. Your notes remain on this device.");
/** Register before presentation so cancellation cannot overtake a late begin response. */
export function createAppleNativeAuthorize(call: Call = invoke) {
  return async (
    url: string,
    callbackUri: string,
    signal: AbortSignal,
  ): Promise<string> => {
    const requestId = crypto.randomUUID();
    let registered = false,
      rejectAbort!: () => void;
    const aborted = new Promise<never>((_, reject) => {
      rejectAbort = () => reject(unavailable());
    });
    void aborted.catch(() => {});
    const cancel = () =>
      call<void>("native_cloud_cancel_authorize", { requestId }).catch(
        () => {},
      );
    const stop = () => {
      rejectAbort();
      if (registered) void cancel();
    };
    signal.addEventListener("abort", stop, { once: true });
    try {
      signal.throwIfAborted();
      const result = Promise.resolve(
        call<void>("native_cloud_begin_authorize", {
          requestId,
          url,
          callbackUri,
        }),
      ).then(async () => {
        registered = true;
        if (signal.aborted) {
          await cancel();
          throw unavailable();
        }
        return call<unknown>("native_cloud_finish_authorize", { requestId });
      });
      const callback = await Promise.race([result, aborted]);
      signal.throwIfAborted();
      if (typeof callback !== "string" || callback.length > 8192)
        throw unavailable();
      return callback;
    } catch {
      throw unavailable();
    } finally {
      signal.removeEventListener("abort", stop);
      if (registered) void cancel();
    }
  };
}
