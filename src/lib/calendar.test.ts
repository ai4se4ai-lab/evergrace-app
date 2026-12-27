import { describe, expect, it } from "vitest";

import {
  clock, fromField, isDay, monthGrid, occurrences, placeInColumns, repeats, type ScheduleEvent, shiftMonth, startOfWeek, toField,
} from "./calendar";

// 2026-12-07 is a Monday.
const event = (data: Partial<ScheduleEvent> = {}): ScheduleEvent => ({
  id: "e", kind: "CLASS", title: "Tai chi", notes: "", location: "", masterId: null, masterName: null,
  startsOn: "2026-12-07", endsOn: "2026-12-07", startMinute: 540, endMinute: 600,
  everyWeeks: 0, weekdays: [], repeatUntil: null, skipped: [], people: 0, ...data,
});
const days = (data: Partial<ScheduleEvent>, from = "2026-12-01", to = "2026-12-31") =>
  occurrences([event(data)], from, to).map(({ day }) => day.slice(5));

describe("when things happen", () => {
  it("once, or on each day of a longer event, cut to the days asked for", () => {
    expect(days({})).toEqual(["12-07"]);
    expect(days({ endsOn: "2026-12-09", startMinute: null, endMinute: null })).toEqual(["12-07", "12-08", "12-09"]);
    expect(days({ endsOn: "2026-12-09", startMinute: null, endMinute: null }, "2026-12-09")).toEqual(["12-09"]);
    expect(days({}, "2026-12-08")).toEqual([]);
  });
  it("every week on the chosen days, until it stops, except days called off", () => {
    expect(days({ everyWeeks: 1, weekdays: [0, 2], repeatUntil: "2026-12-16", skipped: ["2026-12-09"] })).toEqual(["12-07", "12-14", "12-16"]);
  });
  it("every other week, counted from the week it began even when that day comes later", () => {
    expect(days({ startsOn: "2026-12-09", everyWeeks: 2, weekdays: [0, 2] })).toEqual(["12-09", "12-21", "12-23"]);
    expect(days({ everyWeeks: 2, weekdays: [0] }, "2027-01-01", "2027-01-31")).toEqual(["01-04", "01-18"]);
  });
  it("in order: all-day first, then by time", () => {
    const order = occurrences([event({ id: "b", startMinute: 600, endMinute: 660 }), event({ id: "a" }), event({ id: "c", startMinute: null, endMinute: null })], "2026-12-07", "2026-12-07");
    expect(order.map((item) => item.event.id)).toEqual(["c", "a", "b"]);
  });
});

it("lays overlapping events side by side, and gives others the full width", () => {
  const item = (id: string, startMinute: number, endMinute: number) => ({ event: event({ id, startMinute, endMinute }), day: "2026-12-07" });
  const placed = placeInColumns([item("a", 540, 660), item("b", 570, 600), item("c", 600, 630), item("d", 700, 760)]);
  expect(placed.map(({ item: { event: { id } }, column, of }) => [id, column, of])).toEqual([["a", 0, 2], ["b", 1, 2], ["c", 1, 2], ["d", 0, 1]]);
});

it("knows weeks and months, across year ends", () => {
  expect(startOfWeek("2027-01-01")).toBe("2026-12-28");
  expect(shiftMonth("2026-12-31", 1)).toBe("2027-01-01");
  const grid = monthGrid("2026-12-15");
  expect([grid[0], grid.at(-1), grid.length]).toEqual(["2026-11-30", "2027-01-03", 35]);
  expect([isDay("2026-02-30"), isDay("2026-02-28"), isDay("soon"), isDay(undefined)]).toEqual([false, true, false, false]);
});

it("says times and repeats in words", () => {
  expect([clock(0), clock(570), clock(720), clock(1410)]).toEqual(["12 am", "9:30 am", "12 pm", "11:30 pm"]);
  expect([toField(570), fromField("09:30"), fromField("")]).toEqual(["09:30", 570, null]);
  expect(repeats(event())).toBeNull();
  expect(repeats(event({ everyWeeks: 2, weekdays: [4, 0], repeatUntil: "2027-01-09" }))).toBe("Every 2 weeks on Monday and Friday, until January 9, 2027");
});
