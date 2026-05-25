export const en: Record<string, string> = {
  // Start / help
  'start.welcome': 'Hello! I help create tasks in Worksection directly from Telegram.\n\nSend me a message or forward one — I will extract the task and send it for approval.',
  'start.help': '<b>Available commands:</b>\n/language — switch language (uk / en)\n/setup — configure Worksection, AI provider, schedule\n/team — show admins and managers\n/tasks — pending approval queue\n/chats — observed group chats\n/pending — unassigned users\n/sync — re-sync roles from Worksection\n\nOr just send/forward any message — I will extract tasks automatically.',
  'start.welcome_member': 'Hello! I help create tasks in Worksection directly from Telegram.\n\nSend me a message or forward one — I will extract the task and send it for your confirmation.',
  'start.help_member': '<b>Available commands:</b>\n/language — switch language (uk / en)\n\nOr just send/forward any message — I will extract tasks automatically.',
  'start.welcome_pending': '⏳ Your account is not yet linked to Worksection.\n\nA manager has been notified. Once your Telegram account is found in Worksection, you will receive a confirmation and can start submitting tasks.',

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

  // Verification card (author stage)
  'verify.card_title': '📋 Review your task',
  'verify.btn_submit': '✅ Submit for approval',
  'verify.btn_cancel': '❌ Cancel',
  'verify.submitted': '✅ Task submitted to manager for approval.',
  'verify.cancelled': '❌ Task cancelled.',
  'verify.not_author': '⛔ Only the task author can submit or cancel it.',
  'verify.already_processed': 'Task has already been processed.',
  'verify.approved_notice': '✅ Your task <b>{title}</b> was approved by the manager and created in Worksection.',
  'verify.rejected_notice': '❌ Your task <b>{title}</b> was rejected by the manager.',

  // UNASSIGNED user messages
  'user.unassigned': '⏳ Your account is not yet linked to Worksection. A manager has been notified.',
  'user.unassigned_manager': '⚠️ New user {mention}({name}) is not found in Worksection. Use /pending to manage unassigned users.',
  'user.role_assigned_team': '✅ Your account has been linked to Worksection as <b>Team Member</b>.\nYou can now submit tasks.',
  'user.role_assigned_client': '✅ Your account has been linked to Worksection as <b>Client</b>.\nYou can now submit tasks.',
  'user.role_promoted_manager': '✅ You have been granted <b>Manager</b> access.\nYou can now approve tasks and manage the team.',

  // Approver field and picker
  'approval.approver': 'Approver',
  'approval.no_approver': 'not assigned',
  'approval.btn_change_approver': '👤 Change approver',
  'approver.pick_title': 'Select approver:',
  'approver.pick_other_teams': '🔍 Other teams\' approvers',
  'approver.set_toast': '✅ Approver set',
  'approver.not_found': 'Approver not found',

  // Approval card buttons
  'approval.btn_approve': '✅ Approve',
  'approval.btn_edit': '✏️ Edit',
  'approval.btn_reject': '❌ Reject',
  'approval.btn_select_project': '📂 Select project',
  'approval.btn_change_project': '📂 Change project',
  'approval.btn_select_assignee': '👤 Select assignee',
  'approval.btn_change_assignee': '👤 Change assignee',
  'approval.btn_no_assignee': '🚫 No assignee',
  'approval.btn_back': '← Back',
  'approval.select_project': 'Select a project:',
  'approval.select_assignee': 'Select an assignee:',
  'approval.assignee_set': '✅ Assignee set',
  'approval.no_assignees': '⚠️ No users in cache — sync Worksection first',

  // Approval callback toasts
  'approval.not_found': 'Task not found',
  'approval.already_processed': 'Task already processed',
  'approval.no_project': '⚠️ Please select a project first',
  'approval.no_projects': '⚠️ No projects in cache — reconfigure WS settings',
  'approval.project_set': '✅ Project set',
  'approval.ws_error': '❌ Worksection error — please try again',
  'approval.approved_toast': '✅ Task created in Worksection',
  'approval.rejected_toast': '❌ Rejected',

  // Approval card status suffixes
  'approval.approved_label': '\n\n<b>✅ Created in Worksection</b>',
  'approval.rejected_label': '\n\n<b>❌ Rejected</b>',

  // Edit submenu
  'approval.edit_menu_title': '✏️ <b>Editing task #{id}</b>\n\nChoose a field to edit:',
  'approval.btn_edit_title': '✏️ Title',
  'approval.btn_edit_desc': '📝 Description',
  'approval.btn_edit_date': '📅 Due date',
  'approval.edit_ask_title': 'Enter new title:',
  'approval.edit_ask_desc': 'Enter new description:',
  'approval.edit_ask_date': 'Enter due date (YYYY-MM-DD or DD.MM.YYYY):',
  'approval.btn_clear_field': '🗑 Clear',
  'approval.field_saved': '✅ Updated',
  'approval.field_cleared': '✅ Field cleared',
  'approval.edit_invalid_date': '❌ Invalid date format. Use YYYY-MM-DD or DD.MM.YYYY',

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

  // Admin commands
  'admin.only': '⛔ This command is available to managers only.',
  'admin.team_title': '👥 <b>Team</b>\n\n{members}',
  'admin.team_title_select': '👥 <b>Team</b>\n\nSelect a member to view their tasks:',
  'admin.team_empty': 'Team is empty.',
  'admin.team_entry_admin': '🔑 Admin — {name}',
  'admin.team_entry_manager': '👤 Manager — {name}',
  'admin.team_entry_member': '👤 Member — {name}',
  'admin.team_entry_client': '🤝 Client — {name}',
  'admin.tasks_title': '📋 <b>Pending approval: {count}</b>',
  'admin.tasks_empty': '✅ No tasks pending approval.',
  'admin.user_not_found': '❌ User not found.',
  'admin.chats_title': '💬 <b>Observed chats</b>\n\n{list}',
  'admin.chats_empty': 'No observed chats.',
  'admin.chat_entry': '• <b>{title}</b>{ws}',
  'admin.chat_ws_linked': ' → {project}',
  'admin.pending_title': '👥 <b>Unassigned users: {count}</b>',
  'admin.pending_empty': '✅ No unassigned users.',
  'admin.btn_recheck': '🔄 Re-check',
  'admin.btn_delete_user': '🗑 Delete',
  'admin.recheck_found': '✅ {name} assigned',
  'admin.recheck_not_found': '⏳ Still not found in Worksection',
  'admin.user_deleted': '✅ User removed',
  'admin.sync_started': '🔄 Syncing roles from Worksection…',
  'admin.sync_done': '✅ Sync complete. {count} user(s) updated.',

  // Task list (WS tasks for a member)
  'menu.btn_my_tasks': '📋 My Tasks',
  'tasks.title_mine': '📋 <b>My Tasks</b>',
  'tasks.title_member': '📋 <b>Tasks: {name}</b>',
  'tasks.empty': '✅ No active tasks.',
  'tasks.no_ws_link': '⚠️ Your account is not linked to Worksection.',
  'tasks.overdue': '🔴 Overdue',
  'tasks.due_today': '🟡 Today',
  'tasks.due_days': '📅 {days}d',
  'tasks.due_date': '📅 {date}',
  'tasks.no_deadline': '—',
  'tasks.priority_high': '⚡⚡⚡',
  'tasks.priority_medium': '⚡⚡',
  'tasks.priority_low': '⚡',
  'tasks.ws_error': '❌ Failed to fetch tasks. Please try again.',

  // Navigation
  'nav.btn_back': '← Back',
  'nav.btn_menu': '🏠 Main menu',

  // Menu card buttons
  'menu.title': '📋 Menu',
  'menu.btn_tasks': '📋 Tasks',
  'menu.btn_team': '👥 Team',
  'menu.btn_chats': '💬 Chats',
  'menu.btn_pending': '⏳ Pending',
  'menu.btn_sync': '🔄 Sync',
  'menu.btn_setup': '⚙️ Setup',

  // Language switch
  'language.set': '✅ Language changed to <b>English</b>.',
  'language.invalid': 'Unsupported language. Available: <code>uk</code>, <code>en</code>',
  'language.usage': 'Usage: /language uk or /language en',

  // Errors
  'error.generic': 'Something went wrong. Please try again.',

  // Setup menu
  'setup.title': '⚙️ <b>Bot Configuration</b>\n\n{lines}',
  'setup.ws_ok': '🔌 Worksection: ✅ {domain}',
  'setup.ws_none': '🔌 Worksection: ❌ not configured',
  'setup.ai_status': '🤖 AI: {provider} / {model}',
  'setup.scan_status': '🕐 Scan: {time} ({tz})',
  'setup.btn_ws': '🔌 Worksection',
  'setup.btn_ai': '🤖 AI provider',
  'setup.btn_scan': '🕐 Schedule',
  'setup.btn_testws': '🧪 Test WS',
  'setup.btn_approvers': '🧑‍💼 Approvers',
  'setup.admin_only': '⛔ Setup commands are available to the administrator only.',
  'setup.approvers_title': '🧑‍💼 <b>Task Approvers</b>\n\nSelect who approves tasks for each team.\nTap a member to toggle (✅ = approver):',
  'setup.approvers_no_ws': '⚠️ Worksection is not configured. Set up the connection first.',
  'setup.approvers_fetch_error': '❌ Failed to load teams: {error}',
  'setup.approvers_team_section': '📁 {team}',
  'setup.approvers_save': '💾 Save',
  'setup.approvers_cancel': '✖️ Cancel',
  'setup.approvers_saved': '✅ Approvers updated.',
  'setup.approvers_cancelled': 'Cancelled.',
  'setup.approvers_status': '🧑‍💼 Approvers: {count}',
  'setup.approvers_env_note': 'ℹ️ Additional approvers set via MANAGER_PRESETS are not shown here.',

  // Worksection submenu
  'setup.ws_btn_domain': '🌐 Domain',
  'setup.ws_btn_key': '🔑 API Key',
  'setup.btn_save_input': '💾 Save',
  'setup.btn_cancel_input': '❌ Cancel',
  'setup.input_staged': '✏️ Value received (hidden). Press 💾 Save to apply.',
  'setup.ws_no_domain': '⚠️ Configure the Worksection domain first.',
  'setup.ws_domain_saved': '✅ Domain saved: <b>{domain}</b>',

  // Worksection setup flow
  'setup.ws_ask_domain': 'Enter the Worksection domain:\n<i>e.g. myteam.worksection.com</i>',
  'setup.ws_ask_key': 'Enter the administrator API key for <b>{domain}</b>:\n⚠️ The key is stored in the database.',
  'setup.ws_saved': '✅ Worksection configured: <b>{domain}</b>\nProjects: {projects}, Users: {users}',
  'setup.ws_error': '❌ Connection error: {error}\nCheck the domain and key.',

  // AI provider setup flow
  'setup.ai_choose': 'Choose an AI provider:',
  'setup.ai_btn_anthropic': 'Anthropic (Claude)',
  'setup.ai_btn_openai': 'OpenAI (GPT)',
  'setup.ai_ask_key': 'Enter the <b>{provider}</b> API key:\n⚠️ The key is stored in the database.',
  'setup.ai_ask_model': 'Enter the model name for <b>{provider}</b>:\n<i>Claude: claude-haiku-4-5-20251001, claude-sonnet-4-6\nOpenAI: gpt-4o-mini, gpt-4o</i>\n\nOr /skip for the default model.',
  'setup.ai_saved': '✅ AI configured: <b>{provider}</b> / <code>{model}</code>',

  // Scan schedule setup flow
  'setup.scan_ask_time': 'Current scan time: <b>{time}</b> ({tz})\n\nEnter new time in HH:MM format\n<i>e.g. 20:00</i>',
  'setup.scan_saved': '✅ Scan time updated: <b>{time}</b> ({tz})',
  'setup.scan_invalid': '❌ Invalid format. Enter time as HH:MM, e.g. <code>20:00</code>',

  // WS connection test
  'setup.testws_ok': '✅ Connection successful.\nProjects: {projects}, Users: {users}',
  'setup.testws_fail': '❌ Test failed: {error}',
};
