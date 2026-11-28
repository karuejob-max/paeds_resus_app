import { Link, useLocation } from "wouter";
import { cn } from "@/lib/utils";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@/components/ui/navigation-menu";
import { usePrefetchAhaHub } from "@/hooks/usePrefetchAhaHub";
import { activeItemId, isNavActive, type NavGroup, type NavItem, type NavModel } from "@/lib/navigation";

/** Quiet text link with a bar under the current page. */
const linkClass =
  "relative inline-flex h-9 flex-row items-center gap-1.5 rounded-md px-3 py-0 text-sm font-medium text-foreground/80 outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 " +
  "after:absolute after:inset-x-3 after:-bottom-[7px] after:h-0.5 after:rounded-full after:bg-transparent after:transition-colors " +
  "data-[active=true]:text-foreground data-[active=true]:after:bg-brand-orange";

/** The one loud control: ResusGPS is for emergencies, so it never looks like a menu link. */
const emergencyClass =
  "inline-flex h-9 flex-row items-center gap-1.5 rounded-full bg-brand-orange px-4 py-0 text-sm font-semibold text-white shadow-sm outline-none transition-colors hover:bg-brand-orange-hover focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:text-slate-950";

/** Lowest-priority public links drop out below xl so 1024px screens never crowd the actions. */
const XL_ONLY = new Set(["about", "help"]);

function PrimaryLink({ item, active, prefetch }: { item: NavItem; active: boolean; prefetch?: () => void }) {
  const Icon = item.icon;
  return (
    <NavigationMenuItem className={XL_ONLY.has(item.id) ? "hidden xl:block" : undefined}>
      <NavigationMenuLink asChild data-active={active}>
        <Link
          href={item.href}
          aria-current={active ? "page" : undefined}
          className={item.emergency ? emergencyClass : linkClass}
          onMouseEnter={item.prefetchAha ? prefetch : undefined}
          onFocus={item.prefetchAha ? prefetch : undefined}
        >
          {item.emergency && <Icon className="h-4 w-4 text-current" aria-hidden="true" />}
          {item.label}
        </Link>
      </NavigationMenuLink>
    </NavigationMenuItem>
  );
}

function GroupMenu({
  group,
  location,
  prefetch,
}: {
  group: NavGroup;
  location: string;
  prefetch: () => void;
}) {
  const currentId = activeItemId(group.items, location);
  const wide = group.items.length > 4;
  return (
    <NavigationMenuItem>
      <NavigationMenuTrigger
        data-active={currentId !== null}
        className={cn(
          "h-9 bg-transparent px-3 font-medium text-foreground/80 hover:text-foreground data-[active=true]:text-foreground",
          "relative after:absolute after:inset-x-3 after:-bottom-[7px] after:h-0.5 after:rounded-full after:bg-transparent data-[active=true]:after:bg-brand-orange",
        )}
      >
        {group.label}
      </NavigationMenuTrigger>
      <NavigationMenuContent>
        <ul className={cn("grid gap-1 p-2", wide ? "w-[34rem] grid-cols-2" : "w-[20rem] grid-cols-1")}>
          {group.items.map((item) => {
            const Icon = item.icon;
            const active = item.id === currentId;
            return (
              <li key={item.id}>
                <NavigationMenuLink asChild data-active={active}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className="flex-row items-start gap-3 p-3"
                    onMouseEnter={item.prefetchAha ? prefetch : undefined}
                    onFocus={item.prefetchAha ? prefetch : undefined}
                  >
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted text-foreground">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="font-medium leading-tight text-foreground">{item.label}</span>
                      {item.description && (
                        <span className="text-xs font-normal leading-snug text-muted-foreground">
                          {item.description}
                        </span>
                      )}
                    </span>
                  </Link>
                </NavigationMenuLink>
              </li>
            );
          })}
        </ul>
      </NavigationMenuContent>
    </NavigationMenuItem>
  );
}

/**
 * Desktop menu. Built on Radix NavigationMenu, so arrow keys, Home/End, Escape
 * and focus return work without custom code, and the open panel closes when a
 * link is chosen or focus leaves it.
 */
export function DesktopNav({ model }: { model: NavModel }) {
  const [location] = useLocation();
  const prefetchAhaHub = usePrefetchAhaHub();
  const primaryCurrent = activeItemId(model.primary, location);

  return (
    <NavigationMenu viewport={false} aria-label="Main navigation" className="hidden lg:flex lg:justify-start">
      <NavigationMenuList className="justify-start gap-1">
        {model.primary.map((item) => (
          <PrimaryLink
            key={item.id}
            item={item}
            active={item.id === primaryCurrent && isNavActive(item, location)}
            prefetch={prefetchAhaHub}
          />
        ))}
        {model.groups.map((group) => (
          <GroupMenu key={group.id} group={group} location={location} prefetch={prefetchAhaHub} />
        ))}
      </NavigationMenuList>
    </NavigationMenu>
  );
}
