import { createHash } from 'crypto';
import { getSettings } from './settings';
import { db } from '@tg-team-assistant/shared';

// Worksection Admin API v2: https://{domain}/api/admin/v2/?action=...&hash=MD5(params+key)
async function wsCall<T>(action: string, params: Record<string, string> = {}): Promise<T> {
  const { wsDomain, wsAdminKey } = await getSettings();
  const allParams = { action, ...params };

  // Hash = MD5(raw_param_string + api_key), where raw_param_string = "key=val&key=val"
  const rawParamStr = Object.entries(allParams).map(([k, v]) => `${k}=${v}`).join('&');
  const hash = createHash('md5').update(rawParamStr + wsAdminKey).digest('hex');

  const url = `https://${wsDomain}/api/admin/v2/?${new URLSearchParams({ ...allParams, hash })}`;
  console.log('[wsCall] action=%s rawParamStr=%s', action, rawParamStr);
  console.log('[wsCall] url=%s', url);
  const res = await fetch(url);
  const json = await res.json();
  console.log('[wsCall] response=%s', JSON.stringify(json).slice(0, 500));
  return json as T;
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

export async function refreshCache(): Promise<void> {
  const [projects, members] = await Promise.all([getProjects(), getMembers()]);

  await Promise.all([
    ...projects.map((p) =>
      db.taskWsProjectCache.upsert({
        where: { wsId: String(p.id) },
        update: { name: p.name, status: p.status ?? '' },
        create: { wsId: String(p.id), name: p.name, status: p.status ?? '', members: '[]' },
      }),
    ),
    ...members.map((m) =>
      db.taskWsUserCache.upsert({
        where: { email: m.email },
        update: { name: m.name },
        create: { email: m.email, name: m.name },
      }),
    ),
  ]);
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
  if (params.dateStart) body.date_begin = params.dateStart;
  if (params.dateEnd) body.date_end = params.dateEnd;
  if (params.priority != null) body.priority = String(params.priority);

  const res = await wsCall<WsSingleResponse<{ id: string }>>('add_task', body);
  if (res.status !== 'ok' || !res.data) {
    throw new Error(`WS add_task failed: ${JSON.stringify(res)}`);
  }
  return res.data;
}
