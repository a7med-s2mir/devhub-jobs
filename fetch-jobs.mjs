#!/usr/bin/env node
/**
 * DevHub Jobs — fetch jobs from public, reuse-friendly feeds.
 *
 * Sources and their terms (checked 2026-12-14):
 *  - Remote OK  : link back to the Remote OK job URL, credit Remote OK, follow link. Remote only.
 *  - Remotive   : link back to the Remotive job URL and credit Remotive; jobs delayed 24h. Remote only.
 *  - Jobicy     : credit Jobicy with a direct link; every apply button goes to the original URL. Remote only.
 *  - Himalayas  : use applicationLink unchanged for Apply, link to Himalayas as the source,
 *                 only on sites you operate, drop expired jobs. Remote only.
 *  - Arbeitnow  : free public job board API (Europe, mostly Germany). Carries BOTH on-site and
 *                 remote roles, so this is our main non-remote source. We link to the Arbeitnow posting.
 *
 * Deliberately NOT used: LinkedIn, Indeed, The Muse (Cloudflare block), Arbeitnow UK (Cloudflare block),
 * any feed whose terms forbid republication.
 *
 * Output: jobs.json  (static, served by GitHub Pages)
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(__dirname, 'jobs.json');
const UA = 'DevHubJobs/1.0 (+https://a7med-s2mir.github.io/devhub-jobs/)';
const MAX_AGE_DAYS = 75;
const MAX_JOBS = 900;

const SOURCE_META = {
  remoteok:  { name: 'Remote OK', home: 'https://remoteok.com/', remoteOnly: true },
  remotive:  { name: 'Remotive',  home: 'https://remotive.com/', remoteOnly: true },
  jobicy:    { name: 'Jobicy',    home: 'https://jobicy.com/', remoteOnly: true },
  himalayas: { name: 'Himalayas', home: 'https://himalayas.app/', remoteOnly: true },
  arbeitnow: { name: 'Arbeitnow', home: 'https://www.arbeitnow.com/', remoteOnly: false }
};

/* ---------------- helpers ---------------- */

