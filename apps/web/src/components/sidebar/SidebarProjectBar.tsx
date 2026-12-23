import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import { effectiveSnoozed, threadWokeAt } from "@t3tools/client-runtime/state/thread-settled";
import { useGT } from "gt-react";
import {
  CopyIcon,
  LayersIcon,
  PinIcon,
  PinOffIcon,
  PlusIcon,
  SettingsIcon,
  SquarePenIcon,
} from "lucide-react";
import {
  useState,
  type ComponentProps,
  type CSSProperties,
  type DragEvent,
  type MouseEvent,
  type ReactNode,
} from "react";

import { cn } from "~/lib/utils";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { useUiStateStore } from "~/uiStateStore";
import { ProjectFavicon } from "../ProjectFavicon";
import { resolveThreadLastVisitedAt, useSnoozeWakeClock } from "../Sidebar.logic";
import { Menu, MenuItem, MenuItemLabel, MenuPopup, MenuSeparator } from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarHeaderIconButton } from "./SidebarThreadHeader";
import { resolveSidebarThreadStatus } from "./SidebarThreadRow";

type ThreadStatus = NonNullable<ReturnType<typeof resolveSidebarThreadStatus>["topStatus"]>;
type StatusKind = ThreadStatus["icon"] | "limited" | "snoozed";

// Lower is more urgent. Connection states are left out: they describe the machine, not the work.
const STATUS_RANK: Partial<Record<ThreadStatus["icon"], number>> = {
  input: 0,
  action: 0,
  approval: 1,
  request: 2,
  failed: 3,
  working: 4,
  waiting: 5,
  woke: 6,
  done: 7,
};

type StatusSymbol = "failed" | "pending" | "done" | "working" | "limited" | "waiting" | "snoozed";

const SYMBOLS: Partial<Record<StatusKind, StatusSymbol>> = {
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

interface ThreadStatusEntry {
  readonly projectRefKey: string;
  readonly kind: StatusKind;
  readonly status: Pick<ThreadStatus, "label">;
  readonly rank: number;
}

interface StatusCount {
  readonly kind: StatusKind;
  readonly status: ThreadStatusEntry["status"];
  readonly rank: number;
  readonly count: number;
}

/** The row status of each thread that is not settled. `clock` re-reads the time. */
function resolveStatusEntries(input: {
  readonly threads: readonly EnvironmentThreadShell[];
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly localLastVisitedAtById: Readonly<Record<string, string>>;
  readonly clock: number;
  readonly gt: ReturnType<typeof useGT>;
  readonly snoozedLabel: string;
}) {
  const now = new Date().toISOString();
  const entries: ThreadStatusEntry[] = [];
  for (const thread of filterVisibleThreadListThreads(input.threads, {
    delegatedUnderParent: input.delegatedUnderParent,
  })) {
    if (thread.settledOverride === "settled") continue;
    const projectRefKey = `${thread.environmentId}:${thread.projectId}`;
    if (effectiveSnoozed(thread, { now })) {
      entries.push({
        projectRefKey,
        status: { label: input.snoozedLabel },
        rank: 8,
        kind: "snoozed",
      });
      continue;
    }
    const { topStatus, status: resolvedStatus } = resolveSidebarThreadStatus(
      thread,
      resolveThreadLastVisitedAt(
        thread.lastVisitedAt,
        input.localLastVisitedAtById[
          scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))
        ],
      ),
      threadWokeAt(thread, { now }),
      input.gt,
    );
    const rank = topStatus ? STATUS_RANK[topStatus.icon] : undefined;
    if (!topStatus || rank === undefined) continue;
    entries.push({
      projectRefKey,
      status: topStatus,
      rank,
      kind: resolvedStatus === "limited" ? "limited" : topStatus.icon,
    });
  }
  return entries;
}

// A hook of its own so the compiler caches the scan: the sidebar re-renders this bar on every hover.
function useThreadStatusEntries(
  threads: readonly EnvironmentThreadShell[],
  delegatedUnderParent: ReadonlySet<string>,
) {
  const gt = useGT();
  const clock = useSnoozeWakeClock(threads);
  const localLastVisitedAtById = useUiStateStore((state) => state.threadLastVisitedAtById);
  return resolveStatusEntries({
    threads,
    delegatedUnderParent,
    localLastVisitedAtById,
    clock,
    gt,
    snoozedLabel: gt({ context: "thread status" })`Snoozed`,
  });
}

