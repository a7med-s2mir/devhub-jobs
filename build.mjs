#!/usr/bin/env node
/**
 * DevHub Jobs — build step.
 * يقرأ jobs.json ويكتب:
 *   dist/            الموقع كامل (SPA + صفحة لكل وظيفة + sitemap + robots)
 *   digest.md        ملخّص عربي لأحدث الوظائف المتاحة من مصر (للبوست على فيسبوك/تليجرام)
 */
import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const DIST = ROOT;
const SITE = 'https://a7med-s2mir.github.io/devhub-jobs';

const SOURCE_NAME = {
  remoteok: 'Remote OK', remotive: 'Remotive', jobicy: 'Jobicy',
  himalayas: 'Himalayas', arbeitnow: 'Arbeitnow'
};
const CAT_LABEL = {
  it: 'تقنية وبرمجة', data: 'بيانات وذكاء اصطناعي', design: 'تصميم', sales: 'مبيعات',
  marketing: 'تسويق', finance: 'محاسبة ومالية', admin: 'إداري ومكتبي', support: 'خدمة عملاء',
  teaching: 'تعليم وتدريب', engineering: 'هندسة', healthcare: 'صحة وطب',
  hospitality: 'ضيافة ومطاعم', logistics: 'لوجستيات وسواقة', hr: 'موارد بشرية',
  legal: 'قانون', writing: 'كتابة وترجمة', other: 'وظائف متنوعة'
};

const esc = s => (s || '').toString().replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function slugOf(job) {
  const base = (job.title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  let h = 0;
  for (let i = 0; i < job.id.length; i++) h = (h * 31 + job.id.charCodeAt(i)) >>> 0;
  const suffix = h.toString(36).slice(0, 6);
  return base ? `${base}-${suffix}` : `job-${suffix}`;
}

const isEgypt = j => j.region === 'egypt' || j.region === 'mena' || j.region === 'worldwide';
const arDate = iso => {
  const d = new Date(iso);
  const months = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
};

function jobPage(job, slug) {
  const cat = CAT_LABEL[job.cat] || 'وظائف';
  const work = job.remote === false ? 'في الموقع' : 'عن بُعد';
  const src = SOURCE_NAME[job.source] || job.source;
  const title = `${job.title} — ${job.company}`;
  const desc = `${job.title} في ${job.company} — ${job.location}، ${work}. المجال: ${cat}. تفاصيل الوظيفة ورابط التقديم الأصلي على ${src}.`;
  const url = `${SITE}/job/${slug}/`;

  const ld = {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: job.title,
    description: job.desc || desc,
    datePosted: job.postedAt,
    hiringOrganization: { '@type': 'Organization', name: job.company },
    url,
    directApply: false,
    ...(job.remote === false
      ? { jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: job.location } } }
      : { jobLocationType: 'TELECOMMUTE', applicantLocationRequirements: { '@type': 'Country', name: job.region === 'egypt' ? 'Egypt' : job.location } }),
    ...(job.salary ? { estimatedSalary: { '@type': 'MonetaryAmount', currency: 'USD', value: { '@type': 'QuantitativeValue', value: job.salary, unitText: 'YEAR' } } } : {})
  };

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — وظائف DevHub</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="DevHub وظائف">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${SITE}/icon-512.png">
<meta name="twitter:card" content="summary">
<link rel="icon" href="/devhub-jobs/icon-192.png" sizes="192x192">
<link rel="stylesheet" href="/devhub-jobs/styles.css">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
</head>
<body>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/devhub-jobs/">
      <span class="brand-mark" aria-hidden="true">D</span>
      <span class="brand-text"><strong>DevHub</strong><small>وظائف من كل المجالات</small></span>
    </a>
    <a class="ghost-btn" href="/devhub-jobs/">كل الوظائف</a>
  </div>
