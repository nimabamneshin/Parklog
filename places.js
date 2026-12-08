const codes = harfha => harfha.flatMap(h => Array.from({ length: 26 }, (_, i) => h + String(i + 1).padStart(2, '0')));
export const PLACES = [
  { name: 'سازه', positions: codes(['A', 'B', 'C', 'D', 'E']) },
  { name: 'زیرسازه', positions: codes(['A', 'B', 'C', 'D', 'E']) },
  { name: 'درب 4', positions: ['جنوب', 'شرق'] },
  { name: 'سالن رتوش متمرکز', positions: ['ضلع شمال', 'ضلع جنوب', 'ضلع غرب'] },
  { name: 'انبار CKD', positions: ['شمال', 'جنوب'] },
  { name: 'سالن بپ', positions: ['داخل سالن', 'ضلع شرق'] },
  { name: 'سالن موتور سازی', positions: ['ضلع شمال'] },
  { name: 'سالن مونتاژ 2', positions: ['ضلع شرقی', 'رمپ'] },
  { name: 'انبار ملزومات', positions: ['ضلع شمال'] },
  { name: 'بلوار اصلی', positions: ['بهداری // سالن قدیم', 'سالن قدیم // انبار CKD', 'انبار CKD // انتهای سازه'] }
];
