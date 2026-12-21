import { expect, it } from "vite-plus/test";
import { readUsagePagePreferences, saveUsagePagePreferences } from "./usagePagePreferences";

it("seeds old custom data, preserves it with a preset, and drops invalid memory", () => {
  const bounds = { sinceTime: "2025-01-01T00:00:00.000Z", untilTime: "2025-01-01T01:00:00.000Z" };
  const now = Date.parse("2025-02-01T00:00:00Z");
  saveUsagePagePreferences({ metric: "cost", windowDays: 7, customWindow: bounds });
  expect(readUsagePagePreferences(now).lastCustomWindow).toEqual(bounds);
  saveUsagePagePreferences({ metric: "cost", windowDays: 7, lastCustomWindow: bounds });
  expect(readUsagePagePreferences(now).lastCustomWindow).toEqual(bounds);
  saveUsagePagePreferences({
    metric: "cost",
    windowDays: 7,
    lastCustomWindow: { sinceTime: "invalid", untilTime: "invalid" },
  });
  expect(readUsagePagePreferences(now).lastCustomWindow).toBeUndefined();
});
