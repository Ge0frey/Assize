"use client";
import { useQuery } from "@tanstack/react-query";
import { getPublicClient } from "wagmi/actions";
import { zeroHash, type Address, type Hex } from "viem";
import { assizeAbi } from "./abi";
import { ACCESS_LIST, wagmiConfig } from "./chain";
import { ASSIZE } from "./config";
import { isPracticeSupplier } from "./samples";

/** Everything here is public: terms, addresses, times, and the references of locked values. */

export type Terms = {
  product: string;
  unit: string;
  minUnits: number;
  maxUnits: number;
  heldPercent: number;
  openToJoin: boolean;
  shortestPeriod: number;
  endsAt: number;
};
export type Period = {
  number: number;
  openedAt: number;
  /** 0 while the period is open. */
  closedAt: number;
  orders: number;
  settled: number;
  finished: boolean;
  allPaidInFull: Hex;
};
export type Customer = { address: Address; joined: boolean; price: Hex; promised: Hex };
export type Order = {
  customer: Address;
  price: Hex;
  units: Hex;
  held: Hex;
  lastPaid: Hex;
  refund: Hex;
  refundedInFull: Hex;
};
export type Summary = {
  id: number;
  supplier: Address;
  practice: boolean;
  currentPeriod: number;
  sharedPrice: Hex;
  customerCount: number;
  terms: Terms;
  current: Period;
  previous?: Period;
};
export type Agreement = Summary & { periods: Period[]; customers: Customer[] };

/** How many periods a page looks back. */
const LOOK_BACK = 12;
const REFRESH = 4_000;

const client = () => getPublicClient(wagmiConfig)!;
const at = { address: ASSIZE, abi: assizeAbi } as const;

export const isSealed = (reference: Hex | undefined): reference is Hex => !!reference && reference !== zeroHash;

async function loadPeriod(id: number, number: number): Promise<Period> {
  const p = await client().readContract({ ...at, functionName: "getPeriod", args: [BigInt(id), BigInt(number)] });
  return { ...p, number, openedAt: Number(p.openedAt), closedAt: Number(p.closedAt) };
}

async function loadSummary(id: number): Promise<Summary> {
  const [a, customerCount] = await client().readContract({ ...at, functionName: "getAgreement", args: [BigInt(id)] });
  const [current, previous] = await Promise.all([
    loadPeriod(id, a.currentPeriod),
    a.currentPeriod > 1 ? loadPeriod(id, a.currentPeriod - 1) : undefined,
  ]);
  return {
    id,
    supplier: a.supplier,
    practice: isPracticeSupplier(a.supplier),
    currentPeriod: a.currentPeriod,
    sharedPrice: a.sharedPrice,
    customerCount: Number(customerCount),
    terms: { ...a.terms, endsAt: Number(a.terms.endsAt) },
    current,
    previous,
  };
}

async function loadCustomer(id: number, address: Address): Promise<Customer | undefined> {
  const c = await client().readContract({ ...at, functionName: "getCustomer", args: [BigInt(id), address] });
  return c.membership === 0
    ? undefined
    : { address, joined: c.membership === 2, price: c.price, promised: c.promised };
}

export async function loadOrder(id: number, period: number, customer: Address): Promise<Order | undefined> {
  const { exists, ...order } = await client().readContract({
    ...at,
    functionName: "getOrder",
    args: [BigInt(id), BigInt(period), customer],
  });
  return exists ? { customer, ...order } : undefined;
}

export type Listing = Summary & { locks: Hex[] };

/** Every agreement, newest first, with the price references of its first customers. */
export async function loadRegister(): Promise<Listing[]> {
  const count = Number(await client().readContract({ ...at, functionName: "agreementCount" }));
  return Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const id = count - i;
      const [summary, addresses] = await Promise.all([
        loadSummary(id),
        client().readContract({ ...at, functionName: "customersOf", args: [BigInt(id)] }),
      ]);
      const customers = await Promise.all(addresses.slice(0, 7).map((address) => loadCustomer(id, address)));
      return { ...summary, locks: customers.flatMap((c) => (c ? [c.price] : [])) };
    }),
  );
}

/** A practice agreement nobody has joined yet: its two sample buyers have ordered, one at a lower price. */
export const isUnusedPractice = (a: Summary, now: number) =>
  a.practice &&
  a.terms.openToJoin &&
  a.terms.endsAt > now &&
  a.currentPeriod === 1 &&
  a.current.orders === 2 &&
  a.customerCount === 2;

export const canClose = (a: Summary, now: number) =>
  a.current.orders > 0 && now >= a.current.openedAt + a.terms.shortestPeriod;

export function useRegister() {
  return useQuery({ queryKey: ["chain", "register"], queryFn: loadRegister, refetchInterval: 15_000 });
}

export function useAgreement(id: number | undefined) {
  return useQuery({
    queryKey: ["chain", "agreement", id],
    enabled: id !== undefined,
    refetchInterval: REFRESH,
    queryFn: async (): Promise<Agreement | null> => {
      const count = await client().readContract({ ...at, functionName: "agreementCount" });
      if (id === undefined || BigInt(id) > count) return null;
      const summary = await loadSummary(id);
      const first = Math.max(1, summary.currentPeriod - LOOK_BACK);
      const older = Array.from({ length: Math.max(0, summary.currentPeriod - 1 - first) }, (_, i) => first + i);
      const addresses = await client().readContract({ ...at, functionName: "customersOf", args: [BigInt(id)] });
      const [past, customers] = await Promise.all([
        Promise.all(older.map((number) => loadPeriod(id, number))),
        Promise.all(addresses.map((address) => loadCustomer(id, address))),
      ]);
      return {
        ...summary,
        periods: [...past, ...(summary.previous ? [summary.previous] : []), summary.current],
        customers: customers.filter((c) => c !== undefined),
      };
    },
  });
}

