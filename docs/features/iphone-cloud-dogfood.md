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

Plan written before runtime changes. Initial environment inspection found the installed Xcode and available iOS simulators; the only installed Rust target was aarch64-apple-darwin. The simulator tool completed its first-launch component setup. No iPhone application has been built or accepted yet. Source/main remains verified through PR240 at 6b6cf36.
