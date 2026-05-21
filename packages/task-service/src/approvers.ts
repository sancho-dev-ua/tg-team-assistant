import { db } from '@tg-team-assistant/shared';
import { config } from './config';

export interface ResolvedApprover {
  wsUserId: string;
  wsGroupId: string;
  name: string;
  telegramUsername: string | null;
}

/**
 * Resolves MANAGER_PRESETS env entries against the WS user/group cache.
 * Entries whose email or team name don't match the cache are silently skipped
 * (handles stale config after team changes).
 */
export async function resolveEnvApprovers(): Promise<ResolvedApprover[]> {
  if (config.managerPresets.length === 0) return [];

  const emails = config.managerPresets.map((p) => p.email);
  const teamNames = [...new Set(config.managerPresets.map((p) => p.teamName))];

  const [users, groups] = await Promise.all([
    db.taskWsUserCache.findMany({ where: { email: { in: emails } } }),
    db.taskWsGroupCache.findMany({ where: { title: { in: teamNames } } }),
  ]);

  const userByEmail = new Map(users.map((u) => [u.email, u]));
  const groupByTitle = new Map(groups.map((g) => [g.title, g]));

  return config.managerPresets.flatMap((preset) => {
    const user = userByEmail.get(preset.email);
    const group = groupByTitle.get(preset.teamName);
    if (!user?.wsId || !group) return [];
    return [{
      wsUserId: user.wsId,
      wsGroupId: String(group.wsId),
      name: user.name,
      telegramUsername: user.telegramUsername ?? null,
    }];
  });
}

/** All approvers for a specific WS group (DB + env presets merged, deduped by wsUserId). */
export async function getApproversForGroup(wsGroupId: string): Promise<ResolvedApprover[]> {
  const [dbRows, envApprovers] = await Promise.all([
    db.teamApprover.findMany({ where: { wsGroupId } }),
    resolveEnvApprovers(),
  ]);

  const wsUserIds = [
    ...dbRows.map((r) => r.wsUserId),
    ...envApprovers.filter((e) => e.wsGroupId === wsGroupId).map((e) => e.wsUserId),
  ];
  const uniqueIds = [...new Set(wsUserIds)];
  if (uniqueIds.length === 0) return [];

  const users = await db.taskWsUserCache.findMany({ where: { wsId: { in: uniqueIds } } });
  const userMap = new Map(users.map((u) => [u.wsId!, u]));

  return uniqueIds.flatMap((id) => {
    const u = userMap.get(id);
    if (!u) return [];
    return [{ wsUserId: id, wsGroupId, name: u.name, telegramUsername: u.telegramUsername ?? null }];
  });
}

/** All configured approvers across every group (DB + env). */
export async function getAllApprovers(): Promise<ResolvedApprover[]> {
  const [dbRows, envApprovers] = await Promise.all([
    db.teamApprover.findMany(),
    resolveEnvApprovers(),
  ]);

  // Merge by wsGroupId+wsUserId key
  const seen = new Set<string>();
  const merged: { wsGroupId: string; wsUserId: string }[] = [];
  for (const r of [...dbRows, ...envApprovers]) {
    const key = `${r.wsGroupId}:${r.wsUserId}`;
    if (!seen.has(key)) { seen.add(key); merged.push(r); }
  }
  if (merged.length === 0) return [];

  const uniqueUserIds = [...new Set(merged.map((r) => r.wsUserId))];
  const users = await db.taskWsUserCache.findMany({ where: { wsId: { in: uniqueUserIds } } });
  const userMap = new Map(users.map((u) => [u.wsId!, u]));

  return merged.flatMap(({ wsGroupId, wsUserId }) => {
    const u = userMap.get(wsUserId);
    if (!u) return [];
    return [{ wsUserId, wsGroupId, name: u.name, telegramUsername: u.telegramUsername ?? null }];
  });
}

/**
 * Determines the approver to auto-assign for a task.
 *
 * Returns the single approver if there is exactly one total across all teams,
 * otherwise returns null (caller must present a picker).
 */
export async function autoAssignApprover(authorWsGroupId: string | null): Promise<ResolvedApprover | null> {
  const all = await getAllApprovers();
  if (all.length !== 1) return null;
  return all[0];
}

/**
 * Whether the "Change approver" button should be shown.
 * True when total configured approvers > 1.
 */
export async function shouldShowApproverPicker(authorWsGroupId: string | null): Promise<boolean> {
  const all = await getAllApprovers();
  return all.length > 1;
}
