import { Link } from "wouter";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { NavItem } from "@/lib/navigation";

export function NavRow({
  item,
  active,
  onNavigate,
  prefetch,
}: {
  item: NavItem;
  active: boolean;
  onNavigate: () => void;
  prefetch?: () => void;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      onTouchStart={item.prefetchAha ? prefetch : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-12 items-center gap-3 rounded-lg px-3 py-2 text-foreground outline-none transition-colors active:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50",
        active ? "bg-accent font-medium" : "hover:bg-accent/60",
      )}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm leading-tight">{item.label}</span>
        {item.description && (
          <span className="text-xs font-normal leading-snug text-muted-foreground">{item.description}</span>
        )}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}
