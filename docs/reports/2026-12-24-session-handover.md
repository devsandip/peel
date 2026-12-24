# Synkies native iPhone and Mac Cloud session handover

Prepared 24 December 2026. This is an in-progress engineering handover, not a milestone-completion or release report. The live CI snapshot below was observed at 2026-12-24 17:43:22 IST. Recheck all moving state before acting.

## Start here

The immediate goal is a native iPhone app and the same authenticated notes on Mac and iPhone as soon as possible. The earlier Local iPhone Dogfood app is installed and has user-confirmed synthetic save/reopen and termination/reopen recovery. The installed Mac and iPhone libraries remain independent. Shared Cloud notes are not enabled.

Native login, Apple authentication/HTTP bridges and Keychain foundations are merged. Native Cloud draft storage, pull/library adapters, persistent sign-in, cold restore and captured app wiring are implemented in focused branches with local validation. Several exact sources now have all four hosted checks passing. Dependency integration, remaining timed-out checks, explicit tier activation and actual Cloud/device acceptance remain.

Primary and remote main are `fceb16fc070f604d3671c690729b08cdda6f275d`. Two fully tested integration candidates are staged against that same base. Neither has been committed or merged. This handover turn performs documentation and read-only verification; it does not execute those merges, change app code, access AWS or touch a phone.

