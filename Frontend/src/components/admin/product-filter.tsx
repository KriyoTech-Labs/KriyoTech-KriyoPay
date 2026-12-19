"use client";

import { UiSelect } from "@/components/admin/admin-ui";
import { useLanguage } from "@/components/language-provider";
import { iconProducts, type ProductSlug } from "@/lib/icon-products";

export function ProductFilter({
  value,
  onChange,
}: {
  value: ProductSlug | "";
  onChange: (product: ProductSlug | "") => void;
}) {
  const { t } = useLanguage();
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
      {t("Filter by enabled product")}
      <UiSelect
        value={value}
        onChange={(event) => {
          const selection = event.target.value;
          onChange(
            iconProducts.find((product) => product.slug === selection)?.slug ??
              "",
          );
        }}
      >
        <option value="">{t("No product filter")}</option>
        {iconProducts.map(({ slug, name }) => (
          <option key={slug} value={slug}>
            {name}
          </option>
        ))}
      </UiSelect>
    </label>
  );
}
