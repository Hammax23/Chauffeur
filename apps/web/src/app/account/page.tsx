import type { Metadata } from "next";
import AccountGate from "@/components/passenger-auth/AccountGate";

export const metadata: Metadata = {
  title: "Your account | SARJ Worldwide",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <AccountGate />;
}
