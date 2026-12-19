"use client";

import Image from "next/image";
import { useLanguage } from "@/components/language-provider";
import {
  iconProducts,
  productIconUrl,
  type ProductAccess,
} from "@/lib/icon-products";

export function EnabledProductSummary({
  products,
}: {
  products?: ProductAccess;
}) {
  const { t } = useLanguage();
  if (!products)
    return <span className="text-xs text-slate-500">{t("Unavailable")}</span>;

  const enabled = iconProducts.filter(({ slug }) => products[slug]?.enabled);
  if (enabled.length === 0)
    return (
      <span className="text-xs text-slate-500">{t("No products enabled")}</span>
    );

  return (
    <ul
      aria-label={t("Enabled Kriyo products")}
      className="flex min-w-36 flex-wrap gap-1.5"
    >
      {enabled.map(({ slug, name }) => (
        <li
          key={slug}
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-slate-50 px-1.5 py-1 text-xs font-medium text-slate-700"
        >
          <Image src={productIconUrl(slug)} alt="" width={14} height={14} />
          {name}
        </li>
      ))}
    </ul>
  );
}
