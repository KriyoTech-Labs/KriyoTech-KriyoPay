"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Mic, Volume2, CalendarDays, Clock3, Wallet, CalendarPlus, Send } from "lucide-react";
import { hrField, hrButton, hrSecondary } from "@/components/hr-workspace";
import { HRPageOverview } from "@/components/hr-page-overview";
import { useLanguage } from "@/components/language-provider";
import { apiFetch } from "@/lib/api";

type SpeechResult = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type Recognition = {
  lang: string;
  onresult: ((event: SpeechResult) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
type LeaveType = { id: string; name: string };

export default function HRVoicePage() {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [listening, setListening] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaveForm, setLeaveForm] = useState(false);
  const [types, setTypes] = useState<LeaveType[]>([]);
  const recognition = useRef<Recognition | null>(null);
  useEffect(() => () => { recognition.current?.stop(); }, []);

  function listen() {
    if (listening) { recognition.current?.stop(); return; }
    const browser = window as SpeechWindow;
    const Constructor = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Constructor) { setError("Speech recognition is unavailable in this browser. Type your question instead."); return; }
    const session = new Constructor();
    session.lang = "en-IN";
    session.onresult = event => setQuery(event.results[0][0].transcript);
    session.onerror = () => setError("Microphone recognition failed.");
    session.onend = () => { setListening(false); recognition.current = null; };
    recognition.current = session;
    setError("");
    try { session.start(); setListening(true); }
    catch { setError("Unable to start the microphone."); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setAnswer("");
    setLeaveForm(false);
    try {
      const response = await apiFetch("/hr/voice/query", { method: "POST", body: JSON.stringify({ query }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Unable to process query.");
      setAnswer(data.text);
      if (data.intent === "request_leave") {
        const typesResponse = await apiFetch("/hr/leave/types");
        if (!typesResponse.ok) throw new Error("Unable to load leave types.");
        setTypes(await typesResponse.json());
        setLeaveForm(true);
      }
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to process query."); }
    finally { setBusy(false); }
  }

  async function requestLeave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const values = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const response = await apiFetch("/hr/leave/requests", { method: "POST", body: JSON.stringify(values) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || JSON.stringify(data));
      setLeaveForm(false);
      setAnswer("Leave request submitted for review.");
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to submit leave."); }
    finally { setBusy(false); }
  }

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview title="HR voice assistant" description="Ask about leave, attendance and your latest payslip." metrics={[]} />
      <section className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><Mic size={21} /></span>
          <div><p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">{t("Assistant")}</p>
            <h2 className="text-xl font-semibold text-slate-900">{t("Ask a question")}</h2></div>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <label className="block text-sm font-semibold text-slate-700">{t("Your question")}
            <input className={hrField} value={query} onChange={e => setQuery(e.target.value)} required maxLength={200} placeholder={t("My leave balance")} />
          </label>
          <label className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
          <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
          {t("I consent to browser speech recognition. Audio may be sent to your browser provider.")}
          </label>
          <div className="flex gap-3">
            <button className={hrButton} disabled={busy || listening}><Send size={16} />{t("Ask")}</button>
            <button type="button" className={hrSecondary} disabled={!consent && !listening} onClick={listen}><Mic size={16} />{t(listening ? "Stop" : "Speak")}</button>
          </div>
        </form>
        {error && <p role="alert" className="text-red-600">{error}</p>}
        {answer && <div role="status" className="space-y-2 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-950"><p>{answer}</p>
          <button className={hrSecondary} onClick={() => { if ("speechSynthesis" in window) window.speechSynthesis.speak(new SpeechSynthesisUtterance(answer)); }}><Volume2 size={16} />Read aloud</button>
        </div>}
        {leaveForm && <form className="grid gap-3" onSubmit={requestLeave}>
          <label>Leave type<select className={hrField} name="leave_type_id" required defaultValue="">
            <option value="">Select type</option>
            {types.filter(t => !("is_active" in t) || t.is_active).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select></label>
          <label>Start date<input className={hrField} name="start_date" type="date" required /></label>
          <label>End date<input className={hrField} name="end_date" type="date" required /></label>
          <label>Reason<input className={hrField} name="reason" maxLength={1000} /></label>
          <button className={hrButton} disabled={busy}>Submit leave request</button>
        </form>}
      </div>
      <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-semibold text-slate-900">{t("Quick questions")}</h2>
        <p className="mt-1 text-sm text-slate-500">{t("Select a question to fill the input.")}</p>
        <div className="mt-4 space-y-2">
          {[
            { text: "My leave balance", icon: CalendarDays },
            { text: "My attendance", icon: Clock3 },
            { text: "My payslip", icon: Wallet },
            { text: "Request leave", icon: CalendarPlus },
          ].map(({ text, icon: Icon }) => <button key={text} type="button" onClick={() => setQuery(text)}
            className="flex w-full items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-3 text-left text-sm font-medium text-slate-700 hover:border-emerald-200 hover:bg-emerald-50">
            <Icon size={17} className="text-emerald-700" /> {t(text)}
          </button>)}
        </div>
      </aside>
      </section>
    </main>
  );
}
