# Native Cloud HTTP

[Issue 258](https://github.com/devsandip/peel/issues/258) is one focused slice of [milestone 3](https://github.com/devsandip/peel/milestone/3), supporting native integration issues 244/245. SPEC FR-05/07/13/14, AC-08/16 and the account-isolation contract require authenticated server authority, preserved pending drafts and no account crossing. This implements the existing behavior; no public scope or acceptance criterion changes.

## Plan before code

1. Extract existing browser JSON I/O into an internal common engine and retain the cookie/CSRF wrapper's behavior, including synchronous download dispatch. Reuse existing mutation/pull encoders so native and browser requests share validation. No dependency changes.
2. Supply a native-only factory with a captured owner subject, opaque session ID, session AbortSignal and injected credential provider/Fetch-compatible native HTTP adapter. Require canonical HTTPS. Fetch only the fixed origin, omit cookies, use Bearer, refuse redirects and publish no payload/credential telemetry. The native credential provider must bind each returned token to its authenticated owner/session; the server continues signature/issuer/scope/entitlement validation. No client identity field grants access.
3. Acquire a credential per request within the existing ten-second operation deadline. Check returned owner/session metadata against the captured lifetime, and bound header bytes before dispatch. End the original lifetime on sign-out/account switch, including same-account reauthentication. Abort before/after encoding, credential acquisition, fetch and response consumption; prevent late results from publishing. Do not retry or refresh an operation under another session.
4. Expose library-context discovery plus mutation/download sender factories. Validate server context owner and bind outbound library/generation to the captured validated scope. Resume/page tokens remain server-validated opaque values; a response is not an acknowledgement until existing protocol consumers validate it.
5. Exercise real synthetic HTTP server routing with injected authenticated callers and synthetic credentials, plus wrong-session/owner/scope, abort/deadline, hostile redirects and response-size failures. Run existing browser transport regressions, TypeScript, full JavaScript suite and frontend builds. Distinguish mocked native HTTP from OS/device evidence.

## Boundary

No login UI, OAuth callback, Keychain/token persistence, native OS Fetch binding, Cloud activation, deployment, AWS read/write, live socket, physical-phone action or real note is included. A correctly bound credential provider and origin are caller-owned prerequisites. The default app remains Local. Native SQLite cache slices remain separately reviewed PRs; this transport does not depend on them and does not close 244/245. The prior bounded Cloud inspection is spent; eleven disabled regions still prevent global audit coverage.
