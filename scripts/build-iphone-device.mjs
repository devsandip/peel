import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { preserveGeneratedIphoneRecipe } from "./prepare-iphone-project.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const native = join(root, "apps/iphone/src-tauri");
const config = join(native, "tauri.dogfood.conf.json");
const env = {
  ...process.env,
  HOMEBREW_NO_AUTO_UPDATE: "1",
  HOMEBREW_NO_INSTALL_CLEANUP: "1",
};
function run(command, args, cwd = root, capture = false) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: "utf8",
    stdio: capture ? "pipe" : "inherit",
  });
  if (result.error || result.status !== 0)
    throw new Error(`iPhone device step failed: ${command}`);
  return result.stdout?.trim();
}

run("xcrun", ["--sdk", "iphoneos", "--show-sdk-path"]);
// Restore the ordinary generated Rust build phase before archiving for device.
// It builds the device target, rather than reusing the Simulator's arm64 library.
preserveGeneratedIphoneRecipe(join(native, "gen/apple"));
run("pnpm", [
  "--filter",
  "@peel/iphone",
  "ios:init",
  "--skip-targets-install",
  "--config",
  config,
]);
run(
  "pnpm",
  [
    "exec",
    "tauri",
    "ios",
    "build",
    "--target",
    "aarch64",
    "--no-sign",
    "--archive-only",
    "--ci",
    "--config",
    config,
  ],
  join(root, "apps/iphone"),
);
const folders = [];
function findArchives(directory) {
  if (!existsSync(directory)) return;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const path = join(directory, entry.name);
    if (entry.name.endsWith(".xcarchive")) folders.push(path);
    else findArchives(path);
  }
}
findArchives(join(native, "gen/apple/build"));
const matches = [];
for (const archive of folders) {
  const applications = join(archive, "Products/Applications");
  if (!existsSync(applications)) continue;
  for (const entry of readdirSync(applications, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.endsWith(".app")) continue;
    const app = join(applications, entry.name);
    const identifier = run(
      "/usr/libexec/PlistBuddy",
      ["-c", "Print:CFBundleIdentifier", join(app, "Info.plist")],
      root,
      true,
    );
    if (identifier !== "app.synkies.iphone.dogfood") continue;
    const binaryName = run(
      "/usr/libexec/PlistBuddy",
      ["-c", "Print:CFBundleExecutable", join(app, "Info.plist")],
      root,
      true,
    );
    const binary = join(app, binaryName);
    const architectures = run("lipo", ["-archs", binary], root, true);
    const platform = run("xcrun", ["vtool", "-show-build", binary], root, true);
    if (architectures !== "arm64" || !/\bplatform IOS\b/.test(platform))
      throw new Error("Archive is not a native arm64 iPhoneOS app");
    matches.push({
      archive,
      app,
      identifier,
      platform: "iPhoneOS",
      architecture: "arm64",
      signed: false,
      physicalDeviceAccepted: false,
    });
  }
}
if (matches.length !== 1)
  throw new Error("Expected one separately identified iPhone dogfood archive");
console.log(JSON.stringify(matches[0]));
