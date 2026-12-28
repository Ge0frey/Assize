import { expect, test } from "@playwright/test";
import { market, shot } from "./scripts";
import { connect, LOCAL, newAccount, profile } from "./wallet";

test("J4: an inspector reads the agency that invited it, and nothing else", async ({ browser }) => {
  test.setTimeout(LOCAL ? 180_000 : 600_000);
  const { id, customers } = await market([
    { cents: 41_000, units: 40 },
    { cents: 38_800, units: 10 },
  ]);
  const [agency, other] = customers;
  const inspector = await profile(browser, await newAccount());
  const mine = await profile(browser, agency!);
  await Promise.all([connect(inspector.page), connect(mine.page)]);

  await test.step("without an invitation, nothing opens", async () => {
    await inspector.page.goto(`/inspect?agency=${agency!.address}`);
    await expect(inspector.page.getByRole("heading", { name: /hasn’t invited you/ })).toBeVisible();
  });

  await test.step("the agency invites it with one transaction", async () => {
    const { page } = mine;
    await page.goto(`/buy?id=${id}`);
    await page.getByRole("button", { name: "Invite an inspector" }).click();
    await page.getByLabel("Inspector’s wallet address").fill("nobody");
    await page.getByRole("button", { name: "Invite inspector" }).click();
    await expect(page.getByText("That isn’t a wallet address.")).toBeVisible();
    await page.getByLabel("Inspector’s wallet address").fill(inspector.wallet.address);
    await page.getByRole("button", { name: "Invite inspector" }).click();
    await expect(page.getByRole("heading", { name: /Your inspector can read your records until/ })).toBeVisible();
    await page.screenshot(shot("j4-1-invited"));
    expect(mine.wallet.requests).toEqual(["eth_sendTransaction"]);
  });

  await test.step("the inspector opens that agency’s records", async () => {
    const { page, wallet } = inspector;
    wallet.network = "no account"; // its signature is refused until it connects again
    await page.goto("/agreements");
    await page.getByRole("link", { name: new RegExp(agency!.address.slice(0, 6)) }).click();
    await page.getByRole("button", { name: "Unlock with one signature" }).click();
    await expect(page.locator(".record")).toContainText("$410");
    await expect(page.locator(".record")).toContainText("40 crates");
    await expect(page.locator(".record")).toHaveCount(1);
    await expect(page.locator("main")).not.toContainText("$388");
    await expect(page.locator("main button")).toHaveCount(0); // read only
    expect(wallet.requests).toEqual(["wallet_requestPermissions", "eth_signTypedData_v4"]);
    await page.screenshot(shot("j4-2-inspector"));
  });

  await test.step("the other customer stays closed to it", async () => {
    await inspector.page.goto(`/inspect?agency=${other!.address}`);
    await expect(inspector.page.getByRole("heading", { name: /hasn’t invited you/ })).toBeVisible();
  });

  await test.step("access ends on the date the agency picked", async () => {
    await inspector.page.clock.setFixedTime(new Date(Date.now() + 40 * 86_400_000));
    await inspector.page.goto(`/inspect?agency=${agency!.address}`);
    await expect(inspector.page.getByRole("heading", { name: /Your access ended on/ })).toBeVisible();
  });
});
