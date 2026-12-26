"use client";

import { useRef, useState, useTransition } from "react";

import { sendAnnouncement } from "@/actions/admin-people";
import { ActionMessage, type ActionOutcome } from "@/components/admin/action-message";
import { useDataRefresh } from "@/components/admin/use-data-refresh";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { PLAN_LABEL, PLANS } from "@/lib/domain";

export function AnnouncementForm({ categories }: { categories: { id: string; name: string }[] }) {
  const refresh = useDataRefresh();
  const form = useRef<HTMLFormElement | null>(null);
  const [outcome, setOutcome] = useState<ActionOutcome>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      ref={form}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const [audience, audienceValue] = String(data.get("audience")).split(":");
        startTransition(async () => {
          const result = await sendAnnouncement({
            title: data.get("title"),
            body: data.get("body"),
            audience,
            audienceValue,
          });
          setOutcome(result);
          if (result.ok) form.current?.reset();
          refresh();
        });
      }}
    >
      <ActionMessage outcome={outcome} />
      <Field label="Title" htmlFor="title">
        <Input id="title" name="title" required minLength={3} maxLength={120} />
      </Field>
      <Field label="Message" htmlFor="body" className="mt-4">
        <Textarea id="body" name="body" required minLength={3} maxLength={1000} rows={4} />
      </Field>
      <Field label="Who gets it" htmlFor="audience" className="mt-4">
        <Select id="audience" name="audience">
          <option value="ALL">All members</option>
          {PLANS.map((plan) => (
            <option key={plan} value={`PLAN:${plan}`}>
              Members on {PLAN_LABEL[plan]}
            </option>
          ))}
          {categories.map((category) => (
            <option key={category.id} value={`CATEGORY:${category.id}`}>
              Followers of {category.name}
            </option>
          ))}
        </Select>
      </Field>
      <Button type="submit" className="mt-5" disabled={pending}>
        {pending ? "Sending…" : "Send announcement"}
      </Button>
    </form>
  );
}
