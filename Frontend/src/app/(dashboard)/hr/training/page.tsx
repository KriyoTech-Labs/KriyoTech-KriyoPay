"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  BookOpen,
  CheckCircle2,
  GraduationCap,
  ListChecks,
  Plus,
  Search,
  Users,
} from "lucide-react";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Course = {
  id: string;
  title: string;
  description: string;
  instructor: string;
  duration_hours: string | null;
  is_active: boolean;
};
type Enrollment = {
  id: string;
  course_id: string;
  course_title: string;
  employee_id: string;
  employee_name: string;
  status: string;
  completion_date: string | null;
};
const field =
  "mt-1.5 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15";
const card =
  "rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6";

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
      const responses = await Promise.all([
        apiFetch("/hr/training/courses"),
        apiFetch("/hr/training/enrollments"),
      ]);
      const bodies = await Promise.all(
        responses.map((response) => response.json()),
      );
      if (responses.some((response) => !response.ok))
        throw new Error("Could not load training records.");
      setCourses(bodies[0]);
      setEnrollments(bodies[1]);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load training records.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function createCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/training/courses", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(new FormData(form).entries())),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not create course.",
        );
      form.reset();
      setMessage(t("Training course created."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not create course.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function act(
    endpoint: string,
    payload: object,
    success: string,
    method = "POST",
  ) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(endpoint, {
        method,
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not update training.",
        );
      setMessage(t(success));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not update training.",
      );
    } finally {
      setBusy(false);
    }
  }

  const [tab, setTab] = useState<"courses" | "enrollments">("courses");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const visibleCourses = courses.filter((course) =>
    [course.title, course.instructor, course.description].some((value) =>
      (value || "").toLowerCase().includes(search.trim().toLowerCase()),
    ),
  );
  const visibleEnrollments = enrollments.filter(
    (row) =>
      (status === "ALL" || row.status === status) &&
      [row.course_title, row.employee_name].some((value) =>
        value.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );
  const completed = enrollments.filter(
    (row) => row.status === "COMPLETED",
  ).length;
  const ongoing = enrollments.filter(
    (row) => !["COMPLETED", "CANCELLED"].includes(row.status),
  ).length;

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <header className="relative isolate overflow-hidden rounded-[26px] bg-[#123c31] px-5 py-6 text-white shadow-[0_14px_40px_rgba(15,55,43,0.13)] sm:px-7 sm:py-7">
        <div
          aria-hidden="true"
          className="absolute -right-20 -top-32 -z-10 size-80 rounded-full border-[42px] border-white/[0.045]"
        />
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.07] px-3 py-1.5 text-xs font-medium">
          <GraduationCap size={14} />
          {t("People operations")}
        </div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.1rem]">
          {t("Training & development")}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-emerald-50/75">
          {t(
            "Explore courses, manage enrollments, and track learning progress.",
          )}
        </p>
        <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 lg:grid-cols-4">
          {[
            {
              label: "Active courses",
              value: courses.filter((course) => course.is_active).length,
              icon: BookOpen,
            },
            { label: "Enrollments", value: enrollments.length, icon: Users },
            { label: "In progress", value: ongoing, icon: ListChecks },
            { label: "Completed", value: completed, icon: CheckCircle2 },
          ].map(({ label, value, icon: Icon }) => (
            <div
              key={label}
              className="flex items-center gap-3 bg-[#123c31]/90 px-3.5 py-3"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/[0.08] text-emerald-100">
                <Icon size={17} />
              </span>
              <div>
                <p className="text-[11px] text-emerald-50/70">{t(label)}</p>
                <p className="text-lg font-semibold">{value}</p>
              </div>
            </div>
          ))}
        </div>
      </header>
      {message && (
        <WorkflowFeedback message={message} onRefresh={() => void load()} />
      )}
      <nav
        aria-label={t("Training sections")}
        className="flex gap-1 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm"
      >
        {(
          [
            { id: "courses", label: "Course catalog", icon: BookOpen },
            { id: "enrollments", label: "Enrollments", icon: Users },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => {
              setTab(id);
              setSearch("");
              setStatus("ALL");
            }}
            className={
              tab === id
                ? "inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#155a45] px-3.5 text-sm font-semibold text-white"
                : "inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-semibold text-slate-600 hover:bg-slate-100"
            }
          >
            <Icon size={16} />
            {t(label)}
          </button>
        ))}
      </nav>
      {loading ? (
        <ContentSkeleton
          variant="cards"
          label={t("Loading training records")}
        />
      ) : (
        <section className={card}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800">
                {tab === "courses" ? (
                  <BookOpen size={19} />
                ) : (
                  <Users size={19} />
                )}
              </span>
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  {t(
                    tab === "courses" ? "Course catalog" : "Enrollment records",
                  )}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {t(
                    tab === "courses"
                      ? "Browse available courses and enroll."
                      : "Review employee learning status and completion dates.",
                  )}
                </p>
              </div>
            </div>
            {tab === "courses" && (
              <details className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3 sm:w-auto sm:min-w-60">
                <summary className="cursor-pointer text-sm font-semibold text-emerald-800">
                  <Plus size={16} className="mr-2 inline" />
                  {t("Create course (HR)")}
                </summary>
                <form
                  onSubmit={(event) => void createCourse(event)}
                  className="mt-3 grid gap-3"
                >
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Course title")}
                    <input
                      name="title"
                      required
                      minLength={3}
                      maxLength={200}
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Description")}
                    <textarea
                      name="description"
                      maxLength={1000}
                      rows={2}
                      className={field + " py-2"}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Instructor")}
                    <input
                      name="instructor"
                      maxLength={120}
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Duration in hours")}
                    <input
                      name="duration_hours"
                      type="number"
                      min="0.01"
                      max="999.99"
                      step="0.01"
                      className={field}
                    />
                  </label>
                  <button
                    disabled={busy}
                    className="min-h-10 rounded-xl bg-[#155a45] px-4 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {t("Save course")}
                  </button>
                </form>
              </details>
            )}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <label className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3 text-slate-500">
              <Search size={16} />
              <input
                aria-label={t("Search training records")}
                placeholder={t("Search training records")}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="min-w-0 flex-1 bg-transparent text-sm text-slate-800 outline-none"
              />
            </label>
            {tab === "enrollments" && (
              <select
                aria-label={t("Filter by status")}
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm"
              >
                {[
                  "ALL",
                  "ENROLLED",
                  "IN_PROGRESS",
                  "COMPLETED",
                  "CANCELLED",
                ].map((value) => (
                  <option key={value} value={value}>
                    {t(value)}
                  </option>
                ))}
              </select>
            )}
          </div>
          {tab === "courses" ? (
            <div className="mt-4 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
              {visibleCourses.map((course) => (
                <article
                  key={course.id}
                  className="rounded-xl border border-slate-200/70 bg-slate-50/50 p-4"
                >
                  <span className="grid size-9 place-items-center rounded-xl bg-emerald-50 text-emerald-800">
                    <BookOpen size={17} />
                  </span>
                  <h3 className="mt-3 font-semibold text-slate-900">
                    {course.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {course.instructor || t("Instructor not set")}
                    {course.duration_hours
                      ? " · " + course.duration_hours + "h"
                      : ""}
                  </p>
                  {course.description && (
                    <p className="mt-3 whitespace-pre-wrap text-sm text-slate-600">
                      {course.description}
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void act(
                        "/hr/training/enrollments",
                        { course_id: course.id },
                        "Enrollment saved.",
                      )
                    }
                    className="mt-4 min-h-9 rounded-lg bg-[#155a45] px-3 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {t("Enroll")}
                  </button>
                </article>
              ))}
              {!visibleCourses.length && (
                <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500 md:col-span-2 2xl:col-span-3">
                  {t("No active courses found.")}
                </p>
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {visibleEnrollments.map((row) => (
                <article
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/70 bg-slate-50/50 p-4"
                >
                  <div>
                    <h3 className="font-semibold text-slate-900">
                      {row.course_title}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {row.employee_name}
                      {row.completion_date ? " · " + row.completion_date : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={
                        row.status === "COMPLETED"
                          ? "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800"
                          : "rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800"
                      }
                    >
                      {t(row.status)}
                    </span>
                    {!["COMPLETED", "CANCELLED"].includes(row.status) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void act(
                            "/hr/training/enrollments/" + row.id,
                            { status: "COMPLETED" },
                            "Training marked complete.",
                            "PATCH",
                          )
                        }
                        className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-emerald-800 disabled:opacity-50"
                      >
                        {t("Mark complete (HR)")}
                      </button>
                    )}
                  </div>
                </article>
              ))}
              {!visibleEnrollments.length && (
                <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">
                  {t("No enrollments found.")}
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
