export function toJalali(gy, gm, gd) {
  const gdm = [0,31,59,90,120,151,181,212,243,273,304,334];
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days = 355666 + 365*gy + Math.floor((gy2+3)/4) - Math.floor((gy2+99)/100) + Math.floor((gy2+399)/400) + gd + gdm[gm-1];
  let jy = -1595 + 33*Math.floor(days/12053); days %= 12053;
  jy += 4*Math.floor(days/1461); days %= 1461;
  if (days > 365) { jy += Math.floor((days-1)/365); days = (days-1) % 365; }
  const jm = days < 186 ? 1 + Math.floor(days/31) : 7 + Math.floor((days-186)/30);
  const jd = 1 + (days < 186 ? days % 31 : (days-186) % 30);
  return [jy, jm, jd];
}
export function toGregorian(jy, jm, jd) {
  const jy2 = jy + 1595;
  let days = -355668 + 365*jy2 + Math.floor(jy2/33)*8 + Math.floor(((jy2%33)+3)/4) + jd + (jm < 7 ? (jm-1)*31 : (jm-7)*30 + 186);
  let gy = 400*Math.floor(days/146097); days %= 146097;
  if (days > 36524) { days--; gy += 100*Math.floor(days/36524); days %= 36524; if (days >= 365) days++; }
  gy += 4*Math.floor(days/1461); days %= 1461;
  if (days > 365) { gy += Math.floor((days-1)/365); days = (days-1) % 365; }
  let gd = days + 1;
  const leap = (gy%4===0 && gy%100!==0) || gy%400===0;
  const md = [0,31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  let gm = 0; while (gm < 13 && gd > md[gm]) { gd -= md[gm]; gm++; }
  return [gy, gm, gd];
}
export const toFa = s => String(s).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
export const toEn = s => String(s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const p2 = n => String(n).padStart(2, '0');
export function fmtDate(ms) { const d = new Date(ms); const [y, m, dd] = toJalali(d.getFullYear(), d.getMonth()+1, d.getDate()); return toFa(`${y}/${p2(m)}/${p2(dd)}`); }
export function fmtTime(ms) { const d = new Date(ms); return toFa(`${p2(d.getHours())}:${p2(d.getMinutes())}`); }
export const fmtDateTime = ms => fmtDate(ms) + '  ' + fmtTime(ms);

export function parseJalali(str, endOfDay = false) {
  const m = toEn(str).trim().match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/); if (!m) return null;
  const [jy, jm, jd] = [+m[1], +m[2], +m[3]];
  if (jy < 1300 || jy > 1600 || jm < 1 || jm > 12 || jd < 1 || jd > (jm < 7 ? 31 : 30)) return null;
  const [gy, gm, gd] = toGregorian(jy, jm, jd);
  return endOfDay ? new Date(gy, gm-1, gd, 23, 59, 59, 999).getTime() : new Date(gy, gm-1, gd).getTime();
}

export function versionStamp(ms = Date.now()) { const d = new Date(ms); const [y, m, dd] = toJalali(d.getFullYear(), d.getMonth()+1, d.getDate()); return `${y}${p2(m)}${p2(dd)}-${p2(d.getHours())}${p2(d.getMinutes())}`; }
export function dayStamp(ms = Date.now()) { const d = new Date(ms); const [y, m, dd] = toJalali(d.getFullYear(), d.getMonth() + 1, d.getDate()); return `${y}-${p2(m)}-${p2(dd)}`; }
