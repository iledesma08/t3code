import type { SidebarProjectBarProps } from "@t3tools/plugin-sdk/web";
import { definePluginComponent } from "~/plugins/features";

function BuiltinSidebarProjectBar(_props: SidebarProjectBarProps) {
  return null;
}

export const SidebarProjectBarSlot = definePluginComponent(
  "sidebar.project-bar",
  BuiltinSidebarProjectBar,
);
