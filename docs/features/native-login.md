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
