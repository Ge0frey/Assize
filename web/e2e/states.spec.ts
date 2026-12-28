import { expect, test, type Page } from "@playwright/test";
import { parseEther } from "viem";
import { market, shot } from "./scripts";
import { connect, LOCAL, newAccount, PHONE, profile, setLocalBnb } from "./wallet";

const RPC = /127\.0\.0\.1:8545|publicnode\.com|bnbchain\.org:8545/;

/** Nothing sticks out sideways, and nothing went wrong in the console. */
async function healthy(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

test("F7: without a wallet, the register and an agreement show no price", async ({ browser }) => {
  const { id } = await market([
    { cents: 41_000, units: 40 },
    { cents: 38_800 },
  ]);
  for (const [size, options] of Object.entries({ phone: PHONE, desktop: { viewport: { width: 1440, height: 900 } } })) {
    const page = await (await browser.newContext(options)).newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
    await page.goto("/");
    await expect(page.locator(".reg")).toBeVisible();
    await expect(page.locator(".reg")).not.toContainText("$");
    await healthy(page);
    await page.screenshot(shot(`f7-home-${size}`));
    await page.goto(`/agreement?id=${id}`);
    await expect(page.getByText("Price and order locked")).toHaveCount(1);
    await expect(page.getByText("Price locked, no order yet")).toHaveCount(1);
    await expect(page.locator("main")).not.toContainText("$");
    await healthy(page);
    for (const path of ["/agreements", "/open", "/ready", `/buy?id=${id}`, `/supply?id=${id}`, "/inspect"]) {
      await page.goto(path);
      await expect(page.locator("h1")).toBeVisible();
      await healthy(page);
      await page.screenshot(shot(`no-wallet${path.replace(/\W+/g, "-").replace(/\d+/, "")}-${size}`));
    }
    expect(errors).toEqual([]);
  }
});

test("a browser with no wallet is told where to get one", async ({ page }) => {
  await page.goto("/ready");
  await expect(page.getByRole("heading", { name: "No wallet found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Browse without one" })).toBeVisible();
});

test("a wallet on another network is asked to switch", async ({ browser }) => {
  const { page, wallet } = await profile(browser, await newAccount(), { chainId: 1 });
  await page.goto("/ready?need=fees&next=/agreements");
  wallet.decline = true;
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("button", { name: "Switch network" }).click();
  await expect(page.getByText("Your wallet didn’t switch.")).toBeVisible();
  wallet.decline = false;
  await page.getByRole("button", { name: "Switch network" }).click();
  await expect(page.getByRole("heading", { name: "You’re ready" })).toBeVisible();
});

test("a wallet that allows the network without the account is connected again", async ({ browser }) => {
  const { page, wallet } = await profile(browser, await newAccount(), { chainId: 1, network: "missing" });
  await page.goto("/ready?need=pay&next=/practice");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("button", { name: "Switch network" }).click();
  await page.getByRole("button", { name: "Get 100,000 test dollars" }).click();
  await expect(page.getByRole("heading", { name: "Let Assize collect payments" })).toBeVisible();
  const added = ["wallet_switchEthereumChain", "wallet_addEthereumChain"];
  expect(wallet.requests).toEqual([...added, "wallet_requestPermissions", "eth_sendTransaction"]);
});

test("when connecting again is declined or doesn’t help, the page says what to do", async ({ browser }) => {
  const { id, customers } = await market([{ cents: 2_000 }]);
  const { page, wallet } = await profile(browser, customers[0]!);
  await connect(page);
  await page.goto(`/buy?id=${id}`);
  const unlock = page.getByRole("button", { name: "Unlock with one signature" });
  const order = page.getByRole("button", { name: "Order and pay $200" });
  const help = "Your wallet won’t let Assize use this account. Disconnect this site inside your wallet, then connect again.";

  wallet.network = "stuck";
  await unlock.click();
  await expect(page.getByText(help)).toBeVisible();
  await page.screenshot(shot("account-refused"));
  wallet.network = "no account";
  await unlock.click();
  await expect(order).toBeVisible();

  wallet.network = "stuck";
  await order.click();
  await expect(page.getByText(`Nothing was sent. ${help}`)).toBeVisible();
  wallet.decline = true;
  await order.click();
  await expect(page.getByText("Nothing was sent. You declined the request in your wallet.")).toBeVisible();
  wallet.decline = false;
  wallet.network = "no account";
  await order.click();
  await expect(page.getByRole("heading", { name: "Order paid" })).toBeVisible();
});

test("a wallet without test BNB is sent to the faucet", async ({ browser }) => {
  const account = await newAccount(false);
  const { page } = await profile(browser, account);
  await connect(page);
  await expect(page.getByRole("heading", { name: "Get test BNB" })).toBeVisible();
  await expect(page.getByText("You need 0.0008, and this wallet has 0.")).toBeVisible();
  await page.screenshot(shot("ready-no-bnb"));
  if (!LOCAL) return;

  // Enough to join and order, but MetaMask would refuse to close the period at the end.
  await setLocalBnb(account.address, parseEther("0.0059"));
  await page.goto("/ready?need=pay&next=/practice");
  await expect(page.getByText("You need 0.006, and this wallet has 0.0059.")).toBeVisible();
  await page.screenshot(shot("ready-too-little-bnb"));
  await setLocalBnb(account.address, parseEther("0.006"));
  await expect(page.getByRole("button", { name: "Get 100,000 test dollars" })).toBeVisible();
});

test("declining a signature or a transaction changes nothing", async ({ browser }) => {
  const { id, customers } = await market([{ cents: 2_000 }]);
  const { page, wallet } = await profile(browser, customers[0]!);
  await connect(page);
  wallet.decline = true;
  await page.goto(`/buy?id=${id}`);
  await page.getByRole("button", { name: "Unlock with one signature" }).click();
  await expect(page.getByText("You didn’t sign, so your values stay locked.")).toBeVisible();
  wallet.decline = false;
  await page.getByRole("button", { name: "Unlock with one signature" }).click();
  await expect(page.getByRole("button", { name: "Order and pay $200" })).toBeVisible();
  wallet.decline = true;
  await page.getByRole("button", { name: "Order and pay $200" }).click();
  await expect(page.getByText("Nothing was sent. You declined the request in your wallet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Order and pay $200" })).toBeEnabled();
});

test("wallets outside an agreement can’t use its private pages", async ({ browser }) => {
  const { id } = await market([{ cents: 2_000 }]);
  const { page } = await profile(browser, await newAccount());
  await connect(page);
  await page.goto(`/buy?id=${id}`);
  await expect(page.getByRole("heading", { name: "You’re not in this agreement" })).toBeVisible();
  await page.goto(`/supply?id=${id}`);
  await expect(page.getByRole("heading", { name: "Only the supplier can open this page" })).toBeVisible();
});

test("when the network can’t be reached, the page says so and recovers", async ({ page }) => {
  await page.route(RPC, (route) => route.abort());
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /can’t be reached/ })).toBeVisible({ timeout: 45_000 });
  await page.locator("#register").screenshot({ path: shot("unreachable").path });
  await page.unroute(RPC);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".reg")).toBeVisible();
});

test("a wrong link says so", async ({ page }) => {
  for (const path of ["/agreement?id=999999", "/agreement?id=abc", "/buy", "/supply?id=0"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "No such agreement" })).toBeVisible();
  }
});

test("when every practice agreement is taken, there is still a way on", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2028-01-01")); // after all of them have ended
  await page.goto("/practice");
  await expect(page.getByRole("heading", { name: "Every practice agreement is taken" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open an agreement" })).toBeVisible();
});
