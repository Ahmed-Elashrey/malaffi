<div align="center">

<a href="https://github.com/Ahmed-Elashrey/malaffi/releases/latest/download/malaffi.apk">
  <img src="docs/download-button.png" alt="نزّل أحدث إصدار (1.3)" width="320">
</a>

[كل الإصدارات](https://github.com/Ahmed-Elashrey/malaffi/releases)

# ملفي

**حوّل صورك وملفاتك إلى PDF، وادمج وقسّم ملفات PDF، وحوّل صيغ الصور، ودوّر جوه الصور بالعربي، كله على تليفونك ومن غير إنترنت.**

*Android app that turns your photos and documents into clean PDFs: image to PDF, merge, split, image format conversion and Arabic OCR search, all on-device and fully offline.*

</div>

---

## المميزات

- **صور ← PDF**: صوّر أي ورقة بالموبايل، أو اختار صور من المعرض، أو الصق رابط من النت وهو يجيب صوره.
- **ترتيب وتحرير**: رتّب الصفحات، اقصّها، وظبّط الأركان (تصحيح المنظور) قبل التصدير.
- **دمج وتقسيم PDF**: اجمع أكتر من ملف في ملف واحد، أو قسّم ملف كبير لأجزاء.
- **تحويل صيغ الصور**: HEIC وPNG وJPG وغيرها، جوه التطبيق.
- **بحث داخل الصور (OCR)**: التطبيق بيقرا الكلام اللي في الصور، فتقدر تدوّر جوه الملف بالعربي.
- **تصدير ومشاركة**: نزّل الـPDF أو ابعته على واتساب على طول.
- **حفظ المشروع**: ارجع كمّل شغلك في أي وقت.
- **كل حاجة على الجهاز**: مفيش أي رفع لأي سيرفر، ملفاتك بتفضل على تليفونك.

## التحميل والتثبيت

1. افتح [صفحة آخر إصدار](https://github.com/Ahmed-Elashrey/malaffi/releases/latest).
2. نزّل ملف الـ`APK` من قسم **Assets**.
3. لو الأندرويد طلب منك السماح بالتثبيت من مصدر غير معروف، فعّل السماح للمتصفح أو مدير الملفات اللي بتنزّل منه.
4. ثبّت وافتح التطبيق.

## المتطلبات

- أندرويد 7 أو أحدث.

## الخصوصية

كل المعالجة بتحصل على تليفونك. التطبيق مش بيرفع صورك ولا ملفاتك لأي مكان.

---

<div align="center">

**PDF & image toolkit for Android · Arabic OCR · fully offline**

</div>

## Tests

The page has a real test suite: it starts its own local server and its own headless
Chrome, drives the page the way a person does (real files into the real inputs, real
buttons, real downloads) and checks what came out.

```
node tests/run.mjs          # everything, pass/fail per test
node tests/run.mjs --only=merge   # one area
node tests/run.mjs --skip=8 --take=4   # a slice, when a full run is too slow
```

`tools/deploy.sh` runs the suite and only pushes when it passes: that is the gate.

