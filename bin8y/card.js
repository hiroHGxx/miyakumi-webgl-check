/* 便7c-1 満願の札（SPEC §3h ③）。Unity から届いた数と印だけで、画面の外の canvas 1200×675 に一枚を描き、PNG に焼いておく。
   主の名・五行の並び・御霊の絵は、通信にもここにも無い。外の画像を一枚も読まない（drawImage を使わない）。時刻・乱数も使わない＝同じ状態なら同じ画素。
   押した瞬間は共有を呼ぶだけ（iOS は押してから焼くと共有の資格が切れる）。色は design-tokens の系だけ。字は 24px 以上。 */
(() => {
  'use strict';
  const W = 1200, H = 675, HY = window.__hitoyo;
  const C = {ground:'#131320', face:'#1B1B2E', gold:'#D9A94C', bright:'#F0CE7E', ink:'#E8E4D8', sub:'#9D93B5', shoku:'#E0562F'};
  const MINCHO = '"Shippori Mincho B1","Hiragino Mincho ProN","Yu Mincho",serif', FUDE = '"Yuji Boku","Shippori Mincho B1","Hiragino Mincho ProN",serif';
  const FILE = 'hitoyo-yashiki-mangan.png', SHARE = '『ひとよ屋敷』満願の証 #月蝕綺譚';
  const FONT_WAIT = 3000;
  const NOTE = '長押しで、写真に保存できます。', FAIL = 'この端末では、証を絵にできませんでした。', SAVE = '証を保存・共有';
  const st = {m:null, state:'none', file:null, url:'', alt:''};   // state: none | baking | ready | failed
  let seq = 0, cued = '';
  const BREAK = new URLSearchParams(location.search).get('cardbreak') || '';   // 検分: 札の検査が落ちるか（order|knot|time|late）

  const PALACE = ['一の宮', '二の宮', '三の宮'];
  /** 札に載せる字と印（描く前に全部決める）。 */
  function plan(m) {
    const ps = m.palaces, k = m.musubi, n = ps.length + (k ? 1 : 0);
    const helped = ps.some(p => p.assisted) || !!(k && k.assisted);
    const noGold = ps.filter(p => p.noGold).length + (k && k.noGold ? 1 : 0);
    const hits = ps.reduce((a, p) => a + p.guessHits, 0);
    const seals = [
      {text: helped ? '栞の助けあり' : '栞の助けなし', lit: !helped},
      {text: noGold === n ? '金泥なし' : '金泥なし ' + noGold + '/' + n, lit: noGold === n},
      {text: '見立て ' + hits + '/6', lit: hits === 6}];
    if (k) seals.push({text: k.mark, lit: / 一度目で$/.test(k.mark)});
    if (BREAK === 'order') seals[1].text = '金水木火土';
    if (BREAK === 'knot' && !k) seals.push({text: '四つ目 · 一度目で', lit: true});
    return {title: 'ひとよ屋敷', name: '満願の証', sum: '三つの宮 · ' + m.totalNights + '日 · 総歩数 ' + m.totalSteps,
      rows: ps.map(p => PALACE[p.palace - 1] + ' ' + p.nights + '日 · ' + p.steps + '歩'), seals, ring: '満願', tied: !!k,
      ask: '答えは、どうかご内密に。', fan: '『月蝕綺譚 -Luna Occulta-』非公式二次創作'};
  }

  /** 使う字を先に読み込む（Google Fonts は字の範囲ごとに分かれている）。待つのは 3 秒まで。読めなければ明朝の予備で描く。 */
  async function fonts(p) {
    const t0 = performance.now(), all = [p.name, p.sum, ...p.rows, ...p.seals.map(s => s.text), p.ring, p.ask, p.fan].join('');
    const want = [['400 64px "Yuji Boku"', p.title], ['500 24px "Shippori Mincho B1"', all], ['700 28px "Shippori Mincho B1"', all], ['800 60px "Shippori Mincho B1"', p.ring]];
    while (performance.now() - t0 < FONT_WAIT) {
      const left = FONT_WAIT - (performance.now() - t0);
      const got = await Promise.race([Promise.all(want.map(([f, t]) => document.fonts.load(f, t).then(a => a.length > 0, () => false))), new Promise(r => setTimeout(() => r(null), left))]);
      if (got && got.every(Boolean)) return true;     // 書体の指定（CSS）がまだ届いていないと空で返る → 少し待ってもう一度
      if (!got) return false;
      await new Promise(r => setTimeout(r, 100));
    }
    return false;
  }

  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function word(c, t, x, y, font, color, align) { c.font = font; c.fillStyle = color; c.textAlign = align || 'left'; c.textBaseline = 'alphabetic'; c.fillText(t, x, y); }
  const frac = x => x - Math.floor(x);

  /** 蝕環: 深紅の筆でひと息に描いた円相。三分の一ほど欠け、両の端はかすれて消える（公式の signature）。筆の毛は式で決める（乱数は使わない）。 */
  function eclipse(c, cx, cy, R, tied) {
    const D = Math.PI / 180, a0 = -12 * D, span = 244 * D;        // 右上が欠ける
    c.save(); c.fillStyle = C.shoku;
    const hairs = 31, steps = 180, body = t => Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t * .95 + .025))), .6);   // 両の端が細る
    for (let i = 0; i < hairs; i++) {
      const u = i / (hairs - 1) * 2 - 1, f = frac(i * .6180339 + .13), g = frac(i * .7548777 + .41);
      const s0 = .01 + .08 * f * Math.abs(u), s1 = 1 - (.01 + .2 * g * (.3 + Math.abs(u)));
      const rad = t => R + u * 14.5 * body(t) + Math.sin(t * 5 + i * 1.7) * .7, half = t => (.35 + .75 * f) * body(t) + .18;
      c.globalAlpha = .72 + .28 * g;
      let run = [];
      const flush = () => {                                        // 一本の毛を、途切れた所ごとに一つの細い帯として塗る（重ね塗りの粒を出さない）
        if (run.length > 1) { c.beginPath(); run.forEach((t, k) => { const a = a0 + span * t, r = rad(t) + half(t); c[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r); });
          run.slice().reverse().forEach(t => { const a = a0 + span * t, r = rad(t) - half(t); c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }); c.closePath(); c.fill(); }
        run = [];
      };
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, dry = t > .66 && frac(i * .381966 + Math.floor((k + i * 3) / 14) * .6180339) < (t - .66) * 1.7;   // 終わりのかすれ
        if (t < s0 || t > s1 || dry) flush(); else run.push(t);
      }
      flush();
    }
    c.globalAlpha = 1;
    // 五つの灯: 五つとも同じ金（色は伏せる）。結んだら、五つ目から一つ目へ細い金の弧を一本（欠けた所を渡る）
    const at = i => a0 + span * (.07 + .215 * i), b0 = at(0), b4 = at(4);
    if (tied) { c.strokeStyle = C.bright; c.lineWidth = 2.5; c.beginPath(); c.arc(cx, cy, R, b4, b0 + Math.PI * 2); c.stroke(); }
    for (let i = 0; i < 5; i++) {
      const x = cx + Math.cos(at(i)) * R, y = cy + Math.sin(at(i)) * R;
      c.fillStyle = C.ground; c.beginPath(); c.arc(x, y, 14, 0, 7); c.fill();
      c.fillStyle = C.bright; c.beginPath(); c.arc(x, y, 8, 0, 7); c.fill();
    }
    c.restore();
  }

  function draw(c, p) {
    c.fillStyle = C.ground; c.fillRect(0, 0, W, H);
    c.strokeStyle = C.gold; c.lineWidth = 1; rr(c, 32.5, 32.5, W - 65, H - 65, 12); c.stroke();
    // 隅の金の粒（四方の星）
    c.fillStyle = C.gold; [[32.5, H / 2], [W - 32.5, H / 2], [W / 2, 32.5], [W / 2, H - 32.5]].forEach(([x, y]) => { c.save(); c.translate(x, y); c.rotate(Math.PI / 4); c.fillRect(-4, -4, 8, 8); c.restore(); });
    eclipse(c, 254, 268, 146, p.tied);
    word(c, p.ring, 254, 290, '800 60px ' + MINCHO, C.ink, 'center');
    const x = 470;
    word(c, p.title, x, 138, '400 64px ' + FUDE, C.bright);
    const tw = c.measureText(p.title).width;
    word(c, p.name, x + tw + 28, 134, '700 28px ' + MINCHO, C.ink);
    c.fillStyle = C.gold; c.fillRect(x, 170, W - 72 - x, 1);
    word(c, p.sum, x, 230, '700 32px ' + MINCHO, C.ink);
    p.rows.forEach((t, i) => word(c, t, x, 286 + i * 44, '500 24px ' + MINCHO, C.ink));
    // 印。点いた印は金、点かない印は補助の色（五行の色は使わない）
    const sw = 250, sh = 64, gap = 18, total = p.seals.length * sw + (p.seals.length - 1) * gap, sx = (W - total) / 2, sy = 462;
    p.seals.forEach((s, i) => {
      const l = sx + i * (sw + gap);
      c.fillStyle = C.face; rr(c, l, sy, sw, sh, 9); c.fill();
      c.strokeStyle = s.lit ? C.bright : C.sub; c.lineWidth = 1.5; rr(c, l, sy, sw, sh, 9); c.stroke();
      if (s.lit) { c.strokeStyle = C.gold; c.lineWidth = 1; rr(c, l + 4.5, sy + 4.5, sw - 9, sh - 9, 9); c.stroke(); }
      word(c, s.text, l + sw / 2, sy + 41, (s.lit ? '700' : '500') + ' 24px ' + MINCHO, s.lit ? C.bright : C.sub, 'center');
    });
    word(c, p.ask, 72, 598, '500 24px ' + MINCHO, C.sub);
    word(c, p.fan, W - 72, 598, '500 24px ' + MINCHO, C.sub, 'right');
    if (BREAK === 'time') word(c, String(Math.floor(performance.now())), 72, 80, '500 24px ' + MINCHO, C.sub);
  }

  async function bake(m) {
    const my = ++seq; st.m = m; st.state = 'baking'; st.file = null; paint();
    try {
      const p = plan(m), ok = await fonts(p); if (my !== seq) return;
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      draw(cv.getContext('2d'), p);
      HY.card.fonts = ok; HY.card.plan = p;
      const blob = await new Promise(r => cv.toBlob(r, 'image/png')); if (my !== seq) return;
      if (!blob) throw new Error('toBlob');
      if (st.url) URL.revokeObjectURL(st.url);
      st.file = new File([blob], FILE, {type: 'image/png'}); st.url = URL.createObjectURL(blob);
      st.alt = '満願の証。三つの宮、' + m.totalNights + '日、総歩数' + m.totalSteps + '。'; st.state = 'ready';
    } catch (e) { if (my !== seq) return; st.state = 'failed'; st.file = null; HY.card.error = String(e && e.message || e); }
    HY.card.state = st.state; HY.card.bakes = (HY.card.bakes || 0) + 1; HY.card.blob = st.file;
    paint();
  }

  /** 出ている札の場所（.mangan）と押し所を、いまの焼け具合に合わせる。 */
  function paint() {
    HY.card = HY.card || {}; HY.card.state = st.state;
    document.querySelectorAll('.mangan').forEach(box => {
      if (st.state === 'ready') {
        let img = box.querySelector('img'); if (img && img.src === st.url) return;
        box.textContent = ''; img = new Image(); img.alt = st.alt; img.width = W; img.height = H; img.draggable = false;
        const url = st.url; img.onload = () => { if (cued !== url) { cued = url; HY.cue('card'); } };
        img.src = url; box.appendChild(img);
        if (navigator.maxTouchPoints > 0) { const n = document.createElement('figcaption'); n.textContent = NOTE; box.appendChild(n); }   // 便7c-2: 長押しの案内は、指で触れる端末だけ
      } else if (st.state === 'failed') { box.textContent = ''; const n = document.createElement('p'); n.className = 'mangan-fail'; n.setAttribute('role', 'status'); n.textContent = FAIL; box.appendChild(n); }
      else { box.textContent = ''; const n = document.createElement('div'); n.className = 'mangan-wait'; n.setAttribute('aria-hidden', 'true'); box.appendChild(n); }
    });
    document.querySelectorAll('[data-action=savecard]').forEach(b => { b.disabled = BREAK === 'late' ? false : st.state !== 'ready'; });
  }

  function download() {
    const a = document.createElement('a'); a.href = st.url; a.download = FILE; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove(); HY.card.saved = 'download';
  }
  /** 押した瞬間の手番のうちに共有を呼ぶ（間に待ちを挟まない）。共有できない端末では保存。やめたときは何も言わない。 */
  function share() {
    if (BREAK === 'late') { bake(st.m).then(() => navigator.share({files: [st.file], text: SHARE}).catch(() => {})); return; }
    if (st.state !== 'ready') return;
    const data = {files: [st.file], text: SHARE};
    let can = false; try { can = !!(navigator.share && navigator.canShare && navigator.canShare({files: data.files})); } catch (e) { can = false; }
    if (!can) { download(); return; }
    HY.card.saved = 'share';
    try { navigator.share(data).catch(e => { if (e && e.name !== 'AbortError') download(); }); } catch (e) { download(); }
  }
  HY.card = {state: 'none'};
  window.HitoyoCard = {
    receive(m) { HY.cardMsg = m; bake(m); },
    paint, share, plan, draw,
    figure: () => '<figure class="mangan"></figure>',
    button: cls => '<button type="button" class="story-action ' + (cls || '') + '" data-action="savecard" disabled>' + SAVE + '</button>'
  };
})();
