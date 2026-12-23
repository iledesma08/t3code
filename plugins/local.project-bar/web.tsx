import type {
  SidebarProjectBarProject,
  SidebarProjectBarProps,
  SidebarProjectBarStatus,
  WebPluginHost,
} from "@t3tools/plugin-sdk/web";
import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type DragEvent,
  type MouseEvent,
  type ReactNode,
} from "react";

const PROJECT_FAVICON_SLOT = "component:components/ProjectFavicon/ProjectFavicon";
const HEADER_BUTTON_SLOT =
  "component:components/sidebar/SidebarThreadHeader/SidebarHeaderIconButton";
const TOOLTIP_SLOT = "component:components/ui/tooltip/Tooltip";
const TOOLTIP_TRIGGER_SLOT = "component:components/ui/tooltip/TooltipTrigger";
const TOOLTIP_POPUP_SLOT = "component:components/ui/tooltip/TooltipPopup";

const DRAG_TYPE = "application/x-t3-project-bar";

const CSS = `
.t3-pb-bar { display: flex; align-items: center; gap: 2px; padding-top: 4px; }
.t3-pb-strip { display: flex; min-width: 0; flex: 1; gap: 2px; overflow-x: auto; padding: 4px 0; overscroll-behavior-x: contain; scrollbar-width: none; }
.t3-pb-strip::-webkit-scrollbar { display: none; }
.t3-pb-tile { position: relative; display: flex; height: 36px; min-width: 36px; max-width: 160px; flex-shrink: 0; cursor: pointer; align-items: center; justify-content: center; gap: 6px; border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--sidebar-muted-foreground, #888); outline: none; padding: 0 6px; font: inherit; }
.t3-pb-tile[data-show-name="false"] { padding: 0; }
.t3-pb-tile:hover { background: var(--sidebar-row-hover, rgba(127,127,127,.14)); color: var(--sidebar-foreground, currentColor); }
.t3-pb-tile:focus-visible { box-shadow: inset 0 0 0 2px var(--ring, #888); }
.t3-pb-tile[data-selected="true"] { border-color: var(--border, rgba(127,127,127,.35)); background: var(--sidebar-row-hover, rgba(127,127,127,.14)); color: var(--sidebar-foreground, currentColor); }
.t3-pb-tile-icon { position: relative; display: flex; width: 28px; height: 28px; flex-shrink: 0; align-items: center; justify-content: center; }
.t3-pb-all-icon { width: 20px; height: 20px; }
.t3-pb-plus-icon { width: 16px; height: 16px; }
.t3-pb-favicon { width: 28px; height: 28px; }
.t3-pb-fallback-icon { width: 28px; height: 28px; border-radius: 6px; background: var(--muted, rgba(127,127,127,.2)); display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: 600; }
.t3-pb-glow { position: absolute; inset: 0; border-radius: 6px; opacity: .85; pointer-events: none; }
.t3-pb-glow[data-kind="failed"] { box-shadow: 0 0 9px 2px var(--error, #ef4444); }
.t3-pb-glow[data-kind="attention"] { box-shadow: 0 0 9px 2px var(--warning, #eab308); }
.t3-pb-tile > * { pointer-events: none; }
.t3-pb-tile[data-dragging] { opacity: .4; }
.t3-pb-tile[data-drop]::after { content: ""; position: absolute; inset-block: 4px; width: 2px; border-radius: 9999px; background: var(--primary, currentColor); }
.t3-pb-tile[data-drop="before"]::after { inset-inline-start: -3px; }
.t3-pb-tile[data-drop="after"]::after { inset-inline-end: -3px; }
.t3-pb-dot { position: absolute; display: flex; width: 14px; height: 14px; align-items: center; justify-content: center; border-radius: 9999px; background: var(--sidebar, transparent); pointer-events: none; }
.t3-pb-tile:hover .t3-pb-dot, .t3-pb-tile[data-selected="true"] .t3-pb-dot { background: linear-gradient(var(--sidebar-row-hover, transparent), var(--sidebar-row-hover, transparent)), var(--sidebar, transparent); }
.t3-pb-dot-top { top: -5px; }
.t3-pb-dot-bottom { bottom: -5px; }
.t3-pb-tile-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; font-weight: 500; }
.t3-pb-tile-underline { position: absolute; bottom: 0; height: 2px; width: 16px; border-radius: 9999px; background: currentColor; }
.t3-pb-add { display: flex; width: 28px; height: 28px; flex-shrink: 0; align-items: center; justify-content: center; border: 0; border-radius: 6px; background: transparent; color: var(--sidebar-muted-foreground, #888); cursor: pointer; }
.t3-pb-add:hover { background: var(--sidebar-row-hover, rgba(127,127,127,.14)); color: var(--sidebar-foreground, currentColor); }
`;

