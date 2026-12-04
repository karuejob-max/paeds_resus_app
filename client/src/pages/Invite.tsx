import { Link } from "wouter";
import { InviteColleagues } from "@/components/InviteColleagues";

export default function Invite() {
  return (
    <div className="mx-auto max-w-xl space-y-4 p-4">
      <Link href="/home" className="text-sm text-indigo-700">Back</Link>
      <h1 className="text-2xl font-semibold">Invite colleagues</h1>
      <p className="text-sm text-slate-600">Safer resuscitation happens when the whole team trains together. Send your link to the nurses, doctors and students you work with.</p>
      <InviteColleagues />
      <Link href="/my-year" className="block text-sm text-indigo-700">See and share your year</Link>
    </div>
  );
}
