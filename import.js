import { registerRoute, addMenu, $, esc, toast, modal, confirmBox } from './core.js';
import { getAll, getSetting, setSetting, openDB } from './db.js';
import { requireAdmin } from './auth.js';
import { buildBackup } from './backup.js';
import { readText, readBuffer, offerFile, textBlob } from './files.js';
import { normalizeVin, vinValid, parseType, parseTargetObject, confirmAndApplyTargets, syncTargetsFromSite } from './targets.js';
import { normName, allLocations, allPositions } from './locations.js';
import { registerFileHandler } from './support.js';
import { fmtDateTime, versionStamp } from './jalali.js';

const loadXlsx = () => new Promise(r => {
  if (window.XLSX) return r(window.XLSX);
  const s = document.createElement('script'); s.src = 'xlsx.full.min.js';
  s.onload = () => r(window.XLSX || null); s.onerror = () => r(null); document.head.appendChild(s);
});
export async function readRows(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'xlsx' || ext === 'xls') {
    const X = await loadXlsx(); if (!X) throw new Error('کتابخانهٔ Excel (xlsx.full.min.js) در پروژه نیست. طبق راهنما آن را آپلود کنید.');
    const wb = X.read(await readBuffer(file), { type: 'array' });
    return X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' }).map(r => r.map(c => String(c ?? '').trim()));
  }
  return (await readText(file)).split(/\r?\n/).filter(l => l.trim()).map(l => l.split(/[,;،\t]/).map(c => c.trim().replace(/^"|"$/g, '')));
}
export function autoColumns(rows) {
  const w = Math.max(0, ...rows.slice(0, 50).map(r => r.length)), h = (rows[0] || []).map(c => String(c).toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک'));
  let vinCol = h.findIndex(c => /vin|chassis|شاسی/.test(c)), typeCol = h.findIndex(c => /type|نوع/.test(c));
  const hasHeader = vinCol >= 0;
  if (vinCol < 0) { let best = 0; for (let c = 0; c < w; c++) { const n = rows.slice(0, 500).filter(r => normalizeVin(r[c]).length === 17).length; if (n > best) { best = n; vinCol = c; } } }
  if (typeCol < 0) { let best = 0; for (let c = 0; c < w; c++) { if (c === vinCol) continue; const n = rows.slice(0, 200).filter(r => parseType(r[c])).length; if (n > best) { best = n; typeCol = c; } } }
  return { vinCol, typeCol, hasHeader, width: w };
}
export function rowsToTargets(rows, { vinCol, typeCol, hasHeader }) {
  const seen = new Set(), vehicles = []; let duplicate = 0, invalid = 0;
  for (const r of hasHeader ? rows.slice(1) : rows) {
    const vin = normalizeVin(r[vinCol]); if (!vinValid(vin)) { invalid++; continue; }
    if (seen.has(vin)) { duplicate++; continue; } seen.add(vin); vehicles.push({ vin, type: typeCol >= 0 ? parseType(r[typeCol]) : null });
  }
  return { vehicles, duplicate, invalid };
}
async function readTargetFile(file, { mapping }) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'json') { const p = parseTargetObject(JSON.parse(await readText(file))); return { p, version: p.version || undefined, fileName: file.name }; }
  const rows = await readRows(file); if (!rows.length) throw new Error('فایل خالی است.');
  const a = autoColumns(rows); let cfg = { vinCol: a.vinCol, typeCol: a.typeCol, hasHeader: a.hasHeader }, version;
  if (mapping) {
    const lab = c => { const n = (rows[a.hasHeader ? 1 : 0] || [])[c] || '', t = rows[0][c] || ''; return `ستون ${c + 1}: ${esc(a.hasHeader ? t : n).slice(0, 30)}`; };
    const opts = (none, sel) => (none ? `<option value="-1" ${sel < 0 ? 'selected' : ''}>— ندارد —</option>` : '') + Array.from({ length: a.width }, (_, c) => `<option value="${c}" ${c === sel ? 'selected' : ''}>${lab(c)}</option>`).join('');
    const r = await modal({
      title: 'نگاشت ستون‌ها', html: `<label>ستون شاسی</label><select id="vc">${opts(false, a.vinCol)}</select><label>ستون نوع خودرو (اختیاری)</label><select id="tc">${opts(true, a.typeCol)}</select>
        <label>ردیف اول عنوان است؟</label><select id="hh"><option value="1" ${a.hasHeader ? 'selected' : ''}>بله</option><option value="0" ${a.hasHeader ? '' : 'selected'}>خیر</option></select>
        <label>شناسهٔ نسخهٔ لیست</label><input id="ver" class="ltr" value="${versionStamp()}">`,
      onValidate: v => (v.vc === '' ? 'ستون شاسی را انتخاب کنید.' : '')
    });
    if (r.v !== 'ok') return null;
    cfg = { vinCol: +r.vals.vc, typeCol: +r.vals.tc, hasHeader: r.vals.hh === '1' }; version = r.vals.ver.trim() || undefined;
  }
  return { p: rowsToTargets(rows, cfg), version, fileName: file.name };
}

