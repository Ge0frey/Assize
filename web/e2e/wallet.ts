import type { Browser, BrowserContext, Page } from "@playwright/test";
import { createWalletClient, http, parseEther, toHex, type Hex, type LocalAccount } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet, foundry } from "viem/chains";

/**
 * A browser wallet for tests. The page sees a normal injected wallet; keys and signing stay in this process.
 * It approves everything, unless a test tells it to decline.
 */
export const LOCAL = process.env.CHAIN !== "bsc-testnet";
const RPC = LOCAL
  ? `http://127.0.0.1:${process.env.LOCAL_PORT ?? "8545"}`
  : (process.env.RPC_URL || "https://bsc-testnet-rpc.publicnode.com");
const chain = LOCAL ? foundry : bscTestnet;

export type Wallet = {
  address: Hex;
  connected: boolean;
  decline: boolean;
  requests: string[];
  chainId: number;
  /**
   * Like MetaMask 13.55 and later with a network it didn't have. "missing": the site has to add it. "no account": the
   * site added it, and every request there is refused until the account is connected again. "stuck": that doesn't help.
   */
  network: "known" | "missing" | "no account" | "stuck";
};

export async function rpc(method: string, params: unknown[] = []) {
  const response = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const { result, error } = (await response.json()) as { result: unknown; error?: { message: string; data?: unknown } };
  if (error) throw Object.assign(new Error(error.message), { code: -32000, data: error.data });
  return result;
}

/** On testnet, what the app asks a new visitor to have. The local chain's stand-in for encryption takes far more gas. */
const START_BNB = parseEther(LOCAL ? "1" : "0.006");
export const setLocalBnb = (to: Hex, bnb: bigint) => rpc("anvil_setBalance", [to, toHex(bnb)]);

/** A new wallet nobody has used. It starts with some BNB, which the deployer pays for on testnet. */
export async function newAccount(bnb = true): Promise<LocalAccount> {
  const account = privateKeyToAccount(generatePrivateKey());
  if (!bnb) return account;
  if (LOCAL) await setLocalBnb(account.address, START_BNB);
  else await sendTestBnb(account.address);
  return account;
}

export async function sendTestBnb(to: Hex) {
  const { deployer, publicClient, walletFor } = (await import("../../scripts/lib.mjs")) as unknown as Tools;
  for (let tries = 1; ; tries++) {
    try {
      const hash = await walletFor(deployer()).sendTransaction({ to, value: START_BNB });
      await publicClient.waitForTransactionReceipt({ hash });
      return;
    } catch (error) {
      if (tries === 6) throw error; // journeys side by side can pick the same transaction number
      await new Promise((resolve) => setTimeout(resolve, 1_000 + Math.random() * 3_000));
    }
  }
}

type Tools = {
  deployer: () => LocalAccount;
  walletFor: (account: LocalAccount) => { sendTransaction: (tx: { to: Hex; value: bigint }) => Promise<Hex> };
  publicClient: { waitForTransactionReceipt: (options: { hash: Hex }) => Promise<unknown> };
};