</header>
<main class="wrap" style="padding-block:clamp(28px,5vw,56px)">
  <nav aria-label="مسار" style="margin-bottom:18px;color:var(--muted);font-size:13px">
    <a href="/devhub-jobs/">الرئيسية</a> › <span>${esc(cat)}</span>
  </nav>
  <article class="card" style="max-width:760px;animation:none">
    <div class="card-top">
      <div class="logo" aria-hidden="true">${esc((job.company || '?').charAt(0).toUpperCase())}</div>
      <div class="card-head">
        <h1 class="job-title" style="font-size:clamp(20px,3vw,26px);margin-bottom:6px">${esc(job.title)}</h1>
        <p class="company">${esc(job.company)}</p>
      </div>
    </div>
    <ul class="meta">
      <li class="tag">${esc(job.location)}</li>
      <li class="tag ${job.remote === false ? 'onsite' : 'remote'}">${work}</li>
      <li class="tag cat">${esc(cat)}</li>
      ${job.salary ? `<li class="tag salary">${esc(job.salary)}</li>` : ''}
      <li class="tag">${arDate(job.postedAt)}</li>
    </ul>
    ${job.desc ? `<p style="color:var(--cream-2);font-size:14.5px;line-height:1.8">${esc(job.desc)}${job.desc.length >= 279 ? '…' : ''}</p>` : ''}
    <p style="color:var(--muted);font-size:13px">المصدر: ${esc(src)}. التقديم بيحصل على الإعلان الأصلي عند المصدر.</p>
    <div class="card-foot">
      <span class="source"><span class="source-dot"></span>${esc(src)}</span>
      <a class="apply" href="${esc(job.url)}" target="_blank" rel="noopener">التقديم على الإعلان الأصلي ↗</a>
    </div>
  </article>
  <p style="margin-top:26px"><a href="/devhub-jobs/" style="color:var(--gold)">→ رجوع لكل الوظائف</a></p>
</main>
<footer class="site-footer"><div class="wrap footer-bottom"><p>DevHub — تجميع وظائف من مصادر موثوقة. البيانات ملك المصادر المذكورة.</p></div></footer>
</body>
</html>`;
}

/* ---------------- build ---------------- */

const data = JSON.parse(await readFile(resolve(ROOT, 'jobs.json'), 'utf8'));
const jobs = data.jobs || [];

await rm(resolve(ROOT, 'job'), { recursive: true, force: true });
await mkdir(DIST, { recursive: true });

// روابط الصفحات الثابتة في فوتر الصفحة الرئيسية (مرة واحدة، idempotent)
try {
  const idxPath = resolve(ROOT, 'index.html');
  const idx = await readFile(idxPath, 'utf8');
  if (!idx.includes('href="about.html"')) {
    const legal = `<div class="footer-links" style="margin-top:12px">
        <a href="about.html">من نحن</a>
        <a href="privacy.html">سياسة الخصوصية</a>
        <a href="contact.html">اتصل بنا</a>
      </div>`;
    await writeFile(idxPath, idx.replace('<div class="wrap footer-bottom">', legal + '\n  <div class="wrap footer-bottom">'), 'utf8');
  }
} catch (e) { console.warn('footer patch skipped', e.message); }

let pages = 0;
const urls = [];
const CHUNK = 60;
for (let i = 0; i < jobs.length; i += CHUNK) {
  await Promise.all(jobs.slice(i, i + CHUNK).map(async job => {
    const slug = slugOf(job);
    const dir = resolve(DIST, 'job', slug);
    await mkdir(dir, { recursive: true });
    await writeFile(resolve(dir, 'index.html'), jobPage(job, slug), 'utf8');
    urls.push({ loc: `${SITE}/job/${slug}/`, lastmod: job.postedAt });
  }));
  pages += Math.min(CHUNK, jobs.length - i);
}

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE}/</loc><changefreq>hourly</changefreq><priority>1.0</priority></url>
${urls.map(u => `  <url><loc>${u.loc}</loc><lastmod>${(u.lastmod || '').slice(0, 10)}</lastmod><priority>0.7</priority></url>`).join('\n')}
</urlset>`;
await writeFile(resolve(DIST, 'sitemap.xml'), sitemap, 'utf8');

const robots = `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`;
await writeFile(resolve(DIST, 'robots.txt'), robots, 'utf8');


/* ---------------- صفحات ثابتة ---------------- */

const WA = 'https://wa.me/201002488749';
const SITE_NAME = 'DevHub وظائف';

function simplePage({ slug, title, desc, body }) {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — ${SITE_NAME}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}/devhub-jobs/${slug}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}/devhub-jobs/${slug}">
<meta property="og:image" content="${SITE}/icon-512.png">
<link rel="icon" href="/devhub-jobs/icon-192.png" sizes="192x192">
<link rel="stylesheet" href="/devhub-jobs/styles.css">
</head>
<body>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/devhub-jobs/">
      <span class="brand-mark" aria-hidden="true">D</span>
      <span class="brand-text"><strong>DevHub</strong><small>وظائف من كل المجالات</small></span>
    </a>
    <a class="ghost-btn" href="/devhub-jobs/">كل الوظائف</a>
  </div>
