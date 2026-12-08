import { $, toast } from './core.js';
const loadLib = () => new Promise(r => {
  if (window.BarcodeReader) return r(window.BarcodeReader);
  const s = document.createElement('script'); s.src = 'barcode-reader.js';
  s.onload = () => r(window.BarcodeReader || null); s.onerror = () => r(null); document.head.appendChild(s);
});
const WHY = { NotAllowedError: 'اجازهٔ دوربین داده نشده است (در تنظیمات مرورگر یا گوشی دوربین را مجاز کنید).', NotFoundError: 'دوربینی پیدا نشد.', NotReadableError: 'دوربین دست برنامهٔ دیگری است؛ آن را ببندید.', OverconstrainedError: 'تنظیمات دوربین پشتیبانی نشد.', NoAPI: 'این مرورگر یا این حالت اجازهٔ دوربین نمی‌دهد (از Chrome و آدرس https استفاده کنید).' };
const wait = ms => new Promise(r => setTimeout(r, ms));
export function openScanner() {
  return new Promise(async res => {
    const BR = await loadLib();
    if (!BR) { toast('فایل barcode-reader.js کنار فایل‌های برنامه نیست. آن را آپلود کنید.', 6000); return res(null); }
    const ov = document.createElement('div'); ov.className = 'ov'; ov.style.cssText += ';flex-direction:column;background:#000;padding:0';
    ov.innerHTML = `<video playsinline muted autoplay style="width:100%;max-height:65vh;object-fit:cover"></video><p style="color:#fff;margin:10px">بارکد را داخل تصویر بگیرید</p>
      <div style="display:flex;gap:8px;width:92%"><button class="btn sec" id="scT" style="flex:1" hidden>چراغ قوه</button><button class="btn sec" id="scG" style="flex:1">عکس از گالری</button><button class="btn" id="scX" style="flex:1">بستن</button></div>
      <input type="file" id="scF" accept="image/*" hidden>`;
    document.body.appendChild(ov);
    const v = $('video', ov); let stop = null, finished = false;
    const done = val => {
      if (finished) return; finished = true;
      try { if (typeof stop === 'function') stop(); } catch { }
      try { v.srcObject?.getTracks().forEach(t => t.stop()); } catch { }
      ov.remove(); res(val);
    };
    $('#scX', ov).onclick = () => done(null);
    $('#scG', ov).onclick = () => $('#scF', ov).click();
    $('#scF', ov).onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try { const c = await BR.readFile(f); if (c) return done(String(c)); toast('بارکدی در عکس پیدا نشد.', 3500); } catch { toast('عکس خوانده نشد.', 3500); }
    };
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw { name: 'NoAPI' };
      stop = await BR.startCamera(v, text => { if (text) done(String(text)); });
    } catch (e) {
      const n = (e && e.name) || 'Error';
      toast('دوربین باز نشد: ' + (WHY[n] || 'خطای ناشناخته.') + ' [' + n + ']', 9000);
      return;
    }
    for (let i = 0; i < 10 && !finished; i++) {
      const t = v.srcObject?.getVideoTracks?.()[0];
      if (t) {
        const cap = t.getCapabilities ? t.getCapabilities() : {};
        if (cap.torch) {
          const b = $('#scT', ov); let on = false; b.hidden = false;
          b.onclick = async () => {
            try { await t.applyConstraints({ advanced: [{ torch: !on }] }); on = !on; b.className = 'btn' + (on ? '' : ' sec'); b.textContent = on ? 'خاموش کردن چراغ' : 'چراغ قوه'; }
            catch { toast('چراغ قوه روی این گوشی روشن نشد.', 3500); }
          };
        }
        break;
      }
      await wait(300);
    }
  });
}
