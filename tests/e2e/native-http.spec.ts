import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type {} from "../fixtures/native-http";
test("native adapter preserves browser Response metadata and UTF8 through synthetic IPC", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`/@fs${resolve("tests/fixtures/native-http.html")}`);
  await page.waitForFunction(() => !!window.nativeHTTPFixture);
  const result = await page.evaluate(() => window.nativeHTTPFixture.run());
  expect(result).toEqual({
    url: "https://api.synthetic.invalid/v1/library-context",
    status: 200,
    redirected: false,
    text: "synthetic café\nline",
    commands: expect.arrayContaining([
      "native_cloud_begin_http",
      "native_cloud_finish_http",
      "native_cloud_cancel_http",
    ]),
  });
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
});
