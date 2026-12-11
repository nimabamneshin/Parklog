import { dayStamp } from './jalali.js';
import { toast, modal } from './core.js';
export function downloadBlob(name, blob) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export async function shareBlob(name, blob) {
  const f = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [f] })) {
    try { await navigator.share({ files: [f], title: name }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  toast('ارسال در این مرورگر پشتیبانی نمی‌شود؛ «ذخیره» را بزنید.', 4000); return false;
}
export const textBlob = (text, mime = 'application/json') => new Blob([text], { type: mime + ';charset=utf-8' });

export async function offerFile(title, name, blob) {
  const r = await modal({ title, html: `<p class="ltr">${name}</p>`, buttons: [{ label: 'ذخیره در گوشی', value: 'save', primary: true }, { label: 'ارسال', value: 'share', primary: true }, { label: 'بستن', value: null }] });
  if (r.v === 'save') { downloadBlob(name, blob); toast('ذخیره شد (پوشهٔ دانلودها)'); }
  if (r.v === 'share') await shareBlob(name, blob);
}
export const readText = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).replace(/^\uFEFF/, '')); r.onerror = () => rej(r.error); r.readAsText(file, 'utf-8'); });
export const readBuffer = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsArrayBuffer(file); });
export function loadScript(src) {
  return new Promise((res, rej) => { if (document.querySelector(`script[data-src="${src}"]`)) return res(); const s = document.createElement('script'); s.src = src; s.dataset.src = src; s.onload = res; s.onerror = () => rej(new Error('فایل ' + src + ' پیدا نشد')); document.head.appendChild(s); });
}
export function printHtml() {
  const t0 = document.title; document.title = 'gozaresh-scan-' + dayStamp();
  window.onafterprint = () => { document.title = t0; };
  setTimeout(() => window.print(), 150);
}
