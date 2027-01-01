"use client";

import { useEffect, useMemo, useOptimistic, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  MoreHorizontal,
  Soup,
  Trash2,
  Ban,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import {
  CATEGORIES,
  CATEGORY_STYLES,
  MEALS,
  REQUIRED_CATEGORIES,
  addDays,
  formatDay,
  formatWeekRange,
  guessCategories,
  localToday,
  missingCategories,
  weekDays,
  weekStartOf,
  type CategoryKey,
  type MealKey,
  type PlannerItem,
  type PlannerSkip,
} from "@/lib/mealPlanner";
import {
  addMealItem,
  copyMeal,
  copyWeek,
  removeMealItem,
  skipMeal,
  unskipMeal,
  updateMealItemCategories,
} from "@/app/manage/planner/actions";
import { CategoryMarks, DishInput, type NewDish, type Suggestion } from "./DishInput";

export type PlannerRecipe = { id: string; title: string; slug: string; isPublished: boolean };
export type LibraryEntry = {
  name: string;
  recipeId: string | null;
  url: string | null;
  categories: CategoryKey[];
  count: number;
  mealCounts: Partial<Record<MealKey, number>>;
};

type Slot = { date: string; meal: MealKey };

type PlanState = { items: PlannerItem[]; skips: PlannerSkip[] };

type OptimisticAction =
  | { type: "add"; items: PlannerItem[] }
  | { type: "remove"; id: string }
  | { type: "categories"; id: string; categories: CategoryKey[] }
  | { type: "skip"; skip: PlannerSkip }
  | { type: "unskip"; slot: Slot };

const sameSlot = (a: Slot, b: Slot) => a.date === b.date && a.meal === b.meal;

function reducer(state: PlanState, action: OptimisticAction): PlanState {
  switch (action.type) {
    case "add":
      // Adding a dish to an N/A meal un-skips it (the server does the same).
      return {
        items: [...state.items, ...action.items],
        skips: state.skips.filter((s) => !action.items.some((i) => sameSlot(s, i))),
      };
    case "remove":
      return { ...state, items: state.items.filter((i) => i.id !== action.id) };
    case "categories":
      return {
        ...state,
        items: state.items.map((i) =>
          i.id === action.id ? { ...i, categories: action.categories } : i
        ),
      };
    case "skip":
      return {
        ...state,
        skips: [...state.skips.filter((s) => !sameSlot(s, action.skip)), action.skip],
      };
    case "unskip":
      return { ...state, skips: state.skips.filter((s) => !sameSlot(s, action.slot)) };
  }
}

const noopSubscribe = () => () => {};
const tempId = () => `temp-${Math.random().toString(36).slice(2)}`;
const slotKey = (date: string, meal: string) => `${date}|${meal}`;

export function MealPlanner({
  weekStart,
  items,
  skips,
  recipes,
  library,
  explicitWeek,
}: {
  weekStart: string;
  items: PlannerItem[];
  skips: PlannerSkip[];
  recipes: PlannerRecipe[];
  library: LibraryEntry[];
  explicitWeek: boolean;
}) {
  const router = useRouter();
  const plan = useMemo(() => ({ items, skips }), [items, skips]);
  const [optimistic, applyOptimistic] = useOptimistic(plan, reducer);
  const optimisticItems = optimistic.items;
  const [, startTransition] = useTransition();
  // "Today" depends on the browser's time zone, so it is only known on the client.
  const today = useSyncExternalStore(noopSubscribe, localToday, () => null);

  // The server picks the default week in its own time zone; correct it if the
  // browser disagrees (e.g. Sunday evening in the US is already Monday in UTC).
  useEffect(() => {
    if (today && !explicitWeek && weekStartOf(today) !== weekStart) {
      router.replace(`/manage/planner?week=${weekStartOf(today)}`);
    }
  }, [today, explicitWeek, weekStart, router]);

  const days = weekDays(weekStart);
  const recipesById = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);

  // Suggestion sources: dishes planned before (with their last tags) and
  // recipes not planned yet (with guessed tags). Ideas and web results are
  // added inside each meal's input.
  const { historySuggestions, recipeSuggestions } = useMemo(() => {
    const historySuggestions: Suggestion[] = library.map((e) => ({
      ...e,
      key: `h:${e.name.trim().toLowerCase()}`,
      source: "history",
    }));
    const planned = new Set(library.map((e) => e.name.trim().toLowerCase()));
    const recipeSuggestions: Suggestion[] = recipes
      .filter((r) => !planned.has(r.title.trim().toLowerCase()))
      .map((r) => ({
        key: `r:${r.id}`,
        name: r.title,
        recipeId: r.id,
        url: null,
        categories: guessCategories(r.title),
        source: "recipe",
        count: 0,
        mealCounts: {},
      }));
    return { historySuggestions, recipeSuggestions };
  }, [library, recipes]);

  const bySlot = useMemo(() => {
    const map = new Map<string, PlannerItem[]>();
    for (const item of optimisticItems) {
      const key = slotKey(item.date, item.meal);
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return map;
  }, [optimisticItems]);

  const skipBySlot = useMemo(
    () => new Map(optimistic.skips.map((s) => [slotKey(s.date, s.meal), s])),
    [optimistic.skips]
  );

  const summary = useMemo(() => {
    let planned = 0;
    let balanced = 0;
    let skipped = 0;
    const needs: Record<string, number> = Object.fromEntries(REQUIRED_CATEGORIES.map((c) => [c, 0]));
    for (const day of days) {
      for (const { key } of MEALS) {
        if (skipBySlot.has(slotKey(day, key))) {
          skipped += 1;
          continue;
        }
        const slotItems = bySlot.get(slotKey(day, key)) ?? [];
        if (slotItems.length === 0) continue;
        planned += 1;
        const missing = missingCategories(slotItems);
        if (missing.length === 0) balanced += 1;
        missing.forEach((c) => (needs[c] += 1));
      }
    }
    // Protein rotation: how often each protein shows up this week.
    const proteinCounts = new Map<string, number>();
    for (const item of optimisticItems) {
      if (item.categories.includes("protein")) {
        proteinCounts.set(item.name, (proteinCounts.get(item.name) ?? 0) + 1);
      }
    }
    const proteins = [...proteinCounts.entries()].sort((a, b) => b[1] - a[1]);
    // N/A meals don't count toward the total.
    return { planned, balanced, needs, proteins, skipped, total: days.length * MEALS.length - skipped };
  }, [days, bySlot, skipBySlot, optimisticItems]);

  function run(optimistic: OptimisticAction, action: () => Promise<{ error?: string }>, success?: string) {
    startTransition(async () => {
      applyOptimistic(optimistic);
      const result = await action();
      if (result.error) toast.error(result.error);
      else if (success) toast.success(success);
    });
  }

  function handleAdd(slot: Slot, dish: NewDish) {
    run(
      { type: "add", items: [{ id: tempId(), ...slot, ...dish }] },
      () => addMealItem({ ...slot, ...dish })
    );
  }

  function handleSkip(slot: Slot, reason: string) {
    run({ type: "skip", skip: { ...slot, reason: reason === "N/A" ? null : reason } }, () =>
      skipMeal(slot.date, slot.meal, reason)
    );
  }

  function handleUnskip(slot: Slot) {
    run({ type: "unskip", slot }, () => unskipMeal(slot.date, slot.meal));
  }

  function handleRemove(item: PlannerItem) {
    run({ type: "remove", id: item.id }, () => removeMealItem(item.id));
  }

  function handleToggleCategory(item: PlannerItem, category: CategoryKey) {
    const categories = item.categories.includes(category)
      ? item.categories.filter((c) => c !== category)
      : [...item.categories, category];
    run({ type: "categories", id: item.id, categories }, () =>
      updateMealItemCategories(item.id, categories)
    );
  }

  function handleLeftovers(date: string) {
    const source = bySlot.get(slotKey(date, "dinner")) ?? [];
    const to = { date: addDays(date, 1), meal: "lunch" as const };
    run(
      { type: "add", items: source.map((i) => ({ ...i, ...to, id: tempId() })) },
      () => copyMeal({ date, meal: "dinner" }, to),
      `Added to ${formatDay(to.date).weekday}'s lunch`
    );
  }

  function handleCopyLastWeek() {
    startTransition(async () => {
      const result = await copyWeek(addDays(weekStart, -7), weekStart);
      if (result.error) toast.error(result.error);
      else toast.success("Copied last week's plan");
    });
  }

  const thisWeek = today ? weekStartOf(today) : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-foreground">Meal planner</h1>
          <p className="mt-1 text-muted-foreground">{formatWeekRange(weekStart)}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="icon-sm" asChild>
            <Link href={`/manage/planner?week=${addDays(weekStart, -7)}`} aria-label="Previous week">
              <ChevronLeft />
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild disabled={thisWeek === weekStart}>
            <Link href={`/manage/planner${thisWeek ? `?week=${thisWeek}` : ""}`}>This week</Link>
          </Button>
          <Button variant="outline" size="icon-sm" asChild>
            <Link href={`/manage/planner?week=${addDays(weekStart, 7)}`} aria-label="Next week">
              <ChevronRight />
            </Link>
          </Button>
        </div>
      </div>

      {/* Week summary */}
      <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="min-w-40 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium text-foreground">Balanced meals</span>
              <span className="text-sm tabular-nums text-muted-foreground">
                {summary.balanced} / {summary.total}
              </span>
            </div>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuenow={summary.balanced}
              aria-valuemax={summary.total}
              aria-label="Balanced meals this week"
            >
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${summary.total ? (summary.balanced / summary.total) * 100 : 0}%` }}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {REQUIRED_CATEGORIES.map((c) => {
              const n = summary.needs[c];
              const label = CATEGORIES.find((x) => x.key === c)!.label.toLowerCase();
              return (
                <span
                  key={c}
                  className={cn(
                    "rounded-full border px-2.5 py-1",
                    n > 0
                      ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
                      : "border-border text-muted-foreground"
                  )}
                >
                  {n > 0 ? `${n} need ${label}` : `Every meal has ${label}`}
                </span>
              );
            })}
            <span className="rounded-full border border-border px-2.5 py-1 text-muted-foreground">
              {summary.total - summary.planned} not planned
            </span>
            {summary.skipped > 0 && (
              <span className="rounded-full border border-border px-2.5 py-1 text-muted-foreground">
                {summary.skipped} N/A
              </span>
            )}
          </div>
        </div>

        {summary.proteins.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-border pt-3 text-xs">
            <span className="mr-1 text-muted-foreground">Protein rotation:</span>
            {summary.proteins.map(([name, n]) => (
              <span key={name} className={cn("rounded-full border px-2 py-0.5", CATEGORY_STYLES.protein)}>
                {name}
                {n > 1 && <span className="ml-1 font-semibold">×{n}</span>}
              </span>
            ))}
          </div>
        )}

        {optimisticItems.length === 0 && optimistic.skips.length === 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-3">
            <p className="text-sm text-muted-foreground">Nothing planned for this week yet.</p>
            <Button variant="outline" size="sm" onClick={handleCopyLastWeek}>
              <Copy /> Start from last week
            </Button>
          </div>
        )}
      </div>

      {/* Grid: one row per day, one column per meal */}
      <div className="space-y-3 md:space-y-2">
        <div className="hidden gap-2 px-0.5 md:grid md:grid-cols-[6.5rem_repeat(3,minmax(0,1fr))]">
          <span />
          {MEALS.map((m) => (
            <span key={m.key} className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              {m.label}
            </span>
          ))}
        </div>

        {days.map((day) => {
          const { weekday, short, monthDay } = formatDay(day);
          const isToday = day === today;
          return (
            <section
              key={day}
              aria-label={weekday}
              className={cn(
                "grid gap-2 rounded-xl border border-border p-3 md:grid-cols-[6.5rem_repeat(3,minmax(0,1fr))] md:rounded-none md:border-0 md:p-0",
                isToday && "border-primary/40 md:bg-transparent"
              )}
            >
              <div className="flex items-baseline gap-2 md:flex-col md:gap-0 md:pt-2">
                <span className={cn("font-medium text-foreground", isToday && "text-primary")}>
                  <span className="md:hidden">{weekday}</span>
                  <span className="hidden md:inline">{short}</span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {monthDay}
                  {isToday && " · Today"}
                </span>
              </div>

              {MEALS.map((m) => (
                <MealSlot
                  key={m.key}
                  meal={m.key}
                  mealLabel={m.label}
                  items={bySlot.get(slotKey(day, m.key)) ?? []}
                  skip={skipBySlot.get(slotKey(day, m.key))}
                  onSkip={(reason) => handleSkip({ date: day, meal: m.key }, reason)}
                  onUnskip={() => handleUnskip({ date: day, meal: m.key })}
                  recipesById={recipesById}
                  addLabel={`${weekday} ${m.label.toLowerCase()}`}
                  history={historySuggestions}
                  recipes={recipeSuggestions}
                  onAdd={(dish) => handleAdd({ date: day, meal: m.key }, dish)}
                  onRemove={handleRemove}
                  onToggleCategory={handleToggleCategory}
                  onLeftovers={m.key === "dinner" ? () => handleLeftovers(day) : undefined}
                />
              ))}
            </section>
          );
        })}
      </div>

    </div>
  );
}

// ─── One meal (e.g. Tuesday dinner) ──────────────────────────────────────────

function MealSlot({
  meal,
  mealLabel,
  items,
  skip,
  onSkip,
  onUnskip,
  recipesById,
  addLabel,
  history,
  recipes,
  onAdd,
  onRemove,
  onToggleCategory,
  onLeftovers,
}: {
  meal: MealKey;
  mealLabel: string;
  items: PlannerItem[];
  skip?: PlannerSkip;
  onSkip: (reason: string) => void;
  onUnskip: () => void;
  recipesById: Map<string, PlannerRecipe>;
  addLabel: string;
  history: Suggestion[];
  recipes: Suggestion[];
  onAdd: (dish: NewDish) => void;
  onRemove: (item: PlannerItem) => void;
  onToggleCategory: (item: PlannerItem, category: CategoryKey) => void;
  onLeftovers?: () => void;
}) {
  const empty = items.length === 0;
  const missing = missingCategories(items);
  const balanced = !empty && missing.length === 0;

  if (skip) {
    return (
      <div
        data-meal={meal}
        className="flex min-h-12 items-center gap-2 rounded-lg border border-border bg-muted/50 px-2.5 py-2 md:min-h-20"
      >
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground md:hidden">
          {mealLabel}
        </span>
        <span className="flex-1 text-sm text-muted-foreground md:text-center">
          <Ban className="mr-1 inline size-3.5 align-[-2px]" aria-hidden="true" />
          {skip.reason ?? "N/A"}
        </span>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={onUnskip}
          className="size-8 text-muted-foreground md:size-6"
          aria-label={`Plan ${mealLabel.toLowerCase()} after all`}
          title="Plan this meal after all"
        >
          <Undo2 />
        </Button>
      </div>
    );
  }

  return (
    <div
      data-meal={meal}
      className={cn(
        "flex min-h-20 flex-col rounded-lg border p-2.5 transition-colors",
        empty && "border-dashed border-border bg-muted/30",
        !empty && !balanced && "border-amber-300 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/30",
        balanced && "border-emerald-200 bg-card dark:border-emerald-900"
      )}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground md:hidden">
          {mealLabel}
        </span>
        {!empty && (
          <div className="ml-auto flex gap-1">
            {REQUIRED_CATEGORIES.map((c) => {
              const cat = CATEGORIES.find((x) => x.key === c)!;
              const ok = !missing.includes(c);
              return (
                <span
                  key={c}
                  title={ok ? `Has ${cat.label.toLowerCase()}` : `Needs ${cat.label.toLowerCase()}`}
                  className={cn(
                    "inline-flex items-center gap-0.5 rounded-full border px-1.5 py-px text-[11px] font-medium",
                    ok
                      ? CATEGORY_STYLES[c]
                      : "border-dashed border-amber-400 text-amber-800 dark:text-amber-300"
                  )}
                >
                  {ok ? <Check className="size-3" aria-hidden="true" /> : "+"}
                  {cat.label}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {!empty && (
        <ul className="mb-1.5 space-y-1">
          {items.map((item) => (
            <DishRow
              key={item.id}
              item={item}
              recipe={item.recipeId ? recipesById.get(item.recipeId) : undefined}
              onRemove={() => onRemove(item)}
              onToggleCategory={(c) => onToggleCategory(item, c)}
            />
          ))}
        </ul>
      )}

      <div className="-mx-1 mt-auto">
        <DishInput
          meal={meal}
          label={addLabel}
          slotItems={items}
          history={history}
          recipes={recipes}
          onAdd={onAdd}
          onSkip={onSkip}
        />
      </div>

      {onLeftovers && !empty && (
        <Button
          variant="ghost"
          size="xs"
          onClick={onLeftovers}
          className="mt-1 h-8 self-end text-muted-foreground hover:text-foreground md:h-6"
          title="Copy this dinner to tomorrow's lunch"
        >
          <Soup /> Leftovers → tomorrow
        </Button>
      )}
    </div>
  );
}

function DishRow({
  item,
  recipe,
  onRemove,
  onToggleCategory,
}: {
  item: PlannerItem;
  recipe?: PlannerRecipe;
  onRemove: () => void;
  onToggleCategory: (c: CategoryKey) => void;
}) {
  const pending = item.id.startsWith("temp-");
  const href = recipe
    ? recipe.isPublished
      ? `/recipes/${recipe.slug}`
      : `/manage/recipes/${recipe.id}`
    : item.url;

  return (
    <li className={cn("group flex items-center gap-1.5", pending && "opacity-60")}>
      <div className="min-w-0 flex-1">
        {href ? (
          <Link
            href={href}
            target="_blank"
            className="text-sm font-medium text-foreground underline-offset-2 hover:underline"
          >
            {item.name}
          </Link>
        ) : (
          <span className="text-sm text-foreground">{item.name}</span>
        )}
        {item.categories.length > 0 && (
          <span className="ml-1.5">
            <CategoryMarks categories={item.categories} />
          </span>
        )}
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild disabled={pending}>
          <Button
            variant="ghost"
            size="icon-xs"
            className="size-8 shrink-0 text-muted-foreground opacity-100 md:size-6 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 md:data-[state=open]:opacity-100"
            aria-label={`Options for ${item.name}`}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuLabel className="text-xs text-muted-foreground">Counts as</DropdownMenuLabel>
          {CATEGORIES.map((c) => (
            <DropdownMenuCheckboxItem
              key={c.key}
              checked={item.categories.includes(c.key)}
              onSelect={(e) => e.preventDefault()}
              onCheckedChange={() => onToggleCategory(c.key)}
            >
              {c.label}
            </DropdownMenuCheckboxItem>
          ))}
          <DropdownMenuSeparator />
          {href && (
            <DropdownMenuItem asChild>
              <Link href={href} target="_blank">
                <ExternalLink /> Open recipe
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem variant="destructive" onSelect={onRemove}>
            <Trash2 /> Remove
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
