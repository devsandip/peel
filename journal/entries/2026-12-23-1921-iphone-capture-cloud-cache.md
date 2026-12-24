# iPhone capture works; Cloud remains a separate gate

2026-12-23 19:21 IST. Previous: [Three agents close conflict recovery](2026-10-30-1842-three-agents-close-conflict-recovery.md).

I made the native iPhone app the immediate priority alongside Cloud hosting. [PR248](https://github.com/devsandip/peel/pull/248) is merged. A separate Dogfood build is installed through my free Personal Team. I confirmed two synthetic-note flows: save/Put away/reopen, then acknowledged save/background/app-switcher close/reopen with exact text retained. These are two user-reported flows, not complete physical lifecycle, accessibility or performance acceptance.

I disconnected the phone and put every phone-dependent action on hold. Work continued on the Mac. The native cache stack now covers durable scoped drafts ([PR251](https://github.com/devsandip/peel/pull/251)), atomic page/checkpoint retention ([PR253](https://github.com/devsandip/peel/pull/253)) and consistent bounded library reads ([PR255](https://github.com/devsandip/peel/pull/255)). These are unmerged foundations and remain unused by the normal UI. The final leaf passes 1,164 JavaScript cases, 31 iPhone host cases and 56 Mac cases, with the existing direct child fixture intentionally excluded. Host/mock checks do not prove an installed Cloud app.

I approved one bounded read-only Lake inspection using the clean fully checked source whose complete tree matches published main. GitHub could not allocate a runner for the duplicate pushed-main Simulator check. The exception applies only to this observation. [The sanitized result](https://github.com/devsandip/peel/issues/51#issuecomment-7995080394) confirms matching identity before/after and complete empty metadata pages in all 17 enabled regions. Eleven disabled regions remain unverified. No event payloads, credential export, resource/settings/permission writes or region activation occurred. The one invocation is spent.

Cloud remains off. Mac and phone still have independent Local libraries. The [current milestone](https://github.com/devsandip/peel/milestone/3) requires hosted authentication, native account/session and UI binding, actual transport/live recovery and two-client evidence. The audit/hosting prerequisites remain blocked in [issue51](https://github.com/devsandip/peel/issues/51), [issue30](https://github.com/devsandip/peel/issues/30) and [issue31](https://github.com/devsandip/peel/issues/31). None is complete because metadata pages were empty.

## Decisions

- I prioritized connected iPhone/Mac private dogfood while retaining the v0.8 Local/Cloud contract and public scope.
- I kept all connected-phone work on hold after disconnection, while host implementation and checks continued.
- I approved the identical-source exception for one metadata observation only; it grants no merge, deployment or spending exception.

## Direction changes

- Was Mac/Cloud first with iPhone later, now the native iPhone foundation is installed and Cloud integration progresses alongside it.
- Was waiting for duplicate pushed-main Mac capacity before the Lake read, now that one read is complete on the identical checked source with explicit approval.

## Needs revisit

- Integrate the focused cache stack with honest exact-head checks; wire authentication, transport and UI under issues244/245, then live/reconnect under246. These remain open and blocked/in progress on GitHub.
- Resolve disabled-region audit uncertainty and current hosting prerequisites in51/30/31 without silently claiming absence or changing account settings.
- Resume physical input/accessibility/pending-write and connected acceptance only after the phone hold is lifted, tracked in242/247. Public performance, billing, meaning search and release gates remain in [SPEC](../../docs/SPEC.md).
