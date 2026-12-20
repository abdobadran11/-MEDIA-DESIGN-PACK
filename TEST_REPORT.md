# TEST REPORT — MEDIAPACK V4

التاريخ: 2026-12-18
البيئة: Linux/kali، Chromium headless via Playwright، Node 24، Python 3/PIL، ffmpeg/ffprobe.
الموقع: `http://127.0.0.1:8765/studio/index.html` (خدمة محلية بسيطة).
الفرع: `develop/v4-local-studio` — غير مدمج/منشور.

> مخرجات الاختبارات المؤقتة كانت في `/tmp/pwtest/out` ولم تُرفع إلى المستودع؛ الرقم أدناه هو النتيجة المرصودة.

## نتيجة المراقبة

| النطاق | الاختبار | النتيجة | الدليل |
|---|---|---|---|
| التحميل | فتح التطبيق والكتالوج | نجح | 81 عنصراً: 60 قالباً + 21 إطاراً في 7 أقسام |
| الكتالوج | البحث/التصنيف/العدد | نجح | عدّاد `عرض 81 من 81` وتبديل الأقسام |
| المحرر | فتح قالب وقياس الطبقات | نجح | 27 طبقة قالب |
| المحرر | إضافة نص/تراجع/إعادة | نجح | 27→28→27→28 |
| المحرر | SVG/PNG | نجح | ملف SVG صالح (viewBox 2480×3508، 9 أبناء) وPNG |
| الحفظ | تعديل نص + حفظ + إعادة تحميل + فتح | نجح | النص المخصص موجود بعد الفتح |
| mediapack | تصدير/استيراد كامل (2 وسائط) | نجح | 2 وسائط، 4 صور، 0 صناديق، مراجع `media:` سليمة |
| mediapack | استيراد خفيف | نجح | 0 وسائط، 2 صور بيانات، 2 صناديق ناقصة، تحذير صحيح |
| mediapack | تلف بصمة/حجم | نجح | رفض: «تعذر التحقق من البصمة» |
| mediapack | سكربت داخل SVG | نجح | رفض: «أمان الحزمة» |
| mediapack | مسار `../` في manifest | نجح | رفض: «مسار وسط غير آمن» |
| التخزين | IndexedDB/OPFS والاستهلاك | نجح | OPFS متاح في Chromium، حفظ/استكمال يعملان |
| PWA/offline | تعطيل الشبكة وإعادة التحميل | نجح | 81 عنصراً والاستوديو يعملان بدون إنترنت |
| PWA | تحديث الكاش بعد تعديلات الكود | نجاح | نسخة كاش جديدة ونتيجته على الاستيراد الخفيف |
| الصور | دوران 90° | نجح | 900×600 → 600×900 |
| الصور | إطار + علامة مائية + تصدير | نجح | PNG 664×980 صالح/لا ألوان شاذة |
| الصور | دمج مجموعة | نجح | ZIP بثلاثة PNG صالحة (664×980، 900×600، 450×300) |
| الطباعة | PDF A4 أفقي | نجح | MediaBox 841.92×595.92، صف واحد |
| الطباعة | PDF A4 رأسي | نجح | MediaBox 595.92×841.92، صف واحد |
| الفيديو | استيراد وتصدير MP4 | نجح | 1280×720، H.264 + Opus، ~2.95 ثانية |
| الهوية | تصدير/استيراد identity.json | نجح | شعار مضمن (16158 محرفاً) وعرض في المعاينة بعد الاستيراد |

## ملاحظات

- الفيديو: MediaRecorder يختار MP4 عند دعم المتصفح؛ صوت MP4 في هذه البيئة Opus (مدعوم في Chromium/ffmpeg، وقد يحتاج تحويلاً في مشغلات أخرى).
- PDF يُنتج عبر خط طباعة المتصفح (Save as PDF) لا مولّد PDF داخلي.
- الاختبارات على Chromium desktop/محلي؛ اختبار iOS/Safari وتجارب الهاتف الحقيقية باقية.
- لا توجد نتائج فاشلة غير موثقة في هذا التقرير؛ أي فشل ظهر (مثل أزرار النقل/OPFS) أدّى إلى إصلاح وإعادة اختبار.
## V4.1 — اختبارات الاستقرار/الأمان/الهوية (نتائج فعليّة)

التاريخ: 2026-12-18
البيئة: Linux/kali، Chromium headless via Playwright 1.55، Node 24، Python 3/PIL.
الخدمة: `python3 -m http.server 8765` من جذر المستودع، والتطبيق `http://127.0.0.1:8765/studio/index.html`.
الفرع: `develop/v4-local-studio` — غير مدمج/منشور.
الأمر: `NODE_PATH=... node tests/run-v41.js` (أو `npm test` بعد تثبيت Playwright في `tests/`).
النتيجة: **9/9 passed** — `V41_ALL_PASS`. النتائج الآلية: `tests/results/V4.1.json`.

