"use server";

import { requireAdmin } from "@/lib/requireAdmin";
import { db } from "@/db";
import { mealPlanItems, mealPlanSkips } from "@/db/schema";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  CATEGORY_KEYS,
  MEALS,
  addDays,
  guessCategories,
  isIsoDate,
  type CategoryKey,
} from "@/lib/mealPlanner";

const MealKeySchema = z.enum(MEALS.map((m) => m.key) as [string, ...string[]]);
const DateSchema = z.string().refine(isIsoDate, "Invalid date");
const CategoriesSchema = z
  .array(z.enum(CATEGORY_KEYS as [string, ...string[]]))
  .transform((c) => Array.from(new Set(c)));

const AddItemSchema = z.object({
  date: DateSchema,
  meal: MealKeySchema,
  name: z.string().trim().min(1).max(120),
  recipeId: z.string().uuid().nullable(),
  url: z.string().url().max(500).nullable().optional(),
  categories: CategoriesSchema,
});

type Result = { error: string } | { error?: undefined };

function done(): Result {
  revalidatePath("/manage/planner");
  return {};
}

export async function addMealItem(input: z.input<typeof AddItemSchema>): Promise<Result> {
  await requireAdmin();
  const parsed = AddItemSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid item." };

  const { date, meal, name, recipeId, url, categories } = parsed.data;
  // Adding a dish to a meal marked N/A means it's needed after all.
  await clearSkip(date, meal);
  await db.insert(mealPlanItems).values({
    date,
    meal: meal as (typeof MEALS)[number]["key"],
    name,
    recipeId,
    url: url ?? null,
    categories,
  });
  return done();
}

export async function updateMealItemCategories(id: string, categories: string[]): Promise<Result> {
  await requireAdmin();
  const parsed = CategoriesSchema.safeParse(categories);
  if (!parsed.success || !z.string().uuid().safeParse(id).success) {
    return { error: "Invalid item." };
  }
  await db.update(mealPlanItems).set({ categories: parsed.data }).where(eq(mealPlanItems.id, id));
  return done();
}

export async function removeMealItem(id: string): Promise<Result> {
  await requireAdmin();
  if (!z.string().uuid().safeParse(id).success) return { error: "Invalid item." };
  await db.delete(mealPlanItems).where(eq(mealPlanItems.id, id));
  return done();
}

async function clearSkip(date: string, meal: string) {
  await db
    .delete(mealPlanSkips)
    .where(
      and(eq(mealPlanSkips.date, date), eq(mealPlanSkips.meal, meal as (typeof MEALS)[number]["key"]))
    );
}

/** Mark a meal as not needed (kids out of school, eating out…). */
export async function skipMeal(date: string, meal: string, reason: string | null): Promise<Result> {
  await requireAdmin();
  const parsed = z
    .object({ date: DateSchema, meal: MealKeySchema, reason: z.string().trim().max(60).nullable() })
    .safeParse({ date, meal, reason });
  if (!parsed.success) return { error: "Invalid meal." };

  const m = parsed.data.meal as (typeof MEALS)[number]["key"];
  const existing = await db
    .select({ id: mealPlanItems.id })
    .from(mealPlanItems)
    .where(and(eq(mealPlanItems.date, parsed.data.date), eq(mealPlanItems.meal, m)))
    .limit(1);
  if (existing.length > 0) return { error: "Remove the dishes in this meal first." };

  const value = parsed.data.reason && parsed.data.reason !== "N/A" ? parsed.data.reason : null;
  await db
    .insert(mealPlanSkips)
    .values({ date: parsed.data.date, meal: m, reason: value })
    .onConflictDoUpdate({ target: [mealPlanSkips.date, mealPlanSkips.meal], set: { reason: value } });
  return done();
}

export async function unskipMeal(date: string, meal: string): Promise<Result> {
  await requireAdmin();
  if (!isIsoDate(date) || !MealKeySchema.safeParse(meal).success) return { error: "Invalid meal." };
  await clearSkip(date, meal);
  return done();
}

