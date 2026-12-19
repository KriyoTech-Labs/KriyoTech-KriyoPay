import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin Console | KriyoConnect",
  description: "KriyoConnect Administration Panel",
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
