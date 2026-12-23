// The other sample agreements in the register, so it shows every kind of result:
//   Vehicle dock             a finished period with every refund paid in full, and a new one under way
//   Copy paper, by the case  seven customers, and refunds still going out: five are sent, two are waiting
//   Toner cartridge          a price cut deeper than the held share, so someone is still owed
// Agreements that already exist are left alone.
import { parseEther } from "viem";
import { cast } from "./cast.mjs";
import { closePeriod, closeSdks, fund, getReady, invite, openAgreement, order, read, timed } from "./lib.mjs";

const { corrin, halden, marlow, tarn, elsin, ashby, quill, westbrook, holt, dunmore } = cast;
const YEAR_END = BigInt(Math.floor(Date.UTC(2027, 2, 31, 12) / 1000));
const terms = { heldPercent: 20, openToJoin: false, shortestPeriod: 60, endsAt: YEAR_END };

// Each customer: who, its price in cents, its units, and whether it was promised the lowest price.
const AGREEMENTS = [
  {
    supplier: corrin,
    terms: { ...terms, product: "Vehicle dock", unit: "dock", minUnits: 1, maxUnits: 99 },
    customers: [
      [marlow, 28_900, 12, true],
      [tarn, 28_500, 10, true],
      [ashby, 27_900, 6, true],
      [quill, 26_500, 15, false],
    ],
    nextPeriod: [[tarn, 8], [quill, 20]],
  },
  {
    supplier: halden,
    terms: { ...terms, product: "Copy paper, by the case", unit: "case", minUnits: 100, maxUnits: 499 },
    customers: [
      [marlow, 4_150, 120, true],
      [tarn, 4_025, 150, true],
      [elsin, 3_990, 200, true],
      [ashby, 4_200, 100, true],
      [westbrook, 4_100, 110, true],
      [holt, 3_950, 140, true],
      [dunmore, 3_700, 130, true],
    ],
  },
  {
    supplier: halden,
    terms: { ...terms, product: "Toner cartridge", unit: "cartridge", minUnits: 1, maxUnits: 49 },
    customers: [
      [marlow, 12_000, 20, true],
      [holt, 11_500, 12, true],
      [quill, 8_500, 8, false],
    ],
  },
];

const wait = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1_000));

export async function openOthers() {
  const wallets = [...new Set(AGREEMENTS.flatMap((a) => [a.supplier.wallet, ...a.customers.map(([who]) => who.wallet)]))];
  await fund(wallets.map((w) => w.address), parseEther("0.003"));
  await Promise.all(wallets.map((w) => getReady(w)));

  // One agreement after another, because they share customers and a wallet sends one transaction at a time.
  const opened = [];
  for (const { supplier, terms, customers, nextPeriod } of AGREEMENTS) {
    const existing = await read("suppliedBy", [supplier.wallet.address]);
    const names = await Promise.all(existing.map(async (id) => (await read("getAgreement", [id]))[0].terms.product));
    if (names.includes(terms.product)) {
      console.log(`${terms.product}: already there`);
      continue;
    }
    const id = await openAgreement(supplier.wallet, terms);
    for (const [who, cents, , promised] of customers) await invite(supplier.wallet, id, who.wallet.address, cents, promised);
    await Promise.all(customers.map(([who, , units]) => order(who.wallet, id, units)));
    opened.push({ id, supplier, nextPeriod, product: terms.product });
    console.log(`${terms.product}: agreement ${id}`);
  }
  if (opened.length === 0) return;

  await wait(65); // the shortest period, since the last one was opened
  for (const { id, supplier, nextPeriod = [] } of opened) {
    await closePeriod(supplier.wallet, id, 1n);
    await Promise.all(nextPeriod.map(([who, units]) => order(who.wallet, id, units)));
  }
}

if (import.meta.filename === process.argv[1]) {
  await timed("Other sample agreements ready", openOthers);
  closeSdks();
  process.exit(0);
}
