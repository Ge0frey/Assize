"use client";
import { useSyncExternalStore } from "react";
import { useAccount } from "wagmi";

const never = () => () => {};

/**
 * The connected wallet. Pages are built without a browser, so until this one runs in it the answer is "finding":
 * otherwise a returning visitor would be told to connect a wallet that is already connected.
 */
export function useWallet() {
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  const { address, chainId, isConnecting, isReconnecting } = useAccount();
  return inBrowser
    ? { address, chainId, finding: !address && (isConnecting || isReconnecting) }
    : { address: undefined, chainId: undefined, finding: true };
}
