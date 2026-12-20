# CHANGELOG — MEDIAPACK V4

## [Unreleased] — V4.0.0-dev

### أضيف
- واجهة استوديو كاملة على `studio/index.html`: كتالوج + محرر + صور + طباعة + فيديو + هوية + تخزين، مع RTL/عربي وتجاوب هاتف/كمبيوتر.
- الكتالوج الكامل (81 عنصراً) بتصنيفات وبحث/تصفية وأوصاف ومقاسات، ومعاينة SVG/صور.
- محرر تصميم: طبقات، نص/صورة/شعار/شكل، حركة/حجم/موقع/لون/شفافية/حد، تراجع/إعادة، حفظ/استيراد، SVG/PNG، mediapack كامل/خفيف.
- نظام تخزين: IndexedDB + OPFS، حفظ تلقائي، استكمال آخر مشروع، عرض مساحة/سعة، تثبيت الحفظ.
- صيغة `.mediapack` (ZIP): manifest/إصدار، مستند SVG، معاينة، وسائط بصمات SHA-256، كامل وخفيف، تحقق أمان.
- استوديو صور: قص/دوران/عكس/تحجيم/إطارات/علامة مائية/دمج/تصدير جماعي بجودة.
- مركز طباعة: A4 رأسي/أفقي، خطوط اقتصادية، جداول، حفظ/معاينة/طباعة PDF.
- استوديو فيديو: استيراد/إطار/نص/شعار/قص/مقدمة/خاتمة/جودة، تصدير MP4 (عند دعم المتصفح) أو WebM عبر MediaRecorder.
- الهوية: شعار/ألوان/خط Cairo/إطار، تصدير/استيراد identity.json.
- PWA: manifest وأيقونات وservice worker لكاش الواجهة والكتالوج، يعمل دون إنترنت.
- ملفات التوثيق: ROADMAP/PROGRESS/CHANGELOG/HANDOFF/TEST_REPORT.

### إصلاح
- تعارض إعلانات النطاق العام بين الوحدات (تأثير على تحميل المحرر).
- فحص OPFS غير صحيح مع مجلد مؤقت يحتوي ملفاً.
- نقص أزرار التراجع/إعادة/استعادة في HTML.
- أخطاء أسماء الأقسام في منطق المحرر.
- تعطّل استيراد الحزم بسبب محاولة تعيين خاصية `attributes` للعناصر.
- عدم تطابق مسار `media/...` بين التصدير والاستيراد، وفقدان صور data URI كصناديق ناقصة.
- تحذيرات «وسيط غير مستخدم» في الحزم الخفيفة بدل «ناقص».
- عدم عرض أخطاء الاستيراد في واجهة واضحة.

### ملاحظة
لا يوجد نشر تلقائي إلى `main`/GitHub Pages. يتطلب دمج/نشر اعتماد المالك.
## [Unreleased] — V4.1 — الاستقرار والأمان والهوية

### أضيف
- زر «ربط الناقص» و`input` خاص لربط وسائط مشروع خفيف مع الحفاظ على معرّف الوسيط والحفظ التلقائي/الصريح.
- إدارة هويات مؤسسية متعددة (إنشاء/نسخ/إعادة تسمية/حذف/تفعيل) مع هوية برنامج ثابتة منفصلة.
- تحذير قرب الامتلاء/الامتلاء في واجهة التخزين، ورسالة واضحة عند فشل الحفظ.
- حدود تصدير/استيراد موحّدة (وسائط/حجم/مقاس/manifest) وحد فك ضغط مُقنَّع.
- سكربت V4.1 ونتيجته في `tests/` دون بيانات مستخدمين.

### إصلاح
- استعادة الأصل كانت تمسح تاريخ التراجع/الإعادة؛ صار `keepHistory` ويُزامن وسم المقاس.
- صناديق الوسائط الناقصة كانت تفقد معرّف الوسيط عند الاستيراد الخفيف؛ أُعيد استخراجه من manifest.
- فحص نطاق Service Worker كان يقارن URL كامل بمسار فقط فيلغي تسجيلاً سليماً؛ صار مقارنة المسار.
- حذف كاش Service Worker كان يمسح كاش مواقع أخرى على نفس النطاق؛ صار محدوداً بكاشات التطبيق.
- رفض/تنقية SVG: سكربت/معالجات/روابط خارجية/مسارات ZIP خطرة تُرفض أو تُمنع قبل إنشاء مشروع.
- فشل حفظ IndexedDB كان قد يظهر كخطأ عام؛ صار تمييز QuotaExceeded وحفظ المشروع القديم.

