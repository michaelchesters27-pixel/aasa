const state = {
  config: null,
  health: null,
  scan: null,
  zones: [],
  history: [],
  lastLoaded: null,
  loading: false,
};

const $ = (id) => document.getElementById(id);
const content = $('content');
const errorBox = $('error');

function fmt(n, d = 2) {
  const x = Number(n);
  return Number.isFinite(x) ? x.toLocaleString(undefined, { maximumFractionDigits: d }) : '—';
}
function money(n) { return Number.isFinite(Number(n)) ? `$${fmt(Number(n), 2)}` : '—'; }
function score(n) { return Number.isFinite(Number(n)) ? `${Math.round(Number(n))}/100` : '—'; }
function pct(n) { return `${Math.round(Number(n) || 0)}%`; }
function dt(v) { if (!v) return '—'; try { return new Date(v).toLocaleString(); } catch { return '—'; } }
function dist(n) { return Number.isFinite(Number(n)) ? `$${fmt(Math.abs(Number(n)), 0)} away` : '—'; }
function esc(v) { return String(v ?? '').replace(/[&<>'"]/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[ch])); }
function badgeClass(v) {
  const s = String(v || '').toLowerCase();
  if (s.includes('bull') || s.includes('buy') || s.includes('demand') || s.includes('confirmed') || s === 'true') return 'good';
  if (s.includes('bear') || s.includes('sell') || s.includes('supply') || s === 'false') return 'bad';
  if (s.includes('wait') || s.includes('hunt') || s.includes('neutral') || s.includes('mixed')) return 'warn';
  return 'neutral';
}
function setError(message) {
  if (!message) { errorBox.classList.add('hidden'); errorBox.textContent = ''; return; }
  errorBox.textContent = message;
  errorBox.classList.remove('hidden');
}

async function getJson(url, options = {}) {
  const res = await fetch(url, { cache: 'no-store', ...options });
  const text = await res.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  if (!res.ok) throw new Error(data?.error || data?.message || text || `Request failed: ${res.status}`);
  return data;
}

async function supabaseRest(path) {
  const { supabaseUrl, supabaseAnonKey } = state.config || {};
  if (!supabaseUrl || !supabaseAnonKey) throw new Error('Missing Supabase dashboard config. Check VITE_SUPABASE_URL/SUPABASE_URL and VITE_SUPABASE_ANON_KEY/SUPABASE_ANON_KEY in Netlify.');
  const url = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/${path}`;
  const res = await fetch(url, {
    cache: 'no-store',
    headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${supabaseAnonKey}`, 'Content-Type': 'application/json' },
  });
  const text = await res.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  if (!res.ok) throw new Error(data?.message || data?.error || text || `Supabase request failed ${res.status}`);
  return data;
}

function metric(label, value, tone = 'neutral') {
  return `<div class="card metric"><div class="metricIcon ${tone}">●</div><span>${esc(label)}</span><h3 class="${tone}">${esc(value)}</h3></div>`;
}
function bar(label, value, tone) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  return `<div><div class="barLabel"><span>${esc(label)}</span><b>${Math.round(v)}%</b></div><div class="barTrack"><div class="barFill ${tone}" style="width:${v}%"></div></div></div>`;
}
function zoneCard(z, index) {
  const tone = z.type === 'demand' ? 'good' : 'bad';
  const inactive = z.status !== 'active' ? ' zoneMuted' : '';
  return `<article class="zone${inactive}">
    <div class="zoneTop"><span class="${tone}">#${index + 1} ${esc(String(z.type || '').toUpperCase())}</span><b class="${tone}">${score(z.score)}</b></div>
    <div class="priceRange">${money(z.low)} — ${money(z.high)}</div>
    <p>${esc(z.reason || '')}</p>
    <div class="chips">
      <small>${esc(z.reactions || 0)} reaction(s)</small>
      <small>${esc(z.successful_reactions || 0)} proven</small>
      <small>${esc(z.timeframe || '—')}</small>
      <small class="${badgeClass(z.status)}">${esc(z.status || 'active')}</small>
    </div>
  </article>`;
}
function tfBox(row) {
  return `<div class="tfBox">
    <div class="tfTop"><b>${esc(row.timeframe)}</b><span class="${badgeClass(row.bias)}">${esc(row.bias)}</span></div>
    <div class="tfScore">${score(row.confidence)}</div>
    <p>${esc(row.reason || 'mixed conditions')}</p>
    <small>${esc(row.event || 'no structure break')} · ${esc(row.sweep || 'no sweep')}</small>
  </div>`;
}
function level(label, value) { return `<div><span>${esc(label)}</span><b>${value}</b></div>`; }

