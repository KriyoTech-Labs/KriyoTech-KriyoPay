"use client";
import { productName } from "@/lib/product-brand";
import { brandColors } from "@/lib/brand-colors";

const brand = {
  slug: "",
  name: "KriyoTech Labs",
  product_name: productName,
  primary_color: brandColors.green,
  support_email: "info@kriyotechlabs.com",
  is_platform: true,
};
export const usePartnerBrand = () => brand;
export function ProductName() {
  return <>{productName}</>;
}
export function PartnerBrandProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
