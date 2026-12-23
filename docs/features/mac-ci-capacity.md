# Mac CI scheduling and target coverage

Current milestone 3 is delayed by repeated GitHub annotations that hosted ARM64 jobs were not acquired. Each affected PR retains three actual passing checks and one unrun/canceled Mac job. No canceled job is a pass. SPEC's native correctness and iPhone viability requirements remain unchanged.

## Plan before code

1. Use GitHub's supported macos-26-intel image for both existing Mac jobs. Keep all job names, existing test/build/lint steps, pinned tools, permissions and failure semantics. No self-hosted runner, external service or workflow bypass.
2. Preserve native host tests and package build. Add an explicit aarch64-apple-darwin package build and architecture verification so the Mac ARM64 artifact still compiles while host tests execute on Intel. Keep iPhone ARM64 Simulator/device cross-builds and recipe switching checks unchanged.
3. Compare workflow steps to the previous source: web/cloud jobs identical; every old Mac step retained in order; only supported host selection and additive target verification change. Hosted exact-head all-four success, not local simulation of Intel or a scheduling assertion, is required before merge. Local Apple Silicon host evidence remains separate from hosted Intel evidence and public performance acceptance.
4. After merge, update pending PRs with the workflow change and run complete checks on their new exact heads. Do not copy previous-head statuses, force statuses, remove required gates or retry the old ARM64-capacity loop.

[GitHub runner reference](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) lists macos-26-intel and the ARM64 capacity limitation. Its [image software inventory](https://github.com/actions/runner-images/blob/main/images/macos/macos-26-Readme.md) lists the Apple SDK/tooling. This source change grants no AWS/deployment or phone authority.

## First hosted result and bootstrap correction

The Intel native job acquired a runner, then failed before tests in pnpm/action-setup. Its bootstrap selected pnpm11.25.0 and attempted to switch to the repository's pinned11.0.8; the native darwin-x64 binary identity was unavailable. The pinned action supports an explicit version input. Supply the same repository version11.0.8 directly on the two Mac setup steps so they install the intended JavaScript distribution instead of starting a different CLI and switching. Keep package-manager checks, lockfile/frozen installation and build-script policy enabled. This changes bootstrap selection, not the version pin or a security check. The first hosted failure remains failure evidence; a new exact-head full run is required.
