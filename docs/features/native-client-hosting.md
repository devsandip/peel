# Native public-client callback configuration

[Issue 263](https://github.com/devsandip/peel/issues/263), milestone 3, addresses one hosting prerequisite under issue 243. SPEC FR-05/07/13/14, AC-08/16 and Authentication and security require pre-registered native callbacks and a secretless PKCE code client. Infrastructure remains disabled synthetic development IaC; audit/managed issues 51/30/31 remain blocked and the previous read approval is spent.

## Plan before code

1. Add fixed Mac/iPhone/Dogfood callbacks to the existing secretless authorization-code client, using a pure shared protocol constant. Preserve its web callback, default redirect, scopes, token limits, branding and resource identity. Native requests always supply their exact callback explicitly.
2. Exercise the existing PKCE handshake for every registered native callback and confirm the code endpoint, S256, public client and redirect remain aligned. Add a contract test for the complete callback list, with no arbitrary or wildcard redirect.
3. Run template/runtime/inventory regressions, full unit/static checks, artifact rendering/checking and cfn-lint. The closed resource inventory remains byte-identical: no resource is added. Future managed use still requires fresh source/template/cost/cleanup and audit gates.
4. Update SPEC's implementation boundary while retaining real callback, Keychain and connected acceptance as unmet. No AWS call, credential load, region change, create/update/deploy, spend or actual sign-in is authorized by this source change.

## Decision before implementation

The initial plan proposed a separate native client and branding resource. Inspection found inventory-v1 is an explicitly frozen historical contract. Creating resources would need a new inventory format and downstream manifest/cleanup migration. For this first private dogfood configuration, both native and web use the same public code client, sync scope and server owner/entitlement checks. Register exact platform callbacks on that existing client. Separate client identities can accompany a versioned inventory expansion under parent 243; they are not required to implement the registered callback boundary. This changes the implementation plan, not public authentication/account-isolation requirements. The issue is updated before code.

[AWS callback requirements](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-cognito-userpoolclient.html#cfn-cognito-userpoolclient-callbackurls) support pre-registered absolute app URIs. Actual HTTPS ingress, native app configuration and managed hosted callback tests remain separate gates. Cloud stays off.


## Historical compatibility verification

The first full suite exposed two extraction-era assertions equating current factory bytes with frozen historical fixtures. The callback change intentionally creates new template, inventory and plan hashes. Keep both frozen fixture files and the v1 catalog/interpreter unchanged. Update those two assertions to verify the original retained bytes still decode, current bytes differ only by the registered callback lists, both current and historical context round trips pass, and their independent pins cannot be interchanged. This preserves the historical authority boundary while testing the intended forward configuration change. No managed gate is removed or relaxed.

## Implementation and local evidence

Pre-code plan adaf34d and the documented inventory decision precede implementation. The current template now registers the shared exact Mac/iPhone/Dogfood callbacks alongside the existing web callback on the same secretless code client. Web default, scopes, token limits, branding, resource IDs/counts and server accepted-client configuration stay the same. No new resource/catalog format is introduced. Frozen v1 catalog, historical decoder and both retained fixture files remain unchanged; forward manifest/context hashes differ and cross-pin use refuses.

Final local evidence passes 1,151 unit cases in 90 files, including the native callback/PKCE contract and current-versus-historical pin checks. TypeScript and formatting pass. All five templates render and cfn-lint passes; the Cloud artifact builds and its pinned Node24.22.1 smoke verifies deterministic packaging, three isolated modes and zero network attempts. A task-local Node24 executable was downloaded from the official release and checked against its official SHA256 because the system node@24 launcher resolves to Node26; no system runtime was changed. No AWS API or credential/profile read occurred.

The initial full suite exposed extraction-era assumptions equating current factories with old frozen captures. Their replacement checks preserve all historical bytes and add exact forward callback-only delta plus independent-pin refusal. Source hosted gates/review remain separate. Actual callback/provider/native Keychain/OS HTTP and connected acceptance remain unproven, and audit/hosting 51/30/31 remain blocked with eleven disabled regions unknown. Cloud stays off.
