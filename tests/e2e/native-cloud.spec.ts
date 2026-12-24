import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { startCloudUploadServer } from "../fixtures/cloud-upload-server";
import {
  syntheticAccessToken,
  syntheticPublicJwks,
} from "../fixtures/cloud-auth";
import { cloudScope } from "../fixtures/cloud-durable-contract";
import type {} from "../fixtures/native-cloud";
let server: Awaited<ReturnType<typeof startCloudUploadServer>>;
const errors: string[] = [];
test.beforeEach(async ({ page, baseURL }) => {
  server = await startCloudUploadServer(
    new URL(baseURL!).origin,
    undefined,
    true,
  );
  errors.length = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.exposeFunction("syntheticNativeTokens", async (nonce: string) => ({
    token_type: "Bearer",
    refresh_token: "r2",
    access_token: syntheticAccessToken(cloudScope.ownerSubject),
    id_token: syntheticAccessToken(cloudScope.ownerSubject, {
      token_use: "id",
      client_id: undefined,
      scope: undefined,
      aud: "syntheticNative",
      nonce,
    }),
  }));
  await page.addInitScript(
    (c) =>
      Reflect.set(window, "nativeCloudConfig", {
        ...c,
        jwks: JSON.parse(c.jwks),
      }),
    {
      api: server.api,
      token: server.token,
      scope: cloudScope,
      jwks: JSON.stringify(syntheticPublicJwks()),
    },
  );
  await page.goto(
    `/@fs${resolve("tests/fixtures/native-cloud.html")}?db=peel-m0-cloud-native-wiring-${randomUUID()}`,
  );
  await page.waitForFunction(() => !!window.nativeCloudFixture);
});
test.afterEach(async ({ page }) => {
  server.release();
  if (!page.isClosed()) {
    await page.evaluate(() => window.nativeCloudFixture.destroy());
    expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
  }
  await server.close();
  expect(errors).toEqual([]);
});
test("verifies sign-in and prepares the account without opening a Local DB, uploading notes or selecting Cloud storage", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "Sign in to Cloud", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Local storage is still selected",
  );
  expect(server.control.committed).toBe(0);
  expect(server.control.downloaded).toBe(0);
  expect(
    await page.evaluate(async () =>
      (await indexedDB.databases()).some((x) => x.name === "peel-local-v1"),
    ),
  ).toBe(false);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Sign in to prepare");
});
test("wires native session owners/downloads to the editor and retains Pending through Put away under a held reply", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Sign in to Cloud", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Open synthetic Cloud workspace" })
    .click();
  const library = page.getByRole("region", { name: "Cached Cloud library" });
  await expect(library).toBeVisible();
  await expect.poll(() => server.control.downloaded).toBeGreaterThan(0);
  server.control.hold = true;
  await library.getByRole("button", { name: "New note", exact: true }).click();
  const editor = page.locator(".cm-content");
  await editor.fill("Synthetic native UI draft");
  await expect.poll(() => server.control.committed).toBe(1);
  await page.getByRole("button", { name: "Put away note" }).click();
  await expect(library).toContainText("Synthetic native UI draft");
  await expect(library).toContainText("Pending upload");
  server.release();
  await expect(library).toContainText("Saved in Cloud");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.evaluate(() => window.nativeCloudFixture.signOut());
  await expect(library).toHaveCount(0);
  await expect(
    page.getByText("Cloud library unavailable.", { exact: false }),
  ).toBeVisible();
});
test("canceling an uncooperative native browser cannot prepare a late account", async ({
  page,
}) => {
  await page.evaluate(() => window.nativeCloudFixture.holdBrowser());
  await page
    .getByRole("button", { name: "Sign in to Cloud", exact: true })
    .click();
  await page.waitForFunction(() => window.nativeCloudFixture.browserEntered());
  await page.getByRole("button", { name: "Cancel sign-in" }).click();
  await page.evaluate(() => window.nativeCloudFixture.releaseBrowser());
  await expect(page.getByRole("status")).toContainText("Sign in to prepare");
  await expect(
    page.getByRole("button", { name: "Open synthetic Cloud workspace" }),
  ).toHaveCount(0);
  expect(server.control.committed).toBe(0);
  expect(server.control.downloaded).toBe(0);
});

