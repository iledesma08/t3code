import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { PluginStatus } from "@t3tools/contracts/plugins";
import * as Schema from "effect/Schema";
import type { ThreadDetailsOpenInProps } from "@t3tools/plugin-sdk/web";
import type { ComponentType } from "react";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../test/render";
import { ThreadDetailsOpenInSlot } from "../components/chat/ThreadDetailsOpenInSlot";
import { PluginEnvironmentContext } from "./features";
import { createClientPluginRuntime } from "./PluginHost";
import { approvePlugin, revokePlugin } from "./trust";
import manifest from "../../../../plugins/local.open-in-github/plugin.json";

const decodePluginStatus = Schema.decodeUnknownSync(PluginStatus);

const Icon = () => <svg aria-hidden="true" data-testid="provider-icon" />;

const props: ThreadDetailsOpenInProps = {
  environmentId: EnvironmentId.make("local"),
  repository: { url: "https://github.com/PingDotGG/T3Code", label: "Open in GitHub", Icon },
};

it("renders the repository link natively without the plugin installed", async () => {
  await using screen = await render(
    <PluginEnvironmentContext value={props.environmentId}>
      <ThreadDetailsOpenInSlot {...props} />
    </PluginEnvironmentContext>,
    { router: false },
  );
  const link = screen.getByRole("link", { name: "Open in GitHub" }).element() as HTMLAnchorElement;
  expect(link.href).toBe("https://github.com/PingDotGG/T3Code");
  expect(link.target).toBe("_blank");
  expect(screen.getByTestId("provider-icon")).toBeTruthy();

  await screen.rerender(
    <PluginEnvironmentContext value={props.environmentId}>
      <ThreadDetailsOpenInSlot {...props} repository={null} />
    </PluginEnvironmentContext>,
  );
  expect(screen.container.textContent).toBe("");
});

it("renders the repository link through the plugin component", async () => {
  const modulePath = new URL("../../../../plugins/local.open-in-github/web.tsx", import.meta.url)
    .pathname;
  const { default: plugin } = await import(/* @vite-ignore */ modulePath);
  const register = vi.fn();
  const style = vi.fn();
  plugin({ register, style } as never);
  expect(register).toHaveBeenCalledExactlyOnceWith([
    { slot: "thread-details.open-in", component: expect.any(Function) },
  ]);
  expect(style.mock.calls[0]![0]).toContain(".t3-oir-row");
  const OpenInRepository: ComponentType<ThreadDetailsOpenInProps> =
    register.mock.calls[0]![0][0].component;

  await using screen = await render(<OpenInRepository {...props} />, { router: false });
  const link = screen.getByRole("link", { name: "Open in GitHub" }).element() as HTMLAnchorElement;
  expect(link.href).toBe("https://github.com/PingDotGG/T3Code");
  expect(link.target).toBe("_blank");
  expect(screen.getByTestId("provider-icon")).toBeTruthy();

  await screen.rerender(<OpenInRepository {...props} repository={null} />);
  expect(screen.container.textContent).toBe("");
});

it("overrides the built-in row while the plugin is active and falls back when disabled", async () => {
  const environmentId = EnvironmentId.make("host-backed");
  const origin = window.location.origin;
  const status = decodePluginStatus({
    manifest,
    source: "local",
    enabled: true,
    status: "active",
    revision: 1,
    contentSha256: "a".repeat(64),
    clientModuleUrl: new URL("../../../../plugins/local.open-in-github/web.tsx", import.meta.url)
      .pathname,
  });
  using stack = new DisposableStack();
  approvePlugin(environmentId, origin, status, "version");
  stack.defer(() => revokePlugin(environmentId, origin, status));
  const runtime = createClientPluginRuntime(environmentId, origin);
  stack.defer(() => runtime.dispose());
  await using screen = await render(
    <PluginEnvironmentContext value={environmentId}>
      <div data-t3-plugin-environment={environmentId}>
        <ThreadDetailsOpenInSlot {...props} environmentId={environmentId} />
      </div>
    </PluginEnvironmentContext>,
    { router: false },
  );
  const link = screen.getByRole("link", { name: "Open in GitHub" });
  await expect.element(link).toBeInTheDocument();
  expect(link.element().classList.contains("t3-oir-row")).toBe(false);

  runtime.reconcile({ revision: 1, plugins: [status] });
  await expect.element(link).toBeInTheDocument();
  await expect.poll(() => link.element().classList.contains("t3-oir-row")).toBe(true);

  runtime.reconcile({ revision: 2, plugins: [{ ...status, enabled: false, status: "disabled" }] });
  await expect.element(link).toBeInTheDocument();
  await expect.poll(() => link.element().classList.contains("t3-oir-row")).toBe(false);
});
