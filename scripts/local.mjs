// A complete local copy of Assize for development: `npm run local`, then `npm run dev` in ../web.
// It runs on Foundry's `anvil` with Zama's development contracts, where values are NOT encrypted.
import { spawn, spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { anvil } from "@zama-fhe/sdk/chains";
import { createPublicClient, http, toHex } from "viem";

process.env.CHAIN = "local"; // before the shared code loads, because it picks its chain and wallets by this
const { deployer, writeJson } = await import("./lib.mjs");
const { samples } = await import("./samples.mjs");

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const PORT = process.env.LOCAL_PORT ?? "8545";
const RPC = `http://127.0.0.1:${PORT}`;

const rpc = async (method, params = []) => {
  const response = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const { result, error } = await response.json();
  if (error) throw new Error(`${method}: ${error.message}`);
  return result;
};

const node = spawn("anvil", ["--port", PORT, "--silent", "--gas-price", "100000000", "--base-fee", "0"], { stdio: "inherit" });
node.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => node.kill());

for (let tries = 0; ; tries++) {
  try {
    await rpc("eth_chainId");
    break;
  } catch (error) {
    if (tries > 50) throw error;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

const run = (args, env) => {
  const result = spawnSync("forge", args, {
    cwd: at("../contracts"),
    env: { ...process.env, ANVIL_RPC_URL: RPC, ...env },
    encoding: "utf8",
  });
  if (result.status !== 0) {
    console.error(result.stdout, result.stderr);
    node.kill();
    throw new Error(`forge ${args[0]} failed`);
  }
  return result.stdout;
};

run(["test", "--match-contract", "LocalNodeTest"], { LOCAL_NODE: "true" });
// Zama's development contracts call Foundry's cheatcode address, which only exists inside `forge test`.
// An empty contract there lets those calls succeed and do nothing.
await rpc("anvil_setCode", ["0x7109709ECfa91a80626fF3989D68f67F5b1DD12D", "0x00"]);
await rpc("anvil_setBalance", [deployer().address, "0x56bc75e2d63100000"]); // 100 local BNB
const output = run(["script", "script/Deploy.s.sol", "--rpc-url", RPC, "--broadcast"], {
  DEPLOYER_KEY: toHex(deployer().getHdKey().privateKey),
});
const address = (name) => new RegExp(`${name}\\s+(0x[0-9a-fA-F]{40})`).exec(output)[1];
// The node's Zama contracts sign for their own gateway, which differs from the SDK's `anvil` preset.
const client = createPublicClient({ transport: http(RPC) });
const [inputs, decryptions] = await Promise.all(
  [anvil.inputVerifierContractAddress, anvil.kmsContractAddress].map((at) => client.getEip712Domain({ address: at })),
);
const fhe = {
  gatewayChainId: Number(inputs.domain.chainId),
  verifyingContractAddressInputVerification: inputs.domain.verifyingContract,
  verifyingContractAddressDecryption: decryptions.domain.verifyingContract,
};
const deployment = { token: address("token"), assize: address("assize"), starter: address("starter"), fhe };

writeFileSync(
  at("../web/.env.development.local"),
  [
    "# Written by scripts/local.mjs. Only `npm run dev` reads it: a build always uses BSC testnet.",
    "NEXT_PUBLIC_CHAIN=local",
    `NEXT_PUBLIC_RPC_URL=${RPC}`,
    `NEXT_PUBLIC_ASSIZE_ADDRESS=${deployment.assize}`,
    `NEXT_PUBLIC_STARTER_ADDRESS=${deployment.starter}`,
    `NEXT_PUBLIC_TOKEN_ADDRESS=${deployment.token}`,
    `NEXT_PUBLIC_LOCAL_FHE=${JSON.stringify(fhe)}`,
    `NEXT_PUBLIC_LOCAL_SAMPLES=${JSON.stringify(samples())}`,
    "",
  ].join("\n"),
);
writeJson("./.state/local.json", deployment);
await rpc("evm_setIntervalMining", [1]); // from here on a block every second, like a real network
console.log("Local chain ready at", RPC, deployment);
