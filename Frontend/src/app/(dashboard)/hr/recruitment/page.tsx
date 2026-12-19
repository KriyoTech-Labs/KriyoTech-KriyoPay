"use client";

import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  BriefcaseBusiness,
  CalendarDays,
  ClipboardList,
  FileText,
  Plus,
  Sparkles,
  Users,
  UserRound,
} from "lucide-react";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Job = {
  id: string;
  title: string;
  department_name: string | null;
  location: string;
  employment_type: string;
  description: string;
  requirements: string;
  status: string;
};
type Candidate = {
  id: string;
  full_name: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  parsed_skills: string[];
  source: string;
};
type Application = {
  id: string;
  job_id: string;
  job_title: string;
  candidate_id: string;
  candidate_name: string;
  candidate_email: string;
  status: string;
};
type Interview = {
  id: string;
  application_id: string;
  candidate_name: string;
  job_title: string;
  scheduled_at: string;
  meeting_link: string;
  status: string;
  rating: number | null;
  feedback: string;
};
type Offer = {
  id: string;
  application_id: string;
  candidate_name: string;
  candidate_email: string;
  job_title: string;
  title: string;
  salary_amount: string;
  joining_date: string | null;
  status: string;
  notes: string;
};
const field =
  "mt-1.5 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15";
const primary =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#155a45] px-4 text-sm font-semibold text-white hover:bg-[#104a39] disabled:cursor-not-allowed disabled:opacity-50";
const card =
  "min-w-0 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_3px_16px_rgba(15,23,42,0.035)] sm:p-6";
type WorkspaceTab =
  "jobs" | "candidates" | "applications" | "interviews" | "offers";