type Symbol = "failed" | "pending" | "done" | "working" | "limited" | "waiting" | "snoozed";

const SYMBOLS: Record<SidebarProjectBarStatus["kind"], Symbol> = {
  input: "pending",
  action: "pending",
  approval: "pending",
  request: "pending",
  failed: "failed",
  limited: "limited",
  working: "working",
  woke: "pending",
  waiting: "waiting",
  done: "done",
  snoozed: "snoozed",
};

const SYMBOL_COLOR: Record<Symbol, string> = {
  failed: "var(--error-foreground, #ef4444)",
  pending: "var(--warning-foreground, #eab308)",
  limited: "var(--warning, #eab308)",
  working: "var(--info-foreground, #38bdf8)",
  waiting: "var(--muted-foreground, #888)",
  done: "var(--success-foreground, #22c55e)",
  snoozed: "var(--foreground, currentColor)",
};

// Tooltips and menus portal outside host.style()'s scope, so everything they show is styled inline.
function SymbolGlyph({ symbol }: { symbol: Symbol }) {
  const line = {
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    strokeWidth: 2,
  } as const;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 10 10"
      style={{ width: 10, height: 10, flexShrink: 0, color: SYMBOL_COLOR[symbol] }}
    >
      {symbol === "done" ? (
        <path d="M1.5 5.25 4 7.75 8.5 2.5" {...line} />
      ) : symbol === "failed" ? (
        <path d="M2 2 8 8M8 2 2 8" {...line} />
      ) : symbol === "working" ? (
        <circle cx={5} cy={5} r={3} {...line} strokeWidth={1.75} />
      ) : symbol === "limited" ? (
        <path d="M3.25 2v6M6.75 2v6" {...line} />
      ) : symbol === "snoozed" ? (
        <path d="M8.6 6.2A4 4 0 1 1 3.8 1.4a3.3 3.3 0 0 0 4.8 4.8z" fill="currentColor" />
      ) : (
        <circle cx={5} cy={5} r={4} fill="currentColor" />
      )}
    </svg>
  );
}

function StatusRows({ statuses }: { statuses: readonly SidebarProjectBarStatus[] }) {
  return statuses.map((status) => (
    <span
      key={status.label}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        color: "var(--muted-foreground, #888)",
      }}
    >
      <SymbolGlyph symbol={SYMBOLS[status.kind]} />
      {status.label}
      <span
        style={{
          marginInlineStart: "auto",
          paddingInlineStart: 12,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {status.count}
      </span>
    </span>
  ));
}

function revealTile(tile: HTMLButtonElement | null) {
  tile?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function LayersIcon() {
  return (
    <svg
      aria-hidden="true"
      className="t3-pb-all-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
      <path d="m22 12.5-9.17 4.16a2 2 0 0 1-1.66 0L2 12.5" />
      <path d="m22 17.5-9.17 4.16a2 2 0 0 1-1.66 0L2 17.5" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg
      aria-hidden="true"
      className="t3-pb-plus-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 12h14" />
      <path d="M12 5v14" />
    </svg>
  );
}

type FaviconComponent = ComponentType<{
  project: SidebarProjectBarProject;
  fallbackProjects?: readonly SidebarProjectBarProject[] | undefined;
  className?: string;
  defer?: boolean;
}>;
type HeaderButtonComponent = ComponentType<{
  label: string;
  onClick: () => void;
  children?: ReactNode;
}>;

function FallbackFavicon({
  project,
  className,
}: {
  project: SidebarProjectBarProject;
  className?: string;
}) {
  return (
    <span className={`t3-pb-fallback-icon ${className ?? ""}`} aria-hidden="true">
      {project.title.slice(0, 1).toUpperCase()}
    </span>
  );
}

function FallbackHeaderButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children?: ReactNode;
}) {
  return (
    <button type="button" aria-label={label} className="t3-pb-add" onClick={onClick}>
      {children}
    </button>
  );
}

