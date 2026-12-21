import { EnvironmentId } from "@t3tools/contracts";
import type { SidebarProjectBarProps } from "@t3tools/plugin-sdk/web";
import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { render } from "../../test/render";
import { SidebarProjectBarSlot } from "../components/sidebar/SidebarProjectBarSlot";
import { PluginEnvironmentContext, pluginFeatures } from "./features";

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
