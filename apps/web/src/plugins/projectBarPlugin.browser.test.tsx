import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { PluginStatus } from "@t3tools/contracts/plugins";
import * as Schema from "effect/Schema";
import type { SidebarProjectBarProps } from "@t3tools/plugin-sdk/web";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "../../test/render";
import { SidebarProjectBarSlot } from "../components/sidebar/SidebarProjectBarSlot";
import type { ComponentType } from "react";
import "../components/ProjectFavicon";
import "../components/sidebar/SidebarThreadHeader";
import { SidebarProvider } from "../components/ui/sidebar";
import { builtinRenderer, PluginEnvironmentContext, pluginFeatures } from "./features";
import { pluginUi } from "./ui";
import { createClientPluginRuntime } from "./PluginHost";
import { approvePlugin, revokePlugin } from "./trust";
import manifest from "../../../../plugins/local.project-bar/plugin.json";

const decodePluginStatus = Schema.decodeUnknownSync(PluginStatus);

it("renders a project bar contribution and forwards its actions", async () => {
  const environmentId = EnvironmentId.make("local");
  const select = vi.fn();
  const props: SidebarProjectBarProps = {
    tiles: [],
    allProjects: { selected: true, statuses: [] },
    labels: { projects: "Projects", allProjects: "All projects", addProject: "Add project" },
    onSelectProject: select,
    onOpenProjectSettings: vi.fn(),
    onOpenAddProject: vi.fn(),
  };
  const unregister = pluginFeatures.register(`${environmentId}:test-bar#1`, [
    {
      slot: "sidebar.project-bar",
      id: "default",
      load: () => (received: SidebarProjectBarProps) => (
        <button type="button" onClick={() => received.onSelectProject("a", { shiftKey: true })}>
          {received.labels.projects}
        </button>
      ),
    },
  ]);
  try {
    // This slot does not use routing.
    await using screen = await render(
      <PluginEnvironmentContext value={environmentId}>
        <SidebarProjectBarSlot {...props} />
      </PluginEnvironmentContext>,
      { router: false },
    );
    await userEvent.click(screen.getByRole("button", { name: "Projects" }));
    expect(select).toHaveBeenCalledExactlyOnceWith("a", { shiftKey: true });
  } finally {
    unregister();
  }
});

it("falls back to an empty slot when a contribution throws", async () => {
  const environmentId = EnvironmentId.make("local");
  const unregister = pluginFeatures.register(`${environmentId}:broken-bar#1`, [
    {
      slot: "sidebar.project-bar",
      id: "default",
      load: () => () => {
        throw new Error("boom");
      },
    },
  ]);
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    // This slot does not use routing.
    await using screen = await render(
      <PluginEnvironmentContext value={environmentId}>
        <SidebarProjectBarSlot
          tiles={[]}
          allProjects={{ selected: true, statuses: [] }}
          labels={{ projects: "Projects", allProjects: "All projects", addProject: "Add project" }}
          onSelectProject={() => {}}
          onOpenProjectSettings={() => {}}
          onOpenAddProject={() => {}}
        />
      </PluginEnvironmentContext>,
      { router: false },
    );
    expect(screen.container.textContent).toBe("");
  } finally {
    unregister();
    error.mockRestore();
  }
});

