/* Flight Delays at Four U.S. Hubs — chart code. Plain JavaScript and SVG, no libraries, runs offline.
   Every number on the page comes from the chart data embedded above (built by extra_figures.py, checked by audit.py).
   Charts are drawn once per airport and then updated by scroll steps; "scrub" steps follow the scroll position. */
const data = JSON.parse(document.getElementById('chart-data').textContent);
const HUBS = ['All hubs', 'ORD', 'ATL', 'DFW', 'DEN'];
const HUB_NAME = {'All hubs':'all four hubs', ORD:'Chicago O’Hare', ATL:'Atlanta', DFW:'Dallas/Fort Worth', DEN:'Denver'};
const C = {ink:'#1a1a1a', ink2:'#5c5c5c', ink3:'#8f8f8f', rule:'#e6e6e6', axis:'#c2c2c2', plane:'#f47230', weather:'#257de0'};
const $ = id => document.getElementById(id);
const pct = v => (100 * v).toFixed(1) + '%';
const pct0 = v => Math.round(100 * v) + '%';
const num = n => Number(n).toLocaleString('en-US');
const hourLabel = h => (h % 12 || 12) + (h < 12 ? ' a.m.' : ' p.m.');
const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({1:'st',2:'nd',3:'rd'})[n % 10] || 'th');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const attr = (el, o) => { for (const k in o) el.setAttribute(k, o[k]); return el; };

function tween(ms, step) {
  if (reduce) { step(1); return; }
  const t0 = performance.now();
  const f = t => { const k = Math.min(1, (t - t0) / ms); step(1 - Math.pow(1 - k, 3)); if (k < 1) requestAnimationFrame(f); };
  requestAnimationFrame(f);
}
function table(id, cols, rows) {
  $(id).innerHTML = '<table><thead><tr>' + cols.map(c => '<th scope="col">' + esc(c) + '</th>').join('') + '</tr></thead><tbody>' +
    rows.map(r => '<tr>' + r.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
}
function fillSelect(id, onChange) {
  const s = $(id); HUBS.forEach(h => s.add(new Option(h === 'All hubs' ? 'All four hubs' : h, h)));
  s.addEventListener('change', () => onChange(s.value));
}
/* Scrollytelling: the step in the middle of the screen drives its chart. A step marked "scrub" also reports how far
   the reader has scrolled through it (0 to 1), so a chart can draw itself in time with the scroll. */
const scrubbers = [];
function scrolly(id, onStep, onScrub) {
  const steps = [...document.querySelectorAll('#' + id + ' .step')];
  const dots = $('dots-' + id);
  if (dots) dots.innerHTML = steps.map(() => '<i></i>').join('');
  let cur = -1;
  const set = i => {
    if (i === cur) return; cur = i;
    steps.forEach((s, j) => s.classList.toggle('on', j === i));
    if (dots) [...dots.children].forEach((d, j) => d.classList.toggle('on', j === i));
    onStep(i);
  };
  const pickMiddle = () => {
    const mid = innerHeight / 2; let best = -1;
    steps.forEach((s, j) => { const r = s.getBoundingClientRect(); if (r.top <= mid && r.bottom > mid) best = j; });
    if (best >= 0) { set(best); requestAnimationFrame(runScrub); }
  };
  const io = new IntersectionObserver(pickMiddle, {rootMargin: '-48% 0px -48% 0px'});
  steps.forEach(s => io.observe(s));
  if (onScrub) steps.forEach((s, i) => { if (s.classList.contains('scrub')) scrubbers.push({el: s, i, cb: onScrub, active: () => cur === i}); });
  set(0);
}
let ticking = false;
function runScrub() {
  ticking = false;
  if (reduce) return;                  // with reduced motion, scrub steps show their finished state
  const mid = innerHeight / 2;
  scrubbers.forEach(s => {
    if (!s.active()) return;
    const r = s.el.getBoundingClientRect();
    s.cb(s.i, clamp((mid - r.top) / Math.max(1, r.height), 0, 1));
  });
}
addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(runScrub); } }, {passive: true});

/* ---------------------------------------------------------------- captions that follow the airport picker
   Each chapter's scroll captions are written from the chart data for the airport chosen in that chapter's picker.
   With "All four hubs" they read exactly as the main story; for one airport, every number and every claim
   (which hour leads, which month is worst, which cause is largest) is recomputed, so no sentence states
   something that is not true at that airport. */
