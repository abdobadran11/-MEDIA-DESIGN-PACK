# HANDOFF — MEDIAPACK V4

## الحالة الحالية
- الفرع: `develop/v4-local-studio` (غير مدمج في `main`).
- التطبيق: `studio/index.html`.
- صيغة النقل: `.mediapack` (ZIP).
- التخزين: محلي فقط (IndexedDB + OPFS عند توفره).

## التشغيل المحلي
من جذر المستودع:

```bash
python3 -m http.server 8765
```

افتح `http://127.0.0.1:8765/studio/index.html` (لا يكفي `file://` لأن IndexedDB/OPFS وSW يحتاجان سياقًا آمنًا/نسبيًا).

المعاينة المنشورة (عند اعتماد النشر): `https://abdobadran11.github.io/-MEDIA-DESIGN-PACK/studio/`

## الاختبارات
تم تنفيذ اختبارات Playwright (Chromium headless) و ffmpeg/ffprobe و Python/PIL:
- تحميل/كتالوج/81 عنصراً/offline.
- محرر: طبقات/نص/تراجع/إعادة/حفظ/استيراد.
- mediapack كامل وخفيف، بصمات، تلف، سكربت، مسار متسلسل.
- صور: دوران/إطار/علامة مائية/تصدير/دمج ZIP.
- طباعة: PDF A4 أفقي/رأسي عبر طباعة المتصفح.
- فيديو: استيراد/تصدير MP4 (H.264/Opus) وffprobe.

تفاصيل النتائج في `TEST_REPORT.md`.

## الأمان/الخصوصية
- لا رفع لملفات المستخدم.
- رفض سكربتات/معالجات أحداث في SVG المستورد.
- رفض مسارات `..`/المطلقة والامتدادات غير المسموحة.
- التحقق من الحجم/البصمة وحدود ZIP.
- تصدير identity.json يحتوي شعاراً مضمناً (بيانات المستخدم) — يُدار على الجهاز.

## النشر
- لا يوجد نشر تلقائي للنسخة المستقرة قبل اعتماد المالك.
- المطلوب للمستخدم: مراجعة الفرع، ثم دمج مقصود في `main`/إعداد Pages، ثم التحقق من الرابط المنشور.
- لا تحذف النسخة المنشورة الحالية.

## ملفات رئيسية
- `studio/js/mediapack.js`: صيغة الحزمة والتحقق.
- `studio/js/storage.js`: التخزين/OPFS.
- `studio/js/editor.js`: المحرر والتصدير.
- `studio/js/image-studio.js` / `print-studio.js` / `video-studio.js` / `identity.js`.
- `studio/sw.js` / `manifest.webmanifest`.

## قيود معروفة
- PDF عبر طباعة المتصفح (Save as PDF) لا مولّد PDF داخلي.
- صوت MP4 قد يكون Opus حسب المتصفح؛ WebM متاح كبديل.
- FFmpeg.wasm/WebCodecs غير مدمجين بعد.
- بعض ميزات الأجهزة (OPFS/MP4/persisted) اختيارية.
- اختبار الهاتف الحقيقي/الشاشات المختلفة يحتاج جهداً إضافياً.

## الخطوة التالية الموصى بها
1. مراجعة العيوب/الاحتياجات مع المالك.
2. اختبار حقيقي على iPhone/Android وضع إنترنت ضعيف.
3. تقرير قبول للنشر، ثم دمج/نشر بقرار.
4. بعدها: تحسينات الفيديو (AAC/FFmpeg.wasm) والقص بالسحب والإمكانية الوصولية.
## V4.1 — حالة التسليم (قيد المراجعة)

