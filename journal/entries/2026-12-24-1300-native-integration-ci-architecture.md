# Native integration verified locally; Intel Simulator packaging correction

Previous: [Native login and wiring; CI blocked](2026-12-23-2225-native-login-wiring-ci-blocked.md).

I continued the approved JavaScript pnpm bootstrap. It works on the hosted Intel runners. I retained all existing gates, added bounded cold-build time and scoped Cargo caches, and pinned the official universal XcodeGen binary. The latest CI source b88db0e passed web/core, Cloud artifact and the complete Mac job. Its iPhone job passed lint, nine Rust tests and the ARM64 Rust archive, then failed because Xcode also requested an Intel Simulator library that the helper does not build. I am validating an explicit ARM64 Simulator selection and artifact check. This is a failed packaging gate, not a passed source.

I built expiry-safe offline ownership under issue272 and shared verified-token handling under issue273. Cached drafts retain their original owner when credentials expire; sign-out still hides that workspace. The token helper preserves the existing established-library verification and introduces explicit original-owner/nonce policy for future refresh. It does not perform refresh or persist credentials. I also corrected Keychain UUID variant parity.

A local integration rehearsal combines the focused app slices without publishing a combined PR. It passes1,259 unit cases,140 browser cases, six phone-browser cases, Mac63 and iPhone38 host cases, strict lint, both frontends, a Mac app package and an unsigned ARM64 Simulator archive. The separately ignored OS fixtures remain ignored. Cloud packaging is deterministic, all five templates validate and the pinned Node24 artifact smoke passes with zero attempted network calls. These results do not replace each PR's source gates or establish hosted/phone acceptance.

Main remains f06853b. No new PR merged during this continuation. PR259 and PR264 have new exact-head CI runs; the other rollout branches remain prepared locally. Cloud is off. OS HTTP binding, persistent login/restore/refresh, default runtime wiring, explicit whole-library transition, hosting, live/reconnect and connected acceptance remain.

## Decisions

- I kept all existing checks and require fresh exact-head success before merge. Author focused review is not independent approval.
- I bound Simulator output to the helper's existing ARM64 Rust target; this does not claim Intel Simulator execution.
- I kept credential expiry separate from the offline cache lifetime so expired sessions cannot discard or reroute drafts.

## Direction changes

- Was blocked on approval for a third pnpm bootstrap approach, now approved and working. Remaining CI failure is a concrete Simulator architecture mismatch.

## Needs revisit

- CI repair and pending-PR rollout remain open under issue266 and docs/features/mac-ci-capacity.md.
- Native persistent session/runtime composition remains under issues244/245, with expiry272 and token273 separately tracked.
- Phone-dependent work remains held under242. The one-shot AWS inspection is spent; disabled-region uncertainty still blocks51/30/31. No new AWS/provider/profile/config operation, activation, deployment or spending occurred.
