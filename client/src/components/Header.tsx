import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NotificationBell } from "@/components/NotificationBell";
import { GlobalSearch } from "@/components/GlobalSearch";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getLoginUrl } from "@/const";
import { DesktopNav } from "@/components/nav/DesktopNav";
import { AccountMenu } from "@/components/nav/AccountMenu";
import { MoreSheet } from "@/components/nav/MoreSheet";
import { WorkspaceSwitcher } from "@/components/nav/WorkspaceSwitcher";
import { useNavContext } from "@/components/nav/useNavContext";

/**
 * Site header.
 *
 * Desktop (lg+): logo, workspace switcher (only if there is more than one),
 * the role-aware menu, then search / alerts / theme / account.
 * Below lg: logo, search and alerts. Signed-in individuals navigate with the
 * bottom tab bar (BottomNav); everyone else opens the same sheet from the menu
 * button. The menu content itself lives in `lib/navigation.ts`.
 */
export default function Header() {
  const ctx = useNavContext();
  const { isAuthenticated, model } = ctx;
  const [location] = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [location]);

  return (
    <header
      className="app-safe-area-top sticky top-0 z-50 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85"
      role="banner"
      aria-label="Site header"
    >
      <div className="mx-auto flex h-14 w-full min-w-0 max-w-7xl items-center gap-2 px-3 sm:gap-3 sm:px-4">
        <Link
          href="/"
          aria-label="Paeds Resus home"
          className="flex shrink-0 items-center gap-2 rounded-lg outline-none transition-opacity hover:opacity-90 focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <img
            src="/favicon.png"
            alt=""
            width={36}
            height={36}
            className="h-9 w-9 shrink-0 rounded-lg object-cover"
            onError={(e) => {
              (e.target as HTMLImageElement).src = "/paeds-resus-logo-brand.png";
            }}
          />
          <span className="hidden text-base font-bold tracking-tight text-foreground sm:inline">Paeds Resus</span>
        </Link>

        <div className="hidden md:block">
          <WorkspaceSwitcher ctx={ctx} />
        </div>

        <div className="ml-2 hidden min-w-0 flex-1 lg:block">
          <DesktopNav model={model} />
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1">
          <GlobalSearch />
          {isAuthenticated && <NotificationBell />}
          <div className="hidden lg:block">
            <ThemeToggle />
          </div>

          {isAuthenticated ? (
            <div className="ml-1 hidden lg:block">
              <AccountMenu ctx={ctx} />
            </div>
          ) : (
            <div className="ml-1 flex items-center gap-2">
              <Button asChild variant="outline" size="sm">
                <a href={getLoginUrl()}>Sign in</a>
              </Button>
              <Button asChild variant="cta" size="sm" className="hidden sm:inline-flex">
                <Link href="/register">Get started</Link>
              </Button>
            </div>
          )}

          {!model.hasBottomBar && (
            <button
              type="button"
              className="ml-0.5 inline-flex h-10 w-10 items-center justify-center rounded-lg text-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:hidden"
              onClick={() => setMenuOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              aria-label="Open menu"
            >
              <Menu className="h-6 w-6" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {!model.hasBottomBar && <MoreSheet open={menuOpen} onOpenChange={setMenuOpen} ctx={ctx} />}
    </header>
  );
}
