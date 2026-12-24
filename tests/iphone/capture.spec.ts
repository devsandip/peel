import { test, expect } from "@playwright/test";
import { installPhoneFixture } from "./native-fixture";

type Fixture = {
  failSaves: boolean;
  failLists: boolean;
  holdSave: boolean;
  releaseSave: () => void;
  calls: string[];
};
test.beforeEach(async ({ page }) => {
  await page.addInitScript(installPhoneFixture);
});

test("phone capture preserves source through close, reload and indexed search", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await page.getByRole("button", { name: "Markdown", exact: true }).click();
  const source =
    "# Synthetic phone capture\n- [ ] Keep **this** ##work\nUnicode: café 日本語";
  await page.locator(".cm-content").fill(source);
  await expect(page.getByRole("status")).toHaveText("Saved on this device");
  await page.getByRole("button", { name: "Save and close note" }).click();
  await page.reload();
  await page.getByRole("searchbox").fill("##work");
  await page.getByRole("button", { name: /Synthetic phone capture/ }).click();
  await page.getByRole("button", { name: "Markdown", exact: true }).click();
  await expect(page.locator(".cm-content")).toHaveText(source, {
    useInnerText: true,
  });
  expect(
    await page.evaluate(() =>
      (Reflect.get(window, "iphoneFixture") as Fixture).calls.some((command) =>
        /open_note|new_note|shortcut|placement/.test(command),
      ),
    ),
  ).toBe(false);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("held native save prevents closing and failed writes retain the latest draft for retry", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await page.evaluate(() => {
    const state = Reflect.get(window, "iphoneFixture") as Fixture;
    state.holdSave = true;
  });
  await page
    .locator(".cm-content")
    .fill("Synthetic latest unacknowledged phone text");
  await expect(page.getByRole("status")).toHaveText("Saving");
  await page.getByRole("button", { name: "Save and close note" }).click();
  await expect(
    page.getByRole("button", { name: "Save and close note" }),
  ).toBeDisabled();
  await expect(page.locator(".cm-content")).toHaveAttribute(
    "contenteditable",
    "false",
  );
  await page.evaluate(() => {
    const state = Reflect.get(window, "iphoneFixture") as Fixture;
    state.failSaves = true;
    state.holdSave = false;
    state.releaseSave();
  });
  await expect(page.getByRole("alert")).toContainText(
    "Could not save on this iPhone",
  );
  await expect(page.locator(".cm-content")).toHaveText(
    "Synthetic latest unacknowledged phone text",
  );
  await expect(page.getByRole("status")).toHaveText("Could not save");
  await page.evaluate(() => {
    (Reflect.get(window, "iphoneFixture") as Fixture).failSaves = false;
  });
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Saved on this device");
  await page.getByRole("button", { name: "Save and close note" }).click();
  await expect(
    page.getByRole("button", {
      name: /Synthetic latest unacknowledged phone text/,
    }),
  ).toBeVisible();
});

test("putting away an untouched empty phone draft removes only that draft", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await page.getByRole("button", { name: "Save and close note" }).click();
  await expect(page.getByText("Your notes will appear here.")).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("synthetic-iphone-notes") || "[]")
          .length,
    ),
  ).toBe(0);
});

test("archive freezes typing before a held commit and preserves the latest source", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await page.evaluate(() => {
    (Reflect.get(window, "iphoneFixture") as Fixture).holdSave = true;
  });
  await page.locator(".cm-content").fill("Synthetic held archive source");
  await expect(page.getByRole("status")).toHaveText("Saving");
  await page.getByRole("button", { name: "Actions", exact: true }).click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.locator(".cm-content")).toHaveAttribute(
    "contenteditable",
    "false",
  );
  await page.evaluate(() => {
    const state = Reflect.get(window, "iphoneFixture") as Fixture;
    state.holdSave = false;
    state.releaseSave();
  });
  await page
    .getByRole("navigation", { name: "Collections" })
    .getByRole("button", { name: "Archive", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: /Synthetic held archive source/ }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Collections" })
    .getByRole("button", { name: "Notes", exact: true })
    .click();
  await page.getByRole("searchbox").fill("held archive");
  await expect(
    page.getByRole("button", { name: /Synthetic held archive source/ }),
  ).toBeVisible();
});

test("unavailable native storage remains visible and retries the same native boundary", async ({
  page,
}) => {
  await page.addInitScript(() => {
    (Reflect.get(window, "iphoneFixture") as Fixture).failLists = true;
  });
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText(
    "Synthetic native storage unavailable",
  );
  await expect(page.getByText("Your notes will appear here.")).toHaveCount(0);
  await page.evaluate(() => {
    (Reflect.get(window, "iphoneFixture") as Fixture).failLists = false;
  });
  await page.getByRole("button", { name: "Retry opening notes" }).click();
  await expect(page.getByText("Your notes will appear here.")).toBeVisible();
  expect(
    await page.evaluate(() =>
      (Reflect.get(window, "iphoneFixture") as Fixture).calls.includes(
        "retry_open_notes",
      ),
    ),
  ).toBe(true);
});

test("a refused archive can retry the actual action without discarding saved text", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await page.locator(".cm-content").fill("Synthetic archive action retry");
  await expect(page.getByRole("status")).toHaveText("Saved on this device");
  await page.evaluate(() => {
    (Reflect.get(window, "iphoneFixture") as Fixture).failSaves = true;
  });
  await page.getByRole("button", { name: "Actions", exact: true }).click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Could not complete this action",
  );
  await expect(page.locator(".cm-content")).toHaveText(
    "Synthetic archive action retry",
  );
  await page.evaluate(() => {
    (Reflect.get(window, "iphoneFixture") as Fixture).failSaves = false;
  });
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Collections" })
    .getByRole("button", { name: "Archive", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: /Synthetic archive action retry/ }),
  ).toBeVisible();
});

test("unconfigured phone startup reads only public Cloud capability and keeps Local available", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "New note", exact: true }),
  ).toBeEnabled();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (Reflect.get(window, "iphoneFixture") as Fixture).calls.filter(
          (command) => command.includes("cloud"),
        ),
      ),
    )
    .toEqual(["native_cloud_capability"]);
  await expect(page.getByRole("region", { name: "Cloud account" })).toHaveCount(
    0,
  );
  await expect(
    page.getByText("Cloud account is unavailable.", { exact: false }),
  ).toHaveCount(0);
});
