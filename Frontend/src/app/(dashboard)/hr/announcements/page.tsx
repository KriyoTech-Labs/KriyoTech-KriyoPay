"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Megaphone, Radio, Flag } from "lucide-react";
import {
  HRSearch,
  hrCard,
  hrField as field,
} from "@/components/hr-workspace";
import { HRPageOverview, HRPageTabs } from "@/components/hr-page-overview";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Announcement = {
  id: string;
  title: string;
  content: string;
  author_name: string;
  priority: "LOW" | "NORMAL" | "HIGH";
  is_active: boolean;
  created_at: string;
};

export default function HRAnnouncementsPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Announcement[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [announcements, profile] = await Promise.all([
        apiFetch("/hr/announcements"),
        apiFetch("/auth/me"),
      ]);
      const body = await announcements.json();
      if (!announcements.ok)
        throw new Error(
          body.detail || body.error || "Could not load announcements.",
        );
      setRows(body);
      if (profile.ok) {
        const user = await profile.json();
        setCanManage(["OWNER", "HR"].includes(user.role));
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load announcements.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/announcements", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(new FormData(form).entries())),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not publish announcement.",
        );
      form.reset();
      setView("records");
      setMessage(t("Announcement published."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not publish announcement.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function toggle(row: Announcement) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/announcements/${row.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !row.is_active }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not update announcement.",
        );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update announcement.",
      );
    } finally {
      setBusy(false);
    }
  }

  const [view, setView] = useState<"records" | "create">("records");
  const [search, setSearch] = useState("");
  const visible = rows.filter((row) =>
    [row.title, row.author_name, row.priority].some((value) =>
      (value || "").toLowerCase().includes(search.trim().toLowerCase()),
    ),
  );

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview
        title="People announcements"
        description="Publish and review workspace announcements."
        metrics={[
          { label: "Announcements", value: rows.length, icon: Megaphone },
          {
            label: "Published",
            value: rows.filter((row) => row.is_active).length,
            icon: Radio,
          },
          {
            label: "High priority",
            value: rows.filter((row) => row.priority === "HIGH").length,
            icon: Flag,
          },
        ]}
      />
      {message && (
        <div className="mt-4">
          <WorkflowFeedback message={message} onRefresh={() => void load()} />
        </div>
      )}
      <HRPageTabs value={view} onChange={setView} items={[
        { id: "records", label: "Announcement board", icon: Radio },
        ...(canManage ? [{ id: "create", label: "Publish announcement", icon: Megaphone } as const] : []),
      ]} />
      {view === "create" && <section className={hrCard}>
          <h2 className="text-lg font-semibold text-slate-900">{t("Publish announcement")}</h2>
          <form
            onSubmit={(event) => void create(event)}
            className="mt-5 grid gap-4 sm:grid-cols-2"
          >
            <label className="text-xs font-semibold text-slate-600">
              {t("Title")}
              <input name="title" required maxLength={200} className={field} />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              {t("Priority")}
              <select name="priority" className={field}>
                <option value="NORMAL">{t("Normal")}</option>
                <option value="LOW">{t("Low")}</option>
                <option value="HIGH">{t("High")}</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
              {t("Message")}
              <textarea
                name="content"
                required
                maxLength={2000}
                rows={4}
                className={`${field} py-2`}
              />
            </label>
            <button
              disabled={busy}
              className="min-h-10 rounded-lg bg-[#155a45] px-4 text-sm font-semibold text-white disabled:opacity-50"
            >
              {t("Publish")}
            </button>
          </form>
        </section>}
      {view === "records" && <>

      <section className={hrCard}>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">
          {t("Announcement board")}
        </h2>
        <HRSearch
          value={search}
          onChange={setSearch}
          label="Search announcements"
        />
      </section>
      {loading ? (
        <div className="mt-5">
          <ContentSkeleton variant="table" label={t("Loading announcements")} />
        </div>
      ) : (
        <section className="mt-5 space-y-3">
          {visible.length === 0 ? (
            <p className="rounded-2xl border border-slate-200/80 bg-white px-5 py-8 text-sm text-slate-500">
              {t("No announcements found.")}
            </p>
          ) : (
            visible.map((row) => (
              <article
                key={row.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">
                      {row.title}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      {t(row.priority)} · {row.author_name} ·{" "}
                      {new Date(row.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void toggle(row)}
                      className="rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold disabled:opacity-50"
                    >
                      {t(row.is_active ? "Unpublish" : "Republish")}
                    </button>
                  )}
                </div>
                <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                  {row.content}
                </p>
              </article>
            ))
          )}
        </section>
      )}
      </>}
    </main>
  );
}
