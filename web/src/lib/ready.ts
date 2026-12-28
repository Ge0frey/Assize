"use client";
import { confidentialBalanceOfContract, isOperatorContract } from "@zama-fhe/sdk";
import type { Hex } from "viem";
import { useBalance, useReadContract } from "wagmi";
import { chain } from "./chain";
import { ASSIZE, TOKEN } from "./config";
import { isSealed } from "./agreements";
import { useWallet } from "./wallet";

/** Test BNB for a gas limit, at the 1 gwei MetaMask pays on BSC testnet. */
const bnbFor = (gas: number) => BigInt(gas) * 1_000_000_000n;

/**
 * What a wallet must hold for each step. It has to cover a transaction's whole gas limit, which is 1.3 times what the
 * transaction then uses. Read from transactions on testnet on 2026-12-28.
 */
export const BNB = {
  /** Opening, inviting or joining. An invitation is the costliest. */
  small: bnbFor(800_000),
  order: bnbFor(2_400_000),
  /** Closing a period or continuing its refunds, by how many customers that settles. */
  close: (customers: number) => bnbFor(640_000 + 885_000 * customers),
  /** A whole practice run: join, order, then close with three orders. */
  practice: bnbFor(5_500_000),
  /** On top of those for a new wallet: getting test dollars and allowing payments. */
  setup: bnbFor(500_000),
};

/** What a wallet needs before it can order, each read live. */
export function useReady() {
  const { address, chainId } = useWallet();
  const enabled = !!address;
  const zero = "0x0000000000000000000000000000000000000000" as const;
  const bnb = useBalance({ address, chainId: chain.id, query: { enabled, refetchInterval: 4_000 } });
  const balance = useReadContract({
    ...confidentialBalanceOfContract(TOKEN, address ?? zero),
    chainId: chain.id,
    query: { enabled, refetchInterval: 6_000 },
  });
  const permission = useReadContract({
    ...isOperatorContract(TOKEN, address ?? zero, ASSIZE),
    chainId: chain.id,
    query: { enabled, refetchInterval: 6_000 },
  });
  const checks = {
    wallet: enabled,
    network: enabled && chainId === chain.id,
    // The balance is locked. All anyone can see is whether this wallet has ever had one.
    dollars: isSealed(balance.data as Hex | undefined),
    permission: permission.data === true,
  };
  const held = bnb.data?.value ?? 0n;
  const canSend = (needed: bigint) => checks.wallet && checks.network && held >= needed;
  return {
    address,
    bnb: held,
    checks,
    checking: enabled && (bnb.isPending || balance.isPending || permission.isPending),
    canSend,
    canPay: canSend(BNB.order) && checks.dollars && checks.permission,
  };
}
