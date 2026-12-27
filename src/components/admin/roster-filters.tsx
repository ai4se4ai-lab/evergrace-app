import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { MEMBER_STATUSES, MEMBER_STATUS_LABEL, PLANS, PLAN_LABEL, TRACKS, TRACK_LABEL } from "@/lib/domain";
import type { RosterFilter } from "@/lib/validation";

/**
 * Filters are a plain GET form, so the resulting view is a shareable URL and
 * the exports can reproduce exactly the same rows (spec §6.9).
 */
export function RosterFilters({
  action,
  filter,
}: {
  action: string;
  filter: RosterFilter;
}) {
  const hasFilters = Object.values(filter).some((value) => value !== undefined && value !== "");

  return (
    <form
      // Start afresh when the filters change, or "Clear" would leave them showing.
      key={JSON.stringify(filter)}
      method="get"
      action={action}
      className="mb-5 flex flex-wrap items-end gap-3.5"
      role="search"
    >
      <Field label="Search name or email" htmlFor="name" className="min-w-[180px] flex-1">
        <Input id="name" name="name" defaultValue={filter.name ?? ""} placeholder="e.g. Margaret" />
      </Field>

      <Field label="Class / track" htmlFor="track" className="min-w-[170px]">
        <Select id="track" name="track" defaultValue={filter.track ?? ""}>
          <option value="">All classes</option>
          {TRACKS.map((track) => (
            <option key={track} value={track}>
              {TRACK_LABEL[track]}
            </option>
          ))}
        </Select>
      </Field>

      <Field label="Plan" htmlFor="plan" className="min-w-[150px]">
        <Select id="plan" name="plan" defaultValue={filter.plan ?? ""}>
          <option value="">All plans</option>
          {PLANS.map((plan) => (
            <option key={plan} value={plan}>
              {PLAN_LABEL[plan]}
            </option>
          ))}
        </Select>
      </Field>

      <Field label="Status" htmlFor="status" className="min-w-[150px]">
        <Select id="status" name="status" defaultValue={filter.status ?? ""}>
          <option value="">Any status</option>
          {MEMBER_STATUSES.map((status) => (
            <option key={status} value={status}>
              {MEMBER_STATUS_LABEL[status]}
            </option>
          ))}
        </Select>
      </Field>

      <Field label="Min age" htmlFor="ageMin" className="min-w-[110px]">
        <Input
          id="ageMin"
          name="ageMin"
          type="number"
          min={0}
          max={130}
          defaultValue={filter.ageMin ?? ""}
        />
      </Field>

      <Field label="Max age" htmlFor="ageMax" className="min-w-[110px]">
        <Input
          id="ageMax"
          name="ageMax"
          type="number"
          min={0}
          max={130}
          defaultValue={filter.ageMax ?? ""}
        />
      </Field>

      <Button type="submit" size="sm">
        Apply filters
      </Button>

      {hasFilters ? (
        <Link href={action} className="min-h-touch px-2 py-2.5 font-bold text-accent-dark underline">
          Clear
        </Link>
      ) : null}
    </form>
  );
}
