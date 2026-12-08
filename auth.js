import { getSetting, setSetting } from './db.js';
import { SETUP_CODE_HASH } from './config.js';
import { modal } from './core.js';
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export const sha256 = async t => hex(await crypto.subtle.digest('SHA-256', enc.encode(t)));
async function pbkdf2(pass, saltHex) {
  const salt = Uint8Array.from(saltHex.match(/../g).map(x => parseInt(x, 16)));
  const k = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, k, 256));
}
const MAX_FAIL = 5, LOCK_MS = 5 * 60 * 1000, SESSION_MS = 10 * 60 * 1000;
let until = 0;
export const hasPassword = async () => !!(await getSetting('admin_password_hash'));
async function setPassword(pass) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  await setSetting('admin_password_salt', salt);
  await setSetting('admin_password_hash', await pbkdf2(pass, salt));
}
async function checkPassword(pass) {
  const lock = await getSetting('admin_locked_until', 0);
  if (Date.now() < lock) return `به‌دلیل تلاش‌های اشتباه قفل است. ${Math.ceil((lock - Date.now()) / 60000)} دقیقهٔ دیگر تلاش کنید.`;
  const ok = await pbkdf2(pass, await getSetting('admin_password_salt')) === await getSetting('admin_password_hash');
  if (ok) { await setSetting('admin_fail_count', 0); return ''; }
  const n = (await getSetting('admin_fail_count', 0)) + 1;
  if (n >= MAX_FAIL) { await setSetting('admin_fail_count', 0); await setSetting('admin_locked_until', Date.now() + LOCK_MS); return 'پنج بار اشتباه بود. ۵ دقیقه قفل شد.'; }
  await setSetting('admin_fail_count', n); return `رمز اشتباه است. (${MAX_FAIL - n} تلاش باقی مانده)`;
}
const field = (id, label, type = 'password') => `<label>${label}</label><input id="${id}" type="${type}" autocomplete="off">`;

export async function requireAdmin() {
  if (Date.now() < until) return true;
  if (!(await hasPassword())) {
    const r = await modal({
      title: 'تعیین رمز مدیر', html: '<p class="muted">برای بار اول، کد راه‌اندازی محرمانه را وارد و یک رمز تعیین کنید.</p>' + field('code', 'کد راه‌اندازی', 'text') + field('p1', 'رمز جدید (حداقل ۴ کاراکتر)') + field('p2', 'تکرار رمز'),
      onValidate: async v => {
        if (await sha256(v.code.trim()) !== SETUP_CODE_HASH) return 'کد راه‌اندازی درست نیست.';
        if (v.p1.length < 4) return 'رمز خیلی کوتاه است.';
        if (v.p1 !== v.p2) return 'رمز و تکرارش یکی نیست.';
        return '';
      }
    });
    if (r.v !== 'ok') return false;
    await setPassword(r.vals.p1); until = Date.now() + SESSION_MS; return true;
  }
  const r = await modal({ title: 'رمز مدیر', html: field('pw', 'رمز را وارد کنید'), onValidate: v => checkPassword(v.pw) });
  if (r.v !== 'ok') return false;
  until = Date.now() + SESSION_MS; return true;
}
export async function changePassword() {
  if (!(await requireAdmin())) return false;
  const r = await modal({
    title: 'تغییر رمز مدیر', html: field('old', 'رمز فعلی') + field('p1', 'رمز جدید (حداقل ۴ کاراکتر)') + field('p2', 'تکرار رمز جدید'),
    onValidate: async v => {
      const m = await checkPassword(v.old); if (m) return m;
      if (v.p1.length < 4) return 'رمز جدید خیلی کوتاه است.';
      return v.p1 === v.p2 ? '' : 'رمز جدید و تکرارش یکی نیست.';
    }
  });
  if (r.v !== 'ok') return false;
  await setPassword(r.vals.p1); return true;
}
