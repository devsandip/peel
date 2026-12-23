# Native public-client hosting configuration

[Issue 263](https://github.com/devsandip/peel/issues/263), milestone 3, addresses one hosting prerequisite under issue 243. SPEC FR-05/07/13/14, AC-08/16 and Authentication and security require pre-registered native callbacks and a secretless PKCE code client. Current infrastructure is still disabled synthetic development IaC; audit/managed issues 51/30/31 remain blocked and the previous read approval is spent.

## Plan before code

1. Preserve the existing web client. Add a separately named native public Cognito client with only code flow, openid and the existing sync scope, no secret, fixed Mac/iPhone/Dogfood custom-scheme callback URIs and a corresponding managed-login branding resource. Export only public native client/callback metadata.
2. Pass the separate native client ID to the isolated development runtime explicitly. Validate it independently, reject duplicate/empty/malformed IDs and add it to the server verifier's accepted-client list only when configured. Preserve older web-only configurations; no implicit arbitrary client acceptance or auth fallback.
3. Update the canonical closed resource inventory and dependency metadata with both new resources, including parent/client/branding relationships. Keep cleanup/inventory tests and render/catalog checks fail closed; do not add undeclared resources outside teardown evidence. Explain that future managed cost/reservation/cleanup gates must review the new inventory before use.
4. Verify callbacks against native sign-in constants and run template/runtime/inventory regressions, full unit/static checks, artifact rendering/checking and cfn-lint. No AWS call, credential load, region change, create/update/deploy, spend or actual sign-in is authorized by this source change.

This is one atomic configuration slice: client, server accepted-client binding and inventory must change together to avoid an unusable login or an unmanaged resource. Native OS HTTP, app configuration and an actual HTTPS ingress remain separate prerequisites. Completing this issue does not make audit coverage ready or activate Cloud.
