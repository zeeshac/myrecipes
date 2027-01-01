"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Ban, BookOpen, Globe, History, Lightbulb, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CATEGORIES,
  CATEGORY_STYLES,
  SKIP_REASONS,
  STARTER_IDEAS,
  guessCategories,
  isSkipKeyword,
  missingCategories,
  type CategoryKey,
  type MealKey,
  type PlannerItem,
} from "@/lib/mealPlanner";
import { searchWebRecipes, type WebRecipe } from "@/app/manage/planner/actions";

export type NewDish = {
  name: string;
  recipeId: string | null;
  url: string | null;
  categories: CategoryKey[];
};

export type Suggestion = NewDish & {
  key: string;
  source: "history" | "recipe" | "idea" | "web" | "skip";
  count: number;
  mealCounts: Partial<Record<MealKey, number>>;
};

type Group = { source: Suggestion["source"]; label: string; items: Suggestion[] };

const GROUP_META: Record<Suggestion["source"], { label: string; icon: typeof History }> = {
  history: { label: "Past meals", icon: History },
  recipe: { label: "Your recipes", icon: BookOpen },
  idea: { label: "Ideas", icon: Lightbulb },
  web: { label: "From the web", icon: Globe },
  skip: { label: "Not needed", icon: Ban },
};

const WEB_MIN_CHARS = 3;
const WEB_DEBOUNCE_MS = 350;
// Shared across every meal's input so the same search isn't repeated.
const webCache = new Map<string, WebRecipe[]>();

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Inline "type a dish" box for one meal. Focus it to see suggestions (what fills
 * this meal's gaps first); type to search past meals, your recipes, starter ideas
 * and the web. Enter adds the highlighted suggestion or exactly what was typed.
 */
export function DishInput({
  meal,
  label,
  slotItems,
  history,
  recipes,
  onAdd,
  onSkip,
}: {
  meal: MealKey;
  label: string;
  slotItems: PlannerItem[];
  history: Suggestion[];
  recipes: Suggestion[];
  onAdd: (dish: NewDish) => void;
  onSkip: (reason: string) => void;
}) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [web, setWeb] = useState<{ query: string; results: WebRecipe[] } | null>(null);

  const q = norm(query);
  const wantsWeb = open && q.length >= WEB_MIN_CHARS;
  const webResults = web && web.query === q ? web.results : null;
  const webLoading = wantsWeb && !webResults;

  // Debounced web search; results are only shown while they match the query.
  useEffect(() => {
    if (!wantsWeb) return;
    const cached = webCache.get(q);
    const timer = setTimeout(
      async () => {
        const results = cached ?? (await searchWebRecipes(q).catch(() => []));
        webCache.set(q, results);
        setWeb({ query: q, results });
      },
      cached ? 0 : WEB_DEBOUNCE_MS
    );
    return () => clearTimeout(timer);
  }, [q, wantsWeb]);

  const missing = missingCategories(slotItems);

  const groups = useMemo<Group[]>(() => {
    const taken = new Set(slotItems.map((i) => norm(i.name)));
    const fills = (s: Suggestion) => s.categories.filter((c) => missing.includes(c)).length;
    const matches = (s: Suggestion) => !q || norm(s.name).includes(q);
    const prefix = (s: Suggestion) => (q && norm(s.name).startsWith(q) ? 0 : 1);
    const limit = q ? 4 : 3;

    const pick = (list: Suggestion[], rank: (a: Suggestion, b: Suggestion) => number) => {
      const out = list
        .filter((s) => !taken.has(norm(s.name)) && matches(s))
        .sort((a, b) => prefix(a) - prefix(b) || fills(b) - fills(a) || rank(a, b))
        .slice(0, limit);
      out.forEach((s) => taken.add(norm(s.name)));
      return out;
    };

    // Past meals rank by how often you've had them for *this* meal.
    const pastMeals = pick(
      history,
      (a, b) => (b.mealCounts[meal] ?? 0) - (a.mealCounts[meal] ?? 0) || b.count - a.count
    );
    const yourRecipes = pick(recipes, (a, b) => a.name.localeCompare(b.name));
    const ideas = pick(
      STARTER_IDEAS.filter((idea) => q || idea.meals.includes(meal)).map((idea) => ({
        name: idea.name,
        categories: idea.categories,
        key: `i:${idea.name}`,
        recipeId: null,
        url: null,
        source: "idea" as const,
        count: 0,
        mealCounts: {},
      })),
      () => 0
    );
    const webItems = (webResults ?? [])
      .filter((r) => !taken.has(norm(r.name)))
      .slice(0, 4)
      .map<Suggestion>((r) => ({
        key: `w:${r.id}`,
        name: r.name,
        recipeId: null,
        url: r.url,
        categories: r.categories,
        source: "web",
        count: 0,
        mealCounts: {},
      }));

    // An empty meal can be marked as not needed (kids out of school, eating out…).
    const skipItems: Suggestion[] =
      slotItems.length > 0
        ? []
        : SKIP_REASONS[meal]
            .filter((r) => !q || norm(r).includes(q) || (r === "N/A" && isSkipKeyword(q)))
            .map((r) => ({
              key: `s:${r}`,
              name: r,
              recipeId: null,
              url: null,
              categories: [],
              source: "skip",
              count: 0,
              mealCounts: {},
            }));

    return (
      [
        { source: "history", items: pastMeals },
        { source: "recipe", items: yourRecipes },
        { source: "idea", items: ideas },
        { source: "web", items: webItems },
        { source: "skip", items: skipItems },
      ] as const
    )
      .filter((g) => g.items.length > 0)
      .map((g) => ({ ...g, label: GROUP_META[g.source].label, items: [...g.items] }));
  }, [history, recipes, webResults, slotItems, missing, q, meal]);

  const options = groups.flatMap((g) => g.items);

  function reset() {
    setQuery("");
    setHighlight(-1);
    inputRef.current?.focus();
  }

  function choose(s: Suggestion) {
    if (s.source === "skip") {
      onSkip(s.name);
      reset();
    } else {
      add(s);
    }
  }

  function add({ name, recipeId, url, categories }: NewDish) {
    onAdd({ name, recipeId, url, categories });
    setQuery("");
    setHighlight(-1);
    inputRef.current?.focus();
  }

  function addTyped() {
    const text = query.trim();
    if (!text) return;

    // "NA", "n/a", "no school"… marks an empty meal as not needed.
    const reason = SKIP_REASONS[meal].find((r) => norm(r) === norm(text));
    if (slotItems.length === 0 && (reason || isSkipKeyword(text))) {
      onSkip(reason ?? "N/A");
      reset();
      return;
    }

    // "Fish, sautéed broccoli, wild rice pilaf" adds three dishes at once.
    const known = [...history, ...recipes];
    for (const name of text.split(",").map((n) => n.trim()).filter(Boolean)) {
      // An exact match (past meal or recipe) reuses its link and tags.
      const exact = known.find((s) => norm(s.name) === norm(name));
      add(exact ?? { name, recipeId: null, url: null, categories: guessCategories(name) });
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setHighlight((h) => Math.min(h + 1, options.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, -1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const s = open ? options[highlight] : undefined;
      if (s) choose(s);
      else addTyped();
    } else if (e.key === "Escape") {
      setOpen(false);
      setHighlight(-1);
    }
  }

  const showList = open && (options.length > 0 || webLoading || q.length > 0);
  const typedIsNew = q && !options.some((s) => norm(s.name) === q);
  let index = -1;

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="text"
        autoComplete="off"
        role="combobox"
        aria-label={`Add a dish to ${label}`}
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && highlight >= 0 ? `${listId}-${highlight}` : undefined}
        placeholder={
          slotItems.length === 0
            ? "Add a dish…"
            : missing.length
              ? `Add ${missingHint(missing)}…`
              : "Add more…"
        }
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setHighlight(-1);
        }}
        onFocus={() => {
          setOpen(true);
          // On phones, lift the box so the suggestions aren't under the keyboard.
          if (window.matchMedia("(max-width: 767px)").matches) {
            setTimeout(() => inputRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 250);
          }
        }}
        onBlur={() => {
          setOpen(false);
          setHighlight(-1);
        }}
        onKeyDown={handleKeyDown}
        className="h-10 w-full scroll-mt-20 rounded-md border border-border/60 bg-background/60 px-2.5 text-base text-foreground md:h-8 md:border-transparent md:bg-transparent md:px-2 md:text-sm outline-none transition-colors placeholder:text-muted-foreground/70 hover:border-border focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/30"
      />

      {showList && (
        <div
          id={listId}
          role="listbox"
          // mousedown + preventDefault everywhere so the input doesn't blur first
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 top-full z-30 mt-1 max-h-[50dvh] w-full min-w-64 md:max-h-80 overflow-y-auto rounded-md border border-border bg-popover py-1 shadow-lg"
        >
          {!q && missing.length > 0 && slotItems.length > 0 && (
            <p className="px-3 pb-1 pt-0.5 text-[11px] text-amber-700 dark:text-amber-400">
              This meal still needs {missingHint(missing)}
            </p>
          )}

          {groups.map((group) => {
            const Icon = GROUP_META[group.source].icon;
            return (
              <div key={group.source} role="group" aria-label={group.label}>
                <p className="px-3 pb-0.5 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {group.label}
                </p>
                {group.items.map((s) => {
                  index += 1;
                  const i = index;
                  return (
                    <div
                      key={s.key}
                      id={`${listId}-${i}`}
                      role="option"
                      aria-selected={i === highlight}
                      onClick={() => choose(s)}
                      onMouseEnter={() => setHighlight(i)}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 px-3 py-2.5 text-base md:py-1.5 md:text-sm",
                        i === highlight && "bg-accent text-accent-foreground"
                      )}
                    >
                      <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{s.name}</span>
                      <CategoryMarks categories={s.categories} />
                    </div>
                  );
                })}
              </div>
            );
          })}

          {webLoading && (
            <p className="flex items-center gap-2 px-3 py-1.5 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> Searching the web…
            </p>
          )}

          {typedIsNew && (
            <p className="mt-1 border-t border-border px-3 pb-0.5 pt-1.5 text-[11px] text-muted-foreground">
              {slotItems.length === 0 && isSkipKeyword(query)
                ? "Press Enter to mark this meal N/A"
                : query.includes(",")
                ? `Press Enter to add ${query.split(",").filter((n) => n.trim()).length} dishes`
                  : `Press Enter to add “${query.trim()}” · separate dishes with commas`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function missingHint(missing: CategoryKey[]) {
  return missing
    .map((c) =>
      c === "vegetable" ? "a veggie" : `a ${CATEGORIES.find((x) => x.key === c)!.label.toLowerCase()}`
    )
    .join(" & ");
}

export function CategoryMarks({ categories }: { categories: CategoryKey[] }) {
  if (categories.length === 0) return null;
  return (
    <span className="inline-flex shrink-0 gap-0.5 align-middle">
      {CATEGORIES.filter((c) => categories.includes(c.key)).map((c) => (
        <span
          key={c.key}
          title={c.label}
          className={cn(
            "inline-flex size-4 items-center justify-center rounded border text-[10px] font-semibold",
            CATEGORY_STYLES[c.key]
          )}
        >
          {c.short}
        </span>
      ))}
    </span>
  );
}
