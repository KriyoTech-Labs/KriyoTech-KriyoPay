"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Course = { id: string; title: string; description: string; instructor: string; duration_hours: string | null; is_active: boolean };
type Enrollment = { id: string; course_id: string; course_title: string; employee_id: string; employee_name: string; status: string; completion_date: string | null };
const field = "mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm";

export default function HRTrainingPage() {
  const { t } = useLanguage();
  const [courses, setCourses] = useState<Course[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const responses = await Promise.all([apiFetch("/hr/training/courses"), apiFetch("/hr/training/enrollments")]);
      const bodies = await Promise.all(responses.map(response => response.json()));
      if (responses.some(response => !response.ok)) throw new Error("Could not load training records.");
      setCourses(bodies[0]); setEnrollments(bodies[1]);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load training records."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function createCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget;
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch("/hr/training/courses", { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(form).entries())) });
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || "Could not create course.");
      form.reset(); setMessage(t("Training course created.")); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not create course."); }
    finally { setBusy(false); }
  }

  async function act(endpoint: string, payload: object, success: string, method = "POST") {
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch(endpoint, { method, body: JSON.stringify(payload) });
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || "Could not update training.");
      setMessage(t(success)); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update training."); }
    finally { setBusy(false); }
  }

  return <main className="w-full min-w-0 px-5 py-8 md:px-8">
    <EnterpriseHeading title={t("Training & development")} description={t("Browse active courses, enroll, and track completion. Course content and certificates are not stored in this workflow.")} />
    {message && <div className="mt-4"><WorkflowFeedback message={message} onRefresh={() => void load()} /></div>}
    {loading ? <div className="mt-5"><ContentSkeleton variant="table" label={t("Loading training records")}/></div> : <div className="mt-5 grid gap-5 xl:grid-cols-2">
      <section className="rounded-xl border border-line bg-white p-5 shadow-card">
        <h2 className="text-base font-bold">{t("Courses")}</h2>
        <ul className="mt-3 divide-y divide-line">{courses.map(course => <li key={course.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><span><strong>{course.title}</strong><span className="block text-xs text-slate-500">{course.instructor || t("Instructor not set")}{course.duration_hours ? ` · ${course.duration_hours}h` : ""}</span>{course.description && <span className="mt-1 block text-slate-600">{course.description}</span>}</span><button type="button" disabled={busy} onClick={() => void act("/hr/training/enrollments", { course_id: course.id }, "Enrollment saved.")} className="rounded-md bg-forest px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{t("Enroll")}</button></li>)}</ul>
        {courses.length === 0 && <p className="py-5 text-sm text-slate-500">{t("No active courses yet.")}</p>}
        <details className="mt-5 border-t border-line pt-4"><summary className="cursor-pointer text-sm font-semibold">{t("Create course (HR)")}</summary><form onSubmit={event => void createCourse(event)} className="mt-3 grid gap-3">
          <input name="title" required minLength={3} maxLength={200} placeholder={t("Course title")} className={field}/>
          <textarea name="description" maxLength={1000} rows={2} placeholder={t("Description")} className={`${field} py-2`}/>
          <div className="grid gap-3 sm:grid-cols-2"><input name="instructor" maxLength={120} placeholder={t("Instructor")} className={field}/><input name="duration_hours" type="number" min="0.01" max="999.99" step="0.01" placeholder={t("Duration in hours")} className={field}/></div>
          <button disabled={busy} className="min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Save course")}</button>
        </form></details>
      </section>
      <section className="rounded-xl border border-line bg-white p-5 shadow-card">
        <h2 className="text-base font-bold">{t("Enrollments")}</h2>
        {enrollments.length === 0 ? <p className="py-5 text-sm text-slate-500">{t("No enrollments found.")}</p> : <ul className="mt-3 divide-y divide-line">{enrollments.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><span><strong>{row.course_title}</strong><span className="block text-xs text-slate-500">{row.employee_name} · {t(row.status)}{row.completion_date ? ` · ${row.completion_date}` : ""}</span></span>{row.status !== "COMPLETED" && row.status !== "CANCELLED" && <button type="button" disabled={busy} onClick={() => void act(`/hr/training/enrollments/${row.id}`, { status: "COMPLETED" }, "Training marked complete.", "PATCH")} className="rounded-md border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50">{t("Mark complete (HR)")}</button>}</li>)}</ul>}
      </section>
    </div>}
  </main>;
}
