import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/** A section that stays folded until needed, so long pages show headlines first. Opens by itself when a link targets `#id`. */
export function Fold({
  id,
  title,
  hint,
  defaultOpen = false,
  children,
}: {
  id: string;
  title: string;
  hint?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => {
    const openIfTargeted = () => {
      if (window.location.hash === `#${id}`) {
        setOpen(true);
        window.setTimeout(
          () => document.getElementById(id)?.scrollIntoView({ block: "start" }),
          50
        );
      }
    };
    openIfTargeted();
    window.addEventListener("hashchange", openIfTargeted);
    return () => window.removeEventListener("hashchange", openIfTargeted);
  }, [id]);
  return (
    <section id={id} className="scroll-mt-28">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="flex w-full items-center justify-between gap-3 rounded-xl border bg-background px-4 py-3 text-left hover:bg-muted/40"
      >
        <span className="min-w-0">
          <span className="block text-base font-semibold">{title}</span>
          {hint ? (
            <span className="block text-xs text-muted-foreground">{hint}</span>
          ) : null}
        </span>
        <ChevronDown
          className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>
      {open ? <div className="mt-3">{children}</div> : null}
    </section>
  );
}
