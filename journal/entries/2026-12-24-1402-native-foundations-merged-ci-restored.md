# Native HTTP and login foundations merge

Previous: [Verified refresh joins native rehearsal](2026-12-24-1317-verified-refresh-native-rehearsal.md).

I merged CI267 atbf75526, native HTTP259 at080e9bd and verified volatile login264 atde93de6. Each had all four exact-head hosted checks passing, focused author review, verified no-reply identities and a normal push. The merge trees equal their tested source trees. GitHub confirms all three PRs merged;258/260 are closed and their issue/PR Project cards are Done. Issue266 remains open through the remaining rollout. Actual-main CI atde93de6 is queued, not passed. Earlier intermediate-main runs can be canceled by the existing concurrency policy and do not count as main passes.

I opened token verification276 and Apple URLSession transport277. The latter supplies a bundled-only destination capability, system TLS validation, omitted cookie/cache/credential stores, refused redirects, byte bounds, deadlines and request-generation cancellation. Default app configurations remain absent and no real OS HTTP/provider request was tested. Its synthetic fixture scan was corrected without exclusions before any flagged commit was published.

The current unpublished integration rehearsal combines the native caches, browser, Keychain, login/workspace, expiry, verified refresh and Apple HTTP. It passes1,335 unit cases in101 files,142 browser cases, six phone-layout cases,70 Mac and45 iPhone host cases, strict checks, Mac packaging and an unsigned ARM64 Simulator archive. Two Mac/one iPhone opt-in fixtures remain ignored. All16 Cloud commands are preserved on both targets. These local results do not replace individual final-head gates or connected acceptance.

The installed iPhone app and default Mac client remain independent Local libraries. Cloud is off. I am preparing persistent initial sign-in and durable sign-out as the next focused authentication slice; restore/refresh orchestration and configured runtime/tier activation remain separate. The [progress report](../../docs/reports/2026-12-24-native-cloud-progress.md) keeps built and remaining scope separate.

## Decisions

- I merged ready slices immediately after their gates and dependencies passed. This is source integration, not deployment or enabled Cloud login.
- I kept real provider/network/device acceptance separate from compiled URLSession code and synthetic IPC tests.

## Direction changes

- Was blocked on CI integration, now CI/HTTP/volatile login are merged into mainde93de6.
- Was an injected native HTTP boundary, now a compiled Apple transport is also implemented in unmerged277.

## Needs revisit

- Actual-main gates are pending. CI rollout266 and unmerged app slices remain open.
- Initial credential persistence/sign-out fences, original nonce, restore/refresh and runtime/tier activation remain under244/245.
- Phone-dependent work remains held under242. The AWS inspection is spent; disabled coverage is unknown and51/30/31/243 stay blocked. A sanitized technical question is drafted but not sent. No AWS/profile/config/provider or phone operation, deployment or spending occurred.
