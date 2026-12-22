import type { ThreadDetailsOpenInProps } from "@t3tools/plugin-sdk/web";
import { ExternalLinkIcon } from "lucide-react";

import { definePluginComponent } from "~/plugins/features";
import { cn } from "~/lib/utils";
import {
  THREAD_DETAILS_PANEL_ICON_CLASS,
  THREAD_DETAILS_PANEL_LABEL_CLASS,
} from "./threadDetailsPanelStyles";

function BuiltinThreadDetailsOpenIn(props: ThreadDetailsOpenInProps) {
  if (props.repository === null) return null;
  const { Icon, label, url } = props.repository;
  return (
    <a
      className="flex h-8 min-w-0 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium text-foreground/80 no-underline outline-none hover:bg-foreground/6 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
    >
      {Icon ? (
        <Icon className={cn(THREAD_DETAILS_PANEL_ICON_CLASS, "text-muted-foreground")} />
      ) : (
        <ExternalLinkIcon
          aria-hidden="true"
          className={cn(THREAD_DETAILS_PANEL_ICON_CLASS, "text-muted-foreground")}
        />
      )}
      <span className={cn("min-w-0 truncate", THREAD_DETAILS_PANEL_LABEL_CLASS)}>{label}</span>
    </a>
  );
}

export const ThreadDetailsOpenInSlot = definePluginComponent(
  "thread-details.open-in",
  BuiltinThreadDetailsOpenIn,
);
