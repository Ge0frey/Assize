// Copies the contracts' interfaces from Foundry's build into the web app and the scripts.
// Run it after `forge build` whenever a contract's functions change.
import { readFileSync, writeFileSync } from "node:fs";

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const abi = (name) => read(`../contracts/out/${name}.sol/${name}.json`).abi;

const contracts = { assizeAbi: abi("Assize"), starterAbi: abi("Starter") };
const source = Object.entries(contracts)
  .map(([name, value]) => `export const ${name} = ${JSON.stringify(value)} as const;`)
  .join("\n\n");

writeFileSync(
  new URL("../web/src/lib/abi.ts", import.meta.url),
  `// Written by scripts/abi.mjs from the compiled contracts. Don't edit by hand.\n${source}\n`,
);
writeFileSync(new URL("./abi.json", import.meta.url), JSON.stringify(contracts) + "\n");
console.log("Interfaces written to web/src/lib/abi.ts and scripts/abi.json");
