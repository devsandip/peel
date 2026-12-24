# Synkies project journal

Last refreshed: 2026-12-24 13:17 IST.

Latest entry: [Verified refresh joins native rehearsal](entries/2026-12-24-1317-verified-refresh-native-rehearsal.md).

Synkies is a fast sticky-note app with independent Mac notes, a searchable library, free independent Local storage and optional paid cloud-authoritative storage. It was called Peel until 28 October 2026.

## Where we are now

I have an installed Local iPhone Dogfood app and existing Mac/browser development clients. Two synthetic phone recovery flows were confirmed before disconnecting; all phone-dependent work remains held. [Milestone3](https://github.com/devsandip/peel/milestone/3) is private connected iPhone/Mac dogfood. The installed phone and Mac libraries remain independent.

I prepared scoped native caches, HTTP, verified volatile login, Apple browser presentation, account/workspace UI, callbacks and Keychain primitives in focused unmerged PRs. Expiry-safe offline ownership, shared token verification and now an owner-bound refresh exchange are implemented separately. The [latest entry](entries/2026-12-24-1317-verified-refresh-native-rehearsal.md) records the new local rehearsal:1,301 unit,141 browser, six phone-layout cases and an unsigned ARM64 Simulator archive pass. Secure persistence/restore/refresh orchestration, OS HTTP, configured default runtime, explicit tier transition, hosting/live/reconnect and actual connected acceptance remain.

Main is still f06853b. CI267 source38a4884 has three passing jobs; the final iPhone job remains in native prerequisite setup. Updated HTTP259/login264 runs and browser265 rollout are active. All final-head gates and focused review are required before dependency-order merge. Author review is not independent approval; earlier canceled/failed checks stay separate. The [progress report](../docs/reports/2026-12-24-native-cloud-progress.md) scopes the remaining AI-time estimate and its external limits.

Cloud is off. The prior one-shot Lake inspection is spent, with11 disabled regions unknown;51/30/31/243 remain blocked. Public documentation did not resolve the evidence gap. No new AWS/provider/profile/config access, phone action, deployment or spending occurred. Product scope stays in [PRD](../docs/PRD.md) and [SPEC](../docs/SPEC.md).

## Recent entries

- [2026-12-24 13:17 IST: Verified refresh joins native rehearsal](entries/2026-12-24-1317-verified-refresh-native-rehearsal.md)

- [2026-12-24 13:00 IST: Native integration; CI architecture correction](entries/2026-12-24-1300-native-integration-ci-architecture.md)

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
