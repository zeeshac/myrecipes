// Shared meal-planner constants and helpers (safe for both server and client).

export const MEALS = [
  { key: "lunch", label: "Lunch" },
  { key: "dinner", label: "Dinner" },
  { key: "kids_lunch", label: "Kids' lunch" },
] as const;

export type MealKey = (typeof MEALS)[number]["key"];

export const CATEGORIES = [
  { key: "protein", label: "Protein", short: "P", required: true },
  { key: "vegetable", label: "Veggie", short: "V", required: true },
  { key: "carb", label: "Carb", short: "C", required: false },
  { key: "fruit", label: "Fruit", short: "F", required: false },
] as const;

export type CategoryKey = (typeof CATEGORIES)[number]["key"];

export const REQUIRED_CATEGORIES: CategoryKey[] = CATEGORIES.filter((c) => c.required).map(
  (c) => c.key
);

export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key) as CategoryKey[];

// Tailwind classes per category, used for chips and status pills.
export const CATEGORY_STYLES: Record<CategoryKey, string> = {
  protein: "bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950 dark:text-rose-200 dark:border-rose-900",
  vegetable: "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-200 dark:border-emerald-900",
  carb: "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-900",
  fruit: "bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-950 dark:text-violet-200 dark:border-violet-900",
};

export type PlannerItem = {
  id: string;
  date: string;
  meal: MealKey;
  recipeId: string | null;
  url: string | null;
  name: string;
  categories: CategoryKey[];
};

// Starter ideas so suggestions are useful before there's any history.
// Past meals outrank these as the planner gets used.
export const STARTER_IDEAS: { name: string; categories: CategoryKey[]; meals: MealKey[] }[] = [
  // Proteins
  { name: "Grilled chicken", categories: ["protein"], meals: ["lunch", "dinner"] },
  { name: "Baked salmon", categories: ["protein"], meals: ["dinner"] },
  { name: "Turkey meatballs", categories: ["protein"], meals: ["dinner", "kids_lunch"] },
  { name: "Tofu stir fry", categories: ["protein", "vegetable"], meals: ["lunch", "dinner"] },
  { name: "Dal", categories: ["protein"], meals: ["lunch", "dinner"] },
  { name: "Chickpea curry", categories: ["protein", "vegetable"], meals: ["lunch", "dinner"] },
  { name: "Shrimp tacos", categories: ["protein", "carb"], meals: ["dinner"] },
  { name: "Black bean quesadilla", categories: ["protein", "carb"], meals: ["lunch", "kids_lunch"] },
  { name: "Egg salad", categories: ["protein"], meals: ["lunch"] },
  { name: "Hard boiled eggs", categories: ["protein"], meals: ["kids_lunch", "lunch"] },
  { name: "Turkey roll-ups", categories: ["protein"], meals: ["kids_lunch"] },
  { name: "Cheese cubes", categories: ["protein"], meals: ["kids_lunch"] },
  { name: "Greek yogurt", categories: ["protein"], meals: ["kids_lunch"] },
  { name: "Hummus", categories: ["protein"], meals: ["kids_lunch", "lunch"] },
  { name: "Edamame", categories: ["protein", "vegetable"], meals: ["kids_lunch", "dinner"] },
  { name: "Chicken nuggets (baked)", categories: ["protein"], meals: ["kids_lunch"] },
  { name: "Peanut butter sandwich", categories: ["protein", "carb"], meals: ["kids_lunch"] },
  // Veggies
  { name: "Roasted broccoli", categories: ["vegetable"], meals: ["dinner"] },
  { name: "Green salad", categories: ["vegetable"], meals: ["lunch", "dinner"] },
  { name: "Roasted cauliflower", categories: ["vegetable"], meals: ["dinner"] },
  { name: "Sautéed green beans", categories: ["vegetable"], meals: ["dinner"] },
  { name: "Cucumber salad", categories: ["vegetable"], meals: ["lunch", "dinner"] },
  { name: "Steamed peas", categories: ["vegetable"], meals: ["dinner", "kids_lunch"] },
  { name: "Baby carrots", categories: ["vegetable"], meals: ["kids_lunch", "lunch"] },
  { name: "Cucumber slices", categories: ["vegetable"], meals: ["kids_lunch"] },
  { name: "Cherry tomatoes", categories: ["vegetable"], meals: ["kids_lunch", "lunch"] },
  { name: "Snap peas", categories: ["vegetable"], meals: ["kids_lunch"] },
  { name: "Bell pepper strips", categories: ["vegetable"], meals: ["kids_lunch"] },
  // Carbs & fruit
  { name: "Rice", categories: ["carb"], meals: ["dinner", "lunch"] },
  { name: "Roti", categories: ["carb"], meals: ["dinner", "lunch"] },
  { name: "Whole wheat pasta", categories: ["carb"], meals: ["dinner", "kids_lunch"] },
  { name: "Crackers", categories: ["carb"], meals: ["kids_lunch"] },
  { name: "Apple slices", categories: ["fruit"], meals: ["kids_lunch"] },
  { name: "Grapes", categories: ["fruit"], meals: ["kids_lunch"] },
  { name: "Berries", categories: ["fruit"], meals: ["kids_lunch"] },
  { name: "Clementine", categories: ["fruit"], meals: ["kids_lunch"] },
];