Current scope is [milestone3: iPhone + Mac private Cloud dogfood](https://github.com/devsandip/peel/milestone/3). Its exit requires installed native clients on different networks, the same authenticated Cloud library, durable offline/restart recovery, honest server confirmations, conflict/reconnect evidence and controlled hosting/cleanup. Milestone2/M2.2 prerequisites remain open. Public launch, billing, meaning search and complete desktop polish remain outside this dogfood slice.

## User instructions and operational holds

- Continue native login/app wiring and Cloud integration; merge focused PRs when their dependencies, reviews, exact-source checks and repository gates pass. Do not collect a sprint of ready PRs before integrating.
- Keep every physical-phone task on hold. No device discovery, pairing, signing, installation, launch, test, reconnection request or assumption that the phone is available. Synthetic host checks and unsigned generic SDK builds are allowed.
- The user has an iPhone and a free Xcode Personal Team, with no paid Developer Program membership. Earlier Developer Mode and trust steps succeeded. New source has not been installed on that phone.
- Both previously approved bounded AWS inspections are finished. The identical-source exception was approved for the one specific inspection and consumed with it. It is not standing approval for another inspection or deployment.
- No new AWS/provider/private profile/config access, credential export, disabled-region endpoint call, region/settings/permission change, provisioning, deployment or spending. Cloud remains off.
- Keep stopped probes, workers, automations, Samaritan work and CUA activity stopped. No background merger or CI watcher exists. No subagents or council unless explicitly requested.
- Worklog/journal/handover writing is already authorized. Do not ask again just to save the handover.

The v0.8 product contract remains: independent free Local libraries, no peer discovery/pairing/sync, and optional paid Cloud as authority. Sign-in never uploads Local notes. Cloud drafts remain locally durable Pending until matching server acknowledgement. Account caches/drafts remain isolated. Note bodies, search queries, tokens and private audit inputs stay out of telemetry and public tracking.

## Repository, instructions and current documentation

Repository: `devsandip/peel`, local root `/Users/sandipdev/Developer/peel`. Read the user instructions, `~/Developer/AGENTS.md`, repo `AGENTS.md`, `docs/PRFAQ.md`, `docs/SPEC.md` and relevant feature plans before product or architecture changes. Current tracking uses [Project12](https://github.com/users/devsandip/projects/12), not a new board.

This document lives on branch `codex/iphone-cloud-handoff` in `scratch/worktrees/iphone-cloud-handoff`, through [PR257](https://github.com/devsandip/peel/pull/257) / issue256. The primary checkout's WORKLOG/journal can still show historical October state because the current documentation PR has not merged. Use root `RESUME.md` to find the latest ignored operational resume and this handover. Do not replace old immutable journal entries or resumes.

Primary has these unrelated untracked paths. Preserve them:

```text
docs/reports/2026-10-28-analytics-proposal.html
docs/reports/2026-10-28-analytics-proposal.md
ux/logos/synkies/
```

No refs/history from `peel-private-archive` may enter this public repository. Use the repository-local no-reply author and committer identity `devsandip <19489947+devsandip@users.noreply.github.com>`. Verify metadata before pushing. Use ordinary non-force pushes and preserve protections. If a merge API rejects the no-reply address, use the already reviewed local merge route after gates, then verify GitHub records it as merged.

## Verified merged foundations

All seven merges below are ancestors of current main. Their final source passed the four hosted job families. GitHub merge/issue/Project receipts are under `scratch/iphone-dogfood/prNNN-*`. Those source results are separate from actual-main checks and real provider/phone acceptance.

| PR | Delivered foundation | Merge commit | Passing source run |
| --- | --- | --- | --- |
| [PR267](https://github.com/devsandip/peel/pull/267) | Supported Intel CI/bootstrap and ARM64 coverage | `bf7552666b3f` | [51536605259](https://github.com/devsandip/peel/actions/runs/51536605259) |
| [PR259](https://github.com/devsandip/peel/pull/259) | Captured native HTTP requests | `080e9bd32135` | [51536760175](https://github.com/devsandip/peel/actions/runs/51536760175) |
| [PR264](https://github.com/devsandip/peel/pull/264) | Verified volatile native login | `de93de608605` | [51536765399](https://github.com/devsandip/peel/actions/runs/51536765399) |
| [PR265](https://github.com/devsandip/peel/pull/265) | Apple system-browser authentication bridge | `e955ba2426a8` | [51538360998](https://github.com/devsandip/peel/actions/runs/51538360998) |
| [PR276](https://github.com/devsandip/peel/pull/276) | Shared verified token-pair policy | `1dd9b67cbfa8` | [51542693798](https://github.com/devsandip/peel/actions/runs/51542693798) |
| [PR277](https://github.com/devsandip/peel/pull/277) | Bounded Apple URLSession bridge | `f7a1db72feca` | [51542703215](https://github.com/devsandip/peel/actions/runs/51542703215) |
| [PR271](https://github.com/devsandip/peel/pull/271) | Profile-scoped Keychain credential storage | `fceb16fc070f` | [51551080662](https://github.com/devsandip/peel/actions/runs/51551080662) |

The first three merge trees matched source. Later combinations had separately tested combined trees and preserved feature blobs or explicit native registration unions. Do not relabel author focused review as independent approval or copy a source status onto a different tree. Keychain271's combined local proof includes 1,271 unit, 137 browser, six phone-layout, 48 Mac/23 iPhone host, strict checks, Mac packaging and unsigned Simulator; two Mac/one iPhone opt-in fixtures were ignored.

## Open source and CI snapshot

Job columns refer to exact source heads at 2026-12-24 17:43:22 IST. A pass in every column establishes source CI only. Dependencies, combined-tree validation, review and current policy still apply. Every listed PR was open at observation.

| PR / issue | Slice | Source head | Web/core | Cloud artifact | Mac native | iPhone Simulator/device build | Dependencies / remaining condition |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [PR251](https://github.com/devsandip/peel/pull/251) / [issue250](https://github.com/devsandip/peel/issues/250) | Native draft SQLite | `171d42f98c3d` | pass | pass | pass | pass | None beyond merged foundations |
| [PR253](https://github.com/devsandip/peel/pull/253) / [issue252](https://github.com/devsandip/peel/issues/252) | Atomic pull/checkpoints | `ca5e128a0768` | pass | pass | canceled | pass | 251 |
| [PR255](https://github.com/devsandip/peel/pull/255) / [issue254](https://github.com/devsandip/peel/issues/254) | Native cached-library reads | `98e1d2f3f206` | pass | pass | pass | pass | 253 |
| [PR257](https://github.com/devsandip/peel/pull/257) / [issue256](https://github.com/devsandip/peel/issues/256) | Progress and handover documentation | `48dac5087e42` | pass | pass | pass | running | Documentation branch; this handover creates a newer head |
| [PR268](https://github.com/devsandip/peel/pull/268) / [issue263](https://github.com/devsandip/peel/issues/263) | Native callback templates | `8e0e3c33fe18` | pass | pass | pass | pass | Managed use still blocked by Cloud gates |
| [PR269](https://github.com/devsandip/peel/pull/269) / [issue262](https://github.com/devsandip/peel/issues/262) | Optional account/workspace UI | `05b19678d585` | pass | pass | pass | pass | Merged login/HTTP foundations |
| [PR279](https://github.com/devsandip/peel/pull/279) / [issue272](https://github.com/devsandip/peel/issues/272) | Expiry-safe cached ownership | `6f9415dcf712` | pass | pass | pass | pass | 269 |
| [PR280](https://github.com/devsandip/peel/pull/280) / [issue274](https://github.com/devsandip/peel/issues/274) | Verified refresh exchange | `1a86f62ce487` | pass | pass | pass | pass | Merged verifier276 |
| [PR281](https://github.com/devsandip/peel/pull/281) / [issue278](https://github.com/devsandip/peel/issues/278) | Persistent sign-in/logout | `3f90c0645b7c` | pass | pass | canceled | canceled | 269,279; Keychain271 is merged |
| [PR283](https://github.com/devsandip/peel/pull/283) / [issue282](https://github.com/devsandip/peel/issues/282) | Verified cold account restore | `95f3f3e7073b` | pass | pass | canceled | running | 280,281 |
| [PR285](https://github.com/devsandip/peel/pull/285) / [issue284](https://github.com/devsandip/peel/issues/284) | Captured native account runtime | `561171a6f5e6` | pass | pass | running | pass | 283,255,269 and their parents |
| [PR287](https://github.com/devsandip/peel/pull/287) / [issue286](https://github.com/devsandip/peel/issues/286) | Cold native CI budget | `c349ebddca3a` | pass | pass | pass | running | All four source gates; no app dependency |

PR257's row is the pre-handover source snapshot. Committing/pushing this document creates a newer docs head and a separate CI run. Resolve its current head on GitHub or with `git log`; do not reuse the old row as validation of the new docs source.

Full source identities, branch names and run links:

| PR | Exact source SHA | Head branch | Current PR base | Source run |
| --- | --- | --- | --- | --- |
| PR251 | `171d42f98c3d56b1c1dc24fbbcbb55b0edaefa08` | `codex/native-cloud-cache` | `main` | [51552021674](https://github.com/devsandip/peel/actions/runs/51552021674) |
| PR253 | `ca5e128a07682488e922064548fbaf9a274ddf4a` | `codex/native-cloud-pull-cache` | `codex/native-cloud-cache` | [51552209259](https://github.com/devsandip/peel/actions/runs/51552209259) |
| PR255 | `98e1d2f3f2068c6f9425c179cfb22b870253f778` | `codex/native-cloud-library` | `codex/native-cloud-pull-cache` | [51552247926](https://github.com/devsandip/peel/actions/runs/51552247926) |
| PR257 | `48dac5087e42584eca5ced8a06e3047cdc8b1b1a` | `codex/iphone-cloud-handoff` | `main` | [51564310263](https://github.com/devsandip/peel/actions/runs/51564310263) |
| PR268 | `8e0e3c33fe18eeb5bf04c7a8026b5cd8c77381f1` | `codex/native-client-hosting` | `main` | [51551558501](https://github.com/devsandip/peel/actions/runs/51551558501) |
| PR269 | `05b19678d585ce0f9fdac621e72658fa551297aa` | `codex/native-workspace-wiring` | `main` | [51551225250](https://github.com/devsandip/peel/actions/runs/51551225250) |
| PR279 | `6f9415dcf7127a40c34152f15e67f57b184e42ed` | `codex/native-offline-session` | `codex/native-workspace-wiring` | [51551771613](https://github.com/devsandip/peel/actions/runs/51551771613) |
| PR280 | `1a86f62ce48796e7803d4e6ed54f27f96c322f7d` | `codex/native-refresh-exchange` | `main` | [51551784730](https://github.com/devsandip/peel/actions/runs/51551784730) |
| PR281 | `3f90c0645b7c562016da1e7f868dbb19fb2ae855` | `codex/native-persistent-sign-in` | `codex/native-persistent-parents` | [51553642479](https://github.com/devsandip/peel/actions/runs/51553642479) |
| PR283 | `95f3f3e7073b7968e5fc5f5ccb890cf68e6953b6` | `codex/native-account-restore` | `codex/native-account-restore-parents` | [51554159108](https://github.com/devsandip/peel/actions/runs/51554159108) |
| PR285 | `561171a6f5e69bac12b19b664a1d23eb9e270e7c` | `codex/native-account-runtime` | `codex/native-account-runtime-parents` | [51558542740](https://github.com/devsandip/peel/actions/runs/51558542740) |
| PR287 | `c349ebddca3a537c18dd81cdd93bba02038ac723` | `codex/native-cold-build-budget` | `main` | [51563250202](https://github.com/devsandip/peel/actions/runs/51563250202) |

The frozen bases for persistence/restore/runtime keep their PR diffs focused. They are parent assemblies, never a shortcut to merge the whole stack. Integrate real parent PRs, retarget to main when appropriate, review the resulting diff and test the actual combined candidate. Useful parent hashes:

- Persistence: `19f67ca2721378ca4c15214f9d693b416f43aef5`.
- Restore: `d642d1a02eef9e578ae4e8cd7740f78129b2312e`.
- Runtime: `f4fb2fea90117d6fdbc65cb7785a4055eb979f27`.

## CI failures and the prepared correction

The workflow retains four job names: `web-and-core`, `cloud-artifact`, `native`, `iphone-simulator`. Native jobs use supported `macos-26-intel`, pinned JavaScript pnpm, universal XcodeGen2.49.1 with checksum/architecture verification, pinned Rust, scoped Cargo caches, native tests/strict lint, Mac native plus ARM64 packages, and unsigned Simulator/device/Simulator-after-device builds.

Main and older branches have a 45-minute job limit. Cold Intel Homebrew prerequisites and Rust packaging can exceed it. In persistence281's job159331454311/run51553642479, earlier checks and both platform builds passed; the job timed out during the final mandatory Simulator rebuild. Homebrew took 17m50s. The annotation and steps were preserved, then the remaining doomed run was explicitly canceled to free a Mac slot. That cancellation is not a pass. Issue278/PR281 were marked Blocked.

Fresh annotation inspection also confirms 45-minute execution timeouts for pull253 native job159326761354 and restore283 native job159333162972. Actual-main run51556765052 at fceb16f has an iPhone timeout in job159341791509, with native still running at this snapshot. Its Linux checks pass; it cannot be called an all-four main pass even if the remaining job succeeds. No remaining jobs were canceled during this handover turn. Synchronize newly discovered blocker statuses with Project/issue labels when resuming implementation.

[PR287](https://github.com/devsandip/peel/pull/287) / issue286 changes only both native job limits from 45 to 60 minutes. Pre-code plan fbda834 precedes implementation c349ebd. Byte-for-byte comparison verifies the entire workflow equals basefceb16f after exactly those two replacements. Existing-environment YAML parsing, whitespace, metadata and secret checks pass. No step, assertion, application-test deadline, retry policy, runner, dependency/tool pin, permission, cache scope or concurrency change. No app suites were rerun locally for this two-value workflow edit. It needs all four final-source gates before normal merge; the changed limit does not affect already-running old jobs.

After287 is integrated, roll the corrected workflow into affected source branches and obtain new exact-head checks. Preserve focused PR boundaries and parent relationships. Do not manufacture passing statuses, drop gates, change runner plans or retry a known 45-minute failure as if its cause were fixed. Issue266 stays open through rollout and separate actual-main evidence.

Earlier cache inspection found no main native Cargo producer yet; sibling PR caches are isolated and cannot seed sibling/default-branch jobs. That cache observation is historical, not a fresh cache inventory. Preserve existing cache scopes. Never cache tokens, configuration, app databases or generated Apple recipes.

## Two fully validated staged merge candidates

Both are currently based on `fceb16fc070f604d3671c690729b08cdda6f275d`. Neither has a merge commit or push. Merging either changes main and invalidates the other's base assertion. Their prepared scripts are one-use frozen-candidate helpers, not generic or background merge queues.

### Cache251

Worktree `scratch/worktrees/cache-main-integration`, branch `codex/cache-main-integration`.

- HEAD: fceb16f; MERGE_HEAD: `171d42f98c3d56b1c1dc24fbbcbb55b0edaefa08`.
- Exact index tree: `aa302717b5311d47fb04adeb5615ddc24be3cf19`.
- Eight staged files. Two explicit native module unions retain browser/HTTP/Keychain code and add the cache. All 11 Cloud commands remain in both targets. Prior native build inputs are unchanged; every other feature blob equals frozen source.
- Full combined validation exited zero: 1,275 unit in97 files, 137 browser, six phone-layout, 56 Mac/31 iPhone host, two Mac/one iPhone ignored opt-in fixtures, TypeScript, both frontends, Rust fmt/strict Clippy, Mac packaging and complete unsigned ARM64 Simulator. Staged Gitleaks passes. Native targets were isolated inside this worktree.
- Proof: `scratch/iphone-dogfood/cache-current-merge-candidate.json`; log: `cache-current-merge-checks.log`; command script: `check-cache-current-merge.sh`.
- Prepared `finalize-cache-current-merge.py` has NOT run. It requires live exact-source all-four success, unchanged base/tree/head, no unresolved review/policy issue, no-reply metadata, normal commit/push, GitHub merge confirmation and guarded primary fast-forward.
- PR251 uses `Refs #250`, not automatic closure. Issue250 must remain open/In progress until separate actual-main proof after its code is on main. PRDone alone does not complete that acceptance gate.

### Workspace269

Worktree `scratch/worktrees/iphone-cloud-integration`, branch `codex/iphone-cloud-integration`.

- HEAD: fceb16f; MERGE_HEAD: `05b19678d585ce0f9fdac621e72658fa551297aa`.
- Exact index tree: `cffb089ef22c1d9ab7f7df342c64bc5f5842644a`.
- Eleven staged feature blobs equal the frozen source. Combined validation: 1,276 unit, 140 browser, six phone-layout, types and both frontends. Native inputs are unchanged from the separately validated fceb16f base; that native evidence is separate from source CI.
- Proof: `workspace-merge-candidate.json`; log: `workspace-exact-merge-checks.log`.
- Prepared `finalize-workspace-merge.py` has NOT run. It has the same live head/main/review/policy/identity/tree checks and ordinary merge verification. Successful completion closes262 and marks issue/PR Done; parent244/245/247 remain open.

Before using either helper, read it and its proof, refresh GitHub and verify `git write-tree`, HEAD and MERGE_HEAD. Neither should be run blindly. After a base changes, reconstruct the remaining merge candidate, resolve any union explicitly and validate affected code. Reuse native evidence only when all relevant native build inputs demonstrably match the validated tree. Record a new combined tree and actual test counts; update frozen helper assumptions to the newly reviewed result, never edit proof hashes merely to make assertions pass. Do not reset or abort either staged candidate casually.

## Authentication/runtime implementation map

The complete composed source is currently in `scratch/worktrees/native-account-runtime`, not primary main. Its runtime feature plan and the persistence/restore plans explain behavior and limits.

| Boundary | Main files in the feature worktrees | Behavior |
| --- | --- | --- |
| Native transport/session | `apps/web/src/cloud-native-http.ts`, `apple-native-fetch.ts`; shared Rust/Objective-C `cloud_http.rs` / `.m` | Captured account and exact destination policy, bounded native HTTP, fixed errors, no Fetch fallback |
| Interactive verification | `cloud-native-login.ts`, `cloud-native-grant.ts`, protocol native-auth configuration | PKCE/system-browser callback, established JWT library, exact owner/client/nonce, verified access/ID pair |
| Credential storage | `cloud_keychain.rs` / `.m`, `packages/storage/src/native-cloud-credentials.ts` | Strict revision-fenced profile records, durable active/signed-out states, optional original nonce |
| Durable sign-in | `cloud-native-persistent-login.ts` | Pending CAS, verified grant, active CAS acknowledgement before session publication; bounded logout with retry/failure; owned late cleanup |
| Refresh/restore | `cloud-native-refresh.ts` and persistent-login restore composition | One bounded original-owner refresh; cold restore wins a pending claim before spending refresh credentials; renewed active acknowledgement before publication |
| Native cache | `cloud_cache.rs`, `packages/storage/src/native-cloud.ts` | Separate lazy account/library/mode-scoped SQLite, FULL-sync transactions, generation CAS, atomic pages/checkpoints, bounded library reads |
| Scoped workspace | `cloud-workspace-session.ts`, `cloud-native-workspace-session.ts`, `native-cloud-ui.tsx` | Server context plus retained owner/cache/download composition; preparation remains separate from tier selection |
| App wiring | `native-account-runtime.ts`, `native-account-boundary.tsx`, Mac/iPhone entrypoints | Read-only bundled capability, stable public profile namespaces, lazy optional account controls and one configured cold restore; Local renders immediately |

Verify exact filenames in the relevant branch before editing; some modules do not exist in main yet. The public capability contains version, profile ID, provider origin, pool/client IDs, API origin, app-derived callback and required scope. Profile ID is a bounded SHA-256/base64url namespace using the established Apple API, not authentication authority. Credentials and cache filenames use the same public profile. Missing config returns no runtime before credential/cache/provider access. Malformed config refuses with fixed errors.

Runtime285 leaves production profiles absent. It does not select Cloud, upload Local notes, adopt legacy Cloud files or erase old profiles. Caller-owned retained draft stores survive account teardown. Mac note windows keep their existing independent path; future Cloud floating-note integration needs correct shared account/owner lifetime rather than a refresh attempt per window.

Persistence retains the actual original optional nonce; legacy absence is never reconstructed. Access expiry permanently refuses old-token network use even after wall-clock rollback, while original-account cached ownership remains available for local recovery. Explicit sign-out invalidates access, waits for a durable signed-out fence and exposes failure/retry. Disposal preserves an already acknowledged stored login. Cold restore can require interactive sign-in after an interrupted claim rather than replaying an uncertain refresh credential. Automatic warm refresh is not implemented.

## Local validation and its limits

These are separate source/combined evidence sets. Counts are not whole-product completion percentages.

| Evidence set | Unit / browser / phone layout | Native/package evidence |
| --- | --- | --- |
| Persistence281 | 1,271 / 141 / 6 | 43 Mac/18 iPhone host, strict checks, Mac package and unsigned Simulator on prior source0fc6ec3; native unchanged at final3f90c06; two/one opt-in fixtures ignored |
| Restore283 | 1,339 / 144 / 6 | Native unchanged from parent evidence; not rerun locally for this frontend slice |
| Runtime285 | 1,405 in104 files / 151 / 7 | 76 Mac/51 iPhone host, strict checks, both frontends, Mac package, unsigned ARM64 Simulator; two/one opt-in fixtures ignored |
| Current-main cache candidate | 1,275 / 137 / 6 | 56 Mac/31 iPhone host, strict checks, Mac package and unsigned ARM64 Simulator; two/one opt-in fixtures ignored |
| Current-main workspace candidate | 1,276 / 140 / 6 | Native unchanged from fully validated main base |

Runtime285 also passes all11 production Chrome offline-shell install/capture/search/update/integrity/cache-isolation checks. These do not establish Safari/iOS offline behavior, eviction recovery or performance budgets. Browser auth fixtures use synthetic signed tokens and injected IPC; owned SQLite/native host tests are separate from actual application Keychain, URLSession/TLS/provider and physical phone acceptance. An unsigned build is compilation evidence, not installed-device evidence.

Meaningful earlier corrections are recorded in feature docs. Persistence cleanup now waits for a bounded in-flight logout before conditional owned-revision cleanup. The runtime phone fixture returns null for the exact new capability command, retaining the existing Local save assertions. Two Mac/one iPhone opt-in native fixtures remain unrun where reported.

One broader-parent-history Gitleaks scan flagged public issue/PR-reference text in pre-code plan6d9921c at `docs/features/native-persistent-sign-in.md:3`. Review found no credential. The focused PR range scans clean. The original shell erroneously continued after scanner nonzero; later mutation shells use fail-fast. No scanner exclusion, history rewrite or claim that the full parent history was clean. Treat any new finding independently.

## Cloud blocker and authorization boundary

The spent first bounded inspection checked pinned identity before/after, organization status, us-east-1 hooks/trails including shadows and region enablement metadata. The separately approved bounded Lake inspection, with the identical-source exception, completed empty metadata pages in17 enabled regions. Eleven disabled supported regions remain unknown. Identity matched before/after. Raw pins/account/resource results and invocation guards remain ignored and private; do not reopen them just to orient.

Canonical readiness still requires evidence that no relevant audit source can collect future us-east-1 DynamoDB data events. Enabled-region emptiness does not establish account-wide absence for disabled-home-region, shadow/lifecycle or relevant organization-history cases. Keep auditReady/fullCoverage false and51/30/31/243 blocked.

Public quota wording points shadow-region operators at ListEventDataStores while the API describes regional listing. This is a precise provider-confirmation lead, not absence or cost proof. Two drafts are unsent:

```text
scratch/iphone-dogfood/cloud-lake-support-draft.md
scratch/iphone-dogfood/cloud-lake-shadow-coverage-question.md
```

The latter asks whether enabled-region listings cover disabled-home-region multi-region shadows across lifecycle/history cases, and what account-specific evidence establishes the answer without disabled endpoints or settings changes. A quota ceiling or Lake new-customer closure is not sufficient evidence of absence, eligibility, privacy or cost. No AWS support contact was authorized or sent. Follow the reviewed diagnostic runbook for any new proposed operation; the old one-shot lease is spent. A PR merge grants no deployment or spending authority.

## Physical iPhone state

The earlier Local Dogfood app was built, paired/installed with a free Personal Team, trusted and opened after Developer Mode was enabled. Sandip confirmed exact synthetic-note recovery after ordinary Put away/reopen and after waiting for Saved on this device, backgrounding, closing from the app switcher and reopening. These user reports are recorded in the device lifecycle plan. Composition, VoiceOver, text scaling, keyboard/touch details, interruption during pending writes, broader devices/performance and actual connected acceptance remain open in242/247.

The phone was disconnected by explicit instruction. Keep that hold. Free Personal Team installs have documented reprovisioning limits in the device plan; no paid membership or distribution flow was purchased. Current native login/Cloud code has not been installed or tested on that phone.

## Next-session action order

1. Read the current root `RESUME.md`, this document and applicable instructions. Refresh live GitHub source heads, main, reviews/rules and all four job results. Verify both staged index trees. Preserve unknown untracked paths.
2. Review source-green candidates and dependencies. Cache251 and workspace269 each have a tested staged candidate against current main; either can be the first merge after live policy/review checks. Merge one normally, verify GitHub/main/Project, then reconstruct the other's candidate on the new base. Their helpers are mutually invalidated by the first main update.
3. Integrate287 as soon as all its source gates and focused review pass. On the current base its scope is only the two workflow values plus its plan. If main has moved, verify the exact combined workflow diff and policy on the current base. Roll the correction into the branches whose native jobs timed out, obtain fresh exact-head gates and synchronize blocked statuses. Do not bypass253 because255's own source is green.
4. Integrate the remaining dependency graph:251 ->253 ->255;269 ->279 ->281;280 +281 ->283;283 +255 +269 ->285. Callback268 is independently source-green but managed use remains blocked. Retarget temporary-base PRs only after their real dependencies are integrated and review the new focused diff. Test affected combined code before each ordinary merge.
5. Keep250 open until post-cache actual-main evidence,266 open until rollout/main evidence, and all parent/product issues open until their full acceptance criteria pass. Observe a successful actual-main pipeline separately from source checks. Preserve all failed/timeout evidence.
6. After the foundations integrate, build the smallest requirement-linked slice for explicit whole-library activation and native cached editing/upload/download, including Mac floating-note ownership. Warm refresh, live/reconnect and managed evidence remain. Create PR-sized milestone issues/plans before substantial new code; do not enlarge an existing focused PR into the entire milestone.
7. Resolve Cloud audit evidence and then follow separately authorized hosting/cleanup gates. Resume phone work only when Sandip explicitly lifts the hold. Close milestone3 only on its real installed two-client exit evidence and publish its canonical completion report then.

## Commands and local tooling

Start with read-only orientation:

```bash
cd /Users/sandipdev/Developer/peel
cat RESUME.md
git status --short
git rev-parse HEAD
git worktree list
git -C scratch/worktrees/cache-main-integration rev-parse HEAD MERGE_HEAD
git -C scratch/worktrees/cache-main-integration write-tree
git -C scratch/worktrees/iphone-cloud-integration rev-parse HEAD MERGE_HEAD
git -C scratch/worktrees/iphone-cloud-integration write-tree
cat scratch/iphone-dogfood/cache-current-merge-candidate.json
cat scratch/iphone-dogfood/workspace-merge-candidate.json
gh pr view 251 --repo devsandip/peel --json headRefOid,baseRefName,state,statusCheckRollup
gh pr view 269 --repo devsandip/peel --json headRefOid,baseRefName,state,statusCheckRollup
gh pr view 287 --repo devsandip/peel --json headRefOid,baseRefName,state,statusCheckRollup
```

Use pnpm11.0.8, pinned Rust1.99.1 and existing dependency versions. Cloud smoke uses pinned Node24.22.1; normal frontend uses Node26. Native builds may need this PATH:

```bash
export PATH=/Users/sandipdev/Developer/peel/scratch/iphone-dogfood/xcodegen-2.49.1/xcodegen/bin:/Users/sandipdev/.cargo/bin:$PATH
```

Run required heavy checks through the existing shared lock:

```bash
python3 /Users/sandipdev/Developer/peel/scratch/agent-mailbox/test-window.py --agent codex -- pnpm check
```

It waits at most60 seconds and exits75 without starting a command if busy. The lock was inactive at handover. Use appropriate checks for changed paths; do not repeat passing suites without new changes or a specific unresolved concern. `check-cache-current-merge.sh` records the exact completed full candidate recipe; inspect it before reuse.

Use per-worktree Cargo targets when build.rs/native inputs differ. An earlier shared target retained stale Keychain/native objects; isolated builds resolved the linker issue without production changes. Current cache candidate uses its own target. Do not reuse an old generated Apple recipe or source target blindly. Simulator/device identities and platform archives are distinct; retain the mandatory rebuild and architecture checks.

Before every new worktree, run `git -C <source-repo> config core.repositoryformatversion 1`. Current repo has worktreeConfig true and format1. Never unset worktreeConfig. Do not prune other agents' historical worktrees or refs as cleanup.

Use fail-fast mutation shells, staged/committed secret scans, no-reply metadata checks and normal pushes. `github-api.py` obtains a GitHub token in memory and keeps it out of output. It expects JSON; empty202/204 responses require deliberate handling, not generic network-error suppression. Do not print tokens or private provider output.

## Tracking and evidence locations

- Project12 ID: `PVT_kwHOASlkm84BpDhm`; Status field: `PVTSSF_lAHOASlkm84BpDhmzhng1Ps`.
- Status options: Backlog `f75ad846`, Ready `57311028`, In progress `47fc9ee4`, Blocked `0a974b60`, Done `98236657`.
- Add every new issue/PR to existing Project12; preserve other memberships. Mirror issue labels and Project states; verify updates. PRDone and issueDone have different acceptance implications for250.
- Current issue snapshot: `scratch/iphone-dogfood/handover-milestone-issues.json`.
- Live handover snapshot and failure annotations: `handover-live-snapshot.json`, `handover-failed-job-annotations.json`, `handover-main-timeout-annotations.json`.
- Merge receipts/proofs: `prNNN-confirmed-merged.json`, `prNNN-source-and-merge-gates.json`, `prNNN-merge-intent.json`. Completed finalizers must not be rerun.
- Runtime/persistence/restore/CI reviews: `native-account-runtime-review.json`, `native-persistent-sign-in-review.json`, `native-account-restore-review.json`, `native-cold-budget-review.json`. Some limit text is historical; reconcile it against fresh state.
- Feature worktrees are under `scratch/worktrees/` with descriptive names: `native-cloud-cache`, `native-cloud-pull-cache`, `native-cloud-library`, `native-workspace-wiring`, `native-offline-session`, `native-refresh-exchange`, `native-persistent-sign-in`, `native-account-restore`, `native-account-runtime`, `native-client-hosting`, `native-cold-build-budget`.
- `native-cloud-rehearsal` is an unpublished historical combined rehearsal, not a mergeable feature source or hosted proof. Never merge it wholesale.
- Canonical current narrative/report on the handoff branch: `WORKLOG.md`, `journal/INDEX.md`, latest frozen journal entry and `docs/reports/2026-12-24-native-cloud-progress.md`.

The current report's earlier8-16 active-AI-hour estimate was conditional on integration and external Cloud clearance, with CI/device waits separate. Much authentication/runtime work has since been implemented locally, but actual Cloud/device completion still lacks those external gates. Do not restate that historical estimate as a fresh promise or derive whole-product completion from issue/test counts. Public v1 still includes transitions, live/reconnect, broad recovery/parity, search/accessibility/performance, export/restore, billing, signed distribution, operating controls and14 days of dogfooding.

## Paste into the new session

> Continue Synkies in /Users/sandipdev/Developer/peel. First read RESUME.md and the complete handover it links. Prioritize native iPhone/Mac shared Cloud notes, integrate ready focused PRs after live exact-source/review/combined-tree checks, and keep GitHub Project12 honest. Two validated staged candidates share mainfceb16f, so merging one invalidates the other's base. The latest handover records source-green PRs, native timeouts and the pending60-minute CI correction287. Keep all physical-phone work held, do not reuse the spent AWS inspection authority, and do not merge temporary parent assemblies or historical rehearsals wholesale. Verify current state before changing anything.