async function getJSON(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(30000)
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} — ${url}`);
  return res.json();
}

const strip = html => (html || '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
  .replace(/&#\d+;/g, ' ').replace(/&[a-z]+;/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const norm = s => (s || '').toString().toLowerCase()
  .replace(/[\u064B-\u0652\u0640]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
  .trim();

function toISO(v) {
  if (!v) return null;
  if (typeof v === 'number') {
    const ms = v > 1e12 ? v : v * 1000;
    const d = new Date(ms);
    return isNaN(d) ? null : d.toISOString();
  }
  const d = new Date(v);
  return isNaN(d) ? null : d.toISOString();
}

function money(min, max, currency = '$', period = '') {
  const fmt = n => {
    if (n == null || isNaN(n)) return null;
    if (n >= 1000) return `${currency}${Math.round(n / 1000)}k`;
    return `${currency}${n}`;
  };
  const a = fmt(min), b = fmt(max);
  if (!a && !b) return '';
  const range = a && b ? (a === b ? a : `${a}–${b}`) : (a || b);
  return period ? `${range}/${period}` : range;
}

function locLabel(list) {
  const r = Array.isArray(list) ? list.filter(Boolean) : [];
  if (!r.length) return 'Worldwide';
  if (r.some(x => /egypt/i.test(x))) return r.length > 1 ? `Egypt +${r.length - 1}` : 'Egypt';
  if (r.length > 3) return `${r.length} countries`;
  return r.join(', ');
}

/* region: which applicants can take this job */
const MENA_RE = /\b(?:mena|middle[\s-]?east|uae|emirates|saudi|qatar|kuwait|bahrain|oman|jordan|lebanon|morocco|tunisia|algeria|libya|iraq|palestine|emea|africa)\b/i;
const WORLD_RE = /^(?:remote[ :–-]+)?(?:worldwide|anywhere|all countries|no location restrictions|remote \(worldwide\)|remote \(anywhere\))$/i;
const EGYPT_RE = /(?:^|[,;/|])(\s*egypt\s*|\s*مصر\s*)(?=$|[,;/|])/i;

function regionOf(locationText) {
  const t = (locationText || '').trim();
  if (EGYPT_RE.test(t) || /^(?:cairo|alexandria|giza)\s*,\s*egypt$/i.test(t)) return 'egypt';
  if (WORLD_RE.test(t)) return 'worldwide';
  if (MENA_RE.test(t)) return 'mena';
  return 'other';
}

/* ---------------- categories (one primary per job) ---------------- */

const CAT_RULES = [
  ['teaching',   /(teacher|tutor|instructor|trainer|teaching|curriculum|educator|lecturer|professor|lehrer|dozent|erzieher)/i],
  ['healthcare', /(nurse|doctor|physician|medical|clinical|pharmac|therapist|dentist|dental|healthcare|health care|radiolog|caregiver|psycholog|veterinar|pflege|arzt|kranken)/i],
  ['legal',      /(lawyer|attorney|legal counsel|paralegal|legal|compliance officer|contract manager|jurist|anwalt)/i],
  ['finance',    /(accountant|accounting|bookkeep|finance|financial|audit|tax\b|payroll|treasur|controller|cfo|credit analyst|investment|banking|steuer|buchhalt)/i],
  ['hr',         /(recruit|talent acquisition|human resources|\bhr\b|people operations|people partner|hris|personalreferent)/i],
  ['hospitality',/(hotel|restaurant|chef|barista|waiter|waitress|housekeep|hospitality|tourism|travel agent|front desk|concierge|food service|catering|bartender|kellner|küche|gastronom)/i],
  ['logistics',  /(driver|driving|logistics|supply chain|warehouse|delivery|dispatch|fleet|procurement|shipping|freight|fahrer|lager|spedition|einkauf)/i],
  ['writing',    /(writer|editor|copywriter|translator|translation|proofread|technical writer|localization|localisation|interpreter|redakteur|übersetz)/i],
  ['design',     /(designer|ui\/ux|ux\/ui|product design|graphic design|visual design|figma|illustrator|motion design|brand design|3d artist|designer \(m)/i],
  ['data',       /(data scien|data engineer|data analyst|machine learning|ml engineer|ai engineer|artificial intelligence|\bllm\b|deep learning|nlp|business intelligence|analytics engineer|datenanal)/i],
  ['support',    /(customer support|customer service|customer success|help ?desk|support specialist|call center|technical support|client support|kundenservice|kundenbetreuung)/i],
  ['sales',      /(sales|account executive|business development|\bbdr\b|\bsdr\b|revenue|partnership|account manager|vertrieb|verkauf)/i],
  ['marketing',  /(marketing|seo\b|\bsem\b|growth|social media|brand manager|paid media|demand generation|email marketing|affiliate|community manager|content strategist|marketing)/i],
  ['admin',      /(administrative|office manager|executive assistant|virtual assistant|data entry|back office|receptionist|secretary|operations assistant|coordinator|assistenz|sachbearbeit)/i],
  ['engineering',/(civil engineer|mechanical engineer|electrical engineer|structural|manufacturing|industrial engineer|process engineer|chemical engineer|site engineer|\bhse\b|hvac|quality engineer|maintenance engineer|construction|maschinenbau|elektro)/i],
  ['it',         /(software engineer|developer|programmer|frontend|front-end|backend|back-end|full-?stack|react|vue|angular|node\.?js|\bphp\b|laravel|django|python|\bjava\b|golang|\bgo\b|ruby|rails|\.net\b|c\+\+|c#|rust|devops|\bsre\b|qa engineer|quality assurance|tester|sysadmin|system administrator|network engineer|cloud engineer|security engineer|cybersecurity|it support|it specialist|database administrator|wordpress|shopify developer|entwickler|softwareentwick)/i]
];

function catOf(text) {
  for (const [id, re] of CAT_RULES) if (re.test(text)) return id;
  return 'other';
}

/* ---------------- sources ---------------- */

async function fetchRemoteOK() {
  const data = await getJSON('https://remoteok.com/api');
  const rows = Array.isArray(data) ? data.slice(1) : [];
  return rows.map(j => ({
    id: `remoteok:${j.id}`,
    title: j.position,
    company: j.company,
    logo: '',
    url: j.url,
    source: 'remoteok',
    remote: true,
    location: j.location || 'Remote',
    postedAt: toISO(j.date) || toISO(j.epoch),
    salary: money(j.salary_min, j.salary_max, '$', 'yr'),
    tags: j.tags || [],
    desc: strip(j.description).slice(0, 280)
  }));
}

async function fetchRemotive() {
  const data = await getJSON('https://remotive.com/api/remote-jobs');
  const rows = data.jobs || [];
  return rows.map(j => ({
    id: `remotive:${j.id}`,
    title: j.title,
    company: j.company_name,
    logo: j.company_logo || j.company_logo_url || '',
    url: j.url,
    source: 'remotive',
    remote: true,
    location: j.candidate_required_location || 'Worldwide',
    postedAt: toISO(j.publication_date),
    salary: (j.salary || '').trim(),
    tags: [...(j.tags || []), j.category].filter(Boolean),
    desc: strip(j.description).slice(0, 280)
  }));
}

async function fetchJobicy() {
  const rows = new Map();
  const url = new URL('https://jobicy.com/api/jobs?count=100');
  for (const geo of ['', 'anywhere']) {
    url.searchParams.delete('cursor');
    if (geo) url.searchParams.set('geo', geo);
    for (let page = 0; page < (geo ? 2 : 7); page++) {
      const result = await getJSON(url);
      if (!Array.isArray(result.jobs)) throw new Error('Invalid Jobicy feed');
      for (const j of result.jobs) if (Number.isSafeInteger(j.id)) rows.set(j.id, j);
      if (!result.nextCursor) break;
      url.searchParams.set('cursor', result.nextCursor);
    }
  }
  const ids = [...rows.keys()];
  const active = [];
  for (let i = 0; i < ids.length; i += 100) {
    const result = await getJSON(`https://jobicy.com/api/jobs/status?ids=${ids.slice(i, i+100).join(',')}`);
    if (!Array.isArray(result.jobs)) throw new Error('Invalid Jobicy status response');
    for (const j of result.jobs) if (j.status === 'active' && rows.has(j.id)) active.push(rows.get(j.id));
  }
  return active.map(j => ({
    id: `jobicy:${j.id}`,
    title: j.jobTitle,
    company: j.companyName,
    logo: j.companyLogo || '',
    url: j.url,
    source: 'jobicy',
    remote: true,
    location: j.jobGeo || 'Unspecified',
    postedAt: toISO(j.pubDate),
    expiry: toISO(j.expiryDate),
    salary: money(j.annualSalaryMin, j.annualSalaryMax, j.salaryCurrency === 'USD' || !j.salaryCurrency ? '$' : `${j.salaryCurrency} `, 'yr'),
    tags: [...(j.jobIndustry || []), ...(j.jobType || []), ...(j.jobLevel || [])],
    desc: strip(j.jobExcerpt || j.jobDescription).slice(0, 280)
  }));
}

