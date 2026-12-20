"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ClipboardList,
  MessageSquare,
  Search,
  Send,
  Users,
} from "lucide-react";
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

type Question = {
  id: string;
  question_text: string;
  question_type: "RATING" | "TEXT" | "MULTIPLE_CHOICE";
  options: string[];
  is_required: boolean;
  order_index: number;
};
type Survey = {
  id: string;
  title: string;
  description: string;
  status: string;
  expires_at: string | null;
  has_responded: boolean;
  questions: Question[];
};
type DraftQuestion = {
  question_text: string;
  question_type: Question["question_type"];
  options: string;
  is_required: boolean;
};
type Result = {
  survey_id: string;
  response_count: number;
  results_suppressed: boolean;
  questions: Array<Record<string, unknown>>;
};
const blankQuestion = (): DraftQuestion => ({
  question_text: "",
  question_type: "RATING",
  options: "",
  is_required: true,
});

export default function HRSurveysPage() {
  const { t } = useLanguage();
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [view, setView] = useState<"records" | "create">("records");
  const [canManage, setCanManage] = useState(false);
  const [questions, setQuestions] = useState<DraftQuestion[]>([
    blankQuestion(),
  ]);
  const [answers, setAnswers] = useState<
    Record<string, Record<string, string>>
  >({});
  const [results, setResults] = useState<Record<string, Result>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [surveyResponse, profile] = await Promise.all([
        apiFetch("/hr/surveys"),
        apiFetch("/auth/me"),
      ]);
      const body = await surveyResponse.json();
      if (!surveyResponse.ok)
        throw new Error(body.detail || body.error || "Could not load surveys.");
      setSurveys(body);
      if (profile.ok) {
        const user = await profile.json();
        setCanManage(["OWNER", "HR"].includes(user.role));
      }
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not load surveys.",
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
    const data = new FormData(form);
    const payload = {
      title: data.get("title"),
      description: data.get("description"),
      expires_at: data.get("expires_at")
        ? new Date(String(data.get("expires_at"))).toISOString()
        : null,
      questions: questions.map((item) => ({
        question_text: item.question_text,
        question_type: item.question_type,
        is_required: item.is_required,
        options:
          item.question_type === "MULTIPLE_CHOICE"
            ? item.options
                .split("\n")
                .map((option) => option.trim())
                .filter(Boolean)
            : [],
      })),
    };
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch("/hr/surveys", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not create survey.",
        );
      form.reset();
      setQuestions([blankQuestion()]);
      setView("records");
      setMessage(t("Survey created as draft."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not create survey.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(survey: Survey, status: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/surveys/${survey.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not update survey.",
        );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not update survey.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitResponse(
    survey: Survey,
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    const values = answers[survey.id] || {};
    const payload = {
      answers: survey.questions.map((question) => {
        const answer = values[question.id] || "";
        return question.question_type === "RATING"
          ? {
              question_id: question.id,
              rating_value: answer ? Number(answer) : null,
              answer_text: "",
            }
          : {
              question_id: question.id,
              answer_text: answer,
              rating_value: null,
            };
      }),
    };
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/surveys/${survey.id}/responses`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not submit survey.",
        );
      setMessage(t("Survey response submitted."));
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not submit survey.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function showResults(survey: Survey) {
    setBusy(true);
    setMessage("");
    try {
      const response = await apiFetch(`/hr/surveys/${survey.id}/results`);
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          body.detail || body.error || "Could not load survey results.",
        );
      setResults((current) => ({ ...current, [survey.id]: body }));
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load survey results.",
      );
    } finally {
      setBusy(false);
    }
  }

  const updateQuestion = (index: number, changes: Partial<DraftQuestion>) =>
    setQuestions((current) =>
      current.map((item, idx) =>
        idx === index ? { ...item, ...changes } : item,
      ),
    );

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const visible = surveys.filter(
    (survey) =>
      (filter === "ALL" || survey.status === filter) &&
      (survey.title + " " + survey.description)
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );

  return (
    <main className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <HRPageOverview
        title="Employee surveys"
        description="Create surveys, collect responses, and review privacy-protected aggregates."
        metrics={[
          {
            label: "Total surveys",
            value: surveys.length,
            icon: ClipboardList,
          },
          {
            label: "Active surveys",
            value: surveys.filter((survey) => survey.status === "ACTIVE")
              .length,
            icon: MessageSquare,
          },
          {
            label: "Responded",
            value: surveys.filter((survey) => survey.has_responded).length,
            icon: Send,
          },
          {
            label: "Drafts",
            value: surveys.filter((survey) => survey.status === "DRAFT").length,
            icon: Users,
          },
        ]}
      />
      {message && (
        <WorkflowFeedback message={message} onRefresh={() => void load()} />
      )}
      <HRPageTabs value={view} onChange={setView} items={[
        { id: "records", label: "Survey records", icon: ClipboardList },
        ...(canManage ? [{ id: "create" as const, label: "Create survey", icon: MessageSquare }] : []),
      ]} />
      {canManage && view === "create" && (
        <section className={hrCard}>
          <form onSubmit={(event) => void create(event)} className="mt-4">
            <HRPanelHeading
              title="Create survey"
              description="Define questions and set an optional expiry."
              icon={ClipboardList}
            />
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-600">
                {t("Title")}
                <input
                  name="title"
                  required
                  maxLength={200}
                  className={field}
                />
              </label>
              <label className="text-xs font-semibold text-slate-600">
                {t("Expiry (optional)")}
                <input
                  name="expires_at"
                  type="datetime-local"
                  className={field}
                />
              </label>
              <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                {t("Description")}
                <textarea
                  name="description"
                  maxLength={1000}
                  rows={2}
                  className={`${field} py-2`}
                />
              </label>
            </div>
            <div className="mt-5 space-y-4">
              {questions.map((question, index) => (
                <div
                  key={index}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                      {t("Question {value1}", { value1: index + 1 })}
                      <input
                        value={question.question_text}
                        onChange={(event) =>
                          updateQuestion(index, {
                            question_text: event.target.value,
                          })
                        }
                        required
                        minLength={3}
                        maxLength={500}
                        className={field}
                      />
                    </label>
                    <label className="text-xs font-semibold text-slate-600">
                      {t("Question type")}
                      <select
                        value={question.question_type}
                        onChange={(event) =>
                          updateQuestion(index, {
                            question_type: event.target
                              .value as DraftQuestion["question_type"],
                          })
                        }
                        className={field}
                      >
                        <option value="RATING">{t("Rating (1–5)")}</option>
                        <option value="TEXT">{t("Free text")}</option>
                        <option value="MULTIPLE_CHOICE">
                          {t("Multiple choice")}
                        </option>
                      </select>
                    </label>
                    <label className="flex items-center gap-2 pt-5 text-xs font-semibold text-slate-600">
                      <input
                        type="checkbox"
                        checked={question.is_required}
                        onChange={(event) =>
                          updateQuestion(index, {
                            is_required: event.target.checked,
                          })
                        }
                      />
                      {t("Required")}
                    </label>
                    {question.question_type === "MULTIPLE_CHOICE" && (
                      <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
                        {t("Choices (one per line)")}
                        <textarea
                          value={question.options}
                          onChange={(event) =>
                            updateQuestion(index, {
                              options: event.target.value,
                            })
                          }
                          required
                          rows={3}
                          className={`${field} py-2`}
                        />
                      </label>
                    )}
                  </div>
                  {questions.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setQuestions((current) =>
                          current.filter((_, idx) => idx !== index),
                        )
                      }
                      className="mt-3 text-xs font-semibold text-rose-700"
                    >
                      {t("Remove question")}
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={questions.length >= 50}
                onClick={() =>
                  setQuestions((current) => [...current, blankQuestion()])
                }
                className="min-h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold disabled:opacity-50"
              >
                {t("Add question")}
              </button>
              <button
                disabled={busy}
                className="min-h-10 rounded-lg bg-[#155a45] px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                {t("Save draft")}
              </button>
            </div>
          </form>
        </section>
      )}

      {view === "records" && <>
      <section className={hrCard}>
        <HRPanelHeading
          title="Survey workspace"
          description="Responses are linked to your employee profile to prevent duplicates. Results exclude free-text content and require at least five responses."
          icon={MessageSquare}
        />
        <div className="mt-5 flex flex-wrap gap-2">
          <label className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3 text-slate-500">
            <Search size={16} />
            <input
              aria-label={t("Search surveys")}
              placeholder={t("Search surveys")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
          <select
            aria-label={t("Filter by status")}
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm"
          >
            {["ALL", "DRAFT", "ACTIVE", "CLOSED"].map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        </div>
      </section>
      {loading ? (
        <ContentSkeleton variant="cards" label={t("Loading surveys")} />
      ) : (
        <section className="mt-5 space-y-4">
          {visible.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white px-5 py-8 text-sm text-slate-500">
              {t("No surveys available.")}
            </p>
          ) : (
            visible.map((survey) => (
              <article key={survey.id} className={hrCard}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">
                      {survey.title}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      {t(survey.status)}
                      {survey.expires_at
                        ? ` · ${t("Expires")}: ${new Date(survey.expires_at).toLocaleString()}`
                        : ""}
                    </p>
                    {survey.description && (
                      <p className="mt-2 text-sm text-slate-600">
                        {survey.description}
                      </p>
                    )}
                  </div>
                  {canManage ? (
                    <div className="flex gap-2">
                      {survey.status === "DRAFT" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void changeStatus(survey, "ACTIVE")}
                          className="rounded-md bg-[#155a45] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          {t("Publish")}
                        </button>
                      )}
                      {survey.status === "ACTIVE" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void changeStatus(survey, "CLOSED")}
                          className="rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold disabled:opacity-50"
                        >
                          {t("Close")}
                        </button>
                      )}
                      {survey.status !== "DRAFT" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void showResults(survey)}
                          className="rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold disabled:opacity-50"
                        >
                          {t("View aggregate results")}
                        </button>
                      )}
                    </div>
                  ) : (
                    survey.has_responded && (
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">
                        {t("Responded")}
                      </span>
                    )
                  )}
                </div>
                {!canManage && !survey.has_responded && (
                  <form
                    onSubmit={(event) => void submitResponse(survey, event)}
                    className="mt-4 space-y-4 border-t border-slate-200 pt-4"
                  >
                    {survey.questions.map((question) => (
                      <label
                        key={question.id}
                        className="block text-sm font-semibold"
                      >
                        {question.question_text}
                        {question.is_required && (
                          <span className="ml-1 text-rose-600">*</span>
                        )}
                        {question.question_type === "RATING" ? (
                          <select
                            required={question.is_required}
                            value={
                              (answers[survey.id] || {})[question.id] || ""
                            }
                            onChange={(event) =>
                              setAnswers((current) => ({
                                ...current,
                                [survey.id]: {
                                  ...current[survey.id],
                                  [question.id]: event.target.value,
                                },
                              }))
                            }
                            className={field}
                          >
                            <option value="">{t("Select rating")}</option>
                            {[1, 2, 3, 4, 5].map((value) => (
                              <option key={value} value={value}>
                                {value}
                              </option>
                            ))}
                          </select>
                        ) : question.question_type === "MULTIPLE_CHOICE" ? (
                          <select
                            required={question.is_required}
                            value={
                              (answers[survey.id] || {})[question.id] || ""
                            }
                            onChange={(event) =>
                              setAnswers((current) => ({
                                ...current,
                                [survey.id]: {
                                  ...current[survey.id],
                                  [question.id]: event.target.value,
                                },
                              }))
                            }
                            className={field}
                          >
                            <option value="">{t("Select an option")}</option>
                            {question.options.map((option) => (
                              <option key={option} value={option}>
                                {option}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <textarea
                            required={question.is_required}
                            maxLength={2000}
                            value={
                              (answers[survey.id] || {})[question.id] || ""
                            }
                            onChange={(event) =>
                              setAnswers((current) => ({
                                ...current,
                                [survey.id]: {
                                  ...current[survey.id],
                                  [question.id]: event.target.value,
                                },
                              }))
                            }
                            rows={3}
                            className={`${field} py-2`}
                          />
                        )}
                      </label>
                    ))}
                    <button
                      disabled={busy}
                      className="min-h-10 rounded-lg bg-[#155a45] px-4 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {t("Submit response")}
                    </button>
                  </form>
                )}
                {canManage && results[survey.id] && (
                  <div className="mt-4 border-t border-slate-200 pt-4">
                    <p className="text-sm font-semibold">
                      {t("Responses")}: {results[survey.id].response_count}
                    </p>
                    {results[survey.id].results_suppressed ? (
                      <p className="mt-2 text-sm text-slate-600">
                        {t(
                          "Aggregates are hidden until at least five employees have responded.",
                        )}
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-3">
                        {results[survey.id].questions.map((question, index) => (
                          <li
                            key={String(question.question_id || index)}
                            className="rounded-lg bg-slate-50 p-3 text-sm"
                          >
                            <strong>{String(question.question_text)}</strong>
                            <pre className="mt-2 whitespace-pre-wrap text-xs text-slate-600">
                              {JSON.stringify(
                                Object.fromEntries(
                                  Object.entries(question).filter(
                                    ([key]) =>
                                      ![
                                        "question_id",
                                        "question_text",
                                        "question_type",
                                      ].includes(key),
                                  ),
                                ),
                                null,
                                2,
                              )}
                            </pre>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </article>
            ))
          )}
        </section>
      )}
      </>}
    </main>
  );
}
