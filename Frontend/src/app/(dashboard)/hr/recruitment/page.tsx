"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { ContentSkeleton } from "@/components/content-skeleton";
import { WorkflowFeedback } from "@/components/workflow-feedback";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type Job = { id: string; title: string; department_name: string | null; location: string; employment_type: string; description: string; requirements: string; status: string };
type Candidate = { id: string; full_name: string; first_name: string; last_name: string; email: string; phone: string; parsed_skills: string[]; source: string };
type Application = { id: string; job_id: string; job_title: string; candidate_id: string; candidate_name: string; candidate_email: string; status: string };
type Interview = { id: string; application_id: string; candidate_name: string; job_title: string; scheduled_at: string; meeting_link: string; status: string; rating: number | null; feedback: string };
type Offer = { id: string; application_id: string; candidate_name: string; candidate_email: string; job_title: string; title: string; salary_amount: string; joining_date: string | null; status: string; notes: string };
const field = "mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-sm";

export default function HRRecruitmentPage() {
  const { t } = useLanguage();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [interviews, setInterviews] = useState<Interview[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [resumeText, setResumeText] = useState("");
  const [parsedSkills, setParsedSkills] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const responses = await Promise.all([
        apiFetch("/hr/recruitment/jobs"), apiFetch("/hr/recruitment/candidates"),
        apiFetch("/hr/recruitment/applications"), apiFetch("/hr/recruitment/interviews"), apiFetch("/hr/recruitment/offers"),
      ]);
      const bodies = await Promise.all(responses.map(response => response.json()));
      if (responses.some(response => !response.ok)) throw new Error("Could not load recruitment records.");
      setJobs(bodies[0]); setCandidates(bodies[1]); setApplications(bodies[2]); setInterviews(bodies[3]); setOffers(bodies[4]);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not load recruitment records."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function submitForm(event: FormEvent<HTMLFormElement>, endpoint: string, makePayload?: (values: FormData) => object) {
    event.preventDefault(); const form = event.currentTarget; const values = new FormData(form);
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch(endpoint, { method: "POST", body: JSON.stringify(makePayload ? makePayload(values) : Object.fromEntries(values.entries())) });
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || JSON.stringify(body));
      form.reset();
      if (endpoint === "/hr/recruitment/candidates") { setResumeText(""); setParsedSkills([]); }
      setMessage(t("Recruitment record saved.")); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save recruitment record."); }
    finally { setBusy(false); }
  }

  async function patchRecord(endpoint: string, payload: object) {
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch(endpoint, { method: "PATCH", body: JSON.stringify(payload) });
      const body = await response.json(); if (!response.ok) throw new Error(body.detail || body.error || JSON.stringify(body));
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update recruitment record."); }
    finally { setBusy(false); }
  }

  async function parseResumeText() {
    setBusy(true); setMessage("");
    try {
      const response = await apiFetch("/hr/recruitment/candidates/parse-resume", { method: "POST", body: JSON.stringify({ resume_text: resumeText }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || JSON.stringify(body));
      setParsedSkills(body.parsed_skills);
      setMessage(body.summary);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not parse resume text."); }
    finally { setBusy(false); }
  }

  return <main className="w-full min-w-0 px-5 py-8 md:px-8">
    <EnterpriseHeading title={t("Recruitment")} description={t("Manage tenant-private jobs, candidates, applications, offers, and interviews. Pasted resume text is parsed transiently and is not stored.")} />
    {message && <div className="mt-4"><WorkflowFeedback message={message} onRefresh={() => void load()} /></div>}
    {loading ? <div className="mt-5"><ContentSkeleton variant="table" label={t("Loading recruitment")}/></div> : <>
      <section className="mt-5 grid gap-5 xl:grid-cols-2">
        <div className="rounded-xl border border-line bg-white p-5 shadow-card">
          <h2 className="text-base font-bold">{t("Create job posting")}</h2>
          <form onSubmit={event => void submitForm(event, "/hr/recruitment/jobs")} className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">{t("Job title")}<input name="title" required maxLength={200} className={field}/></label>
            <label className="text-xs font-semibold text-slate-600">{t("Location")}<input name="location" maxLength={100} className={field}/></label>
            <label className="text-xs font-semibold text-slate-600">{t("Employment type")}<input name="employment_type" maxLength={50} placeholder={t("Full-time, part-time, contract")} className={field}/></label>
            <label className="text-xs font-semibold text-slate-600">{t("Status")}<select name="status" className={field}><option value="DRAFT">{t("Draft")}</option><option value="OPEN">{t("Open")}</option></select></label>
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">{t("Description")}<textarea name="description" required maxLength={4000} rows={3} className={`${field} py-2`}/></label>
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">{t("Requirements")}<textarea name="requirements" maxLength={4000} rows={2} className={`${field} py-2`}/></label>
            <button disabled={busy} className="min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Save job")}</button>
          </form>
          <ul className="mt-4 divide-y divide-line">{jobs.map(job => <li key={job.id} className="flex items-center justify-between gap-3 py-3 text-sm"><span><strong>{job.title}</strong><span className="ml-2 text-xs text-slate-500">{job.location || t("Location not set")} · {t(job.status)}</span></span>{job.status !== "CLOSED" && <button type="button" disabled={busy} onClick={() => void patchRecord(`/hr/recruitment/jobs/${job.id}`, { status: "CLOSED" })} className="text-xs font-semibold text-rose-700 disabled:opacity-50">{t("Close posting")}</button>}</li>)}</ul>
        </div>
        <div className="rounded-xl border border-line bg-white p-5 shadow-card">
          <h2 className="text-base font-bold">{t("Add candidate")}</h2>
          <form onSubmit={event => void submitForm(event, "/hr/recruitment/candidates", values => ({
            first_name: values.get("first_name"), last_name: values.get("last_name"), email: values.get("email"),
            phone: values.get("phone"), source: values.get("source"),
            parsed_skills: parsedSkills,
          }))} className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600">{t("First name")}<input name="first_name" required maxLength={100} className={field}/></label>
            <label className="text-xs font-semibold text-slate-600">{t("Last name")}<input name="last_name" required maxLength={100} className={field}/></label>
            <label className="text-xs font-semibold text-slate-600">{t("Email")}<input name="email" type="email" required maxLength={254} className={field}/></label>
            <label className="text-xs font-semibold text-slate-600">{t("Phone")}<input name="phone" maxLength={32} className={field}/></label>
            <label className="text-xs font-semibold text-slate-600">{t("Source")}<input name="source" maxLength={100} placeholder={t("Referral, career page")} className={field}/></label>
            <label className="text-xs font-semibold text-slate-600">{t("Skills (comma-separated)")}<input name="parsed_skills" value={parsedSkills.join(", ")} onChange={event => setParsedSkills(event.target.value.split(",").map(item => item.trim()).filter(Boolean))} maxLength={1000} className={field}/></label>
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">{t("Paste resume text for skill extraction")}<textarea value={resumeText} onChange={event => setResumeText(event.target.value)} maxLength={20000} rows={4} className={`${field} py-2`}/></label>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-3"><button type="button" disabled={busy || resumeText.trim().length < 20} onClick={() => void parseResumeText()} className="min-h-9 rounded-lg border border-line px-3 text-xs font-semibold disabled:opacity-50">{t("Extract skills")}</button><span className="text-xs text-slate-500">{t("Text is sent for parsing but is not saved or included in audit logs.")}</span></div>
            <button disabled={busy} className="min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Save candidate")}</button>
          </form>
          <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[450px] text-left text-xs"><thead className="text-slate-500"><tr><th className="py-2">{t("Candidate")}</th><th>{t("Email")}</th><th>{t("Skills")}</th></tr></thead><tbody>{candidates.slice(0, 8).map(candidate => <tr key={candidate.id} className="border-t border-line"><td className="py-2">{candidate.full_name}</td><td>{candidate.email}</td><td>{candidate.parsed_skills.join(", ") || "—"}</td></tr>)}</tbody></table></div>
        </div>
      </section>
      <section className="mt-5 rounded-xl border border-line bg-white p-5 shadow-card">
        <h2 className="text-base font-bold">{t("Offer letters")}</h2>
        <p className="mt-1 text-xs text-slate-500">{t("Record offer terms for an application. Salary information is visible to workspace HR and owners; acceptance does not create an employee or payroll record.")}</p>
        <form onSubmit={event => void submitForm(event, "/hr/recruitment/offers", values => ({
          application_id: values.get("application_id"), title: values.get("title"), salary_amount: values.get("salary_amount"),
          joining_date: values.get("joining_date") || null, notes: values.get("notes"),
        }))} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-semibold text-slate-600">{t("Application")}<select name="application_id" required className={field}><option value="">{t("Select application")}</option>{applications.filter(application => !["HIRED", "REJECTED", "OFFERED"].includes(application.status)).map(application => <option key={application.id} value={application.id}>{application.candidate_name} · {application.job_title}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-600">{t("Offer title")}<input name="title" required maxLength={200} className={field}/></label>
          <label className="text-xs font-semibold text-slate-600">{t("Salary amount")}<input name="salary_amount" type="number" min="0" max="9999999999.99" step="0.01" required className={field}/></label>
          <label className="text-xs font-semibold text-slate-600">{t("Joining date")}<input name="joining_date" type="date" className={field}/></label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2 lg:col-span-3">{t("Private offer notes")}<textarea name="notes" maxLength={2000} rows={2} className={`${field} py-2`}/></label>
          <button disabled={busy || !applications.some(application => !["HIRED", "REJECTED", "OFFERED"].includes(application.status))} className="min-h-10 self-end rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Create offer")}</button>
        </form>
        <div className="mt-4 space-y-3">{offers.map(offer => <article key={offer.id} className="flex flex-col gap-3 border-t border-line pt-3 text-sm sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold">{offer.candidate_name} · {offer.title}</p><p className="text-xs text-slate-500">{offer.job_title} · {t("Salary amount")}: {offer.salary_amount} · {offer.joining_date || t("Joining date not set")}</p>{offer.notes && <p className="mt-1 text-xs text-slate-600">{offer.notes}</p>}</div><select aria-label={`${t("Offer status")} ${offer.candidate_name}`} value={offer.status} disabled={busy || ["ACCEPTED", "DECLINED", "WITHDRAWN"].includes(offer.status)} onChange={event => void patchRecord(`/hr/recruitment/offers/${offer.id}`, { status: event.target.value })} className="min-h-9 rounded-md border border-line bg-white px-2 text-xs">{["DRAFT", "SENT", "ACCEPTED", "DECLINED", "WITHDRAWN"].map(status => <option key={status} value={status}>{t(status)}</option>)}</select></article>)}</div>
      </section>
      <section className="mt-5 grid gap-5 xl:grid-cols-2">
        <div className="rounded-xl border border-line bg-white p-5 shadow-card">
          <h2 className="text-base font-bold">{t("Create application")}</h2>
          <form onSubmit={event => void submitForm(event, "/hr/recruitment/applications")} className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600">{t("Open job")}<select name="job_id" required className={field}><option value="">{t("Select job")}</option>{jobs.filter(job => job.status === "OPEN").map(job => <option key={job.id} value={job.id}>{job.title}</option>)}</select></label>
            <label className="text-xs font-semibold text-slate-600">{t("Candidate")}<select name="candidate_id" required className={field}><option value="">{t("Select candidate")}</option>{candidates.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.full_name} · {candidate.email}</option>)}</select></label>
            <button disabled={busy || !jobs.some(job => job.status === "OPEN") || !candidates.length} className="min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Add application")}</button>
          </form>
          <div className="mt-4 space-y-3">{applications.map(application => <article key={application.id} className="flex flex-col gap-3 border-t border-line pt-3 text-sm sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold">{application.candidate_name} · {application.job_title}</p><p className="text-xs text-slate-500">{application.candidate_email}</p></div><select aria-label={`${t("Application status")} ${application.candidate_name}`} value={application.status} disabled={busy || ["HIRED", "REJECTED"].includes(application.status)} onChange={event => void patchRecord(`/hr/recruitment/applications/${application.id}/status`, { status: event.target.value })} className="min-h-9 rounded-md border border-line bg-white px-2 text-xs">{["APPLIED", "SCREENING", "INTERVIEWING", "OFFERED", "HIRED", "REJECTED"].map(status => <option key={status} value={status}>{t(status)}</option>)}</select></article>)}</div>
        </div>
        <div className="rounded-xl border border-line bg-white p-5 shadow-card">
          <h2 className="text-base font-bold">{t("Schedule interview")}</h2>
          <form onSubmit={event => void submitForm(event, "/hr/recruitment/interviews", values => ({
            application_id: values.get("application_id"), scheduled_at: new Date(String(values.get("scheduled_at"))).toISOString(), meeting_link: values.get("meeting_link"),
          }))} className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">{t("Application")}<select name="application_id" required className={field}><option value="">{t("Select application")}</option>{applications.filter(application => !["HIRED", "REJECTED"].includes(application.status)).map(application => <option key={application.id} value={application.id}>{application.candidate_name} · {application.job_title}</option>)}</select></label>
            <label className="text-xs font-semibold text-slate-600">{t("Scheduled at")}<input name="scheduled_at" type="datetime-local" required className={field}/></label>
            <label className="text-xs font-semibold text-slate-600">{t("Meeting link (optional)")}<input name="meeting_link" type="url" maxLength={500} className={field}/></label>
            <button disabled={busy || !applications.length} className="min-h-10 rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">{t("Schedule")}</button>
          </form>
          <div className="mt-4 space-y-3">{interviews.map(interview => <article key={interview.id} className="flex flex-col gap-2 border-t border-line pt-3 text-sm sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold">{interview.candidate_name} · {interview.job_title}</p><p className="text-xs text-slate-500">{new Date(interview.scheduled_at).toLocaleString()} · {t(interview.status)}</p></div><select aria-label={`${t("Interview status")} ${interview.candidate_name}`} value={interview.status} disabled={busy} onChange={event => void patchRecord(`/hr/recruitment/interviews/${interview.id}`, { status: event.target.value })} className="min-h-9 rounded-md border border-line bg-white px-2 text-xs">{["SCHEDULED", "COMPLETED", "CANCELLED"].map(status => <option key={status} value={status}>{t(status)}</option>)}</select></article>)}</div>
        </div>
      </section>
    </>}
  </main>;
}
