# Apple system authentication browser

[Issue 261](https://github.com/devsandip/peel/issues/261), current milestone 3, implements the native browser boundary for sign-in issue 260. SPEC FR-05/07/13/14, AC-08/16 and the native authentication experiment require a system authentication callback, not a credential form in the notes WebView. Phone-dependent work remains held.

## Plan before code

1. Share a small Objective-C ASWebAuthenticationSession bridge across the existing Rust Mac/iPhone crates. Present on the main thread with an existing app window, request an ephemeral browser session, accept only the app's fixed native callback, and return bounded callback text or fixed errors. No settings/Keychain/network/resource operation occurs merely by registering commands.
2. Register a pending attempt before starting the native browser. Separate begin/finish/cancel commands prevent cancellation racing ahead of IPC registration from opening a late browser. Allow one attempt, bind its ID to a native generation, prune abandoned registration after five minutes, and settle finish/cancel/timeout exactly once. Never let an old cancellation affect a newer attempt.
3. Validate public-client authorization URL shape, HTTPS, exact callback and required state/nonce/S256 fields before presentation. Keep account authority in the verified token/session layer. No raw native exception, URL, code or credential goes to logs or generic errors.
4. Build the Objective-C boundary with existing pinned cc (add the same build pin to iPhone). Use current AuthenticationServices callback API where available with a compatibility path for the existing iOS17/macOS14 minima. No new application runtime dependency.
5. Test validators, one-attempt/cancellation/timeout state and mocked IPC registration races without opening a real browser. Compile host and unsigned Simulator targets through the shared test lock. Actual provider callback, native UI and physical acceptance remain unrun until hosting/device gates permit them.

Apple documents [ASWebAuthenticationSession](https://developer.apple.com/documentation/authenticationservices/aswebauthenticationsession) on both iOS and macOS. SDK headers define the custom-scheme callback API from iOS17.4/macOS14.4. No new URL handler registration, paid developer entitlement or associated-domain provisioning is needed for this session-owned custom-scheme boundary. Token exchange, secure token persistence, OS HTTP and app activation remain separate work. Cloud stays off.
