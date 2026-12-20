{
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* reveal on scroll: bars grow, the route draws, the claim walkthrough starts */
const onShow = new Map();
const revealer = new IntersectionObserver(entries => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    e.target.classList.add('in');
    onShow.get(e.target)?.();
    revealer.unobserve(e.target);
  }
}, { threshold: 0.3 });
$$('.reveal').forEach(el => revealer.observe(el));

if (reduce) $('.art')?.pauseAnimations?.();

/* skill filter */
const tiles = $$('.tile');
$$('.filter .chip').forEach(chip => chip.addEventListener('click', () => {
  const f = chip.dataset.f;
  $$('.filter .chip').forEach(c => c.setAttribute('aria-pressed', String(c === chip)));
  for (const t of tiles) {
    const hit = f === 'all' || t.dataset.tags.split(' ').includes(f);
    t.classList.toggle('dim', !hit);
    t.classList.toggle('lit', hit && f !== 'all');
  }
}));

/* Groundtruth: add the reranker and watch the gate fail (numbers from results/baseline.json via the README) */
const gt = {
  off: { r: 0.861, m: 0.624, n: 0.607, l: '13 ms' },
  on: { r: 0.867, m: 0.580, n: 0.578, l: '~105 s' }
};
const fmt = v => v.toFixed(3);
const delta = (a, b) => {
  const d = +(b - a).toFixed(3);
  return d === 0 ? '' : (d > 0 ? '+' : '−') + Math.abs(d).toFixed(3);
};
const gtSwitch = $('#gt-rerank');
gtSwitch?.addEventListener('change', () => {
  const on = gtSwitch.checked, v = on ? gt.on : gt.off;
  $('#gt-r').textContent = fmt(v.r);
  $('#gt-m').textContent = fmt(v.m);
  $('#gt-n').textContent = fmt(v.n);
  $('#gt-l').textContent = v.l;
  const set = (id, txt, up) => { const el = $(id); el.textContent = txt; el.className = 'd ' + (txt ? (up ? 'up' : 'down') : ''); };
  set('#gt-rd', on ? delta(gt.off.r, gt.on.r) : '', true);
  set('#gt-md', on ? delta(gt.off.m, gt.on.m) : '', false);
  set('#gt-nd', on ? delta(gt.off.n, gt.on.n) : '', false);
  set('#gt-ld', on ? '~10,000×' : '', false);
  $('.bar[data-c="hybrid_512"]').classList.toggle('on', !on);
  $('.bar[data-c="rerank"]').classList.toggle('off', on);
  const verdict = $('#gt-v');
  verdict.className = 'verdict ' + (on ? 'fail' : 'pass');
  verdict.innerHTML = on
    ? 'Gate fails. MRR@10 fell 0.044 and nDCG@10 fell 0.029, both past tolerance: the right passage ends up lower, at about 10,000× the latency.'
    : 'Gate passes. <code>hybrid_512</code> beats both dense configs on every metric.';
});

/* Doorman: bypass carousel */
const slides = $('#dm-slides');
if (slides) {
  const items = $$('.slide', slides);
  let idx = 0, paused = false;
  const go = i => {
    idx = (i + items.length) % items.length;
    items.forEach((s, n) => { s.classList.toggle('cur', n === idx); s.setAttribute('aria-hidden', String(n !== idx)); });
    $('#dm-count').textContent = `${idx + 1} / ${items.length}`;
  };
  go(0);
  $('#dm-prev').addEventListener('click', () => go(idx - 1));
  $('#dm-next').addEventListener('click', () => go(idx + 1));
  slides.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(idx + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(idx - 1); }
  });
  let x0 = null;
  slides.addEventListener('pointerdown', e => { x0 = e.clientX; });
  slides.addEventListener('pointerup', e => {
    if (x0 === null) return;
    const dx = e.clientX - x0; x0 = null;
    if (Math.abs(dx) > 40) go(idx + (dx < 0 ? 1 : -1));
  });
  const box = $('.dm-demo');
  for (const ev of ['pointerenter', 'focusin']) box.addEventListener(ev, () => { paused = true; });
  for (const ev of ['pointerleave', 'focusout']) box.addEventListener(ev, () => { paused = false; });
  let visible = false;
  const vis = new IntersectionObserver(es => { visible = es[0].isIntersecting; }, { threshold: 0.4 });
  vis.observe(box);
  if (!reduce) setInterval(() => { if (visible && !paused && !document.hidden) go(idx + 1); }, 4200);
}