const MONTHS = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const atHub = hub => hub === 'All hubs' ? '' : 'At ' + HUB_NAME[hub] + ', ';
const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
function setCaptions(id, list) {
  const divs = document.querySelectorAll('#' + id + ' .step > div');
  list.forEach((h, i) => { if (divs[i]) divs[i].innerHTML = h; });
}
function captionsDay(hub) {
  const S = hourSeries(hub), all = h => S.all.find(p => p.h === h);
  const r = h => '<b>' + pct(all(h).v) + '</b>', vol = h => '<b>' + Math.round(all(h).perDay) + '</b>';
  const peak = S.all.reduce((a, b) => b.v > a.v ? b : a);
  const mon = {}; data.month.filter(m => m[0] === hub).forEach(m => { (mon[m[2]] = mon[m[2]] || [0, 0]); mon[m[2]][0] += m[3] * m[4]; mon[m[2]][1] += m[4]; });
  const worst = Object.keys(mon).map(Number).reduce((a, b) => mon[b][0] / mon[b][1] > mon[a][0] / mon[a][1] ? b : a);
  const su19 = S.su.find(p => p.h === 19), re19 = S.re.find(p => p.h === 19);
  const one = hub !== 'All hubs', name = HUB_NAME[hub];
  return [
    'At the start of the day, the odds are good. Of flights scheduled to leave ' + (one ? name + ' ' : '') + 'at 6 a.m., ' + r(6) + ' left late.',
    'Now keep scrolling, and watch the day unfold hour by hour. The share of late departures ' + (one ? 'climbs through the day' : 'climbs almost without a break') + ', to ' + r(19) + ' by 7 p.m.' +
      (peak.h !== 19 ? ' It peaks at <b>' + pct(peak.v) + '</b> at ' + hourLabel(peak.h) : ''),
    all(8).perDay > all(19).perDay
      ? 'It isn’t just traffic. ' + (one ? 'At ' + name + ', the' : 'The') + ' 8 a.m. hour schedules more flights than 7 p.m., about ' + vol(8) + ' a day against ' + vol(19) + ', yet only ' + r(8) + ' of them left late.'
      : 'Traffic is part of the story here. At ' + name + ', 7 p.m. schedules more flights than 8 a.m., about ' + vol(19) + ' a day against ' + vol(8) + ', and its late share is ' + r(19) + ' against ' + r(8) + '.',
    'Summer makes it worse. On June to August evenings, <b>' + pct(su19.v) + '</b> of 7 p.m. flights ' + (one ? 'from ' + name + ' ' : '') + 'left late, against <b>' + pct(re19.v) + '</b> the rest of the year. ' +
      MONTHS[worst] + ' is the worst month: <b>' + pct(mon[worst][0] / mon[worst][1]) + '</b>.',
    'Your turn. Drag the slider, hover over the chart or pick an airport to see how late your departure time ran.',
  ];
}
function captionsCause(hub) {
  const one = hub !== 'All hubs', name = HUB_NAME[hub];
  const rows = data.cause.filter(r => r[0] === hub);
  const v = (c, h) => rows.find(r => r[1] === c && r[2] === h)[3];
  const cats = [...new Set(rows.map(r => r[1]))];
  const ranked = h => cats.slice().sort((a, b) => v(b, h) - v(a, h));
  const LA = 'Late-arriving aircraft', AO = 'Airline operations';
  const la = h => v(LA, h), laPeak = [...Array(19)].map((_, i) => i + 5).reduce((a, b) => la(b) > la(a) ? b : a);
  // longest run of hours in which late-arriving aircraft is the largest cause
  let best = null, start = null;
  for (let h = 5; h <= 24; h++) {
    const top = h <= 23 && ranked(h)[0] === LA;
    if (top && start === null) start = h;
    if (!top && start !== null) { if (!best || h - start > best[1] - best[0] + 1) best = [start, h - 1]; start = null; }
  }
  const when = h => h === 12 ? 'midday' : hourLabel(h);
  let s1;
  if (!best) s1 = 'Now the other four causes. At ' + name + ', airline operations is the largest reported cause at every hour; late-arriving aircraft ranks ' + ['first', 'second', 'third', 'fourth', 'fifth'][ranked(19).indexOf(LA)] + ' at 7 p.m.';
  else s1 = 'Now the other four causes. ' + (one ? 'At ' + name + ', from ' : 'From ') + when(best[0]) + ' until ' + hourLabel(best[1]) + ', late-arriving aircraft is the largest of the five, ahead of ' +
    (one ? 'the other four' : 'airline operations, the air traffic system and extreme weather') + '.';
  const t22 = ranked(22)[0], t23 = ranked(23)[0];
  let s2;
  if (t22 === t23 && t22 === AO) s2 = best ? 'After 10 p.m., airline operations take over as the largest cause.' : 'After 10 p.m., airline operations remains the largest cause.';
  else if (t22 === t23) s2 = 'After 10 p.m., ' + t22.toLowerCase() + ' is still the largest cause' + (one ? ' at ' + name : '') + ', with ' + ranked(22)[1].toLowerCase() + ' second.';
  else s2 = 'After 10 p.m., the lead changes hands: ' + t22.toLowerCase() + ' is largest at 10 p.m., ' + t23.toLowerCase() + ' at 11 p.m.';
  s2 += ' Routine weather is filed under the air traffic system, so the blue line understates weather’s full role.';
  return [
    'For every delay of 15 minutes or more, airlines report a cause. “Late-arriving aircraft” means the plane showed up late from its previous flight. Scroll to watch it grow from ' + la(5).toFixed(1) + ' minutes per flight at 5 a.m. to <b>' + la(19).toFixed(1) + ' minutes</b> at 7 p.m.' +
      (one && laPeak !== 19 ? ' At ' + name + ' it peaks at ' + la(laPeak).toFixed(1) + ' minutes at ' + hourLabel(laPeak) + ' ' : '').replace(/\. $/, '.'),
    s1, s2,
    'These are the airlines’ own labels. Hover over the chart to read every cause at any hour; the next chart tests them by following each airplane.',
  ];
}
function captionsGrid(hub) {
  const g = (a, b) => '<b>' + pct(data.handoff.find(r => r[0] === hub && r[1] === a && r[2] === b)[3]) + '</b>';
  return [
    'Each square is a group of flights. ' + (hub === 'All hubs' ? 'Start' : 'At ' + HUB_NAME[hub] + ', start') + ' with a plane that arrived on time and had 60 to 89 minutes on the ground: it left late ' + g('0–14 min', '60–89 min') + ' of the time.',
    'The same kind of plane arriving 30 to 59 minutes late, with only 30 to 44 minutes on the ground, left late ' + g('30–59 min', '30–44 min') + ' of the time.',
    'Keep that late plane and scroll to give it more time on the ground. The late share falls from ' + g('30–59 min', '30–44 min') + ' to ' + g('30–59 min', '2 h+') + ' with two hours or more.',
    'The outlined squares are where at least half of departures left late. They form a staircase: the later the plane arrives, the more ground time it needs to recover.',
    'Your turn. Pick an airport, or hover over any square for its exact share and number of flights.',
  ];
}
const BELIEF = {slot: 'crowded departure slots', regional: 'regional partner airlines', tg_wed: 'the day before Thanksgiving'};
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];
function captionsRank(hub) {
  const one = hub !== 'All hubs', name = HUB_NAME[hub];
  const rows = rankRows(hub), R = k => rows.find(r => r[1] === k), b = x => '<b>' + pct(x) + '</b>';
  const ts = R('thunderstorm'), ib = R('inbound'), per100 = r => Math.round(100 * (r[8] - r[7])), o100 = v => Math.round(100 * v);
  const gi = Math.round(100 * (ib[8] - ib[7])), gt = Math.round(100 * (ts[8] - ts[7]));
  const cmp = gi > gt ? 'That jump is bigger than the thunderstorm’s.' : gi === gt ? 'That jump matches the thunderstorm’s.' : 'That jump is close to the thunderstorm’s.';
  const nwTop = rows.slice(0, 5).filter(r => r[2] === 'Not weather').length;
  const w = rows.filter(r => r[2] === 'Weather'), fog = R('fog'), fogGap = fog[8] - fog[7];
  const fogTxt = fogGap < 0 ? 'Dense fog with nothing falling comes with slightly fewer late departures.' : fogGap < .03 ? 'Dense fog with nothing falling barely moves the share.' : 'Dense fog with nothing falling adds ' + Math.round(100 * fogGap) + ' points.';
  const weather = one
    ? 'The weather reasons at ' + name + ': thunderstorms matter most, followed by ' + w[1][3].toLowerCase() + ' and ' + w[2][3].toLowerCase() + '. ' + fogTxt
    : 'The weather reasons: storms matter most, including storms that passed hours earlier or are waiting at the destination. ' + fogTxt;
  const neg = rows.filter(r => r[8] < r[7]), beliefs = neg.filter(r => BELIEF[r[1]]).map(r => BELIEF[r[1]]), others = neg.filter(r => !BELIEF[r[1]]);
  const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  let myths = beliefs.length ? WORDS[beliefs.length] + ' common belief' + (beliefs.length > 1 ? 's fail' : ' fails') + ': ' + list(beliefs) + (beliefs.length > 1 ? ' all come' : ' comes') + ' with <em>fewer</em> late departures' + (one ? ' at ' + name : '') + '.' : 'At ' + name + ', none of the common beliefs comes with fewer late departures.';
  if (others.length) myths += ' So does ' + list(others.map(r => r[1] === 'fog' ? 'dense fog with nothing falling' : r[3].toLowerCase())) + '.';
  return [
    'Start with the weather. ' + (one ? 'At ' + name + ', with' : 'With') + ' a thunderstorm at departure, <b>' + o100(ts[8]) + ' out of every 100</b> flights left late, against ' + o100(ts[7]) + ' on a normal day. It is the biggest weather effect ' + (one ? 'at this airport' : 'in the study') + '.',
    'Now a calm day with a plane whose previous flight landed 30+ minutes late: <b>' + o100(ib[8]) + ' out of every 100</b> left late, against ' + o100(ib[7]) + ' normally. ' + cmp,
    'Here are all 21 reasons in three groups. The biggest jumps are about the airplane: <b>' + WORDS[nwTop].toLowerCase() + '</b> of the five largest are not weather.',
    weather,
    'The calm-day reasons: trouble travels with the plane and the airline, such as a plane that was often late last month, or an airline struggling at its other hubs that day.',
    myths,
    'Your turn. Use the buttons to switch views, pick an airport, or hover over a value to see its comparison group.',
  ];
}
function hourFromPointer(svg, ev, L, R) {
  const p = svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY;
  const q = p.matrixTransform(svg.getScreenCTM().inverse());
  return clamp(Math.round(5 + (q.x - L) / (R - L) * 18), 5, 23);
}
const NS = 'http://www.w3.org/2000/svg';
function drawIn(path, ms) {          // draw a line from left to right (dash-offset animation)
  const len = path.getTotalLength();
  path.style.transition = 'none';
  attr(path, {'stroke-dasharray': len, 'stroke-dashoffset': len});
  if (reduce) { path.setAttribute('stroke-dashoffset', 0); return; }
  path.getBoundingClientRect();
  path.style.transition = 'stroke-dashoffset ' + ms + 'ms cubic-bezier(.3,.6,.2,1), opacity .5s';
  path.setAttribute('stroke-dashoffset', 0);
}

