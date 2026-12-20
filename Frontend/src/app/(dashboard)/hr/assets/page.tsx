"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Boxes, ClipboardList, Laptop, Search, Wrench } from "lucide-react";
import {
  HRPanelHeading,
  hrField as field,
  hrCard,
  hrButton,
  hrSecondary,
} from "@/components/hr-workspace";
import { HRPageOverview, HRPageTabs } from "@/components/hr-page-overview";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Asset = {
  id: string;
  asset_tag: string;
  name: string;
  category: string;
  serial_number: string;
  employee_id: string | null;
  employee_name: string | null;
  status: string;
  assigned_on: string | null;
  notes: string;
};
type Employee = {
  id: string;
  full_name: string;
  employee_code: string;
  status: string;
};

export default function HREmployeeAssetsPage() {
  const { t } = useLanguage();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [view, setView] = useState<"records" | "new">("records");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [assetResponse, employeeResponse] = await Promise.all([
        apiFetch("/hr/assets"),
        apiFetch("/hr/employees?page_size=100"),
      ]);
      const assetBody = await assetResponse.json();
      if (!assetResponse.ok)
        throw new Error(
          assetBody.detail ||
            assetBody.error ||
            "Could not load employee assets.",
        );
      setAssets(assetBody);
      if (employeeResponse.ok) {
        const employeeBody = await employeeResponse.json();
        setEmployees(
          employeeBody.results.filter(
            (employee: Employee) => employee.status === "ACTIVE",
          ),
        );
        setCanManage(true);
      } else {
        setEmployees([]);
        setCanManage(false);
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load employee assets.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const payload = Object.fromEntries(values.entries());
      if (!payload.employee_id) delete payload.employee_id;
      const response = await apiFetch("/hr/assets", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || "Could not save asset.");
      form.reset();
      setMessage(t("Employee asset saved."));
      setView("records");
      setSearch("");
      setStatus("ALL");
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not save asset.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function updateAsset(asset: Asset, payload: object) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/assets/${asset.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || "Could not update asset.");
      setMessage(t("Asset updated."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not update asset.",
      );
    } finally {
      setBusy(false);
    }
  }

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const visible = assets.filter(
    (asset) =>
      (status === "ALL" || asset.status === status) &&
      [
        asset.name,
        asset.asset_tag,
        asset.category,
        asset.employee_name || "",
      ].some((value) =>
        value.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview
        title="Employee assets"
        description="Track HR equipment and employee assignments across your workspace."
        metrics={[
          { label: "Total assets", value: assets.length, icon: Boxes },
          {
            label: "Assigned",
            value: assets.filter((asset) => asset.status === "ASSIGNED").length,
            icon: Laptop,
          },
          {
            label: "Available",
            value: assets.filter((asset) => asset.status === "AVAILABLE")
              .length,
            icon: ClipboardList,
          },
          {
            label: "In repair",
            value: assets.filter((asset) => asset.status === "REPAIR").length,
            icon: Wrench,
          },
        ]}
        action={canManage && <button type="button" className={hrButton} onClick={() => setView("new")}>{t("Add asset")}</button>}
      />
      {canManage && <HRPageTabs value={view} onChange={setView} items={[
        { id: "records", label: "Inventory", icon: Boxes },
        { id: "new", label: "Add asset", icon: Laptop },
      ]} />}
      {message && (
        <WorkflowFeedback message={message} onRefresh={() => void load()} />
      )}
      {loading ? (
        <ContentSkeleton variant="cards" label={t("Loading assets")} />
      ) : (
        <div className="space-y-5">
          {(!canManage || view === "records") && <section className={hrCard}>
            <HRPanelHeading
              title="Inventory"
              description="Review equipment details, assignments, and status."
              icon={Boxes}
            />
            <div className="mt-5 flex flex-wrap gap-2">
              <label className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3 text-slate-500">
                <Search size={16} />
                <input
                  aria-label={t("Search assets")}
                  placeholder={t("Search assets")}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                />
              </label>
              <select
                aria-label={t("Filter by status")}
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm"
              >
                {["ALL", "AVAILABLE", "ASSIGNED", "REPAIR", "RETIRED"].map(
                  (value) => (
                    <option key={value} value={value}>
                      {t(value)}
                    </option>
                  ),
                )}
              </select>
            </div>
            <div className="mt-4 space-y-3">
              {visible.map((asset) => (
                <article
                  key={asset.id}
                  className="rounded-xl border border-slate-200/70 bg-slate-50/50 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-slate-900">
                        {asset.name}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {asset.asset_tag} · {asset.category}
                      </p>
                    </div>
                    <span
                      className={
                        asset.status === "ASSIGNED" ||
                        asset.status === "AVAILABLE"
                          ? "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800"
                          : "rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800"
                      }
                    >
                      {t(asset.status)}
                    </span>
                  </div>
                  <p className="mt-3 text-sm text-slate-600">
                    {asset.employee_name
                      ? t("Assigned to") + ": " + asset.employee_name
                      : t("Unassigned")}
                    {asset.assigned_on
                      ? " · " + new Date(asset.assigned_on).toLocaleDateString()
                      : ""}
                  </p>
                  {asset.serial_number && (
                    <p className="mt-1 text-xs text-slate-500">
                      {t("Serial")} · {asset.serial_number}
                    </p>
                  )}
                  {asset.notes && (
                    <p className="mt-2 text-sm text-slate-600">{asset.notes}</p>
                  )}
                  {canManage && (
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-200 pt-3">
                      <select
                        aria-label={
                          t("Assigned employee") + " " + asset.asset_tag
                        }
                        disabled={busy || asset.status === "RETIRED"}
                        value={asset.employee_id || ""}
                        onChange={(event) =>
                          void updateAsset(
                            asset,
                            event.target.value
                              ? { employee_id: event.target.value }
                              : { status: "AVAILABLE" },
                          )
                        }
                        className={hrSecondary + " max-w-full"}
                      >
                        <option value="">{t("Unassigned")}</option>
                        {employees.map((employee) => (
                          <option key={employee.id} value={employee.id}>
                            {employee.full_name}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={t("Asset status") + " " + asset.asset_tag}
                        disabled={busy}
                        value={asset.status}
                        onChange={(event) =>
                          void updateAsset(asset, {
                            status: event.target.value,
                          })
                        }
                        className={hrSecondary}
                      >
                        {["AVAILABLE", "ASSIGNED", "REPAIR", "RETIRED"].map(
                          (value) => (
                            <option
                              key={value}
                              value={value}
                              disabled={
                                value === "ASSIGNED" && !asset.employee_id
                              }
                            >
                              {t(value)}
                            </option>
                          ),
                        )}
                      </select>
                    </div>
                  )}
                </article>
              ))}
              {!visible.length && (
                <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">
                  {t("No employee assets found.")}
                </p>
              )}
            </div>
          </section>}
          {canManage && view === "new" && (
            <section className={hrCard + " max-w-3xl"}>
              <HRPanelHeading
                title="Add HR asset"
                description="Register equipment and optionally assign it."
                icon={Laptop}
              />
              <form
                onSubmit={(event) => void createAsset(event)}
                className="mt-5 grid gap-4 sm:grid-cols-2"
              >
                <label className="text-xs font-semibold text-slate-600">
                  {t("Asset tag")}
                  <input
                    name="asset_tag"
                    required
                    minLength={2}
                    maxLength={100}
                    className={field}
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Asset name")}
                  <input
                    name="name"
                    required
                    minLength={2}
                    maxLength={200}
                    className={field}
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Category")}
                  <input
                    name="category"
                    required
                    minLength={2}
                    maxLength={100}
                    className={field}
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Serial number")}
                  <input
                    name="serial_number"
                    maxLength={120}
                    className={field}
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Assign to employee (optional)")}
                  <select name="employee_id" className={field}>
                    <option value="">{t("Available")}</option>
                    {employees.map((employee) => (
                      <option key={employee.id} value={employee.id}>
                        {employee.full_name}
                        {employee.employee_code
                          ? " · " + employee.employee_code
                          : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("Status")}
                  <select name="status" className={field}>
                    <option value="AVAILABLE">{t("Available")}</option>
                    <option value="REPAIR">{t("Repair")}</option>
                    <option value="RETIRED">{t("Retired")}</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                  {t("Notes")}
                  <textarea
                    name="notes"
                    maxLength={2000}
                    rows={2}
                    className={field + " py-2"}
                  />
                </label>
                <button
                  disabled={busy}
                  className={hrButton + " justify-self-start"}
                >
                  {t("Save asset")}
                </button>
              </form>
            </section>
          )}
        </div>
      )}
    </main>
  );
}