/** Copy every dish from one meal into another, e.g. dinner → tomorrow's lunch. */
export async function copyMeal(
  from: { date: string; meal: string },
  to: { date: string; meal: string }
): Promise<Result> {
  await requireAdmin();
  const parsed = z
    .object({
      from: z.object({ date: DateSchema, meal: MealKeySchema }),
      to: z.object({ date: DateSchema, meal: MealKeySchema }),
    })
    .safeParse({ from, to });
  if (!parsed.success) return { error: "Invalid meal." };

  type Meal = (typeof MEALS)[number]["key"];
  const source = await db
    .select()
    .from(mealPlanItems)
    .where(
      and(
        eq(mealPlanItems.date, parsed.data.from.date),
        eq(mealPlanItems.meal, parsed.data.from.meal as Meal)
      )
    )
    .orderBy(asc(mealPlanItems.createdAt));

  if (source.length === 0) return { error: "Nothing to copy." };

  await clearSkip(parsed.data.to.date, parsed.data.to.meal);
  await db.insert(mealPlanItems).values(
    source.map((item) => ({
      date: parsed.data.to.date,
      meal: parsed.data.to.meal as Meal,
      name: item.name,
      recipeId: item.recipeId,
      url: item.url,
      categories: item.categories,
    }))
  );
  return done();
}

/** Copy a whole week of meals into another week (same weekday, same meal). */
export async function copyWeek(fromWeekStart: string, toWeekStart: string): Promise<Result> {
  await requireAdmin();
  if (!isIsoDate(fromWeekStart) || !isIsoDate(toWeekStart)) return { error: "Invalid week." };

  const source = await db
    .select()
    .from(mealPlanItems)
    .where(
      and(
        gte(mealPlanItems.date, fromWeekStart),
        lte(mealPlanItems.date, addDays(fromWeekStart, 6))
      )
    )
    .orderBy(asc(mealPlanItems.createdAt));

  const skips = await db
    .select()
    .from(mealPlanSkips)
    .where(
      and(
        gte(mealPlanSkips.date, fromWeekStart),
        lte(mealPlanSkips.date, addDays(fromWeekStart, 6))
      )
    );

  if (source.length === 0 && skips.length === 0) return { error: "Last week has nothing planned." };

  const offset = Math.round(
    (Date.parse(toWeekStart) - Date.parse(fromWeekStart)) / 86_400_000
  );
  if (skips.length > 0) {
    await db
      .insert(mealPlanSkips)
      .values(skips.map((s) => ({ date: addDays(s.date, offset), meal: s.meal, reason: s.reason })))
      .onConflictDoNothing();
  }
  if (source.length === 0) return done();
  await db.insert(mealPlanItems).values(
    source.map((item) => ({
      date: addDays(item.date, offset),
      meal: item.meal,
      name: item.name,
      recipeId: item.recipeId,
      url: item.url,
      categories: item.categories,
    }))
  );
  return done();
}

// ─── Web recipe search ────────────────────────────────────────────────────────
// TheMealDB's free public API (no key, no account). Only the search text is sent.

export type WebRecipe = { id: string; name: string; url: string; categories: CategoryKey[] };

const PROTEIN_CATEGORIES = new Set(["Beef", "Chicken", "Lamb", "Pork", "Goat", "Seafood"]);
const VEG_CATEGORIES = new Set(["Vegetarian", "Vegan", "Side"]);

export async function searchWebRecipes(query: string): Promise<WebRecipe[]> {
  await requireAdmin();
  const q = query.trim().slice(0, 60);
  if (q.length < 3) return [];

  try {
    const res = await fetch(
      `https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(q)}`,
      { next: { revalidate: 60 * 60 * 24 }, signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      meals: { idMeal: string; strMeal: string; strCategory: string | null; strSource: string | null }[] | null;
    };
    return (data.meals ?? []).slice(0, 5).map((m) => {
      const categories = new Set(guessCategories(m.strMeal));
      if (m.strCategory && PROTEIN_CATEGORIES.has(m.strCategory)) categories.add("protein");
      if (m.strCategory && VEG_CATEGORIES.has(m.strCategory)) categories.add("vegetable");
      const source = m.strSource?.startsWith("http") ? m.strSource : null;
      return {
        id: m.idMeal,
        name: m.strMeal,
        url: source ?? `https://www.themealdb.com/meal/${m.idMeal}`,
        categories: [...categories],
      };
    });
  } catch {
    return [];
  }
}
