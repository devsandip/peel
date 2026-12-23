# Native refresh-credential Keychain boundary

[Issue 270](https://github.com/devsandip/peel/issues/270), milestone 3, supports SPEC Authentication and security: native refresh credentials belong in the OS Keychain, never settings/SQLite/localStorage. It depends on the Apple platform bridge PR 265. Parent 244/245 and actual provider/phone acceptance remain open.

## Plan before code

1. Add shared Apple Security generic-password operations with app-owned service and explicit public-profile namespaces. iOS uses AfterFirstUnlockThisDeviceOnly; Mac uses the non-synchronizing user login Keychain. Do not claim Mac legacy Keychain has iOS Data Protection migration semantics. Set synchronization false and refuse OS access/format errors; no plaintext fallback or raw-error/credential logging.
2. Store a small exact-schema record with authenticated owner, session ID, independent random storage revision and opaque refresh credential. Validate profile IDs, canonical UUIDs, record shape/size and the separate Keychain revision marker. The caller must verify provider tokens before writing or trusting an owner for sync; this store is not an authentication grant.
3. Use SecItemAdd for absent-only insertion and revision-conditioned SecItemUpdate/Delete queries through kSecAttrGeneric. A stale old write/delete cannot replace/remove a newer credential, including within one logical authentication session. No blind replace/delete or enumeration API.
4. Expose bounded typed Tauri commands and an injected frontend store with the same contract. Keep OS calls noninteractive/fail closed; ordinary unit suites use mocks and do not query real credentials. Add an opt-in Mac-only fixture using a fresh random synthetic service/profile, only synthetic data, bounded operations and exact cleanup to verify native CAS. If OS access is unavailable, report that evidence separately rather than disabling protection.
5. Run host validation/lint, frontend tests and unsigned Simulator compilation. No physical phone or existing app data is required. Refresh/restore integration into the login controller remains the next focused slice; default app stays Local until runtime/hosting/tier gates pass.

Apple documents [the iOS accessibility class](https://developer.apple.com/documentation/security/ksecattraccessibleafterfirstunlockthisdeviceonly) and [the generic-password revision attribute](https://developer.apple.com/documentation/security/ksecattrgeneric). There is no new cryptographic algorithm, runtime package, provider operation or AWS authority in this boundary.