it.each([true, false])(
  "renders project tiles and forwards actions with builtins=%s",
  async (builtins) => {
    const modulePath = new URL("../../../../plugins/local.project-bar/web.tsx", import.meta.url)
      .pathname;
    const { default: plugin } = await import(/* @vite-ignore */ modulePath);
    const register = vi.fn();
    const style = vi.fn();
    plugin({
      features: () => (builtins ? pluginFeatures.snapshot().contributions : []),
      builtin: builtinRenderer,
      register,
      style,
    });
    expect(register).toHaveBeenCalledExactlyOnceWith([
      { slot: "sidebar.project-bar", component: expect.any(Function) },
    ]);
    const ProjectBar: ComponentType<SidebarProjectBarProps> =
      register.mock.calls[0]![0][0].component;
    const css = style.mock.calls[0]![0];
    expect(css).toContain(".t3-pb-strip");
    const select = vi.fn();
    const settings = vi.fn();
    const project = {
      environmentId: EnvironmentId.make("local"),
      workspaceRoot: "/a",
      title: "Alpha",
    };
    const props: SidebarProjectBarProps = {
      tiles: [
        {
          key: "a",
          name: "Alpha",
          project,
          selected: false,
          statuses: [{ kind: "failed", label: "Failed", count: 2 }],
        },
        { key: "b", name: "Beta", project, selected: true, statuses: [] },
      ],
      allProjects: { selected: false, statuses: [] },
      labels: { projects: "Projects", allProjects: "All projects", addProject: "Add project" },
      onSelectProject: select,
      onOpenProjectSettings: settings,
      onOpenAddProject: vi.fn(),
    };
    // The plugin does not use routing.
    const view = (input: SidebarProjectBarProps) => (
      <SidebarProvider>
        <style>{css}</style>
        <div style={{ width: 300 }}>
          <ProjectBar {...input} />
        </div>
      </SidebarProvider>
    );
    await using screen = await render(view({ ...props, tiles: props.tiles.slice(0, 1) }), {
      router: false,
    });
    await expect.element(screen.getByRole("group", { name: "Projects" })).not.toBeInTheDocument();
    await screen.rerender(view(props));
    expect(screen.container.querySelector(".t3-pb-fallback-icon") !== null).toBe(!builtins);
    await userEvent.click(screen.getByRole("button", { name: "All projects" }));
    expect(select).toHaveBeenCalledWith(null);
    const alpha = screen.getByRole("button", { name: "Alpha, Failed 2" });
    await userEvent.click(alpha);
    expect(select).toHaveBeenCalledWith("a", { shiftKey: false });
    alpha
      .element()
      .dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    expect(settings).toHaveBeenCalledWith("a");
    await userEvent.click(alpha, { modifiers: ["Shift"] });
    expect(select).toHaveBeenLastCalledWith("a", { shiftKey: true });
    await userEvent.click(screen.getByRole("button", { name: "Add project" }));
    expect(props.onOpenAddProject).toHaveBeenCalledOnce();
    const strip = screen.getByTestId("sidebar-project-bar-strip").element();
    const horizontal = new WheelEvent("wheel", { deltaX: 60, bubbles: true, cancelable: true });
    strip.dispatchEvent(horizontal);
    expect(horizontal.defaultPrevented).toBe(false);
    const fitting = new WheelEvent("wheel", { deltaY: 60, cancelable: true });
    strip.dispatchEvent(fitting);
    expect(fitting.defaultPrevented).toBe(false);
    const statuses = [
      { kind: "snoozed", label: "Snoozed", count: 1 },
      { kind: "limited", label: "Limited", count: 1 },
      { kind: "working", label: "Working", count: 3 },
      { kind: "done", label: "Done", count: 2 },
    ] as const;
    const tiles = Array.from({ length: 15 }, (_, i) => ({
      key: String(i),
      name: "Project " + i,
      project,
      selected: i === 14,
      statuses,
    }));
    await screen.rerender(view({ ...props, tiles: [props.tiles[0]!, ...tiles] }));
    expect(strip.scrollLeft).toBeGreaterThan(0);
    const selected = screen.getByRole("button", { name: /^Project 14,/ }).element();
    expect(selected.querySelectorAll("[data-dot]")).toHaveLength(4);
    expect(selected.getBoundingClientRect().right).toBeLessThanOrEqual(
      strip.getBoundingClientRect().right + 1,
    );
    strip.scrollLeft = 0;
    const wheel = new WheelEvent("wheel", { deltaY: 60, bubbles: true, cancelable: true });
    strip.dispatchEvent(wheel);
    expect(strip.scrollLeft).toBe(60);
    expect(wheel.defaultPrevented).toBe(true);
    expect(alpha.element().getAttribute("data-highlight")).toBe("failed");
    await userEvent.click(alpha);
    select.mockClear();
    await userEvent.keyboard("{Enter}");
    expect(select).toHaveBeenLastCalledWith("a", { shiftKey: false });
  },
);