async function importTargetFile(file, opts) {
  const r = await readTargetFile(file, opts); if (!r) return false;
  return confirmAndApplyTargets(r.p, { fileName: r.fileName, version: r.version });
}
async function convertTargetFile(file) {
  const r = await readTargetFile(file, { mapping: true }); if (!r) return;
  if (!r.p.vehicles.length) return toast('هیچ شمارهٔ معتبری در فایل پیدا نشد.', 4000);
  const ver = r.version || versionStamp();
  const o = { schemaVersion: 1, kind: 'target-list', version: ver, vehicles: r.p.vehicles.map(v => ({ vin: v.vin, type: v.type || null })) };
  const m = await modal({ title: 'فایل لیست هدف آماده شد', html: `خودروی معتبر: <b>${r.p.vehicles.length}</b><br>تکراری: ${r.p.duplicate}<br>نامعتبر: ${r.p.invalid}<br>نسخه: <b class="ltr">${esc(ver)}</b>`, buttons: [{ label: 'ذخیره / ارسال فایل', value: 'ok', primary: true }, { label: 'بستن', value: null }] });
  if (m.v === 'ok') await offerFile('فایل لیست هدف', 'targets.json', textBlob(JSON.stringify(o)));
}

registerFileHandler('xlsx', f => importTargetFile(f, { mapping: false }).then(ok => ok && toast('لیست هدف بارگذاری شد')).catch(e => toast(e.message, 5000)));
registerFileHandler('xls', f => importTargetFile(f, { mapping: false }).then(ok => ok && toast('لیست هدف بارگذاری شد')).catch(e => toast(e.message, 5000)));

