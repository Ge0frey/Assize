// Deploys Assize and Starter to BSC testnet, publishes their source on Sourcify, and records the addresses in
// web/src/lib/deployment.json, where the app and the other scripts read them. Costs a little test BNB.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { formatEther } from "viem";
import { EXPLORER, LOCAL, RPC_URLS, deployer, publicClient, required, writeJson } from "./lib.mjs";

if (LOCAL) throw new Error("`npm run local` already deploys to the local chain.");
const from = deployer().address;
const balance = await publicClient.getBalance({ address: from });
if ((await publicClient.getChainId()) !== 97) throw new Error("RPC_URL isn't BSC testnet.");
if (balance === 0n) throw new Error(`${from} has no test BNB. Get some at https://www.bnbchain.org/en/testnet-faucet`);
console.log(`Deploying from ${from}, which has ${formatEther(balance)} test BNB`);

const forge = (args) => {
  const { status, stdout, stderr } = spawnSync("forge", args, {
    cwd: fileURLToPath(new URL("../contracts", import.meta.url)),
    env: { ...process.env, DEPLOYER_KEY: required("DEPLOYER_KEY") },
    encoding: "utf8",
  });
  return { ok: status === 0, text: `${stdout}\n${stderr}` };
};

// Forge guesses a tip far below what BSC testnet accepts, and the transaction then waits forever. Name the price.
const price = String(((await publicClient.getGasPrice()) * 12n) / 10n);
const { ok, text } = forge([
  "script", "script/Deploy.s.sol", "--rpc-url", RPC_URLS[0],
  "--broadcast", "--slow", "--legacy", "--with-gas-price", price, "--timeout", "90",
]);
if (!ok) throw new Error(`The deployment failed.\n${text.slice(-2_000)}`);
const address = (name) => new RegExp(`${name}\\s+(0x[0-9a-fA-F]{40})`).exec(text)[1];
const deployment = {
  chainId: 97,
  token: address("token"),
  assize: address("assize"),
  starter: address("starter"),
  block: Number(/block\s+(\d+)/.exec(text)[1]),
};
writeJson("../web/src/lib/deployment.json", deployment);
console.log(deployment);

for (const [name, at, args] of [
  ["Assize", deployment.assize, ["constructor(address)", deployment.token]],
  ["Starter", deployment.starter, ["constructor(address)", deployment.token]],
]) {
  const encoded = spawnSync("cast", ["abi-encode", ...args], { encoding: "utf8" }).stdout.trim();
  const verified = forge([
    "verify-contract", at, `src/${name}.sol:${name}`,
    "--chain", "97", "--verifier", "sourcify", "--constructor-args", encoded, "--watch",
  ]);
  console.log(`${name}: ${EXPLORER}/address/${at}`);
  console.log(
    verified.ok ? `  source: https://repo.sourcify.dev/97/${at}` : `  source not published yet:\n${verified.text.slice(-600)}`,
  );
}
