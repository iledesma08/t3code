import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { effectiveSnoozed, threadWokeAt } from "@t3tools/client-runtime/state/thread-settled";
import type {
  SidebarProjectBarProps,
  SidebarProjectBarStatus,
  SidebarProjectBarStatusKind,
  SidebarProjectBarTile,
} from "@t3tools/plugin-sdk/web";
import type { useGT } from "gt-react";

import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import {
  filterSidebarV2VisibleThreads,
  resolveSidebarThreadTopStatus,
  resolveThreadLastVisitedAt,
} from "../Sidebar.logic";

type ThreadTopStatus = NonNullable<ReturnType<typeof resolveSidebarThreadTopStatus>["topStatus"]>;

const STATUS_RANK: Partial<Record<ThreadTopStatus["icon"], number>> = {
  input: 0,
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
  for (const thread of filterSidebarV2VisibleThreads(
    input.threads,
    null,
    input.delegatedUnderParent,
  )) {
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
    const { topStatus, status } = resolveSidebarThreadTopStatus({
      thread,
      lastVisitedAt: resolveThreadLastVisitedAt(
        thread.lastVisitedAt,
        input.localLastVisitedAtById[
          scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))
        ],
      ),
      wokeAt: threadWokeAt(thread, { now: input.now }),
      gt: input.gt,
    });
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

function tileName(project: SidebarProjectSnapshot, projects: readonly SidebarProjectSnapshot[]) {
  const namesakes = projects.filter((other) => other.displayName === project.displayName);
  if (namesakes.length < 2) return project.displayName;
  const machines = (group: SidebarProjectSnapshot) =>
    [
      ...new Set(
        group.memberProjects.flatMap((member) =>
          member.environmentLabel === null ? [] : [member.environmentLabel],
        ),
      ),
    ].join(", ");
  const own = machines(project);
  const unique = own !== "" && namesakes.filter((other) => machines(other) === own).length === 1;
  return `${project.displayName} · ${unique ? own : project.workspaceRoot}`;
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
}): SidebarProjectBarProps {
  const entries = resolveStatusEntries({
    threads: input.threads,
    delegatedUnderParent: input.delegatedUnderParent,
    localLastVisitedAtById: input.localLastVisitedAtById,
    now: input.now,
    gt: input.gt,
    snoozedLabel: input.snoozedLabel,
  });
  const tiles: SidebarProjectBarTile[] = input.scopeGroups.map((group) => {
    const refKeys = new Set(
      group.memberProjectRefs.map((ref) => `${ref.environmentId}:${ref.projectId}`),
    );
    return {
      key: group.projectKey,
      name: tileName(group, input.scopeGroups),
      project: {
        environmentId: group.environmentId,
        workspaceRoot: group.workspaceRoot,
        title: group.title,
        faviconPath: group.faviconPath ?? null,
        projectIcon: group.projectIcon ?? null,
      },
      selected: input.projectScopeKeys.includes(group.projectKey),
      statuses: countStatuses(entries.filter((entry) => refKeys.has(entry.projectRefKey))),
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
  };
}
