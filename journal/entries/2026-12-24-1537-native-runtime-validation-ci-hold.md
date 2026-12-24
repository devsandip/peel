# Native account runtime passes validation; integration waits for CI

2026-12-24 15:37 IST.

Previous: [Native HTTP and Keychain merged; account runtime wired](2026-12-24-1506-native-auth-runtime-progress.md).

I completed runtime284 and opened PR285 at561171a. It connects account controls on Mac library and iPhone entrypoints to one captured public configuration and profile-bound credential/cache storage. Missing configuration leaves Local startup independent. It never selects Cloud or uploads Local notes. The production app configurations remain absent.

The final source passes1,405 unit cases,151 browser cases, seven phone-layout cases and76 Mac/51 iPhone host cases, with two Mac/one iPhone opt-in fixtures ignored. Strict checks, both frontends, Mac packaging, an unsigned ARM64 Simulator archive and all11 production Chrome offline-shell checks pass. The old phone fixture now explicitly returns no public Cloud capability; the existing save assertions pass unchanged. These are synthetic/host/build results, not real provider, application Keychain, phone or connected acceptance.

Main remainsfceb16f after seven verified foundation merges. Persistence281, restore283 and runtime285 are implemented in focused branches. The remaining source native jobs are queued or running. I also validated the exact workspace269 candidate on current main:1,276 unit,140 browser, six phone-layout and both frontends pass. It remains staged until its four hosted source checks pass. No failed, queued or canceled check is called passing.

I checked the slow CI path. Main currently has no native Rust cache, and GitHub isolates caches created under sibling PR refs. The current main native run still needs to complete. There are no active duplicate runs from the known merged source PRs to cancel. I kept all gates, labels, runners and permissions intact and left266 open.

Cloud remains blocked. The public AWS quota table provides a more precise question about Lake shadow visibility, but not account-wide absence proof. I prepared an unsent sanitized question and updated51 with primary sources. The spent inspection still leaves11 disabled regions unknown; no new account/private profile/config read, disabled endpoint call, setting change, deployment or spending occurred. The installed phone remains Local, and physical work remains held under247.

## Decisions

- Keep hosted source gates and actual-main evidence separate from successful local builds. Do not replace them to clear a queue.
- Keep public profile namespaces separate from authentication authority and preserve old-profile/Local files.
- Seek authoritative shadow-store coverage evidence before changing the Cloud readiness conclusion. The quota ceiling alone does not clear it.

## Direction changes

- Was runtime284 waiting for packaging; now its complete local validation is green and PR285 is open.
- Was the Lake question about disabled stores generally; now it explicitly asks whether enabled-region listings cover disabled-home-region shadows and relevant lifecycle/history cases.

## Needs revisit

-266 and the remaining native source gates still block integration; workspace269 has a frozen tested merge candidate.
-244/245 still need whole-library activation, native editor/floating-note integration, recovery/reconnect and managed evidence.247 remains Blocked for hosting and physical two-client acceptance; no milestone completion is claimed.
-51/30/31/243 require authoritative Cloud evidence and separately authorized managed work. The support question is unsent.