/* ---------------------------------------------------------------- chart 1: across the day */
const H = {L:46, R:612, T:22, B:300, W:690, Hh:336};
const hx = h => H.L + (H.R - H.L) * (h - 5) / 18;
const hy = v => H.B - (H.B - H.T) * v / 0.6;
function hourSeries(hub) {
  const rows = data.hour.filter(r => r[0] === hub);
  const pick = s => rows.filter(r => r[1] === s).sort((a, b) => a[2] - b[2]).map(r => ({h:r[2], v:r[3], n:r[4], perDay:r[5]}));
  const su = pick('Jun–Aug'), re = pick('Sep–May');
  const all = su.map((p, i) => ({h:p.h, v:(p.v * p.n + re[i].v * re[i].n) / (p.n + re[i].n), n:p.n + re[i].n, perDay:p.perDay}));
  return {all, su, re};
}
const lineD = pts => pts.map((p, i) => (i ? 'L' : 'M') + hx(p.h).toFixed(1) + ',' + hy(p.v).toFixed(1)).join('');
const atHour = (pts, h) => { const i = clamp(Math.floor(h) - 5, 0, pts.length - 2), f = h - 5 - i; return pts[i].v + (pts[i + 1].v - pts[i].v) * clamp(f, 0, 1); };
const D1 = {hub:'All hubs', step:0, pick:19, S:null, drawn:0};
function buildHour() {
  const S = D1.S = hourSeries(D1.hub);
  let g = '<svg viewBox="0 0 ' + H.W + ' ' + H.Hh + '" role="img" aria-label="Late share by scheduled hour for ' + esc(HUB_NAME[D1.hub]) + '"><defs><clipPath id="c1"><rect id="c1r" x="0" y="0" height="' + H.Hh + '" width="' + (hx(6) + 4) + '"/></clipPath></defs><g class="grid">';
  for (const v of [0, .1, .2, .3, .4, .5, .6]) g += '<line x1="' + H.L + '" x2="' + H.R + '" y1="' + hy(v) + '" y2="' + hy(v) + '"' + (v === 0 ? ' class="base"' : '') + '/><text class="tick" x="' + (H.L - 8) + '" y="' + (hy(v) + 4) + '" text-anchor="end">' + Math.round(v * 100) + '%</text>';
  g += '</g>';
  for (const h of [6, 9, 12, 15, 19, 23]) g += '<text class="tick" x="' + hx(h) + '" y="' + (H.B + 20) + '" text-anchor="middle">' + hourLabel(h) + '</text>';
  g += '<line id="h-pick" class="fade" x1="0" x2="0" y1="' + H.T + '" y2="' + H.B + '" stroke="' + C.ink + '" stroke-width="1" opacity="0"/>';
  g += '<path id="h-all" class="fade" d="' + lineD(S.all) + '" clip-path="url(#c1)" fill="none" stroke="' + C.plane + '" stroke-width="3" stroke-linejoin="round"/>';
  g += '<path id="h-re" class="fade" d="' + lineD(S.re) + '" fill="none" stroke="' + C.ink3 + '" stroke-width="2.5" stroke-linejoin="round" opacity="0"/>';
  g += '<path id="h-su" class="fade" d="' + lineD(S.su) + '" fill="none" stroke="' + C.plane + '" stroke-width="3" stroke-linejoin="round" opacity="0"/>';
  const a = h => S.all.find(p => p.h === h), s19 = S.su.find(p => p.h === 19), r19 = S.re.find(p => p.h === 19);
  const dot = (id, p, col) => '<circle id="' + id + '" class="fade" cx="' + hx(p.h) + '" cy="' + hy(p.v) + '" r="5.5" fill="' + col + '" stroke="#fff" stroke-width="2" opacity="0"/>';
  const lab = (id, p, txt, dy, anchor) => '<text id="' + id + '" class="lab fade" x="' + hx(p.h) + '" y="' + (hy(p.v) + dy) + '" text-anchor="' + anchor + '" opacity="0">' + esc(txt) + '</text>';
  g += dot('h-d6', a(6), C.plane) + lab('h-l6', a(6), pct(a(6).v) + ' at 6 a.m.', 30, 'start');
  g += dot('h-d8', a(8), C.ink) + lab('h-l8', a(8), '8 a.m.: ' + pct(a(8).v) + ' late, ~' + Math.round(a(8).perDay) + ' flights a day', 30, 'start');
  g += dot('h-d19', a(19), C.plane) + lab('h-l19', a(19), '7 p.m.: ' + pct(a(19).v) + ' late' , -14, 'middle');
  g += lab('h-l19v', a(19), '~' + Math.round(a(19).perDay) + ' flights a day', -32, 'middle');
  g += dot('h-ds', s19, C.plane) + dot('h-dr', r19, C.ink3);
  g += lab('h-ls', s19, 'June–August ' + pct(s19.v), -14, 'middle') + lab('h-lr', r19, 'Sept.–May ' + pct(r19.v), 30, 'middle');
  g += '<circle id="h-head" r="6.5" fill="' + C.plane + '" stroke="#fff" stroke-width="2.5" opacity="0"/><text id="h-live" class="lab live" opacity="0"></text>';
  g += '<rect id="h-hit" x="' + H.L + '" y="' + H.T + '" width="' + (H.R - H.L) + '" height="' + (H.B - H.T) + '" fill="transparent" style="cursor:crosshair"/></svg>';
  $('hour-plot').innerHTML = g;
  const svg = $('hour-plot').querySelector('svg');
  const pick = ev => setPick(hourFromPointer(svg, ev, H.L, H.R));
  $('h-hit').addEventListener('pointermove', pick); $('h-hit').addEventListener('click', pick);
  D1.drawn = 0;
  setCaptions('s-day', captionsDay(D1.hub));
  stepHour(D1.step, true);
}
function setClip(h) { $('c1r').setAttribute('width', hx(h) + 4); }
function scrubHour(i, p) {             // step 1: the line follows the scroll from 6 a.m. to 11 p.m.
  const h = 6 + 17 * p, S = D1.S, v = atHour(S.all, h);
  setClip(h); D1.drawn = Math.max(D1.drawn, h);
  attr($('h-head'), {cx: hx(h), cy: hy(v), opacity: p < 1 ? 1 : 0});
  attr($('h-live'), {x: hx(h), y: hy(v) - 14, 'text-anchor': h > 20 ? 'end' : 'middle', opacity: p < 1 ? 1 : 0});
  $('h-live').textContent = hourLabel(Math.round(h)) + ' · ' + pct(atHour(S.all, Math.round(h)));
  $('h-d19').setAttribute('opacity', h >= 19 ? 1 : 0); $('h-l19').setAttribute('opacity', h >= 19 && p >= .99 ? 1 : 0);
}
function stepHour(step, fresh) {
  D1.step = step;
  const show = (ids, on) => ids.forEach(id => $(id).setAttribute('opacity', on ? 1 : 0));
  const split = step >= 3;
  if (step === 0) setClip(6);
  else if (step === 1) { if (fresh || reduce) setClip(23); else scrubHour(1, clamp((D1.drawn - 6) / 17, 0, 1)); }
  else setClip(23);
  show(['h-d6', 'h-l6'], step === 0);
  show(['h-d8', 'h-l8', 'h-l19v'], step === 2);
  show(['h-d19'], step === 1 || step === 2);
  show(['h-l19'], step === 2 || (step === 1 && (fresh || reduce)));
  $('h-all').setAttribute('opacity', split ? 0 : 1);
  show(['h-ds', 'h-dr', 'h-ls', 'h-lr'], split);
  if (split && $('h-su').getAttribute('opacity') === '0') { $('h-su').setAttribute('opacity', 1); $('h-re').setAttribute('opacity', 1); drawIn($('h-su'), 1200); drawIn($('h-re'), 1400); $('h-re').setAttribute('stroke-dasharray', '6 5'); }
  if (!split) { $('h-su').setAttribute('opacity', 0); $('h-re').setAttribute('opacity', 0); }
  if (step !== 1) { $('h-head').setAttribute('opacity', 0); $('h-live').setAttribute('opacity', 0); }
  $('h-pick').setAttribute('opacity', step >= 4 ? 1 : 0); attr($('h-pick'), {x1: hx(D1.pick), x2: hx(D1.pick)});
  $('hour-legend').innerHTML = split
    ? '<span><i style="--c:' + C.plane + '"></i>June–August</span><span><i class="dash" style="--c:' + C.ink3 + '"></i>September–May</span>'
    : '<span><i style="--c:' + C.plane + '"></i>All seasons</span>';
  hourReadout();
}
function setPick(h) { D1.pick = h; $('pick-hour').value = h; attr($('h-pick'), {x1: hx(h), x2: hx(h), opacity: 1}); hourReadout(); }
function hourReadout() {
  const S = D1.S, h = D1.pick;
  const su = S.su.find(p => p.h === h), re = S.re.find(p => p.h === h), su6 = S.su.find(p => p.h === 6), re6 = S.re.find(p => p.h === 6);
  $('hour-read').innerHTML = '<b>' + hourLabel(h) + ', ' + esc(HUB_NAME[D1.hub]) + ':</b> ' + pct(su.v) + ' late in June–August (about ' + Math.round(su.v * 10) + ' in 10, ' + num(su.n) + ' flights) and ' +
    pct(re.v) + ' in September–May (' + num(re.n) + ' flights). At 6 a.m.: ' + pct(su6.v) + ' and ' + pct(re6.v) + '.';
}
fillSelect('hour-hub', h => { D1.hub = h; buildHour(); });
$('pick-hour').addEventListener('input', e => setPick(+e.target.value));
buildHour();
scrolly('s-day', i => stepHour(i, false), scrubHour);
table('tbl-hour', ['Airport', 'Season', 'Scheduled hour', 'Late share', 'Flights departed'],
  data.hour.map(r => [r[0], r[1], hourLabel(r[2]), pct(r[3]), num(r[4])]));