/* Veil: same message, three destinations, per the shipped default policy */
const VL = {
  a: {
    input: 'Maria Gonzalez (maria@example.com, 415-555-0142) asked about billing.',
    model: { out: [['Maria Gonzalez', 'allow'], [' ('], ['maria@example.com', 'allow'], [', '], ['***-***-0142', 'mask'], [') asked about billing.']],
      rows: [['PERSON', 'allow'], ['EMAIL_ADDRESS', 'allow'], ['PHONE_NUMBER', 'mask']] },
    logs: { out: [['<PERSON:9f3a1c…>', 'hash'], [' ('], ['<EMAIL_ADDRESS:b07e…>', 'hash'], [', '], ['<PHONE_NUMBER>', 'redact'], [') asked about billing.']],
      rows: [['PERSON', 'hash'], ['EMAIL_ADDRESS', 'hash'], ['PHONE_NUMBER', 'redact']] },
    vector: { out: [['<PERSON>', 'redact'], [' ('], ['<EMAIL_ADDRESS>', 'redact'], [', '], ['<PHONE_NUMBER>', 'redact'], [') asked about billing.']],
      rows: [['PERSON', 'redact'], ['EMAIL_ADDRESS', 'redact'], ['PHONE_NUMBER', 'redact']] }
  },
  b: {
    input: 'Maria Gonzalez wants to pay with card 4111 1111 1111 1111.',
    model: { out: [["BlockedError: blocked at destination 'model': CREDIT_CARD", 'block']],
      rows: [['CREDIT_CARD', 'block'], ['PERSON', 'allow']] },
    logs: { out: [['Write dropped: a card number is blocked at every destination.', 'block']],
      rows: [['CREDIT_CARD', 'block'], ['PERSON', 'hash']] },
    vector: { out: [['Write dropped: a card number is blocked at every destination.', 'block']],
      rows: [['CREDIT_CARD', 'block'], ['PERSON', 'redact']] }
  }
};
let vs = 'a', vd = 'model';
const renderVeil = () => {
  const s = VL[vs], d = s[vd];
  $('#vl-in').textContent = s.input;
  $('#vl-out').innerHTML = '<p>' + d.out.map(([t, k]) => k ? `<span class="${k}">${esc(t)}</span>` : esc(t)).join('') + '</p>';
  $('#vl-rows').innerHTML = d.rows.map(([e, a]) => `<li><code>${esc(e)}</code><span class="act ${a}">${esc(a)}</span></li>`).join('');
};
$$('.vl-demo [data-s]').forEach(b => b.addEventListener('click', () => {
  vs = b.dataset.s;
  $$('.vl-demo [data-s]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  renderVeil();
}));
$$('.vl-demo [data-d]').forEach(b => b.addEventListener('click', () => {
  vd = b.dataset.d;
  $$('.vl-demo [data-d]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  renderVeil();
}));

/* ClaimGuard: walk a claim to the human gate, then let the visitor decide */
const steps = $$('#cg-steps li');
if (steps.length) {
  const status = $('#cg-status'), ok = $('#cg-ok'), no = $('#cg-no'), again = $('#cg-re');
  let timer;
  const paint = (at, done) => steps.forEach((li, i) => {
    li.classList.toggle('done', i < done);
    li.classList.toggle('at', i === at);
    li.classList.remove('no');
  });
  const run = () => {
    clearInterval(timer);
    ok.hidden = no.hidden = false; again.hidden = true;
    ok.disabled = no.disabled = true;
    let i = 0;
    status.textContent = 'Agents are working the claim…';
    paint(0, 0);
    timer = setInterval(() => {
      i++;
      paint(i, i);
      if (i === 4) {
        clearInterval(timer);
        status.textContent = 'Waiting for a human to approve the payout.';
        ok.disabled = no.disabled = false;
      }
    }, reduce ? 0 : 650);
  };
  const finish = approved => {
    ok.hidden = no.hidden = true; again.hidden = false;
    if (approved) {
      paint(-1, 6);
      status.textContent = 'Approved. The claims system checked the signed token before writing.';
    } else {
      paint(-1, 4);
      steps[4].classList.add('no');
      status.textContent = 'Rejected. Nothing was written to the claims system.';
    }
    again.focus();
  };
  ok.addEventListener('click', () => finish(true));
  no.addEventListener('click', () => finish(false));
  again.addEventListener('click', run);
  const host = $('.cg-demo');
  if (reduce) paint(4, 4); else onShow.set(host, run);
}

/* VerseFlow: decorative waveform */
const wave = $('#vf-wave');
if (wave) wave.innerHTML = Array.from({ length: 48 }, (_, i) => {
  const h = 22 + Math.abs(Math.sin(i * 0.55) * 46 + Math.sin(i * 1.7) * 22);
  return `<i style="--h:${Math.min(h, 90).toFixed(0)}px;--i:${i}"></i>`;
}).join('');
}
