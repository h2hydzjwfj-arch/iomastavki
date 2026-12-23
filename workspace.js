'use strict';
(() => {
  const $ = (s) => document.querySelector(s);
  $('#openLogisticsBook')?.addEventListener('click', () => window.Studio?.handbook());
  document.addEventListener('click', async (ev) => {
    if (ev.target.closest('[data-main-robot]')) window.IOMA_ROBOT?.open();
    if (ev.target.closest('[data-main-logout]')) {
      await api('/api/logout', {});
      location.assign('/');
    }
  });
  async function api(url, body) {
    const options = { credentials: 'same-origin' };
    if (body) {
      options.method = 'POST';
      if (body instanceof FormData) options.body = body;
      else {
        options.headers = { 'Content-Type': 'application/json' };
        options.body = JSON.stringify(body);
      }
    }
    options.signal = AbortSignal.timeout(url.includes('documents') ? 75000 : 45000);
    const response = await fetch(url, options).catch(() => {
      throw new Error('Не удалось получить ответ. Проверьте соединение и повторите попытку.');
    });
    const data = await response.json().catch(() => {
      throw new Error('Сервис временно недоступен. Повторите попытку.');
    });
    if (!response.ok || data.ok === false)
      throw new Error(data.error || 'Сервис временно недоступен. Попробуйте ещё раз.');
    return data;
  }
  // The deployed service intentionally protects /api/ai. The public drawer
  // uses the existing client-safe logistics conversation endpoint instead.
  let assistantBusy = false,
    assistantHistory = [];
  window.IOMA_PUBLIC_ASSISTANT_SEND = async function (fromVoice) {
    if (assistantBusy) return;
    const input = $('#assistantInput'),
      upload = $('#aiFile'),
      message = input.value.trim(),
      attachments = [...(upload.files || [])];
    if (!message && !attachments.length) return;
    if (attachments.length > 3) {
      addChat('assistant', 'Прикрепите не более трёх файлов за один раз.', false);
      return;
    }
    assistantBusy = true;
    $('#sendAI').disabled = true;
    addChat('user', message || attachments.map((f) => f.name).join(', '), false);
    setAIThinking(true);
    const body = new FormData();
    body.append('text', message);
    attachments.forEach((f) => body.append('file', f));
    body.append('history', JSON.stringify(assistantHistory.slice(-10)));
    body.append('lang', document.documentElement.lang || 'ru');
    body.append('page', location.pathname);
    const calcId = window.safeGetSession ? window.safeGetSession('iomaCalc', '') : '';
    body.append('calcId', calcId);
    try {
      const d = await api('/api/logist', body);
      if (d.calcId && window.safeSetSession) window.safeSetSession('iomaCalc', d.calcId);
      if (d.reset && window.safeRemoveSession) window.safeRemoveSession('iomaCalc');
      const answer = String(d.answer || 'Уточните маршрут и параметры груза.');
      setAIThinking(false);
      addChat('assistant', answer, !!fromVoice);
      assistantHistory.push({ role: 'user', text: message }, { role: 'assistant', text: answer });
      assistantHistory = assistantHistory.slice(-10);
      const last = $('#chatMessages').lastElementChild;
      if (last && Array.isArray(d.buttons)) {
        const buttons = document.createElement('div');
        buttons.className = 'b2b-chat-actions';
        d.buttons.forEach((item) => {
          let button;
          if (item.href) {
            let url;
            try {
              url = new URL(item.href, location.origin);
            } catch {
              return;
            }
            if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) return;
            button = document.createElement('a');
            button.href = url.href;
            if (url.origin !== location.origin) {
              button.target = '_blank';
              button.rel = 'noopener';
            }
            if (item.href === '#cabinet')
              button.onclick = (e) => {
                e.preventDefault();
                window.__v3open('cabinetView');
              };
          } else {
            button = document.createElement('button');
            button.type = 'button';
            button.onclick = () => {
              input.value = item.send || item.label;
              window.IOMA_PUBLIC_ASSISTANT_SEND(false);
            };
          }
          button.textContent = item.label || 'Продолжить';
          buttons.append(button);
        });
        last.append(buttons);
      }
      input.value = '';
      upload.value = '';
      $('#fileNames').textContent = 'PDF, Excel, Word или фото · до 3 файлов';
    } catch (e) {
      setAIThinking(false);
      addChat('assistant', e.message, false);
    } finally {
      assistantBusy = false;
      $('#sendAI').disabled = false;
    }
  };
})();
