import { getSetting, openDB, get } from './db.js';
import { toEn, versionStamp } from './jalali.js';
import { confirmBox, toast } from './core.js';
export function normalizeVin(s) { return toEn(String(s ?? '')).toUpperCase().replace(/[^A-Z0-9]/g, ''); }
export const vinValid = v => v.length >= 5 && v.length <= 25;
export function parseType(s) {
  const t = String(s ?? '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').toLowerCase();
  if (/shahin|شاهین/.test(t)) return 'shahin';
  if (/quick|کو[یئ]{1,2}ک/.test(t)) return 'quick';
  return null;
}
const HEADER = /^(vin|chassis|شاسی|شماره ?شاسی|نوع|type)$/i;
function collect(rows) {
  const seen = new Set(), vehicles = []; let duplicate = 0, invalid = 0;
  for (const [a, b] of rows) {
    const vin = normalizeVin(a); if (!vinValid(vin)) { invalid++; continue; }
    if (seen.has(vin)) { duplicate++; continue; } seen.add(vin); vehicles.push({ vin, type: parseType(b) });
  }
  return { vehicles, duplicate, invalid };
}
export function parseTargetText(text) {
  const rows = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => l.split(/[,;،\t]/).map(c => c.trim().replace(/^"|"$/g, '')));
  if (rows.length && HEADER.test(rows[0][0])) rows.shift();
  return collect(rows);
}
export function parseTargetObject(o) {
  if (!o || o.kind !== 'target-list' || !Array.isArray(o.vehicles)) throw new Error('فایل لیست هدف معتبر نیست.');
  const r = collect(o.vehicles.map(v => [v?.vin, v?.type])); r.version = o.version ? String(o.version) : null; return r;
}
export async function confirmAndApplyTargets(p, { fileName = '', version, silent = false } = {}) {
  version = version || p.version || versionStamp();
  const old = await getSetting('target_list_version');
  if (!p.vehicles.length) { if (!silent) await confirmBox('لیست هدف', 'هیچ شمارهٔ معتبری در فایل پیدا نشد.'); return false; }
  const ok = silent || await confirmBox('بارگذاری لیست هدف', `خودروی معتبر: ${p.vehicles.length}<br>تکراری: ${p.duplicate}<br>نامعتبر: ${p.invalid}<br>نسخه: <span class="ltr">${version}</span>` + (old ? `<br><br><b>لیست قبلی (${old}) کاملاً جایگزین می‌شود.</b> ثبت‌های قبلی تغییر نمی‌کنند.` : ''));
  if (!ok) return false;
  const now = Date.now(), d = await openDB(), tx = d.transaction(['targets', 'settings', 'importBatches'], 'readwrite');
  const T = tx.objectStore('targets'); T.clear();
  for (const v of p.vehicles) T.put({ vin: v.vin, vehicleType: v.type || null, listVersion: version, importedAt: now });
  const S = tx.objectStore('settings'); S.put({ key: 'target_list_version', value: version }); S.put({ key: 'target_list_imported_at', value: now });
  tx.objectStore('importBatches').add({ kind: 'target-list', sourceFileName: fileName, importedAt: now, totalRecords: p.vehicles.length + p.duplicate + p.invalid, newRecords: p.vehicles.length, duplicateRecords: p.duplicate, invalidRecords: p.invalid, newVehicles: 0, existingVehicles: 0, targetListVersion: version });
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error); });
  return true;
}
export const hasTargetList = async () => !!(await getSetting('target_list_version'));
export const findTarget = vin => get('targets', vin);
export async function syncTargetsFromSite({ manual = false } = {}) {
  try {
    const r = await fetch('targets.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) { if (manual) toast('فایل targets.json در سایت پیدا نشد.', 4000); return false; }
    const p = parseTargetObject(await r.json()), cur = await getSetting('target_list_version');
    if (!p.vehicles.length) { if (manual) toast('فایل لیست خالی است.', 4000); return false; }
    if (cur && (!p.version || p.version <= cur)) { if (manual) toast('لیست شما به‌روز است.', 3000); return false; }
    const ok = await confirmAndApplyTargets(p, { fileName: 'targets.json', version: p.version || undefined, silent: true });
    if (ok) toast('لیست هدف به‌روز شد (' + p.vehicles.length + ' خودرو)', 4500);
    return ok;
  } catch { if (manual) toast('اتصال به سایت ممکن نیست.', 4000); return false; }
}
