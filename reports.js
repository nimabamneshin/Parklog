import { registerRoute, addMenu, $, esc, go, toast, modal, confirmBox } from './core.js';
import { requireAdmin } from './auth.js';
import { getAll, put } from './db.js';
import { offerFile } from './files.js';
import { normalizeVin } from './targets.js';
import { allLocations, allPositions } from './locations.js';
import { fmtDate, fmtTime, fmtDateTime, parseJalali, toFa } from './jalali.js';
const TL = { shahin: 'شاهین', quick: 'کوییک' }, tl = t => TL[t] || '—';
const lbl = (l, p) => l + (p ? ' ‹ ' + p : '');
const loadXlsx = () => new Promise(r => {
  if (window.XLSX) return r(window.XLSX);
  const s = document.createElement('script'); s.src = 'xlsx.full.min.js'; s.onload = () => r(window.XLSX || null); s.onerror = () => r(null); document.head.appendChild(s);
});
async function loadData() {
  const [allMovs, targets, ops] = await Promise.all([getAll('movements'), getAll('targets'), getAll('operators')]);
  const movs = allMovs.filter(m => !m.deleted), deleted = allMovs.filter(m => m.deleted);
  const opName = new Map(ops.map(o => [o.id, o.displayName || '']));
  const dupNames = new Map(); for (const n of opName.values()) if (n) dupNames.set(n, (dupNames.get(n) || 0) + 1);

  const opLabel = id => { const n = opName.get(id); return n ? (dupNames.get(n) > 1 ? `${n} (${id})` : n) : id || ''; };
  const hist = new Map(); for (const m of movs) (hist.get(m.vin) || hist.set(m.vin, []).get(m.vin)).push(m);
  for (const a of hist.values()) a.sort((x, y) => y.timestamp - x.timestamp);
  const tmap = new Map(targets.map(t => [t.vin, t]));
  return { movs, deleted, targets, hist, tmap, opLabel };
}

