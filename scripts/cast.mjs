// The sample organizations. All invented, and all run by the Assize team from one testnet-only phrase.
import { sampleWallet } from "./lib.mjs";

const names = {
  corrin: [0, "Corrin Devices"],
  halden: [1, "Halden Paper Supply"],
  marlow: [3, "City of Marlow"],
  tarn: [4, "Tarn County Schools"],
  elsin: [5, "Port Elsin Transit"],
  ashby: [6, "Ashby Fire District"],
  quill: [7, "Quill Freight"],
  westbrook: [8, "Westbrook Library District"],
  holt: [9, "Holt River Water Authority"],
  dunmore: [10, "Dunmore County Clerk"],
  inspector: [11, "Marlow Inspector’s Office"],
};

/** Practice agreements are prepared in lanes that share no wallet, so several can be made at once. */
export const LANES = 4;
const lane = (n) => ({
  supplier: { wallet: sampleWallet(20 + n * 3), name: `Practice supplier ${n + 1}` },
  promised: { wallet: sampleWallet(21 + n * 3), name: "Practice buyer A" },
  lower: { wallet: sampleWallet(22 + n * 3), name: "Practice buyer B" },
});
export const lanes = () => Array.from({ length: LANES }, (_, n) => lane(n));

export const cast = Object.fromEntries(
  Object.entries(names).map(([key, [index, name]]) => [key, { wallet: sampleWallet(index), name }]),
);