async function fetchHimalayas() {
  const queries = [
    'https://himalayas.app/jobs/api/search?country=Egypt&limit=20&page=',
    'https://himalayas.app/jobs/api/search?worldwide=true&limit=20&page='
  ];
  const pages = [1, 2, 3, 4, 5, 6, 7, 8];
  const rows = [];
  for (const q of queries) {
    for (const pg of pages) {
      try {
        const d = await getJSON(q + pg);
        const got = d.jobs || [];
        rows.push(...got);
        if (got.length < 20) break;
      } catch (e) { console.warn('himalayas page:', e.message); break; }
    }
  }
  const seen = new Set();
  return rows.filter(j => j && j.guid && !seen.has(j.guid) && seen.add(j.guid)).map(j => ({
    id: `himalayas:${j.guid}`,
    title: j.title,
    company: j.companyName,
    logo: j.companyLogo || '',
    url: j.applicationLink || `https://himalayas.app/jobs/${j.guid}`,
    source: 'himalayas',
    remote: true,
    location: locLabel(j.locationRestrictions),
    restrictions: j.locationRestrictions || [],
    postedAt: toISO(j.pubDate),
    expiry: toISO(j.expiryDate),
    salary: money(j.minSalary, j.maxSalary, j.currency === 'USD' || !j.currency ? '$' : `${j.currency} `, j.salaryPeriod === 'hourly' ? 'hr' : j.salaryPeriod === 'monthly' ? 'mo' : 'yr'),
    tags: [...(j.categories || []), ...(j.parentCategories || []), ...(j.seniority || [])],
    desc: strip(j.excerpt || j.description).slice(0, 280)
  }));
}