let curVin = null;
registerRoute('search', {
  title: 'جستجو و تاریخچه',
  render: el => {
    el.innerHTML = `<div class="card"><label>بخشی از شمارهٔ شاسی (حداقل ۳ کاراکتر)</label><input id="q" class="ltr" autocomplete="off"></div><div id="res"></div>`;
    const res = $('#res', el); let tm;
    $('#q', el).oninput = e => { clearTimeout(tm); tm = setTimeout(() => run(e.target.value), 250); };
    async function run(raw) {
      const q = normalizeVin(raw); if (q.length < 3) { res.innerHTML = ''; return; }
      const d = await loadData(), out = [];
      for (const [vin, a] of d.hist) if (vin.includes(q)) out.push({ vin, m: a[0] });
      out.sort((a, b) => b.m.timestamp - a.m.timestamp); let rows = out.slice(0, 50);
      if (rows.length < 50) for (const t of d.targets) { if (rows.length >= 50) break; if (t.vin.includes(q) && !d.hist.has(t.vin)) rows.push({ vin: t.vin, m: null, t }); }
      res.innerHTML = rows.length ? rows.map(r => `<div class="card" data-v="${esc(r.vin)}" style="cursor:pointer"><b class="ltr" style="display:block">${esc(r.vin)}</b>`
        + (r.m ? `${tl(r.m.vehicleType)} — ${esc(lbl(r.m.primaryLocationName, r.m.secondaryLocationName))}<br><span class="muted">${fmtDateTime(r.m.timestamp)}</span>` : `<span class="muted">در لیست هدف است ولی هنوز ثبت نشده.</span>`) + '</div>').join('') : '<div class="card">موردی پیدا نشد.</div>';
      res.querySelectorAll('[data-v]').forEach(c => c.onclick = () => { curVin = c.dataset.v; go('vehicle'); });
    }
  }
});
registerRoute('vehicle', {
  title: 'جزئیات خودرو',
  render: async function draw(el) {
    const d = await loadData(), a = d.hist.get(curVin) || [], t = d.tmap.get(curVin), last = a[0];
    const gone = d.deleted.filter(m => m.vin === curVin).sort((x, y) => y.timestamp - x.timestamp), type = last?.vehicleType || t?.vehicleType;
    const info = m => `<b>${esc(lbl(m.primaryLocationName, m.secondaryLocationName))}</b><br>${fmtDateTime(m.timestamp)}<br>اپراتور: ${esc(d.opLabel(m.operatorId))}<br>در لیست هدف هنگام ثبت: ${m.inTargetList ? 'بله' : 'خیر'}${m.notes ? `<br>توضیحات: ${esc(m.notes)}` : ''}`;
    el.innerHTML = `<button class="btn sec" id="bk">← بازگشت</button><div class="card"><b class="ltr" style="display:block;font-size:19px">${esc(curVin)}</b>نوع: ${tl(type)}<br>لیست هدف (فعلی): <b>${t ? 'بله' : 'خیر'}</b><br>تعداد ثبت‌ها: <b>${toFa(a.length)}</b></div>`
      + (last ? `<div class="card" style="border:3px solid var(--o);background:#FFF3E0"><div class="muted">آخرین موقعیت</div><b style="font-size:19px">${esc(lbl(last.primaryLocationName, last.secondaryLocationName))}</b><br>${fmtDateTime(last.timestamp)}</div>` : '<div class="card">این خودرو الان ثبت فعالی ندارد.</div>')
      + (a.length ? '<h3 style="color:var(--od)">تاریخچهٔ کامل</h3>' + a.map(m => `<div class="card">${info(m)}<button class="btn sec" style="margin-top:8px" data-del="${esc(m.id)}">حذف این ثبت</button></div>`).join('') : '')
      + (gone.length ? '<h3 style="color:#C62828">ثبت‌های حذف‌شدهٔ این خودرو</h3>' + gone.map(m => `<div class="card" style="opacity:.75">${info(m)}<button class="btn sec" style="margin-top:8px" data-undo="${esc(m.id)}">برگرداندن</button></div>`).join('') : '');
    $('#bk', el).onclick = () => history.length > 1 ? history.back() : go('search');
    el.onclick = async e => {
      const b = e.target.closest('[data-del],[data-undo]'); if (!b) return;
      const isDel = !!b.dataset.del, m = (isDel ? a : gone).find(x => x.id === (b.dataset.del || b.dataset.undo)); if (!m) return;
      if (!(await requireAdmin())) return;
      if (isDel && !(await confirmBox('حذف این ثبت', `<b>${esc(lbl(m.primaryLocationName, m.secondaryLocationName))}</b> — ${fmtDateTime(m.timestamp)}<br>فقط همین یک ثبت حذف می‌شود و بقیهٔ ثبت‌ها و گزارش دست نمی‌خورد. از «ثبت‌های حذف‌شده» می‌توانید برگردانید.`))) return;
      await put('movements', isDel ? { ...m, deleted: true, deletedAt: Date.now() } : { ...m, deleted: false, deletedAt: null });
      toast(isDel ? 'ثبت حذف شد' : 'ثبت برگردانده شد'); draw(el);
    };
  }
});
registerRoute('deleted', {
  title: 'ثبت‌های حذف‌شده', admin: true,
  render: async function draw(el) {
    const [d, idsAll] = await Promise.all([loadData(), getAll('identifications')]);
    const rows = d.deleted.sort((x, y) => (y.deletedAt || y.timestamp) - (x.deletedAt || x.timestamp));
    const irows = idsAll.filter(x => x.deleted).sort((x, y) => (y.deletedAt || y.timestamp) - (x.deletedAt || x.timestamp));
    const reg = rows.slice(0, 300).map(m => `<div class="card"><b class="ltr" style="display:block" data-v="${esc(m.vin)}">${esc(m.vin)}</b>${esc(lbl(m.primaryLocationName, m.secondaryLocationName))}<br><span class="muted">${fmtDateTime(m.timestamp)} — ${esc(d.opLabel(m.operatorId))}</span><div class="row"><button class="btn sec" data-v="${esc(m.vin)}">جزئیات</button><button class="btn" data-undo="${esc(m.id)}">برگرداندن</button></div></div>`).join('') || '<div class="card">ثبت حذف‌شده‌ای نیست.</div>';
    const idn = irows.slice(0, 300).map(m => `<div class="card"><b class="ltr" style="display:block">${esc(m.vin)}</b>${m.inTargetList ? 'جزو لیست هدف' : 'خارج از لیست هدف'}<br><span class="muted">${fmtDateTime(m.timestamp)} — ${esc(d.opLabel(m.operatorId))}</span><div class="row"><button class="btn" data-undoid="${esc(m.id)}">برگرداندن</button></div></div>`).join('') || '<div class="card">شناسایی حذف‌شده‌ای نیست.</div>';
    el.innerHTML = `<h3 style="color:var(--od)">ثبت‌ها</h3>${reg}<h3 style="color:var(--od)">شناسایی‌ها</h3>${idn}`;
    el.onclick = async e => {
      const v = e.target.closest('[data-v]'), u = e.target.closest('[data-undo]'), ui = e.target.closest('[data-undoid]');
      if (ui) {
        const m = irows.find(x => x.id === ui.dataset.undoid); if (!m || !(await requireAdmin())) return;
        await put('identifications', { ...m, deleted: false, deletedAt: null }); toast('شناسایی برگردانده شد'); return draw(el);
      }
      if (v && !u) { curVin = v.dataset.v; return go('vehicle'); }
      if (!u) return; const m = rows.find(x => x.id === u.dataset.undo); if (!m || !(await requireAdmin())) return;
      await put('movements', { ...m, deleted: false, deletedAt: null }); toast('ثبت برگردانده شد'); draw(el);
    };
  }
});
addMenu({ label: 'ثبت‌های حذف‌شده', route: 'deleted', admin: true, order: 60 });