| # | الاختبار | النتيجة | الدليل/الإجراء |
|---|---|---|---|
| 1 | العلامة + هويات متعددة + تبديل + استيراد لا يطابق | نجح | manifest/UI `MEDIA STUDIO OS`/`BADRAN TECH`؛ هوية برنامج ثابتة منفصلة؛ إنشاء/حفظ/تحميل/تبديل/استيراد نسخة (3 هويات) |
| 2 | وسم المقاس + استعادة الأصل + تراجع/إعادة | نجح | 2480×3508 → 1080×1350 → reset (2480×3508)؛ undo يعيد 1080 وredo 2480؛ زر التراجع لا يبقى معطّلاً |
| 3 | استيراد مشروع بمعرف موجود | نجح | المشروع القديم بلا تغيير، ونسخة جديدة بمعرف `_imp_...` واسم «(استيراد)» |
| 4 | استيراد خفيف + ربط الوسائط الناقصة | نجح | صندوق واحد بمعرّف/ملف صحيح؛ ربط الملف يعيد `media:<id>`، يُزيل الصندوق، ويحفظ المشروع |
| 5 | فشل الحفظ + تحذير الامتلاء | نجح | حفظ فاشل يبقي النص القديم ولا يكتب الجديد، و`#saveStatus` «مساحة التخزين ممتلئة»؛ تحذير 95% ظهور |
| 6 | عزل Service Worker/الكاش | نجح | التسجيل بالنطاق `/studio/`؛ كاش `other-app-cache` لبقى؛ كاش التطبيق `media-studio-os-v4.1` موجود |
| 7 | مسار ZIP الخطير `../` | نجح | رفض دون إنشاء مشروع؛ رسالة مسار غير آمن |
| 8 | سكربت/رابط خارجي في SVG | نجح | رفض الحزمة «أمان الحزمة: document.svg يحتوي على سكربت...» دون تنفيذ أو استبدال المشروع |
| 9 | حدود التصدير/الاستيراد + zip bomb + حد الفك | نجح | تصدير 201 وسائط مرفوض؛ manifest بتلف 400MB مرفوض «حجم الوسائط المعلن»؛ zip bomb وحد فك 1KB/10MB مرفوضان |

### ملاحظات V4.1
- فشل التخزين اختُبر عبر حقن فشل في وحدة الحفظ (`ST.saveProject` تفرض `QuotaExceededError`) وmock لقيمة `navigator.storage.estimate`؛ هذا يختبر مسار الواجهة/الحفظ/لا يتغيّر، لكنه لا يملأ قرص الجهاز فعلياً. اختبار القرص الحقيقي عبر CDP/`QuotaExceeded` يبقى إضافة اختيارية.
- عزل SW اختُبر بكاش مخصص لموقع آخر على نفس الأصل قبل تفعيل SW؛ الكاش الآخر بقي. لم تُختبر نسخة Safari/iOS PWA أو تثبيت حقيقي.
- الاختبارات تستخدم قالباً أصلياً ومجرّد `tests/fixtures/photo.png` (900×600)، ولا تنقل بيانات مستخدمين أو ملفات/projects حقيقية.
- V4.2 (السحب/التحديد المتعدد/التجميع/المساطر/سجل الإصدارات/اللمس) لم يبدأ لأن V4.1 لم تُعتمد بعد.
- إعادة تحقق PWA/offline: V4.1.1 أعد الاختبار في Chromium headless ونجح offline reload مع controller صحيح للنسخ/التطبيق الافتراضي؛ تبقى اختبارات التثبيت/Safari/iOS/جهاز حقيقي.

## V5.0 — White-Label Foundation (نتائج فعليّة)

التاريخ: 2026-12-18
البيئة: Linux/kali، Chromium headless via Playwright 1.55، Node 24، Python 3/Pillow.
الخدمة: خادم محلي مؤقت على جذر المستودع يخدم `dist/`.
الأمر: `NODE_PATH=... node tests/run-white-label.js` (الاختبار يبني `dist/` تلقائياً).
النتيجة: **5/5 passed** — النتائج الآلية في `tests/results/WHITE-LABEL.json`.

| # | الاختبار | النتيجة | الدليل/الإجراء |
|---|---|---|---|
| 1 | بناء نسخ مستقلة بهاش محرك واحد | نجح | بناة `badran-tech` و`example-institute`، `engineSha256` واحد، `buildId` مختلف، manifest/أيقونات/إشعار/root redirect موجودان |
| 2 | Badran: كتالوج كامل + namespace/cache/SW خاصان | نجح | 81 عنصراً، DB `mediapack-studio-badran-tech`، OPFS `badran-tech`، كاش `media-studio-os-badran-v5`، scope `/dist/badran-tech/studio/` |
| 3 | Example: كتالوج مفلتر + namespace/cache/SW منفصلان | نجح | 4 قوالب، DB/OPFS `example-institute`، كاش `media-studio-os-example-v5`، scope منفصل، شعار/اسم/Manifest مختلفان |
| 4 | عزل المشاريع/OPFS بين تطبيقين على نفس الأصل | نجح | كل تطبيق يرى مشروعه فقط؛ مرجع IndexedDB/OPFS متبادل مرفوض؛ sentinel في OPFS لا يظهر للطرف الآخر |
| 5 | تغيير ملف الإعدادات دون تغيير المحرك | نجح | نسخة/كتالوج معدّلان عند إعادة التحميل، و`engineSha256` بلا تغيير |

### ملاحظات V5.0
- البناء ينسخ `studio/` دون تعديل ويحسب `engineSha256` من `index.html`/`css`/`js`/`sw.js`/الخطوط؛ الإعدادات والأيقونات/Manifest ليست محركاً.
- `dist/` مُولَّد وغير مُتتبَّع (`.gitignore`)؛ `python3 tools/build-white-label.py` يبنيه ويكتب `dist/white-label-manifest.json`.
- الاختبار يستخدم مجرّدات/أسماء مشاريع تجريبية، ولا يرفع بيانات مستخدمين.
- V4.1.1 أعد controller/offline في Chromium headless بعد إعادة التحميل؛ التثبيت الحقيقي/Safari/iOS/جهاز باقي.
- Safari/iOS/تثبيت/لمس حقيقي وامتلاء قرص فعلي باقيان؛ ترحيل بيانات `/studio/` القديمة (namespace `default`) إلى namespace جديد يحتاج تصدير/استيراد أو أداة لاحقة.
---

