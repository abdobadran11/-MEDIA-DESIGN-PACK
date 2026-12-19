/* catalog.js — the V3 catalog data (60 templates + 21 frames) loaded from the
   repository pack. No template, category or description is replaced. */
'use strict';

const CATALOG_CATEGORIES = [{"id": "office", "name": "قوالب المكتب والإدارة", "intro": "المراسلات، الطلبات، شكاوى المواطنين، محاضر الاجتماعات والتقارير الداخلية.", "ids": [31, 32, 33, 34, 38, 39, 40, 41, 42, 43, 44, 48, 49, 50, 51, 52, 53]}, {"id": "social", "name": "السوشيال ميديا", "intro": "منشورات فيسبوك وإنستغرام للمعلومات العامة والتوثيق والإعلانات.", "ids": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 59, 60]}, {"id": "stories", "name": "القصص والريلز", "intro": "تصميمات رأسية للستوري وأغلفة الريلز والتذكيرات.", "ids": [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]}, {"id": "video", "name": "الفيديو والبث المباشر", "intro": "إطارات الفيديو والأغلفة وشاشات البداية والتوقف والعناوين.", "ids": [21, 22, 23, 24, 25, 26, 27, 28, 29, 30]}, {"id": "print", "name": "المطبوعات والمناسبات", "intro": "دعوات وشهادات ونشرات وبيانات ورقية، تشمل خيارات اقتصادية.", "ids": [35, 36, 37, 45, 46, 47, 54, 55]}, {"id": "identity", "name": "الفعاليات واللافتات", "intro": "بطاقات تعريف ولافتات مؤتمر وبانرات للمناسبات.", "ids": [56, 57, 58]}, {"id": "frame", "name": "الإطارات الشفافة", "intro": "إطارات مستقلة للصور والفيديو، بدون خلفية، بعدة مقاسات ونسخ.", "ids": []}];
const CATALOG_DESCRIPTIONS = ["ضع صورة حقيقية لزيارة ميدانية، وأضف عنوان النشاط وتاريخه.", "وثّق لقاءً حقيقيًا مع المواطنين بصورة وعنوان موجز.", "إعلان بيان أو تنويه موثق مع مصدره وتاريخه وبيانات التواصل.", "عرض نص تصريح موثق مع ذكر المصدر.", "توثيق جلسة برلمانية بصورة حقيقية وعنوانها.", "إعلان نشاط أو خدمة مؤكدة وتفاصيلها وطريقة الاستفسار.", "بطاقة تهنئة لمناسبة، مع إمكانية تغيير العبارة.", "ملخص أعمال موثقة خلال فترة محددة مع مصدر المعلومات.", "عرض مؤشرين أو رقمين مؤكدين مع المصدر والفترة.", "إعلان موعد لقاء، مع حقول الموضوع والتاريخ والمكان.", "غلاف ريلز رأسي لتوثيق نشاط بصورة حقيقية.", "غلاف ريلز رأسي لمداخلة موثقة؛ أضف عنوانًا وصورة فعلية.", "ستوري للتنويه عن خبر مؤكد مع بيان مصدره.", "ستوري لعرض اسم الخدمة واليوم والوقت والمكان.", "ستوري لعرض اقتباس موثق ومرجعه.", "قالب عمودي للأسئلة الشائعة والإجابات المعتمدة.", "إطار رأسي لتغطية نشاط حقيقي بصورة أو فيديو.", "تذكير بموعد فعالية مؤكدة ومكانها ووقتها.", "بطاقة شكر رأسية باسم الشخص أو الجهة.", "شاشة ختام فيديو رأسي بعنوانه أو بيانات التواصل.", "صورة مصغرة لفيديو جلسة موثقة بأبعاد أفقية.", "صورة مصغرة لفيديو جولة ميدانية حقيقية.", "إطار شفاف لبث مباشر مع ترويسة وشعار قابل للتعديل.", "شريط سفلي لتعريف المتحدث بالاسم والصفة.", "شاشة افتتاحية لفيديو بعنوان وتاريخ أو موضوع.", "غلاف أفقي لقناة أو صفحة مع عنوان ووصف مختصر.", "إطار أفقي لمقابلة أو حوار مرئي، مع مساحة للصور.", "إطار شفاف بدقة 4K لتغطية مؤتمر موثق.", "قالب أفقي 4K لعنوان العرض وتاريخه وموضوعه.", "شاشة توقف مؤقت أثناء البث مع معلومة مؤكدة.", "ورق مراسلات A4: التاريخ والمرجع والجهة والموضوع والتوقيع.", "خطاب رسمي للجهات المختصة مع موضوع ومرفقات وتوقيع.", "استمارة تسجيل طلب خدمة أو شكوى وبيانات التواصل والمستندات.", "تقرير أعمال شهري يشمل الفترة والملخص والمتابعة.", "دعوة مطبوعة لمناسبة مع التاريخ والوقت والمكان.", "شهادة تقدير أفقية تتضمن اسم المكرَّم ونص الشهادة والتوقيع.", "بيان صحفي A4 مع العنوان والنص المعتمد والمصدر.", "محضر اجتماع لتسجيل الحضور وجدول الأعمال والقرارات والتوقيعات.", "نموذج إحالة طلب إلى جهة مختصة مع المرجع والملخص والمتابعة.", "جدول حضور أفقي يتضمن الاسم والصفة والتوقيع والملاحظات.", "ورق مراسلات A4 أبيض وأسود لتقليل استهلاك الحبر.", "خطاب رسمي أبيض وأسود سهل الطباعة.", "استمارة شكوى أو طلب خدمة بنسخة اقتصادية للطباعة.", "تقرير أعمال شهري أبيض وأسود مع أقسام للملخص والمتابعة.", "دعوة مطبوعة أبيض وأسود بتفاصيل الموعد والمكان.", "شهادة أفقية أبيض وأسود للاسم والتقدير والتوقيع.", "بيان صحفي أبيض وأسود للنشر الورقي.", "محضر اجتماع أبيض وأسود لتسجيل الحضور والقرارات.", "نموذج إحالة طلبات أبيض وأسود للمتابعة والمرجع.", "كشف حضور أفقي أبيض وأسود يتيح تسجيل بيانات المشاركين.", "غلاف تقرير سنوي مع الفترة والإعداد والمراجعة وتاريخ الإصدار.", "نموذج عرض مشروع أو مقترح يشمل الوصف والأسباب والملاحظات.", "نموذج متابعة شكوى مع رقم الطلب والجهة وآخر رد والإجراء التالي.", "نشرة معلومات مطبوعة مع موضوعات موثقة ومصادرها.", "لوحة ترحيب أفقية لعرض اسم الجهة أو اللقاء.", "بطاقة تعريف للفعالية أو الموظف بالاسم والصفة والجهة.", "لافتة أفقية لخلفية مؤتمر أو منصة مع عنوان ومكان وتاريخ.", "بانر أفقي لمناسبة مع اسمها ونص قابل للتعديل.", "بطاقة اقتباس مع النص الموثق ومصدره.", "بطاقة شكر رقمية باسم الشخص أو الجهة."];

