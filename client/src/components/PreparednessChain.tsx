import { Link } from "wouter";
import { Card } from "@/components/ui/card";
import { PREPAREDNESS_LAYERS } from "@/const/preparedness";

/** The four links of the Preparedness Chain, used on the home page and the pillar page. */
export default function PreparednessChain({ dark = false }: { dark?: boolean }) {
  return (
    <ol aria-label="The Preparedness Chain" className="grid gap-4 md:grid-cols-4">
      {PREPAREDNESS_LAYERS.map((layer, i) => (
        <li key={layer.key}>
          <Link href={layer.href}>
            <Card className={`flex h-full cursor-pointer flex-col p-5 transition ${dark ? "border-white/20 bg-white/10 text-white hover:bg-white/20" : "hover:shadow-md"}`}>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-orange">Link {i + 1}</p>
              <h3 className="mt-1 text-lg font-bold">{layer.title}</h3>
              <p className={`mt-2 text-sm ${dark ? "text-white/85" : "text-muted-foreground"}`}>{layer.line}</p>
              <p className="mt-auto pt-3 text-sm font-semibold">{layer.products}</p>
            </Card>
          </Link>
        </li>
      ))}
    </ol>
  );
}
