import {
  createCloudNativeRefresh,
  type CloudNativeRefreshConfig,
} from "../../apps/web/src/cloud-native-refresh";
type Input = {
  config: CloudNativeRefreshConfig;
  owner: string;
  tokens: object;
  jwks: object;
};
async function refresh(input: Input) {
  let grants = 0;
  const fetcher: typeof fetch = async (url, init) => {
    if (init?.credentials !== "omit" || init.redirect !== "error")
      throw Error("Unexpected fixture policy");
    if (String(url) === input.config.providerOrigin + "/oauth2/token") {
      grants++;
      const body = new URLSearchParams(String(init.body));
      if (
        init.method !== "POST" ||
        body.get("grant_type") !== "refresh_token" ||
        body.get("refresh_token") !== "synthetic-browser-refresh"
      )
        throw Error("Unexpected fixture grant");
      return Response.json(input.tokens);
    }
    if (
      String(url) !==
      `https://cognito-idp.us-east-1.amazonaws.com/${input.config.userPoolId}/.well-known/jwks.json`
    )
      throw Error("Unexpected fixture destination");
    return Response.json(input.jwks);
  };
  const result = await createCloudNativeRefresh(input.config, fetcher)(
    {
      ownerSubject: input.owner,
      refreshCredential: "synthetic-browser-refresh",
    },
    new AbortController().signal,
  );
  return {
    owner: result.ownerSubject,
    rotated: result.refreshCredential === "synthetic-browser-rotated",
    grants,
    expiresInFuture: result.expiresAt > Date.now(),
  };
}
declare global {
  interface Window {
    nativeRefreshFixture: { refresh: typeof refresh };
  }
}
window.nativeRefreshFixture = { refresh };
