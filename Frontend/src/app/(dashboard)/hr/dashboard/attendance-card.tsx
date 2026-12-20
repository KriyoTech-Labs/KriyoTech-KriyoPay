"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Clock3, LogIn, LogOut } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Attendance = {
  check_in_at: string | null;
  check_out_at: string | null;
  status: string;
};

type AttendanceState = { employee_id: string | null; today: Attendance | null };

export function DashboardAttendanceCard({ onRecorded }: { onRecorded: () => void }) {
  const { t } = useLanguage();
  const [data, setData] = useState<AttendanceState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [remote, setRemote] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await apiFetch("/hr/attendance");
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not load attendance.");
      setData(body);
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : "Could not load attendance.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function record(action: "CHECK_IN" | "CHECK_OUT") {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await apiFetch("/hr/attendance", {
        method: "POST",
        body: JSON.stringify({ action, work_from_home: action === "CHECK_IN" && remote }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || "Could not record attendance.");
      setNotice(action === "CHECK_IN" ? "Check-in recorded." : "Check-out recorded.");
      await load();
      onRecorded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record attendance.");
    } finally {
      setBusy(false);
    }
  }

  function time(value: string | null) {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }

  const checkedIn = Boolean(data?.today?.check_in_at);
  const checkedOut = Boolean(data?.today?.check_out_at);
  return (
    <section aria-label={t("My attendance")} className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><Clock3 size={19} /></span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-emerald-700">{t("Time tracking")}</p>
            <h2 className="text-lg font-semibold text-slate-900">{t("My attendance")}</h2>
          </div>
        </div>
        <Link href="/hr/attendance" className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 hover:text-emerald-950">
          {t("View attendance")} <ArrowRight size={15} />
        </Link>
      </div>
      {loading ? <p className="mt-4 text-sm text-slate-500">{t("Loading attendance…")}</p> : data && (
        <>
          {!data.employee_id ? (
            <p className="mt-4 text-sm text-slate-600">{t("Link your account to an active employee profile to record attendance.")}</p>
          ) : (
            <>
              <p className="mt-4 text-sm font-medium text-slate-700">
                {t(checkedOut ? "Checked out" : checkedIn ? "Checked in" : "Not checked in today")}
                {data.today?.status === "WORK_FROM_HOME" && ` · ${t("Working from home")}`}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-md">
                {[["Check-in", data.today?.check_in_at], ["Check-out", data.today?.check_out_at]].map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-slate-50 px-4 py-3">
                    <p className="text-xs text-slate-500">{t(label ?? "")}</p>
                    <p className="mt-1 font-semibold text-slate-900">{time(value ?? null)}</p>
                  </div>
                ))}
              </div>
              {!checkedIn && !data.today && (
                <label className="mt-4 flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={remote} onChange={(event) => setRemote(event.target.checked)} className="accent-emerald-700" />
                  {t("Working from home")}
                </label>
              )}
              {!checkedOut && (!data.today || checkedIn) && (
                <button type="button" disabled={busy} onClick={() => void record(checkedIn ? "CHECK_OUT" : "CHECK_IN")}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50">
                  {checkedIn ? <LogOut size={16} /> : <LogIn size={16} />}
                  {t(checkedIn ? "Check out" : "Check in")}
                </button>
              )}
            </>
          )}
        </>
      )}
      {error && <div role="alert" className="mt-3 text-sm text-red-700">{error} {!data && <button type="button" className="font-semibold underline" onClick={() => void load()}>{t("Retry")}</button>}</div>}
      {notice && <p role="status" className="mt-3 text-sm text-emerald-700">{t(notice)}</p>}
    </section>
  );
}
