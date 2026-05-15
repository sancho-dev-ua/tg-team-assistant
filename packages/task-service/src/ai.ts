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
  "description": "...",
  "projectId": "..." or null,
  "projectName": "..." or null,
  "assigneeEmail": "..." or null,
  "assigneeName": "..." or null,
  "dateEnd": "YYYY-MM-DD" or null,
  "priority": 10|50|100 or null
}

Priority: 10=low, 50=normal, 100=high.
Set isTask=true if the message describes, requests, or instructs any work to be done.
Only match projects and assignees from the lists above — never invent values.
Names may appear in inflected forms (e.g. "Наталії" → "Наталія", "Олексія" → "Олексій"). Match to the closest name in the list; always return BOTH the full name and email from the list.
title: short imperative phrase describing the core work (e.g. "Провести аудит сайту"). Do NOT include assignee or requester names in the title.
description: always write a clean task description (never null). Expand the title into one or two full sentences describing what needs to be done and why (if known). Do NOT copy the original message verbatim. Omit phrases like "create a task for X" or "please do".

Message:
${text}`;

  const raw = await callAI(prompt, 512);
  const parsed = parseJsonBlock<Partial<ExtractedTask>>(raw, {});

  // Server-side fallback: if AI matched a name but dropped the email, look it up in cache
  let assigneeName = parsed.assigneeName ?? undefined;
  let assigneeEmail = parsed.assigneeEmail ?? undefined;
  if (assigneeName && !assigneeEmail) {
    const users = await db.taskWsUserCache.findMany();
    const needle = assigneeName.split(' ')[0].toLowerCase();
    const match = users.find((u) => u.name.toLowerCase().startsWith(needle));
    if (match) {
      assigneeName = match.name;
      assigneeEmail = match.email;
    }
  }

  return {
    isTask: parsed.isTask ?? false,
    confidence: parsed.confidence ?? 0,
    title: parsed.title ?? text.slice(0, 100),
    description: parsed.description ?? undefined,
    projectId: parsed.projectId ?? undefined,
    projectName: parsed.projectName ?? undefined,
    assigneeEmail,
    assigneeName,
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
    "description": "...",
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
