import type { Metadata } from "next";
import ForgotPasswordFlow from "@/components/passenger-auth/ForgotPasswordFlow";

export const metadata: Metadata = {
  title: "Reset your password | SARJ Worldwide",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <ForgotPasswordFlow />;
}
