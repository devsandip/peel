# Native Cloud draft retention

[Issue 250](https://github.com/devsandip/peel/issues/250) is the first native storage slice for [iPhone integration 244](https://github.com/devsandip/peel/issues/244) and [Mac integration 245](https://github.com/devsandip/peel/issues/245), within [milestone 3](https://github.com/devsandip/peel/milestone/3). The [connected dogfood plan](iphone-cloud-dogfood.md), PRFAQ and SPEC remain canonical. Sandip disconnected his phone and put all connected-device work on hold; this slice uses only synthetic host fixtures and does not require or discover a phone.

## Requirements and boundary

SPEC FR-05/13/14 and AC-08/16 require durable native Cloud pending drafts, account/library isolation and truthful retention versus server confirmation. The existing DurableCloudClient transitions are reusable, but the Node SQLite experiment cannot execute inside the installed apps. Supply a native implementation of the existing single-note CloudStateStore interface. Local storage remains independent and unchanged; Cloud UI activation, authentication, uploads, downloads and live delivery remain gated.

This PR has one purpose: retain a scoped Cloud draft or queued mutation through the native SQLite boundary. It does not complete issue 244 or enable connected dogfood. Atomic pull-page retention and library enumeration are subsequent integration work, not simulated acceptance in this slice.

## Plan before code

1. Add one shared Rust SQLite implementation under the native source and include it from both native targets. Use the existing pinned rusqlite/serde dependencies. Store Cloud records in a separate application-owned cloud-cache.sqlite3, never the Local notes database. Opening is lazy, so normal Local startup does not create a Cloud database.
2. Partition records by an exact validated owner subject, collection and mode generation. Native storage validates the scope, note identity, state envelope, bounded JSON and safe integer generation. The TypeScript bridge reuses the full existing Cloud state validators before writing and after reading. This is local retention, not account authentication, entitlement or server authority.
3. Use a transaction and expected generation for every mutation. A stale generation returns false without changing the previous record. A storage exception is distinct from stale CAS. Return success only after a FULL-synchronous SQLite commit. Preserve current drafts, in-flight mutations and conflict data as the validated state object.
4. Refuse foreign schemas, malformed persisted records, unavailable files and replacement of an already-open database. Never substitute an empty store or recreate an existing missing database during lazy startup. Keep errors fixed and body-free. No paths or real account identifiers enter telemetry.
5. Expose the same two Tauri commands on Mac and iPhone. Capture each bridge instance's scope and refuse later scope changes. Closing a bridge prevents further requests; the application owns the shared native connection lifecycle. Keep the adapter unused by the normal app until authenticated integration is ready.

## Verification

Use temporary synthetic databases only. Prove reopen recovery, stale writes from independent connections, account/library/mode isolation, a genuine refused transaction preserving the prior record, and foreign/corrupt/missing/replaced storage refusal. Exercise the existing DurableCloudClient through the typed bridge with mocked IPC, including queued operation recovery and invalid acknowledgement rejection. These IPC cases are not physical-device or native end-to-end evidence.

Run focused Rust tests in both crates, strict formatting/Clippy, focused TypeScript checks and relevant regression suites through the shared test-window lock. Freeze and review the source; require exact-source and separate actual-main hosted gates before normal completion. GitHub Mac runner capacity is currently unavailable and must be recorded as unavailable if it persists. Do not weaken checks, alter account settings, run a physical phone operation or treat this work as Cloud activation.

## Implementation and local evidence

Pre-code plan 6fa5e45 preceded implementation. Both native targets now register the same lazy SQLite-backed read/commit commands. The separate cache partitions records by validated owner/library/mode; expected generations prevent stale replacement. It verifies WAL/FULL settings and the owned file before reads/writes and after commit. Existing missing storage is not recreated, unrelated schemas are refused before changing journal settings, and failures return fixed body-free errors. The bridge captures its scope, validates the complete protocol state and accepts only a boolean native acknowledgement. Opening failure stays unavailable until app restart; activation/retry UI remains issue 244 work.

Eight shared Rust cases pass in both native crates. The final full iPhone host suite passes 17 cases; Mac passes 42 with its existing child-process fixture intentionally ignored by direct invocation (the parent crash tests execute it). The cases cover real SQLite transactions, independent-connection CAS, reopen recovery, account/library/mode partitions, a real query-only write refusal, foreign/corrupt storage and deleted/replaced-file refusal. The common synthetic JSON fixture includes Markdown and Unicode source. These are native host tests, not physical iPhone testing.

Four bridge IPC cases and all 1,154 shared JavaScript cases pass. TypeScript, strict Clippy for both native crates, formatting, and both web/iPhone frontend builds pass. The IPC cases reuse the existing DurableCloudClient for draft/queued-operation recovery and test scope capture, close, stale refusal, malformed data and ambiguous acknowledgements. Their mocked IPC is separate from native SQLite evidence.

The first bridge test incorrectly expected a UI label from the protocol's internal cloudStatus function; it now asserts the existing waiting state, with no product status change. Initial Rust compilation caught rusqlite's signed SQL integer interface; safe JavaScript generations are checked before signed storage and checked again on read. A shared node_modules link was refused by pnpm's dependency-status guard before any removal; it was replaced with an independent frozen-lockfile worktree install. No dependency versions, original assertions, workers or timeouts changed.

The normal UI does not instantiate this adapter, create a Cloud database, authenticate, upload, or claim Saved in Cloud. Account authorization, native activation/retry, atomic library pulls, live delivery and physical-device acceptance remain outstanding. Exact-source hosted gates, focused review and integration are still required; issues 244/245 and the connected dogfood milestone remain open.
