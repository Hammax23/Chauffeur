import type { Metadata } from "next";
import { Suspense } from "react";
import RegisterFlow from "@/components/passenger-auth/RegisterFlow";

export const metadata: Metadata = {
  title: "Create your account | SARJ Worldwide",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <Suspense fallback={null}>
      <RegisterFlow />
    </Suspense>
  );
}
