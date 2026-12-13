/*! trade-journey 0.1.0 | dependency-free web component | MIT */
(() => {
  'use strict';
  const VERSION = '0.1.0';
  if (customElements.get('trade-journey')) return;

  /* ---------- helpers ---------- */
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const ease = x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dlabel = d => { const p = d.split('-'); return MON[+p[1] - 1] + ' ' + +p[2]; };
  const fm = (n, dp) => {
    if (dp === undefined) dp = Number.isInteger(n) ? 0 : 2;
    return (n < 0 ? '−' : '+') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  };
  const plain = n => (n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('en-US');

  /* ---------- template ---------- */
  const TPL = document.createElement('template');
  TPL.innerHTML = `
<style>
  :host{
    display:block; position:relative; min-width:260px;
    --tj-bg:#fcfcfb; --tj-ink:#0b0b0b; --tj-ink2:#52514e; --tj-muted:#898781;
    --tj-grid:#e1e0d9; --tj-axis:#c3c2b7; --tj-band:rgba(11,11,11,.045);
    --tj-pos:#2a78d6; --tj-neg:#e34948; --tj-line:#0b0b0b; --tj-control-bg:#e8e8e8; --tj-control-ink:#171717;
    --tj-radius:8px; --tj-border:rgba(11,11,11,.10);
    color-scheme:light;
  }
  @media (prefers-color-scheme: dark){
    :host(:not([theme="light"])){
      --tj-bg:#1a1a19; --tj-ink:#f0efec; --tj-ink2:#c3c2b7; --tj-muted:#898781;
      --tj-grid:#2c2c2a; --tj-axis:#383835; --tj-band:rgba(255,255,255,.045);
      --tj-pos:#3987e5; --tj-neg:#e66767; --tj-line:#f0efec; --tj-border:rgba(255,255,255,.10); --tj-control-bg:#30302e; --tj-control-ink:#f0efec;
      color-scheme:dark;
    }
  }
  :host([theme="dark"]){
    --tj-bg:#1a1a19; --tj-ink:#f0efec; --tj-ink2:#c3c2b7; --tj-muted:#898781;
    --tj-grid:#2c2c2a; --tj-axis:#383835; --tj-band:rgba(255,255,255,.045);
    --tj-pos:#3987e5; --tj-neg:#e66767; --tj-line:#f0efec; --tj-border:rgba(255,255,255,.10);
    color-scheme:dark;
  }
  *{box-sizing:border-box}
  .root{display:flex;flex-direction:column;height:100%;min-height:340px;background:var(--tj-bg);color:var(--tj-ink);
    border:1px solid var(--tj-border);border-radius:var(--tj-radius);overflow:hidden;
    font:14px/1.45 var(--tj-font, system-ui,-apple-system,'Segoe UI',sans-serif);font-variant-numeric:tabular-nums}
  .top{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px 28px;padding:14px 16px 6px}
  .lbl{display:block;font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:var(--tj-ink2)}
  .net{font-size:clamp(30px,6vw,42px);font-weight:600;letter-spacing:-.02em;line-height:1.05}
  .net.pos{color:var(--tj-pos)} .net.neg{color:var(--tj-neg)}
  .kv b{display:block;font-size:16px;font-weight:600;white-space:nowrap}
  .last{flex:1 1 200px;min-width:0;text-align:right}
  .last b{display:block;font-size:14px;font-weight:600}
  .last b.pos{color:var(--tj-pos)} .last b.neg{color:var(--tj-neg)}
  .last span{display:block;font-size:12px;color:var(--tj-ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .stage{position:relative;flex:1 1 auto;min-height:220px}
  canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
  .ctl{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:8px 12px 12px;user-select:none;-webkit-user-select:none}
  button,select{font:inherit;color:var(--tj-ink);background:transparent;border:1px solid var(--tj-border);border-radius:6px;height:32px;cursor:pointer}\n  select{color:var(--tj-control-ink);background:var(--tj-control-bg);border-color:var(--tj-axis);font-weight:600;}
  button{width:34px;display:grid;place-items:center;padding:0}
  select{padding:0 6px;font-size:13px}
  button:hover,select:hover{background:var(--tj-band)}
  button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid var(--tj-pos);outline-offset:2px}
  svg{width:16px;height:16px;fill:currentColor}
  input[type=range]{flex:1;min-width:0;accent-color:var(--tj-pos);height:32px;margin:0;user-select:none;-webkit-user-select:none}
  .pos{color:var(--tj-pos)} .neg{color:var(--tj-neg)}
  @media (max-width:520px){ .last{text-align:left;flex-basis:100%} .top{gap:8px 20px} }
</style>
<div class="root" part="root">
  <div class="top" part="hud">
    <div><span class="lbl">Net P&amp;L</span><span class="net" id="net">0</span></div>
    <div class="kv"><span class="lbl">Date</span><b id="date">—</b></div>
    <div class="kv"><span class="lbl">Trades</span><b id="cnt">0</b></div>
    <div class="kv"><span class="lbl">Win rate</span><b id="wr">—</b></div>
    <div class="kv"><span class="lbl">Max drawdown</span><b id="dd">0</b></div>
    <div class="last"><b id="lastTop">&nbsp;</b><span id="lastNote">&nbsp;</span></div>
  </div>
  <div class="stage"><canvas role="img" aria-label="Animated equity curve of the trading history"></canvas></div>
  <div class="ctl" part="controls">
    <button id="pp" type="button" aria-label="Play"><svg viewBox="0 0 16 16" id="ppIcon"><path d="M4 2.5v11l9-5.5z"/></svg></button>
    <button id="rs" type="button" aria-label="Restart"><svg viewBox="0 0 16 16"><path d="M8 2.5a5.5 5.5 0 1 0 5.2 7.3l-1.5-.5A4 4 0 1 1 8 4v2.3l3.7-3.1L8 0z" transform="translate(0 1)"/></svg></button>
    <input id="seek" type="range" min="0" max="1000" value="0" aria-label="Timeline" tabindex="-1">
    <select id="spd" aria-label="Speed"><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option><option value="10">10×</option><option value="20">20×</option></select>
    <select id="horizon" aria-label="Time horizon"><option value="all" selected>All time</option><option value="1m">1 month</option><option value="3m">3 months</option><option value="6m">6 months</option><option value="1y">1 year</option><option value="3y">3 years</option></select>
    <button id="export" type="button" aria-label="Export animation" style="width:auto;padding:0 10px;white-space:nowrap">Export video</button>
  </div>
</div>`;

  /* ---------- draw layers (extend or replace via TradeJourney.layers) ---------- */
  /* Each layer: { name, enabled?, draw(g) }.  g = scene object, see _scene() */
  const layers = [
    {
      name: 'phases',
      draw(g) {
        const { ctx, c, data } = g;
        (data.phaseRanges || []).forEach((p, i) => {
          const x0 = g.X(p.j0), x1 = g.X(p.j1 + 1);
          if (i % 2 === 0) { ctx.fillStyle = c.band; ctx.fillRect(x0, g.top, x1 - x0, g.plotBot - g.top); }
          const a = clamp((g.f - p.j0) / 1.5, 0, 1);
          if (a <= 0) return;
          ctx.globalAlpha = a; ctx.fillStyle = c.ink2; ctx.font = '600 11px ' + g.font; ctx.textAlign = 'center';
          let txt = p.name;
          if (ctx.measureText(txt).width > x1 - x0 - 6) txt = String(i + 1);
          ctx.fillText(txt, (x0 + x1) / 2, g.top - 9); ctx.globalAlpha = 1;
        });
      }
    },
    {
      name: 'grid',
      draw(g) {
        const { ctx, c, data } = g;
        ctx.font = '11px ' + g.font; ctx.textAlign = 'right'; ctx.lineWidth = 1;
        for (let v = Math.ceil(data.ymin / data.step) * data.step; v <= data.ymax + 1e-6; v += data.step) {
          const y = Math.round(g.Y(v)) + .5;
          ctx.strokeStyle = v === 0 ? c.axis : c.grid; ctx.lineWidth = v === 0 ? 1.5 : 1;
          ctx.beginPath(); ctx.moveTo(g.left, y); ctx.lineTo(g.right, y); ctx.stroke();
          ctx.fillStyle = c.muted; ctx.fillText(v === 0 ? '0' : plain(v), g.left - 8, y + 4);
        }
      }
    },
    {
      name: 'equity',
      draw(g) {
        const { ctx, c, data } = g;
        if (g.f <= 0) return;
        const pts = [];
        for (let j = 0; j <= g.k; j++) pts.push([g.X(j), g.Y(j === 0 ? 0 : data.cum[j - 1])]);
        pts.push([g.X(g.f), g.Y(g.eq)]);
        const y0 = g.Y(0);
        const path = () => { ctx.beginPath(); ctx.moveTo(pts[0][0], y0); pts.forEach(p => ctx.lineTo(p[0], p[1])); ctx.lineTo(pts[pts.length - 1][0], y0); ctx.closePath(); };
        ctx.save(); ctx.beginPath(); ctx.rect(g.left, g.top, g.right - g.left, y0 - g.top); ctx.clip();
        ctx.globalAlpha = .14; ctx.fillStyle = c.pos; path(); ctx.fill(); ctx.restore();
        ctx.save(); ctx.beginPath(); ctx.rect(g.left, y0, g.right - g.left, g.plotBot - y0 + 2); ctx.clip();
        ctx.globalAlpha = .14; ctx.fillStyle = c.neg; path(); ctx.fill(); ctx.restore();
        ctx.lineWidth = 2.4; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = g.eq >= 0 ? c.pos : c.neg;
        ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
      }
    },
    {
      name: 'trade-bars',
      draw(g) {
        const { ctx, c, data } = g;
        const mid = (g.stripTop + g.stripBot) / 2, half = (g.stripBot - g.stripTop) / 2;
        ctx.strokeStyle = c.axis; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(g.left, Math.round(mid) + .5); ctx.lineTo(g.right, Math.round(mid) + .5); ctx.stroke();
        const bw = Math.max(1.5, (g.right - g.left) / data.n * .62);
        const upto = Math.min(data.n, g.k + (g.u > 0 ? 1 : 0));
        for (let j = 0; j < upto; j++) {
          const p = data.trades[j].pnl, grow = j === g.k ? g.u : 1;
          const h = Math.sign(p) * Math.sqrt(Math.abs(p) / data.maxAbs) * (half - 1) * grow;
          if (Math.abs(h) < .5) continue;
          ctx.fillStyle = p >= 0 ? c.pos : c.neg;
          const x = g.X(j + .5) - bw / 2;
          ctx.fillRect(x, h >= 0 ? mid - h : mid, bw, Math.abs(h));
        }
      }
    },
    {
      name: 'callouts',
      draw(g) {
        const { ctx, c, data } = g;
        ctx.font = '600 11.5px ' + g.font; ctx.lineJoin = 'round'; ctx.lineWidth = 4;
        data.callouts.forEach(j => {
          if (g.k <= j) return;
          const t = data.trades[j], a = clamp((g.f - (j + 1)) / .8, 0, 1);
          const x = g.X(j + 1), y = g.Y(data.cum[j]), up = t.pnl > 0;
          const txt = fm(t.pnl) + ' ' + t.asset;
          const w = ctx.measureText(txt).width;
          const tx = clamp(x, g.left + w / 2, g.right - w / 2 - 14), ty = up ? y - 14 : y + 22;
          ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.strokeStyle = c.bg; ctx.fillStyle = up ? c.pos : c.neg;
          ctx.strokeText(txt, tx, ty); ctx.fillText(txt, tx, ty); ctx.globalAlpha = 1;
        });
      }
    },
    {
      name: 'head',
      draw(g) {
        const { ctx, c, data } = g;
        /* pulses from landed trades */
        const now = g.now;
        for (const p of g.pulses) {
          const age = clamp((now - p.born) / 1000, 0, 1), t = data.trades[p.j];
          const col = t.pnl >= 0 ? c.pos : c.neg, x = g.X(p.j + 1), y = g.Y(data.cum[p.j]);
          const big = clamp(Math.sqrt(Math.abs(t.pnl) / data.maxAbs), .25, 1);
          ctx.globalAlpha = (1 - age) * .8; ctx.strokeStyle = col; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(x, y, 6 + age * (14 + 34 * big), 0, 6.2832); ctx.stroke();
          if (Math.abs(t.pnl) >= 40) {
            ctx.globalAlpha = 1 - age; ctx.fillStyle = col; ctx.font = '600 12px ' + g.font; ctx.textAlign = 'center';
            ctx.strokeStyle = c.bg; ctx.lineWidth = 4; const ty = y + (t.pnl >= 0 ? -18 : 28) + (t.pnl >= 0 ? -1 : 1) * age * 16;
            if (!data.calloutSet.has(p.j)) { ctx.strokeText(fm(t.pnl), x, ty); ctx.fillText(fm(t.pnl), x, ty); }
          }
          ctx.globalAlpha = 1;
        }
        /* head dot */
        const x = g.X(g.f), y = g.Y(g.eq), last = g.k > 0 ? data.trades[g.k - 1].pnl : 0;
        const col = last < 0 ? c.neg : c.pos;
        ctx.fillStyle = col; ctx.globalAlpha = .18; ctx.beginPath(); ctx.arc(x, y, 11, 0, 6.2832); ctx.fill(); ctx.globalAlpha = 1;
        ctx.fillStyle = col; ctx.strokeStyle = c.bg; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 5, 0, 6.2832); ctx.fill(); ctx.stroke();
      }
    },
    {
      name: 'date-axis',
      draw(g) {
        const { ctx, c, data } = g;
        ctx.font = '11px ' + g.font; ctx.fillStyle = c.muted; ctx.textAlign = 'center';
        let lastX = -1e9;
        data.dayStarts.forEach(d => {
          const x = g.X(d.j + .5);
          if (x - lastX < 64 || x > g.right - 20) return;
          lastX = x; ctx.fillText(dlabel(d.date), x, g.H - 4);
        });
      }
    }
  ];

  /* ---------- element ---------- */
  class TradeJourney extends HTMLElement {
    static get observedAttributes() { return ['src', 'speed', 'theme']; }
    static get version() { return VERSION; }

    constructor() {
      super();
      const r = this.attachShadow({ mode: 'open' });
      r.appendChild(TPL.content.cloneNode(true));
      this.$ = id => r.getElementById(id);
      this.canvas = r.querySelector('canvas');
      this.ctx = this.canvas.getContext('2d');
      this._t = 0; this._TT = 1; this._playing = false; this._k = 0; this._pulses = [];
      this._raf = 0; this._last = 0; this._colorsAt = -1e9; this._speed = 1; this._data = null;
      this._drag = false; this._loopTimer = 0; this._started = false; this._allRaw = null; this._exporting = false;
    }

    /* ----- public API ----- */
    get data() { return this._raw; }
    set data(v) { const wasPlaying = this._playing, wasStarted = this._started; this._load(v); if (this._data && (wasPlaying || (wasStarted && this.hasAttribute('autoplay') && !this._reduced()))) this.play(); }
    get playing() { return this._playing; }
    get speed() { return this._speed; }
    set speed(v) { this._speed = +v || 1; this.$('spd').value = String(this._speed); }
    play() {
      if (!this._data) return;
      clearTimeout(this._loopTimer);
      if (this._t >= this._TT) { this._t = 0; this._k = 0; this._pulses = []; }
      this._playing = true; this._last = 0; this._sync(); this._req();
    }
    pause() { clearTimeout(this._loopTimer); this._playing = false; this._sync(); this._req(); }
    restart() { this.seek(0); this.play(); }
    /** seek to trade count n (0..N) or pass {t: 0..1} for timeline position */
    seek(n) {
      if (!this._data) return;
      const d = this._data;
      this._t = typeof n === 'object' ? clamp(n.t, 0, 1) * this._TT : (n >= d.n ? this._TT : d.T[clamp(Math.floor(n), 0, d.n - 1)]);
      this._pulses = []; this._k = this._kAt(this._t); this._hud(this._k); this._req();
    }

    /* ----- lifecycle ----- */
    connectedCallback() {
      this._ro = new ResizeObserver(() => this._resize()); this._ro.observe(this.canvas.parentElement);
      this._mq = matchMedia('(prefers-color-scheme: dark)'); this._mqf = () => { this._colorsAt = -1e9; this._req(); };
      this._mq.addEventListener('change', this._mqf);
      this.$('pp').onclick = () => (this._playing ? this.pause() : this.play());
      this.$('rs').onclick = () => this.restart();
      this.$('spd').onchange = e => { this._speed = +e.target.value; };
      this.$('horizon').onchange = e => { this._t = 0; this._k = 0; this._load(this._allRaw || this._raw); if (this.hasAttribute('autoplay')) this.play(); };
      this.$('export').onclick = () => this._exportVideo();
      const sk = this.$('seek');
      sk.oninput = () => { this._drag = true; this.seek({ t: sk.value / 1000 }); };
      sk.onchange = () => { this._drag = false; };
      sk.onkeydown = e => { if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); } };
      this.addEventListener('keydown', e => { if ((e.code === 'Space' || e.key === ' ') && e.target === this) { e.preventDefault(); this.$('pp').click(); } });
      if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
      if (this.hasAttribute('speed')) this.speed = this.getAttribute('speed'); else this.speed = 1;
      if (this._data) this._maybeAutoplay(); else this._bootData();
      this._resize();
    }
    disconnectedCallback() {
      this._ro && this._ro.disconnect(); this._io && this._io.disconnect();
      this._mq && this._mq.removeEventListener('change', this._mqf);
      cancelAnimationFrame(this._raf); this._raf = 0; clearTimeout(this._loopTimer);
    }
    attributeChangedCallback(n, o, v) {
      if (o === v) return;
      if (n === 'src' && this.isConnected) this._bootData();
      if (n === 'speed') this.speed = v;
      if (n === 'theme') { this._colorsAt = -1e9; this._req(); }
    }

    /* ----- data ----- */
    async _bootData() {
      const src = this.getAttribute('src');
      try {
        if (src) { const r = await fetch(src); if (!r.ok) throw new Error(r.status); this._load(await r.json()); return; }
        const s = this.querySelector('script[type="application/json"]');
        if (s) this._load(JSON.parse(s.textContent));
      } catch (e) { console.error('[trade-journey] could not load data', e); this.dispatchEvent(new CustomEvent('tj:error', { detail: e })); }
    }

    _load(raw) {
      const hadData = !!this._data;
      const previousTime = this._t;
      this._allRaw = raw;
      this._raw = raw;
      const horizon = this.$('horizon')?.value || 'all';
      const sourceTrades = Array.isArray(raw?.trades) ? raw.trades : [];
      // WealthDashboard supplies a strict historical window. Apply it again
      // inside the animation engine so future-dated cash-flow rows can never
      // influence the curve, including after a refresh or horizon change.
      const asOf = /^\\d{4}-\\d{2}-\\d{2}$/.test(String(raw?.asOf || '')) ? String(raw.asOf) : '';
      const startDate = /^\\d{4}-\\d{2}-\\d{2}$/.test(String(raw?.startDate || '')) ? String(raw.startDate) : '';
      const allTrades = asOf
        ? sourceTrades.filter(trade => {
            const date = String(trade.date || '').slice(0, 10);
            return /^\\d{4}-\\d{2}-\\d{2}$/.test(date) && date <= asOf && (!startDate || date >= startDate);
          })
        : sourceTrades;
      const latestDate = allTrades.reduce((latest, trade) => String(trade.date || '').slice(0, 10) > latest ? String(trade.date || '').slice(0, 10) : latest, '');
      const latest = latestDate ? new Date(latestDate + 'T00:00:00Z') : null;
      const months = ({ '1m': 1, '3m': 3, '6m': 6, '1y': 12, '3y': 36 })[horizon];
      const cutoff = latest && months ? new Date(Date.UTC(latest.getUTCFullYear(), latest.getUTCMonth() - months, latest.getUTCDate())).toISOString().slice(0, 10) : '';
      const filteredRaw = horizon === 'all' || !cutoff ? raw : { ...raw, trades: allTrades.filter(t => String(t.date || '').slice(0, 10) >= cutoff) };
      const trades = (filteredRaw.trades || []).map((t, i) => ({
        i, date: String(t.date).slice(0, 10), asset: String(t.asset), side: /^l/i.test(t.side) ? 'LONG' : 'SHORT',
        pnl: +t.pnl, note: t.note || ''
      })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.i - b.i));
      const n = trades.length;
      if (!n) {
        this._data = null; this._TT = 1; this._t = 0; this._k = 0; this._pulses = [];
        this._playing = false; this._sync();
        this.$('net').textContent = '0.00'; this.$('date').textContent = '—'; this.$('cnt').textContent = '0 / 0';
        this.$('wr').textContent = '—'; this.$('dd').textContent = '0'; this.$('lastTop').textContent = 'No trades in this period'; this.$('lastNote').textContent = ' ';
        this._req(); return;
      }
      const cum = [], wins = [], dd = [];
      let s = 0, w = 0, peak = 0, mdd = 0;
      trades.forEach(t => { s += t.pnl; if (t.pnl > 0) w++; peak = Math.max(peak, s); mdd = Math.max(mdd, peak - s); cum.push(s); wins.push(w); dd.push(mdd); });
      const dur = trades.map(t => 110 + Math.min(420, Math.sqrt(Math.abs(t.pnl)) * 14));
      const T = []; let acc = 0; dur.forEach(d => { T.push(acc); acc += d; });
      const maxAbs = Math.max(...trades.map(t => Math.abs(t.pnl))) || 1;
      let lo = Math.min(0, ...cum), hi = Math.max(0, ...cum);
      const pad = (hi - lo) * .08 || 1; lo -= pad; hi += pad;
      const step = [50, 100, 250, 500, 1000, 2000, 5000, 10000, 25000, 50000].find(st => (hi - lo) / st <= 6) || 100000;
      const order = trades.map((t, j) => j).sort((a, b) => Math.abs(trades[b].pnl) - Math.abs(trades[a].pnl));
      const callouts = order.slice(0, +(this.getAttribute('callouts') || 4));
      const dayStarts = []; trades.forEach((t, j) => { if (!j || trades[j - 1].date !== t.date) dayStarts.push({ j, date: t.date }); });
      const phaseRanges = (raw.phases || []).map(p => {
        const idx = trades.map((t, j) => (t.date >= p.start && t.date <= p.end ? j : -1)).filter(j => j >= 0);
        return idx.length ? { name: p.name, j0: idx[0], j1: idx[idx.length - 1] } : null;
      }).filter(Boolean);
      this._data = { trades, n, cum, wins, dd, dur, T, maxAbs, ymin: lo, ymax: hi, step, callouts, calloutSet: new Set(callouts), dayStarts, phaseRanges };
      this._TT = acc; this._pulses = [];
      // Preserve the current timeline position when live journal data refreshes.
      // Resetting to zero on every data prop update caused the replay to restart mid-animation.
      this._t = hadData && horizon === (this._activeHorizon || horizon) ? clamp(previousTime, 0, this._TT) : (this.hasAttribute('autoplay') && !this._reduced() ? 0 : this._TT);
      this._activeHorizon = horizon;
      this._k = this._kAt(this._t);
      this.$('cnt').textContent = '0';
      this.canvas.setAttribute('aria-label', 'Animated equity curve: ' + n + ' trades, net ' + fm(s, 2));
      this._hud(this._k); this._resize(); this._maybeAutoplay();
      this.dispatchEvent(new CustomEvent('tj:ready', { detail: { trades: n, net: s } }));
    }

    async _exportVideo() {
      const button = this.$('export');
      if (this._exporting || !this._data) return;
      if (!this.canvas.captureStream || typeof MediaRecorder === 'undefined') {
        button.textContent = 'Video unsupported'; setTimeout(() => { if (button.isConnected) button.textContent = 'Export video'; }, 2500); return;
      }
      const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type));
      if (!mime) { button.textContent = 'Video unsupported'; setTimeout(() => { if (button.isConnected) button.textContent = 'Export video'; }, 2500); return; }
      const previousTime = this._t, wasPlaying = this._playing, oldLabel = button.textContent;
      this.pause(); this.seek(0);
      const stream = this.canvas.captureStream(30), chunks = [];
      let recorder;
      try { recorder = new MediaRecorder(stream, { mimeType: mime }); }
      catch (error) { stream.getTracks().forEach(track => track.stop()); button.textContent = 'Export failed'; setTimeout(() => { if (button.isConnected) button.textContent = oldLabel; }, 2500); return; }
      this._exporting = true; button.textContent = 'Recording…'; button.disabled = true;
      const finish = () => {
        this.removeEventListener('tj:end', onEnd);
        stream.getTracks().forEach(track => track.stop());
        const blob = new Blob(chunks, { type: mime });
        if (blob.size) {
          const url = URL.createObjectURL(blob), a = document.createElement('a');
          a.href = url; a.download = 'trading-journey-' + new Date().toISOString().slice(0, 10) + '.webm';
          document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500);
        }
        this._exporting = false; button.disabled = false; button.textContent = oldLabel;
        this.seek({ t: previousTime / Math.max(1, this._TT) });
        if (wasPlaying) this.play(); else this.pause();
      };
      const onEnd = () => setTimeout(() => { if (recorder.state !== 'inactive') recorder.stop(); }, 250);
      this.addEventListener('tj:end', onEnd, { once: true });
      recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      recorder.onerror = () => { if (recorder.state !== 'inactive') recorder.stop(); };
      recorder.onstop = finish;
      recorder.start(250);
      this.play();
    }

    _reduced() { return matchMedia('(prefers-reduced-motion: reduce)').matches; }
    _maybeAutoplay() {
      if (this._started || !this.hasAttribute('autoplay') || this._reduced()) { this._req(); return; }
      if (!('IntersectionObserver' in window)) { this._started = true; this.play(); return; }
      this._io && this._io.disconnect();
      this._io = new IntersectionObserver(es => { if (es[0].isIntersecting && !this._started) { this._started = true; this.play(); this._io.disconnect(); } }, { threshold: .35 });
      this._io.observe(this);
    }

    /* ----- timeline math ----- */
    _kAt(t) { /* completed trades at timeline time t */
      const d = this._data; if (!d) return 0;
      if (t >= this._TT) return d.n;
      let k = 0; while (k < d.n - 1 && d.T[k + 1] <= t) k++;
      return k; /* trade k is in progress; k trades are complete */
    }
    _pos(t) {
      const d = this._data;
      if (t >= this._TT) return { k: d.n, u: 0, f: d.n, eq: d.cum[d.n - 1] };
      const k = this._kAt(t), u = ease(clamp((t - d.T[k]) / d.dur[k], 0, 1));
      const prev = k ? d.cum[k - 1] : 0;
      return { k, u, f: k + u, eq: prev + (d.cum[k] - prev) * u };
    }

    /* ----- hud ----- */
    _hud(k) {
      const d = this._data; if (!d) return;
      const net = k ? d.cum[k - 1] : 0, t = k ? d.trades[k - 1] : null;
      const nEl = this.$('net'); nEl.textContent = k ? fm(net, 2) : '0.00'; nEl.className = 'net ' + (net > 0 ? 'pos' : net < 0 ? 'neg' : '');
      this.$('date').textContent = t ? dlabel(t.date) : dlabel(d.trades[0].date);
      this.$('cnt').textContent = k + ' / ' + d.n;
      this.$('wr').textContent = k ? Math.round(d.wins[k - 1] / k * 100) + '%' : '—';
      this.$('dd').textContent = k ? '−' + plain(d.dd[k - 1]).replace('−', '') : '0';
      const lt = this.$('lastTop');
      if (t) { lt.textContent = t.asset + ' · ' + t.side + ' ' + fm(t.pnl); lt.className = t.pnl >= 0 ? 'pos' : 'neg'; this.$('lastNote').textContent = t.note || ' '; }
      else { lt.textContent = ' '; lt.className = ''; this.$('lastNote').textContent = ' '; }
    }
    _sync() {
      const ic = this.$('ppIcon'), pp = this.$('pp');
      ic.innerHTML = this._playing ? '<path d="M3.5 2h3v12h-3zM9.5 2h3v12h-3z"/>' : '<path d="M4 2.5v11l9-5.5z"/>';
      pp.setAttribute('aria-label', this._playing ? 'Pause' : 'Play');
    }

    /* ----- rendering ----- */
    _resize() {
      const st = this.canvas.parentElement, dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, st.clientWidth), h = Math.max(1, st.clientHeight);
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
      this._W = w; this._H = h; this._dpr = dpr; this._req();
    }
    _colors(now) {
      if (now - this._colorsAt < 300 && this._c) return this._c;
      const cs = getComputedStyle(this), v = n => cs.getPropertyValue(n).trim();
      this._c = { bg: v('--tj-bg'), ink: v('--tj-ink'), ink2: v('--tj-ink2'), muted: v('--tj-muted'), grid: v('--tj-grid'), axis: v('--tj-axis'),
        band: v('--tj-band'), pos: v('--tj-pos'), neg: v('--tj-neg'), line: v('--tj-line') };
      this._font = cs.fontFamily || 'system-ui, sans-serif'; this._colorsAt = now; return this._c;
    }
    _req() { if (!this._raf) this._raf = requestAnimationFrame(n => this._frame(n)); }
    _frame(now) {
      this._raf = 0;
      const d = this._data;
      if (d && this._playing) {
        const dt = this._last ? Math.min(64, now - this._last) : 16; this._last = now;
        this._t = Math.min(this._TT, this._t + dt * this._speed);
        if (this._t >= this._TT) {
          this._playing = false; this._sync();
          this.dispatchEvent(new CustomEvent('tj:end'));
          if (this.hasAttribute('loop')) this._loopTimer = setTimeout(() => { this.seek(0); this.play(); }, 2600);
        }
      }
      if (d) {
        const p = this._pos(this._t);
        if (p.k !== this._k) {
          if (this._playing && p.k > this._k && p.k - this._k <= 3) for (let j = this._k; j < p.k; j++) {
            this._pulses.push({ j, born: now }); this.dispatchEvent(new CustomEvent('tj:trade', { detail: d.trades[j] }));
          }
          this._k = p.k; this._hud(p.k);
        }
        if (!this._drag) this.$('seek').value = Math.round(this._t / this._TT * 1000);
        this._pulses = this._pulses.filter(q => now - q.born < 1000);
        this._draw(p, now);
      }
      if (this._playing || this._pulses.length) this._req();
    }
    _scene(p, now) {
      const d = this._data, W = this._W, H = this._H, c = this._colors(now);
      const left = W < 520 ? 44 : 54, right = W - 16, top = 26;
      const stripH = clamp(Math.round(H * .17), 34, 64), stripBot = H - 18, stripTop = stripBot - stripH, plotBot = stripTop - 12;
      const X = j => left + j / d.n * (right - left), Y = v => top + (1 - (v - d.ymin) / (d.ymax - d.ymin)) * (plotBot - top);
      return { ctx: this.ctx, c, font: this._font, data: d, W, H, left, right, top, plotBot, stripTop, stripBot, X, Y,
        f: p.f, k: p.k, u: p.u || 0, eq: p.eq, now, pulses: this._pulses };
    }
    _draw(p, now) {
      const ctx = this.ctx, g = this._scene(p, now);
      ctx.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);
      ctx.clearRect(0, 0, this._W, this._H);
      for (const L of this.constructor.layers) if (L.enabled !== false) { ctx.save(); try { L.draw(g); } catch (e) { console.error('[trade-journey] layer ' + L.name, e); } ctx.restore(); }
    }
  }
  TradeJourney.layers = layers;
  customElements.define('trade-journey', TradeJourney);
  window.TradeJourney = TradeJourney;
})();