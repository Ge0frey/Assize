import type { Address } from "viem";
import { LOCAL } from "./config";
import saved from "./samples.json";

/**
 * The organizations in the demo are invented and run by the Assize team. Their wallets are listed here so the
 * app can show a name and always label it as a sample.
 */
type Samples = { names: Record<string, string>; practiceSuppliers: string[] };
const local = LOCAL && process.env.NEXT_PUBLIC_LOCAL_SAMPLES; // the local chain has its own wallets
const data = local ? (JSON.parse(local) as Samples) : (saved as Samples);
const names = new Map(Object.entries(data.names).map(([address, name]) => [address.toLowerCase(), name]));
const practice = new Set(data.practiceSuppliers.map((address) => address.toLowerCase()));

export const sampleName = (address: Address | undefined) => address && names.get(address.toLowerCase());
export const isPracticeSupplier = (address: Address) => practice.has(address.toLowerCase());
