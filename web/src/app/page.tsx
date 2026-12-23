import Link from "next/link";
import { Tight } from "@/components/Text";
import { Home } from "@/screens/Home";

export default function Page() {
  return (
    <>
      <Home />
      <div className="closing">
        <div>
          <div>
            <p className="display">
              <Tight>Find a broken promise, and get refunded.</Tight>
            </p>
            <Link className="btn" href="/ready?need=pay&next=%2Fpractice">
              Try it with your wallet
            </Link>
          </div>
          <p className="small">
            Runs on BNB Smart Chain testnet, with prices sealed by Zama’s encryption. Test dollars have no value, and
            every organization shown is a sample.
          </p>
        </div>
      </div>
    </>
  );
}
