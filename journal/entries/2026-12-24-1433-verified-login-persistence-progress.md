# Verified login merged; persistence is under validation

2026-12-24 14:33 IST.

Previous: [Native foundations merged; CI restored](2026-12-24-1402-native-foundations-merged-ci-restored.md).

I merged Apple browser265 ate955ba2 and token verifier276 at1dd9b67. Both final sources passed all four hosted checks. Each exact combined merge candidate passed its own local integration checks, and each added feature blob matches its frozen reviewed source. Full source and merge trees differ for these two slices. I did not copy statuses between commits. GitHub merge, issue closure, Project Done and the primary checkout are verified. Actual-main CI remains pending and separate.

I built persistent initial sign-in and durable sign-out under issue278. The active owner appears only after verified tokens and an acknowledged conditional credential write. New active records retain the original nonce. Logout aborts in-process access immediately but waits for its signed-out fence before reporting completion. Refusal exposes an explicit retry. Cancellation can fence only the old attempt's own revisions. Disposal retains a fully published login for a later restore coordinator.

The uncommitted controller slice passes1,267 unit cases in97 files,141 browser cases, six phone-layout cases, TypeScript and both frontend builds. That includes20 controller race cases and a new asynchronous logout UI flow. Strict native checks and43 Mac/18 iPhone host cases pass, with two Mac and one iPhone opt-in fixtures ignored. Mac packaging and unsigned Simulator compilation are still running. These checks use synthetic grants and storage; they do not establish a real provider or protected-storage login.

I found why Keychain271 had no fresh CI: its old browser-branch base conflicted after that parent integrated. I retargeted it to main and normally merged current main into source8f24188, preserving all nine Keychain feature blobs. Its new exact-head gates are running. Workspace269 is now based on main with source05b1967 and unchanged feature blobs. OS HTTP277 remains in CI. The cache branch needs an explicit registration union, with its own validation before publication.

The installed iPhone remains the earlier Local Dogfood app. Phone-dependent work stays held. Cloud is off; the spent audit inspection still leaves11 disabled regions unknown, and issues51/30/31/243 remain blocked. No AWS/provider/profile/config access, phone action, infrastructure change, deployment or spending occurred.

## Decisions

- Keep initial persistence and durable sign-out in one correctness slice. Restore/refresh coordination and configured runtime/tier activation remain separate.
- Use per-worktree Cargo targets when native build-script inputs differ. A shared cached archive caused a local linker failure; isolated rebuilding passed without changing production logic.
- Retain separate source and combined-merge evidence. A local rehearsal cannot replace exact-source hosted gates or connected acceptance.

## Direction changes

- Was browser/token verification awaiting integration; now both are merged, with actual-main checks still pending.
- Was initial persistence planned; now it is implemented locally under278 and completing package validation.

## Needs revisit

- Issue278 still needs final validation, focused review and a separate PR after its dependencies integrate. Restore/refresh, configured runtime and tier activation remain under244/245.
- Cache250 requires separate actual-main evidence before normal completion. Issue266 remains open through the CI rollout.
- Audit51/hosting30/31/243 remain blocked. Connected acceptance247 and all physical-phone work remain held or unproven.