- طُبِّقت بنود V4.1 العشرة على `develop/v4-local-studio` دون دمج/نشر.
- التغييرات: `studio/js/{editor,zip,mediapack,identity,storage,app}.js`، `studio/sw.js`، `studio/index.html`، `studio/manifest.webmanifest`، الأيقونات، `tests/`، والتوثيق.
- أبرز الإصلاحات: حفظ تاريخ التراجع عند استعادة الأصل، استرداد معرّف الوسيط الناقص، عزل كاش/SW، رفض SVG/ZIP الخطر، حماية معرف المشروع، الهويات المتعددة/المنفصلة، وتحذير/معالجة امتلاء التخزين.
- الاختبارات: `node tests/run-v41.js` — 9/9 passed (نتائج JSON في `tests/results/V4.1.json`). البيانات الاختبارية اصطناعية.
- التشغيل: `python3 -m http.server 8765` من الجذر ثم `http://127.0.0.1:8765/studio/index.html`.
- قيود: فشل التخزين اختُبر بحقن عيّنة/QuotaExceeded وليس امتلاء قرص حقيقي؛ Safari/iOS/تثبيت PWA والتجارب الحقيقية باقية؛ V4.1.1 أعد controller/offline في Chromium headless بنجاح، لكن التثبيت الحقيقي/Safari/iOS/جهاز يبقى باقياً. V4.2 لم تبدأ.
- الخطوة التالية: مراجعة مركز التنسيق/المالك؛ بعد الاعتماد فقط: دمج مقصود/نشر/تحقق نشر. لا نشر تلقائي.
## V5.0 — White-Label Foundation (قيد المراجعة)

- طُبّقت بنية White-Label على `develop/v4-local-studio` دون دمج/نشر: إعدادات مؤسسة في `white-label/instances/`، و`white-label.js` لتطبيقها، وفصل storage/cache/SW، و`tools/build-white-label.py` لبناء نسخ مستقلة من محرك مشترك.
- المحرك لم يُعدّل لتلك النسخ؛ البناء ينسخ `studio/` ويولّد `white-label.config.json`/manifest/أيقونات/engine-manifest/إشعار. `dist/` مُولَّد وغير مُتتبَّع.
- الاختبارات: `NODE_PATH=... node tests/run-white-label.js` — 5/5 passed (`tests/results/WHITE-LABEL.json`)، وتشمل عزل IndexedDB/OPFS/كاش/SW scope بين تطبيقين على نفس الأصل، وعزل المشاريع، وتغيير الإعداد دون تغيير `engineSha256`.
- V4.1 أعاد الاختبار: 9/9 passed (`V41_ALL_PASS`). النسخة الافتراضية `/studio/` بقيت namespace `default`/cache v4.1 للحفاظ على بياناتها.
- التشغيل: `python3 tools/build-white-label.py` ثم افتح `dist/<slug>/index.html` (redirect إلى `studio/`) أو انسخ `dist/<slug>/` لنطاق/مسار نشر مستقل.
- قيود: ترحيل بيانات `/studio/` القديمة غير آلي (تصدير/استيراد أو أداة لاحقة)؛ V4.1.1 أعد controller/offline في Chromium headless، لكن التثبيت الحقيقي/Safari/iOS/جهاز/امتلاء قرص فعلي باقي؛ لا نشر/دمج تلقائي.
- الخطوة التالية: مراجعة مركز التنسيق/المالك؛ بعد الاعتماد فقط: دمج/نشر مقصود + تحقق PWA/نشر حقيقي. V4.2 لم تبدأ.

## V4.1.1 — Hardening (مكتمل للمراجعة)

- أُضيف `tests/run-v411.js` (6/6) + `tests/results/V4.1.1.json`: فحص بناء/فصل كتالوج وأصول/extra، offline لثلاثة تطبيقات مع controller، فقدان/تلف إعدادات مع snapshot وحجب بدونه، تحديث engine/build مع حفظ المشروع وإعادة تشغيل persistent profile، تعارض namespace/cache على نفس الأصل، واستيراد مشروع قديم بين بنى.
- `studio/js/white-label.js`: snapshot per-path + `strictConfig` + registry per-origin؛ الحجب قبل `ST.initStorage` عند تعارض/فقدان بلا snapshot.
- `studio/js/app.js`: عرض رسالة حجب صحيحة، toast عند الاستعادة، وتجنّب افتتاح `default`.
- `studio/js/storage.js`: namespace مع حجب، وإصلاح إنشاء stores/index.
- `studio/sw.js`: precache `preview.jpg`/Cairo، `parentAssets` للبناء، وبادرة default خاصة.
- `tools/build-white-label.py`: بناء كتالوج مفلتر (سجلات/أصول/extra) + `catalog-manifest.json` + `strictConfig/parentAssets`.
- `studio/js/catalog.js`: السماح بكتالوجات فرعية وقت التحميل (التحقق الكامل في V4.1).
- الاختبارات: V4.1 9/9، White-Label 5/5، V4.1.1 8/8 بعد التغييرات.
- التشغيل: `python3 tools/build-white-label.py` ثم `NODE_PATH=/tmp/pwtest/node_modules node tests/run-v411.js`.
- قيود: snapshot/registry ليست حاجز أمني (localStorage) والعزل الحقيقي يحتاج origins مستقلة؛ ترحيل بيانات `/studio/` غير آلي؛ امتلاء قرص فعلي/أجهزة/Safari/iOS/تثبيت باقي؛ لا نشر/دمج.
- الخطوة التالية: مراجعة مركز التنسيق/المالك؛ V4.2 (تحديد متعدد/تجميع/مساطر/إصدارات/لمس) مكتمل 9/9، وV4.3 (Design System/الواجهة) لم يبدأ بعد.

