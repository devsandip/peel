# Retain native cached editing after credential expiry

[Issue272](https://github.com/devsandip/peel/issues/272), current milestone3, supports SPEC FR-04/05/13/14 and offline Pending/account isolation. It depends on workspace PR269 and login PR264. Parents244/245 remain open. No physical phone, provider or AWS operation is needed.

## Plan before code

1. Separate access-token availability from the established account/cache lifetime. An expired token is dropped and can never be returned again, including if the wall clock later moves backward. Keep the original owner/session signal alive and publish sign-in-required with the same owner. Never silently authenticate or adopt another account.
2. Keep explicit sign-out and account replacement aborting that original lifetime. Existing cached drafts remain bound to the original context; they are retained for recovery after sign-out and are not sent by expired credentials. Preparation of a new workspace still requires a valid server context; no invented offline library or entitlement.
3. Keep the account UI's sign-out action available when credentials expire. Show that cached drafts remain available and a new sign-in is required for Cloud access. Do not activate Cloud, migrate Local notes or imply a pending draft is server saved.
4. Test expiry followed by repeated calls/clock rollback and explicit sign-out/replacement. Compose real synthetic JWT verification, owned SQLite cache and scoped workspace to prove continued offline edit/flush/Put away with zero additional network dispatch, then immediate hiding on sign-out. Add a browser UI regression for visible sign-out and cached Pending behavior after expiry. Refresh/restore, native OS HTTP and real connected acceptance remain separate.
5. Update the SPEC implementation boundary, run affected tests/TypeScript/format/build and the relevant complete hosted checks before focused review/merge. Never count fixture/browser checks as physical iPhone acceptance.
