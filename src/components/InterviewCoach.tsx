import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  MessageSquare, Loader2, ChevronRight, CheckCircle, AlertTriangle,
  Send, RotateCcw, Star, Download, Lightbulb
} from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useReportEnumLabel } from "@/hooks/use-report-enum-label";
import { writingToolToast } from "@/lib/writing-refusal";
import type { InterviewPrepLabels } from "@/lib/career-tools-export";

interface InterviewCoachProps {
  resumeText: string;
  industry?: string;
  currentRole?: string;
  // Paid tier: more questions, full STAR-method model answers, and a
  // downloadable prep-guide PDF — distinct from the free version on the scan
  // results page (6 questions, tips only, interactive practice only).
  isPremium?: boolean;
  // The purchase this page delivers (the success page's session_id). Sent
  // with every call so the server counts it against that purchase's own daily
  // allowance instead of the free tool's shared hourly one, which strangers
  // can spend: a buyer must not be told the tool is busy.
  sessionId?: string | null;
  // A copy already made and saved (a past buyer's delivery): shown as it is,
  // never generated again (RC-S12-042).
  savedCopy?: unknown;
}

interface Question {
  id: number;
  category: string;
  question: string;
  whyAsked: string;
  strongAnswerTips: string[];
  redFlags: string[];
  sampleOpener: string;
  modelAnswer?: string;
  timeLimit: string;
  difficulty: string;
}

interface Evaluation {
  score: number;
  grade: string;
  strengths: string[];
  improvements: string[];
  revisedAnswer: string;
  recruiterReaction: string;
}

interface InterviewData {
  interviewProfile: {
    targetRole: string;
    difficulty: string;
    interviewType: string;
  };
  questions: Question[];
  interviewTips: {
    beforeInterview: string[];
    duringInterview: string[];
    closingQuestions: string[];
  };
}

const difficultyColors = {
  Easy: "bg-green-500/10 text-green-700",
  Medium: "bg-yellow-500/10 text-yellow-700",
  Hard: "bg-red-500/10 text-red-700",
};

const categoryColors: Record<string, string> = {
  Behavioral: "bg-blue-500/10 text-blue-700",
  Technical: "bg-purple-500/10 text-purple-700",
  Situational: "bg-orange-500/10 text-orange-700",
  "Culture Fit": "bg-green-500/10 text-green-700",
};

/** A saved prep set, as the function's data or its whole reply ({ data }); null when it is neither. */
export function savedInterviewData(saved: unknown): InterviewData | null {
  const outer = saved && typeof saved === "object" ? (saved as Record<string, unknown>) : null;
  const inner = outer && Array.isArray(outer.questions) ? outer : outer?.data && typeof outer.data === "object" ? (outer.data as Record<string, unknown>) : null;
  return inner && Array.isArray(inner.questions) && inner.questions.length > 0 ? (inner as unknown as InterviewData) : null;
}

