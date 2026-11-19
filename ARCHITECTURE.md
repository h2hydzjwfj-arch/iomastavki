# IOMASTAVKA — карта проекта

Node/Express, Render. Данные — Supabase Storage (`state/portal.json`, `state/rates.json`, `state/agents.json`), ключи — только в переменных окружения.
Не читать без нужды: `rates.json`, `agents.json`, `rates-dyn.js`, `app.js`, `i18n-more.js`, `geo-asia.js`, `data/`, `reference/`, `test/`.

## Сервер
- `server.js` — вход: безопасность (CSP с nonce, лимиты, `sentinel.js`, `guard.js`), статика, курсы ЦБ, новости, ставки агентов (`/api/rates`, `/api/agent-rates`), `/api/ai`.
- `portal.js` — роли гость/клиент/админ, заявки, кабинет, Telegram-вебхук; подключает `crm*.js`, `logist.js`, `robot.js`, `knowledge.js`, `journal.js`.
- `estimate.js` — ориентир по видам транспорта (объёмный вес, EXW, контейнер/фура). Тарифы — «Работа → Тарифы».
- `docparse.js` — разбор инвойса/упаковочного листа: Excel/Word кодом, PDF/фото — ИИ; объём и опасный груз считаются кодом.
- `logist.js` — робот для клиентов: «КП за минуту» (данные → вопросы → варианты → схема → КП и PDF через `kp-pdf.js`).
- `robot.js` — робот администратора: файлы, ставки, CRM, «Для Claude».
- `contract.js` — расчёт «наш контракт / контракт клиента» по таблице владельца (ЦБ − 1, декларант, сбор, маржа).
- `fact.js` + `crm4.js` — «Факт» сделки (как Excel владельца: инвойс +3%/ТД, три курса, маржа = приходы − расходы).
- `crm.js` (воронки, сделки), `crm2.js` (задачи, финансы, настройки контракта), `crm3.js` (агенты, запросы ставок).
- `wa-rates.js` — импорт выгрузки ставок из CRM. `tnved*.js` — справочник ТН ВЭД. `ops.js` — контейнеры.
- `tgbot.js` + `assistant.js` + `knowledge.js` — Telegram-бот и общая память («запомни», «я сегодня узнал…»).
- `ai-providers.js` — цепочка моделей. `cloud.js` — Supabase. `security.js`, `resilience.js`, `selfcheck.js`, `site-audit.js`.
- `pdf.js`, `pdftext.js`, `zipw.js` — PDF/ZIP без зависимостей. `seo.js`, `news-pub.js` — страницы для поисковиков.

## Браузер
- `index.html` — одна страница; разделы-адреса через `pages.js`/`pages-ui.js` (без прокрутки, пагинатор, «Назад»).
- Публичное: `home*.js`, `calc-ux.js`, `map-*.js`, `routes-*.js`, `journey-map.js`, `track.js`, `kb.js`, `tools.js`, `duties.js`, `portal-ui.js`, `hub.js` (кабинет), `pw-kit.js` (пароли), `robot-ui.js` (окно робота).
- Только админ (сервер отдаёт 404 остальным): `crm-*.js`, `fact.js`, `contract.js`, `tnved-ui.js`, `ops-ui.js`, `journal-ui.js`, `reminders-ui.js`, `etrn-assist-ui.js`, `site-edit.js`, `site-dev.js`.
- Переводы: `i18n-v3.js`, `i18n-more.js`, `i18n-auto.js`, `i18n-ai.js` (сервер).
- Стили по порядку: `styles.css` → `theme-v3.css` → `v4.css`/`night.css`/`skin.css`/`minimal.css` → разделы (`crm.css`, `calc.css`, `home.css`, `robot.css`, `tools.css`, `etrn.css`) → `fixes.css` (последний, все итоговые правки, `:not(#_)`).

## Правила
- Конфиденциальное (себестоимость, маржа, агенты, ставки) — только админу; клиенту — итог.
- Ставки и тарифы не выдумывать; нет данных — честно «нет», ориентир — с пометкой.
- Дизайн (ТЗ 19.11.2026, блок 5 в конце `fixes.css`): серо-голубой фон, белые карточки 16 px, кнопки и поля 10 px, главные кнопки #0F172A, цифры tabular-nums; без прокрутки, выпадающее — по клику (кроме меню шапки).
- Тесты: `npm test`, `test/e2e.js`, `test/ui.js` (Playwright). Ветка `v138-clean`, Render деплоит сам.