export default function activate(host: WebPluginHost) {
  const hasBuiltin = (slot: string) => host.features().some((entry) => entry.slot === slot);
  const ProjectFavicon: FaviconComponent = hasBuiltin(PROJECT_FAVICON_SLOT)
    ? (host.builtin(PROJECT_FAVICON_SLOT) as FaviconComponent)
    : FallbackFavicon;
  const HeaderButton: HeaderButtonComponent = hasBuiltin(HEADER_BUTTON_SLOT)
    ? host.builtin<{ label: string; onClick: () => void; children?: ReactNode }>(HEADER_BUTTON_SLOT)
    : FallbackHeaderButton;
  const Tooltip = hasBuiltin(TOOLTIP_SLOT)
    ? host.builtin<{ children?: ReactNode }>(TOOLTIP_SLOT)
    : null;
  const TooltipTrigger = hasBuiltin(TOOLTIP_TRIGGER_SLOT)
    ? host.builtin<{ render?: ReactNode; children?: ReactNode }>(TOOLTIP_TRIGGER_SLOT)
    : null;
  const TooltipPopup = hasBuiltin(TOOLTIP_POPUP_SLOT)
    ? host.builtin<{ side?: "top" | "bottom" | "left" | "right"; children?: ReactNode }>(
        TOOLTIP_POPUP_SLOT,
      )
    : null;

  function statusSummary(statuses: readonly SidebarProjectBarStatus[]) {
    return statuses.map((status) => `${status.label} ${status.count}`).join(", ");
  }

  function tooltipContent(name: string, statuses: readonly SidebarProjectBarStatus[]) {
    return (
      <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <span>{name}</span>
        <StatusRows statuses={statuses} />
      </span>
    );
  }

  function ProjectTile(props: {
    readonly name: string;
    readonly statuses: readonly SidebarProjectBarStatus[];
    readonly selected: boolean;
    readonly showName: boolean;
    readonly onClick: (event: MouseEvent) => void;
    readonly onContextMenu?: (event: MouseEvent) => void;
    readonly drag?: ComponentProps<"button"> | undefined;
    readonly children: ReactNode;
  }) {
    const kinds = new Set(props.statuses.map((status) => status.kind));
    const highlight = kinds.has("failed")
      ? "failed"
      : (["input", "action", "approval", "request", "woke"] as const).some((kind) =>
            kinds.has(kind),
          )
        ? "attention"
        : undefined;
    const top = (["snoozed", "limited"] as const).filter((kind) => kinds.has(kind));
    const bottom = (["waiting", "working", "done"] as const).filter((kind) => kinds.has(kind));
    const ariaLabel = [props.name, statusSummary(props.statuses)].filter(Boolean).join(", ");
    const buttonProps = {
      ...props.drag,
      ref: props.selected ? revealTile : undefined,
      type: "button" as const,
      className: "t3-pb-tile",
      "data-selected": props.selected,
      "data-show-name": props.showName,
      "data-highlight": highlight,
      "aria-pressed": props.selected,
      "aria-label": ariaLabel,
      title: Tooltip && TooltipTrigger && TooltipPopup ? undefined : ariaLabel,
      onClick: props.onClick,
      onContextMenu: props.onContextMenu,
    };
    const content = (
      <>
        <span className="t3-pb-tile-icon">
          {highlight ? (
            <span aria-hidden="true" className="t3-pb-glow" data-kind={highlight} />
          ) : null}
          {props.children}
          {top.map((kind, index) => (
            <span
              key={kind}
              aria-hidden="true"
              data-dot={kind}
              className="t3-pb-dot t3-pb-dot-top"
              style={{ left: -5 + index * 9, zIndex: top.length - index }}
            >
              <SymbolGlyph symbol={kind} />
            </span>
          ))}
          {bottom.map((kind, index) => (
            <span
              key={kind}
              aria-hidden="true"
              data-dot={kind}
              className="t3-pb-dot t3-pb-dot-bottom"
              style={{ right: -5 + index * 9, zIndex: index + 1 }}
            >
              <SymbolGlyph symbol={kind} />
            </span>
          ))}
        </span>
        {props.showName ? <span className="t3-pb-tile-name">{props.name}</span> : null}
        {props.selected ? <span aria-hidden="true" className="t3-pb-tile-underline" /> : null}
      </>
    );
    if (!Tooltip || !TooltipTrigger || !TooltipPopup) {
      return <button {...buttonProps}>{content}</button>;
    }
    return (
      <Tooltip>
        <TooltipTrigger render={<button {...buttonProps} />}>{content}</TooltipTrigger>
        <TooltipPopup side="bottom">{tooltipContent(props.name, props.statuses)}</TooltipPopup>
      </Tooltip>
    );
  }

  function ProjectMenu(props: {
    readonly bar: SidebarProjectBarProps;
    readonly tile: SidebarProjectBarProps["tiles"][number];
    readonly position: { readonly x: number; readonly y: number };
    readonly open: boolean;
    readonly onOpenChange: (open: boolean) => void;
  }) {
    const { bar, tile, position } = props;
    const { onNewThread, onSetProjectPinned, labels } = bar;
    const { Menu, MenuPopup, MenuItem } = host.ui;
    return (
      <Menu open={props.open} onOpenChange={props.onOpenChange}>
        <MenuPopup
          align="start"
          sideOffset={2}
          style={{ width: 208 }}
          anchor={{ getBoundingClientRect: () => new DOMRect(position.x, position.y, 0, 0) }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 4,
              margin: "0 0 4px",
              padding: "6px 8px 8px",
              borderBottom: "1px solid var(--border, rgba(127,127,127,.35))",
              fontSize: 12,
            }}
          >
            <span style={{ fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis" }}>
              {tile.name}
            </span>
            <StatusRows statuses={tile.statuses} />
          </div>
          {onNewThread ? (
            <MenuItem onClick={() => onNewThread(tile.key)}>
              {labels.newThread ?? "New thread"}
            </MenuItem>
          ) : null}
          <MenuItem
            onClick={() => {
              void navigator.clipboard.writeText(tile.project.workspaceRoot);
            }}
          >
            {labels.copyPath ?? "Copy path"}
          </MenuItem>
          {onSetProjectPinned && typeof tile.pinned === "boolean" ? (
            <MenuItem onClick={() => onSetProjectPinned(tile.key, !tile.pinned)}>
              {tile.pinned
                ? (labels.unpinProject ?? "Unpin project")
                : (labels.pinProject ?? "Pin project")}
            </MenuItem>
          ) : null}
          <MenuItem onClick={() => bar.onOpenProjectSettings(tile.key)}>
            {labels.projectSettings ?? "Project settings"}
          </MenuItem>
        </MenuPopup>
      </Menu>
    );
  }

  function ProjectBar(props: SidebarProjectBarProps) {
    const labels = {
      projects: props.labels?.projects ?? "Projects",
      allProjects: props.labels?.allProjects ?? "All projects",
      addProject: props.labels?.addProject ?? "Add project",
    };
    const [menu, setMenu] = useState<{ key: string; x: number; y: number } | null>(null);
    const [menuOpen, setMenuOpen] = useState(false);
    const { canMoveProject, onMoveProject } = props;
    const [draggedKey, setDraggedKey] = useState<string | null>(null);
    const [drop, setDrop] = useState<{ key: string; side: "before" | "after" } | null>(null);
    const dragProps = (key: string) => {
      if (!canMoveProject || !onMoveProject) return undefined;
      const sideAt = (event: DragEvent<HTMLElement>) => {
        const box = event.currentTarget.getBoundingClientRect();
        const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
        return event.clientX < box.left + box.width / 2 !== rtl ? "before" : "after";
      };
      const accepts = (event: DragEvent) =>
        draggedKey !== null &&
        event.dataTransfer.types.includes(DRAG_TYPE) &&
        canMoveProject(draggedKey, key);
      const end = () => {
        setDraggedKey(null);
        setDrop(null);
      };
      return {
        draggable: true,
        "data-dragging": draggedKey === key ? "" : undefined,
        "data-drop": drop?.key === key ? drop.side : undefined,
        onDragStart: (event: DragEvent<HTMLElement>) => {
          event.dataTransfer.setData(DRAG_TYPE, "");
          event.dataTransfer.effectAllowed = "move";
          setDraggedKey(key);
        },
        onDragEnd: end,
        onDragOver: (event: DragEvent<HTMLElement>) => {
          if (!accepts(event)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          const side = sideAt(event);
          if (drop?.key !== key || drop.side !== side) setDrop({ key, side });
        },
        onDragLeave: () => setDrop((current) => (current?.key === key ? null : current)),
        onDrop: (event: DragEvent<HTMLElement>) => {
          if (draggedKey === null || !accepts(event)) return;
          event.preventDefault();
          onMoveProject(draggedKey, key, sideAt(event));
          end();
        },
      };
    };
    const menuTile = props.tiles.find((tile) => tile.key === menu?.key);
    const stripRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
      const strip = stripRef.current;
      if (!strip) return;
      const onWheel = (event: WheelEvent) => {
        if (event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
        if (strip.scrollWidth <= strip.clientWidth) return;
        let delta = event.deltaY;
        if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) delta *= 16;
        if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) delta *= strip.clientWidth;
        strip.scrollLeft += delta;
        event.preventDefault();
      };
      strip.addEventListener("wheel", onWheel, { passive: false });
      return () => strip.removeEventListener("wheel", onWheel);
    }, [props.tiles.length >= 2]);
    if (props.tiles.length < 2) return null;
    return (
      <div role="group" aria-label={labels.projects} className="t3-pb-bar">
        <ProjectTile
          name={labels.allProjects}
          statuses={props.allProjects.statuses}
          selected={props.allProjects.selected}
          showName={false}
          onClick={() => props.onSelectProject(null)}
        >
          <LayersIcon />
        </ProjectTile>
        <div ref={stripRef} data-testid="sidebar-project-bar-strip" className="t3-pb-strip">
          {props.tiles.map((tile) => (
            <ProjectTile
              key={tile.key}
              name={tile.name}
              statuses={tile.statuses}
              selected={tile.selected}
              showName={tile.selected}
              drag={dragProps(tile.key)}
              onClick={(event) => props.onSelectProject(tile.key, { shiftKey: event.shiftKey })}
              onContextMenu={(event) => {
                event.preventDefault();
                // Hosts without menus keep the direct way to the settings.
                if (!host.ui?.Menu) {
                  props.onOpenProjectSettings(tile.key);
                  return;
                }
                setMenu({ key: tile.key, x: event.clientX, y: event.clientY });
                setMenuOpen(true);
              }}
            >
              <ProjectFavicon
                project={tile.project}
                fallbackProjects={tile.fallbackProjects}
                className="t3-pb-favicon"
                defer
              />
            </ProjectTile>
          ))}
        </div>
        <HeaderButton label={labels.addProject} onClick={props.onOpenAddProject}>
          <PlusIcon />
        </HeaderButton>
        {menu && menuTile ? (
          <ProjectMenu
            bar={props}
            tile={menuTile}
            position={menu}
            open={menuOpen}
            onOpenChange={setMenuOpen}
          />
        ) : null}
      </div>
    );
  }

  host.style(CSS);
  host.register([
    {
      slot: "sidebar.project-bar",
      component: ProjectBar,
    },
  ]);
}