/** Each status among the entries with how many threads have it, most urgent first. */
function countStatuses(entries: readonly ThreadStatusEntry[]): StatusCount[] {
  const byLabel = new Map<string, StatusCount>();
  for (const { status, rank, kind } of entries) {
    const count = (byLabel.get(status.label)?.count ?? 0) + 1;
    byLabel.set(status.label, { status, rank, count, kind });
  }
  return [...byLabel.values()].sort((a, b) => a.rank - b.rank);
}

/** Entries of the given project. */
function entriesOf(entries: readonly ThreadStatusEntry[], group: SidebarProjectSnapshot) {
  const refKeys = new Set(
    group.memberProjectRefs.map((ref) => `${ref.environmentId}:${ref.projectId}`),
  );
  return entries.filter((entry) => refKeys.has(entry.projectRefKey));
}

/** Tells apart projects that share a name, by machine or else by folder. */
function tileName(project: SidebarProjectSnapshot, projects: readonly SidebarProjectSnapshot[]) {
  const namesakes = projects.filter((other) => other.displayName === project.displayName);
  if (namesakes.length < 2) return project.displayName;
  const machines = (group: SidebarProjectSnapshot) =>
    [...new Set(group.memberProjects.flatMap((member) => member.environmentLabel ?? []))].join(
      ", ",
    );
  const own = machines(project);
  const unique = own !== "" && namesakes.filter((other) => machines(other) === own).length === 1;
  return `${project.displayName} · ${unique ? own : project.workspaceRoot}`;
}

// Horizontal input scrolls natively; a vertical mouse wheel is translated.
function scrollWithWheel(strip: HTMLDivElement) {
  const onWheel = (event: WheelEvent) => {
    if (event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    if (strip.scrollWidth <= strip.clientWidth) return;
    let delta = event.deltaY;
    if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) delta *= 16;
    if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) delta *= strip.clientWidth;
    strip.scrollLeft += delta;
    event.preventDefault();
  };
  // React's onWheel is passive, so it cannot keep the wheel from scrolling anything else.
  strip.addEventListener("wheel", onWheel, { passive: false });
  return () => strip.removeEventListener("wheel", onWheel);
}

