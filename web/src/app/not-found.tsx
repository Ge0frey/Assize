import Link from "next/link";
import { Message, Screen } from "@/components/Screen";

export default function NotFound() {
  return (
    <Screen title="Page not found">
      <div className="lead">
        <div className="act">
          <Message title="Nothing at this address" small>
            <p className="say">The link may be mistyped. Every agreement is in the public register.</p>
            <Link className="btn" href="/#register">
              Open the register
            </Link>
          </Message>
        </div>
      </div>
    </Screen>
  );
}