## V4.2 — Editor interaction foundation (9/9)

التاريخ: 2026-12-18
البيئة: Chromium 150 headless via Playwright 1.55، Node 24.
الاختبار: `NODE_PATH=/tmp/pwtest/node_modules node tests/run-v42.js`
النتيجة: **9/9 passed** — `tests/results/V4.2.json`.
الالتزام: دفعة V4.2 على `develop/v4-local-studio` (يُحدَّث بعد الاختبار النهائي).

### ما تم تنفيذه فعلياً
- تحديد متعدد بـShift يُضيف دون إزالة، وتحديد متعدد بالوضع التفاعلي يُضيف/يُزيل، مع تفعيل الوضع وتفريغ التحديد عند بدءه.
- إصلاح `pruneSelection` بحيث يُحذف العناصر المختارة القديمة من DOM ولا تبقى في `multi` (كان يسبب 4 عناصر بدل 3).
- تجميع/فك تجميع، قفل/إلغاء قفل، نسخ الكل، حذف الكل، نسخ/حذف فردي يعملان على التحديد المتعدد.
- محاذاة (يسار/وسط/يمين/أعلى/منتصف/أسفل) وتوزيع متساوٍ بالمحاور، مع إصلاح حساب الإحداثيات ليعمل على الإحداثيات الجذرية.
- سحب/إفلات عبر Pointer Events، ومساطر، والتقاط إلى شبكة 20px والمركز عند السحب.
- إصدارات محلية: حفظ لقطة، استعادة، حذف، حد أقصى 20، مع تراجع متاح.
- دعم اللمس: taps لتعديل التحديد المتعدد، وسحب/تحريك عبر Pointer Events (تغطية اختبارية emulation، لا جهاز حقيقي).
- Keyboard: Ctrl+A/D/G، Ctrl+Shift+G، Esc، أسهم (1/10 مع Shift).
- اختبارات أُضيفت: نسخ الإصدارات/الاستعادة، Snap أثناء السحب، والتحديد المتعدد باللمس.

### تصحيحات مهمة في الاختبارات (ليست إخفاء أعطال)
- مقارنة المحاذاة كانت تستخدم `getBBox()` المحلي لا إحداثيات الجذر؛ تغيّرت إلى `getBoundingClientRect()` نسب SVG بعد التأكد أن التحويل الجذري يحقق المحاذاة.
- تعبير الاختبار النهائي كان يتوقع «1 عنصر» بينما اسم العنصر «عنصر 1»؛ عدّل ليتحقق من العنصر المحدد واحد.
- تسلسل إعادة التحديد بعد Undo كان يُزيل عنصراً مستنداً إلى Shift-click التبادلي؛ تغيّر سلوك Shift إلى إضافة/توسيع التحديد، وهو سلوك أبسط للاستخدام.
- لا يوجد اختبار يُخفّي فشلاً: الاختبارات السابقة كانت 3/6 بسبب مشاكل حقيقية في التحديد/الإصدارات/الـsnap، وأعادت 9/9 بعد الإصلاحات.

---

## V4.3 — Shell / design system foundation (6/6)

التاريخ: 2026-12-18
الاختبار: `NODE_PATH=/tmp/pwtest/node_modules node tests/run-v43.js`
النتيجة: **6/6 passed** — `tests/results/V4.3.json`.
الالتزام: دفعة V4.3 على `develop/v4-local-studio`.

### ما تم تنفيذه
- نظام وصول ثلاثي للوضع: light/dark/system، مع حفظ في `localStorage` وتطبيق قبل التحميل لمنع وميض الوضع الفاتح، وتحديث زر الوضع.
- CSS variables للوضع الداكن، وtransition محترم لـ`prefers-reduced-motion` (duration شبه صفر)، وCairo/RTL مُتحقق منهما.
- قائمة سياقية على الكانڤاس: نسخ/حذف/تجميع/فك تجميع/محاذاة وسط، وتُختار العنصر بالضغط يمين قبل التنفيذ.
- نافذة اختصارات ومزامنة مع السلوك الفعلي، ونافذة تشخيص تقني منفصلة تعرض الوضع/الشاشة/Service Worker/التخزين التقريبي.
- إزالة نصوص تقنية مباشرة من واجهة المستخدم العادية (IndexedDB/OPFS/cache/namespace) واستبدالها بلغة مستخدم، مع بقاء التفاصيل في التشخيص.
- إصلاح overflow أفقي 22px على شاشة 390px عبر مرونة شريط الحالة.
- اختبارات: theme persistence/reload، shortcuts/diagnostics، context menu duplicate، responsive 390px، reduced motion/Cairo/RTL، dark contrast.

### القيود
- هذه أساس Shell/Design System لا كامل Design System: لم تُعتمد شريحة موحّدة لكل مكوّنات الصور/الفيديو/الطباعة بعد.
- الوضع الداكن مُختبر على الأسطح الرئيسية؛ فحص تباين شامل لكل الحالات/المكونات باقٍ.
- اللمس/الأجهزة الحقيقية/التثبيت PWA باقيان.
- V4.4 لم يبدأ.
---

## V4.1.1 — Hardening: isolation, offline, updates, filtered catalogs (نتائج فعليّة)

التاريخ: 2026-12-18
البيئة: Linux/kali، Chromium 150 headless via Playwright 1.55، Node 24، Python 3/Pillow.
الخدمة: `python3 -m http.server 8765` من جذر المستودع؛ التطبيقات `dist/<slug>/studio/index.html` و`/studio/index.html`.
الفرع: `develop/v4-local-studio` — غير مدمج/منشور.
الأمر: `NODE_PATH=/tmp/pwtest/node_modules node tests/run-v411.js` (الاختبار يبني `dist/` أولاً).
النتيجة: **6/6 passed** — النتائج الآلية في `tests/results/V4.1.1.json`.
الإصدارات المرجعية بعد التغييرات: V4.1 **9/9**، White-Label **5/5**، V4.1.1 **8/8**.

