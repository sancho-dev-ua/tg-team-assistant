import { describe, it, expect } from 'vitest';
import { buildCardText, buildKeyboard } from '../approval';
import type { TaskApproval } from '@prisma/client';

function makeTask(overrides: Partial<TaskApproval> = {}): TaskApproval {
  return {
    id: 1,
    title: 'Fix login bug',
    description: null,
    wsProjectId: null,
    wsProjectName: null,
    wsAssigneeEmail: null,
    wsAssigneeName: null,
    approverWsUserId: null,
    approverName: null,
    dateStart: null,
    dateEnd: null,
    priority: null,
    sourceType: 'DM',
    sourceForwardFrom: null,
    sourceChatId: BigInt(100),
    sourceMessageId: 1,
    sourceText: 'Fix login bug',
    authorTelegramId: null,
    verificationMsgId: null,
    aiConfidence: 0.85,
    status: 'PENDING',
    approvalMsgId: null,
    reviewedBy: null,
    reviewedAt: null,
    createdAt: new Date('2026-01-01'),
    ...overrides,
  };
}

describe('buildCardText()', () => {
  it('includes task id and title', () => {
    const text = buildCardText(makeTask());
    expect(text).toContain('#1');
    expect(text).toContain('Fix login bug');
  });

  it('shows source type label', () => {
    const text = buildCardText(makeTask({ sourceType: 'DM' }), 'en');
    expect(text).toContain('direct message');
  });

  it('shows project when present', () => {
    const text = buildCardText(makeTask({ wsProjectName: 'Alpha' }), 'en');
    expect(text).toContain('Alpha');
  });

  it('shows assignee when present', () => {
    const text = buildCardText(makeTask({ wsAssigneeName: 'Alice' }), 'en');
    expect(text).toContain('Alice');
  });

  it('shows due date when present', () => {
    const text = buildCardText(makeTask({ dateEnd: '2026-12-31' }), 'en');
    expect(text).toContain('2026-12-31');
  });

  it('shows description when present', () => {
    const text = buildCardText(makeTask({ description: 'Detailed description' }), 'en');
    expect(text).toContain('Detailed description');
  });

  it('shows AI confidence percentage', () => {
    const text = buildCardText(makeTask({ aiConfidence: 0.75 }));
    expect(text).toContain('75%');
  });

  it('omits optional fields when null', () => {
    const text = buildCardText(makeTask());
    expect(text).not.toContain('Project:');
    expect(text).not.toContain('Assignee:');
  });

  it('uses uk locale strings by default', () => {
    const textUk = buildCardText(makeTask());
    const textEn = buildCardText(makeTask(), 'en');
    expect(textUk).not.toBe(textEn);
  });
});

describe('buildKeyboard()', () => {
  it('returns two rows: action row and picker row', () => {
    const kb = buildKeyboard(7, 'en');
    expect(kb.inline_keyboard).toHaveLength(2);
    expect(kb.inline_keyboard[0]).toHaveLength(3);
    expect(kb.inline_keyboard[1]).toHaveLength(2);
  });

  it('callback_data contains the task id', () => {
    const kb = buildKeyboard(42, 'en');
    const data = kb.inline_keyboard[0].map((b) => b.callback_data);
    expect(data).toContain('task:approve:42');
    expect(data).toContain('task:edit:42');
    expect(data).toContain('task:reject:42');
  });

  it('shows select project button when no project set', () => {
    const kb = buildKeyboard(1, 'en', false);
    expect(kb.inline_keyboard[1][0].callback_data).toBe('task:pickproject:1');
    expect(kb.inline_keyboard[1][0].text).toContain('Select');
  });

  it('shows change project button when project is set', () => {
    const kb = buildKeyboard(1, 'en', true);
    expect(kb.inline_keyboard[1][0].text).toContain('Change');
  });

  it('shows select assignee button when no assignee set', () => {
    const kb = buildKeyboard(1, 'en', false, false);
    expect(kb.inline_keyboard[1][1].callback_data).toBe('task:pickassignee:1');
    expect(kb.inline_keyboard[1][1].text).toContain('Select');
  });

  it('shows change assignee button when assignee is set', () => {
    const kb = buildKeyboard(1, 'en', false, true);
    expect(kb.inline_keyboard[1][1].text).toContain('Change');
  });
});
