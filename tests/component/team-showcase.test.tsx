import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { TeamShowcase } from "@/components/team-showcase";

const person = (name: string) => ({
  id: name, name, role: `${name} role`, position: "Professor", bio: `${name} bio`,
  background: "Trained", focus: "Balance", initials: "", photoUrl: null,
});
const team = ["Ann", "Bob", "Cy"].map(person);
const shown = () => screen.getByRole("heading", { level: 3 }).textContent;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("shows whoever is pointed at or focused, one at a time", () => {
  render(<TeamShowcase team={team} />);
  expect(shown()).toBe("Ann");
  fireEvent.mouseEnter(screen.getByRole("button", { name: "Bob" }));
  expect(shown()).toBe("Bob");
  fireEvent.focus(screen.getByRole("button", { name: "Cy" }));
  expect(shown()).toBe("Cy");
});

it("advances by itself, waits while pointed at, and stops after a choice", () => {
  render(<TeamShowcase team={team} />);
  act(() => void vi.advanceTimersByTime(12_000));
  expect(shown()).toBe("Bob");

  const stage = screen.getByRole("group", { name: "Our team" });
  fireEvent.mouseEnter(stage);
  act(() => void vi.advanceTimersByTime(60_000));
  expect(shown()).toBe("Bob");
  fireEvent.mouseLeave(stage);

  fireEvent.click(screen.getByRole("button", { name: "Next person" }));
  fireEvent.click(screen.getByRole("button", { name: "Next person" }));
  act(() => void vi.advanceTimersByTime(60_000));
  expect(shown()).toBe("Ann");
  expect(screen.getByRole("button", { name: "Play slide show" })).toBeTruthy();
});
