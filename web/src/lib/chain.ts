import { cleartext, type GenericStorage } from "@zama-fhe/sdk";
import { anvil, bscTestnet as bscTestnetFhe } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";
import { createConfig as createZamaConfig } from "@zama-fhe/react-sdk/wagmi";
import { createConfig, fallback, http, injected } from "wagmi";
import { bscTestnet, foundry } from "wagmi/chains";
import { LOCAL, RPC_URLS } from "./config";

export const chain = LOCAL ? foundry : bscTestnet;
/** Zama's access list, where a customer lets its inspector open the same values. */
export const ACCESS_LIST = (LOCAL ? anvil : bscTestnetFhe).aclContractAddress;

export const wagmiConfig = createConfig({
  chains: [chain],
  connectors: [injected()],
  transports: {
    [foundry.id]: http(RPC_URLS[0], { batch: true }),
    [bscTestnet.id]: fallback(RPC_URLS.map((url) => http(url, { retryCount: 2, timeout: 10_000 }))),
  },
  batch: { multicall: { batchSize: 8_192 } },
  ssr: true,
});

/** Permission to open values lasts as long as the tab: one signature, then nothing left behind. */
const tabStorage: GenericStorage = {
  async get<T>(key: string) {
    const saved = typeof sessionStorage === "undefined" ? null : sessionStorage.getItem(key);
    return saved === null ? null : (JSON.parse(saved) as T);
  },
  async set(key, value) {
    sessionStorage.setItem(key, JSON.stringify(value));
  },
  async delete(key) {
    sessionStorage.removeItem(key);
  },
};

/** The local node signs for its own gateway. `scripts/local.mjs` reads its settings and passes them here. */
const localFhe = JSON.parse(process.env.NEXT_PUBLIC_LOCAL_FHE || "{}") as Partial<typeof anvil>;

export const zamaConfig = LOCAL
  ? createZamaConfig({
      chains: [{ ...anvil, ...localFhe, network: RPC_URLS[0] }],
      wagmiConfig,
      relayers: { [anvil.id]: cleartext() },
      permitStorage: tabStorage,
      permitTTL: 1,
    })
  : createZamaConfig({
      chains: [{ ...bscTestnetFhe, network: RPC_URLS[0] }],
      wagmiConfig,
      relayers: { [bscTestnetFhe.id]: web({ batchRpcCalls: true, timeout: 180_000 }) },
      permitStorage: tabStorage,
      permitTTL: 1,
    });