| # | الاختبار | النتيجة | الدليل/الإجراء |
|---|---|---|---|
| 1 | بناء: كتالوج/أصول/extra مفصولان ومحرك مشترك | نجح | Badran 81 سجلاً/4 أصول/extra ترخيص؛ Example 4 سجلات وأصول `__ASSET_0/1__` فقط، بلا `__ASSET_2/3__` ولا أصول institution أخرى؛ `engineSha256` واحد؛ configs `strictConfig/parentAssets` |
| 2 | offline reload + عزل كاش/SW بين ثلاثة تطبيقات | نجح | Badran/Example/default: controller صحيح بعد reload، 81/4/81 عناصر، أسماء كاش منفصلة، عيّنة `media-studio-os-v4.1` للافتراضي |
| 3 | فقدان/تلف ملف الإعدادات + عدم وجود snapshot | نجح | restore من snapshot per-path وبنفس namespace/مشروع؛ عند غياب snapshot يُblock قبل التخزين ولا يفتح `default` |
| 4 | تحديث engine/build + إعادة تشغيل المتصفح | نجح | نسخة تحديث بتعديل `util.js`/tagline/SW version تعرض marker وتحافظ على المشروع؛ persistent profile يفتح بعد close ويجد المشروع |
| 5 | تعارض namespace/cache على نفس الأصل | نجح | نسخة بنفس namespace/cache slug مختلفة تُblock برسالة تعارض قبل فتح التخزين |
| 6 | استيراد مشروع قديم بين بنى | نجح | export من Badran ثم import إلى Example، يظهر في قائمة Example دون تقليد بيانات Badran |

### ملاحظات V4.1.1
- **offline:** نجح في Chromium headless بعد إعادة التحميل مع `controller`؛ لم يُعد ذلك إثبات PWA/تثبيت حقيقي أو Safari/iOS/جهاز. ما زال يلزم GitHub Pages/جهاز.
- **snapshot/config:** النسخة المحفوظة في `localStorage` per-path حل استعادة/حجب،ليس تشفيراً أو حاجزاً أمنياً؛ العزل المؤسسي الحقيقي يحتاج origins مستقلة. السجل per-origin يمنع تعارض الأسماء على نفس الأصل لكنه ليس بديلاً.
- **البناء:** الكتالوج الآن يُفلتر على مستوى الملفات (سجلات/أصول/extra) وليس مجرد إخفاء وقت التشغيل؛ `extra` مختزل إلى ترخيص الخطوط لأن runtime لا يقرأه. إذا احتجت لاحقاً `extra` لاستخدامه، وسّع قائمة السماح في `tools/build-white-label.py`.
- **default app:** بادرة كاش `/studio/` تغيّرت إلى `media-studio-os-default-` حتى لا يحذف SW الافتراضي كاش نسخ مؤسسية على نفس الأصل؛ اسم الكاش بقي `media-studio-os-v4.1`. بيانات التخزين لم تتغير.
- **offline assets:** أُضيف `preview.jpg` وخطوط Cairo إلى precache، و`parentAssets` للبناء لملفات `parts.json/pack/preview.jpg` في الجذر الأب. `/studio/` يعتمد مسار الكتالوج الجذري المسموح.
- **V4.1/V5.0:** أُعيدتا 9/9 و5/5 بعد التغييرات؛ التغيير لا يطمس سلوك V4.1 ولا يستبدل namespace `default`.
- **قيود باقية:** ترحيل بيانات `/studio/` القديمة إلى namespace جديد غير آلي (تصدير/استيراد أو أداة لاحقة)؛ امتلاء قرص فعلي محاكاة فقط؛ Safari/iOS/تثبيت/لمس/أجهزة حقيقية؛ النشر/الدمج بقرار المالك.
- V4.2 لم يبدأ.

---

## V4.3.1 — Hardening: OPFS recovery, strict White-Label, SW cache safety, CI (11/11)

التاريخ: 2026-12-20
الاختبار: `NODE_PATH=tests/node_modules node tests/run-v431.js`
النتيجة: **11/11 passed** — `tests/results/V4.3.1.json`.
الالتزام: دفعة V4.3.1/V5.0 RC hardening على `develop/v4-local-studio`.

