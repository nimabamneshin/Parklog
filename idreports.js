import { registerRoute, addMenu, $, esc, toast, modal, confirmBox } from './core.js';
import { getAll, put } from './db.js';
import { requireAdmin } from './auth.js';
import { bindDate } from './datepick.js';
import { offerFile } from './files.js';
import { normalizeVin } from './targets.js';
import { fmtDate, fmtTime, fmtDateTime, parseJalali, toFa } from './jalali.js';
const TL = { shahin: 'شاهین', quick: 'کوییک' }, tl = t => TL[t] || 'نامشخص', resTxt = r => (r.inT ? 'جزو لیست هدف' : 'خارج از لیست هدف');
const loadXlsx = () => new Promise(r => {
  if (window.XLSX) return r(window.XLSX);
  const s = document.createElement('script'); s.src = 'xlsx.full.min.js'; s.onload = () => r(window.XLSX || null); s.onerror = () => r(null); document.head.appendChild(s);
});
const G0 = { vin: '', type: '', res: '', op: '', from: '', to: '', group: '' };
let G = { ...G0 };
function filt(rows) {
  const q = normalizeVin(G.vin), from = G.from ? parseJalali(G.from) : null, to = G.to ? parseJalali(G.to, true) : null;
  return rows.filter(r => (!q || r.vin.includes(q)) && (!G.type || (r.type || '') === G.type) && (!G.res || (G.res === 'in' ? r.inT : !r.inT)) && (!G.op || r.opId === G.op) && (from == null || r.ts >= from) && (to == null || r.ts <= to));
}
const gkey = r => !G.group ? '' : G.group === 'type' ? tl(r.type) : G.group === 'res' ? resTxt(r) : r.op;
const sorted = rows => rows.slice().sort((a, b) => (G.group ? gkey(a).localeCompare(gkey(b), 'fa') : 0) || b.ts - a.ts);
function stats(rows) {
  const z = () => ({ n: 0, inn: 0, out: 0 }), add = (o, r) => { o.n++; r.inT ? o.inn++ : o.out++; };
  const st = { ...z(), uniq: new Set(rows.map(r => r.vin)).size, byType: new Map(), byOp: new Map() };
  for (const r of rows) { add(st, r); add(st.byType.get(tl(r.type)) || st.byType.set(tl(r.type), z()).get(tl(r.type)), r); add(st.byOp.get(r.op) || st.byOp.set(r.op, z()).get(r.op), r); }
  return st;
}
function statRows(st) {
  return [['خلاصهٔ آمار شناسایی‌ها'], ['تعداد کل شناسایی‌ها', st.n], ['جزو لیست هدف', st.inn], ['خارج از لیست هدف', st.out], ['تعداد شاسی متفاوت', st.uniq], [''],
    ['بر اساس نوع خودرو', 'تعداد', 'جزو هدف', 'خارج از هدف'], ...[...st.byType].map(([k, v]) => [k, v.n, v.inn, v.out]), [''],
    ['بر اساس اپراتور', 'تعداد', 'جزو هدف', 'خارج از هدف'], ...[...st.byOp].sort((a, b) => b[1].n - a[1].n).map(([k, v]) => [k, v.n, v.inn, v.out])];
}
function statsHtml(sr) {
  return '<table style="width:100%;border-collapse:collapse;margin-top:10px;font-size:14px">' + sr.map(r => r.length === 1 && r[0] === '' ? '' : r.length === 1 ? `<tr><th colspan="4" style="text-align:right;background:#F57C00;color:#fff;padding:6px">${esc(r[0])}</th></tr>`
    : typeof r[1] === 'string' ? `<tr>${r.map(c => `<th style="background:#FFE0B2;color:#E65100;padding:4px;border:1px solid #ddd">${esc(c)}</th>`).join('')}</tr>`
    : `<tr>${r.map((c, i) => `<td style="padding:4px;border:1px solid #ddd;${i ? 'text-align:center' : ''}">${typeof c === 'number' ? toFa(c) : esc(c)}</td>`).join('')}</tr>`).join('') + '</table>';
}
const cols = ['ردیف', 'شاسی', 'نوع', 'نتیجه', 'اپراتور', 'تاریخ', 'ساعت'];
const cells = (r, i) => [i + 1, r.vin, tl(r.type), resTxt(r), r.op, fmtDate(r.ts), fmtTime(r.ts)];
async function exportXlsx(rows) {
  const r = await modal({ title: 'خروجی Excel', html: '<label>خلاصهٔ آمار</label><select id="s"><option value="none">بدون خلاصه</option><option value="bottom">پایین همان برگه</option><option value="sheet">در برگهٔ جدا</option><option value="only">فقط خلاصه (بدون فهرست)</option></select>' });
  if (r.v !== 'ok') return;
  const X = await loadXlsx(); if (!X) return toast('کتابخانهٔ Excel (xlsx.full.min.js) در پروژه نیست.', 5000);
  const mode = r.vals.s, g = !!G.group, wb = X.utils.book_new(), sr = statRows(stats(rows));
  wb.Workbook = { Views: [{ RTL: true }] };
  if (mode !== 'only') {
    const head = (g ? ['گروه'] : []).concat(cols), aoa = [head, ...sorted(rows).map((x, i) => (g ? [gkey(x)] : []).concat(cells(x, i)))];
    const ws = X.utils.aoa_to_sheet(aoa); ws['!cols'] = head.map((h, i) => ({ wch: h === 'شاسی' ? 24 : 16 }));
    ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: head.length - 1 } }) };
    if (mode === 'bottom') X.utils.sheet_add_aoa(ws, [[''], ...sr], { origin: -1 });
    X.utils.book_append_sheet(wb, ws, 'شناسایی‌ها');
  }
  if (mode === 'sheet' || mode === 'only') { const w = X.utils.aoa_to_sheet(sr); w['!cols'] = [{ wch: 30 }, { wch: 12 }, { wch: 12 }, { wch: 14 }]; X.utils.book_append_sheet(wb, w, 'خلاصه'); }
  await offerFile('گزارش شناسایی‌ها (Excel)', `vehicle-scan-identify-report-${new Date().toISOString().slice(0, 10)}.xlsx`, new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}