function render() {
  const scan = state.scan || {};
  const zones = state.zones || [];
  const mtf = scan.timeframe_agreement || {};
  const rows = Array.isArray(mtf.rows) ? mtf.rows : [];
  const targets = scan.smart_money_targets || {};
  const primaryTarget = targets.primary || null;
  const sweep = scan.liquidity_sweep || null;
  const demandZones = zones.filter(z => z.type === 'demand').sort((a, b) => Number(b.score || 0) - Number(a.score || 0));
  const supplyZones = zones.filter(z => z.type === 'supply').sort((a, b) => Number(b.score || 0) - Number(a.score || 0));
  const activeDemand = demandZones.filter(z => z.status === 'active');
  const activeSupply = supplyZones.filter(z => z.status === 'active');
  const bestDemand = activeDemand[0] || demandZones[0];
  const bestSupply = activeSupply[0] || supplyZones[0];
  const verdict = scan.verdict || 'NO DATA YET';
  const health = state.health || {};

  content.innerHTML = `
    <section class="hero">
      <div class="card verdictCard">
        <div class="cardHead"><span>🧠</span><span>Machine verdict</span></div>
        <h2 class="${badgeClass(verdict)}">${esc(verdict)}</h2>
        <p>${esc(scan.smart_money_narrative || scan.explanation || 'No scan yet. Once the scheduled Netlify function runs, this board will fill automatically.')}</p>
        <div class="miniMeta"><span>Last scan: ${dt(scan.created_at)}</span><span>Dashboard refresh: ${state.lastLoaded ? state.lastLoaded.toLocaleTimeString() : '—'}</span><span>Version: V2.2 static no-build</span></div>
      </div>
      ${metric('Institutional confidence', score(scan.institutional_confidence ?? scan.confidence), badgeClass(verdict))}
      ${metric('BTC price', money(scan.price))}
      ${metric('Invalidation', money(scan.invalidation_level))}
    </section>

    <section class="grid three">
      <div class="card targetCard">
        <h2>🎯 Smart Money Target</h2>
        <div class="targetPrice">${money(primaryTarget?.price || scan.target_level)}</div>
        <p>${esc(primaryTarget?.reason || scan.target_reason || 'No clear target yet. The machine needs a fresh scan with liquidity data.')}</p>
        <div class="chips"><small>${esc(primaryTarget?.objective || 'objective pending')}</small><small>${dist(primaryTarget?.distance)}</small></div>
      </div>
      <div class="card">
        <h2>📡 Latest Sweep</h2>
        ${sweep ? `<div class="bigLabel ${badgeClass(sweep.direction)}">${esc(sweep.type)}</div><div class="levels compact">
          ${level('Timeframe', esc(sweep.timeframe))}
          ${level('Swept level', money(sweep.swept_level))}
          ${level('Direction', `<span class="${badgeClass(sweep.direction)}">${esc(sweep.direction)}</span>`)}
          ${level('Strength', score(sweep.strength))}
        </div>` : '<p class="muted">No recent liquidity sweep detected.</p>'}
      </div>
      <div class="card">
        <h2>📊 Agreement</h2>
        <div class="agreementBars">
          ${bar('Bull', mtf.bullPct || scan.bull_score || 0, 'good')}
          ${bar('Bear', mtf.bearPct || scan.bear_score || 0, 'bad')}
          ${bar('Neutral', mtf.neutralPct || 0, 'warn')}
        </div>
        <p class="muted">Weighted toward H1/H4 so one noisy M1 candle does not overrule real control.</p>
      </div>
    </section>

    <section class="card wideCard">
      <h2>⚡ Multi-Timeframe Agreement</h2>
      <div class="tfGrid">${rows.length ? rows.map(tfBox).join('') : '<p class="muted">No timeframe rows logged yet. Run the V2.2 schema and let the scheduled scan fire.</p>'}</div>
    </section>

    <section class="grid two">
      <div class="card">
        <div class="sectionHead"><h2>▰ Balanced Smart Money Zones</h2><span class="balancePill">Demand ${demandZones.length} · Supply ${supplyZones.length}</span></div>
        <div class="zoneSplit">
          <div><div class="splitTitle good">▲ Demand zones</div>${demandZones.length ? demandZones.map(zoneCard).join('') : '<p class="muted emptyNote">No demand zones logged on this scan.</p>'}</div>
          <div><div class="splitTitle bad">▼ Supply zones</div>${supplyZones.length ? supplyZones.map(zoneCard).join('') : '<p class="muted emptyNote">No supply zones logged on this scan. If BTC is above all recent swing highs, the machine targets buy-side liquidity rather than inventing fake supply.</p>'}</div>
        </div>
      </div>
      <div class="card">
        <h2>⚡ Structure & Liquidity</h2>
        <div class="levels">
          ${level('Best active demand', activeDemand[0] ? `${money(activeDemand[0].low)}–${money(activeDemand[0].high)}` : bestDemand ? `No active · ${money(bestDemand.low)}–${money(bestDemand.high)}` : '—')}
          ${level('Best active supply', activeSupply[0] ? `${money(activeSupply[0].low)}–${money(activeSupply[0].high)}` : bestSupply ? `No active · ${money(bestSupply.low)}–${money(bestSupply.high)}` : '—')}
          ${level('M5 BOS level', money(scan.m5_bos_level))}
          ${level('M5 CHoCH level', money(scan.m5_choch_level))}
          ${level('Previous day high', money(scan.pdh))}
          ${level('Previous day low', money(scan.pdl))}
          ${level('Nearest buy-side liquidity', money(scan.buy_side_liquidity))}
          ${level('Nearest sell-side liquidity', money(scan.sell_side_liquidity))}
        </div>
      </div>
    </section>

    <section class="card wideCard">
      <h2>🗄 Machine Health</h2>
      <div class="debugGrid">
        <div class="debugBox"><span>Twelve Data key</span><b class="${health.hasTwelveDataKey ? 'good' : 'bad'}">${health.hasTwelveDataKey ? 'OK' : 'Missing'}</b></div>
        <div class="debugBox"><span>Supabase URL</span><b class="${health.hasSupabaseUrl ? 'good' : 'bad'}">${health.hasSupabaseUrl ? 'OK' : 'Missing'}</b></div>
        <div class="debugBox"><span>Service role key</span><b class="${health.hasSupabaseServiceRoleKey ? 'good' : 'bad'}">${health.hasSupabaseServiceRoleKey ? 'OK' : 'Missing'}</b></div>
        <div class="debugBox"><span>Anon key</span><b class="${health.hasSupabaseAnonKey ? 'good' : 'bad'}">${health.hasSupabaseAnonKey ? 'OK' : 'Missing'}</b></div>
      </div>
      <p class="muted">This no-build version avoids npm/Vite/React deployment failures. Netlify only serves static files and scheduled server functions.</p>
    </section>

    <section class="card">
      <h2>📜 Recent Scan History</h2>
      <table><thead><tr><th>Time</th><th>Verdict</th><th>Bias</th><th>Confidence</th><th>Price</th></tr></thead><tbody>
        ${state.history.length ? state.history.map(r => `<tr><td>${dt(r.created_at)}</td><td class="${badgeClass(r.verdict)}">${esc(r.verdict)}</td><td>${esc(r.mtf_bias || r.market_state || '—')}</td><td>${score(r.institutional_confidence ?? r.confidence)}</td><td>${money(r.price)}</td></tr>`).join('') : '<tr><td colspan="5" class="muted">No history yet.</td></tr>'}
      </tbody></table>
    </section>
    <p class="footerNote">BTC Smart Money Machine V2.2 · Server-side scanning only · Dashboard reads Supabase</p>
  `;
}

