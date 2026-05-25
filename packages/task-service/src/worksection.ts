import { createHash } from 'crypto';
import { getSettings } from './settings';
import { db } from '@tg-team-assistant/shared';

// Worksection Admin API v2: https://{domain}/api/admin/v2/?action=...&hash=MD5(params+key)
async function wsCall<T>(action: string, params: Record<string, string> = {}): Promise<T> {
  const { wsDomain, wsAdminKey } = await getSettings();
  const allParams = { action, ...params };

  // Hash = MD5(raw_param_string + api_key), raw values (not URL-encoded).
  // IMPORTANT: The URL must also use the raw (non-encoded) param string.
  // Worksection verifies the hash against the literal query string it receives,
  // so URL-encoding the values (via URLSearchParams) would cause a mismatch
  // because Worksection re-encodes after decoding before computing its hash.
  const rawParamStr = Object.entries(allParams).map(([k, v]) => `${k}=${v}`).join('&');
  const hash = createHash('md5').update(rawParamStr + wsAdminKey).digest('hex');

  const url = `https://${wsDomain}/api/admin/v2/?${rawParamStr}&hash=${hash}`;
  const res = await fetch(url);
  return res.json() as Promise<T>;
}

export interface WsProject {
  id: number;
  name: string;
  status: string | null;
}

export interface WsMember {
  id: number;
  email: string;
  name: string;
  role?: string;   // WS role: 'owner' | 'admin' | 'manager' | 'executor' | 'user' etc.
  group?: string;
  services?: { chats?: Record<string, string> | unknown[]; socials?: unknown[] };
}

export interface WsGroup {
  id: number;
  title: string;
  client: number;
}

interface WsListResponse<T> {
  status: string;
  data?: T[];
}

interface WsSingleResponse<T> {
  status: string;
  data?: T;
}

export async function getProjects(): Promise<WsProject[]> {
  const res = await wsCall<WsListResponse<WsProject>>('get_projects');
  return res.data ?? [];
}

export async function getMembers(): Promise<WsMember[]> {
  const res = await wsCall<WsListResponse<WsMember>>('get_users');
  return res.data ?? [];
}

export async function getGroups(): Promise<WsGroup[]> {
  const res = await wsCall<WsListResponse<WsGroup>>('get_user_groups');
  return res.data ?? [];
}

export interface WsTask {
  id: number;
  name: string;
  status: 'active' | 'done';
  priority: string;  // "1"–"10", higher = more urgent
  user_to: { id: number; email: string; name: string };
  project: { id: number; name: string };
  date_end?: string;  // "YYYY-MM-DD"
}

export async function getMemberTasks(email: string): Promise<WsTask[]> {
  const res = await wsCall<WsListResponse<WsTask>>('search_tasks', { email_user_to: email });
  return (res.data ?? []).filter((t) => t.status === 'active');
}

/** Extract @username from a WS Telegram URL like tg://resolve?domain=@Username */
function parseTelegramUsername(member: WsMember): string | null {
  const chats = member.services?.chats;
  if (!chats || Array.isArray(chats)) return null;
  const tgUrl = (chats as Record<string, string>)['Telegram'];
  if (!tgUrl) return null;
  const match = tgUrl.match(/domain=@(\w+)/i);
  return match ? match[1].toLowerCase() : null;
}

export async function refreshCache(): Promise<void> {
  const [projects, members, groups] = await Promise.all([getProjects(), getMembers(), getGroups()]);

  // Build lookup maps from group title
  const groupClientMap = new Map(groups.map((g) => [g.title.toLowerCase(), g.client === 1]));
  const groupIdMap = new Map(groups.map((g) => [g.title.toLowerCase(), g.id]));

  await Promise.all([
    ...groups.map((g) =>
      db.taskWsGroupCache.upsert({
        where: { wsId: g.id },
        update: { title: g.title, isClient: g.client === 1 },
        create: { wsId: g.id, title: g.title, isClient: g.client === 1 },
      }),
    ),
    ...projects.map((p) =>
      db.taskWsProjectCache.upsert({
        where: { wsId: String(p.id) },
        update: { name: p.name, status: p.status ?? '' },
        create: { wsId: String(p.id), name: p.name, status: p.status ?? '', members: '[]' },
      }),
    ),
    ...members.map((m) => {
      const telegramUsername = parseTelegramUsername(m);
      const isClient = m.group ? (groupClientMap.get(m.group.toLowerCase()) ?? false) : false;
      const wsGroupId = m.group ? (groupIdMap.get(m.group.toLowerCase()) ?? null) : null;
      const wsRole = m.role ?? null;
      const wsId = String(m.id);
      return db.taskWsUserCache.upsert({
        where: { email: m.email },
        update: { wsId, name: m.name, telegramUsername, isClient, wsGroupId, wsRole },
        create: { email: m.email, wsId, name: m.name, telegramUsername, isClient, wsGroupId, wsRole },
      });
    }),
  ]);
}

/** Convert YYYY-MM-DD → DD.MM.YYYY as required by Worksection API */
function toWsDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

/** Map our internal priority (10/50/100) to Worksection scale (0–10) */
function wsPriority(p: number): number {
  if (p <= 10) return 3;
  if (p <= 50) return 5;
  return 9;
}

export interface CreateTaskParams {
  projectId: string;
  title: string;
  description?: string;
  assigneeEmail?: string;
  dateStart?: string;
  dateEnd?: string;
  priority?: number;
}

export async function createTask(params: CreateTaskParams): Promise<{ id: string }> {
  const body: Record<string, string> = {
    id_project: params.projectId,
    title: params.title,
  };
  if (params.description) body.text = params.description;
  if (params.assigneeEmail) body.email_user_to = params.assigneeEmail;
  if (params.dateStart) body.datestart = toWsDate(params.dateStart);
  if (params.dateEnd) body.dateend = toWsDate(params.dateEnd);
  if (params.priority != null) body.priority = String(wsPriority(params.priority));

  const res = await wsCall<WsSingleResponse<{ id: string }>>('post_task', body);
  if (res.status !== 'ok' || !res.data) {
    throw new Error(`WS post_task failed: ${JSON.stringify(res)}`);
  }
  return res.data;
}
