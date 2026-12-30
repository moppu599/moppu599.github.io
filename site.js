{
  const root = document.documentElement, $ = (q, p = document) => [...p.querySelectorAll(q)], one = q => document.querySelector(q);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const save = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} };
  const load = k => { try { return localStorage.getItem(k); } catch {} };
  root.classList.add('js');

  // 明るさ。「端末に合わせる」を選ぶと、端末の設定が変わったときも自動で追いかける
  const radios = $('[name=theme]');
  const show = v => { v ? root.dataset.theme = v : delete root.dataset.theme; for (const r of radios) r.checked = r.value === v; };
  show(root.dataset.theme || '');
  for (const r of radios) r.addEventListener('change', () => {
    save('theme', r.value);
    if (!document.startViewTransition || calm.matches) return show(r.value);
    root.classList.add('turn');
    document.startViewTransition(() => show(r.value)).finished.finally(() => root.classList.remove('turn'));
  });
  addEventListener('storage', ev => ev.key === 'theme' && show(ev.newValue || ''));

  // 動き。映像と画像の切り替えは、画面に入っている間だけ動く。止めるボタンは全体に効き、次に来たときも覚えている
  // 動きを減らす設定や、通信量を抑える設定のときは、はじめから止めておく
  let still = load('still') ? load('still') === '1' : calm.matches || !!navigator.connection?.saveData;
  const seen = new Set(), apply = el => {
    const go = seen.has(el) && !still && !document.hidden;
    if (el.tagName === 'VIDEO') go ? el.play().catch(() => {}) : el.pause();
    else { clearInterval(el.timer); if (go) el.timer = setInterval(() => next(el), 3600); }
  };
  const mark = (el, n, text) => {
    const v = el.closest('.view'); if (v) $('.ticks b', v).forEach((t, i) => t.classList.toggle('on', i === n));
    const cap = 'caps' in el.dataset && one('.view-cap'); if (cap && text && cap.textContent !== text) cap.textContent = text;
  };
  const next = (el, d = 1) => {
    const im = $('img', el), i = im.findIndex(x => x.classList.contains('on')), j = (i + d + im.length) % im.length, a = im[i], b = im[j];
    if (i === j) return;
    b.loading = 'eager';
    b.decode().then(() => {
      if (!a.classList.contains('on')) return;
      for (const x of im) x.classList.remove('was', 'in');
      a.classList.replace('on', 'was'); b.classList.add('on', 'in');
      clearTimeout(el.clean); el.clean = setTimeout(() => { a.classList.remove('was'); b.classList.remove('in'); }, 700);
      mark(el, j, b.alt);
    }).catch(() => {});
  };
  // 動画は、場面の始まる秒数（data-scenes）をもとに、前後の場面へ飛ぶ
  const list = v => v.scenes ||= JSON.parse(v.dataset.scenes || '[]');
  const at = v => { const t = v.want ?? v.currentTime; return Math.max(0, list(v).findLastIndex(s => s[0] <= t + .05)); };
  const tell = v => { if (list(v).length) { const n = at(v); mark(v, n, list(v)[n][1]); } };
  const jump = (v, d) => {
    const s = list(v); if (s.length < 2) return;
    const t = s[(at(v) + d + s.length) % s.length][0]; v.want = t; tell(v);
    if (v.readyState) v.currentTime = t; else { v.preload = 'auto'; v.addEventListener('loadedmetadata', () => { v.currentTime = v.want ?? t; }, { once: true }); v.load(); apply(v); }
  };
  const track = el => { if (el.tagName === 'VIDEO') { el.addEventListener('timeupdate', () => el.want == null && tell(el)); el.addEventListener('seeked', () => { el.want = null; tell(el); }); } };
  const step = (view, d) => {
    const el = [...view.querySelectorAll('video.auto, .slides')].at(-1); if (!el) return;
    if (el.tagName === 'VIDEO') jump(el, d); else { next(el, d); clearInterval(el.timer); apply(el); }
  };
  for (const view of $('.view')) {
    let x0 = null, moved = false;
    for (const b of $('[data-step]', view)) b.addEventListener('click', () => { if (!moved) step(view, +b.dataset.step); });
    view.addEventListener('pointerdown', ev => { x0 = ev.pointerType === 'mouse' ? null : ev.clientX; moved = false; });
    view.addEventListener('pointerup', ev => { if (x0 == null) return; const d = ev.clientX - x0; if (Math.abs(d) > 40) { moved = true; step(view, -Math.sign(d)); } });
    view.addEventListener('click', ev => { if (moved) { ev.preventDefault(); moved = false; } }, true);
  }
  const io = new IntersectionObserver(xs => { for (const x of xs) { x.isIntersecting ? seen.add(x.target) : seen.delete(x.target); apply(x.target); } }, { threshold: .35 });
  let moving = $('video.auto, .slides'); for (const el of moving) { io.observe(el); track(el); }
  document.addEventListener('visibilitychange', () => moving.forEach(apply));
  const label = () => { for (const b of $('.still')) { b.setAttribute('aria-pressed', still); b.querySelector('span').textContent = still ? '動かす' : '動きを止める'; } };
  for (const b of $('.still')) b.addEventListener('click', () => { still = !still; save('still', still ? '1' : '0'); label(); moving.forEach(apply); });
  label();

  // しぼり込みをURLに残す（戻ったときや、人に送ったときも同じ表示になる）
  const q = new URLSearchParams(location.search).get('show');
  for (const r of $('[name=f]')) {
    if (r.value === q) r.checked = true;
    r.addEventListener('change', () => { const u = new URL(location); r.value === 'all' ? u.searchParams.delete('show') : u.searchParams.set('show', r.value); try { history.replaceState(null, '', u); } catch {} });
  }

  // はじめの画面。作品を選ぶと、映像・説明・帯の色が替わる。誰も触らない間は、順に送る
  const hero = one('#hero');
  if (hero) {
    const works = JSON.parse(one('#picks').textContent), pick = $('.roster button'), screen = one('#screen'), stage = one('#screen>a'), link = one('#now-link');
    let cur = 0, auto = true, left = 16, inside = false;
    const make = w => {
      const layer = document.createElement('span'); layer.className = 'layer';
      layer.innerHTML = w.shots
        ? `<span class="slides">${w.shots.map((n, i) => `<img${i ? '' : ' class="on"'} src="media/${w.slug}-${n}-1600.webp" alt="">`).join('')}</span>`
        : `<video class="auto" src="media/${w.slug}.mp4" poster="media/${w.slug}-poster.webp" muted loop playsinline preload="none"></video>`;
      if (!w.shots) { layer.firstChild.muted = true; layer.firstChild.dataset.scenes = JSON.stringify(w.scenes || []); }
      track(layer.firstChild);
      return layer;
    };
    const select = async n => {
      if (n === cur) return;
      cur = n; left = 16; const w = works[n], layer = make(w), el = layer.firstChild;
      pick.forEach((b, i) => b.setAttribute('aria-pressed', i === n));
      link.textContent = w.title; link.href = stage.href = `works/${w.slug}.html`;
      one('#now-line').textContent = w.line; one('#now-meta').textContent = w.meta;
      const im = new Image(); im.src = w.shots ? el.querySelector('img').src : el.poster; await im.decode().catch(() => {});
      if (cur !== n) return;
      document.body.style.setProperty('--c', w.color);
      const old = [...stage.children], sweep = document.createElement('i'); sweep.className = 'sweep'; layer.classList.add('in');
      const n1 = w.shots ? w.shots.length : (w.scenes || []).length, bar = one('#screen .ticks'); bar.innerHTML = '<b></b>'.repeat(n1); bar.firstChild?.classList.add('on');
      stage.append(sweep, layer); moving.push(el); io.observe(el);
      setTimeout(() => {
        for (const o of [...old, sweep]) { const v = o.firstChild; if (v) { io.unobserve(v); seen.delete(v); apply(v); moving = moving.filter(x => x !== v); } o.remove(); }
        layer.classList.remove('in');
      }, calm.matches ? 0 : 720);
    };
    screen.addEventListener('click', () => { auto = false; });
    const choose = n => { auto = false; select((n + works.length) % works.length); };
    pick.forEach((b, i) => b.addEventListener('click', () => choose(i)));
    one('.roster').addEventListener('keydown', ev => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (!d) return;
      ev.preventDefault(); choose(cur + d); pick[cur].focus();
    });
    hero.addEventListener('pointerenter', ev => { inside = ev.pointerType === 'mouse'; });
    hero.addEventListener('pointerleave', () => { inside = false; });
    setInterval(() => {
      if (!auto || still || inside || document.hidden || hero.contains(document.activeElement) || scrollY > hero.offsetHeight * .5) return;
      if (--left <= 0) select((cur + 1) % works.length);
    }, 1000);
  }

  // 型どうしの勝率表
  const mx = one('#matrix');
  if (mx) {
    const { g, m } = JSON.parse(one('#matchup').textContent), n = Math.sqrt(m.length / 2), cell = 8, gap = 6, at = [], own = [];
    let p = 0; g.forEach(([, k], i) => { for (let j = 0; j < k; j++) { at.push(p); own.push(i); p += cell; } p += gap; });
    mx.width = mx.height = p - gap; const x = mx.getContext('2d'), v = (r, c) => parseInt(m.substr((r * n + c) * 2, 2), 16);
    const mix = (a, b, t) => `rgb(${a.map((q, i) => Math.round(q + (b[i] - q) * t))})`, mid = [51, 57, 60], win = [255, 212, 0], lose = [63, 140, 255];
    const draw = () => { x.clearRect(0, 0, mx.width, mx.height); for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const t = v(r, c) / 50 - 1; x.fillStyle = mix(mid, t > 0 ? win : lose, Math.abs(t)); x.fillRect(at[c], at[r], cell, cell); } };
    draw();
    const cellOut = one('#cell'), text = cellOut.textContent, find = q => at.findLastIndex(a => a <= q);
    const point = ev => {
      const b = mx.getBoundingClientRect(), s = mx.width / b.width, c = find((ev.clientX - b.left) * s), r = find((ev.clientY - b.top) * s); if (r < 0 || c < 0) return;
      draw(); x.strokeStyle = '#fff'; x.lineWidth = 2; x.strokeRect(at[c] - 1, at[r] - 1, cell + 2, cell + 2);
      cellOut.textContent = `${g[own[r]][0]}の型が、${g[own[c]][0]}の型に${v(r, c)}%勝つ`;
    };
    mx.addEventListener('pointermove', point); mx.addEventListener('pointerdown', point);
    mx.addEventListener('pointerleave', () => { draw(); cellOut.textContent = text; });
  }

  // 画像の拡大。左右キーとスワイプで送れる
  const box = one('.box'), shots = $('.shot');
  if (box) {
    let i = 0, x0 = 0, swiped = false;
    const img = box.querySelector('img'), cap = box.querySelector('p');
    const go = n => { i = (n + shots.length) % shots.length; img.src = shots[i].href; img.alt = shots[i].dataset.cap; cap.textContent = `${shots[i].dataset.cap}（${i + 1}/${shots.length}）`; };
    shots.forEach((a, n) => a.addEventListener('click', ev => { if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return; ev.preventDefault(); go(n); box.showModal(); }));
    for (const b of $('[data-go]', box)) b.addEventListener('click', () => go(i + +b.dataset.go));
    box.querySelector('[data-close]').addEventListener('click', () => box.close());
    box.addEventListener('keydown', ev => { if (ev.key === 'ArrowLeft') go(i - 1); if (ev.key === 'ArrowRight') go(i + 1); });
    box.addEventListener('click', ev => { if (ev.target === box) return box.close(); if (ev.target === img && !swiped) { const r = img.getBoundingClientRect(); go(i + (ev.clientX < r.left + r.width / 2 ? -1 : 1)); } swiped = false; });
    box.addEventListener('pointerdown', ev => { x0 = ev.clientX; });
    box.addEventListener('pointerup', ev => { const d = ev.clientX - x0; if (ev.pointerType !== 'mouse' && Math.abs(d) > 50) { swiped = true; go(i - Math.sign(d)); } });
  }
}
