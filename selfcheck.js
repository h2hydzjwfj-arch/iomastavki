'use strict';
// Самопроверка сайта: работает ли ИИ, курсы ЦБ, лента и публикация новостей, хранилище документов
// (загрузка файлов), Telegram, почта и главные страницы с кнопками. Отчёт — администратору в Telegram
// каждый день и по команде «проверь сайт» (в Telegram и в роботе на сайте).
const http = require('http');

function get(port, path) {
  return new Promise(resolve => {
    const rq = http.get({ host: '127.0.0.1', port, path, timeout: 10000, headers: { 'User-Agent': 'iomastavka-selfcheck' } }, r => { let b = ''; r.setEncoding('utf8'); r.on('data', c => { if (b.length < 600000) b += c; }); r.on('end', () => resolve({ status: r.statusCode, body: b })); });
    rq.on('timeout', () => { rq.destroy(); resolve({ status: 0, body: '' }); }); rq.on('error', () => resolve({ status: 0, body: '' }));
  });
}
const timed = (p, ms) => Promise.race([p, new Promise((_, rj) => setTimeout(() => rj(new Error('нет ответа за ' + Math.round(ms / 1000) + ' с')), ms).unref())]);

async function checkPages(port) {
  const {titles}=require('./public-site');
  const failures=[];
  for(const [path,title] of Object.entries(titles)){
    const {status,body}=await get(port,path);
    if(status!==200 || !body.includes('<title>'+title+' — iomastavka</title>') ||
      (path==='/' && (/<form|<dialog|view-layer/.test(body)||!body.includes('data-lead'))) ||
      (path==='/calculator' && !['id="estimate"','id="invoice"'].every(id=>body.includes(id))))failures.push(path);
  }
  return {total:Object.keys(titles).length,failures};
}
function make(ctx) {
  async function run() {
    const out = []; const add = (name, ok, note) => out.push({ name, ok: !!ok, note: note || '' });
    // ИИ
    try { const prov = (ctx.ai && ctx.ai.providers ? ctx.ai.providers() : []); const ready = prov.filter(p => p.configured && p.available); add('Бесплатная нейросеть', ready.length > 0, ready.length ? ready.map(p => p.label).join(', ') : 'нужно подключить бесплатный провайдер; платные API отключены'); const files = ready.filter(p => p.files); add('ИИ читает PDF и сканы', files.length > 0, files.length ? files.map(p => p.label).join(', ') : 'нужен Gemini Free с подтверждённым бесплатным тарифом'); } catch {}
    // курсы ЦБ
    try { const r = await timed(ctx.rates(), 15000); add('Курсы ЦБ', r && r.rates && r.rates.USD, r && r.date ? 'на ' + r.date : 'не получены'); } catch (e) { add('Курсы ЦБ', false, String(e.message || e).slice(0, 100)); }
    // новости
    try { const n = await timed(ctx.newsItems(), 30000); add('Лента новостей', n && n.length, (n ? n.length : 0) + ' материалов'); } catch (e) { add('Лента новостей', false, String(e.message || e).slice(0, 100)); }
    try { const p = ctx.posts ? ctx.posts() : []; const last = p[0] && new Date(p[0].createdAt); const fresh = last && Date.now() - last < 3 * 864e5; add('Новости на сайте', fresh, p.length ? p.length + ' статей, последняя ' + last.toLocaleDateString('ru-RU') : 'пока ни одной'); } catch {}
    // хранилище документов = загрузка файлов
    try { const id = 'a0a0a0a0a0a0a0a0', buf = Buffer.from('selfcheck ' + Date.now()); await timed(ctx.store.putDoc('_selfcheck', id, buf, 'text/plain'), 15000); const back = await timed(ctx.store.getDoc('_selfcheck', id), 15000); try { await ctx.store.delDoc('_selfcheck', id); } catch {} add('Загрузка документов', back && Buffer.compare(Buffer.from(back), buf) === 0, back ? 'файл сохранён и прочитан' : 'файл не читается'); } catch (e) { add('Загрузка документов', false, String(e.message || e).slice(0, 120)); }
    // Telegram
    try { if (!ctx.tg || !ctx.tg.ready()) add('Telegram-бот', false, 'нет TELEGRAM_BOT_TOKEN'); else { const w = await timed(ctx.tg.api('getWebhookInfo', {}), 15000); const r = (w && w.result) || {}; const err = r.last_error_date && Date.now() / 1000 - r.last_error_date < 86400 ? r.last_error_message : ''; add('Telegram-бот', r.url && !err, r.url ? (err ? 'ошибка вебхука: ' + err : 'вебхук работает') : 'вебхук не установлен'); } } catch (e) { add('Telegram-бот', false, String(e.message || e).slice(0, 100)); }
    add('Почта', !!process.env.RESEND_API_KEY || !!process.env.SMTP_HOST, process.env.RESEND_API_KEY || process.env.SMTP_HOST ? 'подключена' : 'нет RESEND_API_KEY — КП на почту не уходят');
    // страницы и кнопки
    if (ctx.port) {
      const {total,failures}=await checkPages(ctx.port);
      add('Страницы сайта', !failures.length, failures.length?'Проверьте '+failures.join(', '):total+' разделов работают');
      for (const [p, n] of [ ['/stati', 'Статьи'], ['/sitemap.xml', 'Карта сайта'], ['/api/health', 'Сервер']]) { const r = await get(ctx.port, p); add(n, r.status === 200, r.status === 200 ? 'открывается' : 'код ' + (r.status || 'нет ответа')); }
    }
    return out;
  }
  function text(list, name) {
    const bad = list.filter(x => !x.ok);
    return (bad.length ? (name ? name + ', ' : '') + 'проверил сайт — есть что поправить (' + bad.length + '):' : (name ? name + ', ' : '') + 'проверил сайт — всё работает.')
      + '\n\n' + list.map(x => (x.ok ? '✓ ' : '✕ ') + x.name + (x.note ? ' — ' + x.note : '')).join('\n');
  }
  async function report(name) { return text(await run(), name); }
  async function daily() {
    const chat = process.env.TELEGRAM_CHAT_ID; if (!ctx.tg || !ctx.tg.ready() || !chat) return;
    const d = ctx.store.load(); d.settings = d.settings || {};
    const day = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10), hour = new Date(Date.now() + 3 * 3600e3).getUTCHours();
    if (d.settings.selfcheckDay === day || hour < 9) return; // раз в день, после 9:00 по Москве
    d.settings.selfcheckDay = day; ctx.store.save(d);
    try { await ctx.tg.send(chat, 'Сводка по сайту на ' + day.split('-').reverse().join('.') + '\n\n' + (await report(d.settings.adminName || 'Рома'))); } catch {}
  }
  return { run, text, report, daily };
}
module.exports = { make,checkPages };
