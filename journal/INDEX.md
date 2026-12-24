# Synkies project journal

Last refreshed: 2026-12-24 14:33 IST.

Latest entry: [Verified login merged; persistence under validation](entries/2026-12-24-1433-verified-login-persistence-progress.md).

Synkies is a fast sticky-note app with independent Mac notes, a searchable library, free independent Local storage and optional paid cloud-authoritative storage. It was called Peel until 28 October 2026.

## Where we are now

I have an installed Local iPhone Dogfood app and existing Mac/browser development clients. Two synthetic phone recovery flows were confirmed before disconnecting; all phone-dependent work remains held. [Milestone3](https://github.com/devsandip/peel/milestone/3) is private connected iPhone/Mac dogfood. The installations still have independent Local libraries.

Main is1dd9b67 after CI267, native HTTP259, volatile login264, Apple browser265 and shared token verifier276 merged. All five sources passed their four hosted gates. The first three merge trees equal source; browser/token add unchanged feature blobs to separately tested combined trees. GitHub/Project evidence is verified. Actual-main CI remains pending and unclaimed.

The [latest entry](entries/2026-12-24-1433-verified-login-persistence-progress.md) records initial persistent login/sign-out278, implemented locally with original-nonce storage and conditional fences. It passes1,267 unit,141 browser, six phone-layout and43 Mac/18 iPhone host cases plus strict checks and frontend builds; package validation is still running and ignored fixtures remain separate. Keychain271, workspace269 and OS HTTP277 need their own final gates/integration. Restore/refresh, configured runtime, explicit tier transition, hosting/live/reconnect and connected acceptance remain.

Cloud is off. The previous one-shot Lake inspection is spent;11 disabled regions remain unknown and51/30/31/243 remain blocked. Public documentation confirms regional inventory and does not resolve absence. A sanitized technical-question draft is unsent. No new AWS/provider/profile/config access, phone action, deployment or spending occurred. Scope remains in [PRD](../docs/PRD.md) and [SPEC](../docs/SPEC.md); [dated report](../docs/reports/2026-12-24-native-cloud-progress.md).

## Recent entries

- [2026-12-24 14:33 IST: Verified login merged; persistence under validation](entries/2026-12-24-1433-verified-login-persistence-progress.md)

- [2026-12-24 14:02 IST: Native foundations merged; CI restored](entries/2026-12-24-1402-native-foundations-merged-ci-restored.md)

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
