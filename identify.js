import { registerRoute, addMenu, $, esc, toast } from './core.js';
import { getSetting, add } from './db.js';
import { openScanner } from './scan.js';
import { normalizeVin, vinValid, hasTargetList, findTarget } from './targets.js';
const TL = { shahin: 'شاهین', quick: 'کوییک' };

function showScan(el, note = '') {
  el.innerHTML = `<button class="big" id="sc">📷 اسکن بارکد</button>
    <div class="card"><label>یا شمارهٔ شاسی را بنویسید</label><input id="vin" class="ltr" autocapitalize="characters" autocomplete="off">
    <div class="muted" id="note">${esc(note)}</div><button class="btn" id="go" style="margin-top:12px;width:100%">شناسایی</button></div>`;
  const inp = $('#vin', el);
  $('#sc', el).onclick = async () => { const v = await openScanner(); if (v) { inp.value = normalizeVin(v) || v; $('#note', el).textContent = 'شماره خوانده شد؛ بررسی کنید و اگر لازم است اصلاح کنید.'; } };
  const next = () => { const vin = normalizeVin(inp.value); if (!vinValid(vin)) return toast('شمارهٔ شاسی باید ۵ تا ۲۵ حرف و عدد باشد.', 3500); showResult(el, vin); };
  $('#go', el).onclick = next; inp.onkeydown = e => { if (e.key === 'Enter') next(); };
}

async function showResult(el, vin) {
  const [hasList, target] = await Promise.all([hasTargetList(), findTarget(vin)]);
  try {
    await add('identifications', { id: crypto.randomUUID(), vin, vehicleType: target?.vehicleType || null, timestamp: Date.now(), operatorId: await getSetting('device_operator_id'), inTargetList: !!target });
  } catch (e) { toast('ذخیرهٔ شناسایی انجام نشد: ' + (e.message || 'خطا'), 4500); }
  const bar = target
    ? `<div style="background:#2E7D32;color:#fff;padding:22px;border-radius:14px;font-weight:700;font-size:21px;text-align:center">این خودرو در لیست هدف قرار دارد.${target.vehicleType ? `<div style="font-weight:400;font-size:16px;margin-top:6px">نوع: ${TL[target.vehicleType]}</div>` : ''}</div>`
    : `<div style="background:#C62828;color:#fff;padding:22px;border-radius:14px;font-weight:700;font-size:21px;text-align:center">این خودرو در لیست هدف قرار ندارد.${hasList ? '' : '<div style="font-weight:400;font-size:15px;margin-top:6px">(هنوز لیست هدفی بارگذاری نشده است.)</div>'}</div>`;
  el.innerHTML = `<div class="card"><div class="muted">شمارهٔ شاسی</div><b class="ltr" style="font-size:20px;display:block">${esc(vin)}</b></div>${bar}<button class="big" id="nx" style="margin-top:16px">اسکن بعدی</button>`;
  $('#nx', el).onclick = () => showScan(el);
}
registerRoute('identify', { title: 'شناسایی خودرو', render: el => showScan(el) });
addMenu({ label: 'شناسایی خودرو', route: 'identify', order: 1.5 });
