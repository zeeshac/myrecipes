"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, BookOpen, Tag, CalendarDays, LogOut, ExternalLink } from "lucide-react";
import { signOut } from "next-auth/react";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/manage", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/manage/recipes", label: "Recipes", icon: BookOpen, exact: false },
  { href: "/manage/labels", label: "Labels", icon: Tag, exact: false },
  { href: "/manage/planner", label: "Planner", icon: CalendarDays, exact: false },
];

export function AdminNav() {
  const pathname = usePathname();

  return (
    <aside className="shrink-0 border-b border-border pb-3 md:w-52 md:border-b-0 md:pb-0 print:hidden">
      <div className="flex items-center justify-between gap-1 md:block md:space-y-6">
        <div>
          <p className="mb-3 hidden px-3 md:block text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Manage
          </p>
          <nav aria-label="Admin navigation" className="flex md:block md:space-y-0.5">
            {navItems.map(({ href, label, icon: Icon, exact }) => {
              const active = exact ? pathname === href : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    "flex items-center gap-2.5 rounded-md px-2 py-2.5 text-sm sm:px-2.5 transition-colors md:px-3 md:py-2",
                    active
                      ? "bg-primary/10 font-medium text-primary"
                      : "text-foreground/70 hover:bg-accent hover:text-accent-foreground"
                  )}
                >
                  <Icon className="hidden h-4 w-4 shrink-0 md:block" aria-hidden="true" />
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 md:block md:space-y-0.5 md:border-t md:border-border md:pt-4">
          <Link
            href="/"
            target="_blank"
            className="flex items-center gap-2.5 rounded-md p-2.5 text-sm text-foreground/70 md:px-3 md:py-2 hover:bg-accent hover:text-accent-foreground transition-colors"
          >
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="sr-only md:not-sr-only">View site</span>
          </Link>
          <button
            onClick={() => signOut({ callbackUrl: "/login" })}
            className="flex items-center gap-2.5 rounded-md p-2.5 text-sm md:w-full md:px-3 md:py-2 text-foreground/70 hover:bg-accent hover:text-accent-foreground transition-colors"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="sr-only md:not-sr-only">Sign out</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
