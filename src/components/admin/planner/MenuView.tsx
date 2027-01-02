"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import {
  CATEGORIES,
  MEALS,
  formatDay,
  missingCategories,
  weekDays,
  type PlannerItem,
  type PlannerSkip,
} from "@/lib/mealPlanner";
import { PlannerHeader, useToday } from "./PlannerHeader";
import type { PlannerRecipe } from "./MealPlanner";

function hrefFor(item: PlannerItem, recipesById: Map<string, PlannerRecipe>) {
  const recipe = item.recipeId ? recipesById.get(item.recipeId) : undefined;
  if (recipe) return recipe.isPublished ? `/recipes/${recipe.slug}` : `/manage/recipes/${recipe.id}`;
  return item.url;
}

function MenuMeal({
  dishes,
  skip,
  recipesById,
}: {
  dishes: PlannerItem[];
  skip?: PlannerSkip;
  recipesById: Map<string, PlannerRecipe>;
}) {
  if (skip) {
    return <p className="text-sm italic text-muted-foreground">{skip.reason ?? "N/A"}</p>;
  }
  if (dishes.length === 0) return <p className="text-sm text-muted-foreground/60">—</p>;

  const missing = missingCategories(dishes);
  return (
    <div className="space-y-0.5">
      <ul className="space-y-0.5">
        {dishes.map((dish) => {
          const href = hrefFor(dish, recipesById);
          return (
            <li key={dish.id} className="text-sm leading-snug text-foreground">
              {href ? (
                <Link
                  href={href}
                  target="_blank"
                  className="underline decoration-border underline-offset-2 hover:decoration-primary print:no-underline"
                >
                  {dish.name}
                </Link>
              ) : (
                dish.name
              )}
            </li>
          );
        })}
      </ul>
      {missing.length > 0 && (
        <p className="text-xs text-amber-700 dark:text-amber-400 print:hidden">
          Needs{" "}
          {missing.map((c) => CATEGORIES.find((x) => x.key === c)!.label.toLowerCase()).join(" & ")}
        </p>
      )}
    </div>
  );
}

/** Read-only weekly menu: just what's being eaten, easy to scan and print. */
export function MenuView({
  weekStart,
  items,
  skips,
  recipes,
  explicitWeek,
}: {
  weekStart: string;
  items: PlannerItem[];
  skips: PlannerSkip[];
  recipes: PlannerRecipe[];
  explicitWeek: boolean;
}) {
  const today = useToday();
  const days = weekDays(weekStart);
  const recipesById = new Map(recipes.map((r) => [r.id, r]));

  return (
    <div className="space-y-6">
      {/* Print the week on one page */}
      <style>{`@media print { @page { size: portrait; margin: 12mm; } }`}</style>

      <PlannerHeader weekStart={weekStart} view="menu" explicitWeek={explicitWeek} />

      {items.length === 0 && skips.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border py-12 text-center text-muted-foreground">
          Nothing planned for this week yet.
        </p>
      ) : (
        <>
          {/* Phones: one card per day */}
          <div className="space-y-3 md:hidden print:hidden">
            {days.map((day) => {
              const { weekday, monthDay } = formatDay(day);
              const isToday = day === today;
              return (
                <section
                  key={day}
                  aria-label={weekday}
                  className={cn(
                    "rounded-xl border bg-card p-4",
                    isToday ? "border-primary/50" : "border-border"
                  )}
                >
                  <h2 className="flex items-baseline gap-2">
                    <span className={cn("font-serif text-lg font-semibold", isToday && "text-primary")}>
                      {weekday}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {monthDay}
                      {isToday && " · Today"}
                    </span>
                  </h2>
                  <dl className="mt-2 space-y-2.5">
                    {MEALS.map((m) => (
                      <div key={m.key} className="grid grid-cols-[6rem_1fr] gap-2">
                        <dt className="pt-0.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          {m.label}
                        </dt>
                        <dd>
                          <MenuMeal
                            dishes={items.filter((x) => x.date === day && x.meal === m.key)}
                            skip={skips.find((x) => x.date === day && x.meal === m.key)}
                            recipesById={recipesById}
                          />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              );
            })}
          </div>

          {/* Larger screens and print: one row per day, one column per meal */}
          <div className="hidden overflow-hidden rounded-xl border border-border bg-card md:block print:block print:rounded-none">
            <table className="w-full table-fixed border-collapse">
              <thead>
                <tr>
                  <th className="w-32 border-b border-border" />
                  {MEALS.map((m) => (
                    <th
                      key={m.key}
                      scope="col"
                      className="border-b border-l border-border px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                    >
                      {m.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {days.map((day, i) => {
                  const { weekday, monthDay } = formatDay(day);
                  const isToday = day === today;
                  return (
                    <tr
                      key={day}
                      className={cn(
                        i > 0 && "border-t border-border",
                        isToday && "bg-primary/5 print:bg-transparent"
                      )}
                    >
                      <th scope="row" className="px-4 py-3 text-left align-top font-normal">
                        <span className={cn("block font-serif text-base font-semibold", isToday && "text-primary")}>
                          {weekday}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {monthDay}
                          {isToday && " · Today"}
                        </span>
                      </th>
                      {MEALS.map((m) => (
                        <td key={m.key} className="border-l border-border px-4 py-3 align-top">
                          <MenuMeal
                            dishes={items.filter((x) => x.date === day && x.meal === m.key)}
                            skip={skips.find((x) => x.date === day && x.meal === m.key)}
                            recipesById={recipesById}
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