const F0 = { cat: 'all', vin: '', type: '', locs: [], pos: '', op: '', from: '', to: '', group: '' };
let F = { ...F0 };
const CATS = [['all', 'همه'], ['tr', 'هدف ثبت‌شده'], ['tu', 'هدف ثبت‌نشده'], ['out', 'خارج از لیست هدف']];
function buildRows(d) {
  const rows = [];
  for (const [vin, a] of d.hist) { const m = a[0]; rows.push({ vin, type: m.vehicleType, inT: d.tmap.has(vin), reg: true, loc: m.primaryLocationName, pos: m.secondaryLocationName || '', ts: m.timestamp, opId: m.operatorId, op: d.opLabel(m.operatorId), notes: m.notes || '', n: a.length, atReg: !!m.inTargetList }); }
  for (const t of d.targets) if (!d.hist.has(t.vin)) rows.push({ vin: t.vin, type: t.vehicleType, inT: true, reg: false, loc: '', pos: '', ts: 0, opId: '', op: '', notes: '', n: 0, atReg: null });
  return rows;
}
const inCat = (r, c) => c === 'all' || (c === 'tr' && r.inT && r.reg) || (c === 'tu' && r.inT && !r.reg) || (c === 'out' && !r.inT);
function filt(rows, ignoreCat) {
  const q = normalizeVin(F.vin), from = F.from ? parseJalali(F.from) : null, to = F.to ? parseJalali(F.to, true) : null, needReg = F.locs.length || F.pos || F.op || from != null || to != null;
  return rows.filter(r => (ignoreCat || inCat(r, F.cat)) && (!q || r.vin.includes(q)) && (!F.type || r.type === F.type) && (!needReg || r.reg)
    && (!F.locs.length || F.locs.includes(r.loc)) && (!F.pos || r.pos === F.pos) && (!F.op || r.opId === F.op) && (from == null || r.ts >= from) && (to == null || r.ts <= to));
}
const gkey = r => !F.group ? '' : !r.reg ? 'ثبت‌نشده' : F.group === 'type' ? tl(r.type) : F.group === 'loc' ? r.loc : F.group === 'pos' ? lbl(r.loc, r.pos) : r.op;
function sorted(rows) { return rows.slice().sort((a, b) => (F.group ? gkey(a).localeCompare(gkey(b), 'fa') : 0) || b.ts - a.ts); }
const cols = ['شاسی', 'نوع', 'در لیست هدف (فعلی)', 'وضعیت ثبت', 'محل اصلی', 'موقعیت فرعی', 'تاریخ آخرین ثبت', 'ساعت', 'اپراتور', 'توضیحات', 'تعداد ثبت‌ها', 'در لیست هدف هنگام ثبت'];
const cells = r => [r.vin, tl(r.type), r.inT ? 'بله' : 'خیر', r.reg ? 'ثبت‌شده' : 'ثبت‌نشده', r.loc, r.pos, r.reg ? fmtDate(r.ts) : '', r.reg ? fmtTime(r.ts) : '', r.op, r.notes, r.n, r.atReg == null ? '' : r.atReg ? 'بله' : 'خیر'];

