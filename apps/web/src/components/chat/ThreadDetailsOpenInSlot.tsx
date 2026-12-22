import type { ThreadDetailsOpenInProps } from "@t3tools/plugin-sdk/web";

import { definePluginComponent } from "~/plugins/features";

function BuiltinThreadDetailsOpenIn(_props: ThreadDetailsOpenInProps) {
  return null;
}

export const ThreadDetailsOpenInSlot = definePluginComponent(
  "thread-details.open-in",
  BuiltinThreadDetailsOpenIn,
);
