import {
  verifyCloudNativeTokenClaims,
  type CloudNativeTokenConfig,
  type CloudNativeTokenPolicy,
} from "../../apps/web/src/cloud-native-tokens";
async function verify(input: {
  config: CloudNativeTokenConfig;
  tokens: { idToken: string; accessToken: string };
  policy: CloudNativeTokenPolicy;
  jwks: unknown;
}) {
  const request: typeof fetch = async (url) => {
    if (
      String(url) !==
      `https://cognito-idp.us-east-1.amazonaws.com/${input.config.userPoolId}/.well-known/jwks.json`
    )
      throw Error("Synthetic issuer required");
    return Response.json(input.jwks);
  };
  return verifyCloudNativeTokenClaims(
    input.config,
    input.tokens,
    input.policy,
    request,
    new AbortController().signal,
  );
}
window.nativeTokenFixture = { verify };
declare global {
  interface Window {
    nativeTokenFixture: { verify: typeof verify };
  }
}
