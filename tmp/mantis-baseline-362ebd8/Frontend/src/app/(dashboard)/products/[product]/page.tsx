import type { Metadata } from "next";
import { notFound } from "next/navigation";
import IconProductsWorkspace from "@/features/icon-products/workspace";
import { iconProducts, productIconUrl } from "@/lib/icon-products";

type ProductPageProps = { params: { product: string } };

function getProduct(slug: string) {
  const product = iconProducts.find(item => item.slug === slug);
  if (!product) notFound();
  return product;
}

export function generateMetadata({ params }: ProductPageProps): Metadata {
  const { name, slug } = getProduct(params.product);
  return {
    title: name,
    icons: { icon: { url: productIconUrl(slug), type: "image/svg+xml", sizes: "any" } },
  };
}

export default function ProductPage({ params }: ProductPageProps) {
  return <IconProductsWorkspace slug={getProduct(params.product).slug} />;
}