function PanelHeading({
  title,
  detail,
  icon: Icon,
  children,
}: {
  title: string;
  detail?: string;
  icon: typeof Users;
  children?: ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800">
          <Icon size={19} />
        </span>
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{t(title)}</h2>
          {detail && <p className="mt-1 text-sm text-slate-500">{t(detail)}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}

function Status({ value }: { value: string }) {
  const { t } = useLanguage();
  const color = ["OPEN", "HIRED", "ACCEPTED", "COMPLETED"].includes(value)
    ? "bg-emerald-50 text-emerald-800"
    : ["CLOSED", "REJECTED", "DECLINED", "CANCELLED", "WITHDRAWN"].includes(
          value,
        )
      ? "bg-slate-100 text-slate-600"
      : "bg-sky-50 text-sky-800";
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${color}`}
    >
      {t(value)}
    </span>
  );
}

export default function HRRecruitmentPage() {
  const { t } = useLanguage();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [interviews, setInterviews] = useState<Interview[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [resumeText, setResumeText] = useState("");
  const [skillsText, setSkillsText] = useState("");
  const [tab, setTab] = useState<WorkspaceTab>("jobs");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const responses = await Promise.all([
        apiFetch("/hr/recruitment/jobs"),
        apiFetch("/hr/recruitment/candidates"),
        apiFetch("/hr/recruitment/applications"),
        apiFetch("/hr/recruitment/interviews"),
        apiFetch("/hr/recruitment/offers"),
      ]);
      const bodies = await Promise.all(
        responses.map((response) =>
          response.json().catch(() => {
            throw new Error(
              "Could not load recruitment records. The server returned an invalid response.",
            );
          }),
        ),
      );
      if (responses.some((response) => !response.ok))
        throw new Error("Could not load recruitment records.");
      setJobs(bodies[0]);
      setCandidates(bodies[1]);
      setApplications(bodies[2]);
      setInterviews(bodies[3]);
      setOffers(bodies[4]);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load recruitment records.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function submitForm(
    event: FormEvent<HTMLFormElement>,
    endpoint: string,
    makePayload?: (values: FormData) => object,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(endpoint, {
        method: "POST",
        body: JSON.stringify(
          makePayload
            ? makePayload(values)
            : Object.fromEntries(values.entries()),
        ),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      form.reset();
      if (endpoint === "/hr/recruitment/candidates") {
        setResumeText("");
        setSkillsText("");
      }
      setMessage(t("Recruitment record saved."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not save recruitment record.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function patchRecord(endpoint: string, payload: object) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(endpoint, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update recruitment record.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function parseResumeText() {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(
        "/hr/recruitment/candidates/parse-resume",
        { method: "POST", body: JSON.stringify({ resume_text: resumeText }) },
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.detail || body.error || JSON.stringify(body));
      setSkillsText(body.parsed_skills.join(", "));
      setMessage(body.summary);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not parse resume text.",
      );
    } finally {
      setBusy(false);
    }
  }

  const openJobs = jobs.filter((job) => job.status === "OPEN").length;
  const activeApplications = applications.filter(
    (application) => !["HIRED", "REJECTED"].includes(application.status),
  ).length;
  const scheduledInterviews = interviews.filter(
    (interview) => interview.status === "SCHEDULED",
  ).length;
  const activeOffers = offers.filter((offer) =>
    ["DRAFT", "SENT"].includes(offer.status),
  ).length;
  const tabs: {
    id: WorkspaceTab;
    label: string;
    count: number;
    icon: typeof Users;
  }[] = [
    {
      id: "jobs",
      label: "Job postings",
      count: jobs.length,
      icon: BriefcaseBusiness,
    },
    {
      id: "candidates",
      label: "Candidates",
      count: candidates.length,
      icon: Users,
    },
    {
      id: "applications",
      label: "Applications",
      count: applications.length,
      icon: ClipboardList,
    },
    {
      id: "interviews",
      label: "Interviews",
      count: interviews.length,
      icon: CalendarDays,
    },
    { id: "offers", label: "Offers", count: offers.length, icon: FileText },
  ];
  const selectStyle =
    "min-h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600";
  const empty = (label: string) => (
    <p className="rounded-xl bg-slate-50 px-4 py-6 text-sm text-slate-500">
      {t(label)}
    </p>
  );

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <header className="relative isolate overflow-hidden rounded-[26px] bg-[#123c31] px-5 py-6 text-white shadow-[0_14px_40px_rgba(15,55,43,0.13)] sm:px-7 sm:py-7">
        <div
          className="absolute -right-20 -top-32 -z-10 size-80 rounded-full border-[42px] border-white/[0.045]"
          aria-hidden="true"
        />
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.07] px-3 py-1.5 text-xs font-medium text-emerald-50">
              <Users size={14} />
              {t("People operations")}
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.1rem]">
              {t("Recruitment")}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-emerald-50/75">
              {t(
                "Manage job postings, candidates, applications, interviews, and offers in one workspace.",
              )}
            </p>
          </div>
          <div className="flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-3 text-sm text-emerald-50">
            <CalendarDays size={16} />
            {new Date().toLocaleDateString(undefined, {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-4">
          {[
            { label: "Open roles", value: openJobs, icon: BriefcaseBusiness },
            {
              label: "Active applications",
              value: activeApplications,
              icon: ClipboardList,
            },
            {
              label: "Scheduled interviews",
              value: scheduledInterviews,
              icon: CalendarDays,
            },
            {
              label: "Offers in progress",
              value: activeOffers,
              icon: FileText,
            },
          ].map(({ label, value, icon: Icon }) => (
            <div
              key={label}
              className="flex items-center gap-3 bg-[#123c31]/90 px-3.5 py-3 sm:px-4"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/[0.08] text-emerald-100">
                <Icon size={17} />
              </span>
              <div>
                <p className="text-[11px] leading-4 text-emerald-50/65">
                  {t(label)}
                </p>
                <p className="mt-0.5 text-lg font-semibold leading-5">
                  {value}
                </p>
              </div>
            </div>
          ))}
        </div>
      </header>
      {message && (
        <WorkflowFeedback message={message} onRefresh={() => void load()} />
      )}
      <nav
        aria-label={t("Recruitment sections")}
        className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm"
      >
        <div className="flex min-w-max gap-1">
          {tabs.map(({ id, label, count, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
              className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${tab === id ? "bg-[#155a45] text-white" : "text-slate-600 hover:bg-slate-100"}`}
            >
              <Icon size={16} />
              {t(label)}
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] ${tab === id ? "bg-white/15 text-white" : "bg-slate-100 text-slate-500"}`}
              >
                {count}
              </span>
            </button>
          ))}
        </div>
      </nav>
      {loading ? (
        <ContentSkeleton variant="cards" label={t("Loading recruitment")} />
      ) : (
        <section className="grid items-start gap-5 xl:grid-cols-[minmax(320px,0.8fr)_minmax(0,1.2fr)]">
          {tab === "jobs" && (
            <>
              <article className={card}>
                <PanelHeading
                  title="Create job posting"
                  detail="Define a role and save it as a draft or open posting."
                  icon={BriefcaseBusiness}
                />
                <form
                  onSubmit={(event) =>
                    void submitForm(event, "/hr/recruitment/jobs")
                  }
                  className="mt-5 grid gap-3 sm:grid-cols-2"
                >
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                    {t("Job title")}
                    <input
                      name="title"
                      required
                      maxLength={200}
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Location")}
                    <input name="location" maxLength={100} className={field} />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Employment type")}
                    <input
                      name="employment_type"
                      maxLength={50}
                      placeholder={t("Full-time, part-time, contract")}
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                    {t("Status")}
                    <select name="status" className={field}>
                      <option value="DRAFT">{t("Draft")}</option>
                      <option value="OPEN">{t("Open")}</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                    {t("Description")}
                    <textarea
                      name="description"
                      required
                      maxLength={4000}
                      rows={3}
                      className={`${field} py-2`}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                    {t("Requirements")}
                    <textarea
                      name="requirements"
                      maxLength={4000}
                      rows={2}
                      className={`${field} py-2`}
                    />
                  </label>
                  <div className="sm:col-span-2">
                    <button disabled={busy} className={primary}>
                      <Plus size={16} />
                      {t("Save job")}
                    </button>
                  </div>
                </form>
              </article>
              <article className={card}>
                <PanelHeading
                  title="Job postings"
                  detail="Review roles and close postings when hiring ends."
                  icon={BriefcaseBusiness}
                />
                <div className="mt-5 space-y-3">
                  {jobs.length
                    ? jobs.map((job) => (
                        <div
                          key={job.id}
                          className="rounded-xl border border-slate-100 bg-slate-50/60 p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <h3 className="font-semibold text-slate-900">
                                {job.title}
                              </h3>
                              <p className="mt-1 text-xs text-slate-500">
                                {[
                                  job.department_name,
                                  job.location,
                                  job.employment_type,
                                ]
                                  .filter(Boolean)
                                  .join(" · ") || t("Location not set")}
                              </p>
                            </div>
                            <Status value={job.status} />
                          </div>
                          {job.description && (
                            <p className="mt-3 whitespace-pre-wrap text-sm text-slate-600">
                              {job.description}
                            </p>
                          )}
                          {job.status !== "CLOSED" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void patchRecord(
                                  "/hr/recruitment/jobs/" + job.id,
                                  { status: "CLOSED" },
                                )
                              }
                              className="mt-3 text-xs font-semibold text-rose-700 hover:underline disabled:opacity-50"
                            >
                              {t("Close posting")}
                            </button>
                          )}
                        </div>
                      ))
                    : empty("No job postings yet.")}
                </div>
              </article>
            </>
          )}
          {tab === "candidates" && (
            <>
              <article className={card}>
                <PanelHeading
                  title="Add candidate"
                  detail="Save contact details and skills to the candidate directory."
                  icon={UserRound}
                />
                <form
                  onSubmit={(event) =>
                    void submitForm(
                      event,
                      "/hr/recruitment/candidates",
                      (values) => ({
                        first_name: values.get("first_name"),
                        last_name: values.get("last_name"),
                        email: values.get("email"),
                        phone: values.get("phone"),
                        source: values.get("source"),
                        parsed_skills: skillsText
                          .split(",")
                          .map((item) => item.trim())
                          .filter(Boolean),
                      }),
                    )
                  }
                  className="mt-5 grid gap-3 sm:grid-cols-2"
                >
                  <label className="text-xs font-semibold text-slate-600">
                    {t("First name")}
                    <input
                      name="first_name"
                      required
                      maxLength={100}
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Last name")}
                    <input
                      name="last_name"
                      required
                      maxLength={100}
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Email")}
                    <input
                      name="email"
                      type="email"
                      required
                      maxLength={254}
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Phone")}
                    <input name="phone" maxLength={32} className={field} />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Source")}
                    <input
                      name="source"
                      maxLength={100}
                      placeholder={t("Referral, career page")}
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Skills (comma-separated)")}
                    <input
                      value={skillsText}
                      onChange={(event) => setSkillsText(event.target.value)}
                      maxLength={1000}
                      className={field}
                    />
                  </label>
                  <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3 sm:col-span-2">
                    <label className="text-xs font-semibold text-slate-600">
                      {t("Paste resume text for skill extraction")}
                      <textarea
                        value={resumeText}
                        onChange={(event) => setResumeText(event.target.value)}
                        maxLength={20000}
                        rows={4}
                        className={`${field} py-2`}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busy || resumeText.trim().length < 20}
                      onClick={() => void parseResumeText()}
                      className="mt-2 inline-flex min-h-9 items-center gap-2 rounded-lg border border-emerald-200 bg-white px-3 text-xs font-semibold text-emerald-800 disabled:opacity-50"
                    >
                      <Sparkles size={14} />
                      {t("Extract skills")}
                    </button>
                    <p className="mt-2 text-xs leading-5 text-slate-500">
                      {t(
                        "Text is sent for parsing but is not saved or included in audit logs.",
                      )}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <button disabled={busy} className={primary}>
                      <Plus size={16} />
                      {t("Save candidate")}
                    </button>
                  </div>
                </form>
              </article>
              <article className={card}>
                <PanelHeading
                  title="Candidate directory"
                  detail="Review contact details, sources, and skills."
                  icon={Users}
                />
                <div className="mt-5 space-y-3">
                  {candidates.length
                    ? candidates.map((candidate) => (
                        <div
                          key={candidate.id}
                          className="rounded-xl border border-slate-100 bg-slate-50/60 p-4"
                        >
                          <h3 className="font-semibold text-slate-900">
                            {candidate.full_name}
                          </h3>
                          <p className="mt-1 break-words text-sm text-slate-600">
                            {candidate.email}
                            {candidate.phone ? " · " + candidate.phone : ""}
                          </p>
                          {candidate.source && (
                            <p className="mt-1 text-xs text-slate-500">
                              {t("Source")} · {candidate.source}
                            </p>
                          )}
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {candidate.parsed_skills.map((skill) => (
                              <span
                                key={skill}
                                className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800"
                              >
                                {skill}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))
                    : empty("No candidates yet.")}
                </div>
              </article>
            </>
          )}
          {tab === "applications" && (
            <>
              <article className={card}>
                <PanelHeading
                  title="Create application"
                  detail="Connect a candidate to an open role."
                  icon={ClipboardList}
                />
                <form
                  onSubmit={(event) =>
                    void submitForm(event, "/hr/recruitment/applications")
                  }
                  className="mt-5 grid gap-3"
                >
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Open job")}
                    <select name="job_id" required className={field}>
                      <option value="">{t("Select job")}</option>
                      {jobs
                        .filter((job) => job.status === "OPEN")
                        .map((job) => (
                          <option key={job.id} value={job.id}>
                            {job.title}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Candidate")}
                    <select name="candidate_id" required className={field}>
                      <option value="">{t("Select candidate")}</option>
                      {candidates.map((candidate) => (
                        <option key={candidate.id} value={candidate.id}>
                          {candidate.full_name} · {candidate.email}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    disabled={busy || !openJobs || !candidates.length}
                    className={`${primary} justify-self-start`}
                  >
                    <Plus size={16} />
                    {t("Add application")}
                  </button>
                </form>
              </article>
              <article className={card}>
                <PanelHeading
                  title="Application pipeline"
                  detail="Track candidates through each hiring stage."
                  icon={ClipboardList}
                />
                <div className="mt-5 space-y-3">
                  {applications.length
                    ? applications.map((application) => (
                        <div
                          key={application.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-4"
                        >
                          <div>
                            <h3 className="font-semibold text-slate-900">
                              {application.candidate_name}
                            </h3>
                            <p className="mt-1 text-sm text-slate-600">
                              {application.job_title}
                            </p>
                            <p className="mt-1 text-xs text-slate-500">
                              {application.candidate_email}
                            </p>
                          </div>
                          <select
                            aria-label={
                              t("Application status") +
                              " " +
                              application.candidate_name
                            }
                            value={application.status}
                            disabled={
                              busy ||
                              ["HIRED", "REJECTED"].includes(application.status)
                            }
                            onChange={(event) =>
                              void patchRecord(
                                "/hr/recruitment/applications/" +
                                  application.id +
                                  "/status",
                                { status: event.target.value },
                              )
                            }
                            className={selectStyle}
                          >
                            {[
                              "APPLIED",
                              "SCREENING",
                              "INTERVIEWING",
                              "OFFERED",
                              "HIRED",
                              "REJECTED",
                            ].map((status) => (
                              <option key={status} value={status}>
                                {t(status)}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))
                    : empty("No applications yet.")}
                </div>
              </article>
            </>
          )}
          {tab === "interviews" && (
            <>
              <article className={card}>
                <PanelHeading
                  title="Schedule interview"
                  detail="Set a time and optional meeting link for an application."
                  icon={CalendarDays}
                />
                <form
                  onSubmit={(event) =>
                    void submitForm(
                      event,
                      "/hr/recruitment/interviews",
                      (values) => ({
                        application_id: values.get("application_id"),
                        scheduled_at: new Date(
                          String(values.get("scheduled_at")),
                        ).toISOString(),
                        meeting_link: values.get("meeting_link"),
                      }),
                    )
                  }
                  className="mt-5 grid gap-3"
                >
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Application")}
                    <select name="application_id" required className={field}>
                      <option value="">{t("Select application")}</option>
                      {applications
                        .filter(
                          (application) =>
                            !["HIRED", "REJECTED"].includes(application.status),
                        )
                        .map((application) => (
                          <option key={application.id} value={application.id}>
                            {application.candidate_name} ·{" "}
                            {application.job_title}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Scheduled at")}
                    <input
                      name="scheduled_at"
                      type="datetime-local"
                      required
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Meeting link (optional)")}
                    <input
                      name="meeting_link"
                      type="url"
                      maxLength={500}
                      className={field}
                    />
                  </label>
                  <button
                    disabled={
                      busy ||
                      !applications.some(
                        (application) =>
                          !["HIRED", "REJECTED"].includes(application.status),
                      )
                    }
                    className={`${primary} justify-self-start`}
                  >
                    <CalendarDays size={16} />
                    {t("Schedule")}
                  </button>
                </form>
              </article>
              <article className={card}>
                <PanelHeading
                  title="Interview schedule"
                  detail="Review scheduled interviews and update their status."
                  icon={CalendarDays}
                />
                <div className="mt-5 space-y-3">
                  {interviews.length
                    ? interviews.map((interview) => (
                        <div
                          key={interview.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-4"
                        >
                          <div>
                            <h3 className="font-semibold text-slate-900">
                              {interview.candidate_name}
                            </h3>
                            <p className="mt-1 text-sm text-slate-600">
                              {interview.job_title}
                            </p>
                            <p className="mt-1 text-xs text-slate-500">
                              {new Date(
                                interview.scheduled_at,
                              ).toLocaleString()}
                            </p>
                          </div>
                          <select
                            aria-label={
                              t("Interview status") +
                              " " +
                              interview.candidate_name
                            }
                            value={interview.status}
                            disabled={busy}
                            onChange={(event) =>
                              void patchRecord(
                                "/hr/recruitment/interviews/" + interview.id,
                                { status: event.target.value },
                              )
                            }
                            className={selectStyle}
                          >
                            {["SCHEDULED", "COMPLETED", "CANCELLED"].map(
                              (status) => (
                                <option key={status} value={status}>
                                  {t(status)}
                                </option>
                              ),
                            )}
                          </select>
                        </div>
                      ))
                    : empty("No interviews scheduled yet.")}
                </div>
              </article>
            </>
          )}
          {tab === "offers" && (
            <>
              <article className={card}>
                <PanelHeading
                  title="Create offer letter"
                  detail="Record private offer terms for an eligible application."
                  icon={FileText}
                />
                <form
                  onSubmit={(event) =>
                    void submitForm(
                      event,
                      "/hr/recruitment/offers",
                      (values) => ({
                        application_id: values.get("application_id"),
                        title: values.get("title"),
                        salary_amount: values.get("salary_amount"),
                        joining_date: values.get("joining_date") || null,
                        notes: values.get("notes"),
                      }),
                    )
                  }
                  className="mt-5 grid gap-3 sm:grid-cols-2"
                >
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                    {t("Application")}
                    <select name="application_id" required className={field}>
                      <option value="">{t("Select application")}</option>
                      {applications
                        .filter(
                          (application) =>
                            !["HIRED", "REJECTED", "OFFERED"].includes(
                              application.status,
                            ),
                        )
                        .map((application) => (
                          <option key={application.id} value={application.id}>
                            {application.candidate_name} ·{" "}
                            {application.job_title}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                    {t("Offer title")}
                    <input
                      name="title"
                      required
                      maxLength={200}
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Salary amount")}
                    <input
                      name="salary_amount"
                      type="number"
                      min="0"
                      max="9999999999.99"
                      step="0.01"
                      required
                      className={field}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("Joining date")}
                    <input name="joining_date" type="date" className={field} />
                  </label>
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                    {t("Private offer notes")}
                    <textarea
                      name="notes"
                      maxLength={2000}
                      rows={3}
                      className={`${field} py-2`}
                    />
                  </label>
                  <div className="sm:col-span-2">
                    <button
                      disabled={
                        busy ||
                        !applications.some(
                          (application) =>
                            !["HIRED", "REJECTED", "OFFERED"].includes(
                              application.status,
                            ),
                        )
                      }
                      className={primary}
                    >
                      <Plus size={16} />
                      {t("Create offer")}
                    </button>
                  </div>
                </form>
                <p className="mt-4 text-xs leading-5 text-slate-500">
                  {t(
                    "Salary information is visible to workspace HR and owners. Acceptance does not create an employee or payroll record.",
                  )}
                </p>
              </article>
              <article className={card}>
                <PanelHeading
                  title="Offer letters"
                  detail="Review offer terms and update the offer status."
                  icon={FileText}
                />
                <div className="mt-5 space-y-3">
                  {offers.length
                    ? offers.map((offer) => (
                        <div
                          key={offer.id}
                          className="rounded-xl border border-slate-100 bg-slate-50/60 p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <h3 className="font-semibold text-slate-900">
                                {offer.candidate_name} · {offer.title}
                              </h3>
                              <p className="mt-1 text-sm text-slate-600">
                                {offer.job_title}
                              </p>
                            </div>
                            <select
                              aria-label={
                                t("Offer status") + " " + offer.candidate_name
                              }
                              value={offer.status}
                              disabled={
                                busy ||
                                ["ACCEPTED", "DECLINED", "WITHDRAWN"].includes(
                                  offer.status,
                                )
                              }
                              onChange={(event) =>
                                void patchRecord(
                                  "/hr/recruitment/offers/" + offer.id,
                                  { status: event.target.value },
                                )
                              }
                              className={selectStyle}
                            >
                              {[
                                "DRAFT",
                                "SENT",
                                "ACCEPTED",
                                "DECLINED",
                                "WITHDRAWN",
                              ].map((status) => (
                                <option key={status} value={status}>
                                  {t(status)}
                                </option>
                              ))}
                            </select>
                          </div>
                          <p className="mt-3 text-xs text-slate-500">
                            {t("Salary amount")} · {offer.salary_amount} ·{" "}
                            {offer.joining_date || t("Joining date not set")}
                          </p>
                          {offer.notes && (
                            <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">
                              {offer.notes}
                            </p>
                          )}
                        </div>
                      ))
                    : empty("No offer letters yet.")}
                </div>
              </article>
            </>
          )}
        </section>
      )}
    </main>
  );
}
