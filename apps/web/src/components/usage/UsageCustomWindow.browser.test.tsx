import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { useState } from "react";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { __setClientSettingsForTests } from "~/hooks/useSettings";
import { render } from "../../../test/render";
import * as entities from "../../state/entities";
import { UsageCustomWindow } from "./UsageCustomWindow";

// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- supply thread shells to exercise selection in the popover.
vi.mock("../../state/entities", { spy: true });

function Example() {
  const [bounds, setBounds] = useState<{ sinceTime: string; untilTime: string }>();
  return (
    <>
      <UsageCustomWindow bounds={bounds} onSave={setBounds} />
      <output>{bounds ? `${bounds.sinceTime} to ${bounds.untilTime}` : "No custom window"}</output>
    </>
  );
}

it("saves a same-day range from the real calendar and discards edits on cancel", async () => {
  vi.setSystemTime(new Date(2026, 10, 15, 12));
  try {
    await using screen = await render(<Example />);
    const trigger = screen.getByRole("button", { name: "Custom" });
    await trigger.click();
    const save = screen.getByRole("button", { name: "Save", exact: true });
    await expect.element(save).toBeDisabled();

    const day = screen.getByRole("button", { name: /November 14, 2026/ });
    await day.click();
    await screen.getByRole("button", { name: /November 14, 2026/ }).click();
    const start = screen.getByLabelText("Start time");
    const end = screen.getByLabelText("End time");
    await expect.element(start).toHaveValue("12:00 AM");
    await expect.element(end).toHaveValue("12:00 AM");
    await expect.element(end).toHaveFocus();
    await expect.element(save).toBeDisabled();

    await end.fill("08:45");
    // The click that leaves the field also saves the time typed in it.
    await save.click({ force: true });
    await expect.element(trigger).toHaveAttribute("aria-pressed", "true");
    const saved = `${new Date(2026, 10, 14).toISOString()} to ${new Date(
      2026,
      10,
      14,
      8,
      45,
    ).toISOString()}`;
    await expect.element(screen.getByRole("status").filter({ hasText: saved })).toBeVisible();

    await trigger.click();
    await expect.element(end).toHaveValue("08:45 AM");
    await screen.getByRole("button", { name: "Choose time" }).last().click();
    await screen.getByRole("slider", { name: "Hour" }).click();
    await userEvent.keyboard("{Escape}");
    await expect.element(screen.getByRole("slider")).not.toBeInTheDocument();
    await end.fill("09:15");
    await screen.getByRole("button", { name: "Cancel" }).click();
    await expect.element(screen.getByRole("status").filter({ hasText: saved })).toBeVisible();
  } finally {
    vi.useRealTimers();
  }
});

it("drops unreadable text with the end it belonged to, and saves a corrected time on one click", async () => {
  __setClientSettingsForTests({ ...DEFAULT_CLIENT_SETTINGS, timestampFormat: "24-hour" });
  vi.setSystemTime(new Date(2026, 10, 15, 12));
  const { innerWidth, innerHeight } = window;
  try {
    await using screen = await render(<Example />);
    const trigger = screen.getByRole("button", { name: "Custom" });
    const day = (date: number) =>
      screen.getByRole("button", { name: new RegExp(`November ${date}, 2026`) });
    const end = screen.getByLabelText("End time");
    await trigger.click();
    await day(10).click();
    await day(11).click();
    await end.fill("unreadable");
    await screen.getByRole("button", { name: /^Start date/ }).click();
    await expect.element(end).toHaveValue("unreadable");
    await day(14).click();
    await day(15).click();
    await expect.element(end).toHaveValue("00:00");
    await expect.element(end).not.toHaveAttribute("aria-invalid", "true");

    const save = screen.getByRole("button", { name: "Save", exact: true });
    // Narrow enough that the error takes more lines than the hint, which moves the footer.
    await page.viewport(280, 900);
    await end.fill("18:00");
    await save.click({ force: true });
    await expect
      .element(screen.getByRole("status").filter({ hasText: "Dates and times must be" }))
      .toBeVisible();
    await end.fill("08:00");
    await save.click({ force: true });
    await expect.element(trigger).toHaveAttribute("aria-pressed", "true");
  } finally {
    await page.viewport(innerWidth, innerHeight);
    vi.useRealTimers();
  }
});

it("opens on the last window and saves it unchanged, seconds included", async () => {
  __setClientSettingsForTests({ ...DEFAULT_CLIENT_SETTINGS, timestampFormat: "24-hour" });
  const recent = {
    sinceTime: new Date(2026, 10, 10, 9, 0, 12).toISOString(),
    untilTime: new Date(2026, 10, 10, 9, 0, 47).toISOString(),
  };
  const save = vi.fn();
  await using screen = await render(
    <UsageCustomWindow bounds={undefined} lastBounds={recent} onSave={save} />,
  );
  await screen.getByRole("button", { name: "Custom" }).click();
  await expect.element(screen.getByLabelText("Start time")).toHaveValue("09:00");
  await screen.getByRole("button", { name: "Save", exact: true }).click();
  expect(save).toHaveBeenCalledWith(recent);
});

it("accepts Now for today's end time", async () => {
  __setClientSettingsForTests({ ...DEFAULT_CLIENT_SETTINGS, timestampFormat: "24-hour" });
  vi.setSystemTime(new Date(2026, 10, 15, 12, 30));
  try {
    await using screen = await render(<Example />);
    await screen.getByRole("button", { name: "Custom" }).click();
    await screen.getByRole("button", { name: /November 14, 2026/ }).click();
    await screen.getByRole("button", { name: /November 15, 2026/ }).click();
    await screen.getByRole("button", { name: "Choose time" }).last().click();
    await screen.getByRole("button", { name: "Now", exact: true }).click();
    await expect.element(screen.getByLabelText("End time")).toHaveValue("12:30");
    await screen.getByRole("button", { name: "Set", exact: true }).click();
    await screen.getByRole("button", { name: "Save", exact: true }).click();
    await expect
      .element(screen.getByRole("button", { name: "Custom" }))
      .toHaveAttribute("aria-pressed", "true");
  } finally {
    vi.useRealTimers();
  }
});

it("applies a recent session window and closes", async () => {
  __setClientSettingsForTests({ ...DEFAULT_CLIENT_SETTINGS, timestampFormat: "24-hour" });
  const createdAt = new Date(2026, 10, 10, 9, 15, 40).toISOString();
  const completedAt = new Date(2026, 10, 10, 10, 20, 20).toISOString();
  using _shells = vi.spyOn(entities, "useQuietThreadShells").mockReturnValue([
    {
      id: "session",
      title: "My session",
      environmentId: "env",
      projectId: "project",
      archivedAt: null,
      lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: "session" },
      delegatedFrom: null,
      createdAt,
      latestRun: { startedAt: createdAt, completedAt },
      runtime: null,
    },
  ] as unknown as ReturnType<typeof entities.useQuietThreadShells>);
  using _delegated = vi.spyOn(entities, "useDelegatedUnderParent").mockReturnValue(new Set());
  const save = vi.fn();
  await using screen = await render(<UsageCustomWindow bounds={undefined} onSave={save} />);
  await screen.getByRole("button", { name: "Custom" }).click();
  await screen.getByRole("button", { name: /My session/ }).click();
  expect(save).toHaveBeenCalledWith({
    sinceTime: new Date(2026, 10, 10, 9, 15).toISOString(),
    untilTime: new Date(2026, 10, 10, 10, 21).toISOString(),
  });
  await expect
    .element(screen.getByRole("button", { name: "Save", exact: true }))
    .not.toBeInTheDocument();
});