/* ---------------------------------------------------------------- chart 2: reported causes */
const CAUSES = [
  ['Late-arriving aircraft', C.plane, '', 3],
  ['Airline operations', '#4a4a4a', '', 2],
  ['Air traffic system', C.ink3, '6 4', 2],
  ['Extreme weather', C.weather, '', 2],
  ['Security', '#b5b5b5', '2 4', 1.5],
];
const D2 = {hub:'All hubs', step:0, ser:null, y:null, drawnOthers:false};
function buildCause() {
  const rows = data.cause.filter(r => r[0] === D2.hub);
  const ser = D2.ser = CAUSES.map(([name, col, dash, w], k) => ({k, name, col, dash, w, pts:rows.filter(r => r[1] === name).sort((a, b) => a[2] - b[2]).map(r => ({h:r[2], v:r[3]}))}));
  const max = Math.ceil(Math.max(...rows.map(r => r[3])) / 4) * 4;
  const y = D2.y = v => H.B - (H.B - H.T) * v / max;
  const d = pts => pts.map((q, i) => (i ? 'L' : 'M') + hx(q.h).toFixed(1) + ',' + y(q.v).toFixed(1)).join('');
  let g = '<svg viewBox="0 0 ' + H.W + ' ' + H.Hh + '" role="img" aria-label="Reported delay minutes by cause and hour for ' + esc(HUB_NAME[D2.hub]) + '"><defs><clipPath id="c2"><rect id="c2r" x="0" y="0" height="' + H.Hh + '" width="' + (hx(5) + 4) + '"/></clipPath></defs><g class="grid">';
  for (let v = 0; v <= max; v += 4) g += '<line x1="' + H.L + '" x2="' + H.R + '" y1="' + y(v) + '" y2="' + y(v) + '"' + (v === 0 ? ' class="base"' : '') + '/><text class="tick" x="' + (H.L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + '</text>';
  g += '</g><text class="tick" x="' + H.L + '" y="' + (H.T - 8) + '">minutes per flight</text>';
  for (const h of [6, 9, 12, 15, 19, 23]) g += '<text class="tick" x="' + hx(h) + '" y="' + (H.B + 20) + '" text-anchor="middle">' + hourLabel(h) + '</text>';
  g += '<rect id="c2-band" class="fade" x="' + hx(21.5) + '" y="' + H.T + '" width="' + (hx(23) - hx(21.5) + 6) + '" height="' + (H.B - H.T) + '" fill="#f2f2f2" opacity="0"/>';
  const ends = ser.map(s => ({s, y:y(s.pts[s.pts.length - 1].v)})).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15;
  g += '<defs><clipPath id="c2o"><rect id="c2or" x="0" y="0" height="' + H.Hh + '" width="0"/></clipPath></defs><g clip-path="url(#c2o)">';
  ser.slice(1).reverse().forEach(s => {
    g += '<path id="c2-p' + s.k + '" class="fade" d="' + d(s.pts) + '" fill="none" stroke="' + s.col + '" stroke-width="' + s.w + '" stroke-dasharray="' + s.dash + '" stroke-linejoin="round" opacity="0"/>';
  });
  g += '</g>';
  g += '<path id="c2-p0" d="' + d(ser[0].pts) + '" clip-path="url(#c2)" fill="none" stroke="' + C.plane + '" stroke-width="3" stroke-linejoin="round"/>';
  ser.forEach(s => { const e = ends.find(q => q.s === s);
    g += '<text id="c2-e' + s.k + '" class="fade endlab" x="' + (H.R + 8) + '" y="' + (e.y + 4) + '" style="font-size:12.5px;font-weight:600;fill:' + C.ink + '" opacity="0">' + esc(s.name.replace('Late-arriving aircraft', 'Late aircraft')) + '</text>'; });
  const la = ser[0].pts, a5 = la.find(q => q.h === 5), a19 = la.find(q => q.h === 19);
  g += '<circle id="c2-d19" class="fade" cx="' + hx(19) + '" cy="' + y(a19.v) + '" r="5.5" fill="' + C.plane + '" stroke="#fff" stroke-width="2" opacity="0"/><text id="c2-l19" class="lab fade" x="' + hx(19) + '" y="' + (y(a19.v) - 13) + '" text-anchor="middle" opacity="0">' + a19.v.toFixed(1) + ' min at 7 p.m.</text>';
  g += '<text id="c2-l5" class="lab fade" x="' + (hx(5) + 4) + '" y="' + (y(a5.v) - 12) + '">' + a5.v.toFixed(1) + ' at 5 a.m.</text>';
  g += '<text id="c2-l10" class="lab fade" x="' + hx(22.25) + '" y="' + (H.B - 10) + '" text-anchor="middle" opacity="0">after 10 p.m.</text>';
  g += '<circle id="c2-head" r="6.5" fill="' + C.plane + '" stroke="#fff" stroke-width="2.5" opacity="0"/><text id="c2-live" class="lab live" opacity="0"></text>';
  g += '<line id="c2-x" x1="0" x2="0" y1="' + H.T + '" y2="' + H.B + '" stroke="' + C.ink + '" stroke-width="1" opacity="0"/>';
  g += '<rect id="c2-hit" x="' + H.L + '" y="' + H.T + '" width="' + (H.R - H.L) + '" height="' + (H.B - H.T) + '" fill="transparent" style="cursor:crosshair"/></svg>';
  $('cause-plot').innerHTML = g;
  $('cause-legend').innerHTML = CAUSES.map(([n, c, dd]) => '<span><i class="' + (dd ? 'dash' : '') + '" style="--c:' + c + '"></i>' + esc(n) + '</span>').join('');
  const svg = $('cause-plot').querySelector('svg');
  const read = h => { attr($('c2-x'), {x1: hx(h), x2: hx(h), opacity: 1});
    $('cause-read').innerHTML = '<b>' + hourLabel(h) + ', ' + esc(HUB_NAME[D2.hub]) + ':</b> ' + ser.map(s => esc(s.name.toLowerCase()) + ' ' + s.pts.find(q => q.h === h).v.toFixed(1)).join(' · ') + ' minutes per completed flight.'; };
  const pick = ev => read(hourFromPointer(svg, ev, H.L, H.R));
  $('c2-hit').addEventListener('pointermove', pick); $('c2-hit').addEventListener('click', pick);
  $('cause-read').textContent = 'Hover over or tap the chart to read every category at that hour.';
  D2.drawnOthers = false;
  setCaptions('s-causes', captionsCause(D2.hub));
  stepCause(D2.step, true);
}
function scrubCause(i, p) {             // step 0: the late-aircraft line follows the scroll
  const h = 5 + 18 * p, pts = D2.ser[0].pts, v = atHour(pts, h);
  $('c2r').setAttribute('width', hx(h) + 4);
  attr($('c2-head'), {cx: hx(h), cy: D2.y(v), opacity: p < 1 ? 1 : 0});
  attr($('c2-live'), {x: hx(h), y: D2.y(v) - 14, 'text-anchor': h > 20 ? 'end' : 'middle', opacity: p > .03 && p < 1 ? 1 : 0});
  $('c2-live').textContent = hourLabel(Math.round(h)) + ' · ' + atHour(pts, Math.round(h)).toFixed(1) + ' min';
  $('c2-d19').setAttribute('opacity', h >= 19 ? 1 : 0);
  $('c2-l19').setAttribute('opacity', p >= .99 ? 1 : 0);
  $('c2-l5').setAttribute('opacity', p < .1 ? 1 : 0);
}
function stepCause(step, fresh) {
  D2.step = step;
  const others = step >= 1;
  if (step === 0 && (fresh || reduce)) { $('c2r').setAttribute('width', reduce ? H.W : hx(5) + 4); }
  if (step >= 1) $('c2r').setAttribute('width', H.W);
  if (step === 0 && reduce) { $('c2-d19').setAttribute('opacity', 1); $('c2-l19').setAttribute('opacity', 1); }
  if (step >= 1) { $('c2-head').setAttribute('opacity', 0); $('c2-live').setAttribute('opacity', 0); $('c2-d19').setAttribute('opacity', 1); $('c2-l19').setAttribute('opacity', 1); $('c2-l5').setAttribute('opacity', 0); }
  D2.ser.slice(1).forEach(s => {
    const p = $('c2-p' + s.k);
    p.setAttribute('opacity', !others ? 0 : step === 2 ? (s.name === 'Airline operations' ? 1 : .3) : 1);
    p.setAttribute('stroke-width', step === 2 && s.name === 'Airline operations' ? 3 : s.w);
  });
  const sweep = $('c2or');
  if (others && !D2.drawnOthers) { if (fresh || reduce) sweep.setAttribute('width', H.W); else tween(1400, k => sweep.setAttribute('width', H.L + (H.W - H.L) * k)); }
  if (!others) sweep.setAttribute('width', 0);
  D2.drawnOthers = others;
  D2.ser.forEach(s => $('c2-e' + s.k).setAttribute('opacity', s.k === 0 ? (step >= 1 ? 1 : 0) : !others ? 0 : step === 2 && s.name !== 'Airline operations' ? .35 : 1));
  $('c2-band').setAttribute('opacity', step === 2 ? 1 : 0); $('c2-l10').setAttribute('opacity', step === 2 ? 1 : 0);
}
fillSelect('cause-hub', h => { D2.hub = h; buildCause(); });
buildCause();
scrolly('s-causes', i => stepCause(i, false), scrubCause);
table('tbl-cause', ['Airport', 'Category', 'Scheduled hour', 'Minutes per completed flight'],
  data.cause.map(r => [r[0], r[1], hourLabel(r[2]), r[3].toFixed(2)]));

/* ---------------------------------------------------------------- chart 3: the hand-off */
const IN = ['Early', '0–14 min', '15–29 min', '30–59 min', '1–2 h', '2 h+'];
const IN_LABEL = {'Early':'Early', '0–14 min':'On time (0–14 min)', '15–29 min':'15–29 min late', '30–59 min':'30–59 min late', '1–2 h':'1–2 h late', '2 h+':'2 h+ late'};
const GT = ['Under 30 min', '30–44 min', '45–59 min', '60–89 min', '90–119 min', '2 h+'];
const RAMP = ['#fff4ec', '#fdd6bd', '#f9a878', '#f47230', '#c4521a', '#8a3510'];
function rampColor(t) {
  const x = clamp(t, 0, 1) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(x)), f = x - i;
  const a = RAMP[i].match(/\w\w/g).map(h => parseInt(h, 16)), b = RAMP[i + 1].match(/\w\w/g).map(h => parseInt(h, 16));
  return a.map((v, k) => Math.round(v + (b[k] - v) * f));
}
const D3 = {hub:'All hubs', step:0, built:false, cells:null};
const ROW = '30–59 min';
function buildGrid() {
  D3.cells = new Map(data.handoff.filter(r => r[0] === D3.hub).map(r => [r[1] + '|' + r[2], r]));
  let h = '<div class="axis-x">Scheduled time on the ground before this departure</div><div class="handoff"><span class="h" style="text-align:right;padding-right:8px">Plane arrived</span>' + GT.map(g => '<span class="h">' + esc(g) + '</span>').join('');
  IN.forEach((a, ri) => {
    h += '<span class="r">' + esc(IN_LABEL[a]) + '</span>';
    GT.forEach(g => {
      const r = D3.cells.get(a + '|' + g);
      if (!r) { h += '<span></span>'; return; }
      const rgb = rampColor(r[3]);
      const lum = rgb.map(v => { const c = v / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }).reduce((s, c, i) => s + c * [.2126, .7152, .0722][i], 0);
      const d = IN_LABEL[a] + ', ' + g.toLowerCase() + ' on the ground: ' + pct(r[3]) + ' left late (' + num(r[4]) + ' departures)';
      h += '<button type="button" class="' + (r[4] < 300 ? 'few ' : '') + (D3.built || reduce ? '' : 'pre') + '" data-k="' + esc(a + '|' + g) + '" data-row="' + ri + '" data-d="' + esc(d) + '" aria-label="' + esc(d) + '" style="background-color:rgb(' + rgb.join(',') + ');color:' + (lum < .2 ? '#fff' : C.ink) + '">' + pct0(r[3]) + '</button>';
    });
  });
  $('grid-plot').innerHTML = h + '</div>';
  const read = $('grid-read');
  read.textContent = 'Hover over, tap or tab to a square for its exact share and number of departures.';
  $('grid-plot').querySelectorAll('button').forEach(b => ['pointerenter', 'focus', 'click'].forEach(ev => b.addEventListener(ev, () => { read.textContent = b.dataset.d; })));
  setCaptions('s-handoff', captionsGrid(D3.hub));
  stepGrid(D3.step);
}
function revealGrid() {                // the squares appear row by row, the first time the chart is reached
  if (D3.built) return; D3.built = true;
  $('grid-plot').querySelectorAll('button.pre').forEach(b => setTimeout(() => b.classList.remove('pre'), 60 * +b.dataset.row + 15 * Math.random() * 10));
}
function gridClasses(fn) { $('grid-plot').querySelectorAll('button').forEach(b => { const c = fn(b.dataset.k, D3.cells.get(b.dataset.k)) || {}; ['dim', 'ring', 'hot', 'walk'].forEach(n => b.classList.toggle(n, !!c[n])); }); }
function scrubGrid(i, p) {             // step 2: scrolling walks the late plane along the ground-time columns
  const k = clamp(Math.floor(p * GT.length), 0, GT.length - 1);
  gridClasses(key => key.startsWith(ROW + '|') ? (key === ROW + '|' + GT[k] ? {ring:1} : {walk: GT.indexOf(key.split('|')[1]) > k}) : {dim:1});
  const r = D3.cells.get(ROW + '|' + GT[k]);
  $('grid-read').innerHTML = '<b>30–59 min late, ' + esc(GT[k].toLowerCase()) + ' on the ground:</b> ' + pct(r[3]) + ' left late (' + num(r[4]) + ' departures).';
}
function stepGrid(step) {
  D3.step = step;
  if (step === 0) gridClasses(k => k === '0–14 min|60–89 min' ? {ring:1} : {dim:1});
  else if (step === 1) gridClasses(k => k === ROW + '|30–44 min' ? {ring:1} : k === '0–14 min|60–89 min' ? {} : {dim:1});
  else if (step === 2) scrubGrid(2, 0);
  else if (step === 3) gridClasses((k, r) => r && r[3] >= .5 ? {hot:1} : {});
  else gridClasses(() => ({}));
  if (step !== 2) $('grid-read').textContent = step === 3 ? 'Outlined: squares where at least half of departures left late.' : 'Hover over, tap or tab to a square for its exact share and number of departures.';
}
fillSelect('grid-hub', h => { D3.hub = h; buildGrid(); });
buildGrid();
new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { revealGrid(); o.disconnect(); } }, {threshold:.25}).observe($('grid-plot'));
scrolly('s-handoff', stepGrid, scrubGrid);
table('tbl-grid', ['Airport', 'Plane arrived', 'Ground time', 'Late share', 'Departures'],
  data.handoff.map(r => [r[0], IN_LABEL[r[1]], r[2], pct(r[3]), num(r[4])]));

