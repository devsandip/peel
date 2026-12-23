# iPhone device installation and lifecycle verification

[Issue 242](https://github.com/devsandip/peel/issues/242) follows the [iPhone foundation PR248](https://github.com/devsandip/peel/pull/248) in [milestone 3](https://github.com/devsandip/peel/milestone/3). Sandip selected connected iPhone/Mac dogfood on 23 December 2026 and has an iPhone without paid Developer Program membership. The [Cloud dogfood plan](iphone-cloud-dogfood.md) remains the canonical overall sequence. PR248 must finish its review and actual-source/main checks before integration; this branch is a short dependent stack, not merged acceptance.

## Requirements and PR boundaries

SPEC FR-02/05/08/10/13/14, AC-02/08/15/16 and M0 iPhone viability require actual device typing/composition, durable persistence, native authentication callbacks and background/termination evidence. The first focused PR here prepares an unsigned actual-iPhone build and clear free Personal Team installation instructions. Later focused changes address runtime gaps found in keyboard/lifecycle checks; do not claim all issue 242 acceptance from a build script or simulator test.

## First implementation boundary

1. Reuse the pinned separate iPhone target, frontend and Rust SQLite source. Produce an unsigned device archive against the actual iPhoneOS SDK and aarch64-apple-ios Rust target. Keep Simulator and device libraries separate so a same-architecture Simulator library cannot be linked into a device app.
2. Regenerate the generator's ordinary Apple project before device archiving. Simulator builds intentionally use a separate generated recipe; do not reuse its prebuilt Simulator library or assume its project is a signing/distribution setup.
3. Keep all generated Xcode files, unsigned archives, provisioning files, teams and device identifiers private/ignored. Do not choose another person's/team's signing identity, export keys or enroll a paid account.
4. Personal-device installation waits for Sandip to connect/unlock/trust his own phone and prepare a free Personal Team in Xcode. Device discovery is metadata only; it is not permission to install on an unrelated paired device. Do not control the Mac's UI or retry the stopped native desktop probe.
5. Record the actual device build separately from signing/install, foreground/background, forced termination, composition input, VoiceOver and physical performance. Local remains independent and Cloud remains unavailable until its integration gates pass.

## Verification

- Reuse PR248's native nine-case storage checks, six browser IPC cases and actual Simulator save/terminate/relaunch test. After a dependency update, inspect the exact delta and rerun only checks affected by new code or unresolved failures.
- Build a real unsigned iPhoneOS archive and inspect its architecture/platform and bundled frontend. No Simulator archive may be presented as installable on a physical phone.
- On the explicitly selected owned device, start with synthetic notes. Verify exact text after save/put-away, background/foreground and termination/relaunch. Check composition and touch selection before recommending actual work.
- Never weaken original assertions/timeouts or treat an unavailable device/signing step as a test pass. Partial implementation leaves issue 242 open with exact remaining work.

## Evidence

Pre-code plan 09a2e02 preceded device-build changes. The requirement-linked first slice adds a separate dogfood configuration and unsigned device builder, with no credentials, team or device identifiers in source.

The actual iPhoneOS archive completed successfully using the ordinary Tauri CLI device path and pinned Rust dependencies. The builder verified the resulting app is arm64 with Mach-O platform iOS, separately identified as app.synkies.iphone.dogfood. This is an unsigned archive; signing, installation and physical note/lifecycle acceptance are not inferred. TypeScript and formatting checks pass. Hosted checks on the exact new source remain required.

Sandip connected his phone and confirmed his Personal Team setup. The newly connected wired phone initially required normal pairing; that succeeded. Its current metadata identifies an iPhone Air/iOS 27.2.1 with Developer Mode disabled. No install was attempted. The required manual enable/restart/confirm/unlock step is pending; no OS security setting is changed by the agent. A unique valid Apple Development identity was matched through public certificate metadata, without exporting a private key. Team/device metadata and signing recipes stay ignored and private. No paid enrollment, other app uninstall or existing notes access occurred.

Issue 242 remains open for actual signing/install, physical editing/composition, background/termination, VoiceOver/text scaling and measured device evidence. A first unsigned archive is preparation for those checks, not completion of the issue or connected dogfood.
