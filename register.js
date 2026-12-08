import { registerRoute, $, esc, toast } from './core.js';
import { getSetting, add, put, byIndex } from './db.js';
import { getActiveLocations, getActivePositions } from './locations.js';
import { openScanner } from './scan.js';
import { normalizeVin, vinValid, hasTargetList, findTarget } from './targets.js';
import { fmtDateTime } from './jalali.js';
import './support.js';
const TYPES = { shahin: 'شاهین', quick: 'کوییک' };

function showScan(el, note = '') {
  el.innerHTML = `<button class="big" id="sc">📷 اسکن بارکد</button>
    <div class="card"><label>یا شمارهٔ شاسی را بنویسید</label><input id="vin" class="ltr" autocapitalize="characters" autocomplete="off">
    <div class="muted" id="note">${esc(note)}</div><button class="btn" id="go" style="margin-top:12px;width:100%">ادامه</button></div>`;
  const inp = $('#vin', el);
  $('#sc', el).onclick = async () => { const v = await openScanner(); if (v) { inp.value = normalizeVin(v) || v; $('#note', el).textContent = 'شماره خوانده شد؛ بررسی کنید و اگر لازم است اصلاح کنید.'; } };
  const next = () => { const vin = normalizeVin(inp.value); if (!vinValid(vin)) return toast('شمارهٔ شاسی باید ۵ تا ۲۵ حرف و عدد باشد.', 3500); showForm(el, vin); };
  $('#go', el).onclick = next; inp.onkeydown = e => { if (e.key === 'Enter') next(); };
}

async function showForm(el, vin) {
  const [locs, hasList, target, movsAll, veh] = await Promise.all([getActiveLocations(), hasTargetList(), findTarget(vin), byIndex('movements', 'vin', vin), byIndex('vehicles', 'vin', vin)]);
  const movs = movsAll.filter(m => !m.deleted);
  const last = movs.sort((a, b) => b.timestamp - a.timestamp)[0];
  let type = target?.vehicleType || veh[0]?.vehicleType || last?.vehicleType || null;
  const bar = target ? `<div style="background:#2E7D32;color:#fff;padding:12px;border-radius:12px;font-weight:700">این خودرو در لیست هدف قرار دارد.</div>`
    : `<div style="background:#C62828;color:#fff;padding:12px;border-radius:12px;font-weight:700">این خودرو در لیست هدف قرار ندارد.${hasList ? '' : '<div style="font-weight:400;font-size:14px">(هنوز لیست هدفی بارگذاری نشده است.)</div>'}</div>`;
  const lastBox = last ? `<div class="card" style="background:#FFF3E0">آخرین ثبت: <b>${esc(last.primaryLocationName)}${last.secondaryLocationName ? ' ‹ ' + esc(last.secondaryLocationName) : ''}</b><br><span class="muted">${fmtDateTime(last.timestamp)} — ثبت جدید به تاریخچه اضافه می‌شود.</span></div>` : '';
  el.innerHTML = `<div class="card"><div class="muted">شمارهٔ شاسی</div><b class="ltr" style="font-size:20px;display:block">${esc(vin)}</b>${vin.length !== 17 ? '<div class="muted">توجه: طول شماره ۱۷ نیست. اگر درست است ادامه دهید.</div>' : ''}</div>${bar}${lastBox}
    <label>نوع خودرو</label><div class="row" style="margin-top:0"><button class="btn" data-t="shahin"></button><button class="btn" data-t="quick"></button></div>
    <label>محل اصلی پارک</label><select id="loc"><option value="">انتخاب کنید</option>${locs.map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select>
    <label>موقعیت فرعی</label><select id="pos" disabled><option value="">ابتدا محل اصلی را انتخاب کنید</option></select>
    <label>توضیحات (اختیاری)</label><textarea id="notes" rows="2"></textarea>
    <p class="muted">زمان ثبت: ${fmtDateTime(Date.now())}</p>
    <div class="row"><button class="btn" id="save" ${locs.length ? '' : 'disabled'}>ذخیره</button><button class="btn sec" id="back">بازگشت</button></div>
    ${locs.length ? '' : '<div class="err">مدیر باید محل‌ها را اضافه کند.</div>'}`;
  const paint = () => el.querySelectorAll('[data-t]').forEach(b => { b.textContent = TYPES[b.dataset.t]; b.className = 'btn' + (b.dataset.t === type ? '' : ' sec'); });
  paint(); el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { type = b.dataset.t; paint(); });
  let positions = [];
  $('#loc', el).onchange = async e => {
    const p = $('#pos', el); positions = e.target.value ? await getActivePositions(+e.target.value) : [];
    if (!e.target.value) { p.disabled = true; p.innerHTML = '<option value="">ابتدا محل اصلی را انتخاب کنید</option>'; }
    else if (!positions.length) { p.disabled = true; p.innerHTML = '<option value="">این محل موقعیت فرعی ندارد</option>'; }
    else { p.disabled = false; p.innerHTML = '<option value="">انتخاب کنید</option>' + positions.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join(''); }
  };
  $('#back', el).onclick = () => showScan(el);
  $('#save', el).onclick = async ev => {
    const btn = ev.target; if (btn.disabled) return;
    const locId = +$('#loc', el).value, posId = +$('#pos', el).value || null;
    if (!type) return toast('نوع خودرو را انتخاب کنید.');
    if (!locId) return toast('محل اصلی را انتخاب کنید.');
    if (positions.length && !posId) return toast('موقعیت فرعی را انتخاب کنید.');
    btn.disabled = true;
    try {
      const opId = await getSetting('device_operator_id'), now = Date.now(), loc = locs.find(l => l.id === locId), pos = positions.find(p => p.id === posId);
      if (movs.some(m => m.operatorId === opId && m.primaryLocationId === locId && (m.secondaryLocationId ?? null) === posId && now - m.timestamp < 120000)) { btn.disabled = false; return toast('همین ثبت چند لحظه پیش انجام شده است.', 3500); }
      const ex = veh[0]; let vid = ex?.id;
      if (!ex) vid = await add('vehicles', { vin, vehicleType: type }); else if (ex.vehicleType !== type) await put('vehicles', { ...ex, vehicleType: type });
      await put('operators', { id: opId, displayName: await getSetting('device_operator_name', ''), nameAt: await getSetting('device_operator_name_at', 0) });
      await add('movements', { id: crypto.randomUUID(), vehicleId: vid, vin, vehicleType: type, primaryLocationId: locId, primaryLocationName: loc.name, secondaryLocationId: posId, secondaryLocationName: pos ? pos.name : '', notes: $('#notes', el).value.trim(), timestamp: now, operatorId: opId, inTargetList: !!target, sourceBatchId: null });
      showScan(el); toast('✔ ثبت شد');
    } catch (e) { btn.disabled = false; toast('ثبت نشد: ' + (e.message || 'خطا'), 4500); }
  };
}
registerRoute('register', { title: 'ثبت خودرو', render: el => showScan(el) });