async function fetchArbeitnow() {
  const data = await getJSON('https://www.arbeitnow.com/api/job-board-api');
  const rows = data.data || [];
  return rows.map(j => ({
    id: `arbeitnow:${j.slug}`,
    title: j.title,
    company: j.company_name,
    logo: '',
    url: j.url,
    source: 'arbeitnow',
    remote: j.remote === true,
    location: j.location || (j.remote === true ? 'Remote (EU)' : 'Germany'),
    postedAt: toISO(j.created_at),
    salary: '',
    tags: [...(j.tags || []), ...(j.job_types || [])],
    desc: strip(j.description).slice(0, 280)
  }));
}

const FETCHERS = [
  ['remoteok', fetchRemoteOK],
  ['jobicy', fetchJobicy],
  ['arbeitnow', fetchArbeitnow]
];

/* ---------------- main ---------------- */

const errors = [];
const collected = [];

for (const [key, fn] of FETCHERS) {
  try {
    const rows = await fn();
    console.log(`✓ ${key}: ${rows.length} خام`);
    collected.push(...rows);
  } catch (err) {
    console.warn(`✗ ${key}: ${err.message}`);
    errors.push(`${key}: ${err.message}`);

  }
}

if (!collected.length) throw new Error('No feed returned jobs; keep the previous publication and signal failure.');
const now = Date.now();
const cutoff = now - MAX_AGE_DAYS * 864e5;
const seen = new Set();
const jobs = [];

for (const raw of collected) {
  if (!raw || !raw.title || !raw.company || !raw.url) continue;
  let url;
  try { url = new URL(raw.url); } catch { continue; }
  if (url.protocol !== 'https:' || url.username || url.password) continue;
  if (raw.source === 'remoteok' && (url.hostname.toLowerCase() !== 'remoteok.com' || !url.pathname.startsWith('/remote-jobs/'))) continue;
  if (raw.source === 'jobicy' && (url.hostname !== 'jobicy.com' || !url.pathname.startsWith('/jobs/'))) continue;
  if (raw.expiry && Date.parse(raw.expiry) < now) continue;
  const posted = raw.postedAt;
  if (!posted || !Number.isFinite(Date.parse(posted)) || Date.parse(posted) < cutoff) continue;

  const key = `${norm(raw.company)}|${norm(raw.title)}`;
  if (seen.has(key)) continue;
  seen.add(key);

  const haystack = `${raw.title} ${(raw.tags || []).join(' ')}`;
  jobs.push({
    id: raw.id,
    title: String(raw.title).trim().slice(0, 160),
    company: String(raw.company).trim().slice(0, 90),
    logo: raw.logo || '',
    url: raw.url,
    source: raw.source,
    remote: raw.remote !== false,
    location: String(raw.location || 'Remote').slice(0, 90),
    region: regionOf(raw.location, raw.restrictions),
    cat: catOf(haystack),
    salary: raw.salary || '',
    postedAt: posted,
    tags: [...new Set((raw.tags || []).map(t => String(t).trim()).filter(Boolean))].slice(0, 8),
    desc: raw.desc || ''
  });
}

jobs.sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt));
// Preserve explicitly Egypt/worldwide jobs before applying the page size cap.
// The resulting display remains newest first.
const egypt = jobs.filter(j => j.region === 'egypt' || j.region === 'worldwide').slice(0, 200);
const preferredIds = new Set(egypt.map(j => j.id));
const capped = [...egypt, ...jobs.filter(j => !preferredIds.has(j.id)).slice(0, MAX_JOBS - egypt.length)]
  .sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt));

const counts = {};
for (const j of capped) counts[j.source] = (counts[j.source] || 0) + 1;

const payload = {
  generatedAt: new Date().toISOString(),
  total: capped.length,
  sources: Object.keys(SOURCE_META)
    .filter(k => counts[k])
    .map(k => ({ key: k, name: SOURCE_META[k].name, home: SOURCE_META[k].home, count: counts[k], remoteOnly: SOURCE_META[k].remoteOnly })),
  errors,
  jobs: capped
};

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(payload), 'utf8');
console.log(`\n→ ${capped.length} وظيفة بعد الدمج والفلترة (${Object.entries(counts).map(([k, v]) => `${k}:${v}`).join(', ')})`);
if (errors.length) console.log('أخطاء:', errors.join(' | '));