function printReport(rows) {
  let st = document.getElementById('printStyle');
  if (!st) {
    st = document.createElement('style'); st.id = 'printStyle'; document.head.appendChild(st);
    st.textContent = '#printArea{display:none}@media print{@page{size:A4 landscape;margin:12mm 10mm 14mm;@bottom-center{content:counter(page) " / " counter(pages)}}body>*:not(#printArea){display:none!important}#printArea{display:block;direction:rtl;font-size:11px}#printArea table{width:100%;border-collapse:collapse}#printArea th{background:#F57C00;color:#fff;padding:4px;border:1px solid #E65100}#printArea td{padding:3px 4px;border:1px solid #ddd}#printArea tbody tr:nth-child(even){background:#FFF3E0}#printArea thead{display:table-header-group}#printArea tr{page-break-inside:avoid}#printArea .gh td{background:#FFE0B2;font-weight:700}}';
  }
  let pa = $('#printArea'); if (!pa) { pa = document.createElement('div'); pa.id = 'printArea'; document.body.appendChild(pa); }
  const g = !!G.group; let prev = null, body = '';
  sorted(rows).forEach((r, i) => { if (g && gkey(r) !== prev) { prev = gkey(r); body += `<tr class="gh"><td colspan="${cols.length}">${esc(prev)}</td></tr>`; } body += '<tr>' + cells(r, i).map((c, j) => `<td${j === 1 ? ' dir="ltr"' : ''}>${esc(c)}</td>`).join('') + '</tr>'; });
  pa.innerHTML = `<h2 style="color:#E65100;margin:0 0 4px">گزارش شناسایی خودروها</h2><div style="margin-bottom:8px">تعداد: ${toFa(rows.length)} — تاریخ تهیه: ${fmtDateTime(Date.now())}</div><table><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>${statsHtml(statRows(stats(rows)))}`;
  setTimeout(() => window.print(), 150);
}
registerRoute('id-reports', {
  title: 'گزارش شناسایی‌ها', admin: true,
  render: async el => {
    G = { ...G0 };
    const [ids, ops] = await Promise.all([getAll('identifications'), getAll('operators')]);
    const nm = new Map(ops.map(o => [o.id, o.displayName || '']));
    const dup = new Map(); for (const n of nm.values()) if (n) dup.set(n, (dup.get(n) || 0) + 1);
    const label = id => nm.get(id) || 'نامشخص';
    const all = ids.filter(x => !x.deleted).map(x => ({ id: x.id, rec: x, vin: x.vin, type: x.vehicleType || null, inT: !!x.inTargetList, ts: x.timestamp, opId: x.operatorId, op: label(x.operatorId) }));
    const O = [...new Set(all.map(r => r.opId))].map(id => [id, label(id)]);
    el.innerHTML = `<details class="card" open><summary><b>فیلترها</b></summary>
      <label>شمارهٔ شاسی (بخشی)</label><input id="vin" class="ltr">
      <label>نوع خودرو</label><select id="type"><option value="">همه</option><option value="shahin">شاهین</option><option value="quick">کوییک</option></select>
      <label>نتیجه</label><select id="res"><option value="">همه</option><option value="in">جزو لیست هدف</option><option value="out">خارج از لیست هدف</option></select>
      <label>اپراتور</label><select id="op"><option value="">همه</option>${O.map(([i, n]) => `<option value="${esc(i)}">${esc(n)}</option>`).join('')}</select>
      <label>از تاریخ</label><input id="from"><label>تا تاریخ</label><input id="to">
      <label>گروه‌بندی</label><select id="group"><option value="">بدون</option><option value="type">نوع خودرو</option><option value="res">نتیجه</option><option value="op">اپراتور</option></select></details>
      <div class="row"><button class="btn" id="xl">Excel</button><button class="btn" id="pdf">PDF / چاپ</button></div><div id="cnt" class="muted" style="margin:8px 0"></div><div id="stats"></div><div id="list"></div>`;
    const refresh = () => {
      const rows = filt(all), bad = (G.from && parseJalali(G.from) == null) || (G.to && parseJalali(G.to) == null);
      $('#cnt', el).innerHTML = (bad ? '<span class="err">تاریخ را مثل ۱۴۰۵/۰۹/۰۱ بنویسید.</span> ' : '') + `${toFa(rows.length)} شناسایی` + (rows.length > 300 ? ' — فقط ۳۰۰ مورد نمایش داده می‌شود (خروجی‌ها همه را دارند)' : '');
      $('#stats', el).innerHTML = '<details class="card"><summary><b>آمار این گزارش</b></summary>' + statsHtml(statRows(stats(rows))) + '</details>';
      let prev = null, h = '';
      for (const r of sorted(rows).slice(0, 300)) {
        if (G.group && gkey(r) !== prev) { prev = gkey(r); h += `<div style="background:var(--ol);padding:6px 10px;border-radius:8px;margin-top:10px;font-weight:700">${esc(prev)}</div>`; }
        h += `<div class="card"><b class="ltr" style="display:block">${esc(r.vin)}</b>${tl(r.type)} — <b style="color:${r.inT ? '#2E7D32' : '#C62828'}">${resTxt(r)}</b><br><span class="muted">${fmtDateTime(r.ts)} — ${esc(r.op)}</span><div><button class="btn sec" style="margin-top:8px" data-del="${esc(r.id)}">حذف</button></div></div>`;
      }
      $('#list', el).innerHTML = h || '<div class="card">موردی پیدا نشد.</div>';
    };
    ['vin', 'type', 'res', 'op', 'from', 'to', 'group'].forEach(k => { $('#' + k, el).oninput = e => { G[k] = e.target.value; refresh(); }; });
    bindDate($('#from', el), true); bindDate($('#to', el), true);
    $('#xl', el).onclick = () => exportXlsx(filt(all));
    $('#pdf', el).onclick = () => printReport(filt(all));
    $('#list', el).onclick = async e => {
      const b = e.target.closest('[data-del]'); if (!b) return;
      const r = all.find(x => x.id === b.dataset.del); if (!r || !(await requireAdmin())) return;
      if (!(await confirmBox('حذف شناسایی', `<b class="ltr">${esc(r.vin)}</b> — ${fmtDateTime(r.ts)}<br>فقط همین یک شناسایی حذف می‌شود و از «ثبت‌های حذف‌شده» قابل برگرداندن است.`))) return;
      await put('identifications', { ...r.rec, deleted: true, deletedAt: Date.now() });
      all.splice(all.indexOf(r), 1); toast('شناسایی حذف شد'); refresh();
    };
    refresh();
  }
});
addMenu({ label: 'گزارش شناسایی‌ها', route: 'id-reports', admin: true, order: 41 });
