import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AdminNav } from "@/components/admin/layout/AdminNav";

export default async function ManageLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Second line of defense behind src/middleware.ts.
  if (!(await auth())?.user) redirect("/login?callbackUrl=/manage");

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-border bg-background/95 backdrop-blur-sm sticky top-0 z-40 print:hidden">
        <div className="mx-auto flex h-14 max-w-7xl items-center px-4 sm:px-6">
          <span className="font-serif text-lg font-semibold text-foreground">
            Lightly Sweetened
          </span>
          <span className="ml-2 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            Admin
          </span>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-4 sm:px-6 md:flex-row md:gap-10 md:py-10 print:max-w-none print:p-0">
        <AdminNav />
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
