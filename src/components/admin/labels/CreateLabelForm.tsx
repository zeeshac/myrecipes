"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { createLabel } from "@/app/manage/labels/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function CreateLabelForm() {
  const [state, action, pending] = useActionState(createLabel, null);
  const prevPending = useRef(false);

  useEffect(() => {
    if (prevPending.current && !pending) {
      if (state?.error) {
        toast.error(state.error);
      } else {
        toast.success("Label added!");
      }
    }
    prevPending.current = pending;
  }, [pending, state]);

  return (
    <form action={action} className="rounded-xl border border-border p-4 sm:p-5 space-y-4">
      <h2 className="text-sm font-semibold text-foreground">New label</h2>
      <div className="flex flex-wrap gap-3 items-end sm:flex-nowrap">
        <div className="basis-full space-y-1.5 sm:flex-1 sm:basis-0">
          <Label htmlFor="name">Name</Label>
          <Input id="name" name="name" placeholder="e.g. Breakfast" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="color">Color</Label>
          <Input
            id="color"
            name="color"
            type="color"
            defaultValue="#c5603a"
            className="h-9 w-14 cursor-pointer p-1"
          />
        </div>
        <div className="space-y-1.5 w-20">
          <Label htmlFor="sortOrder">Order</Label>
          <Input
            id="sortOrder"
            name="sortOrder"
            type="number"
            defaultValue="0"
            className="h-9"
          />
        </div>
        <Button type="submit" disabled={pending} className="ml-auto sm:ml-0">Add</Button>
      </div>
      {state?.error && (
        <p className="text-sm text-destructive" role="alert">{state.error}</p>
      )}
    </form>
  );
}
