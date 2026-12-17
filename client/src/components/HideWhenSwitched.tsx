import { trpc } from "@/lib/trpc";

/** NERP and IERP cards are not shown to a learner who has switched to Code Ready: they pay and learn there now. */
export function HideWhenSwitched({ children }: { children: React.ReactNode }) {
  const offer = trpc.codeReady.switchOffer.useQuery(undefined, { retry: false, staleTime: 60_000 });
  return offer.data?.status === "switched" ? null : <>{children}</>;
}
