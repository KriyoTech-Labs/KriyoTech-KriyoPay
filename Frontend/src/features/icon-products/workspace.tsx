"use client";

import { useContext } from "react";
import Image from "next/image";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { EnterprisePage } from "@/components/enterprise-page";
import { useLanguage } from "@/components/language-provider";
import { AppLink } from "@/components/product-ui";
import { MainCard } from "@/mantis/components/main-card";
import { WorkspaceAccessContext } from "@/components/workspace-access-context";
import {
  iconProducts,
  iconProductsPath,
  productIconUrl,
  productSectionTitle,
  type IconProduct,
} from "@/lib/icon-products";
import {
  availableProductWorkflows,
  isProductEnabled,
} from "@/lib/navigation-access";

export default function IconProductsWorkspace({
  slug,
}: {
  slug?: IconProduct["slug"];
}) {
  const access = useContext(WorkspaceAccessContext);
  const { t } = useLanguage();
  const product = iconProducts.find((item) => item.slug === slug);

  if (product) {
    const workflows = availableProductWorkflows(product, access);
    return (
      <EnterprisePage
        title={`${product.name} · ${t(product.title)}`}
        description={product.description}
        titleIcon={
          <Image
            src={productIconUrl(product.slug)}
            alt=""
            width={32}
            height={32}
            className="shrink-0"
          />
        }
        actions={
          <AppLink
            href={iconProductsPath}
            className="inline-flex items-center gap-2 text-sm font-semibold"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            {t("All products")}
          </AppLink>
        }
      >
        <MainCard
          component="section"
          withContent
          contentSX={{ p: 2.5, "&:last-child": { pb: 2.5 } }}
          aria-labelledby="icon-product-workflows"
        >
          <p className="text-sm text-slate-600">{t(product.department)}</p>
          <h2
            id="icon-product-workflows"
            className="mt-1 text-lg font-semibold"
          >
            {t("Workflows")}
          </h2>
          {workflows.length > 0 ? (
            <ul className="mt-3 divide-y divide-line">
              {workflows.map(({ href, label }) => (
                <li key={href}>
                  <AppLink
                    href={href}
                    className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold"
                  >
                    {t(label)} <ArrowRight size={16} aria-hidden="true" />
                  </AppLink>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-slate-600">
              {t(
                "Your current workspace access does not include any workflows for this product.",
              )}
            </p>
          )}
        </MainCard>
      </EnterprisePage>
    );
  }

  const enabledProducts = iconProducts.filter((item) =>
    isProductEnabled(access, item.slug),
  );
  return (
    <EnterprisePage
      title={productSectionTitle}
      description="Open a product to find the workflows available in your workspace."
    >
      {!enabledProducts.length && (
        <p>{t("Your company does not have any Kriyo products enabled.")}</p>
      )}
      <ul
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
        aria-label={t(productSectionTitle)}
      >
        {enabledProducts.map(
          ({ slug, name, title, department, description }) => (
            <li key={slug}>
              <MainCard
                component="article"
                withContent
                contentSX={{ p: 2.5, "&:last-child": { pb: 2.5 } }}
                sx={{ height: "100%" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <h2 className="flex items-center gap-2 text-xl font-semibold text-ink">
                    <Image
                      src={productIconUrl(slug)}
                      alt=""
                      width={28}
                      height={28}
                      className="shrink-0"
                    />
                    {name}
                  </h2>
                  <span className="text-xs font-medium text-slate-600">
                    {t(department)}
                  </span>
                </div>
                <p className="mt-1 text-sm font-semibold text-ink">
                  {t(title)}
                </p>
                <p className="mb-4 mt-2 text-sm leading-6 text-slate-600">
                  {t(description)}
                </p>
                <AppLink
                  href={`${iconProductsPath}/${slug}`}
                  className="mt-auto inline-flex min-h-11 items-center gap-2 self-start text-sm font-semibold"
                  aria-label={`${t("Open")} ${name}`}
                >
                  {t("Open product")}{" "}
                  <ArrowRight size={16} aria-hidden="true" />
                </AppLink>
              </MainCard>
            </li>
          ),
        )}
      </ul>
    </EnterprisePage>
  );
}
