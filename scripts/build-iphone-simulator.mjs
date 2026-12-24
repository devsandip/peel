import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { preserveGeneratedIphoneRecipe } from "./prepare-iphone-project.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const app = join(root, "apps/iphone");
const native = join(app, "src-tauri");
const apple = join(native, "gen/apple");
const env = {
  ...process.env,
  HOMEBREW_NO_AUTO_UPDATE: "1",
  HOMEBREW_NO_INSTALL_CLEANUP: "1",
};
function run(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, env, stdio: "inherit" });
  if (result.error || result.status !== 0)
    throw new Error(`iPhone simulator step failed: ${command}`);
}

// Build against the real installed Simulator SDK. The Tauri archive command
// additionally demands an exactly matching runtime, even when Xcode can build
// for the installed older runtimes. No SDK/runtime metadata is altered here.
run("xcrun", ["--sdk", "iphonesimulator", "--show-sdk-path"]);
run("pnpm", ["--filter", "@peel/iphone", "build"]);
// A preceding Dogfood device build may have generated a different identity.
// Regenerate the default Simulator recipe before deriving its build phases.
preserveGeneratedIphoneRecipe(apple);
run("pnpm", ["--filter", "@peel/iphone", "ios:init", "--skip-targets-install"]);
run("cargo", [
  "build",
  "--locked",
  "--manifest-path",
  join(native, "Cargo.toml"),
  "--target-dir",
  join(native, "target"),
  "--target",
  "aarch64-apple-ios-sim",
  "--release",
  "--features",
  "tauri/custom-protocol",
]);
const library = join(
  native,
  "target/aarch64-apple-ios-sim/release/libsynkies_iphone_lib.a",
);
const external = join(apple, "Externals/arm64/release");
mkdirSync(external, { recursive: true });
copyFileSync(library, join(external, "libapp.a"));

// The Rust library above has just been built from this checkout. Replace only
// the generated build phase that normally connects to a running Tauri CLI.
// Keep the generator's original recipe for ordinary Tauri/Xcode development.
const original = join(apple, "project.yml");
const lines = readFileSync(original, "utf8").split("\n");
let skipping = false;
let removed = 0;
const result = [];
for (const line of lines) {
  if (line === "    preBuildScripts:") {
    skipping = true;
    removed++;
    continue;
  }
  if (skipping && line.trim() && !line.startsWith("      ")) skipping = false;
  if (!skipping) result.push(line);
}
if (removed !== 1) throw new Error("Unexpected generated iPhone build phases");
const spec = join(apple, "project.simulator.yml");
writeFileSync(spec, result.join("\n"));
run("xcodegen", ["generate", "--spec", spec], apple);
run("xcodebuild", [
  "-project",
  join(apple, "synkies-iphone.xcodeproj"),
  "-scheme",
  "synkies-iphone_iOS",
  "-configuration",
  "release",
  "-sdk",
  "iphonesimulator",
  "-destination",
  "generic/platform=iOS Simulator",
  "-derivedDataPath",
  join(apple, "build/simulator"),
  "CODE_SIGNING_ALLOWED=NO",
  // Match the Rust target above even when Xcode runs on an Intel host.
  "ARCHS=arm64",
  "ONLY_ACTIVE_ARCH=NO",
  "build",
]);
const bundle = join(
  apple,
  "build/simulator/Build/Products/release-iphonesimulator/Synkies.app",
);
if (!existsSync(bundle))
  throw new Error("iPhone Simulator app bundle was not produced");
run("xcrun", ["lipo", join(bundle, "Synkies"), "-verify_arch", "arm64"]);
console.log(
  JSON.stringify({
    simulatorApp: bundle,
    signed: false,
    physicalDeviceAccepted: false,
  }),
);
if (process.argv.includes("--smoke-test")) {
  const device = process.env.SYNKIES_IPHONE_SIMULATOR;
  if (!device || !/^[A-F0-9-]{36}$/i.test(device))
    throw new Error(
      "Set SYNKIES_IPHONE_SIMULATOR to an explicitly owned synthetic simulator UUID",
    );
  const testSpec = join(apple, "project.smoke.yml");
  const testTarget = `
  SynkiesSmoke:
    type: bundle.ui-testing
    platform: iOS
    sources:
      - path: ../../../tests/ios
    settings:
      base:
        PRODUCT_BUNDLE_IDENTIFIER: app.synkies.iphone.smoke
        GENERATE_INFOPLIST_FILE: true
        TEST_TARGET_NAME: synkies-iphone_iOS
    dependencies:
      - target: synkies-iphone_iOS
    scheme:
      testTargets:
        - SynkiesSmoke
`;
  writeFileSync(testSpec, result.join("\n") + testTarget);
  run("xcodegen", ["generate", "--spec", testSpec], apple);
  run("xcodebuild", [
    "-project",
    join(apple, "synkies-iphone.xcodeproj"),
    "-scheme",
    "SynkiesSmoke",
    "-configuration",
    "release",
    "-destination",
    `platform=iOS Simulator,id=${device}`,
    "-derivedDataPath",
    join(apple, "build/simulator"),
    "CODE_SIGNING_ALLOWED=NO",
    "ARCHS=arm64",
    "ONLY_ACTIVE_ARCH=NO",
    "test",
  ]);
}
