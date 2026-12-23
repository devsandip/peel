# Synkies project journal

Last refreshed: 2026-12-23 19:32 IST.

Latest entry: [iPhone capture works; Cloud remains a separate gate](entries/2026-12-23-1921-iphone-capture-cloud-cache.md).

Synkies is a fast sticky-note app with independent Mac notes, a searchable library, free independent Local storage and optional paid cloud-authoritative storage. It was called Peel until 28 October 2026.

## Where we are now

I have an installed native iPhone Local Dogfood app, plus the existing Mac/browser development clients. I confirmed two synthetic saved-note recovery flows on the phone before disconnecting it. Every phone-dependent action is now on hold. The [latest entry](entries/2026-12-23-1921-iphone-capture-cloud-cache.md) records the limits and the current [iPhone/Mac milestone](https://github.com/devsandip/peel/milestone/3).

I built three focused native Cloud-cache slices in PR251/253/255 and account/session-bound native HTTP in [PR 259](https://github.com/devsandip/peel/pull/259). They are unmerged, unused by the ordinary UI and separate from authenticated Cloud app acceptance. The HTTP branch passes 1,177 unit and 135 browser cases with injected synthetic authentication/HTTP, plus both frontend builds. This does not prove native OS HTTP or connected notes. PR 249 is merged for reliable build recipes; issue 242 remains open. Hosted Mac capacity delays the remaining checks. No old worker, automation or stopped native probe is revived.

Cloud is still off, and Local libraries remain independent. One approved read-only inspection found complete empty Lake metadata pages in all17 enabled regions, with identity verified before/after. Eleven disabled regions remain unknown. Issues51/30/31 still block hosting; authentication, native UI/transport integration, live recovery and actual two-client evidence remain. Product and public-release scope stay in [PRD](../docs/PRD.md) and [SPEC](../docs/SPEC.md).

## Recent entries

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
