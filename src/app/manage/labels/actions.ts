"use server";

import { db } from "@/db";
import { requireAdmin } from "@/lib/requireAdmin";
import { labels } from "@/db/schema";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import slugify from "slugify";
import { z } from "zod";

const LabelSchema = z.object({
  name: z.string().min(1).max(50),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().or(z.literal("")),
  sortOrder: z.coerce.number().int().default(0),
});

export async function createLabel(
  _prev: { error: string } | null | undefined,
  formData: FormData
): Promise<{ error: string } | null> {
  await requireAdmin();
  const parsed = LabelSchema.safeParse({
    name: formData.get("name"),
    color: formData.get("color"),
    sortOrder: formData.get("sortOrder"),
  });

  if (!parsed.success) {
    return { error: "Invalid data." };
  }

  const { name, color, sortOrder } = parsed.data;
  const slug = slugify(name, { lower: true, strict: true });

  try {
    await db.insert(labels).values({
      name,
      slug,
      color: color || null,
      sortOrder,
    });
  } catch (e) {
    console.error("createLabel error:", e);
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("unique") || msg.includes("duplicate")) {
      return { error: "A label with that name already exists." };
    }
    return { error: "Failed to save label. Check your database connection." };
  }

  revalidatePath("/manage/labels");
  revalidatePath("/", "layout");
  return null;
}

export async function deleteLabel(id: string) {
  await requireAdmin();
  await db.delete(labels).where(eq(labels.id, id));
  revalidatePath("/manage/labels");
  revalidatePath("/", "layout");
}

export async function toggleLabelNav(id: string, showInNav: boolean) {
  await requireAdmin();
  await db.update(labels).set({ showInNav }).where(eq(labels.id, id));
  revalidatePath("/manage/labels");
  revalidatePath("/", "layout");
}

export async function reorderLabels(orderedIds: string[]) {
  await requireAdmin();
  await Promise.all(
    orderedIds.map((id, idx) =>
      db.update(labels).set({ sortOrder: idx }).where(eq(labels.id, id))
    )
  );
  revalidatePath("/manage/labels");
  revalidatePath("/", "layout");
}

export async function updateLabel(id: string, formData: FormData) {
  await requireAdmin();
  const parsed = LabelSchema.safeParse({
    name: formData.get("name"),
    color: formData.get("color"),
    sortOrder: formData.get("sortOrder"),
  });

  if (!parsed.success) {
    return { error: "Invalid data." };
  }

  const { name, color, sortOrder } = parsed.data;
  const slug = slugify(name, { lower: true, strict: true });

  try {
    await db.update(labels).set({ name, slug, color: color || null, sortOrder }).where(eq(labels.id, id));
  } catch (e) {
    console.error("updateLabel error:", e);
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("unique") || msg.includes("duplicate")) {
      return { error: "A label with that name already exists." };
    }
    return { error: "Failed to save label. Check your database connection." };
  }

  revalidatePath("/manage/labels");
  revalidatePath("/", "layout");
}
