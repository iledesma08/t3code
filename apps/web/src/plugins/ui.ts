import { ChatTopbar } from "~/components/chat/ChatTopbar";
import type { WebPluginUi } from "@t3tools/plugin-sdk/web";
import { lazy, type LazyExoticComponent } from "react";
import { Button } from "~/components/ui/button";
import { Menu, MenuTrigger, MenuPopup, MenuItem } from "~/components/ui/menu";
import { ComposerSurface } from "~/components/chat/ComposerSurface";
import { ComposerBanner } from "~/components/chat/ComposerBanner";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbText,
  WorkspaceBreadcrumbSeparator,
} from "~/components/WorkspaceBreadcrumb";

const ComposerBannerStack: LazyExoticComponent<
  typeof import("~/components/chat/ComposerBannerStack").ComposerBannerStack
> = lazy(() =>
  import("~/components/chat/ComposerBannerStack").then((module) => ({
    default: module.ComposerBannerStack,
  })),
);

const ComposerPromptEditor = lazy(() =>
  import("~/components/ComposerPromptEditorTiptap").then((module) => ({
    default: module.ComposerPromptEditorTiptap,
  })),
);
const ComposerPrimaryActions: LazyExoticComponent<
  typeof import("~/components/chat/ComposerPrimaryActions").ComposerPrimaryActions
> = lazy(() =>
  import("~/components/chat/ComposerPrimaryActions").then((module) => ({
    default: module.ComposerPrimaryActions,
  })),
);

export interface PluginUiApi extends Pick<WebPluginUi, "chat"> {
  readonly Button: typeof Button;
  readonly Menu: typeof Menu;
  readonly MenuTrigger: typeof MenuTrigger;
  readonly MenuPopup: typeof MenuPopup;
  readonly MenuItem: typeof MenuItem;
  readonly chat: {
    readonly Topbar: typeof ChatTopbar;
    readonly ComposerSurface: typeof ComposerSurface;
    readonly Banner: typeof ComposerBanner;
    readonly BannerStack: typeof ComposerBannerStack;
    readonly PromptEditor: typeof ComposerPromptEditor;
    readonly PrimaryActions: typeof ComposerPrimaryActions;
    readonly Breadcrumb: typeof WorkspaceBreadcrumb;
    readonly BreadcrumbItem: typeof WorkspaceBreadcrumbItem;
    readonly BreadcrumbText: typeof WorkspaceBreadcrumbText;
    readonly BreadcrumbSeparator: typeof WorkspaceBreadcrumbSeparator;
  };
}

/** Actual application components: plugin conversations share main-chat presentation. */
export const pluginUi: PluginUiApi = {
  Button,
  Menu,
  MenuTrigger,
  MenuPopup,
  MenuItem,
  chat: {
    Topbar: ChatTopbar,
    ComposerSurface,
    Banner: ComposerBanner,
    BannerStack: ComposerBannerStack,
    PromptEditor: ComposerPromptEditor,
    PrimaryActions: ComposerPrimaryActions,
    Breadcrumb: WorkspaceBreadcrumb,
    BreadcrumbItem: WorkspaceBreadcrumbItem,
    BreadcrumbText: WorkspaceBreadcrumbText,
    BreadcrumbSeparator: WorkspaceBreadcrumbSeparator,
  },
};
