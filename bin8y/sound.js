/* 便7c-2 音（台帳 sound-7c2/2026-12-12/LEDGER.md）。Unity からの通信（sfx・prop・ceremony）を受けて WebAudio で鳴らす。
   約束: 音が無くても・取れなくても・復号できなくても、遊びは一切止めない（入口は全部 guard で包む）。
   最初の操作まで AudioContext を作らない。切のときは作りも取りもしない。灯の音の高さは「何番目か」だけで決める（何の灯か・合っているかでは変えない）。 */
(() => {
  'use strict';
  const HY = window.__hitoyo, KEY = 'hitoyo-yashiki/sound', DIR = 'audio/';
  // 取る順（先に要るものから）。環境音は大きいので、手の音の次
  const FILES = ['rise_swell', 'rise_set', 'fusuma', 'amb_yoi', 'tomoshi', 'kie', 'mangan', 'asa', 'kagi', 'ido', 'jou', 'musubi'];
  const BUS = .9, VOICES = 3;                                    // 共通の音量／同時に鳴る一回きりの音
  const LOOP = [1, 67], FADE_IN = 2, FADE_OFF = .4;              // BGM（便8音-1・Suno・旧 環境音）の繰り返し区間（秒・buffer.duration は使わない）・入り・切ったとき
  const DUCK = .7, DUCK_IN = .4, DUCK_OUT = .6, CUT = .15;       // 満願の間の沈み・演出を飛ばしたときの消え
  const RATES = [1, 9 / 8, 4 / 3, 3 / 2, 5 / 3];                 // 灯の一つ目から五つ目（G A C D E）
  const AC = window.AudioContext || window.webkitAudioContext;

  let on = true; try { on = localStorage.getItem(KEY) !== 'off'; } catch (e) {}
  let ctx = null, bus = null, amb = null, ambIn = null, ambDuck = null, house = false, loading = false, live = [], askedAt = 0, offTimer = 0, cer = null;
  const raw = {}, buf = {}, last = {};
  const S = HY.sound = { on, state: 'none', log: [], loaded: [], failed: [], made: 0, amb: false, duck: false, stale: false, trace: [], decoded: [] };
  const guard = f => function () { try { return f.apply(null, arguments); } catch (e) { S.error = String(e && e.message || e); } };
  const note = (name, o) => { S.log.push(Object.assign({ name, at: performance.now() }, o)); if (S.log.length > 400) S.log.shift(); };
  // 便9-音の様子（12-18 iPhone で「音が全く出ない」の切り分け用）: 土台の出来事の記録。S.log は「鳴った音」の記録で検査が数を数えるので混ぜず、別の S.trace に積む。振る舞いは変えない
  let via = '';                                                  // いまの出来事の名（gesture が受けた操作の種類など）
  const uaMark = () => { const u = navigator.userActivation; return u ? (u.isActive ? 'A' : '-') : 'x'; };
  const st = () => ctx ? ctx.state : 'none';
  const trace = (what, o) => { S.trace.push(Object.assign({ what, via, at: Math.round(performance.now()), ua: uaMark(), st: st() }, o)); if (S.trace.length > 60) S.trace.shift(); };
  const traceLater = (what, p) => { if (p && p.then) p.then(() => trace(what + ':ok'), e => trace(what + ':ng', { err: String(e && e.message || e) })); };

  // ---- 起こす（利用者の操作の中でだけ） ----
  function make() {
    const before = st();
    // 便9-音の作り直し（12-19 iPhone: bin8t 以降は全く鳴らない）: 古い土台は知らせとつなぎを切ってから閉じる（閉じ終わりは待たない）
    if (ctx) { const old = ctx; old.onstatechange = null; try { bus && bus.disconnect(); } catch (e) {} try { old.close().catch(() => {}); } catch (e) {} }
    // 前の土台で復号した音は使わない（WebKit では新しい土台で鳴らない）。手元の元データ（raw）から新しい土台で全部を復号し直す
    Object.keys(buf).forEach(n => { delete buf[n]; }); S.loaded = [];
    live = []; amb = null; S.amb = false;
    ctx = new AC(); S.made++; askedAt = 0;
    bus = ctx.createGain(); bus.gain.value = BUS; bus.connect(ctx.destination);
    ambIn = ctx.createGain(); ambIn.gain.value = 0; ambDuck = ctx.createGain(); ambDuck.gain.value = 1; ambIn.connect(ambDuck); ambDuck.connect(bus);
    const mine = ctx;
    ctx.onstatechange = guard(() => { if (mine !== ctx) return; S.state = ctx.state; via = 'statechange'; trace('state'); if (ctx.state === 'running') { askedAt = 0; startAmb(); } });
    S.state = ctx.state; trace('make', { before, n: S.made, bufs: Object.keys(buf).length }); resume(); FILES.forEach(decode);
  }
  function resume() { if (ctx && ctx.state !== 'running') { trace('resume'); const p = ctx.resume(); traceLater('resume', p); if (p && p.catch) p.catch(() => {}); } }
  function wake() {
    if (!AC || !on || document.hidden) return;
    if (!ctx || ctx.state === 'closed') { make(); return; }
    if (ctx.state === 'running') { startAmb(); return; }
    // iOS: 電話などで interrupted になった後は、次の操作で戻す。一度頼んで 1 秒たっても戻らなければ、作り直す（復号した音はそのまま使える）
    const now = performance.now();
    if (askedAt && now - askedAt > 1000) { make(); return; }
    if (!askedAt) askedAt = now;
    resume();
  }
  function gesture(e) {
    via = e && e.type || '';
    // 12-17 実機（iPhone）: アプリを切り替えて戻ると、音の土台が「動いている」と言いながら鳴らなくなる。
    //   指で触る端末では、裏から戻ったあとの最初の操作で土台を作り直す（復号の取り直しは手元の写しから）。
    if (on && stale && AC && !document.hidden) { const ua0 = navigator.userActivation; if (!ua0 || ua0.isActive) { trace('gesture:stale'); stale = S.stale = false; make(); return; } }
    if (!on || (ctx && ctx.state === 'running')) return;
    const ua = navigator.userActivation; if (ua && !ua.isActive) { if (e && e.type !== 'pointerdown') trace('gesture:noact'); return; }   // 指を置いただけ（pointerdown）では許されない端末がある。離したときに起きる
    trace('gesture:wake'); wake();
  }
  ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach(t => window.addEventListener(t, guard(gesture), { capture: true, passive: true }));
  // 裏に回ったら止め、戻ったら続きから
  let stale = false;
  const away = guard(() => { if (ctx && matchMedia('(pointer:coarse)').matches) stale = S.stale = true; trace('away'); if (ctx && ctx.state === 'running') { const p = ctx.suspend(); traceLater('suspend', p); if (p && p.catch) p.catch(() => {}); } });
  const back = guard(() => { trace('back'); if (ctx && on && !document.hidden) resume(); });
  document.addEventListener('visibilitychange', () => { via = 'vis:' + (document.hidden ? 'hidden' : 'visible'); document.hidden ? away() : back(); });
  window.addEventListener('pagehide', () => { via = 'pagehide'; away(); }); window.addEventListener('pageshow', () => { via = 'pageshow'; back(); });

  // ---- 取る（屋敷が出たあと・入のときだけ） ----
  function load() {
    if (!house || !on || loading || !AC || !window.fetch) return; loading = true;
    const rest = FILES.filter(n => !raw[n] && !buf[n]);
    const one = () => { const n = rest.shift(); if (!n) return; get(n, 1).then(one); };
    for (let i = 0; i < 3; i++) one();
    Promise.resolve().then(() => { loading = false; });
  }
  function get(n, again) {
    S.asked = S.asked || performance.now();
    return fetch(DIR + n + '.m4a', { priority: 'low' }).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(b => { raw[n] = b; decode(n); }, e => again > 0 ? new Promise(r => setTimeout(r, 3000)).then(() => get(n, again - 1)) : void S.failed.push(n + ' ' + (e && e.message || e)));
  }
  const busy = {};                                                // 復号中の印（どの土台で復号しているか）
  function decode(n) {
    if (!ctx || !raw[n] || buf[n] || busy[n] === ctx) return;
    const mine = ctx, gen = S.made; busy[n] = mine;
    const b = raw[n].slice(0);                                   // 復号すると渡した中身は空になるので、写しを渡す（元は作り直しのために持ち続ける）
    new Promise((ok, ng) => { const p = mine.decodeAudioData(b, ok, ng); if (p && p.catch) p.catch(ng); })
      .then(guard(x => { if (busy[n] === mine) busy[n] = null; if (mine !== ctx) return; buf[n] = x; S.loaded.push(n); S.decoded.push({ n, gen }); if (S.decoded.length > 200) S.decoded.shift(); if (n === 'amb_yoi') startAmb(); }),
        e => { if (busy[n] === mine) busy[n] = null; if (mine === ctx) S.failed.push(n + ' decode ' + (e && e.message || e)); });
  }

  // ---- 環境音 ----
  function startAmb() {
    if (amb || !on || !house || !ctx || ctx.state !== 'running' || !buf.amb_yoi) return;
    const s = ctx.createBufferSource(), t = ctx.currentTime; s.buffer = buf.amb_yoi; s.loop = true;
    s.loopStart = LOOP[0]; s.loopEnd = LOOP[1];
    s.connect(ambIn); s.start(0, LOOP[0]);
    ambIn.gain.cancelScheduledValues(t); ambIn.gain.setValueAtTime(0, t); ambIn.gain.linearRampToValueAtTime(1, t + FADE_IN);
    amb = s; S.amb = true; note('amb_yoi', { loop: [s.loopStart, s.loopEnd] });
  }
  function ramp(g, v, sec) { const t = ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + sec); }
  function duck(v) { if (S.duck === v || !ctx) return; S.duck = v; ramp(ambDuck.gain, v ? DUCK : 1, v ? DUCK_IN : DUCK_OUT); }

  // ---- 一回きりの音 ----
  function fade(v, sec) { if (v.gone) return; v.gone = true; ramp(v.g.gain, 0, sec); v.s.stop(ctx.currentTime + sec + .02); }
  function play(name, o) {
    o = o || {}; const rate = o.rate || 1, wait = o.wait || 0;
    if (!on || !ctx || ctx.state !== 'running' || document.hidden || !buf[name]) return false;
    const t = ctx.currentTime + wait; live = live.filter(v => !v.gone && v.end > ctx.currentTime);
    if (live.length >= VOICES) {                                 // 三本まで: 弱い音・古い音から静かに譲る
      const weak = live.slice().sort((a, b) => a.prio - b.prio || a.t - b.t)[0];
      if (weak.prio > (o.prio || 0)) return false;
      fade(weak, .08);
    }
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf[name]; s.playbackRate.value = rate; g.gain.value = o.gain || 1;
    s.connect(g); g.connect(bus); s.start(t);
    live.push({ name, s, g, t, end: t + s.buffer.duration / rate, prio: o.prio || 0, group: o.group || '' });
    live = live.filter(v => !v.gone); S.most = Math.max(S.most || 0, live.length);
    note(name, { rate, gain: o.gain || 1, n: live.length, ct: t });
    return true;
  }
  /** 同じ名の音を sec 秒のあいだは重ねない（同時に何部屋上がっても一本）。 */
  function once(name, sec, o) { const now = performance.now(); if (last[name] && now - last[name] < sec * 1000) return; last[name] = now; play(name, o); }

  // ---- きっかけ ----
  function sfx(m) {
    if (m.name === 'rise') once('rise_swell', .3, { rate: Math.min(2, Math.max(.5, .9 / (m.sec || .9))) });
    else if (m.name === 'set') once('rise_set', .3);
    else if (m.name === 'fusuma') once('fusuma', .3);
    else if (m.name === 'jou') once('jou', 1.5);
  }
  function prop(m) { if (m.phase === 'hold') { if (m.kind === 'key') play('kagi', { prio: 1 }); else if (m.kind === 'oke') play('ido', { prio: 1 }); } }
  /** 演出。進みの印を越えたときに一度だけ鳴らす。合っていても外れても、灯が五つともるまでは同じ音（環境音の沈みも、そのあとの音の頭から）。 */
  function ceremony(m) {
    if (!m.mode) { if (cer) duck(false); cer = null; return; }
    if (!cer || m.phase === 'start') { cer = { lamps: 0, done: {} }; if (m.mode === 'dawn') play('asa', { group: 'cer', prio: 1 }); }
    if (m.phase === 'complete') { if (m.skipped) live.forEach(v => { if (v.group === 'cer') fade(v, CUT); }); return; }
    const n = (m.lamps || '').length, p = m.progress;
    for (let k = 0; cer.lamps < n; k++) play('tomoshi', { rate: RATES[cer.lamps++ % 5], wait: k * .12, group: 'cer' });   // 画面が遅れて一度に二つともったら、少しずらす
    const at = (key, when, f) => { if (p >= when && !cer.done[key]) { cer.done[key] = 1; f(); } };
    if (m.mode === 'mistake') at('kie', .74, () => play('kie', { group: 'cer', prio: 1 }));
    if (m.mode !== 'fulfil') return;
    if (m.ring) at('musubi', .29, () => { duck(true); play('musubi', { group: 'cer', prio: 2 }); });      // 四つ目の錠では戸は動かない（もう開いている）ので襖は鳴らさない
    else { at('door', .35, () => play('fusuma', { rate: .8, gain: .8, group: 'cer' })); at('mangan', .43, () => { duck(true); play('mangan', { group: 'cer', prio: 2 }); }); }
  }

  // ---- 入／切（心得の頁の先頭） ----
  function set(v) {
    on = S.on = !!v; try { localStorage.setItem(KEY, on ? 'on' : 'off'); S.kept = true; } catch (e) { S.kept = false; }
    clearTimeout(offTimer);
    if (on) { wake(); load(); return; }
    if (!ctx) return;
    live.forEach(x => fade(x, CUT)); live = [];
    if (amb) { const a = amb; amb = null; S.amb = false; ramp(ambIn.gain, 0, FADE_OFF); a.stop(ctx.currentTime + FADE_OFF + .05); }
    offTimer = setTimeout(guard(() => { if (!on) away(); }), FADE_OFF * 1000 + 150);
  }
  window.HitoyoSound = { isOn: () => on, can: !!AC, set: guard(set), sfx: guard(sfx), prop: guard(prop), ceremony: guard(ceremony),
    /** 屋敷が出た。起動の邪魔をしないよう、少し置いてから取りに行く。 */
    house: guard(() => { if (house) return; house = true; S.house = performance.now(); setTimeout(guard(load), 700); startAmb(); }) };
  if (HY.houseAt) window.HitoyoSound.house();
})();
