import { zeroAddress, type Address } from "viem";
import saved from "./deployment.json";

/** `local` points the app at a development chain on this computer, where nothing is encrypted. */
export const LOCAL = process.env.NEXT_PUBLIC_CHAIN === "local";

/** The contracts on BSC testnet, written by `scripts/deploy.mjs`. The variables below point the app at others. */
const deployment = saved as { assize?: Address; starter?: Address };
export const ASSIZE = (process.env.NEXT_PUBLIC_ASSIZE_ADDRESS || deployment.assize || zeroAddress) as Address;
export const STARTER = (process.env.NEXT_PUBLIC_STARTER_ADDRESS || deployment.starter || zeroAddress) as Address;
/** cUSDCMock, Zama's private test dollar on BSC testnet, unless a local one is named. */
export const TOKEN = (process.env.NEXT_PUBLIC_TOKEN_ADDRESS ||
  "0xbD875FBC6048461f703691793049Da082CeF9e78") as Address;

export const RPC_URLS: [string, ...string[]] = LOCAL
  ? [process.env.NEXT_PUBLIC_RPC_URL || "http://127.0.0.1:8545"]
  : [
      process.env.NEXT_PUBLIC_RPC_URL || "https://bsc-testnet-rpc.publicnode.com",
      process.env.NEXT_PUBLIC_RPC_FALLBACK_URL || "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
    ];

export const NETWORK_NAME = LOCAL ? "the local chain" : "BSC testnet";
export const EXPLORER = "https://testnet.bscscan.com";
export const FAUCET = "https://www.bnbchain.org/en/testnet-faucet";
/** BNB Chain's support bot, named in its docs. It asks for no real BNB. */
export const FAUCET_BOT = "https://t.me/bnbchain_official_bot";
/** BNB Chain's own list of faucets, for when the first one refuses. */
export const OTHER_FAUCETS = "https://docs.bnbchain.org/bnb-smart-chain/developers/faucet/";

/** How long a wallet lets Assize collect payments before it has to say yes again. */
export const PERMISSION_DAYS = 7;
/** Refunds the contract sends in one transaction. */
export const REFUNDS_PER_TRANSACTION = 5;
/** With fewer ordering customers than this, a refund could hint at whose price was lowest. */
export const FEW_CUSTOMERS = 4;