async function exportXlsx(rows, d, tag = '') {
  const X = await loadXlsx(); if (!X) return toast('کتابخانهٔ Excel (xlsx.full.min.js) در پروژه نیست.', 5000);
  const g = !!F.group, head = (g ? ['گروه'] : []).concat(cols);
  const aoa = [head, ...sorted(rows).map(r => (g ? [gkey(r)] : []).concat(cells(r)))];
  const ws = X.utils.aoa_to_sheet(aoa); ws['!cols'] = head.map((h, i) => ({ wch: i === 0 || h === 'شاسی' ? 24 : 16 }));
  ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: head.length - 1 } }) }; ws['!freeze'] = { xSplit: 0, ySplit: 1 };
  const st = stats(rows), sr = statRows(st);
  X.utils.sheet_add_aoa(ws, [[''], ...sr.slice(0, 6)], { origin: -1 });
  const ws3 = X.utils.aoa_to_sheet(sr); ws3['!cols'] = [{ wch: 36 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 16 }];
  const vins = new Set(rows.map(r => r.vin)), h2 = [['شاسی', 'نوع', 'تاریخ', 'ساعت', 'محل اصلی', 'موقعیت فرعی', 'اپراتور', 'در لیست هدف هنگام ثبت', 'توضیحات']];
  for (const v of vins) for (const m of d.hist.get(v) || []) h2.push([m.vin, tl(m.vehicleType), fmtDate(m.timestamp), fmtTime(m.timestamp), m.primaryLocationName, m.secondaryLocationName || '', d.opLabel(m.operatorId), m.inTargetList ? 'بله' : 'خیر', m.notes || '']);
  const ws2 = X.utils.aoa_to_sheet(h2); ws2['!cols'] = h2[0].map(() => ({ wch: 18 })); ws2['!autofilter'] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: h2.length - 1, c: 8 } }) };
  const wb = X.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] }; X.utils.book_append_sheet(wb, ws, 'گزارش'); X.utils.book_append_sheet(wb, ws3, 'خلاصه'); X.utils.book_append_sheet(wb, ws2, 'تاریخچهٔ کامل');
  const buf = X.write(wb, { type: 'array', bookType: 'xlsx' });
  await offerFile('گزارش Excel', `vehicle-scan-report${tag ? '-' + tag : ''}-${new Date().toISOString().slice(0, 10)}.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}
function printReport(rows) {
  let st = document.getElementById('printStyle');
  if (!st) { st = document.createElement('style'); st.id = 'printStyle'; document.head.appendChild(st);
    st.textContent = `#printArea{display:none}@media print{@page{size:A4 landscape;margin:12mm 10mm 14mm;@bottom-center{content:counter(page) " / " counter(pages)}}body>*:not(#printArea){display:none!important}#printArea{display:block;direction:rtl;font-size:11px}#printArea table{width:100%;border-collapse:collapse}#printArea th{background:#F57C00;color:#fff;padding:4px;border:1px solid #E65100}#printArea td{padding:3px 4px;border:1px solid #ddd}#printArea tbody tr:nth-child(even){background:#FFF3E0}#printArea thead{display:table-header-group}#printArea tr{page-break-inside:avoid}#printArea .gh td{background:#FFE0B2;font-weight:700}}`; }
  let pa = $('#printArea'); if (!pa) { pa = document.createElement('div'); pa.id = 'printArea'; document.body.appendChild(pa); }
  const g = !!F.group, cat = CATS.find(c => c[0] === F.cat)[1]; let prev = null, body = '';
  for (const r of sorted(rows)) { if (g && gkey(r) !== prev) { prev = gkey(r); body += `<tr class="gh"><td colspan="${cols.length}">${esc(prev)}</td></tr>`; } body += '<tr>' + cells(r).map((c, i) => `<td${i === 0 ? ' dir="ltr"' : ''}>${esc(c)}</td>`).join('') + '</tr>'; }
  pa.innerHTML = `<h2 style="color:#E65100;margin:0 0 4px">گزارش خودروها</h2><div style="margin-bottom:8px">دسته: ${esc(cat)} — تعداد: ${toFa(rows.length)} — تاریخ تهیه: ${fmtDateTime(Date.now())}</div><table><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>${statsHtml(statRows(stats(rows)))}`;
  setTimeout(() => window.print(), 150);
}
registerRoute('reports', {
  title: 'گزارش‌ها', admin: true,
  render: async el => {
    F = { ...F0 }; const d = await loadData(), all = buildRows(d);
    const uniq = a => [...new Set(a.filter(Boolean))].sort((x, y) => x.localeCompare(y, 'fa'));
    const locs = allLocations(), poss = allPositions();
    const L = uniq([...d.movs.map(m => m.primaryLocationName), ...locs.map(l => l.name)]), P = uniq([...d.movs.map(m => m.secondaryLocationName), ...poss.map(p => p.name)]);
    const O = [...new Set(d.movs.map(m => m.operatorId))].map(id => [id, d.opLabel(id)]);
    const sel = (id, arr, first) => `<select id="${id}"><option value="">${first}</option>${arr.map(x => Array.isArray(x) ? `<option value="${esc(x[0])}">${esc(x[1])}</option>` : `<option value="${esc(x)}">${esc(x)}</option>`).join('')}</select>`;
    el.innerHTML = `<div id="cats" class="row" style="flex-wrap:wrap"></div><details class="card" open><summary><b>فیلترها</b></summary>
      <label>شمارهٔ شاسی (بخشی)</label><input id="vin" class="ltr">
      <label>نوع خودرو</label><select id="type"><option value="">همه</option><option value="shahin">شاهین</option><option value="quick">کوییک</option></select>
      <label>محل اصلی (می‌توانید چند مورد انتخاب کنید)</label><div class="card" style="max-height:230px;overflow:auto"><label class="chk"><input type="checkbox" id="locAll" checked>همه</label>${L.map(x => `<label class="chk"><input type="checkbox" class="locCb" value="${esc(x)}">${esc(x)}</label>`).join('')}</div><label>موقعیت فرعی</label>${sel('pos', P, 'همه')}<label>اپراتور</label>${sel('op', O, 'همه')}
      <label>از تاریخ (مثل ۱۴۰۵/۰۹/۰۱)</label><input id="from"><label>تا تاریخ</label><input id="to">
      <label>گروه‌بندی</label><select id="group"><option value="">بدون</option><option value="type">نوع خودرو</option><option value="loc">محل اصلی</option><option value="pos">موقعیت فرعی</option><option value="op">اپراتور</option></select></details>
      <div class="row"><button class="btn" id="xl">Excel (انتخاب فهرست)</button><button class="btn" id="pdf">PDF / چاپ</button></div><div id="cnt" class="muted" style="margin:8px 0"></div><div id="stats"></div><div id="list"></div>`;
    const refresh = () => {
      const base = filt(all, true), rows = filt(all, false), cnt = c => base.filter(r => inCat(r, c)).length;
      $('#cats', el).innerHTML = CATS.map(([k, n]) => `<button class="btn ${F.cat === k ? '' : 'sec'}" data-c="${k}">${n} (${toFa(cnt(k))})</button>`).join('');
      $('#cats', el).querySelectorAll('[data-c]').forEach(b => b.onclick = () => { F.cat = b.dataset.c; refresh(); });
      const bad = (F.from && parseJalali(F.from) == null) || (F.to && parseJalali(F.to) == null);
      $('#cnt', el).innerHTML = (bad ? '<span class="err">تاریخ را مثل ۱۴۰۵/۰۹/۰۱ بنویسید.</span> ' : '') + `${toFa(rows.length)} مورد` + (rows.length > 300 ? ' — فقط ۳۰۰ مورد نمایش داده می‌شود (خروجی‌ها همه را دارند)' : '');
      $('#stats', el).innerHTML = '<details class="card"><summary><b>آمار این گزارش</b></summary>' + statsHtml(statRows(stats(rows))) + '</details>';
      let prev = null, h = '';
      for (const r of sorted(rows).slice(0, 300)) {
        if (F.group && gkey(r) !== prev) { prev = gkey(r); h += `<div style="background:var(--ol);padding:6px 10px;border-radius:8px;margin-top:10px;font-weight:700">${esc(prev)}</div>`; }
        h += `<div class="card" data-v="${esc(r.vin)}" style="cursor:pointer"><b class="ltr" style="display:block">${esc(r.vin)}</b>${tl(r.type)} — ${r.reg ? esc(lbl(r.loc, r.pos)) : '<b style="color:#C62828">ثبت‌نشده</b>'}${r.reg ? `<br><span class="muted">${fmtDateTime(r.ts)} — ${esc(r.op)}</span>` : ''}</div>`;
      }
      $('#list', el).innerHTML = h || '<div class="card">موردی پیدا نشد.</div>';
      $('#list', el).querySelectorAll('[data-v]').forEach(c => c.onclick = () => { curVin = c.dataset.v; go('vehicle'); });
    };
    const syncLocs = () => { F.locs = [...el.querySelectorAll('.locCb:checked')].map(c => c.value); $('#locAll', el).checked = !F.locs.length; refresh(); };
    el.querySelectorAll('.locCb').forEach(c => c.onchange = syncLocs);
    $('#locAll', el).onchange = e => { if (e.target.checked) { el.querySelectorAll('.locCb').forEach(c => c.checked = false); F.locs = []; refresh(); } else e.target.checked = !F.locs.length; };
    ['vin', 'type', 'pos', 'op', 'from', 'to', 'group'].forEach(k => { $('#' + k, el).oninput = e => { F[k] = e.target.value; refresh(); }; });
    $('#xl', el).onclick = async () => { const k = await askExport(F.cat === 'all' ? 'all' : F.cat); if (!k) return; exportXlsx(pickRows(filt(all, true), k), d, k); }; $('#pdf', el).onclick = () => printReport(filt(all, false));
    refresh();
  }
});
addMenu({ label: 'جستجو و تاریخچه', route: 'search', order: 30 });
addMenu({ label: 'گزارش‌ها', route: 'reports', admin: true, order: 40 });

