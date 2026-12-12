#!/usr/bin/env node
/**
 * Pengambil & Validator Hasil Resmi 4 Pasaran Toto (Publik, Tanpa Login/CAPTCHA)
 * - HongKong Lotto 4D : https://hongkonglotto.com/past_draw
 * - King Kong 4D      : https://www.kingkongpools.com/results
 * - Toto Macau 4D & 5D: https://livedrawmacaupools.page/
 *
 * Hanya membaca halaman publik standar; jika sebuah situs mengembalikan
 * tantangan anti-bot / CAPTCHA / blokir, status dicatat sebagai "blocked"
 * dan data sebelumnya tetap dipertahankan dengan aman.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'results.json');

const SOURCES = {
  macau4d: 'https://livedrawmacaupools.page/',
  ttm5d:   'https://livedrawmacaupools.page/',
  kk4d:    'https://www.kingkongpools.com/results',
  hk4d:    'https://hongkonglotto.com/past_draw'
};

const ID_MONTHS = {
  jan: '01', feb: '02', mar: '03', apr: '04', mei: '05', may: '05',
  jun: '06', jul: '07', agt: '08', aug: '08', agu: '08',
  sep: '09', okt: '10', oct: '10', nov: '11', des: '12', dec: '12'
};

function nowWibString() {
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

async function fetchPublicHtml(url, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; TotoStatsUpdater/1.0)',
        'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8'
      }
    });
    const text = await res.text();
    const lower = text.toLowerCase();
    const isBotChallenge =
      res.status === 403 ||
      res.status === 503 ||
      lower.includes('cf-turnstile') ||
      lower.includes('g-recaptcha') ||
      lower.includes('just a moment...') ||
      lower.includes('verify you are human');
    if (isBotChallenge) {
      return { ok: false, status: 'blocked', httpStatus: res.status, error: 'Tantangan anti-bot/CAPTCHA terdeteksi — butuh input manual.' };
    }
    if (!res.ok) {
      return { ok: false, status: 'error', httpStatus: res.status, error: `HTTP ${res.status}` };
    }
    return { ok: true, status: 'ok', httpStatus: res.status, html: text };
  } catch (err) {
    return { ok: false, status: 'error', error: err?.name === 'AbortError' ? 'Timeout' : String(err?.message || err) };
  } finally {
    clearTimeout(timer);
  }
}

function stripTags(s) {
  return s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
}

function parseIndoDate(raw) {
  // Example: "12 Des 2026" or "11 DEC 2026"
  const m = raw.trim().match(/^(\d{1,2})\s+([A-Za-z]{3,})\s+(20\d{2})$/);
  if (!m) return null;
  const mon = ID_MONTHS[m[2].slice(0, 3).toLowerCase()];
  if (!mon) return null;
  return `${m[3]}-${mon}-${m[1].padStart(2, '0')}`;
}

function parseMacauTable(html, maxDays = 40) {
  const rows = html.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
  const macau4d = [];
  const ttm5d = [];
  // Columns: [0]=TGL, [1]=HARI, [2]=00.01, [3]=13.00, [4]=16.00, [5]=19.00, [6]=22.00, [7]=23.00, [8]=15.15(5D), [9]=21.15(5D)
  const slots4d = [
    { col: 2, s: '00', time: '00:01:00' },
    { col: 3, s: '13', time: '13:00:00' },
    { col: 4, s: '16', time: '16:00:00' },
    { col: 5, s: '19', time: '19:00:00' },
    { col: 6, s: '22', time: '22:00:00' },
    { col: 7, s: '23', time: '23:00:00' }
  ];
  const slots5d = [
    { col: 8, s: '15', time: '15:15:00' },
    { col: 9, s: '21', time: '21:15:00' }
  ];

  let dayCount = 0;
  for (const row of rows) {
    const cellMatches = [...row.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)];
    if (cellMatches.length < 10) continue;
    const cells = cellMatches.map((c) => stripTags(c[1]));
    const isoDate = parseIndoDate(cells[0]);
    if (!isoDate) continue;
    dayCount++;
    if (dayCount > maxDays) break;

    for (const sl of slots4d) {
      const val = (cells[sl.col] || '').replace(/\s+/g, '');
      if (/^\d{4}$/.test(val)) {
        macau4d.push({ dtWib: `${isoDate} ${sl.time}`, s: sl.s, n: val });
      }
    }
    for (const sl of slots5d) {
      const val = (cells[sl.col] || '').replace(/\s+/g, '');
      if (/^\d{5}$/.test(val)) {
        ttm5d.push({ dtWib: `${isoDate} ${sl.time}`, s: sl.s, n: val });
      }
    }
  }
  return { macau4d, ttm5d };
}

function parseKingKong(html, maxRecords = 80) {
  const m = html.match(/(\[\{"id":"\d+","periode":[\s\S]*?\}\])/);
  if (!m) return [];
  const arr = JSON.parse(m[1]);
  const out = [];
  for (const item of arr.slice(0, maxRecords)) {
    const num = String(item.result || '').trim();
    const periode = parseInt(item.periode, 10);
    const date = String(item.date || '').trim();
    if (!/^\d{4}$/.test(num) || !Number.isFinite(periode) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const jam = String(item.jam || '').trim();
    const hour = parseInt(jam.split(':')[0], 10);
    const s = hour >= 20 ? '21' : '15';
    const dtWib = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}$/.test(String(item.created_at || ''))
      ? String(item.created_at)
      : `${date} ${jam.length === 5 ? jam + ':00' : (s === '21' ? '23:30:00' : '17:00:00')}`;
    out.push({ p: periode, s, dtWib, n: num });
  }
  return out;
}

function parseHongKongLotto(html) {
  const idx = html.indexOf('Our Past Draws');
  const chunk = idx >= 0 ? html.slice(idx) : html;
  const re = /(?:MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY)\s*,\s*(\d{1,2}\s+[A-Z]{3}\s+20\d{2})/gi;
  const matches = [...chunk.matchAll(re)];
  const out = [];
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index;
    const end = i + 1 < matches.length ? matches[i + 1].index : chunk.length;
    const block = chunk.slice(start, end);
    const isoDate = parseIndoDate(matches[i][1]);
    if (!isoDate) continue;
    const digits = [...block.matchAll(/Property 1=(\d)\.png/g)].map((x) => x[1]);
    if (digits.length < 4) continue;
    const p1 = digits.slice(0, 4).join('');
    const p2 = digits.length >= 8 ? digits.slice(4, 8).join('') : undefined;
    const p3 = digits.length >= 12 ? digits.slice(8, 12).join('') : undefined;
    if (!/^\d{4}$/.test(p1)) continue;
    const entry = { s: '23', dtWib: `${isoDate} 23:00:00`, n: p1 };
    if (p2 && /^\d{4}$/.test(p2)) entry.p2 = p2;
    if (p3 && /^\d{4}$/.test(p3)) entry.p3 = p3;
    out.push(entry);
  }
  return out;
}

function dedupeAndSortByDate(existing, incoming, keyFn, limit = 120) {
  const map = new Map();
  for (const row of existing || []) {
    map.set(keyFn(row), { ...row });
  }
  let added = 0;
  let updated = 0;
  for (const row of incoming || []) {
    const k = keyFn(row);
    const prev = map.get(k);
    if (!prev) {
      map.set(k, { ...row });
      added++;
    } else {
      // Preserve period or extra fields if incoming lacks them; update official number if changed
      const merged = { ...prev, ...row };
      if (prev.p && !row.p) merged.p = prev.p;
      if (prev.dtWib && row.dtWib && prev.dtWib.slice(0, 10) === row.dtWib.slice(0, 10) && prev.dtWib.slice(11) !== '00:00:00' && row.dtWib.endsWith(':00')) {
        // Keep exact second timestamp if already known
        if (prev.n === row.n) merged.dtWib = prev.dtWib;
      }
      if (prev.n !== merged.n || prev.p2 !== merged.p2 || prev.p3 !== merged.p3) updated++;
      map.set(k, merged);
    }
  }
  const sorted = [...map.values()].sort((a, b) => b.dtWib.localeCompare(a.dtWib)).slice(0, limit);
  return { list: sorted, added, updated };
}

function assignSequentialPeriods(list, anchorDateSlot, anchorPeriod, keyFn) {
  // Works on newest-first sorted list; computes period by index distance from known anchor
  const asc = [...list].reverse();
  let anchorIdx = asc.findIndex((r) => keyFn(r) === anchorDateSlot);
  if (anchorIdx === -1) {
    // Fallback: use any existing item that already has numeric p
    anchorIdx = asc.findIndex((r) => Number.isFinite(r.p));
    if (anchorIdx !== -1) anchorPeriod = asc[anchorIdx].p;
  }
  if (anchorIdx !== -1) {
    for (let i = 0; i < asc.length; i++) {
      asc[i].p = anchorPeriod + (i - anchorIdx);
    }
  } else {
    for (let i = 0; i < asc.length; i++) {
      asc[i].p = i + 1;
    }
  }
  return asc.reverse();
}

async function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  let prev = { markets: { macau4d: [], ttm5d: [], kk4d: [], hk4d: [] }, status: {} };
  if (fs.existsSync(DATA_FILE)) {
    try {
      prev = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    } catch {
      console.warn('Gagal membaca results.json lama, mulai dari kosong.');
    }
  }

  const checkedAtWib = nowWibString();
  const status = {};
  const markets = {
    macau4d: prev.markets?.macau4d || [],
    ttm5d:   prev.markets?.ttm5d || [],
    kk4d:    prev.markets?.kk4d || [],
    hk4d:    prev.markets?.hk4d || []
  };

  // 1. Toto Macau 4D & 5D
  const mcRes = await fetchPublicHtml(SOURCES.macau4d);
  if (mcRes.ok) {
    const parsed = parseMacauTable(mcRes.html, 35);
    const keySlot = (r) => `${r.dtWib.slice(0, 10)}_${r.s}`;

    const m4 = dedupeAndSortByDate(markets.macau4d, parsed.macau4d, keySlot, 120);
    // Anchor: 2026-12-10 19:00 (7997) -> sequential numbering newest-first
    markets.macau4d = assignSequentialPeriods(m4.list, '2026-12-10_19', 100, keySlot);
    status.macau4d = {
      status: parsed.macau4d.length ? 'ok' : 'empty',
      source: SOURCES.macau4d,
      fetched: parsed.macau4d.length,
      added: m4.added,
      updated: m4.updated,
      latest: markets.macau4d[0] || null,
      checkedAtWib
    };

    const m5 = dedupeAndSortByDate(markets.ttm5d, parsed.ttm5d, keySlot, 100);
    // Anchor verified from user screenshot: 2026-12-10_21 (36046) = periode 3740
    markets.ttm5d = assignSequentialPeriods(m5.list, '2026-12-10_21', 3740, keySlot);
    status.ttm5d = {
      status: parsed.ttm5d.length ? 'ok' : 'empty',
      source: SOURCES.ttm5d,
      fetched: parsed.ttm5d.length,
      added: m5.added,
      updated: m5.updated,
      latest: markets.ttm5d[0] || null,
      checkedAtWib
    };
  } else {
    status.macau4d = { status: mcRes.status, source: SOURCES.macau4d, error: mcRes.error, checkedAtWib };
    status.ttm5d   = { status: mcRes.status, source: SOURCES.ttm5d, error: mcRes.error, checkedAtWib };
  }

  // 2. King Kong 4D
  const kkRes = await fetchPublicHtml(SOURCES.kk4d);
  if (kkRes.ok) {
    const parsedKk = parseKingKong(kkRes.html, 80);
    const keyKk = (r) => `p_${r.p}`;
    const kk = dedupeAndSortByDate(markets.kk4d, parsedKk, keyKk, 100);
    markets.kk4d = kk.list.sort((a, b) => b.p - a.p);
    status.kk4d = {
      status: parsedKk.length ? 'ok' : 'empty',
      source: SOURCES.kk4d,
      fetched: parsedKk.length,
      added: kk.added,
      updated: kk.updated,
      latest: markets.kk4d[0] || null,
      checkedAtWib
    };
  } else {
    status.kk4d = { status: kkRes.status, source: SOURCES.kk4d, error: kkRes.error, checkedAtWib };
  }

  // 3. HongKong Lotto 4D
  const hkRes = await fetchPublicHtml(SOURCES.hk4d);
  if (hkRes.ok) {
    const parsedHk = parseHongKongLotto(hkRes.html);
    const keyHk = (r) => r.dtWib.slice(0, 10);
    const hk = dedupeAndSortByDate(markets.hk4d, parsedHk, keyHk, 100);
    // Anchor verified from user screenshot: 2026-12-09 (0023) = draw 872
    markets.hk4d = assignSequentialPeriods(hk.list, '2026-12-09', 872, keyHk);
    status.hk4d = {
      status: parsedHk.length ? 'ok' : 'empty',
      source: SOURCES.hk4d,
      fetched: parsedHk.length,
      added: hk.added,
      updated: hk.updated,
      latest: markets.hk4d[0] || null,
      checkedAtWib
    };
  } else {
    status.hk4d = { status: hkRes.status, source: SOURCES.hk4d, error: hkRes.error, checkedAtWib };
  }

  const prevMarketsJson = JSON.stringify(prev.markets || {});
  const nextMarketsJson = JSON.stringify(markets);
  const hasMarketChange = prevMarketsJson !== nextMarketsJson || !fs.existsSync(DATA_FILE) || process.argv.includes('--force');

  const output = {
    schemaVersion: 1,
    updatedAtWib: checkedAtWib,
    updatedAtUtc: new Date().toISOString(),
    sources: SOURCES,
    status,
    markets
  };

  if (hasMarketChange) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(output, null, 2) + '\n', 'utf8');
  }

  console.log(`Sinkronisasi selesai (${checkedAtWib} WIB) | perubahan data: ${hasMarketChange ? 'ADA' : 'TIDAK ADA'}`);
  for (const [k, st] of Object.entries(status)) {
    const lat = st.latest ? `#${st.latest.p} ${st.latest.dtWib} => ${st.latest.n}` : '-';
    console.log(`  - ${k.padEnd(8)} [${st.status}] fetched=${st.fetched || 0} | terbaru: ${lat}${st.error ? ' | err: ' + st.error : ''}`);
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
