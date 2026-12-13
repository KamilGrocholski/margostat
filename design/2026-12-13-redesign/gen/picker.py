# One level-range picker shared by every board: the same markup, style and logic pasted into each,
# because a .dc.html board imports nothing.
PICKER_CSS = '''
.ms-range{position:sticky;top:48px;z-index:4;background:#171e25;border:1px solid #232b33;border-radius:8px;box-shadow:0 6px 20px rgb(0 0 0 / 55%);padding:10px 14px 4px;display:flex;flex-direction:column;gap:6px}
.ms-range-row{display:flex;flex-wrap:wrap;align-items:flex-end;gap:8px 12px}
.ms-range-title{display:flex;flex-direction:column;min-width:170px;margin-right:auto}
.ms-range-title strong{font-size:16px;line-height:22px}
.ms-quiet{color:#979fa8;font-size:12px}
.ms-field{display:flex;flex-direction:column;gap:2px;color:#979fa8;font-size:12px}
.ms-field .ms-in{width:72px}
.ms-in{font:inherit;box-sizing:border-box;min-height:32px;padding:3px 9px;border-radius:3px;border:1px solid #646e78;background:#1b232a;color:#e3e7ea;font-variant-numeric:tabular-nums}
.ms-sel{font:inherit;min-height:32px;padding:3px 9px;border-radius:3px;border:1px solid #646e78;background:#1b232a;color:#e3e7ea;width:260px;max-width:100%;cursor:pointer}
.ms-clear{font:inherit;min-height:32px;padding:3px 9px;border-radius:3px;border:1px solid #646e78;background:transparent;color:#e3e7ea;cursor:pointer}
.ms-period{align-items:center;padding-top:6px;border-top:1px solid #232b33}
.ms-period .ms-field{flex-direction:row;align-items:center;gap:8px;white-space:nowrap}
.ms-date{width:auto;max-width:100%}
.ms-period-line{flex:1 1 260px}
.ms-hist{display:block;width:100%;height:60px;cursor:crosshair;touch-action:none;user-select:none}
.ms-ticks{position:relative;height:16px;color:#979fa8;font-size:11px;font-variant-numeric:tabular-nums}
.ms-ticks span{position:absolute;transform:translateX(-50%)}
.ms-ticks span:first-child{transform:none}
.ms-ticks span:last-child{transform:translateX(-100%)}
:where(input,select,button){color-scheme:dark;accent-color:#6bb5ff}
:where(input,select,button,a,[tabindex]):focus-visible{outline:2px solid #6bb5ff;outline-offset:2px}
@container (max-width: 900px){.ms-range{position:static}}
'''
PICKER_HTML = '''<section class="ms-range" aria-label="Wliczane poziomy postaci">
<div class="ms-range-row">
<div class="ms-range-title"><span class="ms-quiet">Wliczane poziomy</span><strong>{{rp.title}}</strong><span class="ms-quiet">{{rp.summary}} · przeciągnij po wykresie</span></div>
<label class="ms-field">Od<input class="ms-in" type="text" inputmode="numeric" autocomplete="off" aria-label="Poziom od" value="{{rp.from}}" onInput="{{rp.typeFrom}}" onChange="{{rp.commitFrom}}" onKeyDown="{{rp.stepFrom}}"></label>
<label class="ms-field">Do<input class="ms-in" type="text" inputmode="numeric" autocomplete="off" aria-label="Poziom do" value="{{rp.to}}" onInput="{{rp.typeTo}}" onChange="{{rp.commitTo}}" onKeyDown="{{rp.stepTo}}"></label>
<label class="ms-field">Jeden poziom<input class="ms-in" type="text" inputmode="numeric" autocomplete="off" placeholder="np. 64" value="{{rp.single}}" onInput="{{rp.typeSingle}}" onChange="{{rp.commitSingle}}" onKeyDown="{{rp.stepSingle}}"></label>
<label class="ms-field">Gotowy przedział<select class="ms-sel" onChange="{{rp.setPreset}}"><option value="">Kolos, tytan, łaźnia, kopalnia…</option>
<sc-for list="{{rp.presetGroups}}" as="g" hint-placeholder-count="5"><optgroup label="{{g.label}}"><sc-for list="{{g.items}}" as="o" hint-placeholder-count="9"><option value="{{o.value}}">{{o.text}}</option></sc-for></optgroup></sc-for>
</select></label>
<sc-if value="{{rp.isNarrowed}}" hint-placeholder-val="{{ false }}"><button class="ms-clear" onClick="{{rp.allLevels}}">✕ Wszystkie poziomy</button></sc-if>
</div>
<div class="ms-range-row ms-period">
<label class="ms-field">Stan z dnia<select class="ms-sel ms-date" onChange="{{rp.setAt}}"><sc-for list="{{rp.atOptions}}" as="o" hint-placeholder-count="22"><sc-if value="{{o.isSelected}}" hint-placeholder-val="{{ false }}"><option value="{{o.value}}" selected>{{o.text}}</option></sc-if><sc-if value="{{o.isOther}}" hint-placeholder-val="{{ true }}"><option value="{{o.value}}">{{o.text}}</option></sc-if></sc-for></select></label>
<label class="ms-field">Porównaj z<select class="ms-sel ms-date" onChange="{{rp.setBase}}"><sc-for list="{{rp.baseOptions}}" as="o" hint-placeholder-count="10"><sc-if value="{{o.isSelected}}" hint-placeholder-val="{{ false }}"><option value="{{o.value}}" selected>{{o.text}}</option></sc-if><sc-if value="{{o.isOther}}" hint-placeholder-val="{{ true }}"><option value="{{o.value}}">{{o.text}}</option></sc-if></sc-for></select></label>
<span class="ms-quiet ms-period-line">{{rp.periodLine}}</span>
</div>
<svg class="ms-hist" viewBox="0 0 1000 64" preserveAspectRatio="none" onPointerDown="{{rp.down}}" onPointerMove="{{rp.hover}}" onPointerLeave="{{rp.leave}}" role="img" aria-label="{{rp.histLabel}}">
<path d="{{rp.path}}" stroke="#979fa8" stroke-width="{{rp.barWidth}}"></path>
<rect data-part="left" x="0" y="0" width="{{rp.leftW}}" height="56" fill="#171e25" fill-opacity="0.72"></rect>
<rect data-part="right" x="{{rp.rightX}}" y="0" width="{{rp.rightW}}" height="56" fill="#171e25" fill-opacity="0.72"></rect>
<rect data-part="selection" x="{{rp.selX}}" y="0" width="{{rp.selW}}" height="56" fill="#6bb5ff" fill-opacity="0.16" stroke="#6bb5ff" stroke-width="2" vector-effect="non-scaling-stroke"></rect>
<line x1="0" y1="56.5" x2="1000" y2="56.5" stroke="#232b33" vector-effect="non-scaling-stroke"></line>
<sc-for list="{{rp.marks}}" as="m" hint-placeholder-count="0"><rect x="{{m.x}}" y="58" width="{{m.w}}" height="6" fill="#ed9c00"><title>{{m.title}}</title></rect></sc-for>
</svg>
<div class="ms-ticks" aria-hidden="true"><sc-for list="{{rp.ticks}}" as="t" hint-placeholder-count="6"><span style="left: {{t.left}}">{{t.label}}</span></sc-for></div>
</section>
'''
PICKER_JS = r'''
  // The range is the page's, not the board's: it is read from and written to the address, so every
  // view opens on the levels the last one was showing and a link carries them.
  readRange(max) {
    const st = this.state || {};
    if (st.from === undefined) {
      let found = null;
      try { const od = /[?&]od=(\d+)/.exec(location.hash), to = /[?&]do=(\d+)/.exec(location.hash); found = od && to ? [null, od[1], to[1]] : null; } catch (error) { found = null; }
      this.state = Object.assign({}, st, { from: found ? Number(found[1]) : 1, to: found ? Number(found[2]) : max });
    }
    const clamp = (n, fallback) => { const v = Math.round(Number(n)); return Number.isFinite(v) && v >= 1 ? Math.min(max, v) : fallback; };
    let from = clamp(this.state.from, 1), to = clamp(this.state.to, max);
    if (from > to) { const swap = from; from = to; to = swap; }
    return { from, to };
  }
  setRange(from, to, max) {
    if (from > to) { const swap = from; from = to; to = swap; }
    this.setState({ from, to, focus: null });
    this.writeAddress(max);
  }
  // The period is the page's too: "na" is the day the page stands on, "wobec" what it is compared with.
  readPeriod(dates) {
    this.newestDate = dates[dates.length - 1];
    const st = this.state || {};
    if (st.at === undefined) {
      let at = null, base = null;
      try { at = (/[?&]na=(\d{4}-\d\d-\d\d)/.exec(location.hash) || [])[1] || null; base = (/[?&]wobec=([a-z0-9-]+)/.exec(location.hash) || [])[1] || null; } catch (error) { at = null; }
      this.state = Object.assign({}, this.state, { at: at || this.newestDate, base: base || 'prev' });
    }
    // A chosen day to compare with that is not earlier than the day shown compares with nothing; the previous snapshot stands in.
    const base = /^\d{4}-/.test(this.state.base) && this.state.base >= this.state.at ? 'prev' : this.state.base;
    return { at: this.state.at, base };
  }
  setPeriod(patch, max) {
    this.setState(Object.assign({ focus: null }, patch));
    this.writeAddress(max);
  }
  writeAddress(max) {
    const st = this.state, parts = [];
    if (!(st.from === 1 && st.to >= max)) parts.push('od=' + st.from, 'do=' + st.to);
    if (st.at && st.at !== this.newestDate) parts.push('na=' + st.at);
    if (st.base && st.base !== 'prev') parts.push('wobec=' + st.base);
    try {
      const route = location.hash.replace(/\?.*$/, '') || '#';
      history.replaceState(null, '', route + (parts.length ? '?' + parts.join('&') : ''));
    } catch (error) { /* a frame that refuses the address still shows the range */ }
  }
  // Which snapshot of one world stands for the chosen day, and which one it is compared with.
  pickAt(dates, at) { let found = -1; for (let i = 0; i < dates.length; i++) if (dates[i] <= at) found = i; return found; }
  pickBase(dates, ai, base) {
    if (ai < 1) return null;
    if (base === 'prev') return ai - 1;
    if (base === 'first') return 0;
    const ms = (d) => Date.parse(d + 'T00:00:00Z');
    if (base === 'month') {
      let best = null;
      for (let i = 0; i < ai; i++) if (best === null || Math.abs((ms(dates[ai]) - ms(dates[i])) / 864e5 - 30) < Math.abs((ms(dates[ai]) - ms(dates[best])) / 864e5 - 30)) best = i;
      return best;
    }
    let found = null;
    for (let i = 0; i < ai; i++) if (dates[i] <= base) found = i;
    return found;
  }
  // One floating box for every chart, written straight into the document like the drag, so hovering
  // costs no redraw. The live dashboard's tooltip is the model: a heading, a row a series with its colour,
  // a total under a rule.
  showTip(event, html) {
    let node = document.getElementById('ms-tip');
    if (!node) {
      node = document.createElement('div');
      node.id = 'ms-tip';
      node.setAttribute('role', 'tooltip');
      node.style.cssText = 'position:fixed;z-index:50;pointer-events:none;background:#171e25;border:1px solid #3a444e;border-radius:8px;padding:10px 12px;font:13px/1.4 ui-sans-serif,system-ui,sans-serif;color:#e3e7ea;min-width:200px;max-width:360px;box-shadow:0 8px 24px rgb(0 0 0 / 55%);font-variant-numeric:tabular-nums';
      document.body.appendChild(node);
    }
    node.innerHTML = html;
    node.style.display = 'block';
    const gap = 14, edge = 8, width = node.offsetWidth, height = node.offsetHeight;
    let x = event.clientX + gap, y = event.clientY - 10;
    if (x + width > innerWidth - edge) x = event.clientX - width - gap;
    if (x < edge) x = edge;
    if (y + height > innerHeight - edge) y = innerHeight - height - edge;
    // The level bar is sticky and sits above the charts, so a box near the top ends below it, not under it.
    const bar = document.querySelector('.ms-range');
    if (bar && !bar.contains(event.target) && getComputedStyle(bar).position === 'sticky') y = Math.max(y, bar.getBoundingClientRect().bottom + edge);
    node.style.left = x + 'px';
    node.style.top = y + 'px';
  }
  hideTip(event) {
    const node = document.getElementById('ms-tip');
    if (node) node.style.display = 'none';
    const guide = event && event.currentTarget && event.currentTarget.querySelector ? event.currentTarget.querySelector('[data-part="guide"]') : null;
    if (guide) guide.style.display = 'none';
  }
  showGuide(svg, x, top, bottom) {
    let line = svg.querySelector('[data-part="guide"]');
    if (!line) {
      line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('data-part', 'guide');
      line.setAttribute('stroke', '#e3e7ea');
      line.setAttribute('stroke-opacity', '0.55');
      line.setAttribute('stroke-dasharray', '3 3');
      line.setAttribute('vector-effect', 'non-scaling-stroke');
      line.setAttribute('pointer-events', 'none');
      svg.appendChild(line);
    }
    line.setAttribute('x1', x); line.setAttribute('x2', x); line.setAttribute('y1', top); line.setAttribute('y2', bottom);
    line.style.display = '';
  }
  // rows: { color, label, cells: [{ text, color, width }] }. Everything put in here is ours: numbers, Polish
  // labels, world names already held to [a-z0-9-].
  composeTip(title, sub, rows, foot) {
    const cell = (c) => '<span style="min-width:' + (c.width || 48) + 'px;text-align:right;white-space:nowrap;color:' + (c.color || '#979fa8') + '">' + c.text + '</span>';
    const row = (r) => '<div style="display:flex;align-items:center;gap:10px;margin:3px 0"><span style="width:10px;height:10px;border-radius:2px;flex:none;background:' + r.color + '"></span><span style="flex:1;white-space:nowrap">' + r.label + '</span>' + r.cells.map(cell).join('') + '</div>';
    return '<div style="font-weight:700;color:#6bb5ff">' + title + '</div>'
      + (sub ? '<div style="color:#979fa8;font-size:12px">' + sub + '</div>' : '')
      + (rows.length ? '<div style="margin-top:6px">' + rows.map(row).join('') + '</div>' : '')
      + (foot ? '<div style="border-top:1px solid #232b33;margin-top:6px;padding-top:6px;color:#979fa8">' + foot + '</div>' : '');
  }
  composeDate(iso) {
    const months = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
    return Number(iso.slice(8, 10)) + ' ' + months[Number(iso.slice(5, 7)) - 1] + ' ' + iso.slice(0, 4);
  }
  rangePicker(o) {
    const { from, to, max } = o;
    const fmt = (n) => n.toLocaleString('pl-PL');
    const unit = 1000 / max, height = 56;
    let top = 1;
    for (let l = 1; l <= max; l++) if ((o.counts[l] || 0) > top) top = o.counts[l];
    // Square-root heights: a single level can hold ten times its neighbours (64 does), and on a linear
    // axis the spikes are all a reader would see.
    let path = '';
    for (let l = 1; l <= max; l++) {
      const c = o.counts[l] || 0;
      if (c) path += 'M' + ((l - 0.5) * unit).toFixed(2) + ' ' + height + 'v-' + Math.max(1, Math.sqrt(c / top) * height).toFixed(1);
    }
    const apply = (a, b) => this.setRange(Math.min(a, b), Math.max(a, b), max);
    const read = (event) => { const v = Math.round(Number(String(event.target.value).trim())); return Number.isFinite(v) && v >= 1 ? Math.min(max, v) : null; };
    // Typing applies after a pause, and only a value that already makes a range: "8" on the way to
    // "85" must not flip the range upside down.
    const type = (which) => (event) => {
      clearTimeout(this.typing);
      const v = read(event);
      if (v === null || (which === 'from' && v > to) || (which === 'to' && v < from)) return;
      this.typing = setTimeout(() => (which === 'from' ? apply(v, to) : which === 'to' ? apply(from, v) : apply(v, v)), 350);
    };
    const commit = (which) => (event) => {
      clearTimeout(this.typing);
      const v = read(event);
      if (v === null) { this.setState({}); return; }
      if (which === 'from') apply(v, to); else if (which === 'to') apply(from, v); else apply(v, v);
    };
    const step = (which) => (event) => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      event.preventDefault();
      const delta = (event.key === 'ArrowUp' ? 1 : -1) * (event.shiftKey ? 10 : 1);
      if (which === 'from') apply(Math.max(1, Math.min(to, from + delta)), to);
      else if (which === 'to') apply(from, Math.min(max, Math.max(from, to + delta)));
      else { const v = Math.max(1, Math.min(max, from + delta)); apply(v, v); }
    };
    // A drag moves only the selection and the two fields, straight in the document; the board is
    // recomputed once the hand rests for 150 ms and when it lets go. Measured 2026-12-13 in Chrome:
    // one redraw of the levels board costs 40 ms at the median and 66 ms at worst, over the 16 ms
    // a frame has, while painting the selection costs nothing worth timing.
    const paint = (a, b) => {
      const lo = Math.min(a, b), hi = Math.max(a, b), svg = document.querySelector('svg.ms-hist');
      if (!svg) return;
      const set = (part, x, w) => { const node = svg.querySelector('[data-part="' + part + '"]'); if (node) { node.setAttribute('x', x.toFixed(1)); node.setAttribute('width', Math.max(0, w).toFixed(1)); } };
      set('left', 0, (lo - 1) * unit); set('right', hi * unit, (max - hi) * unit); set('selection', (lo - 1) * unit, (hi - lo + 1) * unit);
      const field = (label, value) => { const node = document.querySelector('input[aria-label="' + label + '"]'); if (node) node.value = String(value); };
      field('Poziom od', lo); field('Poziom do', hi);
      const title = document.querySelector('.ms-range-title strong');
      if (title) title.textContent = lo === hi ? 'Tylko poziom ' + lo : lo + '–' + hi;
    };
    const down = (event) => {
      const rect = event.currentTarget.getBoundingClientRect();
      const levelAt = (e) => Math.max(1, Math.min(max, Math.floor((e.clientX - rect.left) / rect.width * max) + 1));
      const start = levelAt(event);
      event.preventDefault();
      let last = start, frame = 0, applied = null;
      const settle = () => { clearTimeout(this.resting); if (applied !== last) { applied = last; apply(start, last); } };
      paint(start, start);
      const move = (e) => {
        const l = levelAt(e);
        if (l === last) return;
        last = l;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => paint(start, l));
        clearTimeout(this.resting);
        this.resting = setTimeout(settle, 150);
      };
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); cancelAnimationFrame(frame); settle(); };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    };
    // A map that reaches past this board's highest level is cut to it, and says so: Krwawa Pycha is 300–500,
    // aether's data stops at 395, and a heading reading 300–500 over 300–395 would claim levels nobody holds.
    const presets = o.presets.map((g) => [g[0], g[1].map((p) => (p[2] > max ? [p[0], p[1], max, p[1] + '–' + max + ' (mapa ' + (p[3] || p[1] + '–' + p[2]) + ')'] : p))]);
    const match = presets.flatMap((g) => g[1]).find((p) => p[1] === from && p[2] === to);
    const isAll = from === 1 && to === max;
    const ticks = [1, 100, 200, 300, 400].filter((l) => l < max - 30).concat([max]).map((l) => ({ label: String(l), left: ((l - (l === 1 ? 1 : 0.5)) / max * 100) + '%' }));
    const months = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
    const long = (iso) => Number(iso.slice(8, 10)) + ' ' + months[Number(iso.slice(5, 7)) - 1] + ' ' + iso.slice(0, 4);
    const option = (value, text, chosen) => ({ value, text, isSelected: value === chosen, isOther: value !== chosen });
    const atOptions = o.dates.slice().reverse().map((d, i) => option(d, long(d) + (i === 0 ? ' (najnowsza)' : '') + (o.suspectDates && o.suspectDates.indexOf(d) >= 0 ? ' ⚠' : ''), o.at));
    const baseOptions = [option('prev', 'poprzednią migawką', o.base), option('month', 'sprzed ok. 30 dni', o.base), option('first', 'pierwszą migawką (' + long(o.dates[0]) + ')', o.base)]
      .concat(o.dates.filter((d) => d < o.at).reverse().map((d) => option(d, long(d), o.base)));
    return {
      atOptions, baseOptions, periodLine: o.periodLine || '',
      setAt: (event) => this.setPeriod({ at: String(event.target.value) }, max),
      setBase: (event) => this.setPeriod({ base: String(event.target.value) }, max),
      from: String(from), to: String(to), single: from === to ? String(from) : '', isNarrowed: !isAll,
      title: isAll ? 'Wszystkie (1–' + max + ')' : match ? match[0] + ' · ' + (match[3] || from + '–' + to) : from === to ? 'Tylko poziom ' + from : from + '–' + to,
      summary: o.summary, path, barWidth: (unit * 0.8).toFixed(2), ticks,
      leftW: ((from - 1) * unit).toFixed(1), rightX: (to * unit).toFixed(1), rightW: ((max - to) * unit).toFixed(1),
      selX: ((from - 1) * unit).toFixed(1), selW: ((to - from + 1) * unit).toFixed(1),
      marks: (o.marks || []).map((m) => ({ x: ((m[0] - 1) * unit).toFixed(1), w: Math.max(unit, 2).toFixed(1), title: m[1] })),
      hint: 'Przeciągnij po wykresie, żeby wybrać przedział; kliknięcie wybiera jeden poziom. Strzałki w polach zmieniają o 1, z Shiftem o 10. Wysokość słupka: pierwiastek z liczby aktywnych.' + (o.hint ? ' ' + o.hint : ''),
      histLabel: 'Aktywni na każdym poziomie od 1 do ' + max + ', wybrany przedział ' + from + '–' + to,
      presetGroups: presets.map((g) => ({ label: g[0], items: g[1].map((p) => ({ value: p[1] + '-' + p[2], text: p[0] + ' · ' + (p[3] || p[1] + '–' + p[2]) })) })),
      typeFrom: type('from'), typeTo: type('to'), typeSingle: type('single'),
      commitFrom: commit('from'), commitTo: commit('to'), commitSingle: commit('single'),
      stepFrom: step('from'), stepTo: step('to'), stepSingle: step('single'),
      setPreset: (event) => { const parts = String(event.target.value).split('-'); if (parts.length === 2) apply(Number(parts[0]), Number(parts[1])); },
      allLevels: () => apply(1, max), down, leave: (event) => this.hideTip(event),
      hover: (event) => {
        const svg = event.currentTarget, rect = svg.getBoundingClientRect();
        const l = Math.max(1, Math.min(max, Math.floor((event.clientX - rect.left) / rect.width * max) + 1));
        const marked = (o.marks || []).filter((m) => m[0] === l).map((m) => ({ color: '#ed9c00', label: m[1], cells: [] }));
        this.showGuide(svg, ((l - 0.5) * unit).toFixed(1), 0, 56);
        this.showTip(event, this.composeTip('Poziom ' + l, fmt(o.counts[l] || 0) + ' aktywnych' + (l >= from && l <= to ? ' · w przedziale' : ''), marked, 'Kliknij: tylko ten poziom · przeciągnij: przedział'));
      },
    };
  }
'''