/* ---------------------------------------------------------------- chart 4: every reason */
const NOTES = {
  storm1: 'A thunderstorm at departure lifts the late share from {thunderstorm.ref} to {thunderstorm.cond}.',
  storm: 'A thunderstorm at departure lifts the late share from {thunderstorm.ref} to {thunderstorm.cond}. On a calm day, a plane whose previous flight landed 30+ minutes late does the same or worse: {inbound.ref} to {inbound.cond}.',
  all: 'Sorted by the size of the gap, four of the top five reasons are about the airplane: a swapped-in aircraft, a diverted or late previous flight, and a late plane with under 40 minutes on the ground.',
  'Weather': 'Storms matter most, including storms that passed hours earlier or are waiting at the destination. Dense fog with nothing falling barely moves the share.',
  'Not weather': 'Measured only on calm days. Trouble travels with the plane and the airline: a plane late last month, or an airline struggling at its other hubs that day.',
  myths: 'Three common beliefs fail: crowded departure slots, regional partner airlines and the day before Thanksgiving all come with fewer late departures.',
};
const D4 = {hub:'All hubs', view:'storm1', visible:false};
const rankRows = hub => data.reasons.filter(r => r[0] === hub && r[7] != null && r[8] != null).sort((a, b) => (b[8] - b[7]) - (a[8] - a[7]));
let X4 = v => v;
const REF = {   // plain words for each comparison group (the grey bar)
  thunderstorm:'no weather', snow:'no weather', rain:'no weather', fog:'clear visibility', wind:'light wind (up to 10 mph)',
  hangover:'no storm in the previous 8 hours', dest_storm:'clear weather at the destination',
  swap:'the planned plane', diverted:'previous flight not diverted', tight_late:'late plane with 90+ min on the ground',
  inbound:'plane arrived less than 15 min late', tight:'60–90 min on the ground', air_else:'airline under 10% late at its other hubs',
  problem_plane:'plane late under 10% of the time last month', after_cancel:'under 1% cancelled the day before',
  busy:'lightest schedule days', xmas:'ordinary days', sunday:'Tuesdays', slot:'quietest departure times',
  regional:'big mainline airlines', tg_wed:'ordinary days',
};
const CAL = ['busy', 'xmas', 'sunday', 'slot', 'regional', 'tg_wed'];   // busy times, holidays and airline type
const GROUPS = [
  {id:'plane', title:'About the airplane', col:C.plane, test:r => r[2] !== 'Weather' && !CAL.includes(r[1])},
  {id:'weather', title:'About the weather', col:C.weather, test:r => r[2] === 'Weather'},
  {id:'cal', title:'Busy times, holidays and airline type', col:'#4a4743', test:r => CAL.includes(r[1])},
];
function buildRank() {
  const rows = rankRows(D4.hub);
  // two bars per reason, out of every 100 flights: how many left late normally (grey) and with the reason (colour)
  X4 = v => 6 + 318 * v;                              // v is a share 0..1
  const tv = [0, .2, .4, .6, .8, 1];
  const ticks = tv.map(t => '<text x="' + X4(t) + '" y="13" text-anchor="' + (t === 0 ? 'start' : 'middle') + '">' + Math.round(t * 100) + '</text>').join('');
  let h = '<div class="rank"><div class="rank-axis"><span>Reason</span><svg viewBox="0 0 360 18" aria-hidden="true">' + ticks + '</svg></div>';
  GROUPS.forEach(g => {
    const gr = rows.filter(g.test);
    if (!gr.length) return;
    h += '<div class="rank-group" data-group="' + g.id + '" style="color:' + g.col + '">' + g.title + '</div>';
    gr.forEach(r => {
      const [, key, kind, label, note, refL, conL, a, b, na, nb] = r;
      const gap = Math.round(100 * (b - a)), low = Math.min(na, nb) < 1000;
      const grid = tv.map(t => '<line x1="' + X4(t) + '" x2="' + X4(t) + '" y1="1" y2="25" stroke="' + C.rule + '"/>').join('');
      const d1 = refL + ': ' + pct(a) + ' late (' + num(na) + ' departures)', d2 = conL + ': ' + pct(b) + ' late (' + num(nb) + ' departures)';
      const A = Math.round(100 * a), B = Math.round(100 * b);
      h += '<div class="rank-row' + (low ? ' low' : '') + '" tabindex="0" data-d="' + esc(label + ': ' + B + ' out of every 100 flights left late with the reason, against ' + A + ' normally. ' + cap1(conL) + ': ' + pct(b) + ' late (' + num(nb) + ' departures); ' + refL + ': ' + pct(a) + ' late (' + num(na) + ' departures)' + (low ? '. Small group' : '')) + '" data-key="' + key + '" data-kind="' + kind + '" data-gap="' + gap + '"><div><p>' + esc(label) + '</p><small class="cmp">Grey bar: ' + esc(REF[key] || refL) + '</small></div>' +
        '<svg viewBox="0 0 360 26" role="img" aria-label="' + esc(label + ': ' + B + ' out of every 100 flights left late with the reason, against ' + A + ' normally') + '">' + grid +
        '<line x1="' + X4(0) + '" x2="' + X4(a) + '" y1="6.5" y2="6.5" stroke="#cfccc6" stroke-width="8"/>' +
        '<text class="nl" x="' + (X4(a) + 4) + '" y="9.8">' + A + '</text>' +
        '<line class="bar-g" x1="' + X4(0) + '" x2="' + X4(0) + '" data-a="' + X4(0) + '" data-b="' + X4(b) + '" y1="17.5" y2="17.5" stroke="' + g.col + '" stroke-width="10"/>' +
        '<text class="cond gl" x="' + (X4(b) + 4) + '" y="21.5" opacity="0" style="transition:opacity .4s .5s">' + B + '</text></svg></div>';
    });
  });
  $('rank-plot').innerHTML = h + '</div>';
  const T = rows.find(r => r[1] === 'thunderstorm');
  if (T) $('rank-how').innerHTML = '<b>How to read it:</b> with a thunderstorm at departure, <b>' + Math.round(100 * T[8]) + '</b> out of every 100 flights left late (coloured bar), against <b>' + Math.round(100 * T[7]) + '</b> with no weather (grey bar). Under each reason, “Grey bar” says what it is compared with.';
  const read = $('rank-read'); read.textContent = 'Hover over a reason for the exact shares and the number of flights.';
  $('rank-plot').querySelectorAll('.rank-row').forEach(v => ['pointerenter', 'focus'].forEach(ev => v.addEventListener(ev, () => { read.textContent = v.dataset.d; })));
  setCaptions('s-rank', D4.caps = captionsRank(D4.hub));
  viewRank(D4.view, D4.visible);
  fitRank();
}
function viewRank(view, instant) {
  D4.view = view;
  const shownFor = el => view === 'all' ? true : view === 'storm1' ? el.dataset.key === 'thunderstorm' : view === 'storm' ? ['thunderstorm', 'inbound'].includes(el.dataset.key) : view === 'myths' ? +el.dataset.gap < 0 : el.dataset.kind === view;
  let k = 0;
  $('rank-plot').querySelectorAll('.rank-row').forEach(row => {
    const on = shownFor(row); row.classList.toggle('dim', !on);
    // bars grow from the comparison rate to the rate with the reason, row by row, the first time a row is shown
    const bar = row.querySelector('.bar-g'), dot = row.querySelector('.cond');
    // until then only the open reference dot shows; outside the storm views every row grows, highlighted rows first
    const grow = on || (view !== 'storm1' && view !== 'storm');
    if (grow && D4.visible && bar.getAttribute('x2') === bar.dataset.a) {
      const go = () => { dot.setAttribute('opacity', 1); bar.setAttribute('x2', bar.dataset.b); };
      if (instant || reduce) go(); else setTimeout(go, on ? 40 * k++ : 300);
    }
  });
  const fill = s => s.replace(/\{(\w+)\.(ref|cond)\}/g, (_, key, w) => { const r = data.reasons.find(q => q[0] === D4.hub && q[1] === key); return pct(w === 'ref' ? r[7] : r[8]); });
  const ci = {storm1:[0], storm:[0, 1], all:[2], 'Weather':[3], 'Not weather':[4], myths:[5]}[view];
  const tmp = document.createElement('div'); tmp.innerHTML = D4.caps ? ci.map(i => D4.caps[i]).join(' ') : fill(NOTES[view]);
  $('rank-note').textContent = tmp.textContent;
  document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === (view === 'storm1' ? 'storm' : view))));
}
function fitRank() {                   // keep the whole ranked chart on screen while it is pinned (desktop)
  const fig = document.querySelector('#s-rank .sticky figure');
  const st = fig.parentElement;
  fig.style.transform = ''; fig.style.width = ''; st.style.height = '';
  if (innerWidth <= 900) return;
  const avail = innerHeight - 84, h = fig.getBoundingClientRect().height;
  if (h > avail) {
    const k = Math.max(.62, avail / h); fig.style.transform = 'scale(' + k + ')'; fig.style.width = (100 / k) + '%';
    // if it still does not fit, give the pinned area the chart's full height so nothing below can slide under it
    const hk = h * k; if (hk > avail) st.style.height = Math.ceil(hk + 24) + 'px';
  }
}
addEventListener('resize', fitRank);
fillSelect('rank-hub', h => { D4.hub = h; buildRank(); });
document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => viewRank(b.dataset.view)));
buildRank();
new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { o.disconnect(); D4.visible = true; viewRank(D4.view); } }, {threshold:.15}).observe($('rank-plot'));
if (innerWidth > 900) {
  const steps = [...document.querySelectorAll('#s-rank .step')];
  scrolly('s-rank', i => viewRank(steps[i].dataset.view));
} else viewRank('storm');
table('tbl-rank', ['Airport', 'Reason', 'Category', 'Comparison group', 'Late share', 'Departures', 'With the reason', 'Late share', 'Departures'],
  data.reasons.map(r => [r[0], r[3], r[2], r[5], pct(r[7]), num(r[9]), r[6], pct(r[8]), num(r[10])]));

