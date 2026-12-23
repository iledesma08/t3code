import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { effectiveSnoozed, threadWokeAt } from "@t3tools/client-runtime/state/thread-settled";
import type {
  SidebarProjectBarProject,
  SidebarProjectBarProps,
  SidebarProjectBarStatus,
  SidebarProjectBarStatusKind,
  SidebarProjectBarTile,
} from "@t3tools/plugin-sdk/web";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import type { useGT } from "gt-react";

import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import { resolveSidebarThreadStatus } from "./SidebarThreadRow";

type ThreadTopStatus = NonNullable<ReturnType<typeof resolveSidebarThreadStatus>["topStatus"]>;

const STATUS_RANK: Partial<Record<ThreadTopStatus["icon"], number>> = {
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

const SNOOZED_RANK = 8;

interface StatusEntry {
  readonly projectRefKey: string;
  readonly kind: SidebarProjectBarStatusKind;
  readonly label: string;
  readonly rank: number;
}

function resolveStatusEntries(input: {
  readonly threads: readonly EnvironmentThreadShell[];
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly localLastVisitedAtById: Readonly<Record<string, string>>;
  readonly now: string;
  readonly gt: ReturnType<typeof useGT>;
  readonly snoozedLabel: string;
}): StatusEntry[] {
  const entries: StatusEntry[] = [];
  for (const thread of filterVisibleThreadListThreads(input.threads, {
    delegatedUnderParent: input.delegatedUnderParent,
  })) {
    if (thread.settledOverride === "settled") continue;
    const projectRefKey = `${thread.environmentId}:${thread.projectId}`;
    if (effectiveSnoozed(thread, { now: input.now })) {
      entries.push({
        projectRefKey,
        kind: "snoozed",
        label: input.snoozedLabel,
        rank: SNOOZED_RANK,
      });
      continue;
    }
    const { topStatus, status } = resolveSidebarThreadStatus(
      thread,
      resolveThreadLastVisitedAt(
        thread.lastVisitedAt,
        input.localLastVisitedAtById[
          scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))
        ],
      ),
      threadWokeAt(thread, { now: input.now }),
      input.gt,
    );
    if (topStatus?.icon === "connection") continue;
    const rank = topStatus ? STATUS_RANK[topStatus.icon] : undefined;
    if (!topStatus || rank === undefined) continue;
    entries.push({
      projectRefKey,
      kind: status === "limited" ? "limited" : topStatus.icon,
      label: topStatus.label,
      rank,
    });
  }
  return entries;
}

function countStatuses(entries: readonly StatusEntry[]): SidebarProjectBarStatus[] {
  const byLabel = new Map<
    string,
    { kind: SidebarProjectBarStatusKind; label: string; rank: number; count: number }
  >();
  for (const entry of entries) {
    const existing = byLabel.get(entry.label);
    if (existing) existing.count += 1;
    else
      byLabel.set(entry.label, {
        kind: entry.kind,
        label: entry.label,
        rank: entry.rank,
        count: 1,
      });
  }
  return [...byLabel.values()]
    .sort((left, right) => left.rank - right.rank)
    .map(({ kind, label, count }) => ({ kind, label, count }));
}

function tileNames(groups: readonly SidebarProjectSnapshot[]) {
  const names = groups.map((group) => group.displayName);
  const machines = groups.map((group) =>
    [...new Set(group.memberProjects.flatMap((member) => member.environmentLabel ?? []))]
      .sort()
      .join(", "),
  );
  const duplicates = (values: string[]) => {
    const seen = new Set<string>();
    const repeated = new Set<string>();
    for (const value of values) {
      if (seen.has(value)) repeated.add(value);
      seen.add(value);
    }
    return repeated;
  };
  const repeatedNames = duplicates(names);
  const machineNames = names.map((name, i) => `${name} · ${machines[i]}`);
  const repeatedMachines = duplicates(machineNames);
  const labels = groups.map(({ displayName, workspaceRoot }, i) => {
    if (!repeatedNames.has(displayName)) return displayName;
    const machineName = machineNames[i] ?? displayName;
    return machines[i] && !repeatedMachines.has(machineName)
      ? machineName
      : `${displayName} · ${workspaceRoot}`;
  });
  const repeatedLabels = duplicates(labels);
  const reserved = new Set(labels);
  const nextSuffix = new Map<string, number>();
  return labels.map((label) => {
    if (!repeatedLabels.has(label)) return label;
    let suffix = nextSuffix.get(label) ?? 1;
    while (reserved.has(`${label} (${suffix})`)) suffix++;
    nextSuffix.set(label, suffix + 1);
    return `${label} (${suffix})`;
  });
}

