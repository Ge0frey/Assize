import type { Metadata } from "next";
import { Suspense } from "react";
import { AgreementPage } from "@/screens/AgreementPage";

export const metadata: Metadata = { title: "Public agreement page" };

export default function Page() {
  return (
    <Suspense>
      <AgreementPage />
    </Suspense>
  );
}