test("credential expiry keeps cached Pending editing and the explicit sign-out action available", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "Sign in to Cloud", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Open synthetic Cloud workspace" })
    .click();
  const library = page.getByRole("region", { name: "Cached Cloud library" });
  await expect(library).toBeVisible();
  await expect.poll(() => server.control.downloaded).toBeGreaterThan(0);
  await page.waitForFunction(
    () => window.nativeCloudFixture.downloadKind() === "complete",
  );
  const downloaded = server.control.downloaded;
  await page.evaluate(() => window.nativeCloudFixture.expireCredentials());
  await expect(
    page.getByText("Sign in again to access Cloud.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeVisible();
  await library.getByRole("button", { name: "New note", exact: true }).click();
  await page.locator(".cm-content").fill("Synthetic offline cached editing");
  await page.getByRole("button", { name: "Put away note" }).click();
  await expect(library).toContainText("Synthetic offline cached editing");
  await expect(library).toContainText("Pending upload");
  expect(server.control.committed).toBe(0);
  expect(server.control.downloaded).toBe(downloaded);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(library).toHaveCount(0);
});

test("asynchronous logout waits for acknowledgement and exposes an explicit retry after refusal", async ({
  page,
}) => {
  const account = page.getByRole("region", { name: "Cloud account" });
  await account
    .getByRole("button", { name: "Sign in to Cloud", exact: true })
    .click();
  await expect(account.getByRole("status")).toContainText(
    "Local storage is still selected",
  );
  await page.evaluate(() => window.nativeCloudFixture.holdSignOut(true));
  await account.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(account.getByRole("status")).toHaveText("Signing out…");
  await expect(
    account.getByRole("button", { name: "Signing out…", exact: true }),
  ).toBeDisabled();
  await expect(
    account.getByRole("button", { name: "Sign in to Cloud", exact: true }),
  ).toBeDisabled();
  await page.evaluate(() => window.nativeCloudFixture.releaseSignOut());
  await expect(account.getByRole("alert")).toHaveText(
    "Could not finish signing out. Retry.",
  );
  await expect(
    account.getByRole("button", { name: "Sign in to Cloud", exact: true }),
  ).toBeDisabled();
  await page.evaluate(() => window.nativeCloudFixture.holdSignOut(false));
  await account
    .getByRole("button", { name: "Retry sign out", exact: true })
    .click();
  await expect(account.getByRole("status")).toHaveText("Signing out…");
  await page.evaluate(() => window.nativeCloudFixture.releaseSignOut());
  await expect(account.getByRole("status")).toContainText("Sign in to prepare");
  await expect(account.getByRole("alert")).toHaveCount(0);
  await expect(
    account.getByRole("button", { name: "Sign in to Cloud", exact: true }),
  ).toBeEnabled();
  expect(server.control.committed).toBe(0);
});

test("restoring keeps sign-in disabled and provides an explicit cancellation action", async ({
  page,
}) => {
  const account = page.getByRole("region", { name: "Cloud account" });
  await page.evaluate(() => window.nativeCloudFixture.startRestore());
  await expect(account.getByRole("status")).toHaveText(
    "Restoring your Cloud account…",
  );
  await expect(
    account.getByRole("button", { name: "Sign in to Cloud", exact: true }),
  ).toBeDisabled();
  await account
    .getByRole("button", { name: "Cancel sign-in", exact: true })
    .click();
  await expect(account.getByRole("status")).toContainText("Sign in to prepare");
  await expect(
    account.getByRole("button", { name: "Sign in to Cloud", exact: true }),
  ).toBeEnabled();
  expect(server.control.committed).toBe(0);
  expect(server.control.downloaded).toBe(0);
});

test("actual browser restore stays unprepared until rotated credential acknowledgement and durably signs out", async ({
  page,
}) => {
  await page.evaluate(() => window.nativeCloudFixture.destroy());
  await page.goto(
    `/@fs${resolve("tests/fixtures/native-cloud.html")}?db=peel-m0-cloud-native-wiring-${randomUUID()}&restore=1`,
  );
  await page.waitForFunction(() => !!window.nativeCloudFixture);
  const account = page.getByRole("region", { name: "Cloud account" });
  await page.evaluate(() => window.nativeCloudFixture.startRealRestore());
  await expect(account.getByRole("status")).toHaveText(
    "Restoring your Cloud account…",
  );
  await page.waitForFunction(() => window.nativeCloudFixture.heldActive());
  expect(
    await page.evaluate(() => window.nativeCloudFixture.credentialPhase()),
  ).toBe("pending");
  await expect(
    account.getByRole("button", { name: "Sign in to Cloud", exact: true }),
  ).toBeDisabled();
  await page.evaluate(() => window.nativeCloudFixture.releaseActive());
  await expect(account.getByRole("status")).toHaveText("Signed in to Cloud.");
  expect(
    await page.evaluate(() => window.nativeCloudFixture.credentialRotated()),
  ).toBe(true);
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
  await account.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(account.getByRole("status")).toContainText("Sign in to prepare");
  expect(
    await page.evaluate(() => window.nativeCloudFixture.credentialPhase()),
  ).toBe("signed-out");
  expect(server.control.committed).toBe(0);
  expect(server.control.downloaded).toBe(0);
});

async function openRuntime(page: import("@playwright/test").Page, flags = "") {
  await page.evaluate(() => window.nativeCloudFixture.destroy());
  await page.goto(
    `/@fs${resolve("tests/fixtures/native-cloud.html")}?db=peel-m0-cloud-native-wiring-${randomUUID()}&runtime=1${flags}`,
  );
  await page.waitForFunction(() => !!window.nativeCloudFixture);
}
test("unconfigured native runtime leaves Local usable with only one public capability read", async ({
  page,
}) => {
  await openRuntime(page, "&cap=absent");
  await page.getByRole("button", { name: "Local fixture action" }).click();
  await expect(
    page.getByText("Local fixture count: 1", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => window.nativeCloudFixture.runtimeCommands()),
  ).toEqual(["native_cloud_capability"]);
  await expect(page.getByRole("region", { name: "Cloud account" })).toHaveCount(
    0,
  );
});
test("capability failure stays generic and never blocks Local content or reads credentials", async ({
  page,
}) => {
  await openRuntime(page, "&cap=error");
  await expect(page.getByRole("status")).toHaveText(
    "Cloud account is unavailable. Your Local notes remain available.",
  );
  await page.getByRole("button", { name: "Local fixture action" }).click();
  await expect(
    page.getByText("Local fixture count: 1", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => window.nativeCloudFixture.runtimeCommands()),
  ).toEqual(["native_cloud_capability"]);
});
test("a late capability after unmount cannot read credentials, restore or show an account", async ({
  page,
}) => {
  await openRuntime(page, "&cap=held");
  await page.waitForFunction(() => window.nativeCloudFixture.metadataHeld());
  await page.getByRole("button", { name: "Local fixture action" }).click();
  await expect(
    page.getByText("Local fixture count: 1", { exact: true }),
  ).toBeVisible();
  await page.evaluate(() => window.nativeCloudFixture.unmountRuntime());
  await expect(
    page.getByText("Runtime fixture removed", { exact: true }),
  ).toBeVisible();
  await page.evaluate(() => window.nativeCloudFixture.releaseMetadata());
  await page.waitForFunction(() => !window.nativeCloudFixture.metadataHeld());
  expect(
    await page.evaluate(() => window.nativeCloudFixture.runtimeCommands()),
  ).toEqual(["native_cloud_capability"]);
  await expect(page.getByRole("region", { name: "Cloud account" })).toHaveCount(
    0,
  );
});
test("configured runtime wires native interactive login and account preparation without tier activation", async ({
  page,
}) => {
  await openRuntime(page);
  const account = page.getByRole("region", { name: "Cloud account" });
  await account
    .getByRole("button", { name: "Sign in to Cloud", exact: true })
    .click();
  await expect(account.getByRole("status")).toContainText(
    "Local storage is still selected",
  );
  expect(
    await page.evaluate(() => window.nativeCloudFixture.credentialPhase()),
  ).toBe("active");
  const commands = await page.evaluate(() =>
    window.nativeCloudFixture.runtimeCommands(),
  );
  expect(commands).toContain("native_cloud_begin_authorize");
  expect(commands).toContain("native_cloud_begin_http");
  expect(commands).not.toContain("commit_cloud_draft");
  expect(server.control.committed).toBe(0);
  expect(server.control.downloaded).toBe(0);
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
  await account.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(account.getByRole("status")).toContainText("Sign in to prepare");
  expect(
    await page.evaluate(() => window.nativeCloudFixture.credentialPhase()),
  ).toBe("signed-out");
});
test("configured startup restores through native HTTP only after retained credential acknowledgement while Local stays usable", async ({
  page,
}) => {
  await openRuntime(page, "&restore=1");
  const account = page.getByRole("region", { name: "Cloud account" });
  await page.waitForFunction(() => window.nativeCloudFixture.heldActive());
  await expect(account.getByRole("status")).toHaveText(
    "Restoring your Cloud account…",
  );
  await page.getByRole("button", { name: "Local fixture action" }).click();
  await expect(
    page.getByText("Local fixture count: 1", { exact: true }),
  ).toBeVisible();
  await page.evaluate(() => window.nativeCloudFixture.releaseActive());
  await expect(account.getByRole("status")).toHaveText("Signed in to Cloud.");
  expect(
    await page.evaluate(() => window.nativeCloudFixture.credentialRotated()),
  ).toBe(true);
  const commands = await page.evaluate(() =>
    window.nativeCloudFixture.runtimeCommands(),
  );
  expect(commands).toContain("native_cloud_begin_http");
  expect(commands).not.toContain("native_cloud_begin_authorize");
  expect(server.control.committed).toBe(0);
  expect(server.control.downloaded).toBe(0);
});

test("an uncooperative loader's late runtime is disposed without restoring after unmount", async ({
  page,
}) => {
  await openRuntime(page, "&cap=late-runtime");
  await page.waitForFunction(() => window.nativeCloudFixture.metadataHeld());
  await page.evaluate(() => window.nativeCloudFixture.unmountRuntime());
  await expect(
    page.getByText("Runtime fixture removed", { exact: true }),
  ).toBeVisible();
  await page.evaluate(() => window.nativeCloudFixture.releaseMetadata());
  await page.waitForFunction(
    () => window.nativeCloudFixture.runtimeDisposals() === 1,
  );
  expect(
    await page.evaluate(() => window.nativeCloudFixture.runtimeCommands()),
  ).toEqual(["native_cloud_capability"]);
  await expect(page.getByRole("region", { name: "Cloud account" })).toHaveCount(
    0,
  );
});
