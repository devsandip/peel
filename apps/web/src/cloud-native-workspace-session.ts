import type { CloudNativeSession } from "./cloud-native-http";
import { createCloudNativeHTTP } from "./cloud-native-http";
import {
  CloudWorkspaceSession,
  type CloudBrowserWorkspaceCacheResolver,
} from "./cloud-workspace-session";

/** The resolver owns original-account native storage, including retained recovery after sign-out. */
export class CloudNativeWorkspaceSession extends CloudWorkspaceSession {
  constructor(
    config: { origin: string },
    session: CloudNativeSession,
    resolveCache: CloudBrowserWorkspaceCacheResolver,
    fetcher: typeof fetch,
  ) {
    const http = createCloudNativeHTTP(config, session, fetcher);
    const lifetime = session.signal;
    super(
      {
        readContext: () => http.readContext(lifetime),
        mutation: (scope) => http.mutationSender(scope),
        download: (scope) => http.downloadSender(scope),
      },
      lifetime,
      resolveCache,
    );
  }
}
