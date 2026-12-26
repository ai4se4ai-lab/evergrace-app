"use client";

import { useState, useTransition } from "react";

import { setMemberPlan, setMemberSuspended } from "@/actions/admin-people";
import { ActionMessage, type ActionOutcome } from "@/components/admin/action-message";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { useDataRefresh } from "@/components/admin/use-data-refresh";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import { PLAN_LABEL, PLANS, type Plan } from "@/lib/domain";

export function MemberActions({
  userId,
  name,
  plan,
  suspended,
}: {
  userId: string;
  name: string;
  plan: Plan;
  suspended: boolean;
}) {
  const refresh = useDataRefresh();
  const [chosen, setChosen] = useState(plan);
  const [outcome, setOutcome] = useState<ActionOutcome>(null);
  const [pending, startTransition] = useTransition();

  return (
    <>
      <ActionMessage outcome={outcome} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Give a plan at no charge" htmlFor="plan">
            <Select
              id="plan"
              value={chosen}
              onChange={(event) => setChosen(event.target.value as Plan)}
              className="min-w-[180px]"
            >
              {PLANS.map((option) => (
                <option key={option} value={option}>
                  {PLAN_LABEL[option]}
                </option>
              ))}
            </Select>
          </Field>
          <Button
            size="sm"
            disabled={pending || chosen === plan}
            onClick={() =>
              startTransition(async () => {
                setOutcome(await setMemberPlan(userId, chosen));
                refresh();
              })
            }
          >
            Set plan
          </Button>
        </div>
        <ConfirmButton
          label={suspended ? "Restore access" : "Suspend access"}
          confirmLabel={suspended ? "Restore" : "Suspend"}
          title={suspended ? `Restore ${name}?` : `Suspend ${name}?`}
          description={
            suspended
              ? "They can sign in again. Everything they had is still there."
              : "They are signed out and can’t sign in until you restore them. Nothing is deleted. A paid Stripe plan keeps charging until it is cancelled there."
          }
          onConfirm={async () => {
            const result = await setMemberSuspended(userId, !suspended);
            setOutcome(result);
            refresh();
            return result;
          }}
        />
      </div>
    </>
  );
}
