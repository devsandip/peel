# Cold native builds need a larger bounded CI window

2026-12-24 15:48 IST.

Previous: [Native runtime validation and CI hold](2026-12-24-1537-native-runtime-validation-ci-hold.md).

I found a concrete CI failure beyond runner queuing. Persistence281's iPhone job in run51553642479 passed the preceding checks, Simulator build and unsigned generic device archive. It then exceeded the 45-minute execution limit during the final mandatory Simulator rebuild. Homebrew prerequisites alone took 17 minutes 50 seconds. I preserved the annotation and step evidence. I stopped the remaining work in that already-failed run, so a doomed gate does not occupy another Mac slot. The run is canceled, never passing.

I opened issue286 and PR287 at c349ebd. The only workflow changes give the two native jobs 60 minutes each. Whole-file comparison verifies that every other value and line is identical. YAML, whitespace, no-reply metadata and secret checks pass. Every test, assertion, build, dependency/tool pin, runner, permission and cache scope remains. Fresh hosted checks are required; the new budget does not alter existing jobs. Issue278 and PR281 are Blocked until the correction is integrated and a fresh exact source passes.

I also prepared a current-main candidate for cache251 at base fceb16f. Two explicit module unions preserve browser, HTTP and Keychain registration plus both cache commands. Every other feature blob equals frozen source171d42f. The combined candidate passes 1,275 unit, 137 browser, six phone-layout and 56 Mac/31 iPhone host cases, strict checks and both frontends. Two Mac/one iPhone opt-in fixtures remain ignored. Mac packaging passes; unsigned Simulator compilation is still running at this snapshot. It is not merged or a connected-app pass.

Main remains fceb16f. Workspace269 also has its separately validated staged candidate. Neither candidate may merge before its own hosted source gates pass. Cloud is off, the AWS inspection remains spent, the shadow-coverage question remains unsent and physical-phone work remains held. The installed iPhone app is still the earlier Local build.

## Decisions

- Give cold native jobs a bounded additional 15 minutes while preserving all acceptance checks. Do not lower assertions or copy another source's status.
- Stop remaining work only in the run already prevented from passing by its recorded timeout. Require a fresh complete run after correction.
- Keep issue250 open through separate actual-main proof even if cache251 becomes mergeable.

## Direction changes

- Was every pending native result described as queued or running; now persistence281 has an explicit failed-timeout blocker tracked by286/287.

## Needs revisit

- Merge287 only after all four final-source gates pass, then roll its workflow through the affected branches and restore278/281 to In progress.
- Complete cache251's unsigned Simulator validation and its source gates. Revalidate a staged candidate if main changes; do not reuse stale merge proofs.
- Audit51/30/31/243 and physical acceptance247 remain blocked or held. No external action is renewed by this CI change.
