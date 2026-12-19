# White-Label Releases — دعم تشغيل سريع

كل مؤسسة ترسل/تملك ملف إعداد في `white-label/instances/<slug>.json`. المحرك في `studio/` يبقى مشتركاً. البناء ينتج نسخة مستقلة في `dist/<slug>/` بلا تعديل المحرك.

## 1. إنشاء نسخة مؤسسة

1. انسخ `white-label/instances/badran-tech.json` إلى `white-label/instances/<slug>.json`.
2. املأ:
   - `slug`: معرف حرفي/أرقام/شرطات فقط (`^[a-z0-9][a-z0-9-]*$`)، ومجلد النشر.
   - `name` / `shortName` / `developer`: BADRAN TECH يبقى مطوّر المحرك.
   - `engine.version`: إصدار المحرك (عادة يُترك متسقاً مع النسخة الحالية).
   - `logo`: `assets/<file>` يُضع الشعار داخل `white-label/assets/`، أو URL/data URI. للـPWA استخدم `icon` محلي `assets/<icon.png>` (Pillow يولّد الأيقونات) أو `base` لاستخدام أيقونات المحرك.
   - `colors`: `#rrggbb` + خط.
   - `storage.namespace`: معرف فريد (`example-institute`)، **لا تغيّره** بعد نشر بحجم مشاريع موجودة.
   - `serviceWorker.cacheName/cachePrefix`: فريدان، ولا تبدأ البادرة بنفس بادرة تطبيق آخر.
   - `catalog.includeIds`: معرّفات القوالب من الكتالوج الأساسي (`"01"`, `"02"`, ...؛ `"إطار"` للإطارات). احذف الحقل للكل. `excludeIds` للحذف. `customPackUrl` لملف JSON إضافي يُحمّل وقت التشغيل.
   - البناء يفصل هذه القائمة فعلياً في `parts.json`/`pack/` ويحتفظ بالأصول المُشارة فقط، ويقلّل `extra` إلى ترخيص الخطوط (النفي لا يقرأه). يكتب `catalog-manifest.json`.
   - `strictConfig: true` و`parentAssets: true` يضيفهما البناء؛ الإعدادات الافتراضية في `/studio/` تشمل `strictConfig` وبادرة كاش خاصة.
   - `rights.*`: احتفظ بBADRAN TECH كمطوّر؛ لا تعدّل إشعار الحقوق.
3. تحقق من أن slug/namespace/cacheName/cachePrefix فريدين بين كل النسخ (البناء يمنع التكرار).
4. ابنِ:

```bash
python3 tools/build-white-label.py
```

سيجد `dist/<slug>/index.html` (redirect إلى `studio/`) و`dist/<slug>/studio/index.html`، مع manifest/أيقونات/engine-manifest/إشعار.

## 2. النشر

- انسخ محتوى `dist/<slug>/` إلى جذر نطاق/مسار نشر مستقل، وافتح `/` (أو `/studio/`).
- يُفضّل نطاق مستقل لكل مؤسسة؛ مسار مستقل أيضاً يعمل (الاختبار يستخدم مسارين على أصل واحد).
- Service Worker نطاقه `.../studio/`؛ لا تسجّل نطاقاً أوسع. يتطلب HTTPS (أو localhost للتطوير).
- لا تضع نسختين بنفس `storage.namespace`/cache prefix على نفس الأصل؛ البناء يمنع ذلك، وتسجيل التشغيل يمنع فتح التطبيق عند تعارض الأسماء. تحرير ملف الإعداد في النشر بدون إعادة بناء قد يكسر الضمان.
- عند فقدان/تلف `white-label.config.json`: تُستخدم نسخة محفوظة per-path من `localStorage` إن وُجدت، وإلا يُblock التشغيل دون فتح `default`. هذا ليس حاجزاً أمنياً؛ استخدم origins مستقلة للعزل المؤسسي.
- الملفات الحسابية/الوسائط تبقى في المتصفح (IndexedDB/OPFS) ولا تُرفع.

## 3. التحديث

- عدّل `studio/` مرة واحدة لتحديث المحرك.
- أعد البناء؛ `engineSha256` يجب أن يبقى واحداً لكل النسخ، و`buildId` يتغيّر.
- راجع `dist/white-label-manifest.json` قبل النشر.
- لا تغيّر namespace/اسم قاعدة IndexedDB لمشروع منشور بدون خطة ترحيل. لتغيير الهوية/الكتالوج/الكاش: البناء و`buildId` جديد يحدّثان SW.
- للنسخ الحالية في `/studio/` (namespace `default`): ترحيل المستخدمين عبر تصدير `.mediapack`/استيراد، أو أداة ترحيل لاحقة؛ لا تفترض أن النسخة الجديدة ترى مشاريع قديمة.

## 4. الاختبار

```bash
NODE_PATH=/tmp/pwtest/node_modules node tests/run-white-label.js
NODE_PATH=/tmp/pwtest/node_modules node tests/run-v411.js
```

`run-white-label.js` يغطي بنية/هاش محرك مشترك، عزل storage/cache/SW scope، عزل مشاريع/OPFS بين تطبيقين على نفس الأصل، وتغيير الإعدادات دون تغيير المحرك (5/5). `run-v411.js` يبني ويفحص فصل الكتالوج/الأصول/extra فعلياً، offline لثلاثة تطبيقات مع controller، snapshot/حجب فقدان الإعدادات، تحديث/إعادة تشغيل مع حفظ المشاريع، تعارض الأسماء، واستيراد مشروع قديم (6/6). offline يعمل في Chromium headless بعد إعادة التحميل، لكن التثبيت الحقيقي/Safari/iOS/جهاز يبقى غير مُختبر (انظر `ARCHITECTURE.md`).

## 5. الحقوق

- المحرك وتطويره © BADRAN TECH، جميع الحقوق محفوظة. النسخة المهيّأة لا تنطوي على نقل ملكية المحرك أو ترخيصه.
- إعدادات المؤسسة/الشعار/المحتوى تخص صاحبها أو تُرخَّص بالاتفاق. احتفظ بـ`WHITE-LABEL-NOTICE.txt` في كل نسخة.
- راجع `RIGHTS.md` وملفات الحقوق/التراخيص القائمة قبل أي نشر تجاري. هذه الوثيقة توضح البنية/الإسناد لا تُنشئ ترخيصاً قانونياً.

## التحقق/السجل

- `python3 tools/validate-white-label.py --dist dist` يفحص كل instance والأصول وتكرارات namespace/cache، ويتحقق من `dist/white-label-manifest.json`.
- البناء يكتب `white-label/registry.json` بيانات slug/buildId/namespace/engine sha للمراجعة.
- CI: خطوة `Validate white-label instances/build` قبل تشغيل الاختبارات.
