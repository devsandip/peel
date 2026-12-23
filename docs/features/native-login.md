# Native sign-in and account sessions

Current milestone 3 supports SPEC FR-05/07/13/14, AC-08/16 and Authentication and security. Parent native integration issues 244/245 remain open. This focused slice depends on native HTTP PR 259. Phone-dependent work stays held.

## Plan before code

1. Implement public-client authorization-code PKCE with browser Web Crypto, a fresh state/verifier/nonce, fixed trusted HTTPS provider/client/pool/scope and exact registered native callback. The system-browser callback is injected by the separate Apple bridge; no embedded credential form or browser cookie authority.
2. Exchange the one code with native Fetch at the fixed provider token endpoint, cookies omitted, redirects refused, bounded I/O and ten-second exchange deadline. Keep the entire interactive attempt bounded to five minutes. Cancellation/account replacement suppresses every late completion. No retries under another account.
3. Verify ID and access tokens through existing pinned aws-jwt-verify, using bounded fixed-issuer JWKS retrieval through the same native Fetch boundary. Enforce ID nonce, issuer/client/token-use/expiry, access scope and equal verified subject. These are normal library integration and functional verification, with no cryptographic algorithm changes.
4. Publish a fresh opaque session lifetime and in-memory credential getter only after verification. Sign-out/replacement aborts the original lifetime and drops token references. Expiry requires sign-in again, preserves original account drafts and cannot silently change accounts. No refresh token persistence until the separate Keychain boundary is implemented; do not store credentials in settings/SQLite/localStorage or claim relaunch login persistence.
5. Test actual standard JWT verification with synthetic generated signing fixtures and injected network/browser callbacks, plus nonce/state/scope/owner mismatch, cancellation, replacement, deadline, expiry and safe error behavior. Run TypeScript, affected/full tests and both frontend builds. OS callback/provider/device acceptance stays separate.

## Boundary and sources

Signing in does not activate Cloud, migrate/upload Local notes, grant entitlement or create resources. App wiring and native browser presentation are separate PRs. The hosting client currently accepts only a web callback; a separate template slice must register native callbacks before any real hosted sign-in can pass. Audit coverage remains blocked and the previous inspection approval is spent.

The established [AWS verifier supports browser Web Crypto](https://github.com/awslabs/aws-jwt-verify#usage-in-the-web-browser). Apple recommends [ASWebAuthenticationSession](https://developer.apple.com/documentation/authenticationservices/aswebauthenticationsession) for the separate native system-browser boundary. No dependency version changes in this slice.

## Implementation and local evidence

Pre-code plan 7f81027 precedes implementation. The controller captures configuration and uses fresh Web Crypto state/verifier/nonce with S256, a five-minute interactive bound, the native browser callback, and fixed-provider bounded form exchange. Both ID/access credentials pass the existing Cognito verifier with fixed issuer/client/token-use, required access scope, ID nonce and matching verified owner. Fixed-issuer JWKS retrieval uses injected native Fetch and the existing bounded I/O engine. Pre-registered callback constants live in the pure protocol module for hosting/client agreement.

A successful sign-in publishes a new volatile session and credential getter for native HTTP. Sign-out/replacement aborts old work, expiry requires a new sign-in, and old callbacks or I/O cannot publish into a new session. The controller exposes no raw credential in observable UI state. Refresh credentials are discarded in this foundation; SPEC's Keychain/refresh requirement remains an explicit unimplemented native acceptance gate, not a changed requirement. No storage tier transition or note I/O is performed.

Local checks before freeze pass 1,208 unit tests in 92 files, including 31 new login cases; TypeScript, configured formatting, both frontend builds, and an explicit browser-platform bundle of the new module (55.1 KB). This verifies that the browser Web Crypto build of the existing JWT library resolves without Node crypto. Synthetic tests use actual generated signing fixtures and verified public keys, with native browser/HTTP injected. A fixture initially tried an unavailable cache accessor, then a method that deliberately refetches; the final fixture exports its public JWKS directly and all positive/negative cases pass. These tests do not establish system browser UI, Keychain persistence, provider login or connected app acceptance. Hosted exact-head checks and focused review remain required before merging.