### ما تم تنفيذه
- **OPFS restore:** إصلاح `saveProject` بحيث يُخزَّن `media.file`/`media.storage` في سجل المشروع بعد الكتابة إلى OPFS؛ سابقاً كانت البيانات تُكتب لكن السجل كان يفتقدها، فلا يمكن استرجاع الوسيط بعد إعادة التحميل. إضافة `recoverProjectOpfsMedia` تعيد ربط وسائط OPFS الموجودة عندما فقد سجل المشروع/الوسيط `file`/`storage`، مع قبول المطابقة الدقيقة للاسم/الامتداد أو الحجم/SHA-256، وعدم تسريب ملف orphan إلى مشروع آخر. اختبار يمسح `file`/`storage` من سجل المشروع والوسيط ويبقى الملف في OPFS، ثم `loadProjectAssets` يعيد الربط ويحافظ على bytes.
- **White-Label صارم:** `validateConfigObject` يرفض JSON صالحًا ناقصًا/فارغًا (`slug`, `name`, `engine.version`, `colors.font/primary/accent`, `storage.namespace`, `serviceWorker.cacheName/cachePrefix`, `rights.developer/notice`) بدل تعميم القيم الافتراضية. عند الفشل بلا snapshot يظهر `status=missing/isBlocked=true` ولا يُفتح أي storage؛ مع snapshot صحيح تُستعادة النسخة المحفوظة. أضيف `ok` في `readConfig` الخاص بـSW وحراسة `activate` بحيث لا يُحذف أي كاش عند تعذر تحقق الإعدادات.
- **سجل الإصدارات لكل مشروع:** أُضيف متجر IndexedDB `versions` (DB v2) مع `saveProjectVersions/loadProjectVersions/deleteProjectVersions`؛ حفظ/استعادة/حذف الإصدار يكتب/يقرأ لمعرّف المشروع. إعادة فتح المشروع تُحمل السجلات، وفتح مشروع آخر لا يُظهر إصداراته. اختبار واجهة يحفظ إصداراً، يعدّل، يُعيد التحميل، يفتح المشروع، ويؤكد الظهور/العزل.
- **عزل الإعدادات:** عند فقد/تلف `white-label.config.json` بدون snapshot يبقى التطبيق على شاشة التشغيل ولا يفتح `mediapack-studio` أو namespace المؤسسة. مع snapshot صحيح للمسار نفسه تُستعادة الإعدادات/namespace (`badran-tech` → `mediapack-studio-badran-tech`).
- **حماية الكاش:** تحقق أن `sw.js` لكل نسخة يحذف فقط ضمن `ACTIVE_PREFIX`، وأن بادرات Badran/Example/default مختلفة ولا تشارك أسماء/بادرات.
- **CI:** أُضيف `.github/workflows/test.yml` يشغّل البناء وجميع Suites (V4.1، White-Label، V4.1.1، V4.2، V4.3، V4.3.1) على push/PR للفرع، بدون deploy.
- **أمن الكاش:** اختبار فعلي ينشئ كاشين (`media-studio-os-badran-v5` و`media-studio-os-example-v5`)، يُسجّل SW على إعدادات `{}` فارغة صالح JSON، ينتظر التفعيل، ويتحقق أن لا يُحذف أي منهما؛ يثبت أن الفشل لا يُحذف كاش مؤسسة أخرى.
- **CI ضد النتائج القديمة:** `tests/run-all.sh` يمسح نتائج JSON السابقة في بيئة CI قبل التشغيل، ويراجع محليًا أن كل نتيجة أُعيد كتابتها بعد بدء التشغيل (mtime/hash) أو يُعلَّم `stale` ويفشل؛ `SUMMARY.json` لا يمكن أن يوافق على نتيجة غير مُنشأة في هذه الجلسة.
- **Audit:** تحديث Playwright إلى 1.55.1 (إصلاح تنبيه high) وخطوة `npm audit --audit-level=high` في CI؛ الآن `found 0 vulnerabilities`.
- إغلاق نافذة الإصدارات عند فتح مشروع آخر (تحذير استقرار).
- **تكرار مفاتيح الوسائط:** `recoverProjectOpfsMedia` يدمج `media.id` المكرر قبل أي كتابة، ويستخدم `mediaKey(projectId, media.id)`، ويكتب سجل الوسيط بعد تعيين `file`/`storage` الفعلي؛ اختبار يكرر ids ويتحقق أن لم تُكتب أي مفتاح مكرر وأن سجل المشروع لا يحتوي تكرارًا.
- **SHA-256 إلزامي:** `findOpfsMediaFile` لا يقبل size-only عند غياب `sha256`، وعند وجود hash يجب أن يطابق الملف؛ اسم دقيق قديم لا يُقبل إلا إذا بقي ملف واحد مطابق hash، ويتحقق الاختبار من رفض ملف غير مطابق بحجم مشابه.
- **استقرار SW بعد restart:** `CONFIG_OK` متغير عقلي؛ بعد إعادة تشغيل المتصفح تُعاد قراءة `white-label.config.json` في أول fetch قبل أي خدمة من الكاش، وإذا كانت ناقصة/غير صالية يُرجع 503 دون الوصول إلى كاش افتراضي/مؤسسي. اختبار V4.1.1 “engine/build update and browser restart” ينتظر تفعيل SW وتحضير الكاش قبل إعادة التشغيل، فيمنع false Offline ويثبت إعادة القراءة.
- **تحضير الاختبار:** V4.1.1 ينتظر `navigator.serviceWorker.ready` و`cache.match('./index.html')` قبل إغلاق أول سياق، لتفادي حالة انتظار SW وOffline كاذب في الاختبار لا في التطبيق.

### القيود
- الإصدارات ما زالت 20 لقطة لكل مشروع، بدون نسخة/تصدير مستقل للسجل؛ يلزم قرار حول دعم الاستيراد/النسخ الاحتياطي.
- الاختبارات synthetic؛ OPFS/IndexedDB في Chromium headless، لا Safari/iOS/جهاز.
- CI مضاف كـworkflow لكن لم يُشغّل على GitHub في هذه الجلسة؛ يجب تأكيده في أول push/pull request.
- ترحيل بيانات `/studio/` القديمة/امتلاء القرص الفعلي/أجهزة حقيقية باقيان.
- V4.4 لم يبدأ.


---

## V4.4 — Image studio hardening (5/5)

التاريخ: 2026-12-18
الاختبار: `NODE_PATH=tests/node_modules node tests/run-v44.js`
النتيجة: **5/5 passed** — `tests/results/V4.4.json`.
الالتزام: دفعة V4.4 على `develop/v4-local-studio`.

