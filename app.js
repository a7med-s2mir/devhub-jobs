/* DevHub Jobs — front-end */
(() => {
  'use strict';

  const DATA_URL = 'jobs.json';
  const SAVED_KEY = 'devhub:saved:v1';

  const REGIONS = [
    { id: 'egypt', label: 'متاح لمصر' },
    { id: 'mena', label: 'الشرق الأوسط' },
    { id: 'worldwide', label: 'عالمي' },
    { id: 'other', label: 'مناطق أخرى' },
    { id: 'all', label: 'الكل' }
  ];

  const CATS = [
    { id: 'all', label: 'الكل' },
    { id: 'it', label: 'تقنية وبرمجة' },
    { id: 'data', label: 'بيانات وذكاء اصطناعي' },
    { id: 'design', label: 'تصميم' },
    { id: 'sales', label: 'مبيعات' },
    { id: 'marketing', label: 'تسويق' },
    { id: 'finance', label: 'محاسبة ومالية' },
    { id: 'admin', label: 'إداري ومكتبي' },
    { id: 'support', label: 'خدمة عملاء' },
    { id: 'teaching', label: 'تعليم وتدريب' },
    { id: 'engineering', label: 'هندسة' },
    { id: 'healthcare', label: 'صحة وطب' },
    { id: 'hospitality', label: 'ضيافة ومطاعم' },
    { id: 'logistics', label: 'لوجستيات وسواقة' },
    { id: 'hr', label: 'موارد بشرية' },
    { id: 'legal', label: 'قانون' },
    { id: 'writing', label: 'كتابة وترجمة' },
    { id: 'other', label: 'أخرى' }
  ];

  const CAT_LABEL = Object.fromEntries(CATS.map(c => [c.id, c.label]));

  const WORK = [
    { id: 'all', label: 'كل الأنواع' },
    { id: 'remote', label: 'ريمونت' },
    { id: 'onsite', label: 'في الموقع' }
  ];

  const SOURCE_NAME = {
    remoteok: 'Remote OK',
    remotive: 'Remotive',
    jobicy: 'Jobicy',
    himalayas: 'Himalayas',
    arbeitnow: 'Arbeitnow'
  };

  const state = { q: '', region: 'all', cat: 'all', work: 'all', sort: 'new', savedOnly: false, jobs: [], meta: null, saved: loadSaved() };

  const $ = sel => document.querySelector(sel);
  const el = {
    q: $('#q'), qClear: $('#qClear'), stats: $('#stats'),
    regionChips: $('#regionChips'), catChips: $('#catChips'), workChips: null,
    resultCount: $('#resultCount'), sort: $('#sort'), clear: $('#clearFilters'),
    grid: $('#grid'), skeletons: $('#skeletons'), empty: $('#empty'), error: $('#error'),
    savedToggle: $('#savedToggle'), savedCount: $('#savedCount'),
    sourceList: $('#sourceList'), installBtn: $('#installBtn'), year: $('#year')
  };

  /* ---------- helpers ---------- */
  const norm = s => (s || '').toString().toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();

  function loadSaved() {
    try { const v = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]'); return new Set(Array.isArray(v) ? v : []); }
    catch { return new Set(); }
  }
  function persistSaved() {
    try { localStorage.setItem(SAVED_KEY, JSON.stringify([...state.saved])); } catch {}
    el.savedCount.textContent = state.saved.size;
  }

  const AR_NUM = n => new Intl.NumberFormat('en-US').format(n);

  function relTime(iso) {
    const t = Date.parse(iso);
    if (!t) return '';
    const diff = Date.now() - t;
    const mins = Math.round(diff / 60000);
    if (mins < 1) return 'الآن';
    if (mins < 60) return `قبل ${mins} دقيقة`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `قبل ${hours} ساعة`;
    const days = Math.round(hours / 24);
    if (days === 1) return 'أمس';
    if (days < 30) return `قبل ${days} يوم`;
    const months = Math.round(days / 30);
    return months === 1 ? 'قبل شهر' : `قبل ${months} شهر`;
  }

  function slugOf(job) {
    const base = (job.title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    let h = 0;
    for (let i = 0; i < job.id.length; i++) h = (h * 31 + job.id.charCodeAt(i)) >>> 0;
    const suffix = h.toString(36).slice(0, 6);
    return base ? `${base}-${suffix}` : `job-${suffix}`;
  }

  const esc = s => (s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const regionMatch = (job, region) => {
    if (region === 'all') return true;
    if (region === 'egypt') return job.region === 'egypt' || job.region === 'worldwide';
    if (region === 'mena') return job.region === 'mena' || job.region === 'egypt';
    return job.region === region;
  };

  function searchMatch(job, q) {
    if (!q) return true;
    const hay = norm([job.title, job.company, job.location, (job.tags || []).join(' '), CAT_LABEL[job.cat] || ''].join(' '));
    return q.split(' ').filter(Boolean).every(term => hay.includes(term));
  }

  const catMatch = (job, cat) => cat === 'all' || job.cat === cat;
  const workMatch = (job, work) => work === 'all' || (work === 'remote' ? job.remote !== false : job.remote === false);

  /* ---------- rendering ---------- */
  function ensureWorkChips() {
    if (el.workChips) return;
    const block = document.createElement('div');
    block.className = 'filter-block';
    block.innerHTML = '<span class="filter-label">نوع العمل</span><div class="chip-row" id="workChips" role="group" aria-label="فلتر نوع العمل"></div>';
    const filters = document.querySelector('.filters .wrap');
    filters.appendChild(block);
    el.workChips = block.querySelector('#workChips');
    el.workChips.addEventListener('click', e => {
      const b = e.target.closest('[data-work]'); if (!b) return;
      state.work = b.dataset.work; render();
    });
  }

  function renderChips() {
    ensureWorkChips();
    const q = norm(state.q);
    const base = state.jobs.filter(j => searchMatch(j, q) && (!state.savedOnly || state.saved.has(j.id)));

    el.regionChips.innerHTML = REGIONS.map(r => {
      const n = base.filter(j => regionMatch(j, r.id) && workMatch(j, state.work)).length;
      return `<button class="chip" data-region="${r.id}" aria-pressed="${state.region === r.id}">${r.label}<span class="n">${AR_NUM(n)}</span></button>`;
    }).join('');

    const forCats = base.filter(j => regionMatch(j, state.region) && workMatch(j, state.work));
    el.catChips.innerHTML = CATS.map(c => {
      const n = c.id === 'all' ? forCats.length : forCats.filter(j => catMatch(j, c.id)).length;
      return `<button class="chip" data-cat="${c.id}" aria-pressed="${state.cat === c.id}">${c.label}<span class="n">${AR_NUM(n)}</span></button>`;
    }).join('');

    const forWork = base.filter(j => regionMatch(j, state.region) && catMatch(j, state.cat));
    el.workChips.innerHTML = WORK.map(w => {
      const n = forWork.filter(j => workMatch(j, w.id)).length;
      return `<button class="chip" data-work="${w.id}" aria-pressed="${state.work === w.id}">${w.label}<span class="n">${AR_NUM(n)}</span></button>`;
    }).join('');
  }

  function cardHTML(job) {
    const saved = state.saved.has(job.id);
    const initial = esc((job.company || '?').trim().charAt(0).toUpperCase());
    const logo = initial;
    const tags = [];
    if (job.location) tags.push(`<li class="tag"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/></svg>${esc(job.location)}</li>`);
    tags.push(job.remote === false
      ? `<li class="tag onsite"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V9l8-5 8 5v11"/><path d="M9 20v-6h6v6"/></svg>في الموقع</li>`
      : `<li class="tag remote"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 0 1 18 0"/><path d="M6.5 12a5.5 5.5 0 0 1 11 0"/><circle cx="12" cy="15" r="1.6"/></svg>ريمونت</li>`);
    if (CAT_LABEL[job.cat]) tags.push(`<li class="tag cat">${CAT_LABEL[job.cat]}</li>`);
    if (job.salary) tags.push(`<li class="tag salary">${esc(job.salary)}</li>`);
    tags.push(`<li class="tag">${relTime(job.postedAt)}</li>`);

    return `<article class="card" data-id="${esc(job.id)}">
      <div class="card-top">
        <div class="logo" aria-hidden="true">${logo}</div>
        <div class="card-head">
          <h3 class="job-title"><a href="job/${slugOf(job)}/">${esc(job.title)}</a></h3>
          <p class="company">${esc(job.company)}</p>
        </div>
        <button class="star" data-save="${esc(job.id)}" aria-pressed="${saved}" aria-label="${saved ? 'شيل من المحفوظة' : 'احفظ الوظيفة'}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17.3 6.2 21l1.6-6.6L2.5 9.8l6.7-.6L12 3l2.8 6.2 6.7.6-5.3 4.6L17.8 21z"/></svg>
        </button>
      </div>
      <ul class="meta">${tags.join('')}</ul>
      <div class="card-foot">
        <a class="source" href="${esc(job.url)}" target="_blank" rel="noopener"><span class="source-dot"></span>${esc(SOURCE_NAME[job.source] || job.sourceName || '')}</a>
        <a class="apply" href="${esc(job.url)}" target="_blank" rel="noopener">التقديم <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7"/><path d="M9 7h8v8"/></svg></a>
      </div>
    </article>`;
  }

  function filtered() {
    const q = norm(state.q);
    let list = state.jobs.filter(j =>
      searchMatch(j, q) && regionMatch(j, state.region) && catMatch(j, state.cat) && workMatch(j, state.work) && (!state.savedOnly || state.saved.has(j.id))
    );
    const by = { new: (a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt), old: (a, b) => Date.parse(a.postedAt) - Date.parse(b.postedAt), company: (a, b) => (a.company || '').localeCompare(b.company || '', 'en') };
    return list.sort(by[state.sort] || by.new);
  }

  function render() {
    renderChips();
    const list = filtered();
    el.grid.innerHTML = list.map((j, i) => {
      const html = cardHTML(j);
      return html.replace('<article class="card"', `<article class="card" style="animation-delay:${Math.min(i, 12) * 30}ms"`);
    }).join('');

    el.resultCount.innerHTML = list.length
      ? `<b>${AR_NUM(list.length)}</b> وظيفة${state.q ? ` لـ«${esc(state.q)}»` : ''}`
      : '';

    const nothing = list.length === 0;
    el.empty.hidden = !nothing;
    el.grid.hidden = nothing;
    if (nothing) {
      const h2 = el.empty.querySelector('h2'), p = el.empty.querySelector('p');
      if (state.savedOnly) { h2.textContent = 'مفيش وظائف محفوظة'; p.textContent = 'دوس على النجمة في أي وظيفة وهتلاقيها هنا.'; }
      else { h2.textContent = 'مفيش وظائف مطابقة'; p.textContent = 'جرّب كلمة تانية، أو وسّع فلتر المكان لـ«الكل».'; }
    }

    el.clear.hidden = !(state.q || state.region !== 'all' || state.cat !== 'all' || state.work !== 'all' || state.savedOnly);
    el.savedToggle.setAttribute('aria-pressed', String(state.savedOnly));
    el.qClear.hidden = !state.q;
    persistSaved();
  }

  function renderStats() {
    const total = state.jobs.length;
    const egypt = state.jobs.filter(j => regionMatch(j, 'egypt')).length;
    const fresh = state.jobs.filter(j => Date.now() - Date.parse(j.postedAt) < 3 * 864e5).length;
    const onsite = state.jobs.filter(j => j.remote === false).length;
    const updated = state.meta && state.meta.generatedAt ? new Date(state.meta.generatedAt) : null;
    const months = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
    const pad = n => String(n).padStart(2, '0');
    const stamp = updated ? `${updated.getDate()} ${months[updated.getMonth()]}، ${pad(updated.getHours())}:${pad(updated.getMinutes())}` : '';
    el.stats.innerHTML = `
      <span class="stat"><b>${AR_NUM(total)}</b> وظيفة متاحة</span>
      <span class="stat"><b>${AR_NUM(egypt)}</b> معلنة لمصر أو عالميًا</span>
      <span class="stat"><b>${AR_NUM(onsite)}</b> في الموقع</span>
      <span class="stat"><b>${AR_NUM(fresh)}</b> جديدة آخر 3 أيام</span>
      ${stamp ? `<span class="stat">آخر تحديث: <b>${esc(stamp)}</b></span>` : ''}
      ${updated && Date.now() - updated.getTime() > 4 * 3600000 ? '<span class="stat">التحديث متأخر. اتأكد من الإعلان عند المصدر.</span>' : ''}
      ${state.meta?.errors?.length ? '<span class="stat">بعض المصادر ما اتحدّثتش.</span>' : ''}`;
  }

  function renderSources() {
    if (!state.meta || !state.meta.sources) return;
    el.sourceList.innerHTML = state.meta.sources.map(s =>
      `<li><a href="${esc(s.home)}" target="_blank" rel="noopener">${esc(s.name)}<span class="n">${AR_NUM(s.count)}</span></a></li>`
    ).join('');
  }

  /* ---------- data ---------- */
  async function load() {
    el.skeletons.innerHTML = Array.from({ length: 6 }, () => '<div class="sk"></div>').join('');
    el.skeletons.hidden = false;
    el.error.hidden = true;
    el.grid.hidden = true;
    try {
      const res = await fetch(`${DATA_URL}?v=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(res.status);
      const data = await res.json();
      state.jobs = (data.jobs || []).filter(j => j && j.title && j.url);
      state.meta = data;
      el.skeletons.hidden = true;
      el.grid.hidden = false;
      renderStats(); renderSources(); render();
    } catch (err) {
      el.skeletons.hidden = true;
      el.error.hidden = false;
      console.error('load failed', err);
    }
  }

  /* ---------- events ---------- */
  let t;
  el.q.addEventListener('input', e => {
    clearTimeout(t);
    t = setTimeout(() => { state.q = e.target.value.trim(); render(); }, 140);
  });
  el.qClear.addEventListener('click', () => { el.q.value = ''; state.q = ''; el.q.focus(); render(); });

  el.regionChips.addEventListener('click', e => {
    const b = e.target.closest('[data-region]'); if (!b) return;
    state.region = b.dataset.region; render();
  });
  el.catChips.addEventListener('click', e => {
    const b = e.target.closest('[data-cat]'); if (!b) return;
    state.cat = b.dataset.cat; render();
  });
  el.sort.addEventListener('change', e => { state.sort = e.target.value; render(); });
  el.savedToggle.addEventListener('click', () => { state.savedOnly = !state.savedOnly; render(); });
  el.clear.addEventListener('click', reset);
  $('#resetFromEmpty').addEventListener('click', reset);
  $('#retryBtn').addEventListener('click', load);

  function reset() {
    state.q = ''; state.region = 'all'; state.cat = 'all'; state.work = 'all'; state.sort = 'new'; state.savedOnly = false;
    el.q.value = ''; el.sort.value = 'new';
    render();
  }

  el.grid.addEventListener('click', e => {
    const b = e.target.closest('[data-save]'); if (!b) return;
    const id = b.dataset.save;
    if (state.saved.has(id)) state.saved.delete(id); else state.saved.add(id);
    b.setAttribute('aria-pressed', String(state.saved.has(id)));
    b.setAttribute('aria-label', state.saved.has(id) ? 'شيل من المحفوظة' : 'احفظ الوظيفة');
    persistSaved();
    if (state.savedOnly) render();
  });

  /* ---------- PWA ---------- */
  let installEvent = null;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); installEvent = e;
    if (el.installBtn) el.installBtn.hidden = false;
  });
  el.installBtn.addEventListener('click', async () => {
    if (!installEvent) return;
    installEvent.prompt();
    await installEvent.userChoice.catch(() => {});
    installEvent = null; el.installBtn.hidden = true;
  });
  window.addEventListener('appinstalled', () => { el.installBtn.hidden = true; });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  el.year.textContent = new Date().getFullYear();
  persistSaved();
  load();
})();
