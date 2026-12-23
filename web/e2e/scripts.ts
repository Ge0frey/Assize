import type { LocalAccount } from "viem";
import { newAccount } from "./wallet";

/** The seeding scripts, reused so journeys start from the same agreements as the demo. */
process.env.CHAIN ??= "local";

type Cast = Record<string, { wallet: LocalAccount; name: string }>;
export const cast = async () => ((await import("../../scripts/cast.mjs")) as { cast: Cast }).cast;
export const openStory = async () =>
  Number(await ((await import("../../scripts/story.mjs")) as { openStory: () => Promise<bigint> }).openStory());
export const chainTools = async () =>
  (await import("../../scripts/lib.mjs")) as unknown as {
    openAgreement: (supplier: LocalAccount, terms: object, shared?: number) => Promise<bigint>;
    invite: (supplier: LocalAccount, id: bigint, customer: string, cents: number, promised: boolean) => Promise<unknown>;
    order: (customer: LocalAccount, id: bigint, units: number) => Promise<unknown>;
    closePeriod: (anyone: LocalAccount, id: bigint, period: number) => Promise<unknown>;
    getReady: (account: LocalAccount) => Promise<void>;
  };

type Buyer = { cents: number; units?: number; promised?: boolean };

/** A fresh agreement between wallets nobody has used, so tests can run side by side. */
export async function market(buyers: Buyer[], terms: object = {}) {
  const tools = await chainTools();
  const supplier = await newAccount();
  const customers = await Promise.all(buyers.map(() => newAccount()));
  await Promise.all(customers.map((c) => tools.getReady(c)));
  const id = await tools.openAgreement(supplier, {
    product: "Test crate",
    unit: "crate",
    minUnits: 1,
    maxUnits: 99,
    heldPercent: 20,
    openToJoin: false,
    shortestPeriod: 60,
    endsAt: BigInt(Math.floor(Date.now() / 1000) + 30 * 86_400),
    ...terms,
  });
  for (const [i, b] of buyers.entries()) {
    await tools.invite(supplier, id, customers[i]!.address, b.cents, b.promised ?? true);
  }
  await Promise.all(buyers.map((b, i) => (b.units ? tools.order(customers[i]!, id, b.units) : undefined)));
  return { id: Number(id), supplier, customers };
}

export const shot = (name: string) => ({
  path: `${process.env.SHOTS || "test-results/shots"}/${name}.png`,
  fullPage: true,
  animations: "disabled" as const,
});
