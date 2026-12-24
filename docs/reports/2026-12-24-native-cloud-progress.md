# Native iPhone/Mac dogfood progress, 24 December 2026

In-progress snapshot at13:13 IST. This is not a milestone-completion or release report. Scope remains in [PRFAQ](../PRFAQ.md), [SPEC](../SPEC.md) and [milestone3](https://github.com/devsandip/peel/milestone/3). Main is f06853b at this snapshot; no new PR merged during this continuation.

## What is usable now

The installed native iPhone Local Dogfood app opens, saves and reopens notes. Sandip confirmed ordinary Put away/reopen and close-from-app-switcher recovery with a synthetic note before disconnecting. Further phone-dependent checks are held. The existing Mac native development client has its own Local library. The two installations do not share notes.

The iPhone app already exists. A connected iPhone/Mac Cloud app is still incomplete. Signing in alone must not upload a Local library; explicit whole-library tier activation and server-confirmed Cloud saves remain mandatory.

## Built in focused branches, awaiting integration

| Slice | Current evidence | Remaining boundary |
| --- | --- | --- |
| Native scoped cache, atomic pull and library adapter, PR251/253/255 | Shared SQLite implementation and synthetic host/IPC checks; combined local rehearsal passes | Default runtime selection and authenticated Cloud activation |
| Captured native HTTP and volatile login, PR259/264 | Bounded transports and established-library verified tokens; new exact-head CI runs | Actual OS HTTP binding, secure persistence, restore and runtime configuration |
| Apple system-browser bridge, PR265 | Both native targets compile; broker/cancellation tests and unsigned Simulator archive | Real system authentication/provider callback acceptance |
| Keychain boundary, PR271 | Revision fences, strict records, native host tests; one earlier scoped synthetic Mac OS fixture | Original-nonce persistence and initial-login/restore/refresh composition |
| Optional account/workspace UI, PR269; expiry fix272 | Account preparation stays separate from tier activation; expired credentials refuse network while cached drafts retain their owner | Configured entrypoints, explicit tier transition and connected acceptance |
| Shared token verification273; refresh exchange274 | Explicit original-owner/nonce policy; one bounded refresh grant, rotation handling and cancellation; real browser Web Crypto fixtures | Durable rotated-credential commit before renewed-session publication; restore/scheduling |
| Native callback template, PR268 | Deterministic artifact, five validated templates and pinned runtime smoke | Approved managed provisioning and real provider validation |

The latest local integration rehearsal passes1,301 unit cases in100 files,141 browser cases, six phone-layout cases and a complete unsigned ARM64 Simulator archive. Prior combined native host evidence is Mac63/iPhone38, with their separately ignored fixtures still ignored; native Rust was unchanged by the new refresh addition. Rehearsal is unpublished and does not replace each PR's hosted gates or independent review. No real provider/Cloud/phone acceptance follows from these synthetic results.

## Integration and Cloud blockers

CI repair267 now uses the supported Intel runner with pinned JavaScript pnpm, the checksum-verified official universal XcodeGen tool, scoped Cargo caches and a bounded45-minute job budget. Every existing gate is retained. Source38a4884 explicitly matches the Simulator architecture to the ARM64 Rust library. Its web/core, Cloud-artifact and complete native Mac jobs pass; the iPhone job is still running. Earlier failed, timed-out and canceled jobs remain separate failure/unavailable evidence. Pending app sources need their own final-head checks and dependency-order merges.

The spent read-only Cloud inspection found complete empty metadata pages in all17 enabled Lake regions, with matching identity before/after. Eleven disabled regions remain unknown. The canonical rule forbids treating that as audit absence or calling disabled regional endpoints. Issues51/30/31/243 remain blocked. Public documentation research did not resolve that missing evidence. No new AWS/profile/config access, region activation, provisioning, deployment or spending is authorized or performed by this continuation.

## Rough remaining time with AI implementation

These are active AI implementation/testing estimates, not human coding estimates or a delivery commitment. They assume the existing foundations integrate successfully and a reviewed Cloud deployment path becomes available.

| Work needed for a first connected private dogfood | Active AI estimate |
| --- | --- |
| Persistent initial sign-in, original nonce, Keychain fences and restore/refresh composition | 2–4 hours |
| Real native HTTP binding and captured public runtime configuration on both targets | 2–4 hours |
| Explicit library-tier transition and end-to-end cached edit/upload/pull wiring | 2–4 hours |
| Approved managed setup, synthetic connected verification and fixes | 2–4 hours |

Allow roughly8–16 active AI hours for that first connected slice, plus hosted-CI queues/builds and a connected-phone acceptance window. Reliable live delivery/reconnect and broader beta hardening remain additional work. This is a rough one-to-three-day elapsed engineering window after external blockers are cleared, not a promise that Cloud can be ready in that time today. Audit-policy/permission decisions and phone availability have no reliable coding-time estimate. A public release, billing and broad distribution are outside this estimate.

## Next

Finish CI267's exact-head gates and merge it normally. Roll the change through the focused app stack, merge ready slices and keep GitHub/Project status honest. Complete persistent authentication and native runtime wiring in scoped PRs while the Cloud audit decision remains separate. Resume physical-phone work only when Sandip explicitly lifts the hold.

## 2026-12-24 14:02 IST amendment

CI267, native HTTP259 and volatile login264 are now merged into mainde93de6 after all four exact-source gates, with verified GitHub/Project state and source/merge tree equality. Actual-main CI51544192492 is queued, not passed.

The Apple HTTP implementation is now source354329e/PR277, with its own host/frontend/unsigned Simulator validation; actual OS network/TLS/provider acceptance remains unrun. Shared verifier276 is also open. The latest combined local rehearsal passes1,335 unit,142 browser, six phone-layout,70 Mac/45 iPhone host and unsigned packages; ignored fixtures stay separate. Persistent login/sign-out, nonce storage, restore/refresh and configured runtime/tier activation remain. The installed phone/default Mac are still Local; Cloud audit/hosting and phone acceptance remain blocked or held. The earlier time range is rough active AI work after external blockers clear, not a delivery commitment.


## 2026-12-24 14:33 IST amendment

Apple browser265 and token verifier276 are merged, bringing main to1dd9b67. All four final-source checks passed for each. Their combined merge trees separately pass local checks and preserve the frozen feature blobs; source and merge trees are not identical. Actual-main run51550896226 remains pending and unclaimed.

Initial persistence/sign-out278 is implemented locally: active credential plus original nonce acknowledged before account publication, cancellation fences, durable logout acknowledgement/failure/retry and expiry-safe cached ownership. Its1,267 unit/141 browser/six phone-layout checks, types, both frontends, strict native checks and43 Mac/18 iPhone host tests pass; package checks remain running and opt-in fixtures remain ignored. Restore/refresh coordination, configured runtime and whole-library tier activation remain. The old installed Local iPhone app is unchanged. Keychain271 and workspace269 now target main with fresh source gates; OS HTTP277 is still awaiting its final gate. Cloud audit/hosting remains blocked. The original AI estimate includes integration, testing and external waits and is not a delivery commitment.


## 2026-12-24 15:06 IST amendment

Native HTTP277 and Keychain271 are merged into mainfceb16f, each after all four final-source gates and full separately validated combined candidates. GitHub/Project state is verified. Actual-main proof is still separate and pending. Persistence281 and restore283 now have passing full local suites (1271/141/six and1339/144/six unit/browser/phone-layout). Runtime284 wires configured Mac/iPhone account controls and profile-bound storage;1405 unit/151 browser and focused native checks pass, with phone-fixture/package verification still pending.

The installed phone and repository's unconfigured default builds remain Local and independent. Account preparation cannot activate Cloud or upload Local notes. Cross-device work still needs hosting/audit resolution, supported whole-library transition, warm refresh, delivery/reconnect and connected acceptance. No new AWS/provider/private profile/config or phone operation occurred. The original estimate is a rough active-AI range after external blockers, with CI and physical acceptance waits separate.


## 2026-12-24 15:37 IST amendment

Runtime285/source561171a is now fully validated locally:1405 unit/104files,151 browser,seven phone-layout,76 Mac/51 iPhone host, strict checks, both frontends, Mac package,unsigned ARM64 Simulator and11 production Chrome offline checks. Two Mac/one iPhone opt-in fixtures remain ignored. Persistence281 and cold restore283 are also implemented and locally green. Main remainsfceb16f with seven verified foundation merges. Hosted native source checks and actual-main evidence are still pending, and workspace269's separately tested exact candidate remains staged.

This advances configured account preparation, not enabled shared notes. Repository profiles are absent; installed/default apps remain independent Local libraries. Whole-library activation, native editor/floating-note integration, warm refresh, hosting/live/reconnect and real two-client acceptance remain. The spent Cloud audit still leaves11 disabled regions unknown. Public quota/shadow-listing wording is a provider-confirmation lead, not absence or cost proof;51 remains blocked. The new question is unsent, with no new AWS/private profile/config or phone operation. The earlier active-AI estimate is conditional on external clearance and remains distinct from CI/phone waiting time and full-v1 scope.

## 2026-12-24 15:48 IST amendment

Persistence281 has an explicit hosted execution timeout, not merely a queued check. Its iPhone job passed preceding checks and both unsigned platform builds, then hit45 minutes during the final Simulator recipe-switching rebuild. The remaining doomed run was stopped and278/281 are Blocked. Focused286/PR287 changes only the two native job limits45 to60; whole-file comparison, YAML and secret/identity checks pass, with all hosted gates still required. No assertions, test deadlines, tool/dependency pins, runners or permissions change.

The exact cache251 candidate on mainfceb16f separately passes1275 unit/137 browser/six phone-layout,56 Mac/31 iPhone host, strict checks, both frontends and Mac packaging. Two Mac/one iPhone opt-in fixtures ignored; unsigned Simulator is still running at this snapshot. Two explicit registration unions preserve all11 Cloud commands and prior native build inputs. No additional merge or actual-main pass is claimed. Cloud/phone holds and the scope of the earlier conditional estimate remain unchanged.

At15:49, cache251's remaining unsigned ARM64 Simulator build passes and its complete local validation exits0. The frozen combined tree is aa302717 with the tests/packages above and a clean staged secret scan. It remains staged pending its hosted exact-source gates; no new merge, physical-device or connected acceptance is claimed.
