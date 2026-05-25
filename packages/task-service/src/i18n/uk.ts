export const uk: Record<string, string> = {
  // Start / help
  'start.welcome': 'Вітаю! Я допоможу створювати завдання у Worksection прямо з Telegram.\n\nНадішліть мені повідомлення або перешліть його — я витягну завдання та надішлю на підтвердження.',
  'start.help': '<b>Доступні команди:</b>\n/language — змінити мову (uk / en)\n/setup — налаштувати Worksection, AI провайдер, розклад\n/team — адміністратори та менеджери\n/tasks — черга на підтвердження\n/chats — спостережувані групові чати\n/pending — незареєстровані користувачі\n/sync — синхронізувати ролі з Worksection\n\nАбо просто надішліть/перешліть будь-яке повідомлення — я автоматично витягну завдання.',
  'start.welcome_member': 'Вітаю! Я допоможу створювати завдання у Worksection прямо з Telegram.\n\nНадішліть мені повідомлення або перешліть його — я витягну завдання та надішлю вам на підтвердження.',
  'start.help_member': '<b>Доступні команди:</b>\n/language — змінити мову (uk / en)\n\nАбо просто надішліть/перешліть будь-яке повідомлення — я автоматично витягну завдання.',
  'start.welcome_pending': '⏳ Ваш акаунт ще не пов\'язано з Worksection.\n\nМенеджер отримав сповіщення. Як тільки ваш Telegram-акаунт буде знайдено у Worksection, ви отримаєте підтвердження і зможете подавати завдання.',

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

  // Verification card (author stage)
  'verify.card_title': '📋 Перевірте завдання',
  'verify.btn_submit': '✅ Надіслати на підтвердження',
  'verify.btn_cancel': '❌ Скасувати',
  'verify.submitted': '✅ Завдання надіслано менеджеру на підтвердження.',
  'verify.cancelled': '❌ Завдання скасовано.',
  'verify.not_author': '⛔ Тільки автор може підтвердити або скасувати це завдання.',
  'verify.already_processed': 'Завдання вже оброблено.',
  'verify.approved_notice': '✅ Ваше завдання <b>{title}</b> підтверджено менеджером та створено у Worksection.',
  'verify.rejected_notice': '❌ Ваше завдання <b>{title}</b> відхилено менеджером.',

  // UNASSIGNED user messages
  'user.unassigned': '⏳ Ваш акаунт ще не пов\'язано з Worksection. Менеджер отримав сповіщення.',
  'user.unassigned_manager': '⚠️ Новий користувач {mention}({name}) не знайдений у Worksection. Скористайтесь /pending для управління незареєстрованими.',
  'user.role_assigned_team': '✅ Ваш акаунт підключено до Worksection як <b>Учасник команди</b>.\nТепер ви можете подавати завдання.',
  'user.role_assigned_client': '✅ Ваш акаунт підключено до Worksection як <b>Клієнт</b>.\nТепер ви можете подавати завдання.',
  'user.role_promoted_manager': '✅ Вам надано доступ <b>Менеджера</b>.\nТепер ви можете підтверджувати завдання та керувати командою.',

  // Approver field and picker
  'approval.approver': 'Підтверджувач',
  'approval.no_approver': 'не призначено',
  'approval.btn_change_approver': '👤 Змінити підтверджувача',
  'approver.pick_title': 'Оберіть підтверджувача:',
  'approver.pick_other_teams': '🔍 Підтверджувачі інших команд',
  'approver.set_toast': '✅ Підтверджувача встановлено',
  'approver.not_found': 'Підтверджувача не знайдено',

  // Approval card buttons
  'approval.btn_approve': '✅ Підтвердити',
  'approval.btn_edit': '✏️ Редагувати',
  'approval.btn_reject': '❌ Відхилити',
  'approval.btn_select_project': '📂 Вибрати проєкт',
  'approval.btn_change_project': '📂 Змінити проєкт',
  'approval.btn_select_assignee': '👤 Вибрати виконавця',
  'approval.btn_change_assignee': '👤 Змінити виконавця',
  'approval.btn_no_assignee': '🚫 Без виконавця',
  'approval.btn_back': '← Назад',
  'approval.select_project': 'Оберіть проєкт:',
  'approval.select_assignee': 'Оберіть виконавця:',
  'approval.assignee_set': '✅ Виконавця встановлено',
  'approval.no_assignees': '⚠️ Список користувачів порожній — синхронізуйте Worksection',

  // Approval callback toasts
  'approval.not_found': 'Завдання не знайдено',
  'approval.already_processed': 'Завдання вже оброблено',
  'approval.no_project': '⚠️ Спочатку оберіть проєкт',
  'approval.no_projects': '⚠️ Список проєктів порожній — оновіть налаштування WS',
  'approval.project_set': '✅ Проєкт встановлено',
  'approval.ws_error': '❌ Помилка Worksection — спробуйте ще раз',
  'approval.approved_toast': '✅ Завдання створено у Worksection',
  'approval.rejected_toast': '❌ Відхилено',

  // Approval card status suffixes
  'approval.approved_label': '\n\n<b>✅ Створено у Worksection</b>',
  'approval.rejected_label': '\n\n<b>❌ Відхилено</b>',

  // Edit submenu
  'approval.edit_menu_title': '✏️ <b>Редагування завдання #{id}</b>\n\nОберіть поле для зміни:',
  'approval.btn_edit_title': '✏️ Назва',
  'approval.btn_edit_desc': '📝 Опис',
  'approval.btn_edit_date': '📅 Дедлайн',
  'approval.edit_ask_title': 'Введіть нову назву:',
  'approval.edit_ask_desc': 'Введіть новий опис:',
  'approval.edit_ask_date': 'Введіть дедлайн (РРРР-ММ-ДД або ДД.ММ.РРРР):',
  'approval.btn_clear_field': '🗑 Очистити',
  'approval.field_saved': '✅ Оновлено',
  'approval.field_cleared': '✅ Поле очищено',
  'approval.edit_invalid_date': '❌ Невірний формат дати. Використовуйте РРРР-ММ-ДД або ДД.ММ.РРРР',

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

  // Admin commands
  'admin.only': '⛔ Ця команда доступна лише менеджерам.',
  'admin.team_title': '👥 <b>Команда</b>\n\n{members}',
  'admin.team_title_select': '👥 <b>Команда</b>\n\nОберіть учасника для перегляду завдань:',
  'admin.team_empty': 'Команда порожня.',
  'admin.team_entry_admin': '🔑 Admin — {name}',
  'admin.team_entry_manager': '👤 Manager — {name}',
  'admin.team_entry_member': '👤 Member — {name}',
  'admin.team_entry_client': '🤝 Client — {name}',
  'admin.tasks_title': '📋 <b>Очікують підтвердження: {count}</b>',
  'admin.tasks_empty': '✅ Немає завдань, що очікують підтвердження.',
  'admin.user_not_found': '❌ Користувач не знайдений.',
  'admin.chats_title': '💬 <b>Спостережувані чати</b>\n\n{list}',
  'admin.chats_empty': 'Немає спостережуваних чатів.',
  'admin.chat_entry': '• <b>{title}</b>{ws}',
  'admin.chat_ws_linked': ' → {project}',
  'admin.pending_title': '👥 <b>Незареєстровані користувачі: {count}</b>',
  'admin.pending_empty': '✅ Немає незареєстрованих користувачів.',
  'admin.btn_recheck': '🔄 Перевірити',
  'admin.btn_delete_user': '🗑 Видалити',
  'admin.recheck_found': '✅ {name} — роль призначено',
  'admin.recheck_not_found': '⏳ Ще не знайдено у Worksection',
  'admin.user_deleted': '✅ Користувача видалено',
  'admin.sync_started': '🔄 Синхронізую ролі з Worksection…',
  'admin.sync_done': '✅ Синхронізацію завершено. Оновлено: {count}.',

  // Task list (WS tasks for a member)
  'menu.btn_my_tasks': '📋 Мої завдання',
  'tasks.title_mine': '📋 <b>Мої завдання</b>',
  'tasks.title_member': '📋 <b>Завдання: {name}</b>',
  'tasks.empty': '✅ Немає активних завдань.',
  'tasks.no_ws_link': '⚠️ Ваш акаунт не пов\'язано з Worksection.',
  'tasks.overdue': '🔴 Протерміновано',
  'tasks.due_today': '🟡 Сьогодні',
  'tasks.due_days': '📅 {days} дн.',
  'tasks.due_date': '📅 {date}',
  'tasks.no_deadline': '—',
  'tasks.priority_high': '⚡⚡⚡',
  'tasks.priority_medium': '⚡⚡',
  'tasks.priority_low': '⚡',
  'tasks.ws_error': '❌ Помилка отримання завдань. Спробуйте пізніше.',

  // Navigation
  'nav.btn_back': '← Назад',
  'nav.btn_menu': '🏠 Головне меню',

  // Menu card buttons
  'menu.title': '📋 Меню',
  'menu.btn_tasks': '📋 Завдання',
  'menu.btn_team': '👥 Команда',
  'menu.btn_chats': '💬 Чати',
  'menu.btn_pending': '⏳ Очікують',
  'menu.btn_sync': '🔄 Синхронізувати',
  'menu.btn_setup': '⚙️ Налаштування',

  // Language switch
  'language.set': '✅ Мову змінено на <b>Українську</b>.',
  'language.invalid': 'Непідтримувана мова. Доступні: <code>uk</code>, <code>en</code>',
  'language.usage': 'Використання: /language uk або /language en',

  // Errors
  'error.generic': 'Щось пішло не так. Спробуйте ще раз.',

  // Setup menu
  'setup.title': '⚙️ <b>Конфігурація бота</b>\n\n{lines}',
  'setup.ws_ok': '🔌 Worksection: ✅ {domain}',
  'setup.ws_none': '🔌 Worksection: ❌ не налаштовано',
  'setup.ai_status': '🤖 AI: {provider} / {model}',
  'setup.scan_status': '🕐 Сканування: {time} ({tz})',
  'setup.btn_ws': '🔌 Worksection',
  'setup.btn_ai': '🤖 AI провайдер',
  'setup.btn_scan': '🕐 Розклад',
  'setup.btn_testws': '🧪 Тест WS',
  'setup.btn_approvers': '🧑‍💼 Підтверджувачі',
  'setup.admin_only': '⛔ Команди налаштування доступні лише адміністратору.',
  'setup.approvers_title': '🧑‍💼 <b>Підтверджувачі завдань</b>\n\nОберіть, хто підтверджує завдання для кожної команди.\nНатисніть на учасника для перемикання (✅ = підтверджувач):',
  'setup.approvers_no_ws': '⚠️ Worksection не налаштовано. Спочатку налаштуйте підключення.',
  'setup.approvers_fetch_error': '❌ Не вдалося завантажити команди: {error}',
  'setup.approvers_team_section': '📁 {team}',
  'setup.approvers_save': '💾 Зберегти',
  'setup.approvers_cancel': '✖️ Скасувати',
  'setup.approvers_saved': '✅ Підтверджувачів оновлено.',
  'setup.approvers_cancelled': 'Скасовано.',
  'setup.approvers_status': '🧑‍💼 Підтверджувачі: {count}',
  'setup.approvers_env_note': 'ℹ️ Додаткові підтверджувачі задані через MANAGER_PRESETS і тут не відображаються.',

  // Worksection submenu
  'setup.ws_btn_domain': '🌐 Домен',
  'setup.ws_btn_key': '🔑 API ключ',
  'setup.btn_save_input': '💾 Зберегти',
  'setup.btn_cancel_input': '❌ Скасувати',
  'setup.input_staged': '✏️ Значення отримано (приховано). Натисніть 💾 Зберегти для підтвердження.',
  'setup.ws_no_domain': '⚠️ Спочатку налаштуйте домен Worksection.',
  'setup.ws_domain_saved': '✅ Домен збережено: <b>{domain}</b>',

  // Worksection setup flow
  'setup.ws_ask_domain': 'Введіть домен Worksection:\n<i>наприклад: myteam.worksection.com</i>',
  'setup.ws_ask_key': 'Введіть API ключ адміністратора для <b>{domain}</b>:\n⚠️ Ключ зберігається у базі даних.',
  'setup.ws_saved': '✅ Worksection налаштовано: <b>{domain}</b>\nПроєктів: {projects}, Користувачів: {users}',
  'setup.ws_error': '❌ Помилка підключення: {error}\nПеревірте домен та ключ.',

  // AI provider setup flow
  'setup.ai_choose': 'Оберіть AI провайдера:',
  'setup.ai_btn_anthropic': 'Anthropic (Claude)',
  'setup.ai_btn_openai': 'OpenAI (GPT)',
  'setup.ai_ask_key': 'Введіть API ключ <b>{provider}</b>:\n⚠️ Ключ зберігається у базі даних.',
  'setup.ai_ask_model': 'Введіть назву моделі для <b>{provider}</b>:\n<i>Claude: claude-haiku-4-5-20251001, claude-sonnet-4-6\nOpenAI: gpt-4o-mini, gpt-4o</i>\n\nАбо /skip для стандартної моделі.',
  'setup.ai_saved': '✅ AI налаштовано: <b>{provider}</b> / <code>{model}</code>',

  // Scan schedule setup flow
  'setup.scan_ask_time': 'Поточний час сканування: <b>{time}</b> ({tz})\n\nВведіть новий час у форматі ГГ:ХХ\n<i>наприклад: 20:00</i>',
  'setup.scan_saved': '✅ Час сканування оновлено: <b>{time}</b> ({tz})',
  'setup.scan_invalid': '❌ Невірний формат. Введіть час у форматі ГГ:ХХ, наприклад: <code>20:00</code>',

  // WS connection test
  'setup.testws_ok': '✅ З\'єднання успішне.\nПроєктів: {projects}, Користувачів: {users}',
  'setup.testws_fail': '❌ Тест невдалий: {error}',
};