/** Everyone's order in one period, in the order they first ordered. */
export function useOrders(id: number | undefined, period: number | undefined) {
  return useQuery({
    queryKey: ["chain", "orders", id, period],
    enabled: id !== undefined && period !== undefined,
    refetchInterval: REFRESH,
    queryFn: async () => {
      const who = await client().readContract({
        ...at,
        functionName: "orderedIn",
        args: [BigInt(id!), BigInt(period!)],
      });
      return (await Promise.all(who.map((customer) => loadOrder(id!, period!, customer)))).filter(
        (order) => order !== undefined,
      );
    },
  });
}

/** One customer's orders, newest period first. */
export function useMyOrders(agreement: Agreement | null | undefined, customer: Address | undefined) {
  return useQuery({
    queryKey: ["chain", "my-orders", agreement?.id, agreement?.currentPeriod, customer],
    enabled: !!agreement && !!customer,
    refetchInterval: REFRESH,
    queryFn: async () => {
      const found = await Promise.all(
        agreement!.periods.map(async ({ number }) => ({
          number,
          order: await loadOrder(agreement!.id, number, customer!),
        })),
      );
      return new Map(found.flatMap(({ number, order }) => (order ? [[number, order] as const] : [])));
    },
  });
}

export function useMyAgreements(address: Address | undefined) {
  return useQuery({
    queryKey: ["chain", "mine", address],
    enabled: !!address,
    refetchInterval: 10_000,
    queryFn: async () => {
      const [buys, supplies] = await Promise.all(
        (["boughtBy", "suppliedBy"] as const).map((functionName) =>
          client().readContract({ ...at, functionName, args: [address!] }),
        ),
      );
      const [buying, supplying] = await Promise.all([
        Promise.all(
          [...buys!].reverse().map(async (id) => {
            const agreement = await loadSummary(Number(id));
            const [now, before] = await Promise.all([
              loadOrder(agreement.id, agreement.currentPeriod, address!),
              agreement.previous && loadOrder(agreement.id, agreement.currentPeriod - 1, address!),
            ]);
            return { agreement, now, before };
          }),
        ),
        Promise.all([...supplies!].reverse().map((id) => loadSummary(Number(id)))),
      ]);
      return { buying, supplying };
    },
  });
}

const accessListAbi = [
  {
    type: "function",
    name: "getUserDecryptionDelegationExpirationDate",
    stateMutability: "view",
    inputs: [
      { name: "delegator", type: "address" },
      { name: "delegate", type: "address" },
      { name: "contractAddress", type: "address" },
    ],
    outputs: [{ type: "uint64" }],
  },
] as const;

/** When `inspector` stops being able to open `agency`'s records, in seconds. 0 if it was never invited. */
export const accessEnds = async (agency: Address, inspector: Address) =>
  Number(
    await client().readContract({
      address: ACCESS_LIST,
      abi: accessListAbi,
      functionName: "getUserDecryptionDelegationExpirationDate",
      args: [agency, inspector, ASSIZE],
    }),
  );

/** Every customer in the register that has invited this wallet as its inspector. */
export function useInspecting(inspector: Address | undefined) {
  return useQuery({
    queryKey: ["chain", "inspecting", inspector],
    enabled: !!inspector,
    refetchInterval: 20_000,
    queryFn: async () => {
      const count = Number(await client().readContract({ ...at, functionName: "agreementCount" }));
      const lists = await Promise.all(
        Array.from({ length: count }, (_, i) =>
          client().readContract({ ...at, functionName: "customersOf", args: [BigInt(i + 1)] }),
        ),
      );
      const agencies = [...new Set(lists.flat())];
      const ends = await Promise.all(agencies.map((agency) => accessEnds(agency, inspector!)));
      return agencies.flatMap((agency, i) => (ends[i]! > 0 ? [{ agency, endsAt: ends[i]! }] : []));
    },
  });
}

export type AgencyRecord = {
  agreementId: number;
  supplier: Address;
  product: string;
  unit: string;
  period: number;
  price: Hex;
  promised: Hex;
  order?: Order;
};

/** Every period an agency ordered in, newest first, across all its agreements. */
export async function loadRecords(agency: Address): Promise<AgencyRecord[]> {
  const ids = await client().readContract({ ...at, functionName: "boughtBy", args: [agency] });
  const records = await Promise.all(
    [...ids].reverse().map(async (big) => {
      const id = Number(big);
      const [a, customer] = await Promise.all([loadSummary(id), loadCustomer(id, agency)]);
      if (!customer) return [];
      const first = Math.max(1, a.currentPeriod - LOOK_BACK);
      const numbers = Array.from({ length: a.currentPeriod - first + 1 }, (_, i) => a.currentPeriod - i);
      const orders = await Promise.all(numbers.map((number) => loadOrder(id, number, agency)));
      const base = { agreementId: id, supplier: a.supplier, product: a.terms.product, unit: a.terms.unit };
      const { price, promised } = customer;
      const ordered = numbers.flatMap((period, i) => {
        const order = orders[i];
        return order ? [{ ...base, period, price: order.price, promised, order }] : [];
      });
      return ordered.length > 0 ? ordered : [{ ...base, period: a.currentPeriod, price, promised }];
    }),
  );
  return records.flat();
}
