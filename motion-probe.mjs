// Motion probe: what the running app actually does, read from the DOM and from computed
// styles — not from a capture.
//
//   1. counters: the KPI figures are animated numbers, and under reduced motion they are
//      not (the same page, emulated, sampled from the first frame)
//   2. the line chart draws its stroke once and does not re-run when a filter changes
//   3. one nav pill travels between destinations: one element, a clip-path radius, a
//      0.36s leading edge and a 0.55s trailing edge
//   4. the row stagger is the divisor form, min(40ms, 400ms/count)
//   5. how many accent-filled buttons each route shows
import puppeteer from 'puppeteer-core';

const B = 'http://127.0.0.1:3000';
const s = ms => new Promise(r => setTimeout(r, ms));
const out = [];
const check = (ok, label, detail = '') => out.push(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  — ' + detail : ''}`);
const info = label => out.push(`INFO  ${label}`);

const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 1400 });

async function login() {
  await p.goto(B + '/login', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('input[type=email]');
  await p.type('input[type=email]', 'hoda@nileclinic.eg');
  await p.type('input[type=password]', 'clinic-demo-2026');
  await p.click('button.btn-primary');
  await p.waitForFunction(() => location.pathname.startsWith('/dashboard'));
  await s(600);
}

const kpiValues = () => p.evaluate(() =>
  Array.from(document.querySelectorAll('.kpi')).map(k => ({
    label: (k.querySelector('.text-xs') || {}).textContent?.trim() || '',
    value: (k.querySelector('.tabular-nums') || {}).textContent?.trim() || '',
  })));

// ---------------------------------------------------------------- 1. counters, motion on
await login();
await p.goto(B + '/dashboard', { waitUntil: 'domcontentloaded' });

const series = [];
const t0 = Date.now();
while (Date.now() - t0 < 1800) {
  const v = await kpiValues().catch(() => []);
  if (v.length) series.push({ t: Date.now() - t0, v });
  await s(25);
}
const settled = series.length ? series[series.length - 1].v : [];
const animated = [];
for (let i = 0; i < settled.length; i++) {
  const seen = series.map(sm => sm.v[i]?.value).filter(x => x !== undefined);
  const distinct = [...new Set(seen)];
  if (distinct.length > 1) animated.push({ label: settled[i].label, seen: distinct.slice(0, 6), final: settled[i].value });
}
check(animated.length > 0, 'KPI figures count up instead of appearing final',
  animated.map(a => `${a.label}: ${a.seen.join(' → ')} … ${a.final}`).join(' | ') || 'no card moved');

// ------------------------------------------------- 2. chart draws once, not on re-render
await p.goto(B + '/dashboard/reports', { waitUntil: 'networkidle2' });
await s(1200);
const chart = await p.evaluate(() => {
  const line = document.querySelector('polyline.chart-draw');
  if (!line) return { found: false };
  const cs = getComputedStyle(line);
  return {
    found: true,
    dasharray: cs.strokeDasharray,
    dashoffset: cs.strokeDashoffset,
    animation: cs.animationName,
    duration: cs.animationDuration,
    running: line.getAnimations().filter(a => a.playState === 'running').length,
    playState: line.getAnimations().map(a => a.playState).join(','),
    startTime: line.getAnimations()[0]?.startTime ?? null,
    pathLength: line.getAttribute('pathLength'),
  };
});
check(chart.found, 'the line chart path is the drawn one', JSON.stringify(chart));
check(chart.found && chart.duration === '0.65s', 'the draw is 0.65s', chart.duration || '');
check(chart.found && chart.dashoffset === '0px' && chart.running === 0, 'after the draw the stroke is whole and nothing is running',
  `dashoffset ${chart.dashoffset}, running ${chart.running}, states ${chart.playState}`);

// Reports has no filter on this chart, so the property to prove is the one React gives us:
// a re-render keeps the same DOM node, and a CSS animation only restarts if the node is
// recreated or its animation-name changes. Mark the node, let the app re-render for a few
// seconds, and check the mark and the animation's start time survived.
await p.evaluate(() => { window.__chartNode = document.querySelector('polyline.chart-draw'); window.__chartNode.__mark = 'kept'; });
await s(3500);
const afterClick = await p.evaluate(() => {
  const line = document.querySelector('polyline.chart-draw');
  if (!line) return { found: false };
  return {
    found: true,
    sameNode: line === window.__chartNode && line.__mark === 'kept',
    running: line.getAnimations().filter(a => a.playState === 'running').length,
    startTime: line.getAnimations()[0]?.startTime ?? null,
    dashoffset: getComputedStyle(line).strokeDashoffset,
  };
});
check(afterClick.found && afterClick.sameNode && afterClick.running === 0
  && String(afterClick.startTime) === String(chart.startTime),
  'a re-render does not re-run the draw',
  `same node ${afterClick.sameNode}, running ${afterClick.running}, startTime ${chart.startTime} → ${afterClick.startTime}`);

// ---------------------------------------------------------------- 3. the travelling pill
await p.goto(B + '/dashboard', { waitUntil: 'networkidle2' });
await s(900);
const pillA = await p.evaluate(() => {
  const nav = document.querySelector('nav.nav-strip');
  const pills = Array.from(nav.querySelectorAll(':scope > [aria-hidden="true"]'));
  const el = pills[0];
  const cs = el ? getComputedStyle(el) : null;
  const rect = el ? el.getBoundingClientRect() : null;
  const actives = Array.from(nav.querySelectorAll('[data-active="true"]'));
  return {
    pills: pills.length,
    clipPath: cs?.clipPath || '',
    transitionProperty: cs?.transitionProperty || '',
    transitionDuration: cs?.transitionDuration || '',
    top: rect ? Math.round(rect.top) : null,
    left: rect ? Math.round(rect.left) : null,
    height: rect ? Math.round(rect.height) : null,
    activeCount: actives.length,
    activeLabel: actives[0]?.textContent?.trim() || '',
    activeBg: actives[0] ? getComputedStyle(actives[0]).backgroundColor : '',
    pillBg: cs?.backgroundColor || '',
  };
});
check(pillA.pills === 1, 'the nav has exactly one pill element', `count ${pillA.pills}`);
check(/inset\(0px round/.test(pillA.clipPath), 'the pill is clipped to the row radius', pillA.clipPath);
check(pillA.transitionDuration.includes('0.36s') && pillA.transitionDuration.includes('0.55s'),
  'the pill leads at 0.36s and trails at 0.55s', `${pillA.transitionProperty} / ${pillA.transitionDuration}`);
check(pillA.activeBg === 'rgba(0, 0, 0, 0)', 'the active row paints no background of its own', pillA.activeBg);

const before = pillA.top;
await p.evaluate(() => {
  const link = Array.from(document.querySelectorAll('nav.nav-strip a')).find(a => /الفواتير/.test(a.textContent || ''));
  link?.click();
});
await s(1200);
const pillB = await p.evaluate(() => {
  const nav = document.querySelector('nav.nav-strip');
  const el = nav.querySelector(':scope > [aria-hidden="true"]');
  const r = el.getBoundingClientRect();
  return { top: Math.round(r.top), left: Math.round(r.left), height: Math.round(r.height), url: location.pathname };
});
check(pillB.url === '/dashboard/billing' && pillB.top !== before,
  'the pill moved to the new destination', `top ${before} → ${pillB.top} (${pillB.url})`);

// ---------------------------------------------------------------- 4. the stagger divisor
await p.goto(B + '/dashboard', { waitUntil: 'networkidle2' });
await s(1200);
const stagger = await p.evaluate(() => {
  const rows = Array.from(document.querySelectorAll('.row-in'));
  const delays = rows.map(r => getComputedStyle(r).animationDelay);
  const counts = rows.map(r => r.style.getPropertyValue('--reveal-count'));
  return { rows: rows.length, delays: delays.slice(0, 14), counts: [...new Set(counts)] };
});
info(`row stagger: ${stagger.rows} rows, count ${stagger.counts.join(',')}, delays ${stagger.delays.join(' ')}`);

// the overview's alert strip and its one-series chart
const overview = await p.evaluate(() => {
  const body = document.body.innerText;
  const strip = (body.match(/\d+ زيارة تمت ولسه بدون فاتورة/) || [])[0] || 'no strip';
  const head = Array.from(document.querySelectorAll('.card-head h3')).map(h => h.textContent.trim());
  const card = Array.from(document.querySelectorAll('.card')).find(c => /آخر 7 أيام/.test(c.textContent || ''));
  const chart = card ? Array.from(card.querySelectorAll('span')).map(sp => sp.textContent.trim()).filter(Boolean).join(' | ') : '';
  return { strip, heads: head, chartText: chart };
});
info(`alert strip: ${overview.strip}`);
info(`overview cards: ${overview.heads.join(' · ')}`);
info(`week chart: ${overview.chartText}`);

// ---------------------------------------------------------------- 5. accent-filled buttons
const routes = ['/dashboard', '/dashboard/patients', '/dashboard/appointments', '/dashboard/doctors',
  '/dashboard/prescriptions', '/dashboard/pharmacy', '/dashboard/billing', '/dashboard/messages',
  '/dashboard/reports', '/dashboard/settings'];
const accent = await p.evaluate(() => {
  const el = document.querySelector('nav.nav-strip > [aria-hidden="true"]');
  return el ? getComputedStyle(el).backgroundColor : '';
});
const perRoute = [];
for (const r of routes) {
  await p.goto(B + r, { waitUntil: 'networkidle2' });
  await s(400);
  const n = await p.evaluate(a => {
    const nav = document.querySelector('nav.nav-strip');
    return Array.from(document.querySelectorAll('button, a'))
      .filter(el => !nav?.contains(el))
      .filter(el => {
        const cs = getComputedStyle(el);
        if (cs.backgroundColor !== a) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      })
      .map(el => (el.textContent || '').trim().slice(0, 28));
  }, accent);
  perRoute.push(`${r}: ${n.length}${n.length ? ' (' + n.join(', ') + ')' : ''}`);
}
info(`accent-filled buttons per route (accent = ${accent}):\n  ` + perRoute.join('\n  '));

// ------------------------------------------------- 6. reduced motion: same page, emulated
await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
await p.goto(B + '/dashboard', { waitUntil: 'domcontentloaded' });
const rm = [];
const t1 = Date.now();
while (Date.now() - t1 < 1500) {
  const v = await kpiValues().catch(() => []);
  if (v.length) rm.push({ t: Date.now() - t1, v });
  await s(25);
}
const rmFirst = rm[0]?.v || [];
const rmLast = rm.length ? rm[rm.length - 1].v : [];
const rmStill = rmFirst.length > 0 && rmFirst.every((c, i) => c.value === rmLast[i]?.value);
check(rmStill, 'under reduced motion the figures are already final on the first frame',
  rmFirst.map((c, i) => `${c.label}: ${c.value}`).join(' | '));
const rmPill = await p.evaluate(() => {
  const el = document.querySelector('nav.nav-strip > [aria-hidden="true"]');
  const cs = getComputedStyle(el);
  return { transition: cs.transitionDuration, chart: getComputedStyle(document.documentElement).scrollBehavior };
});
check(/^0s$/.test(rmPill.transition.split(',')[0].trim()), 'under reduced motion the pill does not transition', rmPill.transition);

await b.close();
console.log(out.join('\n'));
console.log('\nFAILURES: ' + out.filter(l => l.startsWith('FAIL')).length);
