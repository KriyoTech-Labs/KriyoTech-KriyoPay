import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Authentication | KriyoConnect",
  description: "Sign in to your KriyoConnect account",
};

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
