export const routes = {};
export const menuItems = [];
export function registerRoute(name, def) { routes[name] = def; }
export function addMenu(item) {
  const i = menuItems.findIndex(m => m.route === item.route);
  if (i >= 0) menuItems[i] = item; else menuItems.push(item);
}
export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function go(name) { location.hash = '#' + name; }
export function toast(msg, ms = 2500) {
  let t = $('#toast'); if (t) t.remove();
  t = document.createElement('div'); t.id = 'toast'; t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

export function modal({ title, html = '', buttons = [{ label: 'تأیید', value: 'ok', primary: true }, { label: 'انصراف', value: null }], onValidate }) {
  return new Promise(res => {
    const ov = document.createElement('div'); ov.className = 'ov';
    ov.innerHTML = `<div class="box"><h2>${esc(title)}</h2><div>${html}</div><div class="err"></div><div class="row"></div></div>`;
    const row = $('.row', ov), err = $('.err', ov);
    buttons.forEach(b => {
      const el = document.createElement('button'); el.className = 'btn' + (b.primary ? '' : ' sec'); el.textContent = b.label;
      el.onclick = async () => {
        const vals = {}; ov.querySelectorAll('[id]').forEach(i => vals[i.id] = i.type === 'checkbox' ? i.checked : i.value);
        if (b.value !== null && onValidate) { const m = await onValidate(vals, b.value); if (m) { err.textContent = m; return; } }
        ov.remove(); res({ v: b.value, vals });
      };
      row.appendChild(el);
    });
    document.body.appendChild(ov);
    const f = ov.querySelector('input,select,textarea'); if (f) f.focus();
  });
}
export const confirmBox = (title, text) => modal({ title, html: `<p>${text}</p>` }).then(r => r.v === 'ok');