</header>
<main class="wrap" style="padding-block:clamp(28px,5vw,56px);max-width:820px">
  <h1 style="font-size:clamp(24px,4vw,34px);margin-bottom:18px">${esc(title)}</h1>
  <div style="color:var(--cream-2);font-size:15.5px;line-height:2">${body}</div>
  <p style="margin-top:30px"><a href="/devhub-jobs/" style="color:var(--gold)">→ رجوع لكل الوظائف</a></p>
</main>
<footer class="site-footer"><div class="wrap footer-bottom"><p>${SITE_NAME} — تجميع وظائف من مصادر موثوقة. البيانات ملك المصادر المذكورة.</p></div></footer>
</body>
</html>`;
}

const PAGES = [
  {
    slug: 'about.html',
    title: 'من نحن',
    desc: 'DevHub وظائف: صفحة عربية بتجمع إعلانات الوظائف من مصادر موثوقة وتودّي الزائر للإعلان الأصلي للتقديم.',
    body: `<p>${SITE_NAME} صفحة تجميع وظائف بالعربي، بيعملها ويشرف عليها <strong>المهندس أحمد سمير</strong>، مطوّر ويب ومدرّب برمجة.</p>
      <p>إحنا مش شركة توظيف، ومش بنستقبل سير ذاتية، ومش بناخد فلوس من الباحثين عن عمل. دورنا إننا نلمّ إعلانات الوظائف المنشورة على منصات موثوقة، نعرضها بشكل منظّم بالعربي مع فلترة بالمكان والمجال ونوع العمل، وكل إعلان بيرجّع لصاحبه الأصلي.</p>
      <p><strong>المصادر:</strong> Remote OK، Remotive، Jobicy، Himalayas، Arbeitnow. كل مصدر ليه شروطه في إعادة النشر، وبنلتزم بيها: ذكر المصدر، لينك مباشر للإعلان، وحذف الوظائف المنتهية.</p>
      <p><strong>إيه اللي مش بنعمله:</strong> مش بنسحب بيانات من مواقع بتمنع ده في شروطها، ومش بنعدّل في نص الإعلان، ومش بننسب لنفسنا وظائف مش بتاعتنا.</p>
      <p>لو عندك وظيفة عايز تنشرها أو لقيت إعلان مش مناسب، كلّمنا من <a href="/devhub-jobs/contact.html" style="color:var(--gold)">صفحة التواصل</a>.</p>`
  },
  {
    slug: 'privacy.html',
    title: 'سياسة الخصوصية',
    desc: 'إزاي موقع DevHub وظائف بيتعامل مع بياناتك: مفيش حسابات، مفيش بيانات شخصية، والمحفوظات على جهازك.',
    body: `<p>آخر تحديث: ${arDate(new Date().toISOString())}.</p>
      <h2 style="font-size:18px;margin:22px 0 8px">بناخد منك إيه؟</h2>
      <p>مفيش حسابات ومفيش تسجيل. مش بنطلب اسم ولا بريد ولا رقم تليفون، ومفيش سيرفر بيخزّن بياناتك.</p>
      <h2 style="font-size:18px;margin:22px 0 8px">الوظائف المحفوظة</h2>
      <p>لما بتدوس على النجمة، الوظيفة بتتحفظ في <strong>ذاكرة المتصفح على جهازك</strong> (localStorage) وبتفضل عندك انت بس. مسح بيانات المتصفح بيمسحها.</p>
      <h2 style="font-size:18px;margin:22px 0 8px">الكوكيز</h2>
      <p>الموقع بيستخدم تخزين محلي ضروري لتشغيل الصفحة ولحفظ الوظائف اللي انت محفوظها. ولو الموقع بيعرض إعلانات، ممكن مزوّد الإعلانات (زي Google AdSense) يستخدم كوكيز لعرض إعلانات مناسبة وتقليل التكرار، وده بيخضع لسياسة الخصوصية بتاعته. تقدر تمنع الكوكيز من إعدادات المتصفح، والموقع هيفضل شغال.</p>
      <h2 style="font-size:18px;margin:22px 0 8px">التحليلات</h2>
      <p>لو فعّلنا إحصاءات زيارات، بتكون مجمّعة ومش بتربط الزيارة بشخص بعينه.</p>
      <h2 style="font-size:18px;margin:22px 0 8px">روابط لمواقع تانية</h2>
      <p>كل إعلان وظيفة بيودّيك على موقع المصدر أو موقع الشركة. لما تخرج من هنا، سياستهم هم اللي بتنطبق مش سياستنا، ومش مسؤولين عن محتوى المواقع دي.</p>
      <h2 style="font-size:18px;margin:22px 0 8px">حقوقك</h2>
      <p>مفيش بيانات شخصية عندنا تتحذف. لو عندك سؤال عن الخصوصية، كلّمنا من <a href="/devhub-jobs/contact.html" style="color:var(--gold)">صفحة التواصل</a>.</p>`
  },
  {
    slug: 'contact.html',
    title: 'اتصل بنا',
    desc: 'تواصل مع DevHub وظائف على واتساب: وظيفة عايز تنشرها، إعلان مش مناسب، أو استفسار عن الموقع.',
    body: `<p>أسرع طريقة للتواصل هي واتساب:</p>
      <p style="margin:18px 0"><a class="apply" href="${WA}" target="_blank" rel="noopener" style="display:inline-flex;padding:12px 22px;font-size:15px">كلّمنا على واتساب ↗</a></p>
      <p>ابعت لنا:</p>
      <ul style="padding-inline-start:20px;line-height:2">
        <li>وظيفة عايز تظهر على الموقع (مع لينك الإعلان الأصلي).</li>
        <li>إعلان فيه مشكلة: منتهي، مكرر، أو محتواه مخالف.</li>
        <li>شركة عايزة تنشر وظائفها بشكل منتظم.</li>
        <li>أي اقتراح أو ملاحظة على الموقع.</li>
      </ul>
      <p>بنرد في أسرع وقت ممكن. الموقع مش بيستقبل سير ذاتية، والتقديم على الوظائف بيحصل على موقع المصدر.</p>`
  }
];

for (const pg of PAGES) {
  await writeFile(resolve(DIST, pg.slug), simplePage(pg), 'utf8');
}

/* ---------------- ربط عناوين الكروت بصفحات الوظائف ---------------- */
try {
  const appPath = resolve(ROOT, 'app.js');
  let app = await readFile(appPath, 'utf8');
  if (!app.includes('slugOf')) {
    const fn = [
      '  function slugOf(job) {',
      "    const base = (job.title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);",
      '    let h = 0;',
      '    for (let i = 0; i < job.id.length; i++) h = (h * 31 + job.id.charCodeAt(i)) >>> 0;',
      "    const suffix = h.toString(36).slice(0, 6);",
      "    return base ? `${base}-${suffix}` : `job-${suffix}`;",
      '  }',
      '',
      '  const esc = s =>'
    ].join('\n');
    app = app.replace('  const esc = s =>', fn);
    app = app.replace('<h3 class="job-title">${esc(job.title)}</h3>', '<h3 class="job-title"><a href="job/${slugOf(job)}/">${esc(job.title)}</a></h3>');
    await writeFile(appPath, app, 'utf8');
    console.log('✓ app.js: عناوين الكروت بقت لينكات لصفحات الوظائف');
  }
} catch (e) { console.warn('app.js patch skipped', e.message); }

/* ---------------- digest ---------------- */

const egyptNew = jobs.filter(isEgypt).slice(0, 12);
const today = arDate(new Date().toISOString());
const digest = `# ملخّص وظائف DevHub — ${today}

> جاهز للنشر على صفحة فيسبوك أو قناة تليجرام. كل وظيفة برابطها الأصلي.

## أحدث ${egyptNew.length} وظيفة متاحة من مصر

${egyptNew.map((j, i) => `${i + 1}. **${j.title}** — ${j.company}
   ${j.location} · ${j.remote === false ? 'في الموقع' : 'عن بُعد'} · ${CAT_LABEL[j.cat] || 'وظائف'}
   ${j.url}`).join('\n\n')}

---

**نص جاهز للبوست:**
شغل جديد النهاردة 👇
${egyptNew.slice(0, 6).map(j => `• ${j.title} — ${j.company} (${j.remote === false ? 'في الموقع' : 'ريمونت'})`).join('\n')}

كل الوظائف متاحة من مصر وغيرها على الموقع: ${SITE}/
`;
await writeFile(resolve(ROOT, 'digest.md'), digest, 'utf8');

console.log(`✓ ${pages} صفحة وظيفة، sitemap (${urls.length + 1} رابط)، robots.txt، digest.md (${egyptNew.length} وظيفة)`);
