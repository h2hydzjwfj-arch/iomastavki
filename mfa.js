'use strict';
const crypto = require('node:crypto'),
  OTP = require('otpauth'),
  QR = require('qrcode');
const key = () =>
  crypto
    .createHash('sha256')
    .update('ioma/mfa/v1/' + process.env.SESSION_SECRET)
    .digest();
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');
function seal(secret) {
  const iv = crypto.randomBytes(12),
    c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  return Buffer.concat([iv, c.update(secret), c.final(), c.getAuthTag()]).toString('base64');
}
function open(value) {
  const b = Buffer.from(value, 'base64'),
    c = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  c.setAuthTag(b.subarray(-16));
  return Buffer.concat([c.update(b.subarray(12, -16)), c.final()]).toString();
}
function otp(secret) {
  return new OTP.TOTP({ issuer: 'IOMASTAVKA', label: 'admin', secret: OTP.Secret.fromBase32(secret) });
}
function consume(m, code) {
  const token = String(code || '')
    .trim()
    .toLowerCase();
  const i = m.recovery.indexOf(hash(token));
  if (i >= 0) {
    m.recovery.splice(i, 1);
    return true;
  }
  if (!/^\d{6}$/.test(token)) return false;
  try {
    const timestamp = Date.now(),
      delta = otp(open(m.secret)).validate({ token, window: 1, timestamp });
    const step = Math.floor(timestamp / 30000) + delta;
    if (delta === null || step <= m.last) return false;
    m.last = step;
    return true;
  } catch {
    return false;
  }
}
function setup(app, portal, limiter) {
  const pending = new Map(),
    route = '/api/security/mfa';
  app.get(route, portal.admin, (req, res) => {
    const m = portal.store.load().settings?.mfa;
    res
      .set('Cache-Control', 'no-store')
      .json({ active: !!m, remaining: m?.recovery.length, available: !!process.env.SESSION_SECRET });
  });
  app.post(route, portal.admin, limiter, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const error = (message) => res.status(400).json({ error: message });
    const d = portal.store.load(),
      s = (d.settings ||= {}),
      b = req.body || {},
      id = hash(req.cookies.auth);
    if (!portal.adminPasswordOk(String(b.password || ''))) return error('Проверьте пароль');
    if (s.mfa) {
      if (b.action !== 'disable' || !consume(s.mfa, b.code))
        return error('Нужен новый код приложения или резервный код');
      delete s.mfa;
    } else {
      if (!process.env.SESSION_SECRET)
        return error('Для подключения нужен постоянный SESSION_SECRET на сервере');
      if (b.action === 'start') {
        const secret = new OTP.Secret({ size: 20 }).base32;
        for (const [k, v] of pending) if (v.until < Date.now()) pending.delete(k);
        pending.set(id, { secret, until: Date.now() + 300000 });
        try {
          return res.json({ qr: await QR.toDataURL(otp(secret).toString()), secret });
        } catch {
          return error('Не удалось создать QR-код');
        }
      }
      const p = pending.get(id);
      if (!p || p.until < Date.now() || b.action !== 'confirm') return error('Начните подключение заново');
      const recovery = Array.from({ length: 8 }, () => crypto.randomBytes(10).toString('hex'));
      const m = { secret: seal(p.secret), last: 0, recovery: recovery.map(hash) };
      if (!consume(m, b.code)) return error('Проверьте код и время на телефоне');
      pending.clear();
      s.mfa = m;
      res.locals.recovery = recovery;
    }
    s.adminSv = (s.adminSv || 0) + 1;
    portal.store.save(d);
    portal.log(req, 'security', { result: s.mfa ? '2FA включена' : '2FA отключена' });
    res.clearCookie('auth', { path: '/' }).json({ ok: true, recovery: res.locals.recovery });
  });
}
module.exports = { setup, consume, seal };
