import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Loader2, Timer } from "lucide-react";
import { InviteColleagues } from "@/components/InviteColleagues";

type Attempt = { attemptId: number; expiresAt: string; questions: Array<{ id: string; stem: string; options: string[] }> };
type Result = { correct: number; total: number; percent: number; passed: boolean; passPercent: number; missed: Array<{ stem: string; explanation: string }> };

/** Paeds Resus Life Support final exam for learners who do not need the AHA card, such as ILSP providers. */
export default function LifeSupportExam() {
  const params = useParams<{ course: string }>();
  const course = (["bls", "acls", "pals", "nrp", "hs"] as const).find((c) => c === params.course || (c === "hs" && params.course === "heartsaver")) ?? "bls";
  const title = course === "hs" ? "Heartsaver" : course.toUpperCase();
  const status = trpc.lifeSupportProgress.examStatus.useQuery({ course }, { retry: false });
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<Result | null>(null);
  const [now, setNow] = useState(Date.now());
  const start = trpc.lifeSupportProgress.startExam.useMutation({ onSuccess: a => { setAttempt(a); setAnswers({}); setResult(null); }, onError: e => toast.error(e.message) });
  const submit = trpc.lifeSupportProgress.submitExam.useMutation({ onSuccess: r => { setResult(r); setAttempt(null); void status.refetch(); }, onError: e => toast.error(e.message) });

  useEffect(() => {
    if (!attempt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [attempt]);
  const left = attempt ? Math.max(0, new Date(attempt.expiresAt).getTime() - now) : 0;
  useEffect(() => {
    if (attempt && left === 0 && !submit.isPending) submit.mutate({ attemptId: attempt.attemptId, answers });
  }, [left === 0]);

  const s = status.data;
  return (
    <div className="min-h-screen bg-background p-4 md:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold">{title} Life Support final exam</h1>
          <p className="text-sm text-muted-foreground">Paeds Resus final exam for the Life Support programme. It does not replace the AHA online exam for an AHA provider card.</p>
        </div>

        {result ? (
          <Card className={result.passed ? "border-emerald-300" : "border-amber-300"}>
            <CardHeader>
              <CardTitle>{result.passed ? `Passed with ${result.percent}%` : `${result.percent}%: not passed this time`}</CardTitle>
              <CardDescription>{result.correct} of {result.total} correct. The pass mark is {result.passPercent}%.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {result.missed.length ? <p className="font-medium">Worth revising:</p> : null}
              {result.missed.map((m, i) => (
                <div key={i} className="rounded-md border p-3"><p className="font-medium">{m.stem}</p><p className="text-muted-foreground mt-1">{m.explanation}</p></div>
              ))}
              {result.passed ? (
                <InviteColleagues
                  title="Who else on your shift should see this?"
                  achievement={{ eyebrow: `${title} final exam`, headline: `I passed my ${title} final exam`, lines: ["Paeds Resus Code Ready"], footer: "paedsresus.com/code-ready", stat: { value: `${result.percent}%`, label: "on the final exam" } }}
                />
              ) : null}
              <Link href="/learner-dashboard" className="text-indigo-600 underline">Back to my training</Link>
            </CardContent>
          </Card>
        ) : null}

        {!attempt && s ? (
          <Card>
            <CardContent className="pt-6 space-y-3 text-sm">
              <p>{s.minutes} minutes, 20 questions, pass mark {s.passPercent}%. You can take it {s.attemptsPerDay} times a day.</p>
              {s.eligible ? (
                <Button disabled={start.isPending} onClick={() => start.mutate({ course })}>
                  {start.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Start the exam
                </Button>
              ) : <p className="text-muted-foreground">{s.reason}</p>}
            </CardContent>
          </Card>
        ) : null}

        {attempt ? (
          <div className="space-y-4">
            <div className="sticky top-0 z-10 flex items-center justify-between rounded-md border bg-background/95 p-3 text-sm">
              <span className="flex items-center gap-2"><Timer className="h-4 w-4" />{Math.floor(left / 60000)}:{String(Math.floor((left % 60000) / 1000)).padStart(2, "0")} left</span>
              <span>{Object.keys(answers).length} of {attempt.questions.length} answered</span>
            </div>
            {attempt.questions.map((q, i) => (
              <Card key={q.id}>
                <CardContent className="pt-5 space-y-2">
                  <p className="font-medium">{i + 1}. {q.stem}</p>
                  {q.options.map((o, oi) => (
                    <label key={oi} className={`flex items-start gap-2 rounded-md border p-2 text-sm cursor-pointer ${answers[q.id] === oi ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/30" : ""}`}>
                      <input type="radio" name={q.id} checked={answers[q.id] === oi} onChange={() => setAnswers(a => ({ ...a, [q.id]: oi }))} className="mt-1" />
                      <span>{o}</span>
                    </label>
                  ))}
                </CardContent>
              </Card>
            ))}
            <Button
              disabled={submit.isPending}
              onClick={() => {
                const unanswered = attempt.questions.length - Object.keys(answers).length;
                if (unanswered > 0 && !window.confirm(`${unanswered} question(s) are unanswered. Submit anyway?`)) return;
                submit.mutate({ attemptId: attempt.attemptId, answers });
              }}
            >
              {submit.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Submit my answers
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
