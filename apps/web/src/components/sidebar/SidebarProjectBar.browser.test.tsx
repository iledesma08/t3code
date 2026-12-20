import appCss from "../../index.css?inline";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { makeThreadFixture } from "../../test-fixtures";
import { SidebarProvider } from "../ui/sidebar";
import { SidebarProjectBar } from "./SidebarProjectBar";

const environmentId = EnvironmentId.make("local");

function group(id: string, displayName = id): SidebarProjectSnapshot {
  const project = {
    id: ProjectId.make(id),
    environmentId,
    title: displayName,
    workspaceRoot: `/projects/${id}`,
    repositoryIdentity: null,
    defaultModelSelection: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    scripts: [],
  };
  return {
    ...project,
    projectKey: id,
    displayName,
    groupedProjectCount: 1,
    environmentPresence: "local-only",
    allRemoteMembersAreDesktopLocal: false,
    allRemoteMembersAreWsl: false,
    memberProjects: [{ ...project, physicalProjectKey: id, environmentLabel: "Laptop" }],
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
  } as EnvironmentThreadShell;
}

const runtime = (status: string, lastErrorClass?: string) =>
  ({ status, lastErrorClass }) as unknown as EnvironmentThreadShell["runtime"];

const STATES: Record<string, Partial<EnvironmentThreadShell>> = {
  input: { hasPendingUserInput: true },
  action: {
    hasPendingUserInput: true,
    pendingBackgroundTasks: [
      { needsUserAction: true },
    ] as unknown as EnvironmentThreadShell["pendingBackgroundTasks"],
  },
  approval: { hasPendingApprovals: true },
  request: { pendingGuestMessageCount: 1 },
  failed: { runtime: runtime("failed") },
  limited: { runtime: runtime("failed", "usage_limit") },
  working: { runtime: runtime("running") },
  waiting: { runtime: runtime("idle") },
  done: {
    runtime: null,
    latestRun: {
      status: "completed",
      completedAt: "2026-01-02T00:00:00.000Z",
    } as unknown as EnvironmentThreadShell["latestRun"],
    lastVisitedAt: "2026-01-01T00:00:00.000Z",
  },
};

async function renderBar(
  scopeGroups: readonly SidebarProjectSnapshot[],
  threads: readonly EnvironmentThreadShell[],
) {
  const screen = await render(
    <SidebarProvider>
      <style>{appCss}</style>
      <div className="w-64">
        <SidebarProjectBar
          scopeGroups={scopeGroups}
          threads={threads}
          delegatedUnderParent={new Set()}
          projectScopeKeys={[]}
          onSetProjectScopeKeys={vi.fn()}
          onToggleProjectScopeKey={vi.fn()}
          onOpenProjectSettings={vi.fn()}
          onOpenAddProject={vi.fn()}
          onFocus={vi.fn()}
        />
      </div>
    </SidebarProvider>,
  );
  const dot = (name: RegExp) =>
    screen.getByRole("button", { name }).element().querySelector<HTMLElement>("[data-status]");
  return { screen, dot, [Symbol.asyncDispose]: () => screen[Symbol.asyncDispose]() };
}

describe("SidebarProjectBar", () => {
  it("shows a dot for every thread state, and none for idle or parked threads", async () => {
    const names = Object.keys(STATES);
    await using bar = await renderBar(
      [...names, "idle", "settled"].map((name) => group(name)),
      [
        ...names.map((name) => thread(name, 0, STATES[name]!)),
        thread("idle", 0, { runtime: null }),
        thread("settled", 0, { ...STATES.failed, settledOverride: "settled" }),
      ],
    );
    const colors = Object.fromEntries(
      names.map((name) => {
        const dot = bar.dot(new RegExp(`^${name}, `));
        expect(dot, name).not.toBeNull();
        return [name, getComputedStyle(dot!).backgroundColor];
      }),
    );
    expect(colors.action).toBe(colors.input);
    expect(colors.limited).toBe(colors.approval);
    // input, approval, request, failed, working, waiting, done
    expect(new Set(Object.values(colors)).size).toBe(7);
    expect(bar.dot(/^idle$/)).toBeNull();
    expect(bar.dot(/^settled$/)).toBeNull();
  });

  it("shows the most urgent state, and counts threads without a tile under All projects", async () => {
    await using bar = await renderBar(
      [group("a"), group("b")],
      [
        thread("a", 0, STATES.done!),
        thread("a", 1, STATES.working!),
        thread("archived-project", 0, STATES.input!),
      ],
    );
    expect(bar.dot(/^a, Working 1, Done 1$/)?.dataset.status).toBe("working");
    expect(bar.dot(/^All projects, Input 1, Working 1, Done 1$/)?.dataset.status).toBe("input");
  });

  it("tells projects with the same name apart", async () => {
    await using bar = await renderBar([group("one", "api"), group("two", "api")], []);
    await expect
      .element(bar.screen.getByRole("button", { name: "api · /projects/two" }))
      .toBeVisible();
  });

  it("turns a vertical wheel into sideways scrolling only when the projects overflow", async () => {
    const wheel = (strip: Element) => {
      const event = new WheelEvent("wheel", { deltaY: 60, bubbles: true, cancelable: true });
      strip.dispatchEvent(event);
      return { left: strip.scrollLeft, prevented: event.defaultPrevented };
    };
    {
      await using bar = await renderBar([group("a"), group("b")], []);
      const strip = bar.screen.getByTestId("sidebar-project-bar-strip").element();
      expect(wheel(strip)).toEqual({ left: 0, prevented: false });
    }
    await using bar = await renderBar(
      Array.from({ length: 20 }, (_, index) => group(`p${index}`)),
      [],
    );
    const strip = bar.screen.getByTestId("sidebar-project-bar-strip").element();
    expect(wheel(strip)).toEqual({ left: 60, prevented: true });
  });
});
