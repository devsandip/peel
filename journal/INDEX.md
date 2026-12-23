# Synkies project journal

Last refreshed: 2026-12-23 22:25 IST.

Latest entry: [Native login and wiring; CI blocked](entries/2026-12-23-2225-native-login-wiring-ci-blocked.md).

Synkies is a fast sticky-note app with independent Mac notes, a searchable library, free independent Local storage and optional paid cloud-authoritative storage. It was called Peel until 28 October 2026.

## Where we are now

I have an installed native iPhone Local Dogfood app and the existing Mac/browser development clients. I confirmed two synthetic note-recovery flows before disconnecting the phone. Every phone-dependent action remains held. The [current milestone](https://github.com/devsandip/peel/milestone/3) is private connected iPhone/Mac dogfood, not public release.

I prepared native cache/HTTP, verified login, Apple browser presentation, workspace/account UI, callback templates and scoped Keychain storage in focused unmerged PRs. The [latest entry](entries/2026-12-23-2225-native-login-wiring-ci-blocked.md) records their evidence and limits. Local workspace checks pass 1,213 unit, 138 browser and six phone-browser cases; the separate Keychain branch passes host checks, an unsigned Simulator archive and a synthetic real Mac Keychain fixture. Default app entrypoints remain Local, without configured Cloud runtime. Refresh/restore, OS HTTP binding, whole-library tier transition, hosting, live/reconnect and connected acceptance remain.

Main remains f06853b. No new PR merged in this continuation. Hosted ARM64 capacity delayed complete gates; the Intel CI proposal then failed twice in pnpm bootstrap before tests. Issue266 is blocked pending a decision on a prepared third approach. Full exact-head checks and focused review remain required. Canceled, queued and previous-head jobs are not passes.

Cloud is off and Local libraries remain independent. The approved one-shot inspection is spent: all17 enabled-region Lake pages were complete/empty, with identity checked before/after, but eleven disabled regions remain unknown. Issues51/30/31 still block hosting. No old worker or probe was revived, and no phone action, AWS write, deployment or spending occurred. Product scope remains in [PRD](../docs/PRD.md) and [SPEC](../docs/SPEC.md).

## Recent entries

- [2026-12-23 22:25 IST: Native login and wiring; CI blocked](entries/2026-12-23-2225-native-login-wiring-ci-blocked.md)

- [2026-12-23 19:21 IST: iPhone capture and native Cloud cache](entries/2026-12-23-1921-iphone-capture-cloud-cache.md)

- [2026-10-30 18:42 IST: Three agents close conflict recovery](entries/2026-10-30-1842-three-agents-close-conflict-recovery.md)

- [2026-10-30 14:24 IST: Original connections retain their scope](entries/2026-10-30-1424-original-connections-retain-their-scope.md)

- [2026-10-30 08:03 IST: A scoped connect attempt consumes one original-session ticket](entries/2026-10-30-0803-scoped-connect-admission.md)

- [2026-10-30 07:36 IST: Ticket HTTP verified; scoped connection admission planned](entries/2026-10-30-0736-verified-ticket-http-connect-plan.md)

- [2026-10-30 06:43 IST: A captured HTTP request issues one fresh Cloud ticket](entries/2026-10-30-0643-captured-ticket-http-issuance.md)

- [2026-10-30 06:26 IST: One-use tickets verified; HTTP issuance planned](entries/2026-10-30-0626-verified-tickets-http-plan.md)

- [2026-10-30 05:58 IST: Tickets bind a single Cloud connection attempt](entries/2026-10-30-0558-single-use-connection-tickets.md)

- [2026-10-30 05:43 IST: Bounded hint catch-up verified; connection tickets planned](entries/2026-10-30-0543-verified-hint-catchup-ticket-plan.md)

- [2026-10-30 05:18 IST: Hints drive one bounded durable catch-up pass](entries/2026-10-30-0518-bounded-hint-catchup.md)

## Weekly summaries

None yet.

## Working hypotheses

- Independent Local storage and one Cloud authority reduce the transport and trust surface.
- Cloud pending-draft durability preserves responsive offline editing without a false Saved claim.
- Product progress needs complete user flows, not only backend tests and infrastructure counts.

## Open questions

- Cloud authentication/transport/UI/live delivery, native acceptance and large-library performance remain. The installed iPhone Local foundation does not establish connected acceptance. Meaning search and commercial/release work remain in SPEC.
- Cloud commercial terms and fresh managed-run/audit/cleanup gates remain explicit in SPEC and active issues.

## Things ruled out

- Google Drive storage and per-note mode overrides.
- Reusing expired AWS leases, turning local recovery records into spending authority or treating card counts as product completion.
- Importing private archive history, publishing private notes, or blindly retrying stopped probes.

- Peer discovery, pairing, signaling, TURN relays and peer latest-edit convergence, removed by Sandip on 29 October 2026. Historical failures are retained without becoming current release gates.