/* ---------------------------------------------------------------- numbers in the text */
(function fillNumbers() {
  const words = ['None', 'One', 'Two', 'Three', 'Four', 'Five'];
  const all = rankRows('All hubs'), nwTop = all.slice(0, 5).filter(r => r[2] === 'Not weather').length;
  const S = hourSeries('All hubs');
  document.querySelectorAll('[data-num]').forEach(el => {
    const [k, a, b] = el.dataset.num.split('|'); let v = '';
    if (k === 'hourall') v = pct(S.all.find(p => p.h === +a).v);
    else if (k === 'vol') v = String(Math.round(S.all.find(p => p.h === +a).perDay));
    else if (k === 'hour') v = pct(data.hour.find(r => r[0] === 'All hubs' && r[1] === a && r[2] === +b)[3]);
    else if (k === 'reason') { const r = data.reasons.find(q => q[0] === 'All hubs' && q[1] === a); v = pct(b === 'ref' ? r[7] : r[8]); }
    else if (k === 'grid') v = pct(data.handoff.find(r => r[0] === 'All hubs' && r[1] === a && r[2] === b)[3]);
    else if (k === 'prior') v = pct(data.prior_leg.find(r => r[0] === +a)[1]);
    else if (k === 'nwtop') v = words[nwTop];
    else if (k === 'july' || k === 'autumn') { const ms = k === 'july' ? [7] : [9, 10, 11]; const rs = data.month.filter(r => r[0] === 'All hubs' && ms.includes(r[2]));
      v = pct(rs.reduce((s, r) => s + r[3] * r[4], 0) / rs.reduce((s, r) => s + r[4], 0)); }
    else if (k === 'event') { const e = data.events.find(q => q[0] === a), r = e[4] / e[5]; v = r < .01 ? (100 * r).toFixed(2) + '%' : pct(r); }
    else if (k === 'eventn') { const e = data.events.find(q => q[0] === a); v = num(e[4]) + ' of ' + num(e[5]); }
    else if (k === 'csrank' || k === 'notamrank') { const n = data.days.find(r => r[0] === (k === 'csrank' ? '2024-07-19' : '2023-01-11'))[4];
      v = ['', '', 'second-', 'third-', 'fourth-', 'fifth-'][n] || ordinal(n) + ' '; }
    el.textContent = v;
  });
  // big figures count up once when they come into view (the final text is already in the page for print and screen readers)
  if (reduce) return;
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return; io.unobserve(e.target);
    const el = e.target, final = el.textContent, m = final.match(/^([\d.]+)(.*)$/); if (!m) return;
    const target = parseFloat(m[1]), dec = (m[1].split('.')[1] || '').length;
    el.setAttribute('aria-label', final);
    tween(1100, k => { el.textContent = (target * k).toFixed(dec) + m[2]; });
  }), {threshold: 1});
  document.querySelectorAll('.count').forEach(el => io.observe(el));
})();

/* ---------------------------------------------------------------- top bar: current section and reading progress */
(function bar() {
  const links = [...document.querySelectorAll('.bar nav a')], secs = links.map(a => document.querySelector(a.getAttribute('href')));
  const prog = $('progress');
  const on = () => { const d = document.documentElement; prog.style.width = (100 * d.scrollTop / (d.scrollHeight - d.clientHeight)) + '%';
    let k = -1; secs.forEach((s, i) => { if (s.getBoundingClientRect().top < 140) k = i; }); links.forEach((a, i) => a.classList.toggle('on', i === k)); };
  addEventListener('scroll', on, {passive:true}); on();
  addEventListener('beforeprint', () => document.querySelectorAll('details').forEach(d => d.open = true));
})();
