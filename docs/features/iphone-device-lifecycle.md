# iPhone device installation and lifecycle verification

[Issue 242](https://github.com/devsandip/peel/issues/242) follows the [iPhone foundation PR248](https://github.com/devsandip/peel/pull/248) in [milestone 3](https://github.com/devsandip/peel/milestone/3). Sandip selected connected iPhone/Mac dogfood on 23 December 2026 and has an iPhone without paid Developer Program membership. The [Cloud dogfood plan](iphone-cloud-dogfood.md) remains the canonical overall sequence. PR248 merged at 61d255c after all four corrected-source checks passed. Its separate actual-main verification is pending a provider-capacity retry for the Mac jobs. This follow-up remains a focused device-build slice, not complete lifecycle acceptance.

## Requirements and PR boundaries

SPEC FR-02/05/08/10/13/14, AC-02/08/15/16 and M0 iPhone viability require actual device typing/composition, durable persistence, native authentication callbacks and background/termination evidence. The first focused PR here prepares an unsigned actual-iPhone build and clear free Personal Team installation instructions. Later focused changes address runtime gaps found in keyboard/lifecycle checks; do not claim all issue 242 acceptance from a build script or simulator test.

## First implementation boundary

1. Reuse the pinned separate iPhone target, frontend and Rust SQLite source. Produce an unsigned device archive against the actual iPhoneOS SDK and aarch64-apple-ios Rust target. Keep Simulator and device libraries separate so a same-architecture Simulator library cannot be linked into a device app.
2. Regenerate the generator's ordinary Apple project before device archiving. Simulator builds intentionally use a separate generated recipe; do not reuse its prebuilt Simulator library or assume its project is a signing/distribution setup.
3. Keep all generated Xcode files, unsigned archives, provisioning files, teams and device identifiers private/ignored. Do not choose another person's/team's signing identity, export keys or enroll a paid account.
4. Personal-device installation waits for Sandip to connect/unlock/trust his own phone and prepare a free Personal Team in Xcode. Device discovery is metadata only; it is not permission to install on an unrelated paired device. Do not control the Mac's UI or retry the stopped native desktop probe.
5. Record the actual device build separately from signing/install, foreground/background, forced termination, composition input, VoiceOver and physical performance. Local remains independent and Cloud remains unavailable until its integration gates pass.
6. Treat generated Apple recipes as target-specific state. Verify device → Simulator → device builds in the same checkout. The Simulator builder must regenerate the default application recipe; the device builder must regenerate the separate Dogfood recipe. Neither may reuse the previous target’s bundle configuration or static library.

## Verification

- Reuse PR248's native nine-case storage checks, six browser IPC cases and actual Simulator save/terminate/relaunch test. After a dependency update, inspect the exact delta and rerun only checks affected by new code or unresolved failures.
- Build a real unsigned iPhoneOS archive and inspect its architecture/platform and bundled frontend. No Simulator archive may be presented as installable on a physical phone.
- On the explicitly selected owned device, start with synthetic notes. Verify exact text after save/put-away, background/foreground and termination/relaunch. Check composition and touch selection before recommending actual work.
- Never weaken original assertions/timeouts or treat an unavailable device/signing step as a test pass. Partial implementation leaves issue 242 open with exact remaining work.

## Evidence

Pre-code plan 09a2e02 preceded device-build changes. The requirement-linked first slice adds a separate dogfood configuration and unsigned device builder, with no credentials, team or device identifiers in source.

The actual iPhoneOS archive completed successfully using the ordinary Tauri CLI device path and pinned Rust dependencies. The builder verified the resulting app is arm64 with Mach-O platform iOS, separately identified as app.synkies.iphone.dogfood. This is an unsigned archive; signing, installation and physical note/lifecycle acceptance are not inferred. TypeScript and formatting checks pass. Hosted checks on the exact new source remain required.

Sandip connected his phone and confirmed his Personal Team setup. The newly connected wired phone initially required normal pairing; that succeeded. It is an iPhone Air/iOS 27.2.1. Sandip manually enabled Developer Mode and confirmed the restart/unlock step. A unique valid Apple Development identity was matched through public certificate metadata, without exporting a private key. Team/device metadata and signing recipes stay ignored and private. No paid enrollment, other app uninstall or existing notes access occurred.

The bounded personal-device signing build succeeded. Signature verification passed, and the development profile matched both the selected team and the selected device; it expires on 30 December 2026. The separately identified Dogfood app was not already installed, and installation succeeded without replacing another app/data container. The first launch was correctly refused by iOS because the developer profile was not yet manually trusted. No signature/entitlement validation was bypassed or certificate regenerated to avoid that consent. After the documented user trust step, Sandip explicitly confirmed that the app opens, saves a synthetic test note and reopens its exact text after Put away. This is user-reported physical-device evidence for that one flow, separate from the automated Simulator process-termination/relaunch test.

Sandip then explicitly confirmed a second physical-device flow: after Saved on this device, background the app, close it from the app switcher and reopen it; the exact synthetic note survives. This is one user-reported acknowledged-save termination/recovery case, not automated physical testing, a 100-cycle stress run, interruption of unacknowledged typing, IME/VoiceOver acceptance or a performance measurement.

An initial operator parser expected a nested device object; the current devicectl result exposes the device fields directly. That failed before signing/install and was corrected against the actual documented result shape. The subsequent signed build, signature/profile checks and install succeeded. The installation itself was not repeated after the trust refusal; the user completed the OS trust step.

Issue 242 remains open for broader physical editing/composition, interruption of pending writes, VoiceOver/text scaling and measured device evidence. Basic signing/install and the two user-confirmed save/recovery flows are complete, but do not establish the rest of the issue or connected dogfood. Cloud remains unavailable and the phone's notes remain independent Local notes.

## Build-target switching correction

Review found an actual generated-state failure after a Dogfood device build: the original Simulator builder reused the Dogfood recipe. Xcode reported a successful build, but the command correctly refused the missing default Synkies.app bundle. Simply rerunning Tauri initialization did not correct it because Tauri preserves an existing project.yml. Both failing results remain in ignored operator logs.

The corrected builders move the existing generated recipe into a unique ignored backup directory before initialization. The generator then creates the requested default Simulator or separate Dogfood recipe. No user note container, signing key or physical installation is touched. The actual device → Simulator build now passes, with the default app.synkies.iphone bundle and iOS Simulator platform verified. The following Simulator → unsigned device build also passes, restoring app.synkies.iphone.dogfood and verifying arm64/iPhoneOS output. Formatting and JavaScript syntax checks pass. CI adds a clean Simulator rebuild after the device archive to exercise the same transition without an old Simulator bundle masking a wrong result. No original assertion or timeout is weakened. Fresh exact-head hosted checks are still required.
