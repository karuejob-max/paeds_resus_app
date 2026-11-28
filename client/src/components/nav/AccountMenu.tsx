import { Link } from "wouter";
import { LogOut, Shield } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ACCOUNT_ITEMS, getExploreItems } from "@/lib/navigation";
import type { NavContext } from "./useNavContext";

/** Initial for the avatar; falls back to the e-mail so it is never empty. */
export function avatarInitial(user: { name?: string | null; email?: string | null } | null | undefined): string {
  const source = user?.name?.trim() || user?.email?.trim() || "?";
  return source.charAt(0).toUpperCase();
}

export function AccountMenu({ ctx }: { ctx: NavContext }) {
  const { user, isAdmin, logout, workspace } = ctx;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account menu"
        className="flex h-10 items-center gap-1 rounded-full p-1 outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=open]:bg-accent"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
          {avatarInitial(user)}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="space-y-0.5 py-2">
          <p className="truncate text-sm font-semibold text-foreground">{user?.name}</p>
          <p className="truncate text-xs font-normal text-muted-foreground">{user?.email}</p>
          <p className="pt-1 text-xs font-normal text-muted-foreground">
            {workspace === "institution" ? "Institution workspace" : "Individual workspace"}
          </p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {ACCOUNT_ITEMS.map((item) => (
          <DropdownMenuItem key={item.id} asChild>
            <Link href={item.href} className="cursor-pointer">
              <item.icon aria-hidden="true" />
              {item.label}
            </Link>
          </DropdownMenuItem>
        ))}
        {isAdmin && (
          <DropdownMenuItem asChild>
            <Link href="/admin" className="cursor-pointer">
              <Shield aria-hidden="true" />
              Platform admin
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        {getExploreItems().map((item) => (
          <DropdownMenuItem key={item.id} asChild>
            <Link href={item.href} className="cursor-pointer items-start">
              <item.icon aria-hidden="true" className="mt-0.5" />
              <span className="flex flex-col">
                <span>{item.label}</span>
                {item.description && (
                  <span className="text-xs font-normal text-muted-foreground">{item.description}</span>
                )}
              </span>
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => logout()} className="cursor-pointer">
          <LogOut aria-hidden="true" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
