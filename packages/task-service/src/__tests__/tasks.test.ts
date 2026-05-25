import { describe, it, expect } from 'vitest';
import { sortTasks, deadlineLabel, priorityLabel, formatTaskList } from '../handlers/tasks';
import type { WsTask } from '../worksection';

function makeTask(overrides: Partial<WsTask> = {}): WsTask {
  return {
    id: 1,
    name: 'Do something',
    status: 'active',
    priority: '5',
    user_to: { id: 42, email: 'user@example.com', name: 'User' },
    project: { id: 100, name: 'Project A' },
    ...overrides,
  };
}

// ── sortTasks() ───────────────────────────────────────────────────────────────

describe('sortTasks()', () => {
  it('sorts by deadline ascending', () => {
    const tasks = [
      makeTask({ id: 1, date_end: '2026-06-10' }),
      makeTask({ id: 2, date_end: '2026-05-20' }),
      makeTask({ id: 3, date_end: '2026-05-25' }),
    ];
    const sorted = sortTasks(tasks);
    expect(sorted.map((t) => t.id)).toEqual([2, 3, 1]);
  });

  it('sorts no-deadline tasks last', () => {
    const tasks = [
      makeTask({ id: 1, date_end: undefined }),
      makeTask({ id: 2, date_end: '2026-05-20' }),
    ];
    const sorted = sortTasks(tasks);
    expect(sorted[0].id).toBe(2);
    expect(sorted[1].id).toBe(1);
  });

  it('sorts by priority descending when deadlines are equal', () => {
    const tasks = [
      makeTask({ id: 1, date_end: '2026-05-25', priority: '3' }),
      makeTask({ id: 2, date_end: '2026-05-25', priority: '9' }),
      makeTask({ id: 3, date_end: '2026-05-25', priority: '5' }),
    ];
    const sorted = sortTasks(tasks);
    expect(sorted.map((t) => t.id)).toEqual([2, 3, 1]);
  });

  it('does not mutate the original array', () => {
    const tasks = [makeTask({ id: 1, date_end: '2026-06-10' }), makeTask({ id: 2, date_end: '2026-05-01' })];
    const original = [...tasks];
    sortTasks(tasks);
    expect(tasks[0].id).toBe(original[0].id);
  });
});

// ── deadlineLabel() ───────────────────────────────────────────────────────────

describe('deadlineLabel()', () => {
  const today = '2026-05-25';

  it('returns no-deadline marker when date_end is undefined', () => {
    expect(deadlineLabel(undefined, 'en', today)).toBe('—');
  });

  it('returns overdue label for past dates', () => {
    expect(deadlineLabel('2026-05-20', 'en', today)).toBe('🔴 Overdue');
  });

  it('returns today label when date equals today', () => {
    expect(deadlineLabel('2026-05-25', 'en', today)).toBe('🟡 Today');
  });

  it('returns N-days label for dates within 7 days', () => {
    expect(deadlineLabel('2026-05-28', 'en', today)).toBe('📅 3d');
  });

  it('returns formatted date for dates beyond 7 days', () => {
    expect(deadlineLabel('2026-06-10', 'en', today)).toBe('📅 2026-06-10');
  });

  it('uses uk locale strings', () => {
    const uk = deadlineLabel('2026-05-20', 'uk', today);
    const en = deadlineLabel('2026-05-20', 'en', today);
    expect(uk).not.toBe(en);
  });
});

// ── priorityLabel() ───────────────────────────────────────────────────────────

describe('priorityLabel()', () => {
  it('returns high label for priority >= 7', () => {
    expect(priorityLabel('7', 'en')).toBe('⚡⚡⚡');
    expect(priorityLabel('9', 'en')).toBe('⚡⚡⚡');
    expect(priorityLabel('10', 'en')).toBe('⚡⚡⚡');
  });

  it('returns medium label for priority 4–6', () => {
    expect(priorityLabel('4', 'en')).toBe('⚡⚡');
    expect(priorityLabel('5', 'en')).toBe('⚡⚡');
    expect(priorityLabel('6', 'en')).toBe('⚡⚡');
  });

  it('returns low label for priority 1–3', () => {
    expect(priorityLabel('1', 'en')).toBe('⚡');
    expect(priorityLabel('3', 'en')).toBe('⚡');
  });
});

// ── formatTaskList() ──────────────────────────────────────────────────────────

describe('formatTaskList()', () => {
  it('shows empty message when no tasks', () => {
    const text = formatTaskList([], '📋 <b>My Tasks</b>', 'en');
    expect(text).toContain('No active tasks');
    expect(text).toContain('📋');
  });

  it('includes task name and project', () => {
    const text = formatTaskList([makeTask()], '📋 <b>My Tasks</b>', 'en');
    expect(text).toContain('Do something');
    expect(text).toContain('Project A');
  });

  it('includes priority icon', () => {
    const text = formatTaskList([makeTask({ priority: '9' })], 'Title', 'en');
    expect(text).toContain('⚡⚡⚡');
  });

  it('tasks are sorted — earliest deadline appears first', () => {
    const tasks = [
      makeTask({ id: 1, name: 'Later task', date_end: '2026-06-10' }),
      makeTask({ id: 2, name: 'Earlier task', date_end: '2026-05-28' }),
    ];
    const text = formatTaskList(tasks, 'Title', 'en');
    expect(text.indexOf('Earlier task')).toBeLessThan(text.indexOf('Later task'));
  });
});