### ملاحظة
لا يوجد نشر/دمج في `main` قبل مراجعة مركز التنسيق والمالك. V4.2 لم تبدأ.
## [Unreleased] — V5.0 White-Label Foundation

### أضيف
- `white-label/instances/badran-tech.json` و`example-institute.json` وإعدادات قوالب/namespace/cache.
- `studio/js/white-label.js` لقراءة الإعدادات وتطبيق الهوية/الكتالوج وقت التشغيل.
- `studio/js/storage.js` namespace لـIndexedDB/OPFS مع الحفاظ على `default` للنسخة الحالية.
- `studio/sw.js`/cache names و`studio/js/app.js` تسجيل إصدار SW من الإعدادات.
- `tools/build-white-label.py` لبناء نسخ مستقلة من محرك مشترك، مع manifest/أيقونات/engine-manifest/إشعار وroot redirect.
- `ARCHITECTURE.md`، `white-label/README.md`، `white-label/RIGHTS.md`.
- `tests/run-white-label.js` + `tests/results/WHITE-LABEL.json` (5/5).

### إصلاح/تغيير
- التخزين الافتراضي في `/studio/` بقي `mediapack-studio`/OPFS جذر للحفاظ على بيانات V4.1؛ نسخ البناء تستخدم namespace خاص.
- `catalogStatus` الآن يعرض الأعداد الفعلية بعد التصفية.
- `identity.js` يستقبل هوية البرنامج من إعدادات النشر، مع إبقاء هويات المؤسسات منفصلة.
- البناء يمنع تكرار slug/namespace/cacheName/cachePrefix، ويحسب engineSha256/buildId.

### ملاحظة
لا نشر/دمج في `main` قبل مراجعة مركز التنسيق والمالك. V4.2 لم تبدأ. ترحيل بيانات `/studio/` القديمة إلى namespace جديد يحتاج تصدير/استيراد أو أداة لاحقة.
## [Unreleased] — V4.1.1 — Hardening: isolation, offline, updates, filtered catalogs

### أضيف
- `tests/run-v411.js` + `tests/results/V4.1.1.json` (8/8): فحص بناء/فصل كتالوج، offline بين ثلاثة تطبيقات، فقدان/تلف إعدادات، تحديث/إعادة تشغيل، تعارض أسماء، استيراد مشروع قديم.
- snapshot إعدادات محفوظ per-path في `localStorage` + `strictConfig` + سجل per-origin لتعارض slug/namespace/cache؛ حجب التشغيل بدل افتتاح `default` عند فقدان/تلف بدون snapshot.
- precache لـ`preview.jpg` وخطوط Cairo، و`parentAssets` للبناء لملفات الكتالوج في الجذر الأب؛ بادرة كاش افتراضية خاصة `media-studio-os-default-` لعدم حذف كاش المؤسسات.
- بناء يفصل السجلات/الأصول/extra في `parts.json`/`pack/` ويكتب `catalog-manifest.json`، بدل نسخ الكتالوج الكامل لكل نسخة.
- إصلاح `catalog.js` ليدعم كتالوجات فرعية دون رفض 60/21 وقت التحميل (التحقق الكامل يبقى في V4.1).

### إصلاح/تغيير
- إصلاح `storage.js` إنشاء متجر `meta`/فهرس `projectId` مرة واحدة بشكل صحيح.
- إصلاح تطبيق `#boot` في مسار الحجب/الاستعادة، وتحسين إعداد التوست.
- `white-label.config.json` الافتراضي: بادرة كاش خاصة + `strictConfig: true` + إصدار SW جديد.
- إصلاح تقسيم أجزاء الكتالوج في البناء (عدم قطع base64 بحيث تُبنى الـparts بشكل صحيح).

## [Unreleased] — V4.2 — Editor interaction foundation

### أضيف
- تحديد متعدد بـShift (توسيع/إضافة) ووضع «تحديد متعدد» بالضغط/اللمس، مع إصلاح تحديد العناصر المقرّأة من DOM.
- تجميع/فك تجميع، قفل/إلغاء قفل، نسخ الكل/حذف الكل، ومفاتيح Ctrl/A/D/G وسهام السحب.
- محاذاة/توزيع متعددون على المحاور، مع إصلاح حساب الإحداثيات الجذرية.
- مساطر ظاهرة، والتقاط أثناء السحب إلى شبكة 20px والمركز، وأزرار تفعيل/تعطيل.
- نافذة إصدارات محلية: حفظ/استعادة/حذف (حد أقصى 20) مع تراجع.
- اختبارات V4.2: 9/9 بما فيها Snap، الإصدارات، واللمس (emulation).

