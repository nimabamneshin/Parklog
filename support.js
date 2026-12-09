import { registerRoute, $, esc, toast, modal } from './core.js';
import { getSetting, getAll } from './db.js';
import { readText, offerFile, textBlob } from './files.js';
import { parseTargetText, parseTargetObject, confirmAndApplyTargets } from './targets.js';
import { versionStamp } from './jalali.js';
const handlers = {};
export const registerFileHandler = (ext, fn) => { handlers[ext] = fn; };
const info = (t, m) => modal({ title: t, html: `<p>${m}</p>`, buttons: [{ label: 'باشه', value: 'ok', primary: true }] });
async function processFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (handlers[ext]) return handlers[ext](file);
  if (ext === 'xlsx' || ext === 'xls') return info('Excel', 'خواندن Excel در این مرورگر ممکن نشد.');
  const text = await readText(file); let o = null; try { o = JSON.parse(text); } catch { }
  if (o) {
    if (o.kind === 'location-config') return info('مکان‌ها', 'مکان‌ها در برنامه ثابت هستند و نیازی به این فایل نیست.');
    if (o.kind === 'target-list') { if (await confirmAndApplyTargets(parseTargetObject(o), { fileName: file.name })) toast('لیست هدف بارگذاری شد'); return; }
    if (o.format === 'bamneshin-backup') return info('پشتیبان کامل', 'بازیابی پشتیبان کامل فقط از بخش «پشتیبان‌گیری و بازیابی» انجام می‌شود.');
    if (o.format === 'bamneshin-operator-export' || o.format === 'bamneshin-identify-export') return info('فایل اپراتور', 'فایل ثبت‌ها و شناسایی‌های اپراتورها را مدیر وارد می‌کند، نه اپراتور.');
    return info('فایل ناشناخته', 'این فایل برای برنامه شناخته‌شده نیست.');
  }
  if (await confirmAndApplyTargets(parseTargetText(text), { fileName: file.name })) toast('لیست هدف بارگذاری شد');
}
export async function buildOperatorExport() {
  const id = await getSetting('device_operator_id'), name = await getSetting('device_operator_name', '');
  const mv = (await getAll('movements')).filter(m => m.operatorId === id && !m.deleted).sort((a, b) => a.timestamp - b.timestamp);
  const o = { schemaVersion: 1, format: 'bamneshin-operator-export', exportedAt: Date.now(), operatorId: id, operatorName: name, targetListVersion: await getSetting('target_list_version', ''), recordCount: mv.length,
    movements: mv.map(m => ({ id: m.id, vin: m.vin, vehicleType: m.vehicleType, primaryLocation: m.primaryLocationName, secondaryLocation: m.secondaryLocationName || '', notes: m.notes || '', timestamp: m.timestamp, operatorId: m.operatorId, inTargetList: !!m.inTargetList })) };
  return { id, o };
}
export async function buildIdentifyExport() {
  const id = await getSetting('device_operator_id'), name = await getSetting('device_operator_name', '');
  const items = (await getAll('identifications')).filter(m => m.operatorId === id && !m.deleted).sort((a, b) => a.timestamp - b.timestamp);
  const o = { schemaVersion: 1, format: 'bamneshin-identify-export', exportedAt: Date.now(), operatorId: id, operatorName: name, targetListVersion: await getSetting('target_list_version', ''), recordCount: items.length,
    identifications: items.map(m => ({ id: m.id, vin: m.vin, vehicleType: m.vehicleType || null, timestamp: m.timestamp, operatorId: m.operatorId, inTargetList: !!m.inTargetList })) };
  return { id, o };
}
registerRoute('backup', {
  title: 'پشتیبان',
  render: async el => {
    const [{ id, o }, { o: q }] = await Promise.all([buildOperatorExport(), buildIdentifyExport()]), day = versionStamp().slice(0, 8);
    el.innerHTML = `<div class="card"><b>بارگذاری فایل لیست اهداف</b><p class="muted">فایلی که مدیر فرستاده را انتخاب کنید (نوعش خودکار تشخیص داده می‌شود).</p>
      <input type="file" id="f" accept=".json,.csv,.txt,.xlsx,.xls"></div>
      <div class="card"><b>ثبت خودرو</b><p>تعداد ثبت‌های این دستگاه: <b>${o.recordCount}</b></p>
      <button class="btn" id="out" ${o.recordCount ? '' : 'disabled'}>ذخیره / ارسال فایل ثبت‌ها برای مدیر</button></div>
      <div class="card"><b>شناسایی خودرو</b><p>تعداد شناسایی‌های این دستگاه: <b>${q.recordCount}</b></p>
      <button class="btn" id="outId" ${q.recordCount ? '' : 'disabled'}>ذخیره / ارسال فایل شناسایی‌ها برای مدیر</button></div>`;
    $('#f', el).onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { await processFile(f); } catch (err) { info('خطا', esc(err.message || 'فایل خوانده نشد.')); } };
    $('#out', el).onclick = () => offerFile('فایل ثبت‌های این دستگاه', `vehicle-scan-${id}-${day}.json`, textBlob(JSON.stringify(o, null, 2)));
    $('#outId', el).onclick = () => offerFile('فایل شناسایی‌های این دستگاه', `vehicle-scan-identify-${id}-${day}.json`, textBlob(JSON.stringify(q, null, 2)));
  }
});
