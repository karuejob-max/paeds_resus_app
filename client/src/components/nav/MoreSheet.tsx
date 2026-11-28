import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { ChevronRight, LogIn, LogOut, Moon, RefreshCw, Shield, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { useTheme } from "@/contexts/ThemeContext";
import { usePrefetchAhaHub } from "@/hooks/usePrefetchAhaHub";
import { getLoginUrl } from "@/const";
import { cn } from "@/lib/utils";
import { ACCOUNT_ITEMS, activeItemId, getExploreItems, type NavGroup, type NavItem } from "@/lib/navigation";
import { avatarInitial } from "./AccountMenu";
import type { NavContext } from "./useNavContext";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ctx: NavContext;
};

function Row({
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

function GroupSection({
  group,
  location,
  onNavigate,
  prefetch,
}: {
  group: NavGroup;
  location: string;
  onNavigate: () => void;
  prefetch: () => void;
}) {
  const currentId = activeItemId(group.items, location);
  return (
    <AccordionItem value={group.id} className="border-b border-border">
      <AccordionTrigger className="px-3 py-3.5 text-base font-semibold hover:no-underline">
        <span className="flex items-center gap-2">
          {group.label}
          {currentId && <span className="h-1.5 w-1.5 rounded-full bg-brand-orange" aria-label="Current section" />}
        </span>
      </AccordionTrigger>
      <AccordionContent className="pb-2">
        <div className="flex flex-col gap-0.5">
          {group.items.map((item) => (
            <Row
              key={item.id}
              item={item}
              active={item.id === currentId}
              onNavigate={onNavigate}
              prefetch={prefetch}
            />
          ))}
        </div>
      </AccordionContent>
    </AccordionItem>
  );
}

/**
 * Bottom sheet holding everything that does not fit in the tab bar. One group
 * is open at a time (the one containing the current page), so the sheet opens
 * short and never becomes a wall of links.
 */
export function MoreSheet({ open, onOpenChange, ctx }: Props) {
  const [location] = useLocation();
  const prefetchAhaHub = usePrefetchAhaHub();
  const { theme, toggleTheme, switchable } = useTheme();
  const { model, user, isAuthenticated, isAdmin, logout, workspace, workspaceOptions, switchWorkspace } = ctx;
  const close = () => onOpenChange(false);

  const activeGroup = model.groups.find((g) => activeItemId(g.items, location) !== null)?.id;
  const [openGroup, setOpenGroup] = useState<string | undefined>(activeGroup);
  useEffect(() => {
    if (open) setOpenGroup(activeGroup);
  }, [open, activeGroup]);

  // The primary links the bottom bar does not already carry.
  const tabHrefs = new Set(model.tabs.map((t) => t.href));
  const flatLinks = model.primary.filter((i) => !tabHrefs.has(i.href));
  const flatCurrent = activeItemId(flatLinks, location);

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="data-[vaul-drawer-direction=bottom]:max-h-[88dvh]" aria-describedby="more-sheet-desc">
        <DrawerHeader className="px-4 pb-2 pt-3 text-left group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
          <DrawerTitle className="sr-only">Menu</DrawerTitle>
          <DrawerDescription id="more-sheet-desc" className="sr-only">
            Site navigation, account and settings
          </DrawerDescription>
          {isAuthenticated ? (
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-base font-bold text-primary-foreground">
                {avatarInitial(user)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">{user?.name}</p>
                <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Button asChild className="flex-1" variant="outline">
                <a href={getLoginUrl()}>
                  <LogIn className="h-4 w-4" aria-hidden="true" /> Sign in
                </a>
              </Button>
              <Button asChild className="flex-1" variant="cta">
                <Link href="/register" onClick={close}>
                  Get started
                </Link>
              </Button>
            </div>
          )}
        </DrawerHeader>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4" data-vaul-no-drag>
          {workspace && workspaceOptions.length > 1 && (
            <div className="px-2 pb-3 pt-3">
              <p className="pb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Workspace</p>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Workspace">
                {workspaceOptions.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={workspace === o.value}
                    onClick={() => {
                      if (workspace !== o.value) switchWorkspace(o.value);
                      close();
                    }}
                    className={cn(
                      "min-h-10 rounded-md text-sm font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
                      workspace === o.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
                    )}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <nav aria-label="Menu">
            {flatLinks.length > 0 && (
              <div className="flex flex-col gap-0.5 pb-2">
                {flatLinks.map((item) => (
                  <Row
                    key={item.id}
                    item={item}
                    active={item.id === flatCurrent}
                    onNavigate={close}
                    prefetch={prefetchAhaHub}
                  />
                ))}
              </div>
            )}
            {model.groups.length > 0 && (
              <Accordion type="single" collapsible value={openGroup} onValueChange={setOpenGroup}>
                {model.groups.map((group) => (
                  <GroupSection
                    key={group.id}
                    group={group}
                    location={location}
                    onNavigate={close}
                    prefetch={prefetchAhaHub}
                  />
                ))}
              </Accordion>
            )}

            <div className="mt-2 flex flex-col gap-0.5 border-t border-border pt-2">
              {isAuthenticated &&
                ACCOUNT_ITEMS.map((item) => (
                  <Row
                    key={item.id}
                    item={item}
                    active={activeItemId([item], location) !== null}
                    onNavigate={close}
                  />
                ))}
              {isAdmin && (
                <Row
                  item={{ id: "admin", label: "Platform admin", href: "/admin", icon: Shield }}
                  active={activeItemId([{ id: "admin", label: "", href: "/admin", icon: Shield }], location) !== null}
                  onNavigate={close}
                />
              )}
              {getExploreItems().map((item) => (
                <Row
                  key={item.id}
                  item={item}
                  active={activeItemId([item], location) !== null}
                  onNavigate={close}
                />
              ))}
            </div>
          </nav>

          <div className="mt-3 flex flex-col gap-1 border-t border-border px-1 pt-3">
            {switchable && toggleTheme && (
              <button
                type="button"
                onClick={toggleTheme}
                className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm text-foreground outline-none hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                {theme === "dark" ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
                {theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              </button>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm text-foreground outline-none hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh app
            </button>
            {isAuthenticated && (
              <button
                type="button"
                onClick={() => {
                  close();
                  logout();
                }}
                className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm font-medium text-destructive outline-none hover:bg-destructive/10 focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Log out
              </button>
            )}
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
