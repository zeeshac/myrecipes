import { db } from "@/db";
import { mealPlanItems, mealPlanSkips, recipes } from "@/db/schema";
import { and, asc, desc, gte, lte } from "drizzle-orm";
import { MenuView } from "@/components/admin/planner/MenuView";
import { MealPlanner, type LibraryEntry, type PlannerRecipe } from "@/components/admin/planner/MealPlanner";
import {
  addDays,
  isIsoDate,
  weekStartOf,
  type CategoryKey,
  type MealKey,
  type PlannerItem,
  type PlannerSkip,
} from "@/lib/mealPlanner";

export default async function PlannerPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; view?: string }>;
}) {
  const { week, view } = await searchParams;
  const weekStart = weekStartOf(isIsoDate(week) ? week : new Date().toISOString().slice(0, 10));
  const weekEnd = addDays(weekStart, 6);

  const [weekRows, skipRows, recipeRows, historyRows] = await Promise.all([
    db
      .select()
      .from(mealPlanItems)
      .where(and(gte(mealPlanItems.date, weekStart), lte(mealPlanItems.date, weekEnd)))
      .orderBy(asc(mealPlanItems.createdAt)),
    db
      .select()
      .from(mealPlanSkips)
      .where(and(gte(mealPlanSkips.date, weekStart), lte(mealPlanSkips.date, weekEnd))),
    db
      .select({
        id: recipes.id,
        title: recipes.title,
        slug: recipes.slug,
        isPublished: recipes.isPublished,
      })
      .from(recipes)
      .orderBy(asc(recipes.title)),
    db
      .select({
        name: mealPlanItems.name,
        recipeId: mealPlanItems.recipeId,
        url: mealPlanItems.url,
        meal: mealPlanItems.meal,
        categories: mealPlanItems.categories,
      })
      .from(mealPlanItems)
      .orderBy(desc(mealPlanItems.createdAt))
      .limit(1000),
  ]);

  const items: PlannerItem[] = weekRows.map((r) => ({
    id: r.id,
    date: r.date,
    meal: r.meal as MealKey,
    recipeId: r.recipeId,
    url: r.url,
    name: r.name,
    categories: r.categories as CategoryKey[],
  }));

  const skips: PlannerSkip[] = skipRows.map((s) => ({
    date: s.date,
    meal: s.meal as MealKey,
    reason: s.reason,
  }));

  // Dishes planned before, most-used first. Newest row wins for categories,
  // so re-tagging a dish once updates what it defaults to next time.
  const libraryMap = new Map<string, LibraryEntry>();
  for (const row of historyRows) {
    const key = row.name.trim().toLowerCase();
    const existing = libraryMap.get(key);
    const meal = row.meal as MealKey;
    if (existing) {
      existing.count += 1;
      existing.mealCounts[meal] = (existing.mealCounts[meal] ?? 0) + 1;
    } else {
      libraryMap.set(key, {
        name: row.name,
        recipeId: row.recipeId,
        url: row.url,
        categories: row.categories as CategoryKey[],
        count: 1,
        mealCounts: { [meal]: 1 },
      });
    }
  }
  const library = [...libraryMap.values()].sort((a, b) => b.count - a.count);

  const plannerRecipes: PlannerRecipe[] = recipeRows;

  if (view === "menu") {
    return (
      <MenuView
        weekStart={weekStart}
        items={items}
        skips={skips}
        recipes={plannerRecipes}
        explicitWeek={isIsoDate(week)}
      />
    );
  }

  return (
    <MealPlanner
      weekStart={weekStart}
      items={items}
      skips={skips}
      recipes={plannerRecipes}
      library={library}
      explicitWeek={isIsoDate(week)}
    />
  );
}
