# iPhone and Mac private Cloud dogfood

## Priority and exit

On 23 December 2026 Sandip chose the connected iPhone and Mac private dogfood as the immediate delivery priority. Start iPhone implementation while resolving the existing Cloud prerequisites. This changes delivery order, not the v0.8 storage contract or public v1 scope. [Milestone 3](https://github.com/devsandip/peel/milestone/3) tracks this slice; [M2.2](https://github.com/devsandip/peel/milestone/2) remains an unmet prerequisite for controlled managed hosting.

Exit means installed native iPhone and Mac apps use the same authenticated Cloud library over different networks, preserve offline drafts across restart, show Saved only after matching current server confirmation, receive committed changes, and recover conflicts without data loss. Simulator/local-only foundations do not complete this goal. Meaning search, commercial rollout, public launch and unrelated desktop polish remain in [SPEC](../SPEC.md), outside this milestone.

## Focused deliverables

1. [241](https://github.com/devsandip/peel/issues/241): independent iPhone target, reusable editor and native SQLite; unsigned simulator build and acknowledged-save/reopen evidence.
2. [242](https://github.com/devsandip/peel/issues/242): keyboard/composition, safe areas, accessibility and native background/termination recovery, including physical-device evidence.
3. [243](https://github.com/devsandip/peel/issues/243): hosted authenticated HTTP transport and registered callbacks after actual audit 51, guarded deployment/cleanup 30 and managed evidence 31.
4. [244](https://github.com/devsandip/peel/issues/244): iPhone account-scoped Cloud cache/outbox and existing upload/download/conflict machinery.
5. [245](https://github.com/devsandip/peel/issues/245): the same Cloud library in Mac, preserving independent Local storage and explicit whole-library activation.
6. [246](https://github.com/devsandip/peel/issues/246): actual authorized live delivery and reconnect around the existing ticket/registry/hint/catch-up components.
7. [247](https://github.com/devsandip/peel/issues/247): installation, physical two-client acceptance and milestone report.

Each deliverable may use a short stack of single-purpose PRs. Keep dependencies explicit; do not merge an entire platform or milestone as one PR. Existing Cloud blockers keep their original acceptance criteria. No stopped provider invocation, expired allowance, region activation, resource write or deployment is renewed by this plan.

## First implementation boundary, issue 241

Requirements: FR-01/02/05/07/08/10/14, AC-02/08/16 and the M0 iPhone viability gate. Read [PRFAQ](../PRFAQ.md), [SPEC](../SPEC.md), [UI spec](../ui-spec.md) and existing [Mac evidence](local-mac-app.md).

Create a separate `apps/iphone` Tauri target using the already pinned Tauri/React/editor/SQLite dependencies. Reuse the existing Rust note repository by source module and the shared Markdown editor/session, rather than duplicating persistence semantics or changing desktop window code. The phone has a single library/editor window and no desktop tray, global shortcuts, window placement or external-folder selection. Native notes must use SQLite, never a silent IndexedDB fallback. This is an explicit Local foundation until Cloud integration passes.

The library follows the two-column iPhone layout with direct capture, collection navigation and a full-screen editor. Reuse validation, source preservation, save/retry and lifecycle semantics. Put away waits for the latest native acknowledgement. Failed writes retain the editable draft and recovery controls. The first slice does not claim complete VoiceOver, composition, background or physical-device acceptance.

Use a dedicated synthetic simulator application/container. Do not open actual Mac notes, private operator databases, accounts or Cloud profiles. Keep generated Xcode projects, simulator artifacts, signing material and databases ignored. Never include a developer team, provisioning profile or personal identity in committed source. Sandip has an iPhone and no paid Developer Program membership. Simulator builds are unsigned; a later device installation can use Xcode Personal Team with explicit seven-day reprovisioning limits. Paid distribution remains a separate choice.

## Verification before acceptance

- Typecheck and build the iPhone frontend; confirm the existing default web/Mac entrypoint stays unchanged.
- Build the actual native iOS simulator target using the pinned Rust dependencies and the installed Xcode SDK.
- Exercise native SQLite commit/reopen, stale revision and deletion protection, and a genuine write refusal. Reuse existing database regressions and add meaningful phone-boundary cases where necessary.
- Exercise create/edit/put-away/reopen, source preservation, local failure/retry and narrow layout through the phone UI; distinguish any mocked IPC evidence from native simulator execution.
- Record actual simulator launch/relaunch and SQLite results separately from physical-device/background acceptance. Do not call a build, mockup or host unit test an installed-device pass.
- Run repository checks appropriate to changed paths. Obtain focused review and exact-source required hosted gates before normal integration; verify actual-main checks and Project status separately.

## Cloud work alongside the phone

Review the current audit/deployment evidence and prepare the smallest concrete resolution of issue 51. Disabled-region coverage remains unknown; preserve all existing account settings and us-east-1 resource scope. Static review and synthetic cases can proceed now. Any actual provider operation must first satisfy the reviewed source, independently pinned identity, current cost/budget/cutoff and existing operational gates. Do not invent offline infrastructure work merely to avoid a real blocker. Keep the exact outstanding decision visible in GitHub while implementing the phone.

## Evidence

Pre-code plan f6baee2 preceded runtime changes. Initial environment inspection found Xcode and available iOS simulators; the only installed Rust target was aarch64-apple-darwin. The simulator tool completed its first-launch component setup. Main was verified through PR240 at 6b6cf36.

### Native iPhone foundation, 23 December 2026

The separate iPhone target now compiles and runs with native SQLite. The initial seven native cases passed; two additional startup-retry cases bring the final host suite to nine passing cases. They cover acknowledged commit/reopen, stale revision, deletion protection, genuine failed transactions, unavailable storage and retry without recreating a missing existing database. TypeScript and strict Clippy pass. Six phone browser cases cover source/reload/search, held and failed writes with retained text/retry, empty-draft removal, held archive freezing, native startup recovery and retrying a refused lifecycle action. Their IPC is explicitly mocked; they are not native evidence.

An actual unsigned iPhone Simulator build passed against Xcode 27.3's installed Simulator SDK. One XCTest then passed in a dedicated synthetic iPhone 17 Pro/iOS 27.0 simulator: type through the real webview/editor, observe native SQLite acknowledgement, put away, terminate, relaunch and reopen exactly matching text. The simulator app container contains the native SQLite database. This is one observed native flow, not physical-device, background-kill, performance or supported-device acceptance. A simulator screenshot was inspected separately; the initial immediate-launch screenshot caught the launch animation and was replaced with a settled capture.

The first TypeScript check caught incorrect use of the shared search-hook API; its actual options/result contract is now used. The first browser fixture omitted the Tauri runtime flag: one case timed out, the next was interrupted and two did not run. After correcting only the fixture, all four original new cases passed; the fifth held-archive/source case passes in the final sweep. Original tests, timeouts, workers and retries were not weakened.

The sixth case caught an actual recovery interaction: after an archive refusal, the still-open action sheet intercepted the Retry button. Starting an action now dismisses the sheet, and Retry repeats the failed lifecycle mutation while preserving the saved body. The failing result is retained separately from the corrected six-case pass. The native relaunch test uses a unique synthetic body per run so an older identical note cannot satisfy its recovery assertion.

The first Tauri archive invocation refused the missing exact iOS 27.3 simulator runtime, although the SDK is installed and Xcode supports the installed older runtime. The reproducible builder compiles the real Rust library, links it with the actual SDK through Xcode and preserves the generator's ordinary development recipe. It does not spoof SDK/runtime metadata, change global Xcode selection or alter signing. All generated Apple files remain ignored. Tauri initialization installed its device-support dependency through Homebrew; subsequent commands disable automatic update/cleanup. No tap-trust policy was changed.

Initial source CI caught an editor-label regression introduced by adding a duplicate accessibility attribute: the unchanged offline-shell check could not find the established Note text textbox. The duplicate attribute is removed and the new native phone test uses the existing label. Original offline assertions and deadlines are unchanged. The shared editor, Mac/default web entrypoint and native desktop code now remain unchanged from main. New CI coverage builds the phone frontend, runs its mocked-IPC browser cases and separately builds/tests the native simulator target. Fresh hosted results must be verified on the corrected source before integration; the failed prior run is not a passing gate.

### Cloud observation alongside implementation

Sandip explicitly approved one fresh 90-second read-only inspection on 23 December. Its fixed candidate used primary/main 6b6cf36 and the existing independent private account/profile pins, with inspection identity checks that do not export credentials. Four synthetic boundary cases passed before the single invocation. [The sanitized issue 51 result](https://github.com/devsandip/peel/issues/51#issuecomment-7983106036) records identity verified before/after, management visibility, no private hooks on the complete bounded target page, no listed target-region trails including shadows, and 17 enabled/11 disabled regions. No Lake query, login, credential export, resource/settings/permission write or region activation occurred.

Full coverage remains unproven and auditReady false. The strict deployment guard still requires absent safety facts. Enabled-region Lake configuration plus reviewed disabled-region uncertainty/cost treatment remain outstanding. Issues 51/30/31 remain open/blocked and Cloud stays off. The approved invocation is finished; no automatic retry or deployment is queued. Raw private pins, account/resource output and simulator databases stay outside git.

### Remaining acceptance

PR248 merged at 61d255c after focused source review and all four corrected-source hosted checks passed. Actual-main web/core and Cloud artifact checks passed; its first Mac jobs could not acquire hosted runners and are being retried without source or assertion changes. Issue 242 now has an installed Personal Team development app and two user-reported synthetic-note save/recovery flows, recorded in the [device plan](iphone-device-lifecycle.md). Composition, physical keyboard/touch, interruptions during pending writes, VoiceOver/text scaling and measured device evidence remain. No paid membership was purchased. Cloud authentication/native caches, live delivery and a real Mac-to-phone library remain issues 243 through 247; the installed Local app and M2.2 foundations do not establish connected dogfood completion.
