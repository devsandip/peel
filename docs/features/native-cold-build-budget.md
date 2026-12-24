# Bounded cold native build budget

[Issue286](https://github.com/devsandip/peel/issues/286) is a focused CI follow-up in [milestone3](https://github.com/devsandip/peel/milestone/3). SPEC FR-05/14, AC-08/16 and native correctness/iPhone viability still require complete checks. The earlier [CI repair](mac-ci-capacity.md) and issue266 remain the rollout context.

## Evidence and scope

Final-source run51553642479 at3f90c064 timed out its iPhone job159331454311 at the45-minute job limit. GitHub's annotation explicitly reports the limit. All earlier steps passed, including strict lint, host tests, unsigned ARM64 Simulator compilation and the generic unsigned device archive. Cancellation occurred during the mandatory Simulator rebuild after switching the generated device configuration. The prerequisite Homebrew step took17m50s on this cold Intel runner. No application assertion failed before cancellation. This result is a failed gate, not a pass or actual phone evidence.

## Plan before code

1. Change only timeout-minutes from45 to60 on the existing native and iphone-simulator jobs. This gives cold prerequisites and both native architecture packages additional bounded execution time. It does not promise faster scheduling or measured application performance.
2. Retain every other workflow value and line, including all four job names, supported runners, pinned tools and dependencies, commands/assertions, permissions, cache keys/paths, concurrency, existing test deadlines and absence of retries/continue-on-error. No app source, SDK selection, billing/runner plan or phone operation changes.
3. Compare the entire workflow to basefceb16f, replacing exactly the two45-minute values in memory and asserting byte-for-byte equality. Parse YAML using an existing project environment if available; run whitespace and secret checks. Full app suites are unchanged and are not rerun locally for this workflow-only diff.
4. Obtain focused source review and a fresh exact-source run of all four hosted job families before normal merge. Do not copy an earlier source status or convert the timed-out result to success. Verify the actual merge and Project status. Separate actual-main validation and dependent-PR rollout remain under266. The new source budget does not change jobs already running from old source.

[GitHub documents the job timeout](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idtimeout-minutes) as an execution limit. The60-minute bound remains below the supported limit. An incomplete job remains incomplete at the new bound; no acceptance criterion is narrowed.

## Operational holds

No physical-phone discovery, pairing, signing, installation, launch or testing. No AWS/provider/private configuration access, new inspection, provisioning, deployment, region/settings change or spending authority. Default Cloud remains off and installed Local libraries remain independent. This CI correction alone completes neither266's rollout nor the connected dogfood milestone.

## Local validation and focused review

Pre-code planfbda834 precedes the workflow edit. The complete file equals basefceb16f byte for byte after replacing exactly two45-minute job values with60. YAML parses in the existing Cloud-IaC Python environment; the four jobs retain60/60/15/10-minute limits. Whitespace and focused secret checks pass. Review confirms that all steps, assertions, test deadlines, cache scopes, tool pins, runners and permissions are unchanged. Review is by the implementing agent, not independent approval. No local application-suite rerun is claimed for this two-value workflow edit. Exact-source hosted success and integration remain pending;45-minute failures remain recorded.
