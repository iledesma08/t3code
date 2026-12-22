import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import { effectiveSnoozed, threadWokeAt } from "@t3tools/client-runtime/state/thread-settled";
import { useGT } from "gt-react";
import { LayersIcon, PlusIcon } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";

import { cn } from "~/lib/utils";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { useUiStateStore } from "~/uiStateStore";
import { ProjectFavicon } from "../ProjectFavicon";
import { resolveThreadLastVisitedAt, useSnoozeWakeClock } from "../Sidebar.logic";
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

interface ThreadStatusEntry {
  readonly projectRefKey: string;
  readonly kind: StatusKind;
  readonly status: Pick<ThreadStatus, "label" | "className">;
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
        status: { label: input.snoozedLabel, className: "text-foreground" },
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
  readonly onFocus: () => void;
}

export function SidebarProjectBar(props: SidebarProjectBarProps) {
  return props.scopeGroups.length < 2 ? null : <ProjectBar {...props} />;
}

function ProjectBar(props: SidebarProjectBarProps) {
  const gt = useGT();
  const { scopeGroups, projectScopeKeys } = props;
  const entries = useThreadStatusEntries(props.threads, props.delegatedUnderParent);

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
        <LayersIcon className="size-4.5" />
      </ProjectTile>
      <div
        ref={scrollWithWheel}
        data-testid="sidebar-project-bar-strip"
        className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto py-1 overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {scopeGroups.map((group) => {
          const key = group.projectKey;
          const refKeys = new Set(
            group.memberProjectRefs.map((ref) => `${ref.environmentId}:${ref.projectId}`),
          );
          const selected = projectScopeKeys.includes(key);
          return (
            <ProjectTile
              key={key}
              name={tileName(group, scopeGroups)}
              statuses={countStatuses(entries.filter((entry) => refKeys.has(entry.projectRefKey)))}
              selected={selected}
              showName={selected}
              onClick={(event) => {
                if (event.shiftKey) props.onToggleProjectScopeKey(key);
                else
                  props.onSetProjectScopeKeys(
                    selected && projectScopeKeys.length === 1 ? [] : [key],
                  );
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                props.onOpenProjectSettings(group);
              }}
            >
              <ProjectFavicon
                project={group}
                fallbackProjects={groupIconFallbacks(group.memberProjects, group)}
                className="size-6"
                defer
              />
            </ProjectTile>
          );
        })}
      </div>
      <SidebarHeaderIconButton label={gt`Add project`} onClick={props.onOpenAddProject}>
        <PlusIcon />
      </SidebarHeaderIconButton>
    </div>
  );
}

function ProjectTile(props: {
  readonly name: string;
  readonly statuses: readonly StatusCount[];
  readonly selected: boolean;
  readonly showName?: boolean;
  readonly onClick: (event: MouseEvent) => void;
  readonly onContextMenu?: (event: MouseEvent) => void;
  readonly children: ReactNode;
}) {
  const { name, statuses, selected } = props;
  const kinds = new Set(statuses.map((entry) => entry.kind));
  const highlight = kinds.has("failed")
    ? "failed"
    : (["input", "action", "approval", "request"] as const).some((kind) => kinds.has(kind))
      ? "attention"
      : undefined;
  const top = (["snoozed", "limited"] as const).filter((kind) => kinds.has(kind));
  const bottom = (["waiting", "working", "done"] as const).filter(
    (kind) => kinds.has(kind) || (kind === "working" && kinds.has("woke")),
  );
  return (
    <SharedTooltipTrigger
      side="bottom"
      render={
        <button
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
            "relative flex h-9 min-w-9 max-w-40 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-transparent text-sidebar-muted-foreground outline-hidden hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            selected && "border-border bg-sidebar-row-hover text-sidebar-foreground",
            props.showName && "px-1.5",
          )}
        />
      }
      label={
        <span className="flex flex-col gap-0.5">
          <span>{name}</span>
          {statuses.map(({ status, count }) => (
            <span key={status.label} className="flex items-center gap-1.5 text-muted-foreground">
              <span className={cn("size-1.5 rounded-full bg-current", status.className)} />
              {status.label}
              <span className="tabular-nums">{count}</span>
            </span>
          ))}
        </span>
      }
    >
      <span className="relative flex shrink-0">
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
        {top.map((kind, index) => (
          <span
            key={kind}
            aria-hidden
            data-dot={kind}
            className={cn(
              "absolute flex size-2.5 items-center justify-center rounded-full",
              kind === "limited" ? "bg-sidebar text-warning" : "text-foreground",
            )}
            style={{ top: -3, left: -3 + index * 6, zIndex: top.length - index }}
          >
            {kind === "snoozed" ? (
              <svg viewBox="0 0 24 24" className="size-3 shrink-0 overflow-visible">
                <path
                  d="M21 14.5A9.5 9.5 0 1 1 9.5 3a8 8 0 0 0 11.5 11.5z"
                  fill="currentColor"
                  stroke="var(--sidebar)"
                  strokeWidth={4}
                  strokeLinejoin="round"
                  paintOrder="stroke"
                />
              </svg>
            ) : (
              <span className="size-2 rounded-full bg-current" />
            )}
          </span>
        ))}
        {bottom.map((kind, index) => (
          <span
            key={kind}
            aria-hidden
            data-dot={kind}
            className={cn(
              "absolute flex size-2.5 items-center justify-center rounded-full bg-sidebar",
              kind === "waiting"
                ? "text-muted-foreground"
                : kind === "working"
                  ? "text-info-foreground"
                  : "text-success-foreground",
            )}
            style={{ bottom: -3, right: -3 + index * 5, zIndex: bottom.length - index }}
          >
            <span className="size-2 rounded-full bg-current" />
          </span>
        ))}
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
