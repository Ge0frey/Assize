import type { Address } from "viem";

/**
 * Prices are whole US cents. Amounts of money are token units with 6 decimals, so one cent is 10,000 of them
 * and a share of a payment is always exact.
 */
export const UNITS_PER_CENT = 10_000n;

export const centsToMoney = (cents: number) => BigInt(cents) * UNITS_PER_CENT;
export const payment = (cents: number, units: number) => centsToMoney(cents) * BigInt(units);
export const heldShare = (money: bigint, percent: number) => (money * BigInt(percent)) / 100n;

/** Dollars, with cents only when there are some: $2,320 or $4.10. Never rounded. */
export function dollars(money: bigint): string {
  const sign = money < 0n ? "-" : "";
  const value = money < 0n ? -money : money;
  const whole = (value / 1_000_000n).toLocaleString("en-US");
  const rest = (value % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return `${sign}$${whole}${rest ? `.${rest.padEnd(2, "0")}` : ""}`;
}
export const price = (cents: number) => dollars(centsToMoney(cents));

/** Reads "352", "$1,352.50" or "0.41" as whole cents. Returns undefined when it isn't a price. */
export function readPrice(text: string): number | undefined {
  const match = /^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) return undefined;
  const cents = Number(match[1]!.replaceAll(",", "")) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents > 0 && cents < 2 ** 32 - 1 ? cents : undefined;
}

export const shortAddress = (address: Address) => `${address.slice(0, 6)}…${address.slice(-4)}`;

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

/** "tablet" → "tablets", "box" → "boxes", "supply" → "supplies". Units are typed by suppliers, in English. */
export function pluralUnit(unit: string): string {
  if (/[^aeiou]y$/i.test(unit)) return `${unit.slice(0, -1)}ies`;
  return /(s|x|z|ch|sh)$/i.test(unit) ? `${unit}es` : `${unit}s`;
}

export function duration(seconds: number): string {
  for (const [size, name] of [
    [86_400, "day"],
    [3_600, "hour"],
    [60, "minute"],
  ] as const) {
    if (seconds >= size && seconds % size === 0) return plural(seconds / size, name);
  }
  return plural(seconds, "second");
}

export const day = (date: Date) =>
  date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
export const clock = (date: Date) => date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
export const inWords = (count: number) => NUMBERS[count] ?? count.toLocaleString("en-US");
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
