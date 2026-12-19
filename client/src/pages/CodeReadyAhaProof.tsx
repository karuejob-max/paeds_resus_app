import { Link } from "wouter";
import { AclsElearningProofCard } from "@/components/AclsElearningProofCard";

/** One short page for the free AHA prework upload, so learners do not have to find it on the long Life Support page. */
export default function CodeReadyAhaProof() {
  return (
    <div className="min-h-screen bg-background p-4 md:p-8">
      <div className="mx-auto max-w-2xl space-y-5">
        <div>
          <h1 className="text-2xl font-bold">Upload your AHA proof</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            The AHA prework is free. Do the videos and self-assessment on the AHA site, then upload your completion certificate and your score here. Once it is in, your ACLS simulations open.
          </p>
        </div>
        <AclsElearningProofCard programType="acls" />
        <Link href="/code-ready/home" className="text-sm text-indigo-600 underline">Back to my Code Ready steps</Link>
      </div>
    </div>
  );
}
