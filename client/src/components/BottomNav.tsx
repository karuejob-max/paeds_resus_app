import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { isNavActive, type NavItem } from "@/lib/navigation";
import { MoreSheet } from "@/components/nav/MoreSheet";
import { useNavContext } from "@/components/nav/useNavContext";

const tabBase =
  "flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-xs font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50";

function Tab({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(tabBase, active ? "text-foreground" : "text-muted-foreground active:text-foreground")}
    >
      <span
        className={cn(
          "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
          active && "bg-brand-orange/15",
        )}
      >
        <Icon className={cn("h-5 w-5", active && "text-brand-orange")} aria-hidden="true" />
      </span>
      <span className="leading-none">{item.label}</span>
    </Link>
  );
}

/** Centre action: ResusGPS must be one tap from anywhere, and look like it. */
function EmergencyTab({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      aria-label={`${item.label} emergency guidance`}
      className="flex min-h-14 flex-col items-center justify-end gap-0.5 pb-1.5 text-xs font-semibold text-foreground outline-none focus-visible:[&>span]:ring-[3px] focus-visible:[&>span]:ring-ring"
    >
      <span className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-brand-orange text-white shadow-lg ring-4 ring-background transition-transform active:scale-95 dark:text-slate-950">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </span>
      <span className="leading-none">{item.label}</span>
    </Link>
  );
}

/**
 * Mobile and tablet tab bar for the individual workspace. Four destinations plus
 * a "More" sheet; the centre tab is ResusGPS. Hidden from `lg` up, where the
 * header menu takes over.
 */
export function BottomNav() {
  const [location] = useLocation();
  const ctx = useNavContext();
  const [moreOpen, setMoreOpen] = useState(false);
  const { model } = ctx;
  const visible = model.hasBottomBar;

  // Lets the page reserve room above the bar (see .index.css `data-bottom-nav`).
  useEffect(() => {
    if (!visible) return;
    document.body.dataset.bottomNav = "true";
    return () => {
      delete document.body.dataset.bottomNav;
    };
  }, [visible]);

  // A route change always closes the sheet, whatever caused it.
  useEffect(() => {
    setMoreOpen(false);
  }, [location]);

  if (!visible) return null;

  const [first, second, emergency, fourth] = model.tabs;

  return (
    <>
      <nav
        aria-label="Primary"
        className="app-safe-area-bottom fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85 lg:hidden"
      >
        <div className="mx-auto grid max-w-xl grid-cols-5 items-end px-1">
          <Tab item={first} active={isNavActive(first, location)} />
          <Tab item={second} active={isNavActive(second, location)} />
          <EmergencyTab item={emergency} active={isNavActive(emergency, location)} />
          <Tab item={fourth} active={isNavActive(fourth, location)} />
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className={cn(tabBase, "text-muted-foreground active:text-foreground")}
          >
            <span className="flex h-7 w-12 items-center justify-center rounded-full">
              <Menu className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="leading-none">More</span>
          </button>
        </div>
      </nav>
      <MoreSheet open={moreOpen} onOpenChange={setMoreOpen} ctx={ctx} />
    </>
  );
}

export default BottomNav;