function stats(rows) {
  const z = () => ({ reg: 0, regIn: 0, regOut: 0, unreg: 0 }), add = (o, r) => { if (r.reg) { o.reg++; r.inT ? o.regIn++ : o.regOut++; } else o.unreg++; };
  const st = { ...z(), targets: 0, byType: new Map(), byLoc: new Map() };
  for (const r of rows) {
    add(st, r); if (r.inT) st.targets++;
    const tk = tl(r.type) === '—' ? 'نامشخص' : tl(r.type); add(st.byType.get(tk) || st.byType.set(tk, z()).get(tk), r);
    if (r.reg) add(st.byLoc.get(r.loc) || st.byLoc.set(r.loc, z()).get(r.loc), r);
  }
  return st;
}
function statRows(st) {
  return [['خلاصهٔ آمار'], ['تعداد کل خودروهای ثبت‌شده', st.reg], ['ثبت‌شده و جزو لیست هدف', st.regIn], ['ثبت‌شده و خارج از لیست هدف', st.regOut], ['هدف ثبت‌نشده', st.unreg], ['کل خودروهای لیست هدف', st.targets], [''],
    ['بر اساس نوع خودرو', 'ثبت‌شده', 'جزو هدف', 'خارج از هدف', 'هدف ثبت‌نشده'], ...[...st.byType].map(([k, v]) => [k, v.reg, v.regIn, v.regOut, v.unreg]), [''],
    ['بر اساس محل اصلی', 'ثبت‌شده', 'جزو هدف', 'خارج از هدف', ''], ...[...st.byLoc].sort((a, b) => b[1].reg - a[1].reg).map(([k, v]) => [k, v.reg, v.regIn, v.regOut, ''])];
}
function statsHtml(sr) {
  return '<table style="width:100%;border-collapse:collapse;margin-top:10px;font-size:14px">' + sr.map(r => r.length === 1 && r[0] === '' ? '' : r.length === 1 ? `<tr><th colspan="5" style="text-align:right;background:#F57C00;color:#fff;padding:6px">${esc(r[0])}</th></tr>`
    : typeof r[1] === 'string' ? `<tr>${r.map(c => `<th style="background:#FFE0B2;color:#E65100;padding:4px;border:1px solid #ddd">${esc(c)}</th>`).join('')}</tr>`
    : `<tr>${r.map((c, i) => `<td style="padding:4px;border:1px solid #ddd;${i ? 'text-align:center' : ''}">${typeof c === 'number' ? toFa(c) : esc(c)}</td>`).join('')}</tr>`).join('') + '</table>';
}

