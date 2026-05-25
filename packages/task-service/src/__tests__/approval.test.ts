import { describe, it, expect } from 'vitest';
import {
  buildCardText,
  buildKeyboard,
  buildVerificationText,
  buildVerificationKeyboard,
  buildProjectKeyboard,
  buildAssigneeKeyboard,
  buildProjectReplyKeyboard,
  buildAssigneeReplyKeyboard,
  buildApproverPickerKeyboard,
  buildTaskActionsReplyKeyboard,
  buildEditSubmenuKeyboard,
} from '../approval';
import type { ResolvedApprover } from '../approvers';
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

describe('buildVerificationText()', () => {
  it('includes task id and title', () => {
    const text = buildVerificationText(makeTask());
    expect(text).toContain('#1');
    expect(text).toContain('Fix login bug');
  });

  it('shows approver name when set', () => {
    const text = buildVerificationText(makeTask({ approverName: 'Bob' }), 'en');
    expect(text).toContain('Bob');
  });

  it('shows "not assigned" when approver is null', () => {
    const text = buildVerificationText(makeTask({ approverName: null }), 'en');
    expect(text).toContain('not assigned');
  });

  it('shows optional fields when present', () => {
    const text = buildVerificationText(
      makeTask({ wsProjectName: 'Alpha', wsAssigneeName: 'Alice', dateEnd: '2026-06-01', description: 'Details' }),
      'en',
    );
    expect(text).toContain('Alpha');
    expect(text).toContain('Alice');
    expect(text).toContain('2026-06-01');
    expect(text).toContain('Details');
  });

  it('omits optional fields when null', () => {
    const text = buildVerificationText(makeTask(), 'en');
    expect(text).not.toContain('Project:');
    expect(text).not.toContain('Assignee:');
  });

  it('shows AI confidence', () => {
    const text = buildVerificationText(makeTask({ aiConfidence: 0.9 }));
    expect(text).toContain('90%');
  });
});

describe('buildVerificationKeyboard()', () => {
  it('returns two rows by default: actions and pickers', () => {
    const kb = buildVerificationKeyboard(5, 'en');
    expect(kb.inline_keyboard).toHaveLength(2);
    expect(kb.inline_keyboard[0]).toHaveLength(3);
  });

  it('callback_data contains task id', () => {
    const kb = buildVerificationKeyboard(5, 'en');
    const row0 = kb.inline_keyboard[0].map((b) => b.callback_data);
    expect(row0).toContain('task:submit:5');
    expect(row0).toContain('task:cancel:5');
  });

  it('adds approver picker row when showApproverPicker is true', () => {
    const kb = buildVerificationKeyboard(5, 'en', undefined, true);
    expect(kb.inline_keyboard).toHaveLength(3);
    expect(kb.inline_keyboard[2][0].callback_data).toBe('task:vpickapprover:5');
  });

  it('shows change project when project already set', () => {
    const kb = buildVerificationKeyboard(5, 'en', { wsProjectId: 'proj-1', wsAssigneeEmail: null });
    expect(kb.inline_keyboard[1][0].text).toContain('Change');
  });

  it('shows select project when no project set', () => {
    const kb = buildVerificationKeyboard(5, 'en', { wsProjectId: null, wsAssigneeEmail: null });
    expect(kb.inline_keyboard[1][0].text).toContain('Select');
  });
});

describe('buildProjectKeyboard()', () => {
  const projects = [
    { wsId: 'p1', name: 'Alpha' },
    { wsId: 'p2', name: 'Beta' },
  ];

  it('has one row per project plus a back button row', () => {
    const kb = buildProjectKeyboard(3, projects, 'en');
    expect(kb.inline_keyboard).toHaveLength(3);
  });

  it('callback_data encodes task id and project wsId', () => {
    const kb = buildProjectKeyboard(3, projects, 'en');
    expect(kb.inline_keyboard[0][0].callback_data).toBe('task:setproject:3:p1');
    expect(kb.inline_keyboard[1][0].callback_data).toBe('task:setproject:3:p2');
  });

  it('last row is back button pointing to task card', () => {
    const kb = buildProjectKeyboard(3, projects, 'en');
    const last = kb.inline_keyboard[kb.inline_keyboard.length - 1][0];
    expect(last.callback_data).toBe('task:card:3');
  });
});

describe('buildAssigneeKeyboard()', () => {
  const users = [
    { email: 'a@x.com', name: 'Alice' },
    { email: 'b@x.com', name: 'Bob' },
  ];

  it('includes no-assignee option as first row', () => {
    const kb = buildAssigneeKeyboard(4, users, 'en');
    expect(kb.inline_keyboard[0][0].callback_data).toBe('task:setassignee:4:-');
  });

  it('includes a row per user', () => {
    const kb = buildAssigneeKeyboard(4, users, 'en');
    const cbs = kb.inline_keyboard.map((r) => r[0].callback_data);
    expect(cbs).toContain('task:setassignee:4:a@x.com');
    expect(cbs).toContain('task:setassignee:4:b@x.com');
  });

  it('skips users whose callback_data would exceed 64 chars', () => {
    const longEmail = 'verylongemailaddress'.repeat(4) + '@example.com';
    const kb = buildAssigneeKeyboard(4, [{ email: longEmail, name: 'X' }], 'en');
    const cbs = kb.inline_keyboard.map((r) => r[0].callback_data);
    expect(cbs.some((c) => c.includes(longEmail))).toBe(false);
  });

  it('last row is back button', () => {
    const kb = buildAssigneeKeyboard(4, users, 'en');
    const last = kb.inline_keyboard[kb.inline_keyboard.length - 1][0];
    expect(last.callback_data).toBe('task:card:4');
  });
});

