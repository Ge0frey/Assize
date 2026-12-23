// Tells the web app which wallets are samples. Public addresses only.
import { cast, lanes } from "./cast.mjs";
import { LOCAL, writeJson } from "./lib.mjs";

/** Suppliers the browser tests made on BSC testnet. Their wallets are gone, but their agreements stay in the register. */
const TESTS = {
  "0x5188B48980ef9CE74Be2e0f266dC2e41F4A3F9f9": "Assize browser test",
  "0x1E564908E36a6405658E751d7F74bc36e1D1Dcbe": "Assize browser test",
};

const everyone = () => [...Object.values(cast), ...lanes().flatMap((l) => [l.supplier, l.promised, l.lower])];
export const samples = () => ({
  names: { ...Object.fromEntries(everyone().map(({ wallet, name }) => [wallet.address, name])), ...(LOCAL ? {} : TESTS) },
  practiceSuppliers: lanes().map((l) => l.supplier.wallet.address),
});

if (import.meta.filename === process.argv[1]) {
  writeJson("../web/src/lib/samples.json", samples());
  console.log(`${everyone().length} sample wallets written to web/src/lib/samples.json`);
}
