// Shared by every script: configuration, wallets, and sealing and opening values on BSC testnet.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createConfig } from "@zama-fhe/sdk/viem";
import { ZamaSDK, cleartext, delegateForUserDecryptionContract, memoryStorage, setOperatorContract } from "@zama-fhe/sdk";
import { node } from "@zama-fhe/sdk/node";
import { anvil, bscTestnet as bscTestnetFhe } from "@zama-fhe/sdk/chains";
import { createPublicClient, createWalletClient, fallback, http, parseEventLogs, zeroHash } from "viem";
import { mnemonicToAccount, privateKeyToAccount } from "viem/accounts";
import { bscTestnet, foundry } from "viem/chains";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

if (existsSync(here("../.env"))) process.loadEnvFile(here("../.env"));

/** CHAIN=local talks to the chain `npm run local` started. Everything else is BSC testnet. */
export const LOCAL = process.env.CHAIN === "local";
export const chain = LOCAL ? foundry : bscTestnet;

export const RPC_URLS = LOCAL
  ? [`http://127.0.0.1:${process.env.LOCAL_PORT ?? "8545"}`]
  : [
      process.env.RPC_URL || "https://bsc-testnet-rpc.publicnode.com",
      process.env.RPC_FALLBACK_URL || "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
    ];
export const EXPLORER = "https://testnet.bscscan.com";

const transport = fallback(RPC_URLS.map((url) => http(url, { retryCount: 3, timeout: 20_000 })));
export const readJson = (path, otherwise) =>
  existsSync(here(path)) ? JSON.parse(readFileSync(here(path), "utf8")) : otherwise;
export const writeJson = (path, value) => {
  mkdirSync(dirname(here(path)), { recursive: true });
  writeFileSync(here(path), JSON.stringify(value, null, 2) + "\n");
};

const fheChain = LOCAL ? { ...anvil, ...readJson("./.state/local.json")?.fhe } : bscTestnetFhe;

export const publicClient = createPublicClient({
  chain,
  transport,
  pollingInterval: 1_000,
  batch: { multicall: true },
});

export function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing. Copy .env.example to .env in the repository root and set it.`);
  return value;
}

/** Foundry's published development phrase. Everyone knows it, so it is only ever used on the local chain. */
const LOCAL_PHRASE = "test test test test test test test test test test test junk";

export const deployer = () =>
  LOCAL ? mnemonicToAccount(LOCAL_PHRASE, { addressIndex: 99 }) : privateKeyToAccount(required("DEPLOYER_KEY"));
/** Sample wallets are derived from one phrase, so any script run finds the same ones. */
export const sampleWallet = (index) =>
  mnemonicToAccount(LOCAL ? LOCAL_PHRASE : required("SAMPLE_WALLETS_SEED"), { addressIndex: index });

export const walletFor = (account) => createWalletClient({ account, chain, transport });

const sdks = new Map();
/** One SDK per wallet: it keeps that wallet's permission to open values in memory. */
export function sdkFor(account) {
  if (!sdks.has(account.address)) {
    const config = createConfig({
      chains: [{ ...fheChain, network: RPC_URLS[0] }],
      publicClient,
      walletClient: walletFor(account),
      storage: memoryStorage,
      relayers: { [fheChain.id]: LOCAL ? cleartext() : node({ timeout: 180_000 }) },
    });
    sdks.set(account.address, new ZamaSDK(config));
  }
  return sdks.get(account.address);
}

export function closeSdks() {
  for (const sdk of sdks.values()) sdk.terminate();
  sdks.clear();
}

export async function seal(account, contractAddress, values) {
  for (let tries = 1; ; tries++) {
    try {
      const { encryptedValues, inputProof } = await sdkFor(account).encrypt({
        values,
        contractAddress,
        userAddress: account.address,
      });
      return { handles: encryptedValues, proof: inputProof };
    } catch (error) {
      // Sealing sends no transaction, so a dropped connection is safe to try again.
      if (!/fetch failed|timed? ?out|EAI_AGAIN|ECONNRESET/i.test(String(error)) || tries === 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, 5_000));
    }
  }
}

export async function timed(label, work) {
  const start = performance.now();
  const result = await work();
  console.log(`${label}: ${((performance.now() - start) / 1000).toFixed(1)} s`);
  return result;
}

// ------------------------------------------------------------------ the contracts

export const { assizeAbi, starterAbi } = readJson("./abi.json");
/** Addresses of the deployed contracts, written by the deploy and local scripts. */
export const deployment = () => {
  const saved = readJson(LOCAL ? "./.state/local.json" : "../web/src/lib/deployment.json");
  if (!saved?.assize) throw new Error(LOCAL ? "Run `npm run local` first." : "Nothing is deployed to BSC testnet yet.");
  return saved;
};

export async function send(account, call) {
  const { request } = await publicClient.simulateContract({ ...call, account });
  // Someone else's order in the same block can make this one cost a little more than it did a moment ago.
  const gas = ((await publicClient.estimateContractGas({ ...call, account })) * 13n) / 10n;
  const hash = await walletFor(account).writeContract({ ...request, gas });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${call.functionName} failed in ${hash}`);
  return receipt;
}

