# Native HTTP and Keychain merged; account runtime is wired

2026-12-24 15:06 IST.

Previous: [Verified login merged; persistence under validation](2026-12-24-1433-verified-login-persistence-progress.md).

I merged native HTTP277 atf7a1db7 and Keychain271 atfceb16f. Their final sources passed all four hosted checks. The exact HTTP merge passes1,266 unit,137 browser, six phone-layout,44 Mac/19 iPhone host cases and unsigned packages. Keychain's combined merge preserves the HTTP and browser registrations and passes1,271 unit,137 browser, six phone-layout,48 Mac/23 iPhone host cases and unsigned packages. Ignored fixtures remain separate. GitHub merge, issue closure, Project Done and primary fast-forwards are verified. Actual-main checks remain separate and pending.

I opened persistence281 and cold restore283. Initial login stores the verified credential and original nonce before publishing its account. Restore claims a pending revision before spending a refresh grant, then acknowledges the renewed active credential before publication. Both keep account lifetimes separate from access expiry. A cancellation regression exposed cleanup competing with explicit logout; source3f90c06 makes cleanup wait for that bounded logout before its own conditional cleanup. Core's full frontend suite passes1,271 unit,141 browser and six phone-layout cases. Restore95f3f3e passes1,339 unit,144 browser and six phone-layout cases. These remain focused stacked PRs awaiting parent/source gates, not enabled connected features.

I started runtime issue284 after plan7a288f2. It exposes only a validated bundled public capability, binds Keychain and the Cloud cache path to one versioned public configuration namespace, and composes account controls on Mac/iPhone without blocking Local startup. The namespace is not authentication authority. Legacy unscoped caches and previous profiles remain untouched. The new source passes1,405 unit,151 browser and focused native checks. Full packaging is still pending. Four phone-layout assertions initially saw an extra generic Cloud status because their old IPC fixture rejected the new public capability command. The fixture now returns absent configuration for that exact command, and a dedicated default-Local regression is under verification. No save assertion or product persistence rule was relaxed.

The installed iPhone remains the old Local Dogfood app. All physical-phone work stays held. Repository app configuration is still absent, Cloud storage activation is unavailable, and account preparation never uploads a Local library. Hosting/audit, whole-library transition, warm refresh, live/reconnect and managed/physical acceptance remain. The spent Cloud inspection still leaves11 disabled regions unknown;51/30/31/243 remain blocked. There was no AWS/provider/private profile/config access, deployment, spending or phone operation.

## Decisions

- Bind runtime credentials and cache files to the same captured public profile before composing configured app account controls. Keep Local initialization independent.
- Keep explicit cold restore one-shot and fenced before grant dispatch. An interrupted claim may require interactive sign-in instead of replaying a possibly spent rotation.
- Keep source gates, combined-merge validation and actual-main proof separate. Temporary stacked parent assemblies never merge wholesale into main.

## Direction changes

- Was HTTP/Keychain awaiting integration; now both are merged with final-source and combined-tree evidence.
- Was persistence/restoration planned; now281/283 are implemented and locally validated, while runtime284 is wired and completing validation.

## Needs revisit

- Runtime284 still needs final phone-fixture/package validation, focused review and its own PR/gates.281/283 and workspace/cache/callback sources remain pending integration under their issues.
- Cache250 requires separate actual-main evidence;266 stays open through rollout. Parent244/245 and connected247 remain open.
- Audit51/hosting30/31/243 stay blocked. Previous public profiles retain private storage until separately reviewed recovery/removal; runtime does not claim erasure.
