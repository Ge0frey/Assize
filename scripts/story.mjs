// The demo's story: four agencies have ordered rugged tablets from Corrin Devices, and Quill Freight hasn't
// been invited yet. Each run opens a fresh agreement, so the demo always starts from the same place.
import { parseEther } from "viem";
import { cast } from "./cast.mjs";
import { closeSdks, fund, getReady, invite, open, openAgreement, order, read, timed } from "./lib.mjs";

const { corrin, marlow, tarn, elsin, ashby, quill } = cast;
const YEAR_END = BigInt(Math.floor(Date.UTC(2027, 2, 31, 12) / 1000));

export const STORY = [
  [marlow, 41_000, 40],
  [tarn, 40_200, 25],
  [elsin, 39_500, 60],
  [ashby, 38_800, 10],
];

export async function openStory() {
  const wallets = [corrin, marlow, tarn, elsin, ashby, quill].map((o) => o.wallet);
  await fund(wallets.map((w) => w.address), parseEther("0.003"));
  await Promise.all(wallets.map((w) => getReady(w)));

  const id = await openAgreement(corrin.wallet, {
    product: "Rugged tablet",
    unit: "tablet",
    minUnits: 1,
    maxUnits: 99,
    heldPercent: 20,
    openToJoin: false,
    shortestPeriod: 60,
    endsAt: YEAR_END,
  });
  for (const [agency, cents] of STORY) await invite(corrin.wallet, id, agency.wallet.address, cents, true);
  await Promise.all(STORY.map(([agency, , units]) => order(agency.wallet, id, units)));

  // An order without enough test dollars looks like any other from outside, so look inside.
  const sealed = await Promise.all(STORY.map(([agency]) => read("getOrder", [id, 1n, agency.wallet.address])));
  const opened = await open(corrin.wallet, sealed.map((o) => o.units));
  STORY.forEach(([agency, , units], i) => {
    const paid = Number(opened[sealed[i].units]);
    if (paid !== units) throw new Error(`${agency.name} paid for ${paid} of ${units} tablets in agreement ${id}.`);
  });
  return id;
}

if (import.meta.filename === process.argv[1]) {
  const id = await timed("Story agreement ready", openStory);
  console.log(`Agreement ${id}. Next: Corrin Devices invites ${quill.wallet.address} (Quill Freight) at $352.`);
  closeSdks();
  process.exit(0);
}