const onAssize = (functionName, args) => ({ address: deployment().assize, abi: assizeAbi, functionName, args });
export const read = (functionName, args = []) => publicClient.readContract(onAssize(functionName, args));

export async function openAgreement(supplier, terms, sharedCents) {
  const { handles, proof } = sharedCents
    ? await seal(supplier, deployment().assize, [{ type: "euint32", value: BigInt(sharedCents) }])
    : { handles: [zeroHash], proof: "0x" };
  const receipt = await send(supplier, onAssize("openAgreement", [terms, handles[0], proof]));
  return parseEventLogs({ abi: assizeAbi, eventName: "AgreementOpened", logs: receipt.logs })[0].args.id;
}

export async function invite(supplier, id, customer, cents, promised) {
  const { handles, proof } = await seal(supplier, deployment().assize, [
    { type: "euint32", value: BigInt(cents) },
    { type: "ebool", value: promised },
  ]);
  return send(supplier, onAssize("invite", [id, customer, handles[0], handles[1], proof]));
}

export async function order(customer, id, units) {
  const { handles, proof } = await seal(customer, deployment().assize, [{ type: "euint16", value: BigInt(units) }]);
  const priceSeen = await read("priceInForce", [id, customer.address]);
  return send(customer, onAssize("order", [id, priceSeen, handles[0], proof]));
}

export const join = (customer, id) => send(customer, onAssize("join", [id]));
export async function closePeriod(anyone, id, period) {
  for (let tries = 1; ; tries++) {
    try {
      return await send(anyone, onAssize("closePeriod", [id, period]));
    } catch (error) {
      // This computer's clock can be a few seconds ahead of the chain's.
      if (!/PeriodTooYoung/.test(String(error)) || tries === 8) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
}
export const continueRefunds = (anyone, id, period) => send(anyone, onAssize("continueRefunds", [id, period]));

/** Opens values with the wallet's own permission, as the app does after "Unlock". */
export async function open(account, handles, contractAddress = deployment().assize) {
  const inputs = handles.map((encryptedValue) => ({ encryptedValue, contractAddress }));
  for (let tries = 1; ; tries++) {
    try {
      return await sdkFor(account).decryption.decryptValues(inputs);
    } catch (error) {
      // A new permission can start a second ahead of the chain's clock.
      if (tries === 4) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
}

/** Below this, a sample wallet gets another 100,000 test dollars, so a rehearsal never leaves it short. */
const ENOUGH_DOLLARS = 50_000n * 1_000_000n;

/** Enough test dollars, and permission for Assize to collect payments, skipping whatever the wallet already has. */
export async function getReady(account, days = 90) {
  const { token, assize, starter } = deployment();
  const tokenAbi = [
    { type: "function", name: "confidentialBalanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "bytes32" }] },
    { type: "function", name: "isOperator", stateMutability: "view", inputs: [{ type: "address" }, { type: "address" }], outputs: [{ type: "bool" }] },
  ];
  const [balance, allowed] = await Promise.all([
    publicClient.readContract({ address: token, abi: tokenAbi, functionName: "confidentialBalanceOf", args: [account.address] }),
    publicClient.readContract({ address: token, abi: tokenAbi, functionName: "isOperator", args: [account.address, assize] }),
  ]);
  const dollars = balance === zeroHash ? 0n : BigInt((await open(account, [balance], token))[balance]);
  if (dollars < ENOUGH_DOLLARS) await send(account, { address: starter, abi: starterAbi, functionName: "getTestDollars" });
  if (!allowed) await send(account, setOperatorContract(token, assize, Math.floor(Date.now() / 1000) + days * 86_400));
}

/** Tops wallets up from the deployer, one after another so their nonces never clash. */
export async function fund(addresses, amount) {
  if (LOCAL) {
    const plenty = "0x56bc75e2d63100000"; // 100 local BNB
    await Promise.all(addresses.map((to) => publicClient.request({ method: "anvil_setBalance", params: [to, plenty] })));
    return;
  }
  const from = deployer();
  for (const to of addresses) {
    if ((await publicClient.getBalance({ address: to })) >= amount / 2n) continue;
    const hash = await walletFor(from).sendTransaction({ to, value: amount });
    await publicClient.waitForTransactionReceipt({ hash });
  }
}

export const inviteInspector = (agency, inspector, until) =>
  send(agency, delegateForUserDecryptionContract(fheChain.aclContractAddress, inspector, deployment().assize, BigInt(until)));
