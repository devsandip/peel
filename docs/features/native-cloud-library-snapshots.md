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
