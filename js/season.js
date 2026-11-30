/* Season calendar — finviz snapshots (earnings preview / earnings / dividends /
 * economic), served as static JSON on this origin. Default tab: Dividends.
 * Data is lazy-loaded once per tab; times render in UTC+8 (epoch from scraper).
 */
'use strict';

const SEASON_TABS = {
  preview:   { file: 'data/season.json' },
  earnings:  { file: 'data/earnings.json' },
  dividends: { file: 'data/dividends.json' },
  economic:  { file: 'data/economic.json' },
};
const seasonCache = {};
let seasonActive = 'dividends';

const $s = sel => document.querySelector(sel);
const escH = s => String(s ?? '').replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const fmtCap = v => v == null ? '' :
  v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'T' :
  v >= 1e3 ? '$' + (v / 1e3).toFixed(1) + 'B' : '$' + v.toFixed(0) + 'M';
const fmtDay = iso => {
  const d = new Date(String(iso).slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return escH(iso);
  return escH(d.toLocaleDateString('en-GB', {
    weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC',
  }));
};
const fmtT = ep => {
  if (!ep) return '';
  const d = new Date(ep * 1000);
  return d.toLocaleDateString('en-GB', { month: 'short', day: '2-digit', timeZone: 'Asia/Hong_Kong' }) + ' ' +
         d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Hong_Kong' });
};
const num = v => v == null ? '—' : escH(v);
const pct = v => v == null ? '—' : Number(v).toFixed(2) + '%';
const surprise = v => v == null ? '' :
  `<span class="${v >= 0 ? 'up' : 'down'}">${v >= 0 ? '+' : ''}${Number(v).toFixed(1)}%</span>`;
const meta = (label, value) => `<span>${escH(label)} <b>${value}</b></span>`;

function table(cols, rows) {
  return `<div class="s-table-wrap"><table class="s-table"><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead>` +
         `<tbody>${rows}</tbody></table></div>`;
}

function dayHeader(day, count, noun) {
  return `<header class="s-day"><span class="s-day-title">${fmtDay(day)}</span>` +
         `<span class="s-count">${count} ${noun}</span></header>`;
}

function groupBy(entries, keyFn) {
  const byDate = {};
  for (const e of entries) {
    const key = keyFn(e);
    (byDate[key] = byDate[key] || []).push(e);
  }
  return byDate;
}

function renderPreview(d) {
  const byDate = groupBy(d.entries, e => String(e.date).slice(0, 10));
  return Object.keys(byDate).sort().map(day => {
    const items = byDate[day];
    const n = (d.totalsPerDay || {})[day] ?? items.length;
    const tiles = items.map(e => {
      const surprisePct = e.epsActual != null && e.epsEstimate
        ? (e.epsActual - e.epsEstimate) / Math.abs(e.epsEstimate) * 100
        : null;
      return `<article class="ticker-tile">
        <div class="tt-top"><span class="tt-ticker">${escH(e.ticker)}</span><span class="tt-cap">${fmtCap(e.marketCap)}</span></div>
        <div class="tt-company">${escH(e.company)}</div>
        <div class="tt-meta">
          ${meta('EPS est', num(e.epsEstimate))}
          ${meta('EPS act', num(e.epsActual))}
          ${meta('Surprise', surprise(surprisePct) || '—')}
        </div>
      </article>`;
    }).join('');
    return `<section class="s-group">${dayHeader(day, n, 'reports')}<div class="ticker-grid">${tiles}</div></section>`;
  }).join('');
}

function renderEarnings(d) {
  const rows = [...d.entries].sort((a, b) => (a.epoch || 0) - (b.epoch || 0)).map(e => `<tr>
    <td class="t">${fmtT(e.epoch)}</td><td class="tk">${escH(e.ticker)}</td><td>${escH(e.company)}</td>
    <td class="r">${fmtCap(e.marketCap)}</td><td class="r">${num(e.epsEstimate)}</td>
    <td class="r">${num(e.epsActual)}</td><td class="r">${surprise(e.epsSurprise)}</td>
  </tr>`).join('');
  return table(['Date · UTC+8', 'Ticker', 'Company', 'Mkt cap', 'EPS est', 'EPS act', 'Surprise'], rows);
}

function renderDividends(d) {
  const byDate = groupBy(d.entries, e => String(e.exdate).slice(0, 10));
  return Object.keys(byDate).sort().map(day => {
    const items = byDate[day];
    const tiles = items.map(e => `<article class="ticker-tile">
      <div class="tt-top"><span class="tt-ticker">${escH(e.ticker)}</span><span class="tt-cap">${e.yield == null ? '—' : pct(e.yield)}</span></div>
      <div class="tt-company">${escH(e.company)}</div>
      <div class="tt-meta">
        ${meta('Dividend', num(e.ordinary))}
        ${meta('Special', e.special ? num(e.special) : '—')}
      </div>
    </article>`).join('');
    return `<section class="s-group">${dayHeader(day, items.length, 'ex-dividend')}<div class="ticker-grid">${tiles}</div></section>`;
  }).join('');
}

function renderEconomic(d) {
  const rows = [...d.entries].sort((a, b) => (a.epoch || 0) - (b.epoch || 0)).map(e => `<tr>
    <td class="t">${fmtT(e.epoch)}</td><td>${escH(e.event)}</td><td>${escH(e.category)}</td>
    <td class="imp imp${e.importance}">${'●'.repeat(e.importance || 0)}${'○'.repeat(3 - (e.importance || 0))}</td>
    <td class="r">${num(e.actual)}</td><td class="r">${num(e.forecast)}</td><td class="r">${num(e.previous)}</td>
  </tr>`).join('');
  return table(['Date · UTC+8', 'Event', 'Category', 'Impact', 'Actual', 'Forecast', 'Previous'], rows);
}

async function activateSeasonTab(tab) {
  seasonActive = tab;
  document.querySelectorAll('#season-tabs button').forEach(b =>
    b.classList.toggle('active', b.dataset.tab === tab));
  const body = $s('#season-body');
  body.innerHTML = '<p class="season-empty">Loading…</p>';
  try {
    if (!seasonCache[tab]) {
      const r = await fetch(SEASON_TABS[tab].file, { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      seasonCache[tab] = await r.json();
    }
    const d = seasonCache[tab];
    $s('#season-updated').textContent = 'Updated ' + (d.updated || '').replace('T', ' ').replace('Z', 'Z');
    body.innerHTML = { preview: renderPreview, earnings: renderEarnings,
                       dividends: renderDividends, economic: renderEconomic }[tab](d);
  } catch (err) {
    body.innerHTML = `<p class="season-empty">Data unavailable (${escH(err.message)}) — snapshots refresh twice weekly.</p>`;
  }
}

const EVENT_FILTER_BY_TAB = {
  preview: 'preview',
  earnings: 'earnings',
  dividends: 'dividends',
  economic: 'economic',
};
const SEASON_LABELS = {
  preview: 'Earnings Preview',
  earnings: 'Earnings',
  dividends: 'Dividends',
  economic: 'Economic',
};

function updateSeasonToggleLabel(tab) {
  $s('#season-toggle').textContent = `▽ ${SEASON_LABELS[tab] || 'Season'} ▽`;
}

async function openSeasonInEvents(tab) {
  seasonObserver.disconnect();
  await activateSeasonTab(tab);
  updateSeasonToggleLabel(tab);
  if (window.setEventFilter) {
    window.setEventFilter(EVENT_FILTER_BY_TAB[tab] || 'all', true);
  }
}

$s('#season-tabs').addEventListener('click', e => {
  const b = e.target.closest('button[data-tab]');
  if (b) openSeasonInEvents(b.dataset.tab);
});
const seasonObserver = new IntersectionObserver((entries, observer) => {
  if (entries.some(entry => entry.isIntersecting)) {
    observer.disconnect();
    activateSeasonTab(seasonActive).then(() => updateSeasonToggleLabel(seasonActive));
  }
}, { rootMargin: '120px 0px' });
seasonObserver.observe($s('#season'));

$s('#season-toggle').addEventListener('click', () => {
  openSeasonInEvents(seasonActive);
});
