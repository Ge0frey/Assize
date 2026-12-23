import type { Metadata } from "next";
import { Suspense } from "react";
import { OpenAgreement } from "@/screens/OpenAgreement";

export const metadata: Metadata = { title: "Open an agreement" };

export default function Page() {
  return (
    <Suspense>
      <OpenAgreement />
    </Suspense>
  );
}