## V4.2 — Editor interaction foundation (مكتمل 9/9)

- أُضيف تحديد متعدد بـShift/وضع لمس، مع `pruneSelection` لإزالة العناصر المقرّأة من `multi`؛ تحويل Shift إلى توسيع/إضافة لا تبادل.
- تجميع/فك تجميع، قفل/إلغاء قفل، نسخ الكل/حذف الكل، محاذاة/توزيع، ومفاتيح.
- مساطر + التقاط أثناء السحب (شبكة 20px/المركز)، ونافذة إصدارات محلية (حفظ/استعادة/حذف، 20) مع تراجع.
- `tests/run-v42.js` 9/9: multi-select، group/ungroup، align/distribute، lock/duplicate/delete+undo، keyboard/multi-mode، undo/redo، versions، snap، touch emulation.
- تصحيحات الاختبار موثّقة: إحداثيات جذرية للمحاذاة، اسم عنصر مفرد، وتوسيع التحديد بعد Undo.
- القيود: الإصدارات في الذاكرة فقط، المساطر نسبية، اللمس emulation لا جهاز حقيقي.
- V4.3 لم يبدأ بعد.

## V4.3 — Shell / design system foundation (مكتمل 6/6)

- أُضيف وصول light/dark/system مع حفظ وتطبيق قبل التحميل، وCSS variables داكنة، وtransition محترم لـ`prefers-reduced-motion`.
- أُضيف قائمة سياقية للكانڤاس (نسخ/حذف/تجميع/فك/محاذاة) مع اختيار العنصر بالضغط يمين.
- أُضيف نافذة اختصارات ونافذة تشخيص تقني منفصلة (وضع/شاشة/SW/تخزين تقديري).
- أُزيلت نصوص IndexedDB/OPFS/cache/namespace من الواجهة العادية، وأُصلح overflow 22px على 390px.
- `tests/run-v43.js` 6/6: theme persistence/reload، shortcuts/diagnostics، context menu duplicate، responsive 390px، reduced motion/Cairo/RTL، dark contrast.
- القيود: أساس Shell لا شريحة موحّدة لكل مكوّنات الاستوديوهات؛ التباين الشامل/الأجهزة الحقيقية/تثبيت PWA باقي.
- V4.4 (استوديو الصور/الوسائط) لم يبدأ بعد.

## V4.3.1 — Hardening (مكتمل 11/11)

