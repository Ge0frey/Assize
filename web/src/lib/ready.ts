"use client";
import { confidentialBalanceOfContract, isOperatorContract } from "@zama-fhe/sdk";
import type { Hex } from "viem";
import { useBalance, useReadContract } from "wagmi";
import { chain } from "./chain";
import { ASSIZE, TOKEN } from "./config";
import { isSealed } from "./agreements";
import { useWallet } from "./wallet";

/** Enough test BNB for the costliest transaction, closing with five refunds, which takes about 0.0005 on testnet. */
const ENOUGH_BNB = 600_000_000_000_000n; // 0.0006

/** The five things a wallet needs before it can order, each read live. */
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
    fees: (bnb.data?.value ?? 0n) >= ENOUGH_BNB,
    // The balance is locked. All anyone can see is whether this wallet has ever had one.
    dollars: isSealed(balance.data as Hex | undefined),
    permission: permission.data === true,
  };
  return {
    address,
    bnb: bnb.data?.value,
    checks,
    checking: enabled && (bnb.isPending || balance.isPending || permission.isPending),
    canSend: checks.wallet && checks.network && checks.fees,
    canPay: Object.values(checks).every(Boolean),
  };
}
