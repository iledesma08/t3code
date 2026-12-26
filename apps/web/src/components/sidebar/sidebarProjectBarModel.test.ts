import { EnvironmentId, ProjectId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
  ThreadRunSummary,
  ThreadRuntimeSummary,
} from "@t3tools/client-runtime/state/models";
import { describe, expect, it, vi } from "vite-plus/test";

import { makeThreadFixture } from "../../test-fixtures";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { buildSidebarProjectBarProps, resolveProjectMove } from "./sidebarProjectBarModel";

const environmentId = EnvironmentId.make("local");

function group(
  id: string,
  displayName = id,
  environmentLabel: string | null = "Laptop",
): SidebarProjectSnapshot {
  const project: EnvironmentProject = {
    id: ProjectId.make(id),
    environmentId,
    title: displayName,
    workspaceRoot: `/projects/${id}`,
    repositoryIdentity: null,
    defaultModelSelection: null,
    scripts: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  return {
    ...project,
    projectKey: id,
    displayName,
    groupedProjectCount: 1,
    environmentPresence: "local-only",
    allRemoteMembersAreDesktopLocal: false,
    allRemoteMembersAreWsl: false,
    memberProjects: [{ ...project, physicalProjectKey: id, environmentLabel }],
    memberProjectRefs: [{ environmentId, projectId: project.id }],
    remoteEnvironmentLabels: [],
    pinned: false,
    archived: false,
  };
}

function thread(
  projectId: string,
  index: number,
  state: Partial<EnvironmentThreadShell>,
): EnvironmentThreadShell {
  return {
    ...makeThreadFixture({
      id: ThreadId.make(`${projectId}-${index}`),
      environmentId,
      projectId: ProjectId.make(projectId),
    }),
    ...state,
  };
}

function runtime(
  status: ThreadRuntimeSummary["status"],
  lastErrorClass?: NonNullable<ThreadRuntimeSummary["lastErrorClass"]>,
): ThreadRuntimeSummary {
  return {
    status,
    activeRunId: null,
    providerInstanceId: ProviderInstanceId.make("codex"),
    providerName: "Codex",
    lastError: null,
    ...(lastErrorClass === undefined ? {} : { lastErrorClass }),
    updatedAt: "2026-12-20T00:00:00.000Z",
  };
}

function completedRun(id: string, completedAt: string): ThreadRunSummary {
  return {
    runId: RunId.make(id),
    status: "completed",
    requestedAt: null,
    startedAt: null,
    completedAt,
    assistantMessageId: null,
  };
}

function makeInput(overrides: Partial<Parameters<typeof buildSidebarProjectBarProps>[0]> = {}) {
  return {
    scopeGroups: [] as SidebarProjectSnapshot[],
    threads: [] as EnvironmentThreadShell[],
    delegatedUnderParent: new Set<string>(),
    projectScopeKeys: [] as string[],
    localLastVisitedAtById: {} as Record<string, string>,
    now: "2026-12-20T12:00:00.000Z",
    gt: ((first: unknown, ...rest: unknown[]) => {
      const interpolate = (strings: TemplateStringsArray, values: unknown[]) =>
        strings.reduce(
          (acc, part, index) =>
            acc + part + (index < values.length ? String(values[index] ?? "") : ""),
          "",
        );
      if (Array.isArray(first)) return interpolate(first as unknown as TemplateStringsArray, rest);
      if (typeof first === "string") {
        const vars = (rest[0] ?? {}) as Record<string, unknown>;
        return first.replace(/\{(\w+)\}/gu, (_match, key: string) => String(vars[key] ?? ""));
      }
      return (strings: TemplateStringsArray, ...values: unknown[]) => interpolate(strings, values);
    }) as never,
    snoozedLabel: "Snoozed",
    labels: { projects: "Projects", allProjects: "All projects", addProject: "Add project" },
    onSelectProject: vi.fn(),
    onOpenProjectSettings: vi.fn(),
    onOpenAddProject: vi.fn(),
    ...overrides,
  };
}

describe("buildSidebarProjectBarProps", () => {
  it("counts statuses per project, includes archived-project threads under All projects, and skips settled threads", () => {
    const props = buildSidebarProjectBarProps(
      makeInput({
        scopeGroups: [group("a"), group("b")],
        projectScopeKeys: ["a"],
        threads: [
          thread("a", 0, { runtime: runtime("running") }),
          thread("a", 1, {
            runtime: null,
            latestRun: completedRun("a-1", "2026-12-20T10:00:00.000Z"),
            lastVisitedAt: "2026-12-20T09:00:00.000Z",
          }),
          thread("a", 2, { runtime: runtime("failed") }),
          thread("archived-project", 0, { runtime: runtime("failed") }),
          thread("b", 0, { runtime: runtime("failed"), settledOverride: "settled" }),
        ],
      }),
    );
    expect(props.tiles[0]?.name).toBe("a");
    expect(props.tiles[0]?.selected).toBe(true);
    expect(props.tiles[1]?.selected).toBe(false);
    expect(props.tiles[0]?.statuses).toEqual([
      { kind: "failed", label: "Failed", count: 1 },
      { kind: "working", label: "Working", count: 1 },
      { kind: "done", label: "Done", count: 1 },
    ]);
    expect(props.tiles[1]?.statuses).toEqual([]);
    expect(props.allProjects.selected).toBe(false);
    expect(props.allProjects.statuses).toEqual([
      { kind: "failed", label: "Failed", count: 2 },
      { kind: "working", label: "Working", count: 1 },
      { kind: "done", label: "Done", count: 1 },
    ]);
  });

  it("compares machines independently of member order and distinguishes shared paths", () => {
    const a = group("one", "api", "Laptop");
    const b = group("two", "api", "Desktop");
    const members = [...a.memberProjects, ...b.memberProjects];
    const groups = [
      { ...a, memberProjects: members },
      { ...b, memberProjects: members.toReversed() },
    ];
    const names = (scopeGroups: SidebarProjectSnapshot[]) =>
      buildSidebarProjectBarProps(makeInput({ scopeGroups })).tiles.map((tile) => tile.name);
    expect(names(groups)).toEqual(["api · /projects/one", "api · /projects/two"]);
    const shared = groups.map((group) => ({ ...group, workspaceRoot: "/same" }));
    const labels = names([...shared, group("three", "api · /same (1)")]);
    expect(new Set(labels).size).toBe(3);
    expect(labels[2]).toBe("api · /same (1)");
  });

  it("counts a snoozed thread as Snoozed", () => {
    const props = buildSidebarProjectBarProps(
      makeInput({
        scopeGroups: [group("a"), group("b")],
        threads: [
          thread("a", 0, {
            runtime: null,
            snoozedUntil: "2026-12-21T12:00:00.000Z",
          }),
        ],
      }),
    );
    expect(props.tiles[0]?.statuses).toEqual([{ kind: "snoozed", label: "Snoozed", count: 1 }]);
  });

  it("tells namesake projects apart by machine or workspace root, and passes callbacks through", () => {
    const distinctMachinesInput = makeInput({
      scopeGroups: [group("one", "api", "Laptop"), group("two", "api", "Desktop")],
    });
    const distinctMachines = buildSidebarProjectBarProps(distinctMachinesInput);
    expect(distinctMachines.tiles.map((tile) => tile.name)).toEqual([
      "api · Laptop",
      "api · Desktop",
    ]);

    const sameMachine = buildSidebarProjectBarProps(
      makeInput({
        scopeGroups: [group("one", "api", "Laptop"), group("two", "api", "Laptop")],
      }),
    );
    expect(sameMachine.tiles.map((tile) => tile.name)).toEqual([
      "api · /projects/one",
      "api · /projects/two",
    ]);

    distinctMachines.onSelectProject("one", { shiftKey: true });
    distinctMachines.onOpenProjectSettings("two");
    distinctMachines.onOpenAddProject();
    expect(distinctMachinesInput.onSelectProject).toHaveBeenCalledWith("one", { shiftKey: true });
    expect(distinctMachinesInput.onOpenProjectSettings).toHaveBeenCalledWith("two");
    expect(distinctMachinesInput.onOpenAddProject).toHaveBeenCalledOnce();
  });

  it.each([
    ["a", "c", "after", "bca"],
    ["a", "c", "before", "bac"],
    ["c", "a", "before", "cab"],
    ["c", "a", "after", "acb"],
    ["a", "b", "before", null],
    ["b", "a", "after", null],
    ["a", "a", "after", null],
    ["a", "gone", "after", null],
  ] as const)("moves %s next to %s, %s", (key, target, side, expected) => {
    const groups = ["a", "b", "c"].map((projectKey) => ({ projectKey }));
    const move = resolveProjectMove(groups, key, target, side);
    const order =
      move &&
      groups
        .toSpliced(move.from, 1)
        .toSpliced(move.to, 0, groups[move.from]!)
        .map((group) => group.projectKey)
        .join("");
    expect(order).toBe(expected);
  });
});