describe('buildApproverPickerKeyboard()', () => {
  function makeApprover(name: string, wsUserId = '1'): ResolvedApprover {
    return { wsUserId, wsGroupId: 'g1', name, telegramUsername: null };
  }

  it('has one row per approver plus back row', () => {
    const kb = buildApproverPickerKeyboard(9, [makeApprover('Alice'), makeApprover('Bob', '2')], false, 'en');
    expect(kb.inline_keyboard).toHaveLength(3); // 2 approvers + back
  });

  it('callback_data encodes task id and wsUserId', () => {
    const kb = buildApproverPickerKeyboard(9, [makeApprover('Alice', '42')], false, 'en');
    expect(kb.inline_keyboard[0][0].callback_data).toBe('task:vsetapprover:9:42');
  });

  it('adds other-teams button when hasOtherTeams is true', () => {
    const kb = buildApproverPickerKeyboard(9, [makeApprover('Alice')], true, 'en');
    const cbs = kb.inline_keyboard.map((r) => r[0].callback_data);
    expect(cbs).toContain('task:vallapprovers:9');
  });

  it('omits other-teams button when hasOtherTeams is false', () => {
    const kb = buildApproverPickerKeyboard(9, [makeApprover('Alice')], false, 'en');
    const cbs = kb.inline_keyboard.map((r) => r[0].callback_data);
    expect(cbs).not.toContain('task:vallapprovers:9');
  });

  it('last row is back to verification card', () => {
    const kb = buildApproverPickerKeyboard(9, [], false, 'en');
    const last = kb.inline_keyboard[kb.inline_keyboard.length - 1][0];
    expect(last.callback_data).toBe('task:vcard:9');
  });
});

describe('buildProjectReplyKeyboard()', () => {
  it('has one row per project plus back row', () => {
    const kb = buildProjectReplyKeyboard([{ wsId: 'p1', name: 'Alpha' }, { wsId: 'p2', name: 'Beta' }], 'en') as { keyboard: {text: string}[][] };
    expect(kb.keyboard).toHaveLength(3);
    expect(kb.keyboard[0][0].text).toBe('Alpha');
  });
});

describe('buildAssigneeReplyKeyboard()', () => {
  it('starts with no-assignee row and ends with back row', () => {
    const kb = buildAssigneeReplyKeyboard([{ email: 'a@x.com', name: 'Alice' }], 'en') as { keyboard: {text: string}[][] };
    expect(kb.keyboard[0][0].text).toContain('No');
    expect(kb.keyboard[kb.keyboard.length - 1][0].text).toContain('Back');
  });

  it('has one row per user in the middle', () => {
    const kb = buildAssigneeReplyKeyboard([{ email: 'a@x.com', name: 'Alice' }], 'en') as { keyboard: {text: string}[][] };
    expect(kb.keyboard[1][0].text).toBe('Alice');
  });
});

describe('buildTaskActionsReplyKeyboard()', () => {
  it('has 3 rows: actions, pickers, home', () => {
    const kb = buildTaskActionsReplyKeyboard({ wsProjectId: null, wsAssigneeEmail: null }, 'en') as { keyboard: {text: string}[][] };
    expect(kb.keyboard).toHaveLength(3);
    expect(kb.keyboard[0]).toHaveLength(3);
  });

  it('shows Select project when no project set', () => {
    const kb = buildTaskActionsReplyKeyboard({ wsProjectId: null, wsAssigneeEmail: null }, 'en') as { keyboard: {text: string}[][] };
    expect(kb.keyboard[1][0].text).toContain('Select');
  });

  it('shows Change project when project is set', () => {
    const kb = buildTaskActionsReplyKeyboard({ wsProjectId: 'p1', wsAssigneeEmail: null }, 'en') as { keyboard: {text: string}[][] };
    expect(kb.keyboard[1][0].text).toContain('Change');
  });
});

describe('buildEditSubmenuKeyboard()', () => {
  it('has 3 rows: title+desc, date, back', () => {
    const kb = buildEditSubmenuKeyboard('en') as { keyboard: {text: string}[][] };
    expect(kb.keyboard).toHaveLength(3);
  });

  it('includes title, description, date and back buttons', () => {
    const kb = buildEditSubmenuKeyboard('en') as { keyboard: {text: string}[][] };
    const allText = kb.keyboard.flat().map((b) => b.text);
    expect(allText.some((t) => t.includes('Title'))).toBe(true);
    expect(allText.some((t) => t.includes('Description'))).toBe(true);
    expect(allText.some((t) => t.includes('date') || t.includes('Date'))).toBe(true);
    expect(allText.some((t) => t.includes('Back') || t.includes('Назад'))).toBe(true);
  });
});
