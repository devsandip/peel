# Native cached-library snapshots

[Issue 254](https://github.com/devsandip/peel/issues/254) completes the native cache read interface after [atomic downloads](native-cloud-download-cache.md), depending on [PR 253](https://github.com/devsandip/peel/pull/253). This is the third focused native-cache slice in [milestone 3](https://github.com/devsandip/peel/milestone/3). Phone-dependent work remains on hold.

## Requirements and boundary

SPEC FR-05/07/13/14 and AC-08/16 require a discoverable cached Cloud library with truthful states and preserved pending drafts. Implement CloudLibraryStateStore using the existing CloudLibraryPageBuilder. Keep its collection/filter/sort/cursor and recovery-title semantics canonical in TypeScript. Native storage supplies scoped consistent raw snapshots, not authentication or entitlement. No Cloud activation, login, upload, provider operation or physical acceptance is included.

## Plan before code

1. Open a separate owned SQLite read snapshot for one exact owner/library/mode scope. Read progress and candidate states from the same transaction while normal WAL-backed editing continues. Do not return the whole cache in one unbounded IPC response; stream at most 32 records per frame in strict note-ID order.
2. Keep opaque scan handles in the application process, bind every next/end request to the captured scope, and close on completion, error or explicit cancellation. Expire abandoned scans after 60 seconds and cap active scans at four. Prune expired readers during cache activity so abandoned snapshots cannot indefinitely retain WAL history. No timer, background worker or global settings change is needed.
3. Reuse the existing native schema and validation. Check file identity and each row; refuse missing/replaced/corrupt storage and stale/foreign/expired handles. Snapshot lifetime and close own only the Cloud read connection, never Local notes or the shared write connection.
4. Extend the typed native store with CloudLibraryStateStore. Validate handle/frame shape, bounded forward progress and every complete state. Build the existing library page across all frames and finish with the snapshot's progress. Always end a captured scan, including cancellation and invalid-response paths. Closing a store prevents late library publication.

## Verification

Use synthetic temporary native SQLite data. Prove frame bounds/order, progress/state coherence while another connection commits between frames, account/mode handle isolation, normal/expired/capped resource cleanup and file replacement refusal. Exercise the typed adapter's existing library projections, late-frame sorting, pagination, close races and invalid responses with explicitly mocked IPC. Record native host versus frontend mock evidence separately.

Run affected full host suites, strict lint/format, shared TypeScript tests/checks and both frontend builds through the shared test lock. Review/freeze the focused delta. The short stack integrates in order after required exact-source/main gates; new Mac jobs may be held while the already-merged baseline gets runner priority. This slice does not establish large-library/mobile performance or public/connected acceptance and leaves issues 244/245 open for authenticated app integration.

## Implementation and local evidence

Pre-code plan 3828a93 preceded implementation. Both native targets now expose scoped begin/next/end scan commands. Each scan owns a separate SQLite read transaction and captures its progress before streaming ID-ordered frames of at most 32 states. WAL-backed commits continue through the shared write connection. Handles are bound to the exact scope; completion, error and explicit end release the reader. Four active readers are allowed, with a 60-second monotonic expiry and pruning during cache activity. No background task or timer is installed.

The typed native store now implements CloudStateStore, CloudPullStateStore and CloudLibraryStateStore. It validates raw frames and forwards states through the existing CloudLibraryPageBuilder, preserving its sorting, collection, cursor, recovery-title and save-status behavior. Every known scan is ended in finally, including malformed responses. Closing the store closes owned reads and prevents an in-flight library result from publishing afterward. Primitive draft writes retain their existing captured-scope behavior.

Six new native cases prove 65-record frame bounds/order, coherent progress and rows while writes commit between frames, wrong-scope refusal without closing the owner's reader, expiry/pruning, capacity/explicit close and replaced-file refusal. The shared cache suite now has 22 native cases in each crate. Temporarily removing only the library BEGIN causes the interleaved-write snapshot assertion to fail; exact bytes were restored and positives passed. Final full native host results are iPhone 31 passed and Mac 56 passed, with the existing direct child fixture intentionally ignored. Strict Clippy and formatting pass for both crates.

Six new frontend cases prove late-frame sorting and pagination, metadata-only page output, canonical pending/confirmed/recovery/collection rules, malformed-start/frame cleanup, duplicate/oversized refusal, close races and foreign scope/cursor refusal. All 1,164 JavaScript cases in 93 files and TypeScript pass. The first deferred mock needed an explicit Promise<unknown> annotation to satisfy the generic IPC type; production code and assertions did not change to suppress it. Both frontend builds pass and retain the same default app asset hashes, because the native Cloud adapter remains unused by the ordinary UI.

This initial listing scans the scoped cache in bounded frames and retains only the existing builder's limit-plus-one metadata set. It adds no persistent search/index projection. Large-library/mobile latency remains unmeasured, and host/mock checks do not establish physical iPhone or public performance acceptance. Authentication, app UI activation/refresh, native search integration, upload/live transport and actual connected dogfood remain in the parent deliverables. The short stack still needs focused review, exact-head hosted gates and ordered integration; no Cloud or physical-phone operation ran for this slice.