function revealTile(tile: HTMLButtonElement | null) {
  tile?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

const DRAG_TYPE = "application/x-t3-project-bar";

interface SidebarProjectBarProps {
  readonly scopeGroups: readonly SidebarProjectSnapshot[];
  /** Every loaded thread, not only those the project filter lists. */
  readonly threads: readonly EnvironmentThreadShell[];
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly projectScopeKeys: readonly string[];
  readonly onSetProjectScopeKeys: (keys: readonly string[]) => void;
  readonly onToggleProjectScopeKey: (key: string) => void;
  readonly onOpenProjectSettings: (project: SidebarProjectSnapshot) => void;
  readonly onOpenAddProject: () => void;
  readonly onNewThread: (project: SidebarProjectSnapshot) => void;
  readonly onCopyPath: (project: SidebarProjectSnapshot) => void;
  readonly canPinProject: (project: SidebarProjectSnapshot) => boolean;
  readonly onSetProjectPinned: (project: SidebarProjectSnapshot, pinned: boolean) => void;
  readonly canMoveProject: (key: string, targetKey: string) => boolean;
  readonly onMoveProject: (key: string, targetKey: string, side: "before" | "after") => void;
  readonly onFocus: () => void;
}

export function SidebarProjectBar(props: SidebarProjectBarProps) {
  return props.scopeGroups.length < 2 ? null : <ProjectBar {...props} />;
}

function ProjectBar(props: SidebarProjectBarProps) {
  const gt = useGT();
  const { scopeGroups, projectScopeKeys } = props;
  const entries = useThreadStatusEntries(props.threads, props.delegatedUnderParent);
  const [menu, setMenu] = useState<{
    readonly projectKey: string;
    readonly position: { readonly x: number; readonly y: number };
  } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const { canMoveProject, onMoveProject } = props;
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ key: string; side: "before" | "after" } | null>(null);
  const dragProps = (key: string) => {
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
  const menuGroup = scopeGroups.find((group) => group.projectKey === menu?.projectKey);

  return (
    <div
      role="group"
      aria-label={gt`Projects`}
      className="flex items-center gap-0.5 pt-1"
      onFocus={props.onFocus}
    >
      <ProjectTile
        name={gt`All projects`}
        statuses={countStatuses(entries)}
        selected={projectScopeKeys.length === 0}
        onClick={() => props.onSetProjectScopeKeys([])}
      >
        <LayersIcon className="size-5" />
      </ProjectTile>
      <div
        ref={scrollWithWheel}
        data-testid="sidebar-project-bar-strip"
        className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto py-1 overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {scopeGroups.map((group) => {
          const key = group.projectKey;
          const selected = projectScopeKeys.includes(key);
          return (
            <ProjectTile
              key={key}
              name={tileName(group, scopeGroups)}
              statuses={countStatuses(entriesOf(entries, group))}
              selected={selected}
              showName={selected}
              drag={dragProps(key)}
              onClick={(event) => {
                if (event.shiftKey) props.onToggleProjectScopeKey(key);
                else
                  props.onSetProjectScopeKeys(
                    selected && projectScopeKeys.length === 1 ? [] : [key],
                  );
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenu({
                  projectKey: key,
                  position: { x: event.clientX, y: event.clientY },
                });
                setMenuOpen(true);
              }}
            >
              <ProjectFavicon
                project={group}
                fallbackProjects={groupIconFallbacks(group.memberProjects, group)}
                className="size-7"
                defer
              />
            </ProjectTile>
          );
        })}
      </div>
      <SidebarHeaderIconButton label={gt`Add project`} onClick={props.onOpenAddProject}>
        <PlusIcon />
      </SidebarHeaderIconButton>
      {menu && menuGroup ? (
        <ProjectMenu
          bar={props}
          project={menuGroup}
          statuses={countStatuses(entriesOf(entries, menuGroup))}
          position={menu.position}
          open={menuOpen}
          onOpenChange={setMenuOpen}
        />
      ) : null}
    </div>
  );
}

const SYMBOL_CLASS: Record<StatusSymbol, string> = {
  failed: "text-error-foreground",
  pending: "text-warning-foreground",
  limited: "text-warning",
  working: "text-info-foreground",
  waiting: "text-muted-foreground",
  done: "text-success-foreground",
  snoozed: "text-foreground",
};

/** Each status has its own shape, so color is not the only difference. */
function SymbolGlyph({ symbol }: { readonly symbol: StatusSymbol }) {
  return (
    <svg
      viewBox="0 0 10 10"
      aria-hidden
      className={cn("size-2.5 shrink-0", SYMBOL_CLASS[symbol])}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {symbol === "done" ? (
        <path d="M1.5 5.25 4 7.75 8.5 2.5" />
      ) : symbol === "failed" ? (
        <path d="M2 2 8 8M8 2 2 8" />
      ) : symbol === "working" ? (
        <circle cx={5} cy={5} r={3} strokeWidth={1.75} />
      ) : symbol === "limited" ? (
        <path d="M3.25 2v6M6.75 2v6" />
      ) : symbol === "snoozed" ? (
        <path
          d="M8.6 6.2A4 4 0 1 1 3.8 1.4a3.3 3.3 0 0 0 4.8 4.8z"
          fill="currentColor"
          stroke="none"
        />
      ) : (
        <circle cx={5} cy={5} r={4} fill="currentColor" stroke="none" />
      )}
    </svg>
  );
}

function StatusRows({ statuses }: { readonly statuses: readonly StatusCount[] }) {
  return statuses.map(({ kind, status, count }) => {
    const symbol = SYMBOLS[kind];
    return (
      <span key={status.label} className="flex items-center gap-1.5 text-muted-foreground">
        {symbol ? <SymbolGlyph symbol={symbol} /> : <span className="size-2.5" />}
        {status.label}
        <span className="ms-auto ps-3 tabular-nums">{count}</span>
      </span>
    );
  });
}

/** What a right click on a project opens: its status counts, then its actions. */
function ProjectMenu(props: {
  readonly bar: SidebarProjectBarProps;
  readonly project: SidebarProjectSnapshot;
  readonly statuses: readonly StatusCount[];
  readonly position: { readonly x: number; readonly y: number };
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const gt = useGT();
  const { bar, project, position } = props;
  return (
    <Menu open={props.open} onOpenChange={props.onOpenChange}>
      <MenuPopup
        align="start"
        sideOffset={2}
        className="w-52"
        anchor={{ getBoundingClientRect: () => new DOMRect(position.x, position.y, 0, 0) }}
      >
        <div className="flex flex-col gap-1 px-2 py-1.5 text-xs">
          <span className="truncate font-medium text-foreground">
            {tileName(project, bar.scopeGroups)}
          </span>
          <StatusRows statuses={props.statuses} />
        </div>
        <MenuSeparator />
        <MenuItem onClick={() => bar.onNewThread(project)}>
          <SquarePenIcon aria-hidden />
          <MenuItemLabel>{gt`New thread`}</MenuItemLabel>
        </MenuItem>
        <MenuItem onClick={() => bar.onCopyPath(project)}>
          <CopyIcon aria-hidden />
          <MenuItemLabel>{gt`Copy path`}</MenuItemLabel>
        </MenuItem>
        {bar.canPinProject(project) ? (
          <MenuItem onClick={() => bar.onSetProjectPinned(project, !project.pinned)}>
            {project.pinned ? <PinOffIcon aria-hidden /> : <PinIcon aria-hidden />}
            <MenuItemLabel>{project.pinned ? gt`Unpin project` : gt`Pin project`}</MenuItemLabel>
          </MenuItem>
        ) : null}
        <MenuItem onClick={() => bar.onOpenProjectSettings(project)}>
          <SettingsIcon aria-hidden />
          <MenuItemLabel>{gt`Project settings`}</MenuItemLabel>
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}

function ProjectTile(props: {
  readonly name: string;
  readonly statuses: readonly StatusCount[];
  readonly selected: boolean;
  readonly showName?: boolean;
  readonly drag?: ComponentProps<"button">;
  readonly onClick: (event: MouseEvent) => void;
  readonly onContextMenu?: (event: MouseEvent) => void;
  readonly children: ReactNode;
}) {
  const { name, statuses, selected } = props;
  const kinds = new Set(statuses.map((entry) => entry.kind));
  const highlight = kinds.has("failed")
    ? "failed"
    : (["input", "action", "approval", "request", "woke"] as const).some((kind) => kinds.has(kind))
      ? "attention"
      : undefined;
  const top = (["snoozed", "limited"] as const).filter((kind) => kinds.has(kind));
  const bottom = (["waiting", "working", "done"] as const).filter((kind) => kinds.has(kind));
  const badge = (symbol: StatusSymbol, style: CSSProperties) => (
    <span
      key={symbol}
      aria-hidden
      data-dot={symbol}
      style={style}
      className={cn(
        // The tile's own fill goes over the sidebar's, so the backing matches what is behind it.
        "absolute flex size-3.5 items-center justify-center rounded-full bg-sidebar from-sidebar-row-hover to-sidebar-row-hover group-hover/tile:bg-linear-to-r",
        selected && "bg-linear-to-r",
      )}
    >
      <SymbolGlyph symbol={symbol} />
    </span>
  );
  return (
    <SharedTooltipTrigger
      side="bottom"
      render={
        <button
          {...props.drag}
          ref={selected ? revealTile : undefined}
          type="button"
          data-highlight={highlight}
          aria-pressed={selected}
          aria-label={[
            name,
            ...statuses.map(({ status, count }) => `${status.label} ${count}`),
          ].join(", ")}
          onClick={props.onClick}
          onContextMenu={props.onContextMenu}
          className={cn(
            "group/tile relative flex h-9 *:pointer-events-none data-dragging:opacity-40 data-drop:after:absolute data-drop:after:inset-y-1 data-drop:after:w-0.5 data-drop:after:rounded-full data-drop:after:bg-primary data-[drop=before]:after:-start-0.5 data-[drop=after]:after:-end-0.5 min-w-9 max-w-40 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-transparent text-sidebar-muted-foreground outline-hidden hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            selected && "border-border bg-sidebar-row-hover text-sidebar-foreground",
            props.showName && "px-1.5",
          )}
        />
      }
      label={
        <span className="flex flex-col gap-0.5">
          <span>{name}</span>
          <StatusRows statuses={statuses} />
        </span>
      }
    >
      <span className="relative flex size-7 shrink-0 items-center justify-center">
        {highlight ? (
          <span
            aria-hidden
            className="absolute inset-0 rounded-md opacity-85"
            style={{
              boxShadow: `0 0 9px 2px ${highlight === "failed" ? "var(--error)" : "var(--warning)"}`,
            }}
          />
        ) : null}
        {props.children}
        {top.map((kind, index) =>
          badge(kind, { top: -5, left: -5 + index * 9, zIndex: top.length - index }),
        )}
        {bottom.map((kind, index) =>
          badge(kind, { bottom: -5, right: -5 + index * 9, zIndex: index + 1 }),
        )}
      </span>
      {props.showName ? (
        <span aria-hidden className="min-w-0 truncate text-xs font-medium">
          {name}
        </span>
      ) : null}
      {selected ? (
        <span aria-hidden className="absolute bottom-0 h-0.5 w-4 rounded-full bg-current" />
      ) : null}
    </SharedTooltipTrigger>
  );
}
