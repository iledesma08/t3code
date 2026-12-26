import appCss from "../../index.css?inline";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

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
  actions = {
    newThread: vi.fn(),
    copyPath: vi.fn(),
    setPinned: vi.fn(),
    settings: vi.fn(),
    move: vi.fn(),
  },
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
          onOpenProjectSettings={actions.settings}
          onOpenAddProject={vi.fn()}
          onNewThread={actions.newThread}
          onCopyPath={actions.copyPath}
          canPinProject={(project) => project.projectKey === "a"}
          onSetProjectPinned={actions.setPinned}
          canMoveProject={(key, target) => key !== target && target !== "c"}
          onMoveProject={actions.move}
          onFocus={vi.fn()}
        />
      </div>
    </SidebarProvider>,
  );
  return { screen, actions, [Symbol.asyncDispose]: () => screen[Symbol.asyncDispose]() };
}

describe("SidebarProjectBar", () => {
  it("shows compact ordered indicators and prioritizes failure over attention", async () => {
    await using bar = await renderBar(
      [group("a"), group("b")],
      [
        ...["waiting", "working", "done", "limited", "input"].map((name, index) =>
          thread("a", index, STATES[name]!),
        ),
        thread("a", 6, {
          snoozedAt: "2026-01-01T00:00:00.000Z",
          snoozedUntil: "2099-01-01T00:00:00.000Z",
        }),
        thread("b", 0, STATES.failed!),
        thread("b", 1, STATES.input!),
        thread("b", 2, { ...STATES.failed, settledOverride: "settled" }),
      ],
    );
    const a = bar.screen.getByRole("button", { name: /^a, / }).element();
    expect(a.getAttribute("aria-label")).toContain("Snoozed 1");
    expect(a.getAttribute("data-highlight")).toBe("attention");
    expect(
      [...a.querySelectorAll("[data-dot]")].map((dot) => dot.getAttribute("data-dot")),
    ).toEqual(["snoozed", "limited", "waiting", "working", "done"]);
    const b = bar.screen.getByRole("button", { name: /^b, / }).element();
    expect(b.getAttribute("data-highlight")).toBe("failed");
    const all = bar.screen.getByRole("button", { name: /^All projects, / }).element();
    expect(all.getAttribute("data-highlight")).toBe("failed");
  });

  it("glows for a thread back from snooze with nothing running", async () => {
    const woke = {
      snoozedAt: "2026-01-01T00:00:00.000Z",
      snoozedUntil: "2026-01-02T00:00:00.000Z",
    };
    await using bar = await renderBar(
      [group("a"), group("b")],
      [thread("a", 0, woke), thread("b", 0, { ...STATES.working, ...woke })],
    );
    const tile = (name: RegExp) => bar.screen.getByRole("button", { name }).element();
    expect(tile(/^a, /).getAttribute("data-highlight")).toBe("attention");
    expect(tile(/^a, /).querySelector("[data-dot]")).toBeNull();
    expect(tile(/^b, /).getAttribute("data-highlight")).toBeNull();
    expect(tile(/^b, /).querySelector("[data-dot]")!.getAttribute("data-dot")).toBe("working");
  });

  it("opens a menu with the counts and the project's actions on right click", async () => {
    const groups = [group("a"), group("b")];
    await using bar = await renderBar(groups, [thread("a", 0, STATES.done!)]);
    const choose = async (project: RegExp, item: string) => {
      await userEvent.click(bar.screen.getByRole("button", { name: project }), { button: "right" });
      await userEvent.click(page.getByRole("menuitem", { name: item }));
    };
    await userEvent.click(bar.screen.getByRole("button", { name: /^b/ }), { button: "right" });
    await expect
      .poll(() => page.getByRole("menu").element().textContent)
      .toBe("bNew threadCopy pathProject settings");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(bar.screen.getByRole("button", { name: /^a, / }), { button: "right" });
    await expect
      .poll(() => page.getByRole("menu").element().textContent)
      .toBe("aDone1New threadCopy pathPin projectProject settings");
    await userEvent.click(page.getByRole("menuitem", { name: "New thread" }));
    expect(bar.actions.newThread).toHaveBeenCalledExactlyOnceWith(groups[0]);
    await choose(/^a, /, "Copy path");
    expect(bar.actions.copyPath).toHaveBeenCalledExactlyOnceWith(groups[0]);
    await choose(/^a, /, "Pin project");
    expect(bar.actions.setPinned).toHaveBeenCalledExactlyOnceWith(groups[0], true);
    await choose(/^b/, "Project settings");
    expect(bar.actions.settings).toHaveBeenCalledExactlyOnceWith(groups[1]);
  });

  it("moves a project to the side of the one it is dropped on", async () => {
    await using bar = await renderBar([group("a"), group("b"), group("c")], []);
    const tile = (name: string) => bar.screen.getByRole("button", { name, exact: true });
    await userEvent.dragAndDrop(tile("a"), tile("b"), { targetPosition: { x: 30, y: 18 } });
    expect(bar.actions.move).toHaveBeenLastCalledWith("a", "b", "after");
    await userEvent.dragAndDrop(tile("b"), tile("a"), { targetPosition: { x: 6, y: 18 } });
    expect(bar.actions.move).toHaveBeenLastCalledWith("b", "a", "before");
    // A place it cannot go takes no drop.
    await userEvent.dragAndDrop(tile("a"), tile("c"));
    expect(bar.actions.move).toHaveBeenCalledTimes(2);
    await expect
      .poll(() => bar.screen.container.querySelector("[data-dragging], [data-drop]"))
      .toBeNull();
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
