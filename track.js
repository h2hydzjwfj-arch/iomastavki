(function () {
  'use strict';
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function lang() {
    return window.safeGetStorage ? window.safeGetStorage('iomastavka_lang', 'ru') : 'ru';
  }
  var LOC = { ru: 'ru-RU', en: 'en-GB', zh: 'zh-CN', tr: 'tr-TR', de: 'de-DE', fr: 'fr-FR' };
  function dshort(iso) {
    if (!iso) return '';
    var d = new Date(/^\d{4}-\d\d-\d\d$/.test(iso) ? iso + 'T12:00:00' : iso);
    if (isNaN(d)) return '';
    return d.toLocaleDateString(LOC[lang()] || 'ru-RU', { day: 'numeric', month: 'short' }).replace('.', '');
  }
  function dtime(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    return d
      .toLocaleString(LOC[lang()] || 'ru-RU', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
      .replace('.', '');
  }

  var TRACK = {
    land: ['wh', 'cn', 'border', 'ru', 'customs', 'delivery'],
    sea: ['wh', 'port_cn', 'sea', 'port_ru', 'ru', 'customs', 'delivery'],
    air: ['wh', 'airport_cn', 'flight', 'airport_ru', 'customs', 'delivery'],
  };
  var TITLE = {
    wh: 'Склад в Китае',
    cn: 'По Китаю',
    port_cn: 'Порт отправки',
    sea: 'Море',
    airport_cn: 'Аэропорт вылета',
    flight: 'Перелёт',
    border: 'Граница',
    port_ru: 'Порт прибытия',
    airport_ru: 'Аэропорт прилёта',
    ru: 'По России',
    customs: 'Таможня',
    delivery: 'Доставка',
    done: 'Доставлен',
  };
  var NOW = {
    wh: 'На складе в Китае',
    cn: 'В пути по Китаю',
    port_cn: 'В порту отправки',
    sea: 'В море',
    airport_cn: 'В аэропорту вылета',
    flight: 'В полёте',
    border: 'На границе',
    port_ru: 'В порту прибытия',
    airport_ru: 'В аэропорту прилёта',
    ru: 'В пути по России',
    customs: 'На таможне',
    delivery: 'Везём к вам',
    done: 'Доставлен',
  };
  var LEGACY = {
    new: 'Оформлен',
    pickup: 'Забран у поставщика',
    transit: 'В пути',
    border: 'На границе',
    customs: 'Таможня',
    delivery: 'Доставка по РФ',
    done: 'Доставлен',
  };
  function kind(mode) {
    return mode === 'sea' || mode === 'multimodal' ? 'sea' : mode === 'air' ? 'air' : 'land';
  }
  function list(s) {
    var l = TRACK[kind(s.mode)];
    return s.customsAt === 'border'
      ? l.filter(function (k) {
          return k !== 'customs';
        })
      : l.slice();
  }
  function curIndex(s, l) {
    var st = s.stage || '';
    if (st === 'done' || s.status === 'done') return l.length;
    var i = l.indexOf(st);
    if (i >= 0) return i;
    var k = kind(s.mode),
      alias = {
        cn: { sea: 'port_cn', air: 'airport_cn' },
        border: { sea: 'port_ru', air: 'airport_ru' },
        ru: { air: 'airport_ru' },
      };
    if (alias[st] && alias[st][k]) return l.indexOf(alias[st][k]);
    if (st === 'customs' && s.customsAt === 'border') {
      for (var j = 0; j < l.length; j++) if (/^(border|port_ru|airport_ru)$/.test(l[j])) return j;
    }
    return -1; // ещё не забран
  }
  function title(k, s) {
    var t = TITLE[k] || k;
    if (s.customsAt === 'border' && /^(border|port_ru|airport_ru)$/.test(k)) t += ' и таможня';
    return t;
  }
  function sub(k, s, state) {
    var at = (s.stageAt || {})[k];
    if (k === 'wh')
      return state === 'next'
        ? s.whCity || s.from || ''
        : [s.whCity || s.from, dshort(at)].filter(Boolean).join(', ');
    if (k === 'border' || k === 'port_ru' || k === 'airport_ru')
      return state === 'next'
        ? s.crossing || ''
        : [s.crossing, state === 'done' ? dshort(at) : ''].filter(Boolean).join(', ');
    if (k === 'ru')
      return state === 'cur'
        ? s.nowCity
          ? 'сейчас: ' + s.nowCity
          : dshort(at)
        : state === 'done'
          ? dshort(at)
          : '';
    if (k === 'customs')
      return state === 'done'
        ? [s.customsPlace, dshort(at)].filter(Boolean).join(', ')
        : s.customsPlace || '';
    if (k === 'delivery') {
      if (state === 'done') return dshort(at);
      var a = s.address ? s.address : '';
      var e = s.eta ? '≈ ' + dshort(s.eta) : '';
      return state === 'cur' ? a || e : e || a;
    }
    if (k === 'port_cn') return state === 'next' ? s.from || '' : dshort(at);
    return state === 'next' ? '' : dshort(at);
  }
  function stages(s) {
    var l = list(s),
      ci = curIndex(s, l);
    return l.map(function (k, i) {
      var st = i < ci ? 'done' : i === ci ? 'cur' : 'next';
      return { key: k, title: title(k, s), sub: sub(k, s, st), state: st };
    });
  }
  function nowText(s) {
    var l = list(s),
      ci = curIndex(s, l);
    if (ci >= l.length) return NOW.done;
    if (ci < 0) return 'Оформлен, ждём забора у поставщика';
    var k = l[ci];
    return (
      NOW[k] +
      (k === 'ru' && s.nowCity
        ? ': ' + s.nowCity
        : /^(border|port_ru|airport_ru)$/.test(k) && s.crossing
          ? ': ' + s.crossing
          : k === 'customs' && s.customsPlace
            ? ': ' + s.customsPlace
            : '')
    );
  }

  function rail(s) {
    return (
      '<ol class="trk-stops">' +
      stages(s)
        .map(
          (x) =>
            '<li class="' +
            x.state +
            '"><button type="button" data-setstage="' +
            esc(x.key) +
            '" data-ship="' +
            esc(s.id) +
            '"' +
            (x.state === 'cur' ? ' aria-current="step"' : '') +
            '><b>' +
            esc(x.title) +
            '</b>' +
            (x.sub ? '<small>' + esc(x.sub) + '</small>' : '') +
            '</button></li>',
        )
        .join('') +
      '</ol>'
    );
  }
  function history(s, max) {
    var ev = (s.events || [])
      .slice()
      .reverse()
      .slice(0, max || 30);
    if (!ev.length) return '<p class="trk-empty">Сообщений пока нет</p>';
    return ev
      .map(function (e) {
        var t = e.stage ? TITLE[e.stage] || e.stage : LEGACY[e.status] || e.status || '';
        return (
          '<div class="trk-msg"><span class="trk-tag">' +
          esc(t) +
          '</span>' +
          (e.note ? '<p>' + esc(e.note) + '</p>' : '') +
          '<time>' +
          esc(dtime(e.date)) +
          '</time></div>'
        );
      })
      .join('');
  }
  // целый блок как в макете: номер, полоса, сообщения по грузу

  window.IOMA_TRACK = { rail, history, nowText, list, TITLE };
})();