const TYPES = ['shahin', 'quick'];
async function importOperatorFiles(files) {
  const results = [];
  for (const file of files) {
    const st = { name: file.name, total: 0, newRec: 0, dup: 0, invalid: 0, newVeh: 0, oldVeh: 0, error: '' };
    try {
      let o; try { o = JSON.parse(await readText(file)); } catch { throw new Error('فایل JSON معتبر نیست.'); }
      if (o.format === 'bamneshin-identify-export') { st.kind = 'identify'; await importIdentifyFile(o, file, st); results.push(st); continue; }
      if (o.format !== 'bamneshin-operator-export') throw new Error('این فایل، فایل ثبت‌ها یا شناسایی‌های اپراتور نیست.');
      if (o.schemaVersion !== 1) throw new Error('نسخهٔ فایل پشتیبانی نمی‌شود.');
      if (!Array.isArray(o.movements)) throw new Error('فهرست ثبت‌ها در فایل نیست.');
      const [movs, vehs] = await Promise.all([getAll('movements'), getAll('vehicles')]), locs = allLocations(), poss = allPositions();
      const ids = new Set(movs.map(m => m.id)), vmap = new Map(vehs.map(v => [v.vin, v.id])), fresh = [], vtype = new Map(), seenVin = new Set();
      for (const r of o.movements) {
        st.total++;
        const vin = normalizeVin(r?.vin), ts = Number(r?.timestamp);
        if (!r || typeof r.id !== 'string' || !r.id || !vinValid(vin) || !TYPES.includes(r.vehicleType) || typeof r.primaryLocation !== 'string' || !r.primaryLocation.trim() || !Number.isFinite(ts) || ts <= 0 || !(r.operatorId || o.operatorId)) { st.invalid++; continue; }
        if (!seenVin.has(vin)) { seenVin.add(vin); vmap.has(vin) ? st.oldVeh++ : st.newVeh++; }
        if (ids.has(r.id)) { st.dup++; continue; } ids.add(r.id);
        const pl = locs.find(l => normName(l.name) === normName(r.primaryLocation)), sn = String(r.secondaryLocation || ''), ps = pl && sn ? poss.find(p => p.locationId === pl.id && normName(p.name) === normName(sn)) : null;
        fresh.push({ id: r.id, vin, vehicleType: r.vehicleType, primaryLocationId: pl ? pl.id : null, primaryLocationName: r.primaryLocation, secondaryLocationId: ps ? ps.id : null, secondaryLocationName: sn, notes: String(r.notes || ''), timestamp: ts, operatorId: String(r.operatorId || o.operatorId), inTargetList: !!r.inTargetList });
        if (!vtype.has(vin) || ts >= vtype.get(vin).ts) vtype.set(vin, { ts, t: r.vehicleType });
      }
      st.newRec = fresh.length;
      const nm = String(o.operatorName || '').trim(), exOp = (await getAll('operators')).find(x => x.id === String(o.operatorId));
      const d = await openDB(), tx = d.transaction(['importBatches', 'vehicles', 'movements', 'operators'], 'readwrite');
      const done = new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error); });
      const batch = { kind: 'operator-json', sourceFileName: file.name, importedAt: Date.now(), sourceOperatorId: o.operatorId || null, totalRecords: st.total, newRecords: st.newRec, duplicateRecords: st.dup, invalidRecords: st.invalid, newVehicles: st.newVeh, existingVehicles: st.oldVeh, targetListVersion: o.targetListVersion || null };
      const newVins = [...vtype.keys()].filter(v => !vmap.has(v));

      if (o.operatorId && (nm || !exOp) && (!exOp || (o.exportedAt || 0) >= (exOp.nameAt || 0))) tx.objectStore('operators').put({ id: String(o.operatorId), displayName: nm || exOp?.displayName || '', nameAt: o.exportedAt || Date.now() });
      tx.objectStore('importBatches').add(batch).onsuccess = e => {
        const bid = e.target.result, M = tx.objectStore('movements');
        const addMovs = () => fresh.forEach(m => M.add({ ...m, vehicleId: vmap.get(m.vin), sourceBatchId: bid }));
        let left = newVins.length; if (!left) return addMovs();
        newVins.forEach(vin => tx.objectStore('vehicles').add({ vin, vehicleType: vtype.get(vin).t }).onsuccess = ev => { vmap.set(vin, ev.target.result); if (--left === 0) addMovs(); });
      };
      await done;
    } catch (e) { st.error = e.message || 'خطا'; }
    results.push(st);
  }
  return results;
}
async function importIdentifyFile(o, file, st) {
  if (o.schemaVersion !== 1) throw new Error('نسخهٔ فایل پشتیبانی نمی‌شود.');
  if (!Array.isArray(o.identifications)) throw new Error('فهرست شناسایی‌ها در فایل نیست.');
  const ids = new Set((await getAll('identifications')).map(x => x.id)), fresh = [];
  for (const r of o.identifications) {
    st.total++;
    const vin = normalizeVin(r?.vin), ts = Number(r?.timestamp);
    if (!r || typeof r.id !== 'string' || !r.id || !vinValid(vin) || !Number.isFinite(ts) || ts <= 0 || !(r.operatorId || o.operatorId)) { st.invalid++; continue; }
    if (ids.has(r.id)) { st.dup++; continue; } ids.add(r.id);
    fresh.push({ id: r.id, vin, vehicleType: TYPES.includes(r.vehicleType) ? r.vehicleType : null, timestamp: ts, operatorId: String(r.operatorId || o.operatorId), inTargetList: !!r.inTargetList });
  }
  st.newRec = fresh.length;
  const nm = String(o.operatorName || '').trim(), exOp = (await getAll('operators')).find(x => x.id === String(o.operatorId));
  const d = await openDB(), tx = d.transaction(['importBatches', 'identifications', 'operators'], 'readwrite');
  const done = new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error); });
  if (o.operatorId && (nm || !exOp) && (!exOp || (o.exportedAt || 0) >= (exOp.nameAt || 0))) tx.objectStore('operators').put({ id: String(o.operatorId), displayName: nm || exOp?.displayName || '', nameAt: o.exportedAt || Date.now() });
  tx.objectStore('importBatches').add({ kind: 'identify-json', sourceFileName: file.name, importedAt: Date.now(), sourceOperatorId: o.operatorId || null, totalRecords: st.total, newRecords: st.newRec, duplicateRecords: st.dup, invalidRecords: st.invalid, newVehicles: 0, existingVehicles: 0, targetListVersion: o.targetListVersion || null }).onsuccess = e => {
    const bid = e.target.result, Q = tx.objectStore('identifications');
    fresh.forEach(m => Q.add({ ...m, sourceBatchId: bid }));
  };
  await done;
}
const statHtml = s => `<div class="card"><b class="ltr" style="display:block">${esc(s.name)}</b>` + (s.error ? `<div class="err">${esc(s.error)}</div>`
  : s.kind === 'identify' ? `<span class="muted">فایل شناسایی‌ها</span><br>کل رکوردها: ${s.total} — <b>جدید: ${s.newRec}</b> — تکراری: ${s.dup} — نامعتبر: ${s.invalid}`
  : `<span class="muted">فایل ثبت‌ها</span><br>کل رکوردها: ${s.total} — <b>جدید: ${s.newRec}</b> — تکراری: ${s.dup} — نامعتبر: ${s.invalid}<br>خودروی جدید: ${s.newVeh} — خودرویی که قبلاً بود: ${s.oldVeh}`) + '</div>';
