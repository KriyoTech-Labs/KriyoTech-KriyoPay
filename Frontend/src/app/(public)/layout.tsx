import { Metadata } from "next";
import { productName, productTagline } from "@/lib/product-brand";

export const metadata: Metadata = {
  title: productName,
  description: productTagline,
};

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
