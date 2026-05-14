export const en: Record<string, string> = {
  // Start / help
  'start.welcome': 'Hello! I help create tasks in Worksection directly from Telegram.',
  'start.help': 'Send me a message or forward one — I will extract the tasks.',

  // Approval card fields
  'approval.new_task': 'New Task',
  'approval.source.dm': 'direct message',
  'approval.source.forward': 'forwarded from',
  'approval.source.mention': 'mention in chat',
  'approval.source.nightly_scan': 'nightly scan',
  'approval.title': 'Title',
  'approval.project': 'Project',
  'approval.assignee': 'Assignee',
  'approval.due_date': 'Due date',
  'approval.description': 'Description',

  // Approval card buttons
  'approval.btn_approve': '✅ Approve',
  'approval.btn_edit': '✏️ Edit',
  'approval.btn_reject': '❌ Reject',

  // Approval callback toasts
  'approval.not_found': 'Task not found',
  'approval.already_processed': 'Task already processed',
  'approval.no_project': '⚠️ Please set a project via "Edit" first',
  'approval.ws_error': '❌ Worksection error — please try again',
  'approval.approved_toast': '✅ Task created in Worksection',
  'approval.rejected_toast': '❌ Rejected',

  // Approval card status suffixes
  'approval.approved_label': '\n\n<b>✅ Created in Worksection</b>',
  'approval.rejected_label': '\n\n<b>❌ Rejected</b>',

  // Edit prompt
  'approval.edit_prompt': '✏️ Editing task #{id}\n\nEnter new data in the format:\n<code>Title\nDescription (optional)\nProject ID (optional)</code>',

  // Chat observation
  'chat.bot_added': '🤖 Bot added to chat <b>{title}</b>.\n\n{observe_prompt}',
  'chat.observe_prompt': 'Should I observe this chat for task extraction?',
  'chat.observe_added': '✅ Chat <b>{title}</b> is now being observed for tasks.',
  'chat.observe_declined': 'OK, ignoring this chat.',
  'chat.btn_yes': '✅ Yes',
  'chat.btn_no': '❌ No',
  'chat.project_suggest': 'Suggest linking to project: {project}. Confirm?',

  // Incoming message responses
  'message.not_a_task': 'This does not look like a task. Please describe it in more detail.',
  'message.task_submitted': '✅ Task sent to admin for approval.',

  // Access control
  'callback.admin_only': '⛔ Only the administrator can do this',

  // Nightly scan
  'scan.complete': '🌙 Nightly scan complete.\nFound {count} tasks across {chats} chats.',
  'scan.summary': 'Found {count} potential tasks across {chats} chats.',

  // Errors
  'error.generic': 'Something went wrong. Please try again.',
};
