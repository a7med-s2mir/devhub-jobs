# DevHub — وظائف ريموت

صفحة عربية لتجميع الوظائف الريموت من مصادر عامة مسموح بإعادة استخدامها، مع رابط مباشر لكل إعلان أصلي.

- الموقع: https://a7med-s2mir.github.io/devhub-jobs/
- ثابت بالكامل (HTML/CSS/JS) — من غير سيرفر ولا قاعدة بيانات.
- `fetch-jobs.mjs` بيجمع الوظائف ويكتبها في `jobs.json`.
- GitHub Actions بيشغّل السكربت كل 3 ساعات ويحفظ الناتج، وGitHub Pages بينشر التحديث.
- قابل للتثبيت على الموبايل (PWA) من غير متجر.

## المصادر وشروط الاستخدام

| المصدر | الاستخدام | الشرط اللي بنطبّقه |
| --- | --- | --- |
| [Remote OK](https://remoteok.com/) | `https://remoteok.com/api` | لينك رجوع لكل وظيفة + ذكر Remote OK كمصدر |
| [Remotive](https://remotive.com/) | `https://remotive.com/api/remote-jobs` | لينك رجوع للإعلان + ذكر Remotive كمصدر (الوظائف متأخرة 24 ساعة) |
| [Jobicy](https://jobicy.com/) | `https://jobicy.com/api/v2/remote-jobs` | ذكر Jobicy مع لينك مباشر، وكل زرار تقديم بيروح للإعلان الأصلي |
| [Himalayas](https://himalayas.app/) | `https://himalayas.app/jobs/api/search` | استخدام `applicationLink` كما هو، ولينك للمصدر، وحذف الوظائف المنتهية |
| [Arbeitnow](https://www.arbeitnow.com/) | `https://www.arbeitnow.com/api/job-board-api` | لينك للإعلان على Arbeitnow |

مفيش scraping لأي موقع بيمنع ده (LinkedIn / Indeed). التقديم دايمًا على موقع المصدر.

## التشغيل محليًا

```bash
node fetch-jobs.mjs
python3 -m http.server 8000
```

## التخصيص

- الألوان والخطوط: `styles.css` (`:root`).
- كل الملفات في جذر المستودع لأن GitHub Pages بينشر من الفرع مباشرة.
- الفلاتر والأقسام: `app.js` (`REGIONS`, `CATS`).
- تصنيف الوظائف والمناطق: `fetch-jobs.mjs` (`CAT_RULES`, `regionOf`).
