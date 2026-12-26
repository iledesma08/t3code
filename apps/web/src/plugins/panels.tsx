import { createPluginRegistry } from "@t3tools/client-runtime/plugins";
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { type ComponentType } from "react";

import type { RightPanelSurface } from "~/rightPanelStore";
import type { PreviewPanelMode } from "~/components/preview/PreviewPanelShell";
import { pluginSharedState } from "./features";

export interface PluginPanelProps {
  readonly threadRef: ScopedThreadRef;
  readonly surface?: RightPanelSurface;
  readonly projectId?: ProjectId | null;
  readonly mode?: PreviewPanelMode;
  readonly visible?: boolean;
}

export interface PluginPanelContext {
  readonly threadRef?: ScopedThreadRef;
  readonly projectId: ProjectId | null;
}

export interface PluginPanelRegistration {
  readonly id: string;
  readonly title: string;
  readonly component: ComponentType<PluginPanelProps>;
  readonly icon?: ComponentType<{ readonly className?: string }>;
  readonly description?: string;
  readonly shortcut?: string;
  readonly available?: (context: PluginPanelContext) => boolean;
  readonly unavailableReason?: string;
  /** A native descriptor preserves existing document tabs and stored panel state. */
  readonly surfaceKind?: "canvas";
}

export interface PluginPanelDescription extends Omit<PluginPanelRegistration, "id" | "component"> {
  readonly slot: string;
}

export const pluginPanels = pluginSharedState("panels", () =>
  createPluginRegistry<{ panels: PluginPanelDescription }>(),
);

// Personal has no plugin/canvas right-panel surface yet, so registered panels cannot open here.
export function openPluginPanel(_threadRef: ScopedThreadRef, _panel: PluginPanelDescription) {}