### ما تم تنفيذه
- **دمج بأبعاد متفاوتة:** كان الدمج يستخدم أبعاد الصورة الأولى لكل الخلايا؛ صار شبكة بخلايا موحدة وتوسيط يحافظ على نسب كل صورة (تحقّق 200×120 + 120×200 → 472×248).
- **إطار/هامش سفلي:** كان `compose` يضاعف عرض الإطار في الارتفاع (`pad*2 + padB` حيث كلاهما يشمل العرض)؛ صار `H = work.height + pad + padB`، فالحد/البولارويد يتوازن ويحافظ على الحشو.
- **معالجة جماعية:** `buildBatch` يطبق الإعدادات الحالية كاملة (قص/تدوير/عكس/تحجيم/إطار/علامة مائية) عند تفعيل «تطبيق على الكل»، ويعرّف `buildExport/buildBatch` لاختبار النتائج دون تحميل.
- **صلاحية/حدود:** رفض الملفات غير الصالحة مع رسالة `تم تجاهل N`، وحدود 200 صورة، 12000px، 120MP قبل الوصول/الفك؛ لم يعد تحميل صورة معطوبة يُظهر صورة مكسورة.
- **تصدير/ ZIP:** اختبار دقة الأبعاد والصيغة والاسم والـ ZIP (2 إدخال، أسماء `image_001...`).
- **CI:** أُضيف `test:v44` إلى workflow.

### القيود
- مكتبة الصور في `image-studio` جلسة/ذاكرة المتصفح؛ لا يوجد سجل OPFS منفصل لها (مشاريع المحرر لديها استرجاع OPFS عبر V4.3.1).
- الاختبارات synthetic/Chromium؛ لا تحقق ألوان/ضوضاء/EXIF حقيقي أو أجهزة.
- V4.5 (الفيديو) لم يبدأ.


---

## V4.5 — Video studio hardening (4/4)

التاريخ: 2026-12-18
الاختبار: `NODE_PATH=tests/node_modules node tests/run-v45.js`
النتيجة: **4/4 passed** — `tests/results/V4.5.json`.
الالتزام: دفعة V4.5 على `develop/v4-local-studio`.

### ما تم تنفيذه
- **قراءة/تحقق:** `loadFile` ينتظر `loadedmetadata`/error بحد 8 ثوانٍ، ويرفض ملفات الفيديو المضلّلة/بلا أبعاد أو مدة؛ يمسح الـ object URL ويرجع الحالة للبداية.
- **حماية التصدير:** `canExport()` يشترط ملف/أبعاد/مدة و`MediaRecorder`؛ عرض/معاينة لا تُطلقان على فيديو غير جاهز.
- **قص محكم:** `readTimeline()` يقرأ/يحدّد `start/end` ضمن المدة ويرفض مدة قص ≤ 0.2 ثانية؛ التصدير/المعاينة تتوقف برسالة وبدون تنزيل.
- **حجم/بِتريت:** `targetSize()` لا يكبّر الفيديو (scale ≤ 1) ويعتمد على الجودة/التباين؛ `bitrate()` 8/4.5/2.2 ميغابايت حسب high/medium/low.
- **واجهة/اختبار:** 4/4 تشمل ملفاً غير صالح، فيديو صالح 1280×720 ومعاينة تنتهي، قص صفر يمنع التنزيل، وخريطة الجودة/الأبعاد/البِتريت.

### القيود
- التصدير الكامل عبر MediaRecorder لم يُختبر كـ E2E كامل في هذه الجلسة (نموذج/نزول غير حتمي على بعض البيئات)، لكن مسار التسجيل/الإنهاء/الخطأ موثّق والاختبارات تحمي الوقائع القابلة للاختبار.
- فيديو/صوت حقيقي وأجهزة iOS/Safari/Android غير مُختبرين؛ WebCodecs/MediaRecorder تختلف.
- الإطارات/الشعارات من مكتبة الملفات؛ لم يُضِب ترحيل/نسخ احتياطي للمكتبة.
- V4.6 (الطباعة/إدارة القوالب) لم يبدأ.

---

## V4.6 — Print studio hardening (4/4)

التاريخ: 2026-12-19
الاختبار: `NODE_PATH=tests/node_modules node tests/run-v46.js`
النتيجة: **4/4 passed** — `tests/results/V4.6.json`.

### ما تم تنفيذه
- **هروب HTML:** أُضيف `esc` للعنوان/الجهة/المرجع/التاريخ/النص/التوقيعات؛ حقول مثل `</title><script>` تُعرض مقروءة ولا تُنشئ عقد/script.
- **تطبيع القيم:** `normalize()` يحد الهامش 5–40، الصفوف 0–40، الأعمدة 0–12، مقاس A4، وطول الحقول؛ يُطبَّق عند التحديث/الحفظ.
- **حفظ محلي:** المستند يُحفظ/يُستعاد عبر `saveMeta` ويُتحقق منه بعد reload.
- **نافذة الطباعة:** تعرض المستند الحالي وتُغلق بالزر/الخارج، مع اختبار السحب/الإغلاق.
- **CI:** أُضيف `test:v46`.

### القيود
- PDF عبر «Print → Save as PDF» في المتصفح، لا مولّد PDF جانبي.
- القوالب الجاهزة/سحب وإفلات خارج نطاق هذه الدفعة؛ الكتالوج الحالي مصدر القوالب.
- Chromium headless فقط؛ طبعات/أجهزة حقيقية غير مُختبرين.
- V4.7 (المشاريع/النسخ) لم يبدأ.

---

## V4.7 — Project management/copy (5/5)

التاريخ: 2026-12-19
الاختبار: `NODE_PATH=tests/node_modules node tests/run-v47.js`
النتيجة: **5/5 passed** — `tests/results/V4.7.json`.

