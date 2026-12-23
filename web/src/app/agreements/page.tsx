import type { Metadata } from "next";
import { Suspense } from "react";
import { MyAgreements } from "@/screens/MyAgreements";

export const metadata: Metadata = { title: "My agreements" };

export default function Page() {
  return (
    <Suspense>
      <MyAgreements />
    </Suspense>
  );
}
