import { toJalali, toGregorian, toFa, toEn } from './jalali.js';
const MN = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const WD = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
const valid = (y, m, d) => { const g = toGregorian(y, m, d), j = toJalali(g[0], g[1], g[2]); return j[0] === y && j[1] === m && j[2] === d; };
const dim = (y, m) => (m < 7 ? 31 : m < 12 ? 30 : valid(y, 12, 30) ? 30 : 29);
const p2 = n => String(n).padStart(2, '0');
export function pickDate(current, clearable = false) {
  return new Promise(res => {
    const t = new Date(), td = toJalali(t.getFullYear(), t.getMonth() + 1, t.getDate());
    const mm = toEn(current || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
    let y = mm ? +mm[1] : td[0], m = mm ? +mm[2] : td[1];
    const sel = mm ? [+mm[1], +mm[2], +mm[3]] : null;
    const ov = document.createElement('div'); ov.className = 'ov';
    const box = document.createElement('div'); box.className = 'box'; ov.appendChild(box);
    const close = v => { ov.remove(); res(v); };
    const draw = () => {
      const g = toGregorian(y, m, 1), first = (new Date(g[0], g[1] - 1, g[2]).getDay() + 1) % 7, n = dim(y, m);
      let cells = '';
      for (let i = 0; i < first; i++) cells += '<span></span>';
      for (let d = 1; d <= n; d++) {
        const isSel = sel && sel[0] === y && sel[1] === m && sel[2] === d, isTd = td[0] === y && td[1] === m && td[2] === d;
        cells += `<button class="btn ${isSel ? '' : 'sec'}" data-d="${d}" style="min-height:40px;padding:0;${isTd && !isSel ? 'border:2px solid var(--o)' : ''}">${toFa(d)}</button>`;
      }
      box.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px"><button class="btn sec" data-n="-1" style="padding:0 14px">›</button><b>${MN[m - 1]} ${toFa(y)}</b><button class="btn sec" data-n="1" style="padding:0 14px">‹</button></div>
        <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center">${WD.map(w => `<b class="muted">${w}</b>`).join('')}${cells}</div>
        <div class="row"><button class="btn sec" data-a="today">امروز</button>${clearable ? '<button class="btn sec" data-a="clear">پاک‌کردن</button>' : ''}<button class="btn sec" data-a="close">بستن</button></div>`;
    };
    box.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.n) { m += +b.dataset.n; if (m > 12) { m = 1; y++; } if (m < 1) { m = 12; y--; } return draw(); }
      if (b.dataset.d) return close(toFa(`${y}/${p2(m)}/${p2(+b.dataset.d)}`));
      if (b.dataset.a === 'today') return close(toFa(`${td[0]}/${p2(td[1])}/${p2(td[2])}`));
      if (b.dataset.a === 'clear') return close('');
      close(null);
    };
    ov.onclick = e => { if (e.target === ov) close(null); };
    draw(); document.body.appendChild(ov);
  });
}
export function bindDate(input, clearable = false, onPick) {
  input.readOnly = true; input.style.cursor = 'pointer';
  input.onclick = async () => {
    const v = await pickDate(input.value, clearable);
    if (v === null) return;
    input.value = v; input.dispatchEvent(new Event('input'));
    if (onPick) onPick(v);
  };
}
