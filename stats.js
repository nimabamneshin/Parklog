import { registerRoute, addMenu, $, esc } from './core.js';
import { bindDate } from './datepick.js';
import { getAll } from './db.js';
import { fmtDate, parseJalali, toFa } from './jalali.js';
const TL = { shahin: 'شاهین', quick: 'کوییک' };
const pc = (n, t) => toFa(String(t ? Math.round(n * 1000 / t) / 10 : 0).replace('.', '٫')) + '٪';
const row = (label, n, t) => `<tr><td style="padding:6px;border-bottom:1px solid #eee">${esc(label)}</td><td style="padding:6px;border-bottom:1px solid #eee;text-align:center"><b>${toFa(n)}</b></td><td style="padding:6px;border-bottom:1px solid #eee;text-align:center">${t == null ? '' : pc(n, t)}</td></tr>`;
const tbl = (title, rows) => `<div class="card"><b style="color:var(--od)">${esc(title)}</b><table style="width:100%;border-collapse:collapse;margin-top:6px"><tr><th></th><th>تعداد</th><th>درصد</th></tr>${rows.length ? rows.join('') : '<tr><td colspan="3" class="muted" style="padding:6px">موردی نیست</td></tr>'}</table></div>`;
const grp = (arr, key) => { const m = new Map(); arr.forEach(x => { const k = key(x); m.set(k, (m.get(k) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1]); };
registerRoute('stats', {
  title: 'آمار کار روزانه',
  render: async function draw(el, day) {
    day = day || fmtDate(Date.now());
    const a = parseJalali(day), b = parseJalali(day, true);
    el.innerHTML = `<div class="card"><label>تاریخ</label><input id="d" value="${esc(day)}"><div class="row"><button class="btn" id="show">نمایش</button><button class="btn sec" id="today">امروز</button></div></div><div id="out"></div>`;
    $('#show', el).onclick = () => draw(el, $('#d', el).value);
    $('#today', el).onclick = () => draw(el);
    bindDate($('#d', el), false, v => draw(el, v));
    const out = $('#out', el);
    if (a == null) { out.innerHTML = '<div class="card err">تاریخ نامعتبر است.</div>'; return; }
    const [mv, ids0, tg, ops] = await Promise.all([getAll('movements'), getAll('identifications'), getAll('targets'), getAll('operators')]);
    const ids = ids0.filter(x => !x.deleted);
    const live = mv.filter(x => !x.deleted), m = live.filter(x => x.timestamp >= a && x.timestamp <= b), q = ids.filter(x => x.timestamp >= a && x.timestamp <= b);
    const opName = new Map(ops.map(o => [o.id, o.displayName || ''])), opl = id => opName.get(id) || 'نامشخص';
    const regs = m.length, inT = m.filter(x => x.inTargetList).length, iN = q.length, iIn = q.filter(x => x.inTargetList).length;
    const tvins = new Set(tg.map(t => t.vin)), done = new Set(live.filter(x => x.timestamp <= b && tvins.has(x.vin)).map(x => x.vin)).size;
    out.innerHTML = tbl('آمار کلی', [row('تعداد ثبت‌ها', regs, null), row('تعداد خودروی متفاوت ثبت‌شده', new Set(m.map(x => x.vin)).size, null), row('ثبت‌های جزو لیست هدف', inT, regs), row('ثبت‌های خارج از لیست هدف', regs - inT, regs), row('تعداد شناسایی‌ها', iN, null), row('شناسایی‌های جزو لیست هدف', iIn, iN), row('شناسایی‌های خارج از لیست هدف', iN - iIn, iN)])
      + tbl('پیشرفت لیست هدف', [row('کل خودروهای لیست هدف', tg.length, null), row('ثبت‌شده', done, tg.length), row('باقی‌مانده', tg.length - done, tg.length)])
      + tbl('ثبت‌ها به تفکیک نوع خودرو', grp(m, x => TL[x.vehicleType] || 'نامشخص').map(([k, n]) => row(k, n, regs)))
      + tbl('ثبت‌ها به تفکیک محل اصلی', grp(m, x => x.primaryLocationName).map(([k, n]) => row(k, n, regs)))
      + tbl('ثبت‌ها به تفکیک اپراتور', grp(m, x => opl(x.operatorId)).map(([k, n]) => row(k, n, regs)))
      + tbl('شناسایی‌ها به تفکیک نوع خودرو', grp(q, x => TL[x.vehicleType] || 'نامشخص').map(([k, n]) => row(k, n, iN)))
      + tbl('شناسایی‌ها به تفکیک اپراتور', grp(q, x => opl(x.operatorId)).map(([k, n]) => row(k, n, iN)));
  }
});
addMenu({ label: 'آمار', route: 'stats', order: 12 });