it.each([true, false])("opens a project menu with host actions=%s", async (hostActions) => {
  const modulePath = new URL("../../../../plugins/local.project-bar/web.tsx", import.meta.url)
    .pathname;
  const { default: plugin } = await import(/* @vite-ignore */ modulePath);
  const register = vi.fn();
  plugin({ features: () => [], builtin: builtinRenderer, ui: pluginUi, register, style: vi.fn() });
  const ProjectBar: ComponentType<SidebarProjectBarProps> = register.mock.calls[0]![0][0].component;
  const project = {
    environmentId: EnvironmentId.make("local"),
    workspaceRoot: "/a",
    title: "Alpha",
  };
  const settings = vi.fn();
  const newThread = vi.fn();
  const setPinned = vi.fn();
  const move = vi.fn();
  // This slot does not use routing.
  await using screen = await render(
    <SidebarProvider>
      <ProjectBar
        tiles={["a", "b"].map((key) => ({
          key,
          name: key,
          project,
          selected: false,
          ...(hostActions ? { pinned: false } : {}),
          statuses: [{ kind: "done" as const, label: "Done", count: 2 }],
        }))}
        allProjects={{ selected: true, statuses: [] }}
        labels={{ projects: "Projects", allProjects: "All projects", addProject: "Add project" }}
        onSelectProject={() => {}}
        onOpenProjectSettings={settings}
        onOpenAddProject={() => {}}
        {...(hostActions
          ? {
              onNewThread: newThread,
              onSetProjectPinned: setPinned,
              canMoveProject: () => true,
              onMoveProject: move,
            }
          : {})}
      />
    </SidebarProvider>,
    { router: false },
  );
  const open = () =>
    userEvent.click(screen.getByRole("button", { name: "a, Done 2" }), { button: "right" });
  const items = () =>
    page
      .getByRole("menuitem")
      .elements()
      .map((item) => item.textContent);
  const tile = (key: string) => screen.getByRole("button", { name: `${key}, Done 2` });
  expect((tile("a").element() as HTMLElement).draggable).toBe(hostActions);
  if (hostActions) {
    await userEvent.dragAndDrop(tile("a"), tile("b"), { targetPosition: { x: 30, y: 18 } });
    expect(move).toHaveBeenCalledExactlyOnceWith("a", "b", "after");
  }
  await open();
  await expect
    .poll(items)
    .toEqual(
      hostActions
        ? ["New thread", "Copy path", "Pin project", "Project settings"]
        : ["Copy path", "Project settings"],
    );
  expect(page.getByRole("menu").element().textContent).toMatch(/^aDone2/);
  await userEvent.click(page.getByRole("menuitem", { name: "Project settings" }));
  expect(settings).toHaveBeenCalledExactlyOnceWith("a");
  if (!hostActions) return;
  await open();
  await userEvent.click(page.getByRole("menuitem", { name: "New thread" }));
  expect(newThread).toHaveBeenCalledExactlyOnceWith("a");
  await open();
  await userEvent.click(page.getByRole("menuitem", { name: "Pin project" }));
  expect(setPinned).toHaveBeenCalledExactlyOnceWith("a", true);
});

it("uses host components and scoped styles across plugin reactivation", async () => {
  const environmentId = EnvironmentId.make("host-backed");
  const origin = window.location.origin;
  const status = decodePluginStatus({
    manifest,
    source: "local",
    enabled: true,
    status: "active",
    revision: 1,
    contentSha256: "a".repeat(64),
    clientModuleUrl: new URL("../../../../plugins/local.project-bar/web.tsx", import.meta.url)
      .pathname,
  });
  const project = { environmentId, workspaceRoot: "/a", title: "Alpha" };
  const tile = {
    key: "a",
    name: "Alpha",
    project,
    selected: false,
    statuses: [{ kind: "failed", label: "Failed", count: 2 }],
  } as const;
  using stack = new DisposableStack();
  approvePlugin(environmentId, origin, status, "version");
  stack.defer(() => revokePlugin(environmentId, origin, status));
  const runtime = createClientPluginRuntime(environmentId, origin);
  stack.defer(() => runtime.dispose());
  // This slot does not use routing.
  await using screen = await render(
    <SidebarProvider>
      <PluginEnvironmentContext value={environmentId}>
        <div data-t3-plugin-environment={environmentId}>
          <SidebarProjectBarSlot
            tiles={[tile, { ...tile, key: "b", name: "Beta", statuses: [] }]}
            allProjects={{ selected: true, statuses: [] }}
            labels={{ projects: "Projects", allProjects: "All projects", addProject: "Add" }}
            onSelectProject={() => {}}
            onOpenProjectSettings={() => {}}
            onOpenAddProject={() => {}}
          />
        </div>
      </PluginEnvironmentContext>
    </SidebarProvider>,
    { router: false },
  );
  const bar = screen.getByRole("group", { name: "Projects" });
  const styles = () =>
    document.querySelectorAll(`style[data-t3-plugin="${environmentId}:${manifest.id}"]`);

  runtime.reconcile({ revision: 1, plugins: [status] });
  await expect.element(bar).toBeInTheDocument();
  expect(styles()).toHaveLength(1);
  expect(bar.element().querySelector(".t3-pb-fallback-icon")).toBeNull();

  await userEvent.hover(screen.getByRole("button", { name: "Alpha, Failed 2" }));
  const row = page.getByText(/^Failed2$/);
  await expect.element(row).toBeVisible();
  // The popup portals outside the plugin's style scope.
  expect(getComputedStyle(row.element()).display).toBe("flex");
  expect(row.element().firstElementChild!.getBoundingClientRect().width).toBeGreaterThan(0);

  runtime.reconcile({ revision: 2, plugins: [{ ...status, enabled: false, status: "disabled" }] });
  await expect.element(bar).not.toBeInTheDocument();
  expect(styles()).toHaveLength(0);

  runtime.reconcile({ revision: 3, plugins: [{ ...status, revision: 3 }] });
  await expect.element(bar).toBeInTheDocument();
  expect(styles()).toHaveLength(1);
});
