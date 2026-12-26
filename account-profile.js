'use strict';

// Only these fields are editable. A messenger handle does not link an authenticated chat.
const limits = {
  firstName: 40,
  lastName: 40,
  middleName: 40,
  phone: 40,
  telegramHandle: 40,
  whatsapp: 40,
  company: 120,
  inn: 12,
  taxSystem: 4,
};
function details(user = {}) {
  const [firstName = '', lastName = '', ...rest] = String(user.name || '').split(/\s+/);
  return {
    firstName: user.firstName ?? firstName,
    lastName: user.lastName ?? lastName,
    middleName: user.middleName ?? rest.join(' '),
    phone: user.phone || '',
    email: user.email || '',
    company: user.company || '',
    inn: user.inn || '',
    taxSystem: user.taxSystem || '',
    telegramHandle: user.telegramHandle || '',
    whatsapp: user.whatsapp || '',
    hasSignature: !!user.hasSignature,
    hasAvatar: !!user.avatar,
    shipmentAlerts: user.shipmentAlerts !== false,
  };
}
function changes(body, current, admin) {
  const patch = {};
  for (const [key, n] of Object.entries(limits)) {
    if (body[key] == null) continue;
    if (typeof body[key] !== 'string' || body[key].trim().length > n)
      throw Error('Проверьте длину полей профиля');
    patch[key] = body[key].trim();
  }
  if (patch.inn && !/^(?:\d{10}|\d{12})$/.test(patch.inn)) throw Error('ИНН должен содержать 10 или 12 цифр');
  if (patch.taxSystem && !['УСНО', 'ОСНО'].includes(patch.taxSystem)) throw Error('Выберите УСНО или ОСНО');
  for (const key of ['hasSignature', 'shipmentAlerts']) {
    if (body[key] == null) continue;
    if (typeof body[key] !== 'boolean') throw Error('Проверьте настройки профиля');
    patch[key] = body[key];
  }
  const names = ['firstName', 'lastName', 'middleName'];
  if (names.some((k) => k in patch) || body.name != null) {
    const merged = names.some((k) => k in patch)
      ? { ...details(current), ...patch }
      : details({ name: body.name });
    for (const key of names) patch[key] = merged[key];
    const full = names
      .map((k) => patch[k])
      .filter(Boolean)
      .join(' ');
    if (!patch.firstName || full.length > 80)
      throw Error('Укажите имя. ФИО должно быть не длиннее 80 символов');
    patch.name = full;
  }
  if (admin && body.email != null) {
    const email = String(body.email).trim().toLowerCase();
    if (email && (email.length > 120 || !/^\S+@[^\s@]+\.[^\s@]+$/.test(email)))
      throw Error('Некорректная почта');
    patch.email = email;
  }
  return patch;
}

// The browser sends a cropped JPEG, never the original file or its location metadata.
function photo(value) {
  if (
    typeof value !== 'string' ||
    value.length > 140000 ||
    !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value)
  )
    return null;
  const buf = Buffer.from(value.split(',')[1], 'base64');
  if (buf.length < 100 || buf.readUInt16BE(0) !== 0xffd8 || buf.readUInt16BE(buf.length - 2) !== 0xffd9)
    return null;
  let frame = false;
  for (let i = 2; i + 9 < buf.length; ) {
    if (buf[i] !== 255) return null;
    const marker = buf[i + 1],
      len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length || marker === 0xe1) return null;
    if (marker === 0xc0 || marker === 0xc2) {
      if (buf.readUInt16BE(i + 5) !== 256 || buf.readUInt16BE(i + 7) !== 256) return null;
      frame = true;
    }
    if (marker === 0xda) return frame ? buf : null;
    i += len + 2;
  }
  return null;
}
function avatars(app, need, store, newId) {
  const route = '/api/account/avatar';
  function owner(req) {
    const db = store.load();
    return req.who.role === 'admin'
      ? (db.settings.adminProfile ||= {})
      : db.users.find((u) => u.id === req.who.uid);
  }
  // Express 4 does not forward rejected promises from async handlers.
  const handle = (fn) => (req, res) =>
    fn(req, res).catch(() => {
      res.status(503).json({ ok: false, error: 'Хранилище фото временно недоступно. Попробуйте позже.' });
    });
  app.get(
    route,
    need('client'),
    handle(async (req, res) => {
      res.setHeader('Cache-Control', 'private, no-store');
      const id = owner(req)?.avatar;
      const buf = id && (await store.getDoc('avatars', id));
      if (!buf) return res.status(404).end();
      res.setHeader('Content-Type', 'image/jpeg');
      res.send(buf);
    }),
  );
  app.put(
    route,
    need('client'),
    handle(async (req, res) => {
      const buf = photo(req.body?.photo);
      if (!buf) return res.status(400).json({ ok: false, error: 'Выберите корректное фото' });
      const id = newId(16);
      await store.putDoc('avatars', id, buf, 'image/jpeg');
      const profile = owner(req);
      if (!profile) {
        await store.delDoc('avatars', id);
        return res.status(401).end();
      }
      const old = profile.avatar;
      profile.avatar = id;
      store.save(store.load());
      if (old) await store.delDoc('avatars', old);
      res.json({ ok: true });
    }),
  );
  app.delete(
    route,
    need('client'),
    handle(async (req, res) => {
      const profile = owner(req),
        id = profile.avatar;
      if (id) await store.delDoc('avatars', id);
      if (profile.avatar === id) {
        delete profile.avatar;
        store.save(store.load());
      }
      res.json({ ok: true });
    }),
  );
}
module.exports = { avatars, changes, details };