### إصلاح
- `pruneSelection` يزيل العناصر المختارة المحذوفة/المستبدلة من `multi`.
- Shift-click يضيف/يوسّع التحديد بدل التبادل؛ يحل إعادة التحديد بعد Undo.
- اختبار المحاذاة يستخدم إحداثيات الشاشة النسبية SVG بدل `getBBox` المحلي.

## [Unreleased] — V4.3 — Shell / design system foundation

### أضيف
- وصول ثلاثي light/dark/system مع حفظ وتطبيق قبل التحميل، ومتغيرات CSS للداكن.
- قائمة سياقية للكانڤاس (نسخ/حذف/تجميع/فك/محاذاة) واختيار العنصر بالضغط يمين.
- نافذة اختصارات ونافذة تشخيص تقني منفصلة (وضع/شاشة/SW/تخزين تقديري).
- إزالة نصوص تقنية من الواجهة العادية وإصلاح overflow 22px على 390px.
- transition محترم لـ`prefers-reduced-motion`، وتحقق Cairo/RTL.
- اختبارات V4.3 6/6.

### ملاحظة
- أساس Shell/Design System، ليس شريحة موحّدة لكل مكوّنات الاستوديوهات؛ التباين الشامل/الأجهزة الحقيقية باقي.
- V4.4 (استوديو الصور/الوسائط) لم يبدأ.

## [Unreleased] — V4.3.1 — Hardening

### أضيف
- متجر IndexedDB `versions` (DB v2) وواجهات حفظ/استعادة/حذف إصدارات لكل مشروع.
- إصلاح سجل المشروع لتضمين `file`/`storage` بعد كتابة OPFS، ليُسترجع الوسيط بعد reload.
- حجب التشغيل عند فقد/تلف الإعدادات بدون snapshot، واستعادة snapshot على نفس namespace.
- تحقق بادرات كاش SW المستقلة + `tests/run-v431.js` 11/11 + `.github/workflows/test.yml`.
- إصلاح تكرار ids الوسائط قبل كتابة المفاتيح، ورفض size-only بلا SHA-256، وإعادة قراءة إعدادات SW بعد restart بدل متغير عقلي؛ V4.1.1 ينتظر تفعيل SW/الكاش قبل restart.
- إغلاق نافذة الإصدارات عند تغيير المشروع.

### ملاحظة
- CI مضاف، ويجب تأكيده على GitHub؛ الاختبارات محلية 11/11.
- V4.4 (استوديو الصور/الوسائط) لم يبدأ.


## [Unreleased] — V4.4 — Image studio hardening

### أضيف
- إصلاح حساب الحشو/عرض الإطار في `compose`، ودمج الصور بخلايا متساوية تحافظ على النسب.
- `buildBatch` يطبق الإعدادات الحالية كاملة، و`buildExport/buildBatch` للاختبار.
- رفض صور غير صالحة/كبيرة، وحدود 200 صورة/12000px/120MP.
- `tests/run-v44.js` 5/5 و`test:v44` في CI.

### ملاحظة
- مكتبة الصور جلسة/ذاكرة المتصفح؛ لا سجل OPFS منفصل لها.
- V4.5 (الفيديو) لم يبدأ.


## [Unreleased] — V4.5 — Video studio hardening

### أضيف
- تحميل/تحقق من الفيديو (metadata/error/timeout) ورفض الملفات غير الصالحة.
- `canExport/readTimeline` لحماية التصدير/المعاينة ورفض القص الصفر/الحد الأقصى.
- `targetSize` لا يكبّر، و`bitrate` حسب الجودة.
- `tests/run-v45.js` 4/4 و`test:v45` في CI.

### ملاحظة
- التصدير الكامل عبر MediaRecorder يحتاج اختبار جهاز/بيئة؛ الاختبارات تحمي الوقائع الحرجة.
- V4.6 (الطباعة/إدارة القوالب) لم يبدأ.

## [Unreleased] — V4.6 — Print studio hardening

### أضيف
- هروب HTML كامل للعنوان/الجهة/النص/التوقيعات.
- تطبيع الهوامش/الصفوف/الأعمدة/المقاس وحفظ/استعادة محلي.
- `tests/run-v46.js` 4/4 و`test:v46` في CI.

### ملاحظة
- PDF عبر طباعة المتصفح؛ القوالب الجاهزة/سحب وإفلات باقي.
- V4.7 (المشاريع/النسخ) لم يبدأ.

## [Unreleased] — V4.7 — Project management/copy

### أضيف
- `copyProject/renameProject` مع نسخ وسائط/إصدارات ومعرّف جديد.
- إصلاح تصادم `saveProject` بين storage/editor بإعادة تسمية الدالة الداخلية.
- بحث/فلتر/ترتيب مشاريع وأزرار نسخ/تسمية في واجهة التخزين.
- `tests/run-v47.js` 5/5 و`test:v47` في CI.

