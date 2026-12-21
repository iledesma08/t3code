import { MAX_CUSTOM_USAGE_WINDOW_MS } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  customUsageBoundsError,
  lastCustomChartDay,
  localDay,
  makeCustomUsageWindow,
  recentUsageSessions,
} from "./usageCustomWindow.logic";

describe("usageCustomWindow", () => {
  it("uses hour resolution at or under 24 hours and boundedDay above 24 hours", () => {
    const start = new Date(2026, 10, 10, 9, 15);
    const exact24h = new Date(start.getTime() + 24 * 60 * 60 * 1_000);
    const over24h = new Date(exact24h.getTime() + 60 * 1_000);

    const hourly = makeCustomUsageWindow({
      sinceTime: start.toISOString(),
      untilTime: exact24h.toISOString(),
    });
    expect(hourly.resolution).toBe("hour");
    expect(hourly.sinceTime).toBe(start.toISOString());
    expect(hourly.untilTime).toBe(exact24h.toISOString());
    expect(hourly.sinceDay).toBe(localDay(start));
    expect(hourly.untilDay).toBe(localDay(exact24h));
    expect(hourly.timeZone.length).toBeGreaterThan(0);

    const bounded = makeCustomUsageWindow({
      sinceTime: start.toISOString(),
      untilTime: over24h.toISOString(),
    });
    expect(bounded.resolution).toBe("boundedDay");
    expect(bounded.sinceTime).toBe(start.toISOString());
    expect(bounded.untilTime).toBe(over24h.toISOString());
    expect(bounded.sinceDay).toBe(localDay(start));
    expect(bounded.untilDay).toBe(localDay(over24h));
  });

  it("validates invalid, future, inverted, and over-limit bounds", () => {
    const now = Date.UTC(2026, 10, 15, 12, 0);
    const exactLimitStart = new Date(now - MAX_CUSTOM_USAGE_WINDOW_MS).toISOString();
    const overLimitStart = new Date(now - MAX_CUSTOM_USAGE_WINDOW_MS - 1).toISOString();
    const nowIso = new Date(now).toISOString();

    expect(customUsageBoundsError({ sinceTime: "not-a-date", untilTime: nowIso }, now)).toBe(
      "invalidTime",
    );
    expect(
      customUsageBoundsError(
        { sinceTime: exactLimitStart, untilTime: new Date(now + 1).toISOString() },
        now,
      ),
    ).toBe("future");
    expect(customUsageBoundsError({ sinceTime: nowIso, untilTime: nowIso }, now)).toBe("order");
    expect(customUsageBoundsError({ sinceTime: overLimitStart, untilTime: nowIso }, now)).toBe(
      "duration",
    );
    expect(
      customUsageBoundsError({ sinceTime: exactLimitStart, untilTime: nowIso }, now),
    ).toBeNull();
  });

  it("plots the last local day before an end at midnight", () => {
    expect(lastCustomChartDay(new Date(2026, 10, 6).toISOString())).toBe("2026-11-05");
    expect(lastCustomChartDay(new Date(2026, 10, 6, 0, 1).toISOString())).toBe("2026-11-06");
  });
});

it("selects recent user sessions, rounding their bounds and respecting environments", () => {
  const now = Date.parse("2026-11-15T12:30:30Z");
  const thread = (id: string, end: string | null, extra = {}) => ({
    id,
    title: id,
    environmentId: "env",
    projectId: "project",
    archivedAt: null,
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: id },
    delegatedFrom: null,
    createdAt: "2026-11-15T10:00:59Z",
    latestRun: { startedAt: "2026-11-15T10:01:00Z", completedAt: end },
    runtime: null,
    ...extra,
  });
  const threads = [
    ...[1, 2, 3, 4, 5, 6].map((i) => thread(String(i), `2026-11-15T11:0${i}:01Z`)),
    thread("running", null),
    thread("child", null, { delegatedFrom: {} }),
    thread("side", null, { lineage: { relationshipToParent: "fork", sideChat: true } }),
    thread("subagent", null, { lineage: { relationshipToParent: "subagent" } }),
    thread("never", null, { latestRun: null }),
    thread("queued", null, { latestRun: { startedAt: null, completedAt: null } }),
    thread("long", null, { createdAt: "2026-01-01T00:00:00Z" }),
    thread("other", null, { environmentId: "other" }),
  ];
  const result = recentUsageSessions(threads as never, new Set(["env"]) as never, new Set(), now);
  expect(result.map((session) => session.title)).toEqual(["running", "6", "5", "4", "3"]);
  expect(result[0]?.bounds).toEqual({
    sinceTime: "2026-11-15T10:00:00.000Z",
    untilTime: "2026-11-15T12:30:30.000Z",
  });
  expect(result[1]?.bounds.untilTime).toBe("2026-11-15T11:07:00.000Z");
});

it("orders sessions by their exact end and keeps a moved source whose continuation is unselected", () => {
  const now = Date.parse("2026-11-15T12:30:30Z");
  const thread = (id: string, environmentId: string, completedAt: string, extra = {}) => ({
    id,
    title: id,
    environmentId,
    projectId: "project",
    archivedAt: null,
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: id },
    delegatedFrom: null,
    createdAt: "2026-11-15T10:00:00Z",
    latestRun: { startedAt: completedAt, completedAt },
    runtime: null,
    ...extra,
  });
  const threads = [
    thread("earlier", "env", "2026-11-15T11:00:05Z"),
    thread("later", "env", "2026-11-15T11:00:50Z"),
    thread("moved", "env", "2026-11-15T10:30:00Z", {
      handoff: { state: "departed", environmentId: "other", threadId: "continued" },
    }),
    thread("continued", "other", "2026-11-15T12:00:00Z"),
  ];
  const titles = (environments: ReadonlySet<string> | null) =>
    recentUsageSessions(threads as never, environments as never, new Set(), now).map(
      (session) => session.title,
    );
  expect(titles(new Set(["env"]))).toEqual(["later", "earlier", "moved"]);
  expect(titles(null)).toEqual(["continued", "later", "earlier"]);
});
