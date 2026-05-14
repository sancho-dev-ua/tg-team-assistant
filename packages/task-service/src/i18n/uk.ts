export const uk: Record<string, string> = {
  // Start / help
  'start.welcome': 'Вітаю! Я допоможу створювати завдання у Worksection прямо з Telegram.',
  'start.help': 'Надішліть мені повідомлення або перешліть його — я витягну завдання.',

  // Approval card fields
  'approval.new_task': 'Нове завдання',
  'approval.source.dm': 'особисте повідомлення',
  'approval.source.forward': 'переслано від',
  'approval.source.mention': 'згадка в чаті',
  'approval.source.nightly_scan': 'нічне сканування',
  'approval.title': 'Назва',
  'approval.project': 'Проєкт',
  'approval.assignee': 'Виконавець',
  'approval.due_date': 'Дедлайн',
  'approval.description': 'Опис',

  // Approval card buttons
  'approval.btn_approve': '✅ Підтвердити',
  'approval.btn_edit': '✏️ Редагувати',
  'approval.btn_reject': '❌ Відхилити',

  // Approval callback toasts
  'approval.not_found': 'Завдання не знайдено',
  'approval.already_processed': 'Завдання вже оброблено',
  'approval.no_project': '⚠️ Спочатку вкажіть проєкт через «Редагувати»',
  'approval.ws_error': '❌ Помилка Worksection — спробуйте ще раз',
  'approval.approved_toast': '✅ Завдання створено у Worksection',
  'approval.rejected_toast': '❌ Відхилено',

  // Approval card status suffixes
  'approval.approved_label': '\n\n<b>✅ Створено у Worksection</b>',
  'approval.rejected_label': '\n\n<b>❌ Відхилено</b>',

  // Edit prompt
  'approval.edit_prompt': "✏️ Редагування завдання #{id}\n\nВведіть нові дані у форматі:\n<code>Назва\nОпис (необов'язково)\nID проєкту (необов'язково)</code>",

  // Chat observation
  'chat.bot_added': '🤖 Бот доданий до чату <b>{title}</b>.\n\n{observe_prompt}',
  'chat.observe_prompt': 'Спостерігати за цим чатом для визначення завдань?',
  'chat.observe_added': '✅ Чат <b>{title}</b> тепер спостерігається для визначення завдань.',
  'chat.observe_declined': 'Добре, ігноруємо цей чат.',
  'chat.btn_yes': '✅ Так',
  'chat.btn_no': '❌ Ні',
  'chat.project_suggest': "Пропоную пов'язати з проєктом: {project}. Підтверджуєте?",

  // Incoming message responses
  'message.not_a_task': 'Схоже, це не завдання. Спробуйте описати детальніше.',
  'message.task_submitted': '✅ Завдання надіслано на підтвердження адміністратору.',

  // Access control
  'callback.admin_only': '⛔ Тільки адміністратор може це зробити',

  // Nightly scan
  'scan.complete': '🌙 Нічне сканування завершено.\nЗнайдено {count} завдань у {chats} чатах.',
  'scan.summary': 'Знайдено {count} потенційних завдань у {chats} чатах.',

  // Errors
  'error.generic': 'Щось пішло не так. Спробуйте ще раз.',
};
