import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config';

const client = new Anthropic({ apiKey: config.anthropicApiKey });

export type ExtractedTask = {
  title: string;
  description?: string;
  wsProjectId?: string;
  wsAssigneeEmail?: string;
  dateEnd?: string; // YYYY-MM-DD
  priority?: number; // 1-4
  confidence: number; // 0-1
};

const EXTRACT_SYSTEM = `You are a task extraction assistant. Given a Telegram message, extract a work task if one is clearly described.
Return ONLY valid JSON with this shape:
{
  "title": "short imperative task title",
  "description": "optional details",
  "dateEnd": "YYYY-MM-DD or null",
  "priority": 2,
  "confidence": 0.9
}
priority: 1=critical, 2=high, 3=normal, 4=low. Default to 3.
confidence: how sure you are this is a real task (0-1). If < 0.5 the task will be skipped.
If there is no task, return {"confidence": 0}.`;

export async function extractTask(
  text: string,
  contextHint?: string,
): Promise<ExtractedTask | null> {
  const userContent = contextHint ? `Context: ${contextHint}\n\nMessage: ${text}` : text;

  const msg = await client.messages.create({
    model: config.claudeModel,
    max_tokens: 512,
    system: EXTRACT_SYSTEM,
    messages: [{ role: 'user', content: userContent }],
  });

  const raw = (msg.content[0] as { type: string; text: string }).text.trim();
  try {
    const parsed = JSON.parse(raw) as ExtractedTask;
    if (!parsed.confidence || parsed.confidence < 0.5) return null;
    if (!parsed.title) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function extractTasksFromBatch(
  messages: Array<{ text: string; fromName?: string }>,
): Promise<ExtractedTask[]> {
  const formatted = messages
    .map((m) => (m.fromName ? `${m.fromName}: ${m.text}` : m.text))
    .join('\n');

  const system = `You are a task extraction assistant analyzing a batch of Telegram messages from a work chat.
Extract all distinct work tasks mentioned. Return ONLY valid JSON array:
[{"title":"...","description":"...","dateEnd":"YYYY-MM-DD or null","priority":3,"confidence":0.8}]
If no tasks found return []. Skip tasks with confidence < 0.6.`;

  const msg = await client.messages.create({
    model: config.claudeModel,
    max_tokens: 1024,
    system,
    messages: [{ role: 'user', content: formatted }],
  });

  const raw = (msg.content[0] as { type: string; text: string }).text.trim();
  try {
    const parsed = JSON.parse(raw) as ExtractedTask[];
    return parsed.filter((t) => t.confidence >= 0.6 && t.title);
  } catch {
    return [];
  }
}
