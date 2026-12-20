"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Building2, Network, CheckCircle2 } from "lucide-react";
import {
  HRPanelHeading,
  hrCard,
  hrField as field,
} from "@/components/hr-workspace";
import { useLanguage } from "@/components/language-provider";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { HRPageOverview, HRPageTabs } from "@/components/hr-page-overview";
import { ContentSkeleton } from "@/components/content-skeleton";
import { apiFetch } from "@/lib/api";

type Dimension = { id: string; name: string; is_active: boolean };

export default function HROrganizationPage() {
  const { t } = useLanguage();
  const [tab, setTab] = useState<"departments" | "designations">("departments");
  const [departments, setDepartments] = useState<Dimension[]>([]);
  const [designations, setDesignations] = useState<Dimension[]>([]);
  const [loading, setLoading] = useState(true);
  const [canEdit, setCanEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [departmentResponse, designationResponse, profileResponse] =
        await Promise.all([
          apiFetch("/hr/departments"),
          apiFetch("/hr/designations"),
          apiFetch("/auth/me"),
        ]);
      const [departmentBody, designationBody] = await Promise.all([
        departmentResponse.json(),
        designationResponse.json(),
      ]);
      if (!departmentResponse.ok || !designationResponse.ok)
        throw new Error("Could not load HR organization lists.");
      setDepartments(departmentBody);
      setDesignations(designationBody);
      if (profileResponse.ok) {
        const profile = await profileResponse.json();
        setCanEdit(["OWNER", "HR"].includes(profile.role));
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load HR organization lists.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function create(
    kind: "departments" | "designations",
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const payload = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/${kind}`, {
        method: "POST",
        body: JSON.stringify({ name: payload.get("name") }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      form.reset();
      setMessage(
        t(kind === "departments" ? "Department added." : "Designation added."),
      );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not save this HR value.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function setActive(
    kind: "departments" | "designations",
    value: Dimension,
  ) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/${kind}/${value.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !value.is_active }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update this HR value.",
      );
    } finally {
      setBusy(false);
    }
  }

  const section = (
    title: string,
    kind: "departments" | "designations",
    values: Dimension[],
  ) => (
    <section className={hrCard} aria-label={t(title)}>
      <h2 className="text-lg font-semibold text-slate-900">{t(title)}</h2>
      {canEdit && (
        <form
          onSubmit={(event) => void create(kind, event)}
          className="mt-3 flex flex-wrap gap-2"
        >
          <input
            name="name"
            required
            maxLength={120}
            aria-label={t(`${title} name`)}
            placeholder={t("Enter a name")}
            className={`${field} min-w-[200px] flex-1`}
          />
          <button
            disabled={busy}
            className="min-h-10 rounded-lg bg-[#155a45] px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            {t("Add")}
          </button>
        </form>
      )}
      <ul className="mt-3 divide-y divide-line">
        {values.map((value) => (
          <li
            key={value.id}
            className="flex items-center justify-between gap-3 py-2.5 text-sm"
          >
            <span
              className={
                value.is_active ? "font-medium" : "text-slate-400 line-through"
              }
            >
              {value.name}
            </span>
            <span className="flex items-center gap-2">
              <span className="text-[10px] uppercase tracking-wide text-slate-500">
                {t(value.is_active ? "Active" : "Inactive")}
              </span>
              {canEdit && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void setActive(kind, value)}
                  className="text-xs font-semibold text-forest hover:underline"
                >
                  {t(value.is_active ? "Deactivate" : "Reactivate")}
                </button>
              )}
            </span>
          </li>
        ))}
        {!values.length && (
          <li className="py-5 text-sm text-slate-500">
            {t("No values configured yet.")}
          </li>
        )}
      </ul>
    </section>
  );

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview
        title="Departments & designations"
        description="Manage the organization values used in employee profiles."
        metrics={[
          { label: "Departments", value: departments.length, icon: Building2 },
          { label: "Designations", value: designations.length, icon: Network },
          {
            label: "Active values",
            value: [...departments, ...designations].filter(
              (row) => row.is_active,
            ).length,
            icon: CheckCircle2,
          },
        ]}
      />
      {message && (
        <div className="mt-4">
          <WorkflowFeedback message={message} onRefresh={() => void load()} />
        </div>
      )}
      <HRPageTabs value={tab} onChange={setTab} items={[
        { id: "departments", label: "Departments", icon: Building2 },
        { id: "designations", label: "Designations", icon: Network },
      ]} />
      {loading ? (
        <div className="mt-5">
          <ContentSkeleton
            variant="table"
            label={t("Loading HR organization")}
          />
        </div>
      ) : (
        <div className="mt-5">
          {tab === "departments" ? section("Departments", "departments", departments) : section("Designations", "designations", designations)}
        </div>
      )}
      <p className="mt-4 text-xs text-slate-500">
        {t(
          "Values are archived by deactivation so existing employee profiles keep their organization history.",
        )}
      </p>
    </main>
  );
}
