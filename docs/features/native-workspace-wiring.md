# Native Cloud workspace wiring

[Issue 262](https://github.com/devsandip/peel/issues/262), milestone 3, connects native sign-in/HTTP to scoped cache and existing editor/library controllers under parents 244/245. SPEC FR-05/07/13/14, AC-08/16, whole-library transitions and account isolation remain canonical. Phone-dependent work stays held.

## Plan before code

1. Extract existing browser workspace composition into an internal shared session with injected context/sender factories, preserving browser behavior and existing recovery ownership. Native composition uses the captured verified session, native HTTP scope-bound senders and a caller-owned native cache resolver.
2. Prepare only after authenticated server context discovery. Bind exact owner/library/generation, coalesce concurrent preparation, cancel old-session publication, and retain original context for offline recovery. Native sign-in/account replacement never forwards old drafts to a different account.
3. Add reusable native account and workspace UI bindings for iPhone/Mac. Account UI signs in/prepares/signs out and displays fixed safe failures. Workspace binds existing owners, downloads, new-note/Put away/conflict actions and truthful connection state. Merely signing in/preparing performs no Local-note upload or storage-tier switch.
4. Keep default Local entry points safe while hosting/OS HTTP/Keychain and full-library transition gates are unfinished. Expose a configured native controller injection for app composition and synthetic tests, not a fake account or silent Cloud activation. Do not claim the generic workspace is a finished production tier transition.
5. Test actual SQLite server/cache flow through native Bearer composition, server-selected scope, pending/matching confirmation, cancellation and replacement, plus browser session regressions. Verify account UI/workspace binding with synthetic browser/native bridge data and frontend builds. Host tests and optional injected wiring do not establish configured provider/physical/connected acceptance.

The native SQLite adapter, Apple browser, native login and HTTP are separately reviewed slices. The resolver owns cache lifetime and original recovery data; a stale result cannot become another account's workspace. No live provider call, resource deployment, active Cloud tier, physical-phone action or public scope change is included here.
