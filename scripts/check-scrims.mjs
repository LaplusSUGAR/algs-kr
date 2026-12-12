// Read-only feasibility check. Never publish unconfirmed times to the official schedule.
import { pathToFileURL } from 'node:url';
import { UA } from './lib.mjs';

export const source = 'https://apexdrop.gg/schedule';
const kst = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' });

function mountainLabel(iso) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Denver', weekday: 'short', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(new Date(iso)).replace(/\s+/g, ' ');
}

export function checkScrims(html) {
  const text = html.replaceAll('\\"', '"');
  const times = new Map();
  for (const [, iso, label] of text.matchAll(/"iso":"([^"]+)","fallback":"([^"]+)"/g)) {
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(iso) || !Number.isFinite(Date.parse(iso))) continue;
    if (!times.has(label)) times.set(label, new Set());
    times.get(label).add(iso);
  }
  const rows = [];
  for (const [, tr] of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m =>
      m[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim());
    if (cells[1] !== 'SCRIM') continue;
    if (cells.length !== 4 || !cells.every(Boolean)) throw new Error('스크림 표 형식 변경');
    const [display, , region, matchup] = cells;
    const label = display.replace(/ MT$/, '');
    const candidates = [...(times.get(label) || [])];
    const iso = candidates.length === 1 ? candidates[0] : null;
    const status = !iso || label === display ? 'unverified'
      : mountainLabel(iso) === label ? 'provisional' : 'time-conflict';
    rows.push({ display, region, matchup, status, start: status === 'provisional' ? iso : null,
      candidateUtc: iso, candidateKst: iso ? kst.format(new Date(iso)) : null, participants: null, results: null });
  }
  if (!rows.length) throw new Error('스크림 일정 없음 또는 표 형식 변경');
  return rows;
}

async function main() {
  const res = await fetch(source, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const rows = checkScrims(await res.text());
  console.log(JSON.stringify({ source, responseDate: res.headers.get('date'), count: rows.length,
    conflicts: rows.filter(r => r.status === 'time-conflict').length, rows }, null, 2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