async function loadConfig() {
  state.config = await getJson('/.netlify/functions/config');
  state.health = await getJson('/.netlify/functions/health').catch(() => null);
}

async function loadData() {
  setError('');
  if (!state.config) await loadConfig();
  const latestRows = await supabaseRest('btc_smart_money_scans?select=*&order=created_at.desc&limit=1');
  const latest = latestRows && latestRows[0] ? latestRows[0] : null;
  state.scan = latest;
  if (latest) {
    state.zones = await supabaseRest(`btc_smart_money_zones?select=*&scan_id=eq.${encodeURIComponent(latest.id)}&order=type.asc,score.desc&limit=16`);
  } else {
    state.zones = [];
  }
  state.history = await supabaseRest('btc_smart_money_scans?select=*&order=created_at.desc&limit=20');
  state.lastLoaded = new Date();
  render();
}

async function forceServerScan() {
  const btn = $('forceScan');
  state.loading = true;
  if (btn) { btn.disabled = true; btn.textContent = '↻ Running server scan...'; }
  setError('');
  try {
    const result = await getJson('/.netlify/functions/scan-btc-smart-money', { method: 'POST' });
    await loadData();
    setError(`Server scan complete: ${result.verdict || 'OK'} · Demand ${result.demand_zones ?? '—'} · Supply ${result.supply_zones ?? '—'}`);
  } catch (e) {
    setError(e.message);
  } finally {
    state.loading = false;
    if (btn) { btn.disabled = false; btn.textContent = '↻ Force server scan'; }
  }
}

$('forceScan').addEventListener('click', forceServerScan);

loadData().catch(e => {
  setError(e.message);
  content.innerHTML = '<section class="card"><h2>Dashboard not connected yet</h2><p class="muted">Check environment variables, run the Supabase schema, then trigger a scan.</p></section>';
});
setInterval(() => loadData().catch(e => setError(e.message)), 30000);
