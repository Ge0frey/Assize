"use client";
import { useSyncExternalStore } from "react";
import type { Address } from "viem";
import { useAccount } from "wagmi";
import { getWalletClient } from "wagmi/actions";
import { chain, wagmiConfig } from "./chain";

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

/** The wallet still refuses this account after being asked to connect it again. */
export class AccountRefusedError extends Error {
  override name = "AccountRefusedError";
  constructor() {
    super("Your wallet won’t let Assize use this account. Disconnect this site inside your wallet, then connect again.");
  }
}

/** Whether a wallet answered 4100, "not authorized", anywhere in this error's chain of causes. */
function refusedAccount(error: unknown) {
  for (let e = error, depth = 0; e && depth < 10; e = (e as { cause?: unknown }).cause, depth++) {
    if ((e as { code?: unknown }).code === 4100) return true;
  }
  return false;
}

/**
 * Asks the wallet for something that needs its account. When a site adds a network, MetaMask 13.55 and later can
 * allow the network without the account, then refuse every request there while still showing the site as connected
 * (MetaMask/metamask-extension#47773). Connecting once more on that network repairs it, so that is tried once.
 */
export async function withAccount<T>(address: Address, request: () => Promise<T>, onReconnect?: () => void): Promise<T> {
  try {
    return await request();
  } catch (error) {
    if (!refusedAccount(error)) throw error;
    onReconnect?.();
    const wallet = await getWalletClient(wagmiConfig, { chainId: chain.id });
    await wallet.requestPermissions({ eth_accounts: {} });
    const allowed = await wallet.getAddresses();
    if (!allowed.some((a) => a.toLowerCase() === address.toLowerCase())) throw new AccountRefusedError();
    try {
      return await request();
    } catch (again) {
      throw refusedAccount(again) ? new AccountRefusedError() : again;
    }
  }
}