const txDone = tx => new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error); });
async function deleteBatch(b) {
  const [movs, vehs, ids] = await Promise.all([getAll('movements'), getAll('vehicles'), getAll('identifications')]);
  const gone = movs.filter(m => m.sourceBatchId === b.id), goneIds = new Set(gone.map(m => m.id)), goneVins = new Set(gone.map(m => m.vin));
  const keepVins = new Set(movs.filter(m => !goneIds.has(m.id)).map(m => m.vin));
  const d = await openDB(), tx = d.transaction(['importBatches', 'movements', 'identifications', 'vehicles'], 'readwrite');
  gone.forEach(m => tx.objectStore('movements').delete(m.id));
  ids.filter(x => x.sourceBatchId === b.id).forEach(x => tx.objectStore('identifications').delete(x.id));
  vehs.filter(v => goneVins.has(v.vin) && !keepVins.has(v.vin)).forEach(v => tx.objectStore('vehicles').delete(v.id));
  tx.objectStore('importBatches').delete(b.id);
  await txDone(tx);
}
async function resetAll(withTargets) {
  const snaps = await getSetting('safety_snapshots', []);
  snaps.unshift({ at: Date.now(), data: await buildBackup() });
  await setSetting('safety_snapshots', snaps.slice(0, 3));
  const names = ['vehicles', 'movements', 'operators', 'identifications', 'importBatches'].concat(withTargets ? ['targets'] : []);
  const d = await openDB(), tx = d.transaction(names.concat('settings'), 'readwrite');
  names.forEach(n => tx.objectStore(n).clear());
  if (withTargets) { tx.objectStore('settings').delete('target_list_version'); tx.objectStore('settings').delete('target_list_imported_at'); }
  await txDone(tx);
}
registerRoute('import-operators', {
  title: 'ورود فایل اپراتورها', admin: true,
  render: async el => {
    const draw = async (res = []) => {
      const b = (await getAll('importBatches')).filter(x => x.kind === 'operator-json' || x.kind === 'identify-json').sort((a, c) => c.importedAt - a.importedAt);
      el.innerHTML = `<div class="card"><label>فایل‌های JSON اپراتورها (ثبت‌ها یا شناسایی‌ها، چند فایل همزمان)</label><input type="file" id="f" accept=".json" multiple></div><div id="res">${res.map(statHtml).join('')}</div>
        <h3 style="color:var(--od)">سابقهٔ ورود فایل‌ها</h3>` + (b.length ? `<div style="overflow-x:auto"><table style="border-collapse:collapse;min-width:100%;font-size:14px"><tr style="background:var(--ol)"><th>فایل</th><th>نوع</th><th>زمان</th><th>اپراتور</th><th>کل</th><th>جدید</th><th>تکراری</th><th>نامعتبر</th><th>خودروی جدید</th><th></th></tr>`
        + b.map(x => `<tr style="border-bottom:1px solid #eee"><td class="ltr">${esc(x.sourceFileName)}</td><td>${x.kind === 'identify-json' ? 'شناسایی' : 'ثبت'}</td><td>${fmtDateTime(x.importedAt)}</td><td class="ltr">${esc(x.sourceOperatorId || '')}</td><td>${x.totalRecords}</td><td>${x.newRecords}</td><td>${x.duplicateRecords}</td><td>${x.invalidRecords}</td><td>${x.newVehicles}</td><td><button class="btn sec" data-b="${x.id}">حذف</button></td></tr>`).join('') + '</table></div>' : '<div class="muted">هنوز فایلی وارد نشده است.</div>')
        + '<button class="btn sec" id="rst" style="width:100%;margin-top:18px">پاک‌کردن همهٔ اطلاعات برنامه</button>';
      $('#f', el).onchange = async e => { const fs = [...e.target.files]; if (!fs.length) return; draw(await importOperatorFiles(fs)); };
      el.querySelectorAll('[data-b]').forEach(btn => btn.onclick = async () => {
        const x = b.find(y => y.id === +btn.dataset.b); if (!x) return;
        if (!(await confirmBox('حذف رکوردهای این فایل', `<b class="ltr">${esc(x.sourceFileName)}</b><br>${x.newRecords} رکورد وارد‌شده از این فایل حذف می‌شود و سطر سابقه هم پاک می‌شود. ثبت‌هایی که روی همین گوشی ساخته شده‌اند دست نمی‌خورند.`))) return;
        try { await deleteBatch(x); toast('حذف شد'); draw(); } catch (err) { toast('حذف انجام نشد: ' + (err.message || ''), 5000); }
      });
      $('#rst', el).onclick = async () => {
        const r = await modal({ title: 'پاک‌کردن همهٔ اطلاعات', html: '<p>همهٔ ثبت‌ها، شناسایی‌ها، خودروها، اپراتورها و سابقهٔ ورود فایل‌ها پاک می‌شود. نام این دستگاه، رمز مدیر و شناسهٔ دستگاه می‌ماند. قبل از پاک‌کردن یک نسخهٔ ایمنی ساخته می‌شود.</p><label>لیست هدف هم پاک شود؟</label><select id="t"><option value="0">نه، بماند</option><option value="1">بله، پاک شود</option></select><label>برای ادامه کلمهٔ «حذف» را بنویسید</label><input id="w">', onValidate: v => (v.w.trim() === 'حذف' ? '' : 'کلمهٔ «حذف» را درست بنویسید.') });
        if (r.v !== 'ok') return;
        try { await resetAll(r.vals.t === '1'); toast('همهٔ اطلاعات پاک شد', 4000); draw(); } catch (err) { toast('پاک‌کردن انجام نشد: ' + (err.message || ''), 6000); }
      };
    };
    draw();
  }
});