- إصلاح OPFS media metadata (`file`/`storage`) في `saveProject` لاستعادة الوسائط بعد reload.
- إضافة `recoverProjectOpfsMedia` لاستعادة وسائط OPFS الموجودة عندما فقد سجل المشروع/الوسيط `file`/`storage`، مع مطابقة دقيقة/حجم+SHA-256 وعدم تسريب orphan؛ اختبار يمسح الحقول ويستعيد الـblob.
- إضافة متجر `versions` (DB v2) وحفظ/استعادة/حذف إصدارات لكل مشروع، مع تحميلها عند `enterProject` وإغلاق النافذة عند تبديل المشروع.
- رفض White-Label الفارغ/الناقص حتى لو JSON صالح: `validateConfigObject`/`blockConfig` يحتاجان slug/name/engine.version/colors.font+ألوان/storage.namespace/cacheName+prefix/rights.developer+notice؛ بلا snapshot يبقى `missing/isBlocked` ولا يفتح storage. أضيف `ok` وحراسة `activate` في SW لمنع أي `caches.delete` عند فشل تحقق الإعدادات.
- اختبار حجب التشغيل/عدم فتح `default` عند تلف الإعدادات، واستعادة snapshot على نفس namespace/DB.
- تحقق بادرات كاش SW لكل نسخة وعدم المسح المتبادل، واختبار فعلي لكاشين بادرتين على إعدادات `{}` يثبت بقاء كاش مؤسسة أخرى.
- **تكرار المفاتيح:** `recoverProjectOpfsMedia` يدمج `media.id` المكرر قبل الكتابة، ويكتب السجل بعد تعيين `file`/`storage` الفعلي؛ اختبار يكرر ids ويتحقق من عدم تكرار المفاتيح.
- **SHA-256:** `findOpfsMediaFile` يرفض size-only بلا hash، ويرفض الملف غير المطابق عند وجود hash؛ اختبار يثبت أن الحجم وحده لا يسترجع ملفًا خاطئًا.
- **SW بعد restart:** `CONFIG_OK` يُعاد قراءته في أول fetch بعد إعادة تشغيل المتصفح، بلا استخدام كاش افتراضي/مؤسسي إذا كانت الإعدادات ناقصة؛ V4.1.1 ينتظر تفعيل SW/الكاش قبل إعادة التشغيل ويمنع false Offline.
- `tests/run-v431.js` 11/11 + `tests/run-all.sh` (جميع Suites، بدون deploy).
- القيود: 20 إصدار لكل مشروع بدون تصدير سجل؛ Chromium headless فقط؛ CI يُؤكد بعد الرفع.
- V4.4 (استوديو الصور/الوسائط) لم يبدأ.


## V4.4 — Image studio hardening (مكتمل 5/5)

- إصلاح `compose` لعدم مضاعفة عرض الإطار/الحشو، ودمج صور بأبعاد متفاوتة بخلايا متساوية.
- `buildBatch` يطبق القص/التدوير/العكس/التحجيم/الإطار/العلامة المائية كاملة عند «تطبيق على الكل».
- رفض صور غير صالحة مع رسالة، وحدود 200 صورة/12000px/120MP.
- `tests/run-v44.js` 5/5 و`test:v44` في CI.
- القيود: مكتبة الصور في الذاكرة/الجلسة لا OPFS منفصل؛ Chromium فقط.
- V4.5 (الفيديو) لم يبدأ.


## V4.5 — Video studio hardening (مكتمل 5/5)

- تحميل/تحقق فيديو مع رفض الملفات غير الصالحة وتنظيف object URL/الحالة.
- `canExport/readTimeline` لحماية التصدير/المعاينة، ورفض القص ≤ 0.2 ثانية.
- `targetSize` يمنع التكبير، و`bitrate` 8/4.5/2.2 ميغابايت حسب الجودة.
- `tests/run-v45.js` 5/5 و`test:v45` في CI (بما فيه تصدير فيديو كامل قابل للتشغيل).
- القيود: التصدير الكامل عبر MediaRecorder ليس E2E حتمياً هنا؛ Chromium فقط.
- V4.6 (الطباعة/إدارة القوالب) لم يبدأ.

## V4.6 — Print studio hardening (مكتمل 5/5)

- هروب HTML وتطبيع الهوامش/الصفوف/الأعمدة/المقاس، وحفظ/استعادة مستند محلي.
- نافذة طباعة/PDF تعرض المستند الحالي وتُغلق بشكل صحيح.
- `tests/run-v46.js` 5/5 و`test:v46` في CI (بما فيه modal A4 landscape وتمرير print فعلي).
- القيود: PDF عبر طباعة المتصفح؛ قوالب جاهزة/سحب وإفلات باقي.
- V4.7 (المشاريع/النسخ) لم يبدأ.

## V4.7 — Project management/copy (مكتمل 5/5)

