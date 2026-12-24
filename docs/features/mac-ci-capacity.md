# Mac CI scheduling and target coverage

Current milestone 3 is delayed by repeated GitHub annotations that hosted ARM64 jobs were not acquired. Several affected sources have passing Linux checks with unrun/canceled Mac jobs. No canceled job is a pass. SPEC's native correctness and iPhone viability requirements remain unchanged.

## Plan before code

1. Use GitHub's supported macos-26-intel image for both existing Mac jobs. Keep all job names, existing test/build/lint steps, pinned tools, permissions and failure semantics. No self-hosted runner, external service or workflow bypass.
2. Preserve native host tests and package build. Add an explicit aarch64-apple-darwin package build and architecture verification so the Mac ARM64 artifact still compiles while host tests execute on Intel. Keep iPhone ARM64 Simulator/device cross-builds and recipe switching checks unchanged.
3. Compare workflow steps to the previous source: web/cloud jobs identical; every old Mac step retained in order; only supported host selection and additive target verification change. Hosted exact-head all-four success, not local simulation of Intel or a scheduling assertion, is required before merge. Local Apple Silicon host evidence remains separate from hosted Intel evidence and public performance acceptance.
4. After merge, update pending PRs with the workflow change and run complete checks on their new exact heads. Do not copy previous-head statuses, force statuses, remove required gates or retry the old ARM64-capacity loop.

