# Native login is built; integration waits on complete CI

2026-12-23 22:25 IST. Previous: [iPhone capture works; Cloud remains a separate gate](2026-12-23-1921-iphone-capture-cloud-cache.md).

I continued native login and app wiring while keeping the phone disconnected. [PR264](https://github.com/devsandip/peel/pull/264) verifies public-client login tokens and publishes an account-bound session. [PR265](https://github.com/devsandip/peel/pull/265) supplies Apple system-browser presentation. [PR269](https://github.com/devsandip/peel/pull/269) composes the account, native transport and scoped workspace controllers. Its local checks pass 1,213 unit cases, 138 browser cases and six phone-browser cases. These use synthetic provider and HTTP boundaries. The ordinary app entrypoints still select Local.

I prepared the exact native callbacks in [PR268](https://github.com/devsandip/peel/pull/268). I kept the existing secretless Cognito client and the frozen historical resource catalog. Forward templates change only callback registration. The old captured templates and their independent integrity pins remain intact. This work changes no live account or resource.

I added the Apple Keychain primitive in [PR271](https://github.com/devsandip/peel/pull/271). Revision-conditioned writes and sign-out fences protect a newer credential from late old work. The unsigned Simulator archive and local host checks pass. A real Mac Keychain fixture passed once using a fresh synthetic namespace and exact cleanup. Refresh/restore composition and actual iPhone protected storage remain unproven.

I have not merged these PRs. The earlier ARM64 hosted jobs repeatedly failed to acquire a runner. [PR267](https://github.com/devsandip/peel/pull/267) acquired Intel runners while retaining every check and adding ARM64 Mac artifact verification, but two pnpm bootstrap approaches failed before tests. I stopped under my Developer-folder two-attempt rule and requested a decision on a prepared JavaScript-pnpm bootstrap proposal. [Issue266](https://github.com/devsandip/peel/issues/266#issuecomment-8001029837) records the blocker. A queued, canceled or older-head check is not merge evidence.

Cloud is still off. Mac and phone remain independent Local libraries. The one approved audit inspection is spent, and eleven disabled regions remain unknown. [Issues51/30/31](https://github.com/devsandip/peel/issues/51) still block managed hosting. The [current milestone](https://github.com/devsandip/peel/milestone/3) also needs OS HTTP binding, restore/refresh, explicit whole-library tier activation, live/reconnect and real connected acceptance. I made no phone or AWS operation in this continuation.

## Decisions

- I kept every merge gate and stopped after the second bootstrap failure; the prepared third approach needs my decision under the existing two-attempt rule.
- I reused the existing secretless client for first dogfood callbacks, preserving the historical resource inventory.
- I kept Keychain storage, session composition and actual provider/device acceptance as separate evidence boundaries.

## Direction changes

- Was waiting only for hosted ARM64 capacity, now the supported Intel proposal exposes a separate pnpm bootstrap blocker before tests.
- Was volatile native login only, now a separately tested Keychain primitive is prepared; refresh/restore integration remains next.

## Needs revisit

- Resolve CI bootstrap and exact-head gates in issue266 before dependency-order merges. All unmerged feature issues remain open.
- Complete native HTTP/runtime, restore/refresh and library-tier composition in244/245, then live/reconnect in246. Credential expiry must not discard owner-bound offline drafts.
- Preserve audit uncertainty and the current hosting gates in51/30/31/243. Phone-dependent lifecycle and connected evidence remain held in242/247.
