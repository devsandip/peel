import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import {
  syntheticAccessToken,
  syntheticCognito,
  syntheticPublicJwks,
} from "../fixtures/cloud-auth";
import type {} from "../fixtures/native-token-verification";
test("verifies initial and owner-bound refresh claims with browser Web Crypto and refuses foreign owners", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(
    `/@fs${resolve("tests/fixtures/native-token-verification.html")}`,
  );
  await page.waitForFunction(() => !!window.nativeTokenFixture);
  const owner = "synthetic-browser-owner",
    nonce = "n".repeat(43);
  const config = {
    userPoolId: syntheticCognito.userPoolId,
    clientId: syntheticCognito.clientIds[0],
    requiredScope: syntheticCognito.requiredScope,
  };
  for (const phase of ["sign-in", "refresh", "foreign"] as const) {
    const input = JSON.stringify({
      config,
      tokens: {
        idToken: syntheticAccessToken(owner, {
          token_use: "id",
          client_id: undefined,
          scope: undefined,
          aud: config.clientId,
          ...(phase === "sign-in" ? { nonce } : {}),
        }),
        accessToken: syntheticAccessToken(owner),
      },
      policy:
        phase === "sign-in"
          ? { kind: "sign-in", nonce }
          : {
              kind: "refresh",
              ownerSubject: phase === "foreign" ? "other-owner" : owner,
            },
      jwks: syntheticPublicJwks(),
    });
    const result = await page.evaluate(async (json) => {
      try {
        return {
          claims: await window.nativeTokenFixture.verify(JSON.parse(json)),
        };
      } catch (e) {
        return {
          error:
            e instanceof Error ? e.message : "Unexpected fixture rejection",
        };
      }
    }, input);
    if (phase === "foreign")
      expect(result.error).toBe("Could not verify native Cloud credentials.");
    else expect(result.claims?.map((x) => x.sub)).toEqual([owner, owner]);
  }
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
});