[GitHub runner reference](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) lists macos-26-intel and the ARM64 capacity limitation. Its [image software inventory](https://github.com/actions/runner-images/blob/main/images/macos/macos-26-Readme.md) lists the Apple SDK/tooling. This source change grants no AWS/deployment or phone authority.

## First hosted result and bootstrap correction

The Intel native job acquired a runner, then failed before tests in pnpm/action-setup. Its bootstrap selected pnpm11.25.0 and attempted to switch to the repository's pinned11.0.8; the native darwin-x64 binary identity was unavailable. The pinned action supports an explicit version input. Supply the same repository version11.0.8 directly on the two Mac setup steps so they install the intended JavaScript distribution instead of starting a different CLI and switching. Keep package-manager checks, lockfile/frozen installation and build-script policy enabled. This changes bootstrap selection, not the version pin or a security check. The first hosted failure remains failure evidence; a new exact-head full run is required.

## Approved JavaScript bootstrap

The explicit version input still ran the action's pnpm11.25 bootstrap and failed with the same native darwin-x64 identity error in run51381485813. Both Intel jobs acquired runners, but neither reached application tests. After surfacing two failed approaches, Sandip instructed continuation with the prepared third proposal.

Install the pinned JavaScript pnpm11.0.8 package into RUNNER_TEMP using the runner's pinned Node26/npm, with lifecycle scripts disabled. Export only the task-local bin directory for later steps and assert the exact CLI version. The existing Node/pnpm cache setup, frozen project install, toolchain pins and every test/build gate remain. The project still uses pnpm, with no package-manager verification or dependency policy disabled. No system package-manager installation or new runner service is introduced.

The [pnpm11 installation documentation](https://github.com/pnpm/pnpm.io/blob/main/versioned_docs/version-11.x/installation.md) identifies standalone @pnpm/exe as unsupported on Intel macOS and recommends the JavaScript pnpm package via npm. The prepared local CLI reports11.0.8. This is bootstrap evidence only; fresh complete hosted exact-head success remains required before merge and issue266 stays open through dependent-PR rollout.

## Cold Intel build budget and prerequisites

Run51525124710 proves that both JavaScript bootstraps, native lint and native tests pass (Mac34 plus the existing ignored child fixture; iPhone9). Both jobs then exceeded25 minutes during packaging. These are timed-out builds, not passing gates. Logs show cold Rust release compilation on Mac and an unsupported Intel Homebrew source build of XcodeGen2.49.1 on iPhone. No app test failed before cancellation.

Use a bounded45-minute budget for the complete existing Mac job families, with every host test, package, ARM64 architecture assertion and unsigned iPhone recipe-switching step retained. Cache only Cargo registry/git inputs and crate target outputs, excluding incremental directories, through the pinned official actions/cache v5 commit. Separate cache namespaces by OS, runner architecture, crate, Rust1.99.1, Xcode fingerprint and Cargo.lock. Tests and builds always execute on a cache hit. Do not cache credential/config files, app data, generated Apple recipes or note databases. The first uncached build still needs complete exact-head validation; a cache does not establish correctness.

Install the official [XcodeGen2.49.1 universal release](https://github.com/yonaskolb/XcodeGen/releases/tag/2.49.1) into RUNNER_TEMP, verify its published SHA256 and Intel architecture, assert its version and add its bin directory to PATH. The archive checksum and x86_64/arm64 slices were verified locally; the tool runs as2.49.1. Tauri CLI2.12.4's published cargo-mobile2 dependency checks the executable on PATH before invoking Homebrew, so this supplies the actual dependency without a fake command or skipped check. Install its libimobiledevice host prerequisite early through Homebrew with automatic updates/upgrades disabled, and verify idevicesyslog/pod/xcodegen presence. The runner image already declares CocoaPods; this setup queries no phone and installs no dependency into the user's system.

The [official cache action](https://github.com/actions/cache/tree/caa296126883cff596d87d8935842f9db880ef25), [pinned runner toolset](https://github.com/actions/runner-images/blob/macos-26/20261215.0952/images/macos/toolsets/toolset-26.json), XcodeGen release metadata and published cargo-mobile2 0.22.5 source informed this correction. This is the first correction for the newly observed cold-build/prerequisite limits after the approved bootstrap succeeded. Fresh all-four source gates remain mandatory; no failed/timed-out check is converted to success.

Local compatibility validation also builds the unsigned iPhone Simulator archive successfully with the pinned2.49.1 XcodeGen executable first on PATH. The universal archive has both Intel and ARM64 slices. This does not simulate the hosted Intel runner or establish its remaining package gates; it verifies the pinned generator against the current recipe without a system installation or phone action.

## Architecture-check command correction

The early iPhone gate at efda594 verified the archive checksum, then failed because the lipo arguments were ordered incorrectly: the input file must precede the verification command. Use the selected Xcode tool explicitly through xcrun and correct both the XcodeGen and additive ARM64-package command to input-first order. The exact single-architecture forms pass locally for the pinned universal tool's Intel/ARM64 slices and the built Mac app's ARM64 slice; a missing Intel slice in the Mac app refuses. A preliminary local multi-architecture invocation was invalid, so the final verification executes the same single-architecture form as CI. No architecture assertion is removed. The efda594 failure remains explicit; fresh complete hosted checks are required on the corrected source.

## Intel-hosted ARM64 Simulator selection

Run51530805757 passed web/core, Cloud artifact and the complete native Mac job, including the ARM64 cross-package assertion. The iPhone job passed its nine Rust tests, strict lint and ARM64 Rust release build, then Xcode selected both Simulator architectures and failed because the generated x86_64 Externals library does not exist. The helper deliberately compiles aarch64-apple-ios-sim only.

Before code: explicitly select ARCHS=arm64 and ONLY_ACTIVE_ARCH=NO for its unsigned Simulator archive and optional synthetic Simulator smoke invocation. Verify the produced app executable actually contains arm64 with the selected Xcode lipo. Keep the generic Simulator SDK destination, code-signing prohibition, Rust target, device recipe and rebuild gates. This makes the declared cross-build independent of the host architecture; it does not claim Intel Simulator execution or physical-device acceptance. Validate a fresh unsigned archive locally and require all four exact-head hosted gates again.

The first local archive links successfully with explicit ARM64 settings. Its new post-build assertion initially used the generated target name rather than the actual executable name; Info.plist identifies the executable as Synkies. Corrected that path and directly verified its arm64 slice. A complete helper rerun must also pass before source publication. This local Apple Silicon evidence does not replace the hosted Intel check.

The complete helper rerun passes with the corrected executable assertion (mac-ci-arm64-simulator-final.log). Syntax, formatting and whitespace checks also pass. Hosted all-four validation remains pending.

## Homebrew setting scope

HOMEBREW_NO_AUTO_UPDATE suppresses Brew's automatic metadata update, and HOMEBREW_NO_INSTALL_UPGRADE prevents upgrading an already installed requested formula during install. These flags do not freeze dependency resolution: the observed ephemeral Intel runner can install or upgrade required dependencies. The commands remain confined to that CI VM; no formula installation or system upgrade is performed on Sandip's Mac. This clarifies the earlier shorthand about disabled automatic upgrades without changing a job or its gates.
