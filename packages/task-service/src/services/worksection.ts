import { createHash } from 'crypto';
import { config } from '../config';
import { db } from '@tg-team-assistant/shared';

const BASE = `https://${config.wsDomain}/api/admin/v2`;

function sign(action: string, page: string, adminKey: string): string {
  return createHash('md5')
    .update(page + action + adminKey)
    .digest('hex');
}

async function wsRequest<T>(
  action: string,
  page: string,
  extra: Record<string, string> = {},
): Promise<T> {
  const hash = sign(action, page, config.wsAdminKey);
  const params = new URLSearchParams({ action, page, hash, ...extra });
  const res = await fetch(`${BASE}/?${params}`);
  if (!res.ok) throw new Error(`Worksection API error: ${res.status}`);
  const json = (await res.json()) as { status: string; data: T };
  if (json.status !== 'ok') throw new Error(`Worksection error: ${JSON.stringify(json)}`);
  return json.data;
}

export type WsProject = {
  id: string;
  name: string;
  status: string;
  members?: WsMember[];
};

export type WsMember = {
  email: string;
  name: string;
};

export async function getProjects(): Promise<WsProject[]> {
  const data = await wsRequest<WsProject[]>('get_projects', '/');
  return data ?? [];
}

export async function refreshProjectCache(): Promise<void> {
  const projects = await getProjects();
  for (const p of projects) {
    const members = (p.members ?? []).map((m) => JSON.stringify(m)).join('|');
    await db.taskWsProjectCache.upsert({
      where: { wsId: p.id },
      create: { wsId: p.id, name: p.name, status: p.status, members },
      update: { name: p.name, status: p.status, members },
    });
    for (const m of p.members ?? []) {
      await db.taskWsUserCache.upsert({
        where: { email: m.email },
        create: { email: m.email, name: m.name },
        update: { name: m.name },
      });
    }
  }
}

export async function getCachedProjects(): Promise<WsProject[]> {
  const rows = await db.taskWsProjectCache.findMany();
  return rows.map((r: { wsId: string; name: string; status: string; members: string }) => ({
    id: r.wsId,
    name: r.name,
    status: r.status,
    members: r.members
      ? r.members.split('|').map((s: string) => JSON.parse(s) as WsMember)
      : [],
  }));
}

export type CreateTaskParams = {
  title: string;
  description?: string;
  wsProjectId: string;
  wsAssigneeEmail?: string;
  dateStart?: string;
  dateEnd?: string;
  priority?: number;
};

export async function createTask(params: CreateTaskParams): Promise<string> {
  const extra: Record<string, string> = {
    project_id: params.wsProjectId,
    title: params.title,
  };
  if (params.description) extra['text'] = params.description;
  if (params.wsAssigneeEmail) extra['assigned_to'] = params.wsAssigneeEmail;
  if (params.dateStart) extra['datestart'] = params.dateStart;
  if (params.dateEnd) extra['dateend'] = params.dateEnd;
  if (params.priority) extra['priority'] = String(params.priority);

  const taskId = await wsRequest<string>('add_task', `/${params.wsProjectId}/`, extra);
  return taskId;
}

export async function getProjectTasks(wsProjectId: string): Promise<string[]> {
  const data = await wsRequest<Array<{ title: string }>>('get_tasks', `/${wsProjectId}/`);
  return (data ?? []).map((t) => t.title);
}
