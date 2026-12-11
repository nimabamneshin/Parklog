import { routes, menuItems, registerRoute, addMenu, $, esc, go, toast, modal } from './core.js';
import { openDB, getSetting, setSetting, put } from './db.js';
import { requireAdmin, changePassword } from './auth.js';
import { syncTargetsFromSite } from './targets.js';

const soon = n => ({ title: n, render: el => { el.innerHTML = `<div class="card">این بخش در مرحله‌های بعدی ساخته می‌شود.</div>`; } });
registerRoute('home', {
  title: 'اسکن و شناسایی خودرو',
  render: el => { el.innerHTML = `<button class="big" data-go="register">ثبت خودرو</button><button class="big" data-go="identify">شناسایی خودرو</button><button class="big alt" data-go="backup">پشتیبان</button>`;
    el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go)); }
});
registerRoute('register', soon('ثبت خودرو'));
registerRoute('backup', soon('پشتیبان'));
registerRoute('settings', {
  title: 'تنظیمات', admin: true,
  render: async el => {
    el.innerHTML = `<div class="card"><label>نام اپراتور این دستگاه</label><input id="opName" value="${esc(await getSetting('device_operator_name', ''))}"><label>نام انگلیسی</label><input id="opEn" class="ltr" autocapitalize="none" value="${esc(await getSetting('device_operator_name_en', ''))}">
      <p class="muted">شناسهٔ دستگاه: <b class="ltr">${esc(await getSetting('device_operator_id'))}</b></p>
      <button class="btn" id="saveName">ذخیرهٔ نام</button></div>
      <div class="card"><button class="btn sec" id="chPw">تغییر رمز مدیر</button></div>`;
    $('#saveName', el).onclick = async () => { const n = $('#opName', el).value.trim().replace(/\s+/g, ' '); const en = slug($('#opEn', el).value); if (n.length < 3) return toast('نام و نام خانوادگی را کامل بنویسید.'); if (en.length < 3) return toast('نام انگلیسی را با حروف انگلیسی بنویسید.'); await saveName(n); await setSetting('device_operator_name_en', en); toast('ذخیره شد'); };
    $('#chPw', el).onclick = async () => { if (await changePassword()) toast('رمز تغییر کرد'); };
  }
});
addMenu({ label: 'صفحهٔ اصلی', route: 'home', order: 0 });
addMenu({ label: 'ثبت خودرو', route: 'register', order: 1 });
addMenu({ label: 'پشتیبان', route: 'backup', order: 2 });
addMenu({ label: 'تنظیمات', route: 'settings', admin: true, order: 90 });

async function saveName(n) {
  const now = Date.now(), id = await getSetting('device_operator_id');
  await setSetting('device_operator_name', n); await setSetting('device_operator_name_at', now);
  await put('operators', { id, displayName: n, nameAt: now });
}
const slug = s => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
async function ensureName() {
  const hasName = await getSetting('device_operator_name'), hasEn = await getSetting('device_operator_name_en');
  if (hasName && hasEn) return;
  const r = await modal({
    title: hasName ? 'نام انگلیسی' : 'نام و نام خانوادگی', buttons: [{ label: 'تأیید', value: 'ok', primary: true }],
    html: (hasName ? '' : '<label>نام</label><input id="fn" autocomplete="off"><label>نام خانوادگی</label><input id="ln" autocomplete="off">') + '<label>نام و نام خانوادگی انگلیسی</label><input id="en" class="ltr" autocomplete="off" autocapitalize="none">',
    onValidate: v => (!hasName && (v.fn.trim().length < 2 || v.ln.trim().length < 2) ? 'نام و نام خانوادگی را کامل بنویسید.' : slug(v.en).length < 3 ? 'نام انگلیسی را با حروف انگلیسی بنویسید.' : '')
  });
  if (!hasName) await saveName(`${r.vals.fn.trim()} ${r.vals.ln.trim()}`.replace(/\s+/g, ' '));
  await setSetting('device_operator_name_en', slug(r.vals.en));
}

const drawer = $('#drawer'), scrim = $('#scrim');
function drawMenu() {
  const norm = menuItems.filter(m => !m.admin).sort((a, b) => a.order - b.order);
  const adm = menuItems.filter(m => m.admin).sort((a, b) => a.order - b.order);
  drawer.innerHTML = `<div class="head">اسکن و شناسایی خودرو</div>` + norm.map(m => `<button data-r="${m.route}">${esc(m.label)}</button>`).join('')
    + `<div class="sec">بخش مدیر (نیاز به رمز)</div>` + adm.map(m => `<button data-r="${m.route}">🔒 ${esc(m.label)}</button>`).join('');
  drawer.querySelectorAll('button').forEach(b => b.onclick = () => { closeMenu(); go(b.dataset.r); });
}
const openMenu = () => { drawMenu(); drawer.classList.add('open'); scrim.hidden = false; };
const closeMenu = () => { drawer.classList.remove('open'); scrim.hidden = true; };
$('#menuBtn').onclick = openMenu; scrim.onclick = closeMenu;

let last = 'home';
async function route() {
  const name = location.hash.slice(1) || 'home', def = routes[name] || routes.home;
  if (def.admin && !(await requireAdmin())) return go(last);
  last = name; $('#pageTitle').textContent = def.title;
  const v = $('#view'); v.innerHTML = ''; await def.render(v);
}
window.addEventListener('hashchange', route);

(async function boot() {
  await openDB();
  if (!(await getSetting('device_operator_id'))) await setSetting('device_operator_id', 'OP-' + crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase());
  await ensureName();
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW', e));

  for (const m of ['locations', 'register', 'scan', 'import', 'reports', 'idreports', 'backup', 'identify', 'stats']) {
    try { await import(`./${m}.js`); } catch (e) { console.warn('module', m, e); }
  }
  route();
  syncTargetsFromSite();
})();