let TT = 'list';
async function removeTargetList() {
  const d = await openDB(), tx = d.transaction(['targets', 'settings'], 'readwrite');
  tx.objectStore('targets').clear();
  tx.objectStore('settings').delete('target_list_version');
  tx.objectStore('settings').delete('target_list_imported_at');
  await txDone(tx);
}
registerRoute('targets', {
  title: 'مدیریت اهداف',
  render: async function draw(el) {
    const ver = await getSetting('target_list_version'), at = await getSetting('target_list_imported_at'), n = (await getAll('targets')).length;
    const cur = `<div class="card">${ver ? `نسخهٔ فعلی: <b class="ltr">${esc(ver)}</b><br>تعداد خودرو: <b>${n}</b><br><span class="muted">${at ? fmtDateTime(at) : ''}</span>` : 'هنوز لیست هدفی بارگذاری نشده است.'}</div>`;
    el.innerHTML = `<div class="row" style="margin-top:0"><button class="btn ${TT === 'list' ? '' : 'sec'}" data-t="list">لیست اهداف</button><button class="btn ${TT === 'conv' ? '' : 'sec'}" data-t="conv">تبدیل لیست</button></div>` + cur
      + (TT === 'list'
        ? `<div class="card"><label>بارگذاری لیست (Excel، CSV، TXT یا JSON)</label><input type="file" id="f" accept=".xlsx,.xls,.csv,.txt,.json"></div><div class="row"><button class="btn" id="sync">به‌روزرسانی از سایت</button><button class="btn sec" id="out" ${n ? '' : 'disabled'}>ذخیره / ارسال فایل لیست</button></div><button class="btn sec" id="del" style="width:100%;margin-top:10px" ${n ? '' : 'disabled'}>حذف نسخهٔ فعلی</button>`
        : `<div class="card"><label>فایل Excel یا CSV</label><input type="file" id="cf" accept=".xlsx,.xls,.csv,.txt"></div>`);
    el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { TT = b.dataset.t; draw(el); });
    if (TT === 'list') {
      $('#f', el).onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { if (await importTargetFile(f, { mapping: true })) { toast('لیست هدف بارگذاری شد'); draw(el); } } catch (err) { toast(err.message || 'فایل خوانده نشد.', 5000); } };
      $('#sync', el).onclick = async () => { await syncTargetsFromSite({ manual: true }); draw(el); };
      $('#out', el).onclick = async () => {
        const t = await getAll('targets'), o = { schemaVersion: 1, kind: 'target-list', version: ver, vehicles: t.map(x => ({ vin: x.vin, type: x.vehicleType || null })) };
        await offerFile('فایل لیست هدف', 'targets.json', textBlob(JSON.stringify(o)));
      };
      $('#del', el).onclick = async () => {
        if (!(await requireAdmin())) return;
        if (!(await confirmBox('حذف نسخهٔ فعلی', `لیست هدف نسخهٔ <b class="ltr">${esc(ver)}</b> با ${n} خودرو حذف می‌شود. ثبت‌ها و شناسایی‌های قبلی تغییر نمی‌کنند.`))) return;
        try { await removeTargetList(); toast('لیست هدف حذف شد'); draw(el); } catch (err) { toast('حذف انجام نشد: ' + (err.message || ''), 5000); }
      };
    } else {
      $('#cf', el).onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { await convertTargetFile(f); } catch (err) { toast(err.message || 'فایل خوانده نشد.', 5000); } };
    }
  }
});
addMenu({ label: 'مدیریت اهداف', route: 'targets', order: 15 });
addMenu({ label: 'ورود فایل اپراتورها', route: 'import-operators', admin: true, order: 20 });
