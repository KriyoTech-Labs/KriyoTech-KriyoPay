"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Asset = { id: string; asset_tag: string; name: string; category: string; serial_number: string; employee_id: string | null; employee_name: string | null; status: string; assigned_on: string | null; notes: string };
type Employee = { id: string; full_name: string; employee_code: string; status: string };
const field = "mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm";

export default function HREmployeeAssetsPage() {
  const { t } = useLanguage();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [assetResponse, employeeResponse] = await Promise.all([apiFetch("/hr/assets"), apiFetch("/hr/employees?page_size=100")]);
      const assetBody = await assetResponse.json();
      if (!assetResponse.ok) throw new Error(assetBody.detail || assetBody.error || "Could not load employee assets.");
      setAssets(assetBody);
      if (employeeResponse.ok) {
        const employeeBody = await employeeResponse.json();
        setEmployees(employeeBody.results.filter((employee: Employee) => employee.status === "ACTIVE"));
        setCanManage(true);
      } else { setEmployees([]); setCanManage(false); }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load employee assets."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function createAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const values = new FormData(form);
    setBusy(true); setMessage("");
    try {
      const payload = Object.fromEntries(values.entries());
      if (!payload.employee_id) delete payload.employee_id;
      const response = await apiFetch("/hr/assets", { method: "POST", body: JSON.stringify(payload) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not save asset.");
      form.reset(); setMessage(t("Employee asset saved.")); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save asset."); }
    finally { setBusy(false); }
  }

  async function updateAsset(asset: Asset, payload: object) {
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch(`/hr/assets/${asset.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not update asset.");
      setMessage(t("Asset updated.")); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update asset."); }
    finally { setBusy(false); }
  }

  return <main className="w-full min-w-0 px-5 py-8 md:px-8">
    <EnterpriseHeading title={t("Employee assets")} description={t("Track HR equipment assignments within this workspace. Fleet vehicles and driver assets remain separate.")} />
    {message && <div className="mt-4"><WorkflowFeedback message={message} onRefresh={() => void load()} /></div>}
    {loading ? <div className="mt-5"><ContentSkeleton variant="table" label={t("Loading assets")}/></div> : <div className="mt-5 grid gap-5 xl:grid-cols-2">
      <section className="rounded-xl border border-line bg-white p-5 shadow-card">
        <h2 className="text-base font-bold">{t("Inventory")}</h2>
        {assets.length === 0 ? <p className="py-5 text-sm text-slate-500">{t("No employee assets found.")}</p> : <ul className="mt-3 divide-y divide-line">{assets.map(asset => <li key={asset.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><span><strong>{asset.name}</strong><span className="ml-2 text-xs text-slate-500">{asset.asset_tag} · {asset.category} · {t(asset.status)}</span><span className="block text-xs text-slate-500">{asset.employee_name ? `${t("Assigned to")}: ${asset.employee_name}` : t("Unassigned")}{asset.assigned_on ? ` · ${new Date(asset.assigned_on).toLocaleDateString()}` : ""}</span>{asset.serial_number && <span className="block text-xs text-slate-500">{t("Serial")}: {asset.serial_number}</span>}{asset.notes && <span className="mt-1 block text-xs text-slate-600">{asset.notes}</span>}</span>{canManage && <div className="flex gap-2"><select aria-label={`${t("Assigned employee")} ${asset.asset_tag}`} disabled={busy || asset.status === "RETIRED"} value={asset.employee_id || ""} onChange={event => void updateAsset(asset, event.target.value ? { employee_id: event.target.value } : { status: "AVAILABLE" })} className="min-h-9 max-w-48 rounded-md border border-line bg-white px-2 text-xs"><option value="">{t("Unassigned")}</option>{employees.map(employee => <option key={employee.id} value={employee.id}>{employee.full_name}</option>)}</select><select aria-label={`${t("Asset status")} ${asset.asset_tag}`} disabled={busy} value={asset.status} onChange={event => void updateAsset(asset, { status: event.target.value })} className="min-h-9 rounded-md border border-line bg-white px-2 text-xs">{["AVAILABLE", "ASSIGNED", "REPAIR", "RETIRED"].map(status => <option key={status} value={status} disabled={status === "ASSIGNED" && !asset.employee_id}>{t(status)}</option>)}</select></div>}</li>)}</ul>}
      </section>
      {canManage && <section className="rounded-xl border border-line bg-white p-5 shadow-card">
        <h2 className="text-base font-bold">{t("Add HR asset")}</h2>
        <form onSubmit={event => void createAsset(event)} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-600">{t("Asset tag")}<input name="asset_tag" required minLength={2} maxLength={100} className={field}/></label>
          <label className="text-xs font-semibold text-slate-600">{t("Asset name")}<input name="name" required minLength={2} maxLength={200} className={field}/></label>
          <label className="text-xs font-semibold text-slate-600">{t("Category")}<input name="category" required minLength={2} maxLength={100} className={field}/></label>
          <label className="text-xs font-semibold text-slate-600">{t("Serial number")}<input name="serial_number" maxLength={120} className={field}/></label>
          <label className="text-xs font-semibold text-slate-600">{t("Assign to employee (optional)")}<select name="employee_id" className={field}><option value="">{t("Available")}</option>{employees.map(employee => <option key={employee.id} value={employee.id}>{employee.full_name}{employee.employee_code ? ` · ${employee.employee_code}` : ""}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-600">{t("Status")}<select name="status" className={field}><option value="AVAILABLE">{t("Available")}</option><option value="REPAIR">{t("Repair")}</option><option value="RETIRED">{t("Retired")}</option></select></label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">{t("Notes")}<textarea name="notes" maxLength={2000} rows={2} className={`${field} py-2`}/></label>
          <button disabled={busy} className="min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Save asset")}</button>
        </form>
      </section>}
    </div>}
  </main>;
}
