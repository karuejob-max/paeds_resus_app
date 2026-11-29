import { useLocation } from "wouter";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MyDutiesCard } from "@/components/MyDutiesCard";

export default function ProviderMyDuties() {
  const [, setLocation] = useLocation();
  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-5 sm:py-7">
        <div className="flex items-start gap-3">
          <Button type="button" variant="ghost" size="icon" aria-label="Back to Today" onClick={() => setLocation("/home")}><ArrowLeft className="h-5 w-5" /></Button>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-teal-700">Individual Platform</p>
            <h1 className="mt-1 text-2xl font-bold text-slate-950">My duties</h1>
            <p className="mt-1 text-sm text-slate-500">Your scheduled shifts for the next two weeks, from your department's rota.</p>
          </div>
        </div>
        <MyDutiesCard days={14} />
      </div>
    </div>
  );
}