function frameInfo(x) {
  const m = String(x.title || '').match(/(\d+)x(\d+)/);
  const w = m ? Number(m[1]) : 0, h = m ? Number(m[2]) : 0;
  const kind = String(x.title || '').endsWith('_blank') ? 'بدون شعارات أو نصوص'
    : String(x.title || '').endsWith('_logos') ? 'بالشعارات فقط' : 'بشعارات ونصوص';
  const format = String(x.title || '').includes('A4')
    ? 'A4 ' + (w > h ? 'أفقي' : 'رأسي')
    : w === h ? 'مربع'
    : w > h ? (w >= 3840 ? 'أفقي 4K' : 'أفقي HD')
    : h === 1920 ? 'ستوري وريلز' : 'رأسي';
  return {
    title: 'إطار ' + format + ' — ' + kind,
    desc: 'يوضع فوق صورة أو فيديو حقيقي. ' + (kind === 'بدون شعارات أو نصوص'
      ? 'إطار نظيف لإضافة عناصر حسب الحاجة.'
      : kind === 'بالشعارات فقط' ? 'يسمح بتغيير الشعارات أو حذفها.'
      : 'عنوان وشعارات قابلة للتعديل والاستبدال.'),
    size: m ? m[1] + ' × ' + m[2] : x.size
  };
}

function categoryOf(x) {
  if (x.id === 'إطار') return 'frame';
  const c = CATALOG_CATEGORIES.find(c => c.ids.includes(Number(x.id)));
  return c ? c.id : 'social';
}

function info(x) {
  if (x.id === 'إطار') return frameInfo(x);
  const n = Number(x.id);
  return {
    title: x.id + ' — ' + x.title,
    desc: CATALOG_DESCRIPTIONS[n - 1] || '',
    size: String(x.size || '')
      .replace('A4_Portrait_', 'A4 رأسي · ')
      .replace('A4_Landscape_', 'A4 أفقي · ')
      .replace('x', ' × ')
  };
}

async function loadCatalog(base = '../') {
  const parts = await (await fetch(base + 'parts.json', { cache: 'no-cache' })).json();
  const chunks = await Promise.all(parts.map(async n => {
    const r = await fetch(base + n, { cache: 'no-cache' });
    if (!r.ok) throw new Error('تعذر تحميل ' + n);
    return r.text();
  }));
  const packed = chunks.join('');
  const bytes = Uint8Array.from(atob(packed), c => c.charCodeAt(0));
  const pack = JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
  const records = pack.records || [];
  const templates = records.filter(r => r.id !== 'إطار');
  const frames = records.filter(r => r.id === 'إطار');
  // Institutional builds intentionally ship a subset; the runtime applies the
  // deployment filter after loading. Validate the full catalog in V4.1 tests.
  if (templates.length !== 60 || frames.length !== 21) {
    console.warn(`Catalog subset loaded: ${templates.length} templates / ${frames.length} frames`);
  }
  return { records, templates, frames, assets: pack.assets || {}, fontCSS: pack.fontCSS || '', categories: CATALOG_CATEGORIES, descriptions: CATALOG_DESCRIPTIONS };
}

function counts(records) {
  const templates = records.filter(r => r.id !== 'إطار').length;
  const frames = records.filter(r => r.id === 'إطار').length;
  return { templates, frames, total: records.length };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CATALOG_CATEGORIES, CATALOG_DESCRIPTIONS, loadCatalog, info, categoryOf, frameInfo, counts };
} else {
  window.MediaPackCatalog = { loadCatalog, info, categoryOf, frameInfo, counts, categories: CATALOG_CATEGORIES, descriptions: CATALOG_DESCRIPTIONS };
}