async function answer(account: LocalAccount, wallet: Wallet, method: string, params: unknown[]) {
  const needsAccount = ["eth_sendTransaction", "eth_signTypedData_v4", "personal_sign"];
  const refuses = wallet.network === "no account" || wallet.network === "stuck";
  const asks = [...needsAccount, "wallet_switchEthereumChain", "wallet_addEthereumChain"];
  if (refuses) asks.push("wallet_requestPermissions"); // connecting again, rather than for the first time
  if (refuses && needsAccount.includes(method)) {
    const message = "The requested account and/or method has not been authorized by the user.";
    throw Object.assign(new Error(message), { code: 4100 }); // refused at once: no prompt opens
  }
  if (asks.includes(method)) wallet.requests.push(method);
  if (asks.includes(method) && wallet.decline) {
    throw Object.assign(new Error("User rejected the request."), { code: 4001 });
  }
  switch (method) {
    case "eth_requestAccounts":
      wallet.connected = true;
      return [account.address];
    case "eth_accounts":
      return wallet.connected ? [account.address] : []; // like a real wallet, silent until it is asked
    case "eth_chainId":
      return `0x${wallet.chainId.toString(16)}`;
    case "wallet_requestPermissions":
      if (wallet.network === "no account") wallet.network = "known";
      return [{ parentCapability: "eth_accounts" }];
    case "wallet_addEthereumChain":
      wallet.network = "no account";
      wallet.chainId = Number((params[0] as { chainId: Hex }).chainId);
      return null;
    case "wallet_switchEthereumChain":
      if (wallet.network === "missing") throw Object.assign(new Error("Unrecognized chain ID."), { code: 4902 });
      wallet.chainId = Number((params[0] as { chainId: Hex }).chainId);
      return null;
    case "eth_signTypedData_v4":
      return account.signTypedData(JSON.parse(params[1] as string) as Parameters<LocalAccount["signTypedData"]>[0]);
    case "eth_sendTransaction": {
      const tx = params[0] as { to: Hex; data: Hex; gas?: Hex; value?: Hex };
      const client = createWalletClient({ account, chain, transport: http(RPC) });
      return client.sendTransaction({
        to: tx.to,
        data: tx.data,
        gas: tx.gas ? BigInt(tx.gas) : undefined,
        value: tx.value ? BigInt(tx.value) : undefined,
      });
    }
    default:
      return rpc(method, params);
  }
}

type Options = { chainId?: number; phone?: boolean; network?: Wallet["network"] };

/** Opens a separate browser profile holding this wallet, and nothing else. */
export async function profile(browser: Browser, account: LocalAccount, options: Options = {}) {
  const context = await browser.newContext(options.phone ? PHONE : { viewport: { width: 1440, height: 900 } });
  const wallet: Wallet = {
    address: account.address,
    connected: false,
    decline: false,
    requests: [],
    chainId: options.chainId ?? chain.id,
    network: options.network ?? "known",
  };
  await install(context, account, wallet);
  const page = await context.newPage();
  return { context, page, wallet };
}

export const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

async function install(context: BrowserContext, account: LocalAccount, wallet: Wallet) {
  await context.exposeFunction("__wallet", async (method: string, params: unknown[]) => {
    try {
      return { result: await answer(account, wallet, method, params) };
    } catch (error) {
      const { code = -32603, message, data } = error as { code?: number; message: string; data?: unknown };
      return { error: { code, message, data } };
    }
  });
  await context.addInitScript(() => {
    type Reply = { result?: unknown; error?: { code: number; message: string; data?: unknown } };
    const ask = (window as unknown as { __wallet: (m: string, p: unknown[]) => Promise<Reply> }).__wallet;
    const listeners = new Map<string, Set<(value: unknown) => void>>();
    const provider = {
      async request({ method, params = [] }: { method: string; params?: unknown[] }) {
        const { result, error } = await ask(method, params);
        if (error) throw Object.assign(new Error(error.message), error);
        if (method === "wallet_switchEthereumChain" || method === "wallet_addEthereumChain") {
          const next = (params[0] as { chainId: string }).chainId;
          listeners.get("chainChanged")?.forEach((listener) => listener(next));
        }
        return result;
      },
      on(event: string, listener: (value: unknown) => void) {
        listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
      },
      removeListener(event: string, listener: (value: unknown) => void) {
        listeners.get(event)?.delete(listener);
      },
    };
    Object.assign(window, { ethereum: provider });
    const info = { uuid: "3f7c9f0a-0000-4000-8000-000000000001", name: "Test wallet", icon: "data:,", rdns: "test.wallet" };
    const announce = () =>
      window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  });
}

/** Connects on the Get ready page, as a visitor would. */
export async function connect(page: Page) {
  await page.goto("/ready?need=fees&next=/agreements");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page.locator(".bar .me b").waitFor();
}
