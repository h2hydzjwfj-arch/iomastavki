'use strict';
// «Проанализируй сайт, какие ошибки?» — проверка по реальным данным и настройкам, без фантазий нейросети.
// Только для администратора (робот на сайте и бот в Telegram).
const AUDIT_RE = /(проанализир|анализ|проверь|провер[ик]|пройдись|аудит|диагност|какие (есть )?(ошибк|проблем|недоч[её]т|недоработ|косяк)|недоч[её]т|недоработк|косяк|что (не так|сломано|исправить|поправить|не работает|настроить|доделать))/i;
const isAudit = t => { t = String(t || ''); return AUDIT_RE.test(t) && (/(сайт|систем|настрой|ошибк|проблем|недоч|недоработ|косяк|вс[её]|работу)/i.test(t) || /^\s*(пройдись|проверь)[\s!.]*$/i.test(t)); };

function audit(d, o = {}) {
  const env = o.env || process.env, s = d.settings || {}, co = s.company || {};
  const must = [], nice = [], ok = [];
  const add = (l, t, how) => l.push(t + (how ? ' → ' + how : ''));
  // почта
  if (env.RESEND_API_KEY || env.SMTP_URL) ok.push('почта подключена');
  else add(must, 'Почта не подключена: КП и уведомления клиентам на email не уходят, только в Telegram', 'в Render добавить RESEND_API_KEY (resend.com, бесплатно)');
  // Telegram, ИИ, хранилище
  if (env.TELEGRAM_BOT_TOKEN) ok.push('бот в Telegram работает'); else add(must, 'Бот в Telegram не подключён', 'TELEGRAM_BOT_TOKEN в Render');
  const aiKeys = ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GROQ_API_KEY', 'DEEPSEEK_API_KEY', 'OPENROUTER_API_KEY', 'MISTRAL_API_KEY', 'CEREBRAS_API_KEY', 'ZAI_API_KEY', 'COHERE_API_KEY', 'NVIDIA_API_KEY', 'CLOUDFLARE_API_TOKEN', 'YANDEX_API_KEY'].filter(k => env[k]);
  if (!aiKeys.length) add(must, 'Нейросети не подключены: помощник и бот не смогут отвечать', 'добавить хотя бы GEMINI_API_KEY');
  else if (aiKeys.length < 3) add(nice, 'Подключено нейросетей: ' + aiKeys.length + '. Когда у одной кончается лимит, ответы становятся медленнее и слабее', 'добавить ещё 2–3 бесплатных ключа (Groq, OpenRouter, Cerebras)');
  else ok.push('нейросетей подключено: ' + aiKeys.length);
  // контакты в КП
  const miss = [['телефон', co.phone], ['почта', co.email]].filter(x => !String(x[1] || '').trim()).map(x => x[0]);
  if (miss.length) add(must, 'В КП и письмах нет: ' + miss.join(', '), 'Работа → Настройки → «Контакты в КП и письмах»');
  // компании
  const ents = (s.entities || []).filter(e => e && e.name);
  if (!ents.length && s.entitiesSeeded) add(must, 'Не добавлены ваши компании (Азия Импорт, Аралия Трек): договоры и КП не от кого готовить', 'Работа → Настройки → «Мои компании»');
  for (const e of ents) {
    const no = [['ИНН', e.inn], ['КПП', e.kpp], ['адрес', e.address], ['банк', e.bik && e.account]].filter(x => !x[1]).map(x => x[0]);
    if (no.length) add(nice, 'У компании «' + (e.name_short || e.name) + '» не заполнено: ' + no.join(', '), 'Работа → Настройки → «Мои компании» → открыть компанию');
  }
  // агенты и ставки
  const agents = (d.crmAgents || []).length, rates = o.ratesCount != null ? o.ratesCount : null;
  if (!agents) add(must, 'Нет ни одного агента: запросы ставок некому отправлять', 'Работа → Тарифы → Агенты, или пришлите роботу КП агента — он добавит сам');
  else ok.push('агентов: ' + agents);
  if (rates === 0) add(nice, 'Нет ни одной ставки: калькулятор «Расчёт ставок» показывает только примерные цены', 'загрузить ставки агентов (Тарифы) или прислать КП роботу');
  // клиенты и грузы
  const clients = (d.users || []).filter(u => !u.role || u.role === 'client');
  const noReach = clients.filter(u => !u.tgChatId && !u.email);
  if (noReach.length) add(nice, 'Клиентов без Telegram и почты: ' + noReach.length + ' — уведомления о грузе им не дойдут', 'Работа → Клиенты: добавить почту или попросить привязать Telegram');
  const ships = (d.shipments || []).filter(x => !x.archived && x.status !== 'done');
  const noCont = ships.filter(x => !/[A-Z]{3}[UJZ]\s?\d{7}/i.test(String(x.trackNo || '')));
  if (noCont.length) add(nice, 'Грузов без номера контейнера: ' + noCont.length + ' — дислокация от агента к ним не привяжется', 'в грузе заполнить поле «Контейнер или рейс»');
  if (!ships.length) ok.push('активных грузов нет');
  // безопасность
  if (!s.adminCodeHash) add(nice, 'Кодовое слово администратора не задано', 'Работа → Безопасность'); else ok.push('кодовое слово включено');
  const rem = (s.adminReminders || []).filter(r => r.status === 'active' && r.nextAt <= Date.now());
  if (rem.length) add(nice, 'Напоминаний ждёт ответа: ' + rem.length, 'Работа → Безопасность → Напоминания');

  const name = o.name ? o.name + ', ' : '';
  const list = l => l.map((x, i) => (i + 1) + '. ' + x).join('\n');
  let out = name + 'проверил сайт по настройкам и данным.\n';
  out += must.length ? '\nНужно исправить:\n' + list(must) + '\n' : '\nСрочных ошибок нет.\n';
  if (nice.length) out += '\nЖелательно:\n' + list(nice) + '\n';
  if (ok.length) out += '\nВ порядке: ' + ok.join(', ') + '.';
  out += '\n\nВнешний вид страниц я не вижу — если что-то съехало, пришли скриншот, исправлю.';
  return { text: out, must: must.length, nice: nice.length };
}

module.exports = { isAudit, audit };