### ملاحظة
- المجلدات/الوسوم باقي؛ النسخ تنقل الإصدارات بدون سجل نسخ داخل الأصل.
- V4.8 (White-Label) لم يبدأ.

## [Unreleased] — V4.8 — White-Label validation/registry

### أضيف
- `tools/validate-white-label.py`: تحقق من slug/namespace/cache/cachePrefix/assets/حقوق وتكرارات.
- البناء يكتب `white-label/registry.json` متسقاً مع `dist/white-label-manifest.json`.
- `tests/run-v48.js` 5/5 و`test:v48` في CI + خطوة validate بعد البناء.

### ملاحظة
- لا واجهة إدارة White-Label متصفح كاملة؛ الإدارة CLI/registry/manifest.
- V4.9 (Professional features) لم يبدأ.

## [Unreleased] — V4.9 — Professional batch export

### أضيف
- `exportProjectsBatch(ids, {download})`: ZIP/SVG مع manifest وتضمين وسائط، حد 100 مشاريع، رفض ملفات/مشاريع غير صالحة.
- زر `#batchExport` في شريط المحرر وتسجيل `MediaPackEditor.exportProjectsBatch`.
- إصلاح `enterProject` لاستخدام `active`/`open` وتكامل شريط المفاتيح (Undo/Redo/Group/Delete).
- `tests/run-v49.js` 4/4 و`test:v49` في CI.

### ملاحظة
- التصدير الدفعة SVG فقط واختيار جزئي عبر البرمجة في هذه المرحلة.
- V5.0 لم يبدأ.

## [Unreleased] — V5.0 — Professional PNG batch export

### أضيف
- `exportProjectsBatch` يدعم `format: 'png'` مع تحويل SVG/الوسائط عبر canvas، وتضمين الوسائط، و`maxDimension` لتقليل الأبعاد، وmanifest بالأبعاد/الحجم.
- اختيار `#batchFormat` (SVG/PNG) في الواجهة وتمرير الصيغة للتنزيل.
- `tests/run-v50.js` 9/9 و`test:v50` في CI.

### ملاحظة
- التصدير الدفعة SVG/PNG حالياً؛ إدارة ملفات الإخراج/النسخ الاحتياطي باقي.
- V5.0 هنا نسخة Professional للدفعة، لا نسخة إنتاجية نهائية.

---

## [Unreleased] — V5.0 RC Hardening: CI/evidence/preview/rollback

### أضيف
- `tests/run-all.sh` يشغّل الـ13 suites ويكتب `tests/results/SUMMARY.json` مع استمرار التنفيذ عند الفشل.
- `.github/workflows/test.yml` يرفع `tests/results` كArtifact دائمًا ويضيف Job Summary؛ `.github/workflows/preview.yml` يبني preview معزولاً بلا deploy.
- اختبارات V4.1.1 8/8 (عزل SW، ترقية/استيراد media/version)، V4.5 5/5 (فيديو كامل)، V4.6 5/5 (print A4 landscape)، V5.0 9/9 (PNG pixels/تعارض أسماء ZIP/تزامن autosave/أداء).
- `docs/ROLLBACK.md` و`preview/README.md` و`preview/manifest.json`.
- استرجاع OPFS بلا `file`/`storage` عبر `recoverProjectOpfsMedia` (مطابقة دقيقة/حجم+SHA-256، بدون حذف/guess).
- رفض White-Label الفارغ/الناقص حتى JSON صالح عبر `validateConfigObject`/`blockConfig`، مع حفظ `rights.notice` في snapshots.
- SW: `readConfig` يُرجع `ok=false` عند إعدادات ناقصة و`activate` لا ينفذ أي `caches.delete`؛ اختبار كاشين بادرتين على `{}`.
- `tests/run-all.sh`: تنظيف نتائج CI ورفض stale/missing محليًا؛ `npm audit` بعد تحديث Playwright إلى 1.55.1 (0 high).
- `tools/build-white-label.py`: رفض builder لنقص `engine.version/colors.font/rights.developer/rights.notice` وبادرة cachePrefix غير منتهية بـ`-`.

### النتيجة
- محليًا: **13/13 suites و86/86 اختبارًا** (`tests/results/SUMMARY.json`).
- CI على commit `a0f24cc`: run `50608093479` success، artifact `v5-rc-test-results-50608093479` (ID 17359121938) بنتيجة 13/13 suites و86/86 و`ok=true` بلا stale؛ `npm audit` 0 high. Preview `50608093436` success بلا deploy.
- لا دمج/نشر قبل اعتماد مركز التنسيق؛ `main`/Pages لم يتغيرا.
