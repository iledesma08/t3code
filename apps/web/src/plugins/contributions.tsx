import { createPluginRegistry } from "@t3tools/client-runtime/plugins";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";

import { useSyncExternalStore, type ComponentType } from "react";
import { T } from "gt-react";

import type {
  CommandPaletteActionItem,
  CommandPaletteSubmenuItem,
} from "~/components/CommandPalette.logic";
import {
  PluginSlot,
  isBuiltinPluginEnabled,
  pluginSharedState,
  useBuiltinPluginRevision,
} from "./features";

export interface PluginActionContext {
  readonly environmentId: EnvironmentId;
  readonly threadRef?: ScopedThreadRef | null;
  readonly navigate: (path: string) => Promise<void>;
}
export interface PluginAction {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly shortcut?: string;
  /** Standalone composer command, without the leading slash (for example, "side"). */
  readonly slashCommand?: string;
  /** Hide composer completion on new drafts and reject invocation until a thread exists. */
  readonly requiresThread?: boolean;
  readonly run: (context: PluginActionContext) => void | Promise<void>;
  readonly getPaletteItem?: () => CommandPaletteActionItem | CommandPaletteSubmenuItem | undefined;
}
export interface PluginRouteProps {
  readonly environmentId: EnvironmentId;
  readonly path: string;
  readonly search: Readonly<Record<string, unknown>>;
}
export interface PluginRoute {
  readonly id: string;
  readonly title: string;
  readonly component: ComponentType<PluginRouteProps>;
}
export interface PluginNavigationItem {
  readonly id: string;
  readonly title: string;
  readonly path: string;
  readonly location?: string;
  readonly order?: number;
  readonly icon?: ComponentType<{ readonly className?: string }>;
}
export const pluginContributions = pluginSharedState("contributions", () =>
  createPluginRegistry<{
    routes: PluginRoute;
    navigation: PluginNavigationItem;
    actions: PluginAction;
  }>(),
);

export function pluginRoutePath(environmentId: EnvironmentId, pluginId: string, routeId: string) {
  return `/extensions/${encodeURIComponent(pluginId)}/${encodeURIComponent(routeId)}?machine=${encodeURIComponent(environmentId)}`;
}

function usePluginContributions<Slot extends "routes" | "navigation" | "actions">(
  slot: Slot,
  environmentId: EnvironmentId | null,
) {
  const entries = useSyncExternalStore(
    pluginContributions.subscribe,
    () => pluginContributions.entries(slot),
    () => pluginContributions.entries(slot),
  );
  useBuiltinPluginRevision();
  return entries
    .filter((entry) =>
      entry.pluginId.includes(":")
        ? entry.pluginId.startsWith(`${environmentId}:`)
        : isBuiltinPluginEnabled(environmentId, entry.pluginId.split("/")[0]!),
    )
    .map((entry) => entry.load());
}

/** Builtin and extension palette actions share the live action registry and cleanup lifecycle. */

function UnavailablePluginRoute() {
  return (
    <p role="alert" className="p-6 text-muted-foreground">
      <T>This plugin screen is unavailable.</T>
    </p>
  );
}

export function PluginRouteSurface({
  environmentId,
  pluginId,
  routeId,
  path,
  search,
}: PluginRouteProps & { readonly pluginId: string; readonly routeId: string }) {
  const route = usePluginContributions("routes", environmentId).find(
    (entry) => entry.id === `${pluginId}/${routeId}`,
  );
  return route ? (
    <PluginSlot
      slot={`route:${pluginId}/${routeId}`}
      props={{ environmentId, path, search }}
      fallback={UnavailablePluginRoute}
    />
  ) : (
    <p className="p-6 text-muted-foreground">
      <T>Enable the plugin to open this screen.</T>
    </p>
  );
}
