import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import {
  syntheticAccessToken,
  syntheticCognito,
  syntheticPublicJwks,
} from "../fixtures/cloud-auth";
import type {} from "../fixtures/native-refresh-exchange";
test("verifies a rotated refresh response in browser Web Crypto and refuses a foreign owner", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(
    `/@fs${resolve("tests/fixtures/native-refresh-exchange.html")}`,
  );
  await page.waitForFunction(() => !!window.nativeRefreshFixture);
  const owner = "synthetic-browser-owner";
  const config = {
    providerOrigin: "https://synthetic.auth.us-east-1.amazoncognito.com",
    userPoolId: syntheticCognito.userPoolId,
    clientId: syntheticCognito.clientIds[0],
    requiredScope: syntheticCognito.requiredScope,
  };
  const tokens = {
    token_type: "Bearer",
    refresh_token: "synthetic-browser-rotated",
    id_token: syntheticAccessToken(owner, {
      token_use: "id",
      client_id: undefined,
      scope: undefined,
      aud: config.clientId,
    }),
    access_token: syntheticAccessToken(owner),
  };
  for (const originalOwner of [owner, "foreign-owner"]) {
    const result = await page.evaluate(
      async (input) => {
        try {
          return {
            result: await window.nativeRefreshFixture.refresh(
              JSON.parse(input),
            ),
          };
        } catch (error) {
          return {
            error:
              error instanceof Error
                ? error.message
                : "Unexpected fixture error",
          };
        }
      },
      JSON.stringify({
        config,
        owner: originalOwner,
        tokens,
        jwks: syntheticPublicJwks(),
      }),
    );
    if (originalOwner === owner)
      expect(result.result).toEqual({
        owner,
        rotated: true,
        grants: 1,
        expiresInFuture: true,
      });
    else expect(result.error).toBe("Could not renew native Cloud credentials.");
  }
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
});
