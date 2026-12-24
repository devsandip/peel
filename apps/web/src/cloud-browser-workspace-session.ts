import {
  CloudWorkspaceSession,
  CloudBrowserWorkspaceError,
  type CloudBrowserWorkspaceCacheResolver,
} from "./cloud-workspace-session";
import { createCloudLibraryContextWebReader } from "./cloud-library-context-web";
import { createCloudMutationWebSender } from "./cloud-mutation-web-transport";
import { createCloudDownloadWebSender } from "./cloud-download-web-transport";
export { CloudBrowserWorkspaceError };
export type {
  CloudBrowserWorkspaceCache,
  CloudBrowserWorkspaceCacheResolver,
  PreparedCloudBrowserWorkspace,
} from "./cloud-workspace-session";

/** Browser policy wrapper around the shared account-bound composition. */
export class CloudBrowserWorkspaceSession extends CloudWorkspaceSession {
  constructor(
    config: { origin: string; csrfToken: string },
    signal: AbortSignal,
    resolveCache: CloudBrowserWorkspaceCacheResolver,
    fetcher: typeof fetch = globalThis.fetch.bind(globalThis),
  ) {
    let transport;
    try {
      const captured = structuredClone(config);
      const mutation = createCloudMutationWebSender(captured, fetcher),
        download = createCloudDownloadWebSender(captured, fetcher);
      transport = {
        readContext: createCloudLibraryContextWebReader(
          captured,
          signal,
          fetcher,
        ),
        mutation: () => mutation,
        download: () => download,
      };
    } catch {
      throw new CloudBrowserWorkspaceError(
        signal?.aborted ? "canceled" : "paused",
      );
    }
    super(transport, signal, resolveCache);
  }
}