let LC = 'tr';
const LCATS = [['tr', 'هدف ثبت‌شده'], ['tu', 'هدف ثبت‌نشده'], ['out', 'خارج از لیست هدف']];
registerRoute('lists', {
  title: 'استعلام فهرست‌ها', admin: true,
  render: async el => {
    const d = await loadData(), all = buildRows(d).sort((a, b) => a.vin.localeCompare(b.vin));
    el.innerHTML = `<div id="lc" class="row" style="flex-wrap:wrap"></div><div class="card"><label>جستجوی شاسی (بخشی)</label><input id="lq" class="ltr" autocomplete="off"></div>
      <button class="btn" id="lx" style="width:100%">خروجی Excel (انتخاب فهرست)</button><div id="lcnt" class="muted" style="margin:8px 0"></div><div id="ll"></div>`;
    const refresh = () => {
      const q = normalizeVin($('#lq', el).value), base = all.filter(r => !q || r.vin.includes(q)), rows = base.filter(r => inCat(r, LC));
      $('#lc', el).innerHTML = LCATS.map(([k, n]) => `<button class="btn ${LC === k ? '' : 'sec'}" data-c="${k}">${n} (${toFa(base.filter(r => inCat(r, k)).length)})</button>`).join('');
      $('#lc', el).querySelectorAll('[data-c]').forEach(b => b.onclick = () => { LC = b.dataset.c; refresh(); });
      $('#lcnt', el).textContent = toFa(rows.length) + ' مورد' + (rows.length > 300 ? ' — فقط ۳۰۰ مورد نمایش داده می‌شود (Excel همه را دارد)' : '');
      $('#ll', el).innerHTML = rows.slice(0, 300).map(r => `<div class="card" data-v="${esc(r.vin)}" style="cursor:pointer"><b class="ltr" style="display:block">${esc(r.vin)}</b>${tl(r.type)}${r.reg ? ' — ' + esc(lbl(r.loc, r.pos)) + `<br><span class="muted">${fmtDateTime(r.ts)}</span>` : ''}</div>`).join('') || '<div class="card">موردی نیست.</div>';
      $('#ll', el).querySelectorAll('[data-v]').forEach(c => c.onclick = () => { curVin = c.dataset.v; go('vehicle'); });
    };
    $('#lq', el).oninput = refresh;
    $('#lx', el).onclick = async () => {
      const key = await askExport(LC); if (!key) return;
      const X = await loadXlsx(); if (!X) return toast('کتابخانهٔ Excel (xlsx.full.min.js) در پروژه نیست.', 5000);
      const wb = X.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
      const sheet = (name, rs) => { const a = [['ردیف', 'شاسی', 'نوع', 'محل اصلی', 'موقعیت فرعی', 'تاریخ آخرین ثبت', 'ساعت', 'اپراتور'], ...rs.map((r, i) => [i + 1, r.vin, tl(r.type), r.loc, r.pos, r.reg ? fmtDate(r.ts) : '', r.reg ? fmtTime(r.ts) : '', r.op])]; const w = X.utils.aoa_to_sheet(a); w['!cols'] = [{ wch: 6 }, { wch: 24 }, { wch: 10 }, { wch: 22 }, { wch: 22 }, { wch: 14 }, { wch: 8 }, { wch: 22 }]; w['!autofilter'] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: a.length - 1, c: 7 } }) }; X.utils.book_append_sheet(wb, w, name); };
      const picks = key === 'reg' ? ['tr', 'out'] : key === 'all' ? ['tr', 'out', 'tu'] : [key];
      for (const c of picks) sheet(LCATS.find(x => x[0] === c)[1], all.filter(r => inCat(r, c)));
      const w3 = X.utils.aoa_to_sheet(statRows(stats(all.filter(r => picks.some(c => inCat(r, c)))))); w3['!cols'] = [{ wch: 36 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 16 }]; X.utils.book_append_sheet(wb, w3, 'خلاصه');
      await offerFile('فهرست‌ها (Excel)', `vehicle-scan-lists-${key}-${new Date().toISOString().slice(0, 10)}.xlsx`, new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    };
    refresh();
  }
});
addMenu({ label: 'استعلام فهرست‌ها', route: 'lists', admin: true, order: 35 });

const EXP = [['reg', 'هدف ثبت‌شده + خارج از لیست (ثبت‌شده‌ها، با هم)'], ['tr', 'فقط هدف ثبت‌شده'], ['out', 'فقط خارج از لیست هدف'], ['tu', 'فقط هدف ثبت‌نشده'], ['all', 'همه (هر سه فهرست)']];
async function askExport(def) {
  const r = await modal({ title: 'خروجی Excel: کدام فهرست؟', html: `<select id="k">${EXP.map(([v, n]) => `<option value="${v}" ${v === def ? 'selected' : ''}>${n}</option>`).join('')}</select>` });
  return r.v === 'ok' ? r.vals.k : null;
}
function pickRows(rows, k) { return k === 'reg' ? rows.filter(r => r.reg) : k === 'all' ? rows : rows.filter(r => inCat(r, k)); }
