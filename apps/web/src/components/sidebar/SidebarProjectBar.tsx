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
  readonly status: ThreadStatus;
  readonly rank: number;
}

interface StatusCount {
  readonly status: ThreadStatus;
  readonly rank: number;
  readonly count: number;
}

/** The row status of each thread listed outside Snoozed and Settled. `clock` re-reads the time. */
function resolveStatusEntries(input: {
  readonly threads: readonly EnvironmentThreadShell[];
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly localLastVisitedAtById: Readonly<Record<string, string>>;
  readonly clock: number;
  readonly gt: ReturnType<typeof useGT>;
}) {
  const now = new Date().toISOString();
  const entries: ThreadStatusEntry[] = [];
  for (const thread of filterVisibleThreadListThreads(input.threads, {
    delegatedUnderParent: input.delegatedUnderParent,
  })) {
    if (thread.settledOverride === "settled" || effectiveSnoozed(thread, { now })) continue;
    const { topStatus } = resolveSidebarThreadStatus(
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
    const projectRefKey = `${thread.environmentId}:${thread.projectId}`;
    entries.push({ projectRefKey, status: topStatus, rank });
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
  return resolveStatusEntries({ threads, delegatedUnderParent, localLastVisitedAtById, clock, gt });
}

/** Each status among the entries with how many threads have it, most urgent first. */
function countStatuses(entries: readonly ThreadStatusEntry[]): StatusCount[] {
  const byLabel = new Map<string, StatusCount>();
  for (const { status, rank } of entries) {
    const count = (byLabel.get(status.label)?.count ?? 0) + 1;
    byLabel.set(status.label, { status, rank, count });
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
        <LayersIcon className="size-5" />
      </ProjectTile>
      <div
        ref={scrollWithWheel}
        data-testid="sidebar-project-bar-strip"
        className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto py-px overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
    </div>
  );
}

function ProjectTile(props: {
  readonly name: string;
  readonly statuses: readonly StatusCount[];
  readonly selected: boolean;
  readonly onClick: (event: MouseEvent) => void;
  readonly onContextMenu?: (event: MouseEvent) => void;
  readonly children: ReactNode;
}) {
  const { name, statuses, selected } = props;
  const urgent = statuses[0]?.status;
  return (
    <SharedTooltipTrigger
      side="bottom"
      render={
        <button
          ref={selected ? revealTile : undefined}
          type="button"
          aria-pressed={selected}
          aria-label={[
            name,
            ...statuses.map(({ status, count }) => `${status.label} ${count}`),
          ].join(", ")}
          onClick={props.onClick}
          onContextMenu={props.onContextMenu}
          className={cn(
            "relative flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent text-sidebar-muted-foreground outline-hidden hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            selected && "border-border bg-sidebar-row-hover text-sidebar-foreground",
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
      {props.children}
      {selected ? (
        <span aria-hidden className="absolute bottom-0 h-0.5 w-4 rounded-full bg-current" />
      ) : null}
      {urgent ? (
        <span
          aria-hidden
          data-status={urgent.icon}
          className={cn(
            "absolute right-0 bottom-0 size-2.5 rounded-full bg-current ring-2 ring-sidebar",
            urgent.className,
          )}
        />
      ) : null}
    </SharedTooltipTrigger>
  );
}
