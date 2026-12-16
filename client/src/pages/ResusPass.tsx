import { QRCodeSVG } from "qrcode.react";
import { useRoute } from "wouter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { usePageMeta } from "@/hooks/usePageMeta";
import { trpc } from "@/lib/trpc";
import { RESUSPASS_COURSE_LABELS } from "@shared/resuspass";

const day = (value: Date | string) => new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" });

type Course = { course: string; label: string; expiresAt: Date | string; current: boolean };

function CourseList({ courses }: { courses: Course[] }) {
  return (
    <ul className="space-y-2">
      {courses.map((c) => (
        <li key={c.course} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
          <span className="text-sm font-medium">{c.label}</span>
          <span className="flex items-center gap-2 text-sm">
            <Badge variant={c.current ? "default" : "destructive"}>{c.current ? "Current" : "Expired"}</Badge>
            {c.current ? "until" : "on"} {day(c.expiresAt)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The holder's own ResusPass, with the QR code others scan. */
export default function ResusPass() {
  usePageMeta({ title: "My ResusPass | Paeds Resus", description: "Your Paeds Resus courses and their expiry dates.", path: "/resuspass", robots: "noindex, nofollow" });
  const query = trpc.resusPass.mine.useQuery();
  if (query.isLoading) return <div className="p-6 text-sm">Loading your ResusPass.</div>;
  if (query.error || !query.data) return <div className="p-6 text-sm" role="alert">{query.error?.message ?? "Your ResusPass could not be loaded."}</div>;
  const { courses, stamps, code } = query.data;
  const url = code ? `${window.location.origin}/resuspass/${code}` : "";
  return (
    <div className="mx-auto max-w-xl space-y-4 p-4">
      <Card>
        <CardHeader>
          <CardTitle>ResusPass</CardTitle>
          <CardDescription>A Paeds Resus credential. It is not an AHA card.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {courses.length ? <CourseList courses={courses} /> : <p className="text-sm">A course appears here once you have completed all of it, including the hands-on day.</p>}
          {url ? (
            <div className="space-y-2 text-center">
              <div className="inline-block rounded-md bg-white p-3"><QRCodeSVG value={url} size={160} /></div>
              <p className="text-xs text-muted-foreground">Anyone who scans this sees your name, your courses and their expiry dates.</p>
              <Button variant="outline" onClick={() => void navigator.clipboard?.writeText(url)}>Copy link</Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
      {stamps.length ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Gate passes</CardTitle>
            <CardDescription>Your progress through each course. These are not certificates.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {stamps.map((s) => (
              <div key={s.course} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>{RESUSPASS_COURSE_LABELS[s.course]}</span>
                <span className="flex gap-1">{s.phases.map((done, i) => <Badge key={i} variant={done ? "default" : "outline"}>Phase {i + 1}{done ? " passed" : ""}</Badge>)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

/** The public check page behind the QR code. No sign-in. */
export function ResusPassCheck() {
  usePageMeta({ title: "Check a ResusPass | Paeds Resus", description: "Check the courses on a Paeds Resus ResusPass.", path: "/resuspass", robots: "noindex, nofollow" });
  const [, params] = useRoute("/resuspass/:code");
  const code = params?.code ?? "";
  const valid = /^[a-f0-9]{32}$/.test(code);
  const query = trpc.resusPass.check.useQuery({ code }, { enabled: valid });
  if (valid && query.isLoading) return <div className="p-6 text-sm">Checking.</div>;
  if (valid && query.error) return <div className="p-6 text-sm" role="alert">We could not check this just now. Please try again.</div>;
  const data = query.data;
  return (
    <div className="mx-auto max-w-xl space-y-4 p-4">
      <Card>
        <CardHeader>
          <CardTitle>{data?.found ? data.name : "ResusPass not found"}</CardTitle>
          <CardDescription>{data?.found ? `ResusPass, checked ${day(data.checkedAt)}. A Paeds Resus Limited credential, not an AHA card.` : "Check that the whole link was copied."}</CardDescription>
        </CardHeader>
        {data?.found ? (
          <CardContent>{data.courses.length ? <CourseList courses={data.courses} /> : <p className="text-sm">No course on this ResusPass.</p>}</CardContent>
        ) : null}
      </Card>
    </div>
  );
}
