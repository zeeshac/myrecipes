"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Eye, Pencil, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { addDays, formatWeekRange, localToday, weekStartOf } from "@/lib/mealPlanner";

export type PlannerView = "edit" | "menu";

const noopSubscribe = () => () => {};

/** Today's date in the browser's time zone (null during server render). */
export function useToday() {
  return useSyncExternalStore(noopSubscribe, localToday, () => null);
}

export function plannerHref(week: string | null, view: PlannerView) {
  const params = new URLSearchParams();
  if (week) params.set("week", week);
  if (view === "menu") params.set("view", "menu");
  const qs = params.toString();
  return `/manage/planner${qs ? `?${qs}` : ""}`;
}

export function PlannerHeader({
  weekStart,
  view,
  explicitWeek,
}: {
  weekStart: string;
  view: PlannerView;
  explicitWeek: boolean;
}) {
  const router = useRouter();
  const today = useToday();
  const thisWeek = today ? weekStartOf(today) : null;

  // The server picks the default week in its own time zone; correct it if the
  // browser disagrees (e.g. Sunday evening in the US is already Monday in UTC).
  useEffect(() => {
    if (thisWeek && !explicitWeek && thisWeek !== weekStart) {
      router.replace(plannerHref(thisWeek, view));
    }
  }, [thisWeek, explicitWeek, weekStart, view, router]);

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-serif text-3xl font-semibold text-foreground">
          {view === "menu" ? "Weekly menu" : "Meal planner"}
        </h1>
        <p className="mt-1 text-muted-foreground">{formatWeekRange(weekStart)}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 print:hidden">
        {/* Edit / View switch */}
        <div role="group" aria-label="Planner mode" className="inline-flex rounded-md border border-border p-0.5">
          {(
            [
              { key: "edit", label: "Edit", icon: Pencil },
              { key: "menu", label: "View", icon: Eye },
            ] as const
          ).map(({ key, label, icon: Icon }) => (
            <Link
              key={key}
              href={plannerHref(weekStart, key)}
              aria-current={view === key ? "page" : undefined}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded px-3 text-sm transition-colors",
                view === key
                  ? "bg-primary/10 font-medium text-primary"
                  : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              )}
            >
              <Icon className="size-3.5" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="icon-sm" asChild>
            <Link href={plannerHref(addDays(weekStart, -7), view)} aria-label="Previous week">
              <ChevronLeft />
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href={plannerHref(thisWeek, view)} aria-disabled={thisWeek === weekStart}>
              This week
            </Link>
          </Button>
          <Button variant="outline" size="icon-sm" asChild>
            <Link href={plannerHref(addDays(weekStart, 7), view)} aria-label="Next week">
              <ChevronRight />
            </Link>
          </Button>
        </div>

        {view === "menu" && (
          <Button variant="outline" size="icon-sm" onClick={() => window.print()} aria-label="Print menu" title="Print">
            <Printer />
          </Button>
        )}
      </div>
    </div>
  );
}
