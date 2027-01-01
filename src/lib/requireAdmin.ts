import { auth } from "@/auth";

/**
 * Throws unless the admin is logged in. Call at the top of every server action
 * and admin API route: server actions can be invoked from any page, so the
 * /manage middleware alone doesn't protect them.
 */
export async function requireAdmin() {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");
  return session;
}
