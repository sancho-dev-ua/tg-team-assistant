import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { getSettings } from './settings';
import { db } from '@tg-team-assistant/shared';

// ── Common AI call ────────────────────────────────────────────────────────────

async function callAI(prompt: string, maxTokens = 512): Promise<string> {
  const settings = await getSettings();

  if (settings.aiProvider === 'openai') {
    const client = new OpenAI({ apiKey: settings.aiApiKey });
    const response = await client.chat.completions.create({
      model: settings.aiModel,
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: prompt }],
    });
    return response.choices[0]?.message.content ?? '';
  }

  // Anthropic (default)
  const client = new Anthropic({ apiKey: settings.aiApiKey });
  const response = await client.messages.create({
    model: settings.aiModel,
    max_tokens: maxTokens,
    messages: [{ role: 'user', content: prompt }],
  });
  return response.content[0].type === 'text' ? response.content[0].text : '';
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ExtractedTask {
  isTask: boolean;
  confidence: number;
  title: string;
  description?: string;
  projectId?: string;
  projectName?: string;
  assigneeEmail?: string;
  assigneeName?: string;
  dateEnd?: string;
  priority?: number;
}

export interface BatchExtractedTask extends ExtractedTask {
  sourceText: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

async function buildWsContext(): Promise<string> {
  const [projects, users] = await Promise.all([
    db.taskWsProjectCache.findMany(),
    db.taskWsUserCache.findMany(),
  ]);
  const projectList = projects.map((p) => `  - ${p.name} (id: ${p.wsId})`).join('\n') || '  (none cached)';
  const userList = users.map((u) => `  - ${u.name} <${u.email}>`).join('\n') || '  (none cached)';
  return `Available Worksection projects:\n${projectList}\n\nAvailable assignees:\n${userList}`;
}

function parseJsonBlock<T>(text: string, fallback: T): T {
  try {
    const match = text.match(/```json\s*([\s\S]*?)```/) ?? text.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    return JSON.parse(match?.[1] ?? match?.[0] ?? String(fallback));
  } catch {
    return fallback;
  }
}

// ── Single message extraction ─────────────────────────────────────────────────

export async function extractTask(
  text: string,
  opts: { forwardFrom?: string; source?: string } = {},
): Promise<ExtractedTask> {
  const wsContext = await buildWsContext();
  const today = new Date().toISOString().slice(0, 10);

  const contextLines = [
    opts.forwardFrom ? `Forwarded from: ${opts.forwardFrom}` : '',
    opts.source ? `Source context: ${opts.source}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const prompt = `Today: ${today}
${contextLines}

${wsContext}

Analyze the message and extract task information. Reply ONLY with JSON:
{
  "isTask": true|false,
  "confidence": 0.0-1.0,
  "title": "...",
  "description": "..." or null,
  "projectId": "..." or null,
  "projectName": "..." or null,
  "assigneeEmail": "..." or null,
  "assigneeName": "..." or null,
  "dateEnd": "YYYY-MM-DD" or null,
  "priority": 10|50|100 or null
}

Priority: 10=low, 50=normal, 100=high.
Set isTask=false if the message is not a work task.
Only match projects and assignees from the lists above — never invent values.
If you identify an assignee by name (even just a first name), find the best matching person in the assignee list and return BOTH their full name and email. Only return null for assignee if no reasonable match exists at all.

Message:
${text}`;

  const raw = await callAI(prompt, 512);
  const parsed = parseJsonBlock<Partial<ExtractedTask>>(raw, {});

  return {
    isTask: parsed.isTask ?? false,
    confidence: parsed.confidence ?? 0,
    title: parsed.title ?? text.slice(0, 100),
    description: parsed.description ?? undefined,
    projectId: parsed.projectId ?? undefined,
    projectName: parsed.projectName ?? undefined,
    assigneeEmail: parsed.assigneeEmail ?? undefined,
    assigneeName: parsed.assigneeName ?? undefined,
    dateEnd: parsed.dateEnd ?? undefined,
    priority: parsed.priority ?? undefined,
  };
}

// ── Batch extraction (nightly scan) ──────────────────────────────────────────

export async function extractTasksBatch(
  messages: Array<{ text: string; fromName?: string }>,
): Promise<BatchExtractedTask[]> {
  if (messages.length === 0) return [];

  const wsContext = await buildWsContext();
  const today = new Date().toISOString().slice(0, 10);

  const prompt = `Today: ${today}

${wsContext}

From the following chat messages identify any work tasks. Reply ONLY with a JSON array of tasks:
[
  {
    "isTask": true,
    "confidence": 0.0-1.0,
    "title": "...",
    "description": "..." or null,
    "projectId": "..." or null,
    "projectName": "..." or null,
    "assigneeEmail": "..." or null,
    "assigneeName": "..." or null,
    "dateEnd": "YYYY-MM-DD" or null,
    "priority": 10|50|100 or null,
    "sourceText": "verbatim excerpt from the message"
  }
]

Return [] if no tasks are found. Only match projects and assignees from the lists above.

Messages:
${JSON.stringify(messages, null, 2)}`;

  const raw = await callAI(prompt, 2048);
  return parseJsonBlock<BatchExtractedTask[]>(raw, []);
}
