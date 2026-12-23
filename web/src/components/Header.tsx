"use client";
import Image from "next/image";
import Link from "next/link";
import { LOCAL } from "@/lib/config";
import { shortAddress } from "@/lib/format";
import { useNames } from "@/lib/labels";
import { useWallet } from "@/lib/wallet";

export function Header() {
  const { address } = useWallet();
  const nameOf = useNames();
  const me = address && nameOf(address);
  return (
    <header className="bar">
      <Link className="logo" href="/">
        <Image src="/logo-primary.svg" alt="Assize" width={132} height={28} priority unoptimized />
      </Link>
      <nav aria-label="Main">
        <Link href="/#register">Public register</Link>
        <Link href="/agreements">My agreements</Link>
      </nav>
      <p className="me">
        {address ? (
          <>
            <b>{me?.known ? me.name : "Your wallet"}</b> <span>{shortAddress(address)}</span>
          </>
        ) : (
          <Link href="/ready">Connect your wallet</Link>
        )}
        {LOCAL && <span className="tag">Local chain, nothing is encrypted</span>}
      </p>
    </header>
  );
}