export type PlannerSkip = { date: string; meal: MealKey; reason: string | null };

// Quick "not needed" choices offered in an empty meal.
export const SKIP_REASONS: Record<MealKey, string[]> = {
  lunch: ["Eating out", "N/A"],
  dinner: ["Eating out", "N/A"],
  kids_lunch: ["No school", "Buying lunch", "N/A"],
};

/** Typing one of these in a meal marks it as not needed. */
export function isSkipKeyword(text: string) {
  return /^(n\/?a|n\.a\.?|none|skip|not needed|no school)$/i.test(text.trim());
}

export function missingCategories(items: { categories: string[] }[]): CategoryKey[] {
  const covered = new Set(items.flatMap((i) => i.categories));
  return REQUIRED_CATEGORIES.filter((c) => !covered.has(c));
}

// ─── Dates ────────────────────────────────────────────────────────────────────
// Plan dates are plain "YYYY-MM-DD" strings. Arithmetic is done in UTC so the
// server's and browser's time zones never shift a day.

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && ISO_DATE.test(value) && !isNaN(Date.parse(value));
}

function parse(iso: string) {
  return new Date(`${iso}T00:00:00Z`);
}

function format(d: Date) {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number) {
  const d = parse(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return format(d);
}

/** Monday of the week containing `iso`. */
export function weekStartOf(iso: string) {
  const day = parse(iso).getUTCDay(); // 0 = Sunday
  return addDays(iso, day === 0 ? -6 : 1 - day);
}

export function localToday() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function weekDays(weekStart: string) {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

export function formatDay(iso: string) {
  const d = parse(iso);
  return {
    weekday: d.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }),
    short: d.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }),
    monthDay: d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
  };
}

export function formatWeekRange(weekStart: string) {
  const start = parse(weekStart);
  const end = parse(addDays(weekStart, 6));
  const opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", timeZone: "UTC" };
  const year = end.toLocaleDateString("en-US", { year: "numeric", timeZone: "UTC" });
  return `${start.toLocaleDateString("en-US", opts)} – ${end.toLocaleDateString("en-US", opts)}, ${year}`;
}

// ─── Category guessing ────────────────────────────────────────────────────────
// Used to pre-tick categories for dishes that have never been planned before.

const KEYWORDS: Record<CategoryKey, string[]> = {
  protein: [
    "chicken", "beef", "steak", "pork", "turkey", "lamb", "fish", "salmon", "tuna", "cod",
    "tilapia", "shrimp", "prawn", "egg", "tofu", "tempeh", "seitan", "bean", "lentil",
    "chickpea", "dal", "daal", "paneer", "cheese", "yogurt", "greek yogurt", "ham", "bacon",
    "sausage", "meatball", "keema", "kebab", "edamame", "hummus", "peanut butter", "jerky",
    "burger", "chili", "quinoa",
  ],
  vegetable: [
    "broccoli", "carrot", "spinach", "kale", "salad", "lettuce", "cucumber", "pepper",
    "zucchini", "cauliflower", "green bean", "peas", "asparagus", "brussels", "cabbage",
    "tomato", "celery", "mushroom", "eggplant", "squash", "veggie", "vegetable", "greens",
    "okra", "bok choy", "snap pea", "corn", "beet", "sweet potato", "palak", "saag", "bhindi",
    "gobi", "aloo gobi", "stir fry", "stir-fry", "slaw", "edamame", "guacamole", "avocado",
    "salsa",
  ],
  carb: [
    "rice", "pasta", "noodle", "bread", "toast", "potato", "tortilla", "wrap", "roti",
    "naan", "chapati", "paratha", "couscous", "quinoa", "bagel", "pita", "cracker", "oats", "oatmeal",
    "sandwich", "pizza", "bun", "biryani", "pulao", "spaghetti", "mac and cheese", "macaroni",
    "taco", "burrito", "sweet potato",
  ],
  fruit: [
    "apple", "banana", "berries", "berry", "strawberry", "blueberry", "raspberry", "grape", "orange",
    "clementine", "mango", "melon", "pear", "peach", "pineapple", "kiwi", "fruit", "raisin",
    "applesauce", "plum", "cherry", "cherries", "strawberries", "blueberries", "raspberries",
  ],
};

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Whole words only (with an optional plural), so "eggplant" is not read as "egg".
const MATCHERS = Object.fromEntries(
  CATEGORY_KEYS.map((cat) => [
    cat,
    new RegExp(`\\b(${KEYWORDS[cat].map(escapeRegExp).join("|")})(s|es)?\\b`, "i"),
  ])
) as Record<CategoryKey, RegExp>;

export function guessCategories(name: string): CategoryKey[] {
  if (!name.trim()) return [];
  return CATEGORY_KEYS.filter((cat) => MATCHERS[cat].test(name));
}