### ما تم تنفيذه
- **نسخ/تسمية:** أضيف `copyProject/renameProject` في storage؛ النسخة تأخذ id جديد، اسم ضمني `(نسخة)`، ووسائطها/إصداراتها منسوبة للمشروع الجديد دون المساس بالأصل.
- **إصلاح تصادم الدوال:** `storage.js` كان يستدعي `saveProject` الذي غلّفه `editor.js` بشكل عام، فالنسخ/التسمية لم تُحفظ؛ أُعيدت تسمية الدالة internal إلى `saveProjectRecord` وأُصدِر `saveProject` كـalias.
- **إدارة UI:** بحث بالاسم/القالب/الوسيط، فلتر بوسائط/بدون وسائط، ترتيب الأحدث/الاسم/الوسائط، وأزرار نسخ/تسمية/فتح/تصدير/حذف.
- **اختبارات:** نسخة معزولة وسائط+إصدارات، تسمية تُحفظ بعد reload، بحث، فلتر+ترتيب، وحذف نسخة يبقى الأصل.
- **CI:** `test:v47`.

### القيود
- المجلدات/الوسوم/المجموعات خارج هذه الدفعة؛ البحث/الفلتر/الترتيب مُدعمان.
- النسخة تنقل الإصدارات لكن لا تُنشئ سجل «نسخة» داخل المشروع الأصل.
- Chromium headless فقط؛ إدارة مشاريع على أجهزة/تخزين محدود يلزم فحص.
- V4.8 (White-Label) لم يبدأ.

---

## V4.8 — White-Label management/validation (5/5)

التاريخ: 2026-12-19
الاختبار: `NODE_PATH=tests/node_modules node tests/run-v48.js`
النتيجة: **5/5 passed** — `tests/results/V4.8.json`.

### ما تم تنفيذه
- **تحقق من الإعدادات:** `tools/validate-white-label.py` يفحص slug/namespace/cachePrefix/cacheName/ألوان/أصول/حقوق/الكترالوج، ويمنع التكرار أو الأصول المفقودة.
- **سجل البناء:** البناء يكتب `white-label/registry.json` متسقاً مع `dist/white-label-manifest.json` (slug/buildId/namespace/engine sha).
- **اختبار رفض الإعدادات:** نسخة بnamespace مكرر وprefix مكرر وأصالة مفقودة تُرفض بخطأ صريح.
- **عزل البناء:** manifest يضيف نشرين بnamespace/cache/prefix/buildId مختلفين وengine sha واحد، مع كتالوج 81/4.
- **CI:** خطوة validate بعد البناء + `test:v48`.

### القيود
- V4.8 لا يُنشئ واجهة إدارة متصفح كاملة؛ الإدارة حالياً CLI/registry/ manifest.
- النشر الإنتاجي/دمج main مسؤول مركز التنسيق/المالك؛ لم يُنشر.
- V4.9 (Professional features) لم يبدأ.

---

## V4.9 — Professional batch export (4/4)

التاريخ: 2026-12-19
الاختبار: `NODE_PATH=tests/node_modules node tests/run-v49.js`
النتيجة: **4/4 passed** — `tests/results/V4.9.json`.

### ما تم تنفيذه
- **تصدير دفعة ZIP/SVG:** زر `#batchExport` في شريط المحرر، واستدعاء `MediaPackEditor.exportProjectsBatch(ids, {download:false})` لاختبار الخدمة دون تنزيل.
- **عزل وحدات:** يقرأ المشاريع المحفوظة، ويحول وسائط `media:` إلى data URLs، ويكتب `manifest.json` مع المسارات والأبعاد/الحجم، ثم ZIP عبر `MediaPackZip.createZip`.
- **حدود أمان:** 100 مشروع كحد أقصى، رفض قائمة فارغة/مشروع غير موجود، مسارات أسماء معقّمة، وتعديل الأصول فقط داخل المعالجة دون حفظ.
- **إصلاح حركة المحرر:** `enterProject` كان يضيف `open` بدل `active`، فأصبح يضيف الاثنين؛ شريط المفاتيح كان يتحقق من `open` فقط، فأصبح يقبل `active` أو `open` — هذا صَحّح اختصارات Undo/Redo/Group/Delete بعد فتح مشروع.
- **اختبارات:** تضمين الوسائط/الmanifest، رفض مشروع غير موجود، عدم تعديل المصادر، وزر الواجهة وتنزيل ZIP.
- **CI:** `test:v49`.

### القيود
- التصدير الدفعة SVG فقط (لا PNG) في هذه المرحلة؛ تعدد الصيغ باقي.
- لا يوجد اختيار جزئي في الواجهة (يصدّر كل المحفوظات)؛ يمكن تمرير معرّفات للاستخدام البرمجي.
- V5.0 (Professional PNG batch export) مكتمل 5/5: PNG بتضمين الوسائط وحد أقصى للأبعاد، مع استمرار SVG والواجهة وعدم تعديل الأصول، عبر `tests/run-v50.js` و`test:v50`.

---

## V5.0 — Professional PNG batch export (9/9)

التاريخ: 2026-12-19
الاختبار: `NODE_PATH=tests/node_modules node tests/run-v50.js`
النتيجة: **9/9 passed** — `tests/results/V5.0.json`.

