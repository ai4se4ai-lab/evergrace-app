import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";

import { SetupDialog } from "@/components/setup-dialog";

const notice = { title: "Not set up", message: "Ask staff." };

it("opens for each notice, closes, and opens again when asked again", async () => {
  const { rerender } = render(<SetupDialog notice={null} />);
  expect(screen.queryByRole("alertdialog")).toBeNull();

  rerender(<SetupDialog notice={notice} />);
  expect(screen.getByRole("alertdialog", { name: "Not set up" }).textContent).toContain("Ask staff.");
  await userEvent.click(screen.getByRole("button", { name: "OK" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();

  rerender(<SetupDialog notice={{ ...notice, settings: ["SMTP_HOST"] }} />);
  expect(screen.getByRole("alertdialog").textContent).toContain("SMTP_HOST");
});
