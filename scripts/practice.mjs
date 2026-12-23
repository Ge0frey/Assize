// Keeps enough practice agreements for visitors: `node practice.mjs 40` tops them up to 40 unused ones.
// In each, buyer A joined at the shared $200 and buyer B secretly paid $170, so whoever joins next is owed.
import { parseEther } from "viem";
import { lanes } from "./cast.mjs";
import { closeSdks, fund, getReady, invite, join, openAgreement, order, read, timed } from "./lib.mjs";

const SHARED = 20_000;
const LOWER = 17_000;
const YEAR_END = BigInt(Math.floor(Date.UTC(2027, 2, 31, 12) / 1000));

export async function countUnused() {
  const suppliers = lanes().map((l) => l.supplier.wallet.address);
  const ids = (await Promise.all(suppliers.map((s) => read("suppliedBy", [s])))).flat();
  const states = await Promise.all(
    ids.map(async (id) => {
      const [[a, customers], first] = await Promise.all([read("getAgreement", [id]), read("getPeriod", [id, 1n])]);
      return a.currentPeriod === 1 && customers === 2n && first.orders === 2;
    }),
  );
  return { unused: states.filter(Boolean).length, total: ids.length };
}

async function prepare({ supplier, promised, lower }, number) {
  const id = await openAgreement(
    supplier.wallet,
    {
      product: `Practice agreement ${number}`,
      unit: "unit",
      minUnits: 1,
      maxUnits: 99,
      heldPercent: 20,
      openToJoin: true,
      shortestPeriod: 60,
      endsAt: YEAR_END,
    },
    SHARED,
  );
  await Promise.all([
    invite(supplier.wallet, id, lower.wallet.address, LOWER, false),
    join(promised.wallet, id),
  ]);
  await Promise.all([order(promised.wallet, id, 20), order(lower.wallet, id, 15)]);
  return id;
}

export async function topUp(target) {
  const { unused, total } = await countUnused();
  const missing = Math.max(0, target - unused);
  console.log(`${unused} unused practice agreements, ${missing} to prepare.`);
  if (missing === 0) return;

  const used = lanes().slice(0, Math.min(missing, lanes().length));
  const wallets = used.flatMap((l) => [l.supplier.wallet, l.promised.wallet, l.lower.wallet]);
  // One agreement costs its busiest wallet about 0.0005 test BNB, and a transaction reserves a third more.
  const each = Math.ceil(missing / used.length);
  await fund(wallets.map((w) => w.address), parseEther("0.001") + BigInt(each) * parseEther("0.0007"));
  await Promise.all(used.flatMap((l) => [getReady(l.promised.wallet), getReady(l.lower.wallet)]));

  let next = total;
  const last = total + missing;
  await Promise.all(
    used.map(async (l) => {
      while (next < last) {
        const number = ++next;
        const id = await prepare(l, number);
        console.log(`Practice agreement ${number} is agreement ${id}`);
      }
    }),
  );
}

if (import.meta.filename === process.argv[1]) {
  await timed("Practice agreements ready", () => topUp(Number(process.argv[2] ?? 40)));
  closeSdks();
  process.exit(0);
}