### ما تم تنفيذه
- **تصدير PNG دفعة:** `exportProjectsBatch` يدعم `format:'png'`؛ يحوّل SVG المحلول/الوسائط إلى canvas، ويكتب PNGs مع `manifest.json` بالأبعاد/الحجم/نوع الملف.
- **تحجيم آمن:** `maxDimension` (16–8192) يقلّب الأبعاد دون تكبير؛ يُفحص مقاس المشروع وسياق canvas.
- **الواجهة:** `#batchFormat` (SVG/PNG) يمرّر الصيغة إلى زر `#batchExport` وينزّل ZIP.
- **الرجوع/السلامة:** SVG يبقى افتراضياً؛ اختبار لا يعدّل المشاريع المصدر؛ رفض/حدود موجودة من V4.9.
- **اختبارات:** PNG صالح مع media/manifest، تحجيم 800×600→400×300، SVG regression، تنزيل واجهة ZIP يحتوي PNG، وعدم تعديل الأصول، بالإضافة إلى تحقق بكسلات PNG وتعارض أسماء المعاينة داخل ZIP وتصدير متزامن مع الحفظ التلقائي وميزانية أداء.
- **CI:** `test:v50`، و`tests/run-all.sh` يشغّل الـ13 suites مع جمع النتائج.

### القيود
- القيود: SVG/PNG للدفعة؛ إدارة ملفات الإخراج/النسخ الاحتياطي باقي.

---

## V5.0 RC Hardening — CI, evidence, preview and rollback

التاريخ: 2026-12-20
النتيجة المحلية النهائية: **13/13 suites و86/86 اختبارًا** — `tests/results/SUMMARY.json`.

### ما تم تنفيذه
- **CI:** `.github/workflows/test.yml` يشغّل `tests/run-all.sh` للـ13 suites، ويواصل تنفيذ الباقي عند أي فشل، ويرفع `tests/results/*.json` والسجلات كـArtifact عبر `actions/upload-artifact@v4` مع `if: always()`؛ وملخص job في GitHub Step Summary. أضافت خطوة `npm audit --audit-level=high` قبل التشغيل.
- **استرجاع OPFS:** `recoverProjectOpfsMedia` في `studio/js/storage.js` يعيد ربط الوسائط الموجودة في OPFS عندما فقد سجل المشروع/الوسيط `file`/`storage`، بال مطابقة الدقيقة أو حجم/SHA-256، دون حذف أو guessing. يختبر V4.3.1 مسح الحقول ثم `loadProjectAssets` والتحقق من النص/bytes.
- **رفض الإعدادات الناقصة:** `validateConfigObject` + `blockConfig` في `studio/js/white-label.js` يرفضان JSON صالحًا ناقصًا/فارغًا بدل استكمال defaults، ويحجب التخزين والواجهة بلا snapshot؛ يحافظ على استعادة snapshot الصحيح. `tools/build-white-label.py` يرفض أيضًا إعدادات builder ناقصة قبل إنشاء dist.
- **SW/cache:** `studio/sw.js` يحوّل الإعدادات غير الصالحة إلى `ok=false` ولا ينفذ أي `caches.delete` في `activate`؛ الاختبار ينشئ كاشين بادرات مختلفة ويحقق بقاءهما عند تفعيل SW على `{}`.
- **CI/النتائج:** `tests/run-all.sh` ينظف نتائج JSON في CI ويرفض النتائج القديمة محليًا عبر mtime/hash، ويكتب `stale`/missing؛ `npm audit` بعد تحديث Playwright إلى 1.55.1 يعيد 0 ثغرات high.
- **White-Label:** اختبار فشل `navigator.serviceWorker.register` يثبت أن التطبيق يعمل online داخل namespace الصحيح ويحافظ على عزل المشروع عن `default` بعد إعادة التحميل؛ واختبار ترقية/build قديم مع وسائط PNG صالحة وإصدارات، واستيراد `.mediapack` في build آخر مع بقاء الوسيط/الإصدار.
- **Migration:** ترقية build مع project/media/version، واستيراد حزمة كاملة في build آخر، ثم حفظ إصدار وإعادة تحميل والتحقق من بقائه.
- **PNG:** تحقق `getImageData` من بكسلات الخلفية/الشكل/الخارج، ومنع تضارب مسارات sanitized داخل ZIP مع `manifest.projects[].file` فريد، وتصدير دفعة أثناء جونز الحفظ التلقائي (بمواءمة `ST.saveProject`) دون فقدان التعديل.
- **فيديو/طباعة/أداء:** تصدير فيديو كامل 800ms وتحقق من playable metadata/dimensions؛ طباعة A4 landscape مع تمرير `window.print` فعلي؛ أداء boot/PNG batch مع تسجيل `V5.0-perf.json`.
- **Preview معزول:** `.github/workflows/preview.yml` يبني `preview/v5.0-rc` ويتحقق ويرفع artifact فقط، بلا deploy؛ `preview/README.md` يشرح منفصلية الأصل/الملف/الملف الشخصي.
- **خطة استرجاع:** `docs/ROLLBACK.md` يشير إلى `2ac7a8d` كخط أساس معروف، ويراعي تصدير البيانات قبل أي rollback، ولا يمس `main`/مسار Pages.

### دليل CI (commit a0f24cc)
- GitHub Actions: `https://github.com/abdobadran11/-MEDIA-DESIGN-PACK/actions/runs/50608093479` — **success** (All 13 suites، 6m58s).
- Artifact: `v5-rc-test-results-50608093479` (ID `17359121938`)؛ `SUMMARY.json` داخل الـartifact: commit `a0f24cc...`, `ok=true`, 13 suites، 86/86، لا `stale`.
- `npm audit --audit-level=high` في CI: `found 0 vulnerabilities`.
- Preview run: `https://github.com/abdobadran11/-MEDIA-DESIGN-PACK/actions/runs/50608093436` — success (no deploy).

### القيود
- GitHub CI وArtifact أعلاه؛ الـ86/86 محليًا عبر Chromium headless وبيانات اختبار اصطناعية.
- لا دمج/نشر قبل اعتماد مركز التنسيق.
