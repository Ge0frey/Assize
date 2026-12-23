import type { Hex } from "viem";

/** The worked example on the home page. Invented organizations, invented prices. */
export const EXAMPLE = {
  lowest: 35_200,
  heldPercent: 20,
  customers: [
    { id: "marlow", name: "City of Marlow", cents: 41_000, units: 40, promised: true },
    { id: "tarn", name: "Tarn County Schools", cents: 40_200, units: 25, promised: true },
    { id: "elsin", name: "Port Elsin Transit", cents: 39_500, units: 60, promised: true },
    { id: "ashby", name: "Ashby Fire District", cents: 38_800, units: 10, promised: true },
    { id: "quill", name: "Quill Freight", cents: 35_200, units: 50, promised: false },
  ],
} as const;

/** The references these same prices, and Marlow's refund, got in a sample agreement on BSC testnet. */
export const EXAMPLE_REFERENCES: Record<"marlow" | "tarn" | "elsin" | "ashby" | "quill" | "refund", Hex> = {
  marlow: "0x197086162744199a8592d0c25cd1a5c8021ace3ae00000000000000000610400",
  tarn: "0xfb77c603b758276aa243e40935d67f86f115fa29d60000000000000000610400",
  elsin: "0x8d3f27f750a1f27d2155e9d44218dcea4ae04351d50000000000000000610400",
  ashby: "0x1137aee5d60a3be0bba72d4fe9615140d9253f59e20000000000000000610400",
  quill: "0x085ffea59a238c4c5c26569f7367c4c14dd41cf1510000000000000000610400",
  refund: "0xd809d23f65c7ed2fd898eb11e1d7a2514fdba9a9f0ff00000000000000610500",
};
