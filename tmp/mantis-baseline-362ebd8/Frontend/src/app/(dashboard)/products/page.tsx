import type { Metadata } from "next";
import IconProductsWorkspace from "@/features/icon-products/workspace";
import { productSectionTitle } from "@/lib/icon-products";

export const metadata: Metadata = { title: productSectionTitle };

export default function ProductsPage() {
  return <IconProductsWorkspace />;
}
