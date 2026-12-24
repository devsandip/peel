# Native atomic Cloud download retention

[Issue 252](https://github.com/devsandip/peel/issues/252) extends the [native draft cache](native-cloud-draft-cache.md) from [PR 251](https://github.com/devsandip/peel/pull/251). This focused dependent PR supplies CloudPullStateStore for the existing DurableCloudPull machinery in [milestone 3](https://github.com/devsandip/peel/milestone/3). Physical phone work remains on hold. No phone or provider operation is required.

## Requirement-linked boundary

SPEC FR-05/13/14 and AC-08/16 require durable pending work and recoverable downloads. Retain a page's note states and its progress/checkpoint in one native transaction. Native storage remains separate from Local notes. Account authentication, Cloud activation, cached-library enumeration/UI and actual connected acceptance remain in issues 243–247.

## Plan before code

1. Add owned schema version 2 with one progress row per exact owner/library/mode scope. Migrate only recognized version-1 native cache files in a transaction, retaining all existing drafts and refusing malformed/future/foreign schemas. Continue checking WAL/FULL and file identity.
2. Expose bounded consistent readPull and atomic commitPull native commands in both targets. Validate request identities, safe generations, duplicate IDs, page size and storage envelopes before writing. Use the existing TypeScript full state/progress validators rather than duplicating protocol semantics in Rust.
3. Within a single transaction compare the prior progress generation and every affected note generation. Any stale record returns false with no note or checkpoint changes. SQL failure rolls back the whole page. Check file ownership before acknowledging the commit.
4. Extend the typed native store with the existing CloudPullStateStore interface. Capture arguments before IPC, validate complete response shape and each returned state, preserve scope isolation/closed behavior, and accept only explicit boolean write acknowledgement. Do not introduce a network transport or an alternate browser fallback.

## Verification

Use only synthetic temporary SQLite fixtures. Prove version-1 migration preserves acknowledged drafts, progress and records survive reopen together, one stale note or progress generation changes nothing, and a genuine trigger-aborted second write rolls back the first note and checkpoint. Check consistent bounded reads, duplicate/oversized requests and account/mode partitions. Exercise DurableCloudPull against the bridge's mocked IPC and existing protocol fixtures, recording its limits separately from native host tests.

Run affected host Rust suites in both targets, strict lint/format, TypeScript and existing Cloud regressions through the shared test lock. Freeze/review the focused delta and require exact-source and separate actual-main hosted evidence before integration. PR 251 must integrate first. Existing Cloud audit/hosting/authorization gates are unchanged; this slice does not complete issue 244 or enable Cloud.

## Implementation and evidence

Pre-code plan 96d5105 preceded runtime changes. Both native targets now expose bounded readPull and commitPull commands through the same shared Rust cache. Version 2 adds scoped progress rows. Recognized version-1 files migrate in one transaction without rewriting drafts. Table columns, schema versions, WAL/FULL settings and file identity are checked; a malformed file with familiar table names is refused before changing its journal or schema.

The native bridge implements the existing CloudPullStateStore interface. It captures note IDs before IPC, validates exact response membership and complete protocol states/progress, and rejects ambiguous acknowledgements. Native page retention compares both progress and every note generation before writing. SQL errors roll back every note and checkpoint. Download, authentication and UI activation remain separate layers.

Eight new shared Rust cases pass, bringing the cache suite to 16 cases in each native crate. They cover migration success/failure and future-version refusal, malformed known schemas, exact page/checkpoint recovery, independent-scope reads, stale note/progress refusal, duplicate/oversized requests, actual second-note and checkpoint trigger failures, and concurrent consistent reads. A second real SQLite connection commits between the first reader's progress and note queries; the reader still returns one old snapshot and the next read sees the new complete snapshot. Temporarily removing only that read transaction makes the new assertion fail. The exact source bytes were restored and the positives passed. This control changes no test assertion, timeout or production behavior.

Final full native host suites pass: iPhone 25 cases, Mac 50 cases with its existing child fixture intentionally ignored in direct invocation. Strict Clippy and formatting pass in both crates. All 1,158 JavaScript cases in 92 files pass; eight bridge cases include the existing four-check resumable-pull contract routed through mocked IPC to its established Node SQLite fixture. Those IPC checks are separate from the actual Rust SQLite tests. TypeScript and web/iPhone frontend builds pass. The test-only interleaving hook is absent from production builds.

No physical phone or AWS operation ran for this implementation. Source review, exact-head hosted checks and normal integration remain required. The dependent parent PR 251 must merge first; neither this slice nor the draft-cache slice closes issue 244 or enables Cloud.