export function InterviewCoach({ resumeText, industry, currentRole, isPremium, sessionId, savedCopy }: InterviewCoachProps) {
  const { t, i18n } = useTranslation();
  // Difficulty and category arrive in English (the colours key on them); shown in the reader's language.
  const enumLabel = useReportEnumLabel();
  const [data, setData] = useState<InterviewData | null>(() => savedInterviewData(savedCopy));
  const [isLoading, setIsLoading] = useState(false);
  const [activeQuestion, setActiveQuestion] = useState<number | null>(null);
  // One draft per question (S13-125): a single shared draft showed question
  // 1's half-typed answer in question 3's box and sent it as question 3's
  // answer, and "Try again" on one question wiped every draft.
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const answerFor = (id: number) => answers[id] ?? "";
  const setAnswerFor = (id: number, text: string) => setAnswers((prev) => ({ ...prev, [id]: text }));
  const [evaluations, setEvaluations] = useState<Record<number, Evaluation>>({});
  const [evaluatingId, setEvaluatingId] = useState<number | null>(null);
  const [showTips, setShowTips] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const { toast } = useToast();

  /**
   * A failed call said in the reader's language (S14X-058): a sign-in, an
   * allowance or a limit with when it ends; anything else the tool's own
   * sentence. Never the client library's English "non-2xx" message.
   */
  const failed = async (error: unknown, fallback: string) => {
    const status = (error as { context?: { status?: number } } | null)?.context?.status;
    if (status === 401 || status === 429) {
      const said = await writingToolToast("coach", error, (k, d, v) => t(k, d, v), i18n.language);
      toast({ title: said.title, description: said.description, variant: "destructive" });
      return;
    }
    toast({ title: t('interviewCoach.error'), description: fallback, variant: "destructive" });
  };

  const generate = async () => {
    setIsLoading(true);
    try {
      const { data: result, error } = await supabase.functions.invoke("generate-interview-coach", {
        body: { resumeText, industry, currentRole, targetRole: currentRole, isPremium, sessionId: sessionId || undefined, language: localStorage.getItem('i18nextLng') },
      });
      if (error) return await failed(error, t('interviewCoach.generateFailed'));
      if (!result?.success) throw new Error("generation failed");
      setData(result.data);
    } catch {
      toast({ title: t('interviewCoach.error'), description: t('interviewCoach.generateFailed'), variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  /** The guide's labels in the reader's language (RC-S12-114). */
  const prepLabels = (): InterviewPrepLabels => ({
    title: t('writingTools.export.prepTitle', 'Interview Prep Guide'),
    whyAsked: t('writingTools.export.whyAsked', 'Why they ask:'),
    opener: t('writingTools.export.opener', 'Strong opener:'),
    modelAnswer: t('writingTools.export.modelAnswer', 'Model Answer (STAR method):'),
    tips: t('writingTools.export.tips', 'Tips:'),
    avoid: t('writingTools.export.avoid', 'Avoid:'),
    before: t('writingTools.export.before', 'Before the Interview'),
    during: t('writingTools.export.during', 'During the Interview'),
    askThem: t('writingTools.export.askThem', 'Questions to Ask Them'),
  });

  const handleExportPdf = async () => {
    if (!data) return;
    setIsExportingPdf(true);
    try {
      // The PDF's built-in fonts draw only Windows-1252. A guide they cannot
      // draw (a Hindi guide came out as raw bytes, S12-029) is handed to the
      // browser's print dialog, which draws every script, and the person is
      // told to choose "Save as PDF" there.
      const { exportInterviewPrepPDF } = await import("@/lib/career-tools-export");
      const saved = await exportInterviewPrepPDF(data, prepLabels(), { lang: i18n.language });
      if (saved?.method === "print") {
        toast({
          title: t('interviewCoach.toast.printTitle', 'Opened in your print dialog'),
          description: t('interviewCoach.toast.printDescription', "The PDF's fonts can't draw this guide's script, so choose \"Save as PDF\" in the print dialog to keep it."),
        });
      }
    } catch (err) {
      console.error("[InterviewCoach] PDF export failed:", err);
      toast({ title: t('interviewCoach.toast.exportFailed'), description: t('interviewCoach.toast.exportFailedDescription'), variant: "destructive" });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const submitAnswer = async (q: Question) => {
    const answer = answerFor(q.id);
    if (!answer.trim()) return;
    setEvaluatingId(q.id);
    try {
      const { data: result, error } = await supabase.functions.invoke("generate-interview-coach", {
        body: { resumeText, question: q.question, answer, category: q.category, mode: "evaluate", sessionId: sessionId || undefined, language: localStorage.getItem('i18nextLng') },
      });
      if (error) return await failed(error, t('interviewCoach.evaluateFailed'));
      if (!result?.success) throw new Error("evaluation failed");
      setEvaluations(prev => ({ ...prev, [q.id]: result.data }));
      setAnswerFor(q.id, "");
    } catch {
      toast({ title: t('interviewCoach.error'), description: t('interviewCoach.evaluateFailed'), variant: "destructive" });
    } finally {
      setEvaluatingId(null);
    }
  };

  if (!data) {
    return (
      <div className="text-center py-6 space-y-3">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-muted/50 text-muted-foreground text-xs mb-2">
          <MessageSquare className="w-3.5 h-3.5" />
          {t('interviewCoach.badge')}
        </div>
        <p className="text-xs text-muted-foreground max-w-sm mx-auto">
          {isPremium ? t('interviewCoach.descriptionPremium') : t('interviewCoach.descriptionFree')}
        </p>
        <Button onClick={generate} disabled={isLoading} size="sm" className="gap-2">
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquare className="w-4 h-4" />}
          {isLoading ? t('interviewCoach.preparing') : t('interviewCoach.startButton')}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Interview Profile */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs font-semibold text-foreground">{data.interviewProfile?.targetRole}</span>
        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted/50 text-muted-foreground">
          {enumLabel(data.interviewProfile?.difficulty ?? "")}
        </span>
        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted/50 text-muted-foreground">
          {data.interviewProfile?.interviewType}
        </span>
        {isPremium && (
          <Button
            size="sm"
            variant="outline"
            className="h-6 gap-1 text-[10px] px-2"
            disabled={isExportingPdf}
            onClick={handleExportPdf}
          >
            {isExportingPdf ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
            {t('interviewCoach.exportPrepGuide')}
          </Button>
        )}
        <button onClick={() => setShowTips(!showTips)} className={cn("text-[10px] text-primary hover:underline", !isPremium && "ml-auto")}>
          {showTips ? t('interviewCoach.hideTips') : t('interviewCoach.showTips')}
        </button>
      </div>

      {/* Tips panel */}
      {showTips && data.interviewTips && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-3 rounded-xl bg-muted/20 border border-border/50">
          <div>
            <p className="text-[10px] font-semibold text-muted-foreground uppercase mb-1">{t('interviewCoach.tips.before')}</p>
            {data.interviewTips.beforeInterview?.map((tip, i) => (
              <p key={i} className="text-[11px] text-foreground">• {tip}</p>
            ))}
          </div>
          <div>
            <p className="text-[10px] font-semibold text-muted-foreground uppercase mb-1">{t('interviewCoach.tips.during')}</p>
            {data.interviewTips.duringInterview?.map((tip, i) => (
              <p key={i} className="text-[11px] text-foreground">• {tip}</p>
            ))}
          </div>
          <div>
            <p className="text-[10px] font-semibold text-muted-foreground uppercase mb-1">{t('interviewCoach.tips.questionsToAsk')}</p>
            {data.interviewTips.closingQuestions?.map((tip, i) => (
              <p key={i} className="text-[11px] text-foreground">• {tip}</p>
            ))}
          </div>
        </div>
      )}

      {/* Questions */}
      <div className="space-y-2">
        {data.questions?.map((q) => {
          const isActive = activeQuestion === q.id;
          const evaluation = evaluations[q.id];
          return (
            <div key={q.id} className="rounded-xl border border-border/50 overflow-hidden">
              <button
                onClick={() => setActiveQuestion(isActive ? null : q.id)}
                className="w-full flex items-center gap-2 p-3 text-left hover:bg-muted/20 transition-colors"
              >
                <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-medium shrink-0", categoryColors[q.category] || "bg-muted/50 text-muted-foreground")}>
                  {enumLabel(q.category)}
                </span>
                <span className="text-xs font-medium text-foreground flex-1">{q.question}</span>
                <div className="flex items-center gap-1 shrink-0">
                  {evaluation && (
                    <span className={cn("text-[10px] font-bold px-1.5 py-0.5 rounded-full",
                      evaluation.score >= 7 ? "bg-green-500/10 text-green-700" :
                      evaluation.score >= 5 ? "bg-yellow-500/10 text-yellow-700" :
                      "bg-red-500/10 text-red-700"
                    )}>{evaluation.grade}</span>
                  )}
                  <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full", difficultyColors[q.difficulty as keyof typeof difficultyColors] || "bg-muted/50 text-muted-foreground")}>
                    {enumLabel(q.difficulty)}
                  </span>
                  <ChevronRight className={cn("w-3.5 h-3.5 text-muted-foreground transition-transform", isActive && "rotate-90")} />
                </div>
              </button>

              {isActive && (
                <div className="px-3 pb-3 space-y-3 border-t border-border/30 pt-3">
                  <div className="text-[11px] text-muted-foreground">
                    <span className="font-semibold">{t('interviewCoach.whyTheyAsk')}</span> {q.whyAsked}
                  </div>

                  {/* Answer input */}
                  {!evaluation && (
                    <div className="space-y-2">
                      <textarea
                        value={answerFor(q.id)}
                        onChange={(e) => setAnswerFor(q.id, e.target.value)}
                        placeholder={t('interviewCoach.answerPlaceholder')}
                        aria-label={t('interviewCoach.answerPlaceholder')}
                        className="w-full text-xs p-2 rounded-lg border border-border/50 bg-background min-h-[80px] resize-none focus:outline-none focus:ring-1 focus:ring-primary/30"
                      />
                      <div className="flex items-center gap-2">
                        <Button size="sm" className="gap-1 text-xs h-7" onClick={() => submitAnswer(q)} disabled={!answerFor(q.id).trim() || evaluatingId === q.id}>
                          {evaluatingId === q.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                          {evaluatingId === q.id ? t('interviewCoach.evaluating') : t('interviewCoach.submitAnswer')}
                        </Button>
                        <span className="text-[10px] text-muted-foreground">⏱ {q.timeLimit}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-muted/20">
                        <p className="text-[10px] font-semibold text-muted-foreground mb-1">{t('interviewCoach.strongOpener')}</p>
                        <p className="text-[11px] text-foreground italic">"{q.sampleOpener}"</p>
                      </div>
                      {isPremium && q.modelAnswer && (
                        <div className="p-2 rounded-lg bg-primary/5 border border-primary/20">
                          <p className="text-[10px] font-semibold text-primary mb-1 flex items-center gap-1">
                            <Lightbulb className="w-3 h-3" /> {t('interviewCoach.fullModelAnswer')}
                          </p>
                          <p className="text-[11px] text-foreground whitespace-pre-wrap">{q.modelAnswer}</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Evaluation */}
                  {evaluation && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 mb-2">
                        <span className={cn("text-lg font-bold",
                          evaluation.score >= 7 ? "text-green-600" : evaluation.score >= 5 ? "text-yellow-600" : "text-red-600"
                        )}>{evaluation.score}/10</span>
                        <span className="text-xs text-muted-foreground">"{evaluation.recruiterReaction}"</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <p className="text-[10px] font-semibold text-green-700 mb-0.5">{t('interviewCoach.strengths')}</p>
                          {evaluation.strengths?.map((s, i) => (
                            <div key={i} className="flex items-start gap-1 text-[11px]">
                              <CheckCircle className="w-3 h-3 text-green-600 shrink-0 mt-0.5" />
                              <span>{s}</span>
                            </div>
                          ))}
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold text-orange-700 mb-0.5">{t('interviewCoach.improve')}</p>
                          {evaluation.improvements?.map((s, i) => (
                            <div key={i} className="flex items-start gap-1 text-[11px]">
                              <AlertTriangle className="w-3 h-3 text-orange-600 shrink-0 mt-0.5" />
                              <span>{s}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-primary/5 border border-primary/20">
                        <p className="text-[10px] font-semibold text-primary mb-0.5">{t('interviewCoach.strongerVersion')}</p>
                        <p className="text-[11px] text-foreground">{evaluation.revisedAnswer}</p>
                      </div>
                      <Button size="sm" variant="ghost" className="text-xs h-6 gap-1" onClick={() => {
                        setEvaluations(prev => { const n = {...prev}; delete n[q.id]; return n; });
                        setAnswerFor(q.id, "");
                      }}>
                        <RotateCcw className="w-3 h-3" /> {t('interviewCoach.tryAgain')}
                      </Button>
                    </div>
                  )}

                  {/* Tips and Red Flags */}
                  {!evaluation && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <p className="text-[10px] font-semibold text-green-700 mb-0.5">{t('interviewCoach.tipsForStrongAnswer')}</p>
                        {q.strongAnswerTips?.map((tip, i) => (
                          <p key={i} className="text-[11px] text-foreground">✓ {tip}</p>
                        ))}
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold text-red-700 mb-0.5">{t('interviewCoach.redFlagsToAvoid')}</p>
                        {q.redFlags?.map((tip, i) => (
                          <p key={i} className="text-[11px] text-foreground">✗ {tip}</p>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Score summary */}
      {Object.keys(evaluations).length > 0 && (
        <div className="rounded-xl bg-muted/20 border border-border/50 p-3 text-center">
          <p className="text-xs text-muted-foreground mb-1">{t('interviewCoach.questionsAnswered', { answered: Object.keys(evaluations).length, total: data.questions?.length })}</p>
          <p className="text-lg font-bold text-foreground">
            {t('interviewCoach.avgScore', { score: (Object.values(evaluations).reduce((sum, e) => sum + e.score, 0) / Object.keys(evaluations).length).toFixed(1) })}
          </p>
        </div>
      )}
    </div>
  );
}
