import { registerRoute, addMenu, routes, $, esc, toast, modal, confirmBox } from './core.js';
import { getAll, getSetting, setSetting, openDB } from './db.js';
import { readText, offerFile, textBlob } from './files.js';
import { fmtDateTime, versionStamp, toFa } from './jalali.js';
const PARTS = [
  ['records', 'ثبت‌ها (خودروها، ثبت‌ها، اپراتورها)', ['vehicles', 'movements', 'operators'], 'movements'],
  ['identifications', 'شناسایی‌ها', ['identifications'], 'identifications'],
  ['targets', 'لیست هدف', ['targets'], 'targets'],
  ['batches', 'سابقهٔ ورود فایل‌ها', ['importBatches'], 'importBatches']
];
const ALL = PARTS.map(p => p[0]);
const KEEP = ['target_list_version', 'target_list_imported_at'];
export async function buildBackup(parts = ALL) {
  const o = { schemaVersion: 1, format: 'bamneshin-backup', createdAt: Date.now(), dbVersion: 3, parts };
  for (const [k, , tables] of PARTS) for (const t of tables) o[t] = parts.includes(k) ? await getAll(t) : [];
  o.locations = []; o.positions = [];
  o.settings = {};
  if (parts.includes('targets')) for (const k of KEEP) { const v = await getSetting(k); if (v !== null) o.settings[k] = v; }
  return o;
}
function validate(o) {
  if (!o || o.format !== 'bamneshin-backup') return 'این فایل، پشتیبان برنامه نیست.';
  if (o.schemaVersion !== 1) return 'نسخهٔ این پشتیبان پشتیبانی نمی‌شود.';
  for (const t of ['vehicles', 'movements', 'operators', 'targets', 'importBatches']) if (!Array.isArray(o[t])) return `بخش «${t}» در فایل نیست.`;
  if (o.identifications !== undefined && !Array.isArray(o.identifications)) return 'بخش شناسایی‌ها در فایل خراب است.';
  if (Array.isArray(o.positions) && o.positions.length) { const lid = new Set((o.locations || []).map(l => l.id)); if (o.positions.some(p => !lid.has(p.locationId))) return 'فایل ناسازگار است: موقعیتی بدون محل اصلی دارد.'; }
  const vins = new Set(); for (const v of o.vehicles) { if (!v.vin || vins.has(v.vin)) return 'فایل ناسازگار است: شاسی تکراری یا خالی در خودروها.'; vins.add(v.vin); }
  if (o.movements.some(m => !m.id || !m.vin)) return 'فایل ناسازگار است: ثبت ناقص دارد.';
  if (o.targets.some(t => !t.vin)) return 'فایل ناسازگار است: لیست هدف ناقص است.';
  if ((o.identifications || []).some(x => !x.id || !x.vin)) return 'فایل ناسازگار است: شناسایی ناقص دارد.';
  return '';
}
function partsIn(o) {
  if (Array.isArray(o.parts)) return ALL.filter(k => o.parts.includes(k));
  return ALL.filter(k => k !== 'identifications' || (o.identifications || []).length);
}
async function restore(o, keys) {
  const snaps = await getSetting('safety_snapshots', []);
  snaps.unshift({ at: Date.now(), data: await buildBackup(ALL) });
  await setSetting('safety_snapshots', snaps.slice(0, 3));
  const tables = PARTS.filter(p => keys.includes(p[0])).flatMap(p => p[2]);
  const d = await openDB(), tx = d.transaction([...tables, 'settings'], 'readwrite');
  for (const t of tables) { const s = tx.objectStore(t); s.clear(); (o[t] || []).forEach(r => s.put(r)); }
  if (keys.includes('targets')) { const S = tx.objectStore('settings'); for (const k of KEEP) (o.settings && k in o.settings) ? S.put({ key: k, value: o.settings[k] }) : S.delete(k); }
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error || new Error('تراکنش لغو شد')); });
}
const chk = (id, label, on = true, off = false) => `<label class="chk"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${off ? 'disabled' : ''}>${esc(label)}</label>`;
registerRoute('admin-backup', {
  title: 'پشتیبان‌گیری و بازیابی',
  render: async el => {
    const last = await getSetting('last_backup_at'), snaps = await getSetting('safety_snapshots', []);
    el.innerHTML = `<div class="card"><b>آخرین پشتیبان:</b> ${last ? fmtDateTime(last) : '<b style="color:#C62828">هرگز گرفته نشده</b>'}
      <p class="muted">توصیه: هر روز یک پشتیبان بگیرید و فایل را جایی غیر از همین گوشی هم نگه دارید.</p><button class="btn" id="mk" style="width:100%">ساخت پشتیبان</button></div>
      <div class="card"><b>بازیابی (جایگزینی)</b><p class="muted">بخش‌هایی که انتخاب می‌کنید با محتوای فایل عوض می‌شوند. قبل از آن خودکار یک نسخهٔ ایمنی ساخته می‌شود.</p><input type="file" id="rf" accept=".json"></div>
      <div class="card"><button class="btn sec" id="undo" ${snaps.length ? '' : 'disabled'} style="width:100%">برگرداندن به وضعیت قبل از آخرین بازیابی</button>${snaps.length ? `<p class="muted">نسخهٔ ایمنی: ${fmtDateTime(snaps[0].at)}</p>` : ''}</div>`;
    $('#mk', el).onclick = async () => {
      const r = await modal({ title: 'چه چیزهایی در پشتیبان باشد؟', html: PARTS.map(p => chk('b_' + p[0], p[1])).join(''), buttons: [{ label: 'ساخت', value: 'ok', primary: true }, { label: 'انصراف', value: null }], onValidate: v => (PARTS.some(p => v['b_' + p[0]]) ? '' : 'حداقل یک مورد را انتخاب کنید.') });
      if (r.v !== 'ok') return;
      const keys = ALL.filter(k => r.vals['b_' + k]), o = await buildBackup(keys); await setSetting('last_backup_at', Date.now());
      await offerFile('پشتیبان', `vehicle-scan-backup-${versionStamp()}.json`, textBlob(JSON.stringify(o))); routes['admin-backup'].render(el);
    };
    $('#rf', el).onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      let o; try { o = JSON.parse(await readText(f)); } catch { return toast('فایل JSON معتبر نیست.', 4000); }
      const err = validate(o); if (err) return modal({ title: 'فایل رد شد', html: `<p>${esc(err)}</p>`, buttons: [{ label: 'باشه', value: 'ok', primary: true }] });
      const inFile = partsIn(o), cur = {}; for (const p of PARTS) cur[p[0]] = (await getAll(p[3])).length;
      const r = await modal({
        title: 'بازیابی پشتیبان', html: `<p class="muted">تاریخ ساخت فایل: ${o.createdAt ? fmtDateTime(o.createdAt) : '—'}</p>`
          + PARTS.map(p => { const on = inFile.includes(p[0]); return `<div>${chk('r_' + p[0], p[1], on, !on)}<div class="muted" style="margin:-4px 32px 6px 0">فعلی: ${toFa(cur[p[0]])} — در فایل: ${on ? toFa((o[p[3]] || []).length) : 'ندارد'}</div></div>`; }).join('')
          + '<p><b>بخش‌های انتخاب‌شده جایگزین می‌شوند.</b> برای ادامه، کلمهٔ «بازیابی» را بنویسید:</p><input id="w">',
        onValidate: v => (!inFile.some(k => v['r_' + k]) ? 'حداقل یک بخش را انتخاب کنید.' : v.w.trim() !== 'بازیابی' ? 'کلمهٔ «بازیابی» را درست بنویسید.' : '')
      });
      if (r.v !== 'ok') return;
      try { await restore(o, inFile.filter(k => r.vals['r_' + k])); toast('بازیابی انجام شد', 3500); routes['admin-backup'].render(el); } catch (er) { toast('بازیابی انجام نشد و اطلاعات فعلی دست‌نخورده ماند: ' + (er.message || ''), 6000); }
    };
    $('#undo', el).onclick = async () => {
      if (!(await confirmBox('برگرداندن', 'اطلاعات فعلی با نسخهٔ ایمنی قبل از آخرین بازیابی جایگزین می‌شود. ادامه می‌دهید؟'))) return;
      try { await restore(snaps[0].data, ALL); toast('برگردانده شد', 3500); routes['admin-backup'].render(el); } catch (er) { toast('انجام نشد: ' + (er.message || ''), 6000); }
    };
  }
});
addMenu({ label: 'پشتیبان‌گیری و بازیابی', route: 'admin-backup', order: 50 });
const homeRender = routes.home?.render;
if (homeRender) routes.home.render = async el => {
  await homeRender(el);
  const n = (await getAll('movements')).length, last = await getSetting('last_backup_at', 0);
  if (n && (Date.now() - last) > 3 * 86400000) el.insertAdjacentHTML('beforeend', '<div class="card" style="background:#FFF3E0">چند روز است پشتیبان نگرفته‌اید. از منو «پشتیبان‌گیری و بازیابی» را بزنید.</div>');
};
