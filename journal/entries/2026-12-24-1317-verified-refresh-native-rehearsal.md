# Verified refresh joins the native rehearsal

Previous: [Native integration and CI architecture](2026-12-24-1300-native-integration-ci-architecture.md).

I implemented the next native login boundary at352e4e3 under issue274, after its committed requirement-linked plan. It sends one bounded cookie-free refresh grant, verifies the new ID/access pair for the original owner with the existing Cognito library, handles a validated replacement refresh credential and refuses canceled or late results. It does not retry ambiguous rotation or publish an app session. The later coordinator still owns Keychain revision fences and durable commit before publication.

The slice passes1,269 unit cases, including42 new exchange cases, two browser Web Crypto tests, TypeScript, format, both frontend builds and an explicit54.7KB browser bundle. A combined local rehearsal with the existing native slices passes1,301 unit cases,141 browser cases, six phone-layout cases and a fresh unsigned ARM64 Simulator archive. Native Rust and Cloud artifact inputs did not change from the earlier combined host/artifact checks. The rehearsal stays unpublished and does not replace exact-head hosted gates.

CI267 source38a4884 has three passing jobs, including the complete Intel Mac/ARM64 package job. The iPhone job remains in prerequisite setup at this snapshot. HTTP259 and login264 have current runs; browser265 has received the same reviewed CI/helper correction. I prepared guarded normal merges for259/264, requiring their final source gates, merged dependencies, clean policy and source/merge tree equality. No additional PR has merged. Main is still f06853b.

I saved a [dated progress report](../../docs/reports/2026-12-24-native-cloud-progress.md) separating the installed Local iPhone app, branch foundations and remaining connected app work. The rough estimate is8–16 active AI build/test hours for a first connected slice after external blockers clear, plus CI and a connected-phone acceptance window. Audit/permission and device availability are not coding-time estimates.

## Decisions

- I return refreshed credentials only to the future privileged coordinator. Durable Keychain CAS must precede session publication, and an ambiguous rotation is not retried.
- I kept native source gates and merge-tree checks separate from combined local rehearsal evidence.

## Direction changes

- Was shared token verification without refresh I/O, now also a tested original-owner refresh exchange. Persistent login and default runtime are still unfinished.

## Needs revisit

- CI/rollout266 remains open. Source gates and dependency-order integration are still required before closing any delivered issue.
- Refresh274 still needs its focused PR/full hosted gates. Secure persistence, original nonce, restore and runtime stay under244/245; Cloud is off.
- Phone-dependent work remains held under242. The previous AWS inspection is spent;11 disabled regions remain unknown and51/30/31/243 remain blocked. No AWS/profile/config/provider or phone operation occurred.