- `copyProject/renameProject` مع نسخ وسائط/إصدارات ومعرّف جديد.
- إصلاح تصادم `saveProject` بين storage/editor (إعادة تسمية الدالة الداخلية).
- بحث/فلتر/ترتيب مشاريع وأزرار نسخ/تسمية في واجهة التخزين.
- `tests/run-v47.js` 5/5 و`test:v47` في CI.
- القيود: المجلدات/الوسوم باقي؛ النسخ تنقل الإصدارات بدون سجل نسخ داخل الأصل.

## V4.8 — White-Label validation/registry (مكتمل 5/5)
- أضيف `tools/validate-white-label.py` لفحص الإعدادات والبناء (namespace/cache/prefix/assets).
- البناء يكتب `white-label/registry.json` متسقاً مع `dist/white-label-manifest.json`.
- `tests/run-v48.js` 5/5 و`test:v48` في CI؛ خطوة validate بعد البناء.
- القيود: لا واجهة إدارة متصفح كاملة؛ النشر/دمج main مسؤول مركز التنسيق/المالك.
- V4.9 (Professional batch export) مكتمل 4/4: `exportProjectsBatch` مع ZIP/manifest/تضمين وسائط، وإصلاح `enterProject`/اختصارات المحرر.
- `tests/run-v49.js` 4/4 و`test:v49` في CI.
- V5.0 (Professional PNG batch export) مكتمل 9/9: PNG بتضمين الوسائط/تحجيم `maxDimension`، مع SVG والواجهة وعدم تعديل الأصول.
- `tests/run-v50.js` 9/9 و`test:v50` في CI (بما فيه بكسلات PNG/تعارض أسماء ZIP/تزامن مع الحفظ التلقائي/الأداء).
- القيود: SVG/PNG للدفعة؛ إدارة ملفات الإخراج/النسخ الاحتياطي باقي.

---

## V5.0 RC Hardening — CI/evidence/preview/rollback (محلي: 13/13 suites و86/86)

- `tests/run-all.sh` يشغّل الـ13 suites، ويواصل عند الفشل، ويكتب `tests/results/SUMMARY.json`؛ في CI يمسح نتائج JSON السابقة قبل التشغيل، ويرفض ملفات غير مُعاد كتابتها (stale/missing)؛ `.github/workflows/test.yml` ينفذه على GitHub ويرفع `tests/results` كArtifact دائمًا (بما فيه الفشل) + خطوة `npm audit --audit-level=high`.
- استرجاع OPFS: `recoverProjectOpfsMedia` يعيد ربط الوسائط بلا `file`/`storage` بمطابقة دقيقة/حجم+SHA-256، ولا يحذف أو يسرع orphan؛ يدمج ids الوسائط المكررة قبل الكتابة، واختبار V4.3.1 11/11 يشمل مسح السجلات ثم استعادة الـblob.
- White-Label صارم: رفض JSON صالح ناقص/فارغ قبل defaults، وحجب storage/UI بلا snapshot؛ حفظ `rights.notice` في snapshots عبر `normalizeConfig`.
- SW/cache: `readConfig` يُرجع `ok=false` عند إعدادات ناقصة، و`activate` لا يحذف كاشًا؛ اختبار ينشئ كاشي بادرتين ويحقق بقاءهما على `{}`.
- V4.1.1: 8/8، مع عزل عند فشل Service Worker وترقية/استيراد project+media+version.
- V4.5: 5/5 (تصدير فيديو كامل playable)، V4.6: 5/5 (print A4 landscape فعلي)، V4.7: 5/5، V5.0: 9/9 (بكسلات PNG/تعارض أسماء ZIP/تزامن مع autosave/أداء).
- Audit: Playwright 1.55.1 + `npm audit --audit-level=high` في CI؛ 0 ثغرات high محليًا.
- `preview/` و`.github/workflows/preview.yml`: preview معزول بلا deploy؛ `docs/ROLLBACK.md` يوثق `2ac7a8d` كخط أساس وخطة backup/verify قبل أي rollback.
- CI على commit `a0f24cc`: run `50608093479` success (13/13 suites، 86/86، `ok=true` بلا stale، artifact ID `17359121938`)، وnpm audit 0 high؛ preview run `50608093436` success بلا deploy.
- لا دمج/نشر قبل اعتماد مركز التنسيق؛ `main` ومسار Pages لم يتغيرا.
