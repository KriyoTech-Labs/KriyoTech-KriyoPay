import type { Metadata } from "next";
import { notFound } from "next/navigation";
import IconProductsWorkspace from "@/features/icon-products/workspace";
import { iconProducts, productIconUrl } from "@/lib/icon-products";

type ProductPageProps = { params: Promise<{ product: string }> };

function getProduct(slug: string) {
  const product = iconProducts.find((item) => item.slug === slug);
  if (!product) notFound();
  return product;
}

export async function generateMetadata({
  params,
}: ProductPageProps): Promise<Metadata> {
  const { product } = await params;
  const { name, slug } = getProduct(product);
  return {
    title: name,
    icons: {
      icon: { url: productIconUrl(slug), type: "image/svg+xml", sizes: "any" },
    },
  };
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { product } = await params;
  return <IconProductsWorkspace slug={getProduct(product).slug} />;
}