function tileProject(
  project: SidebarProjectSnapshot["memberProjects"][number] | SidebarProjectSnapshot,
): SidebarProjectBarProject {
  return {
    environmentId: project.environmentId,
    workspaceRoot: project.workspaceRoot,
    title: project.title,
    faviconPath: project.faviconPath ?? null,
    projectIcon: project.projectIcon ?? null,
  };
}

/** The indexes that put a project on one side of another. Null when nothing would move. */
export function resolveProjectMove(
  groups: readonly Pick<SidebarProjectSnapshot, "projectKey">[],
  key: string,
  targetKey: string,
  side: "before" | "after",
): { readonly from: number; readonly to: number } | null {
  const from = groups.findIndex((group) => group.projectKey === key);
  const target = groups.findIndex((group) => group.projectKey === targetKey);
  if (from === -1 || target === -1 || from === target) return null;
  const slot = side === "before" ? target : target + 1;
  // Taking the project out first shifts everything behind it.
  const to = from < slot ? slot - 1 : slot;
  return from === to ? null : { from, to };
}

export function buildSidebarProjectBarProps(input: {
  readonly scopeGroups: readonly SidebarProjectSnapshot[];
  readonly threads: readonly EnvironmentThreadShell[];
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly projectScopeKeys: readonly string[];
  readonly localLastVisitedAtById: Readonly<Record<string, string>>;
  readonly now: string;
  readonly gt: ReturnType<typeof useGT>;
  readonly snoozedLabel: string;
  readonly labels: SidebarProjectBarProps["labels"];
  readonly onSelectProject: SidebarProjectBarProps["onSelectProject"];
  readonly onOpenProjectSettings: SidebarProjectBarProps["onOpenProjectSettings"];
  readonly onOpenAddProject: SidebarProjectBarProps["onOpenAddProject"];
  readonly canPinProject?: (group: SidebarProjectSnapshot) => boolean;
  readonly onNewThread?: SidebarProjectBarProps["onNewThread"];
  readonly onSetProjectPinned?: SidebarProjectBarProps["onSetProjectPinned"];
  readonly canMoveProject?: SidebarProjectBarProps["canMoveProject"];
  readonly onMoveProject?: SidebarProjectBarProps["onMoveProject"];
}): SidebarProjectBarProps {
  const entries = resolveStatusEntries({
    threads: input.threads,
    delegatedUnderParent: input.delegatedUnderParent,
    localLastVisitedAtById: input.localLastVisitedAtById,
    now: input.now,
    gt: input.gt,
    snoozedLabel: input.snoozedLabel,
  });
  const byProject = new Map<string, StatusEntry[]>();
  for (const entry of entries) {
    const bucket = byProject.get(entry.projectRefKey);
    if (bucket) bucket.push(entry);
    else byProject.set(entry.projectRefKey, [entry]);
  }
  const names = tileNames(input.scopeGroups);
  const selectedKeys = new Set(input.projectScopeKeys);
  const tiles: SidebarProjectBarTile[] = input.scopeGroups.map((group, index) => {
    const statuses = group.memberProjectRefs.flatMap(
      (ref) => byProject.get(`${ref.environmentId}:${ref.projectId}`) ?? [],
    );
    return {
      key: group.projectKey,
      name: names[index] ?? group.displayName,
      project: tileProject(group),
      fallbackProjects: groupIconFallbacks(group.memberProjects, group).map(tileProject),
      selected: selectedKeys.has(group.projectKey),
      pinned: input.canPinProject?.(group) ? group.pinned : null,
      statuses: countStatuses(statuses),
    };
  });
  return {
    tiles,
    allProjects: {
      selected: input.projectScopeKeys.length === 0,
      statuses: countStatuses(entries),
    },
    labels: input.labels,
    onSelectProject: input.onSelectProject,
    onOpenProjectSettings: input.onOpenProjectSettings,
    onOpenAddProject: input.onOpenAddProject,
    ...(input.onNewThread ? { onNewThread: input.onNewThread } : {}),
    ...(input.onSetProjectPinned ? { onSetProjectPinned: input.onSetProjectPinned } : {}),
    ...(input.canMoveProject ? { canMoveProject: input.canMoveProject } : {}),
    ...(input.onMoveProject ? { onMoveProject: input.onMoveProject } : {}),
  };
}
