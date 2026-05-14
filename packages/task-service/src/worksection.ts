import { createHash } from 'crypto';
import { config } from './config';
import { db } from '@tg-team-assistant/shared';

function wsHash(page: string): string {
  return createHash('md5').update(page + config.wsAdminKey).digest('hex');
}

async function wsGet<T>(action: string, params: Record<string, string> = {}): Promise<T> {
  const page = `/api/v2/${action}/`;
  const qs = new URLSearchParams(params).toString();
  const hash = wsHash(page);
  const url = `https://${config.wsDomain}${page}?${qs ? qs + '&' : ''}hash=${hash}`;
  const res = await fetch(url);
  return res.json() as Promise<T>;
}

async function wsPost<T>(action: string, params: Record<string, string> = {}): Promise<T> {
  const page = `/api/v2/${action}/`;
  const hash = wsHash(page);
  const body = new URLSearchParams({ ...params, hash });
  const res = await fetch(`https://${config.wsDomain}${page}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  return res.json() as Promise<T>;
}

export interface WsProject {
  id: string;
  name: string;
  status: string;
}

export interface WsMember {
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
  const res = await wsGet<WsListResponse<WsProject>>('getprojects');
  return res.data ?? [];
}

export async function getMembers(): Promise<WsMember[]> {
  const res = await wsGet<WsListResponse<WsMember>>('getusers');
  return res.data ?? [];
}

export async function refreshCache(): Promise<void> {
  const [projects, members] = await Promise.all([getProjects(), getMembers()]);

  await Promise.all([
    ...projects.map((p) =>
      db.taskWsProjectCache.upsert({
        where: { wsId: p.id },
        update: { name: p.name, status: p.status },
        create: { wsId: p.id, name: p.name, status: p.status, members: '[]' },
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
    page: `/projects/${params.projectId}/`,
    title: params.title,
  };
  if (params.description) body.text = params.description;
  if (params.assigneeEmail) body.email_user_to = params.assigneeEmail;
  if (params.dateStart) body.date_begin = params.dateStart;
  if (params.dateEnd) body.date_end = params.dateEnd;
  if (params.priority != null) body.priority = String(params.priority);

  const res = await wsPost<WsSingleResponse<{ id: string }>>('addtask', body);
  if (res.status !== 'ok' || !res.data) {
    throw new Error(`WS addtask failed: ${JSON.stringify(res)}`);
  }
  return res.data;
}
