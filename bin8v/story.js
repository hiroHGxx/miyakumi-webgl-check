/* 便4: HTMLの閲覧と入力。進行・取得・正誤・助けの判定はUnityの芯が持つ。 */
(function () {
  'use strict';
  const $ = id => document.getElementById(id), dialog = $('storyDialog'), body = $('storyBody');
  const send = (method, value = '') => { if (window.unityInstance) unityInstance.SendMessage('Hitoyo', method, value); };
  const elements = ['木','火','土','金','水'];
  let archive = 0;
  const palaceName = n => ['一','二','三'][n-1]+'の宮';
  const viewed = () => archive ? {...journal.records.find(r=>r.palace===archive),read:3} : journal;
  let journal = {pages:[],hints:[],read:0}, guide = {title:'',items:[]}, nbView = 'page', askOpen = false, askConfirm = false, restartConfirm = false, markPending = '', markAt = 0, deferRender = false, fresh = '', mode = '', clue = 'c1', ledgerPage = 0, selected = 0, palaceLamps = Array(5).fill(''), knotLamps = Array(5).fill(''), lamps = palaceLamps, pending = false, ready = false, message = '', previousFocus;
  const esc = s => String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // 便6b: 金泥の語は宮ごと・頁ごとに Unity の芯から受け取る（p.gold）。頁の種類で共通にしない。
  // 便6c直し→12-16 オーナー裁定: 三の宮の帳の「●」（墨で読めない字）は、にじんだ墨の染みの形で描く（点線の枠はやめた・字は添えない）。Unity の文面は変えない。
  //   札の凡例の「●」（いまの部屋）とは別物に見えるよう、字の形は見せない（染みだけ・story.css の .sumi）。
  // 便6c直し: 行の終わりの二〜三字を一つにまとめ（「三」／「つ。」のような一字だけの折り返しを避ける）、
  //   金泥の語は途中で割らない。word-break: auto-phrase の効かないブラウザ（Safari 等）でも効く手当て。
  const SUMI = '<span class="sumi" role="img" aria-label="墨で読めない字">●</span>';   // 字は残す（文字として拾えるように）が、色は透かして染みだけ見せる
  function markLine(line, words) {
    const rx = new RegExp(words.join('|') || '(?!)', 'g');
    return esc(line).replace(rx, '<mark>$&</mark>').replace(/●/g, SUMI);
  }
  // word-break: auto-phrase が効かないブラウザ（Safari 等）は、Intl.Segmenter で語に分け、助詞（ひらがな二字まで）と句読点を前の語へ付けた
  //   「句」を折り返さない塊（.ph）にする。句と句の間でだけ折れる（auto-phrase に近い）。
  const autoPhrase = !!(window.CSS && CSS.supports && CSS.supports('word-break','auto-phrase'));
  const segmenter = (!autoPhrase && window.Intl && Intl.Segmenter) ? new Intl.Segmenter('ja', {granularity:'word'}) : null;
  function phrases(t) {
    const out = [];
    for (const {segment, isWordLike} of segmenter.segment(t)) {
      const space = /^\s+$/.test(segment), tail = !space && (!isWordLike || /^[\u3041-\u3093ー]{1,2}$/.test(segment));
      const prev = out.length ? out[out.length-1] : '';
      // 句読点のあとのひらがな（「ひと目」の「ひと」など）は前に付けず、次の語と一つにする
      const glue = out.length && !space && !/^\s+$/.test(prev) && ((tail && !/[、。]$/.test(prev)) || (!isWordLike && /[、。]/.test(segment)) || /^[\u3041-\u3093ー]{1,2}$/.test(prev) && /[、。]$/.test(out[out.length-2]||'、'));
      if (glue) out[out.length-1] += segment; else out.push(segment);   // 空白は独り立ち（そこで折れてよい）
    }
    if (out.length > 1 && out[out.length-1].replace(/[、。，．]/g,'').length < 2) out[out.length-2] += out.pop();   // 行末の一字だけの句は前へ
    return out;
  }
  function phraseLine(line, raw) {
    const rx = raw.length ? new RegExp(raw.map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|'), 'g') : null;
    let html = '', at = 0, m;
    const plain = t => phrases(t).map(ph => /^\s+$/.test(ph) ? esc(ph) : '<span class="ph">' + esc(ph).replace(/●/g, SUMI) + '</span>').join('');
    while (rx && (m = rx.exec(line))) { html += plain(line.slice(at, m.index)) + '<mark>' + esc(m[0]) + '</mark>'; at = m.index + m[0].length; }
    return html + plain(line.slice(at));
  }
  function marked(text, gold) {
    const raw = (gold || []).filter(Boolean).slice().sort((a,b)=>b.length-a.length);
    if (segmenter) return String(text || '').split('\n').map(line => phraseLine(line, raw)).join('\n');
    const words = raw.map(w=>esc(w).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
    return String(text || '').split('\n').map(line => {
      if (line.length < 7) return markLine(line, words);
      let cut = line.length - 3;
      for (const w of raw) { let i = line.indexOf(w); while (i >= 0) { if (i < cut && i + w.length > cut) cut = i; i = line.indexOf(w, i + 1); } }
      if (cut <= 0) return markLine(line, words);
      return markLine(line.slice(0, cut), words) + '<span class="nobr">' + markLine(line.slice(cut), words) + '</span>';
    }).join('\n');
  }
  function action(label, name, extra = '') { return '<button type="button" class="story-action" data-action="'+name+'" '+extra+'>'+label+'</button>'; }
  function hints() {
    const journal = viewed();
    return journal.hints.length ? '<details class="story-hints"><summary>栞の言葉を読み返す（'+journal.hints.length+'）</summary><ol>'+journal.hints.map(h=>'<li>'+esc(h)+'</li>').join('')+'</ol></details>' : '';
  }
  function paper(id, notebook) {
    const journal = notebook ? viewed() : window.__hitoyo.journal;
    const p = journal.pages.find(p=>p.id===id); if (!p) return '';
    const index = journal.pages.indexOf(p), kinds = ['scroll','tablet','ledger'];
    let content = '<h3>'+esc(p.collected ? p.title : p.place)+'</h3>';
    if (!p.collected) content += '<div class="story-empty"><span class="seal">まだ、空の頁です</span><p>'+esc(p.place.replace('にて',''))+'の手掛かりを見つけると、<br>ここに写されます。</p></div>';
    else {
      if (id==='c2') content += '<div class="unlit" role="img" aria-label="消えた五つの灯"><i></i><i></i><i></i><i></i><i></i></div>';
      if (id==='c3' && !notebook) {
        const parts=p.text.split('\n\n'), lines=(parts[1]||'').split('\n');
        ledgerPage=Math.min(ledgerPage,lines.length-1);
        content += '<div class="story-prose">'+marked(parts[0],p.gold)+'</div><div class="story-prose ledger-line" aria-live="polite">'+marked(lines[ledgerPage],p.gold)+'</div>';
        content += '<div class="ledger-nav">'+action('前の頁','prev',ledgerPage===0?'disabled':'')+'<span>'+(ledgerPage+1)+' / '+lines.length+'</span>'+action('次の頁','next',ledgerPage===lines.length-1?'disabled':'')+'</div>';
      } else if (notebook) content += markLines(p.text,p.gold,p.marks,(archive||journal.palace)+':'+id+':');
      else content += '<div class="story-prose">'+marked(p.text,p.gold)+'</div>';
      content += '<div class="folio">第'+(index+1)+'頁　'+p.day+'日目に写した手掛かり</div>';
    }
    return '<article class="story-paper '+(notebook?'notebook':kinds[index])+'" data-clue="'+id+'">'+content+'</article>';
  }
  // 便6c: 四つ目の頁。journal.musubi は白い頁を開いたあとにだけ届く。題・銘・助言・印の文字はすべて Unity から。
  const knot = () => journal.musubi || null;
  function knotPaper(notebook) {
    const k = knot(); if (!k) return '';
    let content = '<h3>'+esc(k.title)+'</h3><div class="unlit" role="img" aria-label="消えた五つの灯"><i></i><i></i><i></i><i></i><i></i></div>'+(notebook?markLines(k.text,k.gold,k.marks,'0:m:'):'<div class="story-prose">'+marked(k.text,k.gold)+'</div>');
    content += '<div class="folio">第4頁　'+esc(k.place)+(k.won?'　· '+esc(k.mark):'')+'</div>';
    return '<article class="story-paper '+(notebook?'notebook':'tablet')+' knot" data-clue="m">'+content+'</article>';
  }
  function knotHints() {
    const k = knot(); if (!k || !k.hints.length) return '';
    return '<details class="story-hints" open><summary>栞の言葉（'+k.hints.length+'）</summary><ol>'+k.hints.map(h=>'<li>'+esc(h)+'</li>').join('')+'</ol></details>';
  }
  // 便7a: 手帳の本文は改行で割った一行ずつが押し所（朱の傍点を付ける／消す）。空行は押せない。印の正否は Unity の返事で描く（ここで先に塗らない）。
  function markLines(text, gold, marks, key) {
    const on = new Set(marks || []);
    return '<div class="story-prose lines">'+String(text||'').split('\n').map((ln,i)=>ln.trim()
      ? '<span class="ln'+(on.has(i)?' on':'')+'" data-mark="'+esc(key+i)+'" role="button" tabindex="0" aria-pressed="'+on.has(i)+'">'+marked(ln,gold)+'</span>'
      : '<span class="ln blank" aria-hidden="true"></span>').join('')+'</div>';
  }
  const RIDDLE_WHY = {pages:'三頁そろうと、訊けます', won:'この宮は満願です', done:'三つとも、お伝えしました'};
  const FROM = {ask:'訊いた', dawn:'翌朝', open:'開いたとき'};
  // 控え: 外した灯の並び（新しいものが上）と栞の言葉。既定は閉じる。新しく控えが増えた直後に開いたときだけ開いて出す。
  let notesSeen = {};
  function notesBox(scope, wrongs, hintsList, from) {
    wrongs = wrongs || []; hintsList = hintsList || []; from = from || [];
    if (!wrongs.length && !hintsList.length) return '';
    const n = wrongs.length + hintsList.length, open = (notesSeen[scope] || 0) < n;
    notesSeen[scope] = Math.max(notesSeen[scope] || 0, n);
    return '<details class="nb-notes"'+(open?' open':'')+'><summary>控え（間違えた灯 '+wrongs.length+' · 栞の言葉 '+hintsList.length+'）</summary>'
      +(wrongs.length?'<ul class="nb-wrongs">'+wrongs.map(w=>{const [q,d]=String(w).split('|');return '<li><span class="wq">'+esc(q)+'</span> ✕'+(Number(d)>0?' · '+esc(d)+'日目':'')+'</li>';}).join('')+'</ul>':'')
      +(hintsList.length?'<div class="story-hints"><ol>'+hintsList.map((h,i)=>'<li>'+esc(h)+(from[i]?' <span class="from">（'+(FROM[from[i]]||'')+'）</span>':'')+'</li>').join('')+'</ol></div>':'')+'</details>';
  }
  function guessRow() {
    if (archive || clue==='m' || nbView==='guide') {
      if (!archive) return '';
      const rec = journal.records.find(r=>r.palace===archive); return rec ? guessRead(rec.guess) : '';
    }
    const gs = journal.guess || {lords:[]};
    if (journal.won) return guessRead(gs);
    const lords = gs.lords || [];
    const opt = (v,cur)=>'<option value="'+esc(v)+'"'+(v===cur?' selected':'')+'>'+(v?esc(v):'―')+'</option>';
    return '<div class="nb-guess"><span class="nb-guess-h">見立て</span><p class="nb-guess-note nb-guess-why">宮の主とはじめの灯を考えて、選んでおく</p><label>宮の主は <select id="guessLord">'+opt('',gs.lord)+lords.map(l=>opt(l,gs.lord)).join('')+'</select></label>'
      +'<label>はじめの灯は <select id="guessFirst">'+opt('',gs.first)+elements.map(e=>opt(e,gs.first)).join('')+'</select></label>'
      +(lords.length?'':'<p class="nb-guess-note">宮の主は、祭壇の銘を写すと選べます</p>')+'</div>';
  }
  function guessRead(gs) {
    if (!gs || (!gs.lord && !gs.first)) return '';
    const hit = ok => ok ? '<span class="hit" role="img" aria-label="当たり"></span>' : '';
    return '<div class="nb-guess read"><span class="nb-guess-h">見立て</span><span>宮の主は <b>'+esc(gs.lord||'―')+'</b>'+hit(gs.judged&&gs.lordOk)+'</span><span>はじめの灯は <b>'+esc(gs.first||'―')+'</b>'+hit(gs.judged&&gs.firstOk)+'</span></div>';
  }
  function askPanel() {
    if (!askOpen) return '';
    if (askConfirm) return '<div class="nb-ask" role="group" aria-label="謎を訊く"><p class="nb-ask-q">謎の助けを、一つお伝えしますね。助けを受けた印が、満願の証に残ります。</p><div class="nb-ask-row">'+action('訊く','askyes')+action('やめておく','askno')+'</div></div>';
    const a = journal.ask || {}, why = a.riddle ? '' : (RIDDLE_WHY[a.why] || 'いまは、ありません');
    return '<div class="nb-ask" role="group" aria-label="栞に訊く"><div class="nb-ask-row">'+action('道を訊く','askpath')+action('謎を訊く（残り '+(a.left||0)+'）','askriddle',a.riddle?'':'disabled aria-describedby="askWhy"')+'</div>'
      +(why?'<p class="nb-ask-why" id="askWhy">'+esc(why)+'</p>':'')+'</div>';
  }
  const FAN_NOTE='『月蝕綺譚 -Luna Occulta-』非公式二次創作';
  const SOUND_NOTE=['BGM: Suno／','効果音: ElevenLabs（一部自作）'];   // 便8音-2: 音の出典（心得の末尾・非公式の表記のすぐ下）。狭い画面では「／」の後ろでだけ折る
  function guidePaper() {
    const k = knot();
    return '<article class="story-paper notebook nb-guide"><h3>'+esc(guide.title)+'</h3>'+soundBox()+'<dl>'+(guide.items||[]).map(it=>'<dt>'+esc(it.head)+'</dt><dd>'+esc(it.text)
      +(it.head==='金泥'?'<br><button type="button" class="gold-toggle" data-action="nogold" aria-pressed="'+(!journal.noGold)+'">金泥 <b>'+(journal.noGold?'なし':'あり')+'</b></button>':'')+'</dd>').join('')+'</dl>'
      +(k&&k.guideLine?'<p class="nb-guide-extra">'+esc(k.guideLine)+'</p>':'')+'</article>'+keepBox()
      +'<p class="nb-fan">'+FAN_NOTE+'</p><p class="nb-fan nb-credit">'+SOUND_NOTE.map(t=>'<span>'+t+'</span>').join('')+'</p>';   // 便7b直し3: 心得の末尾に非公式の表記
  }
  // 便7c-2: 音の入／切（心得の頁の先頭）。音の部品が取れていない・鳴らせない端末では出さない。
  function soundBox() {
    const s = window.HitoyoSound; if (!s || !s.can) return '';
    const b = (name, label, on) => '<button type="button" data-action="' + name + '" aria-pressed="' + on + '">' + label + '</button>';
    return '<div class="nb-sound" role="group" aria-label="音"><span>音</span>' + b('soundon', '入', s.isOn()) + b('soundoff', '切', !s.isOn()) + '</div>'
      + '<button type="button" class="nb-sound-diag" data-action="sounddiag" aria-label="音の様子（押すと最新に）">' + soundDiag() + '</button>';
  }
  // 便9-音の様子（12-18）: iPhone で「音が出ない」の切り分け用。押すと最新に描き直す。スクショで送れるよう短い字で一枚に収める
  function soundDiag() {
    const S = (window.__hitoyo || {}).sound; if (!S) return '音の様子: 記録なし';
    const ua = navigator.userActivation, f = S.failed || [], yn = v => v ? '1' : '0';
    const head = '音の様子 · state ' + S.state + ' · made ' + S.made + ' · 読込 ' + (S.loaded || []).length + '/12 · amb ' + yn(S.amb) + ' · on ' + yn(S.on)
      + ' · stale ' + yn(S.stale) + ' · 失敗 ' + f.length + (f.length ? '（' + f[0] + '）' : '') + ' · error ' + (S.error || '-')
      + ' · 操作 ' + (ua ? (ua.isActive ? 'A' : '-') + (ua.hasBeenActive ? 'h' : '') : 'なし') + ' · hidden ' + yn(document.hidden);
    const t = (S.trace || []).slice(-5).map(x => (x.at / 1000).toFixed(1) + 's ' + x.what + (x.via ? ' ←' + x.via : '') + ' ' + x.ua + ' ' + (x.before ? x.before + '→' : '') + x.st + (x.err ? ' ' + x.err : ''));
    return esc(head) + (t.length ? '<br>' + t.map(esc).join('<br>') : '');
  }
  // 便7b: 記録の置き場の一文（書けたかで替わる）と「はじめからやり直す」（その場で確かめを一段）。
  function keepNote() {
    const sv = window.__hitoyo && window.__hitoyo.save;
    if (!sv) return '';
    return sv.write && sv.ok ? '記録は、この端末のこのブラウザに残ります。閉じても、続きから遊べます。' : 'この端末では記録を残せません。ページを閉じると消えます。';
  }
  function keepBox() {
    const note = keepNote();
    return '<section class="nb-keep" aria-label="記録">'+(note?'<p class="nb-keep-note">'+note+'</p>':'')
      +(restartConfirm?'<div class="nb-ask" role="group" aria-label="はじめからやり直す"><p class="nb-ask-q">記録を消して、一の宮の一日目から始めます。式書の頁・朱の点・見立て・控えも消えます。元には戻せません。</p><div class="nb-ask-row">'+action('消して、はじめから','restartyes')+action('やめる','restartno')+'</div></div>'
        :'<div class="story-actions">'+action('はじめからやり直す','restart')+'</div>')+'</section>';
  }
  // 便7c-1: 解いたあとの言い直し（栞の声・三行＋反応）。文は満願した宮の記録・結んだあとの欄にだけ届く（r.retell）。一行ずつ浮かぶのはページを開いている間に一度だけ。
  const HY = window.__hitoyo, retellSeen = {};
  const pz = t => HY.phrases(t).map(x => '<span class="pz">' + esc(x) + '</span>').join('');
  const voiceLine = t => '<p class="voice-line">' + pz('栞「' + t + '」') + '</p>';   // かぎ括弧は前後の塊に付ける（閉じ括弧だけが次の行へ残らない）
  function retellBox(lines, key) {
    if (!lines || !lines.length) return '';
    const first = !!key && !retellSeen[key];
    if (first) { retellSeen[key] = 1; HY.cue('retell'); }
    return '<div class="retell' + (first ? ' rise' : '') + '" role="group" aria-label="栞の言葉"><p class="retell-who" aria-hidden="true">栞</p>' + lines.map((t, i) =>
      '<p class="retell-line" style="--i:' + i + '">' + (i ? '' : '<span class="q" aria-hidden="true">「</span>') + '<span class="tx">' + pz(t + (i === lines.length - 1 ? '」' : '')) + '</span></p>').join('') + '</div>';
  }
  const retellFold = lines => lines && lines.length ? '<details class="nb-retell"><summary>栞の言い直し</summary>' + retellBox(lines) + '</details>' : '';
  function freshVoice() { return fresh ? '<p class="hint-voice knot-voice" role="status">栞「'+esc(fresh)+'」</p>' : ''; }
  function paintLockControls() {
    body.querySelectorAll('[data-slot]').forEach(b=>{const i=Number(b.dataset.slot);b.innerHTML='<small>'+(i+1)+'の灯</small>'+esc(lamps[i]||'・');b.setAttribute('aria-pressed',String(i===selected));b.setAttribute('aria-label',(i+1)+'の灯、'+(lamps[i]||'未選択'));b.disabled=pending;});
    body.querySelectorAll('[data-element]').forEach(b=>b.disabled=pending);
    const submit=$('lockSubmit');if(submit)submit.disabled=pending||lamps.some(x=>!x);
    const note=$('lockSelection');if(note)note.textContent=pending?'灯を確かめています…':(selected+1)+'の灯を選ぶ · '+lamps.filter(Boolean).length+' / 5';
  }
  function render() {
    const k = knot();
    $('storyKicker').textContent = mode==='end'?(k?k.endKicker:''):(mode==='musubi'||mode==='musubiLock'||mode==='musubiWon')?'式書の奥':mode==='card'?'栞の式書':mode==='won'?palaceName(journal.palace):mode==='hint'?'翌朝、玄関にて':mode==='lock'?'奥の間':mode==='notebook'?'栞の式書':'手掛かりを見つけた';
    $('storyTitle').textContent = {notebook:'三頁の式書',clue:((journal.pages.find(p=>p.id===clue)||{}).title||'').replace('（書院）',''),hint:'栞のひとこと',lock:'五つの灯の錠',won:journal.complete?'三宮、満願':'満願',musubi:k?k.title:'',musubiLock:k?k.lockTitle:'',musubiWon:k?k.wonTitle:'',card:'満願の証',end:k?k.endTitle:''}[mode] || '';
    $('storyClose').textContent = mode==='clue'||mode==='musubi'?'式書に写す':mode==='hint'?'心に留める':mode==='won'?(k&&k.won&&k.toPage||'屋敷へ戻る'):'閉じる';
    if(mode==='notebook') {
      const entries=journal.records.filter(r=>r.palace<journal.palace);
      const chooser='<label class="archive-picker">読む宮 <select id="archivePalace"><option value="0">'+palaceName(journal.palace)+'（今の宮）</option>'+entries.map(r=>'<option value="'+r.palace+'" '+(archive===r.palace?'selected':'')+'>'+palaceName(r.palace)+' · '+esc(r.lord)+'（満願）</option>').join('')+(k?'<option value="m" '+(!archive&&clue==='m'?'selected':'')+'>'+esc(k.place.replace('にて',''))+'</option>':'')+'</select></label>';
      // 便7a: 上の帯（読む宮・心得・栞に訊く）→ 栞の声の一行 → 見立て → タブ → 頁 → 控え。手帳に文字を打つ欄は置かない。
      const bar='<div class="nb-bar">'+chooser+'<div class="nb-tools"><button type="button" class="story-action" data-action="guide" aria-pressed="'+(nbView==='guide')+'">心得</button><button type="button" class="story-action" data-action="askpanel" aria-expanded="'+askOpen+'">栞に訊く</button></div></div>';
      const voice=message?'<p class="nb-voice" role="status">栞「'+esc(message)+'」</p>':'';
      const book=viewed(), rec=(journal.records||[]).find(r=>r.palace===(archive||journal.palace)), tabs=book.pages.slice();
      if(k&&!archive)tabs.push({id:'m',place:k.place,collected:true});
      const lamps=rec&&rec.lamps?'<p class="story-lead record-lamps">満願の灯 <b>'+esc(rec.lamps)+'</b></p>'+(clue==='m'&&!archive?'':retellFold(rec.retell)):'';   // 四つ目の頁では、その頁の下に四つ目の言い直しだけを出す（同じ題の折りたたみを二つ並べない）
      const tabsHtml='<nav class="story-tabs'+(tabs.length>3?' four':'')+'" aria-label="式書の頁">'+tabs.map(p=>'<button type="button" data-page="'+p.id+'" class="'+(p.collected?'collected':'')+'" aria-pressed="'+(nbView!=='guide'&&p.id===clue)+'">'+esc(p.place)+'<small>'+(p.collected?'写しあり':'写しなし')+'</small></button>').join('')+'</nav>';
      let page;
      if(nbView==='guide') page=guidePaper();
      else if(clue==='m'&&k&&!archive) page=freshVoice()+knotPaper(true)+retellFold(k.retell)+notesBox('m',k.wrongs,k.hints,k.hintFrom)+(k.won?'':'<div class="story-actions">'+action(esc(k.lockAction),'musubilock')+'</div>');
      else { const src=archive?rec:journal; page=paper(clue,true)+notesBox('p'+(archive||journal.palace),src&&src.wrongs,book.hints,src&&src.hintFrom); }
      body.innerHTML=bar+askPanel()+voice+(archive?'<p class="story-lead">'+palaceName(archive)+' · '+esc(book.lord)+' · '+book.day+'日目の満願</p>':'')+lamps+guessRow()+'<p class="story-lead nb-count">写した頁 '+book.read+' / 3</p>'+tabsHtml+page;
    } else if(mode==='clue') {
      body.innerHTML='<p class="story-lead">式書に '+journal.read+' / 3 頁。大切な言葉は、金泥で書き留めました。</p>'+paper(clue,false)+'<div class="story-actions">'+action('式書を開く','notebook')+'</div>';
    } else if(mode==='hint') {
      body.innerHTML='<article class="story-paper notebook"><p class="story-kicker">栞</p><p class="hint-voice">「'+esc(message)+'」</p><p class="story-lead">式書にも、この言葉を残しておきます。<br>助けを受けた宮には、『栞の助けあり』の印が残ります。</p></article><div class="story-actions">'+action('式書を開く','notebook')+'</div>';
    } else if(mode==='lock') {
      body.innerHTML='<p class="story-lead">'+(ready?'三頁がそろいました。手掛かりを合わせ、はじめの灯から順に選んでください。':'まだ、灯をともせません。<br>栞「……頁が、まだ足りませんね」')+'</p><div class="lock-slots">'+lamps.map((l,i)=>ready?'<button type="button" class="lock-slot" data-slot="'+i+'"></button>':'<div class="lock-slot covered" aria-label="伏せられた灯">―</div>').join('')+'</div>';
      if(ready) body.innerHTML+='<div id="lockSelection" class="lock-note" aria-live="polite"></div><div class="lock-elements">'+elements.map(e=>'<button type="button" class="lock-element" data-element="'+e+'" aria-label="'+e+'を選ぶ">'+e+'</button>').join('')+'</div><p class="lock-note"><span class="nw">残り '+journal.steps+' 歩</span> · <span class="nw">灯の順を間違えると三歩を失います</span></p>';
      else body.innerHTML+='<p class="lock-note">写した頁 '+journal.read+' / 3 · 書院・祭壇・蔵を探しましょう</p>';
      body.innerHTML+='<p id="lockMessage" role="status" tabindex="-1">'+esc(message)+'</p><div class="story-actions lock-actions">'+action('式書を開く','notebook')+(ready?action('灯を選び直す','reset')+'<button type="button" class="story-action primary" id="lockSubmit" data-action="submit">この順に灯す</button>':'')+'</div>';
      paintLockControls();
    } else if(mode==='musubi') {
      body.innerHTML=freshVoice()+knotPaper(false)+knotHints()+'<div class="story-actions">'+action('式書を開く','notebook')+(k&&!k.won?'<button type="button" class="story-action primary" data-action="musubilock">'+esc(k.lockAction)+'</button>':'')+'</div>';
    } else if(mode==='musubiLock') {
      body.innerHTML=freshVoice()+'<p class="story-lead">はじめの灯から順に、五つを選んでください。<br>ここでは歩を使いません。</p><div class="lock-slots">'+lamps.map((l,i)=>'<button type="button" class="lock-slot" data-slot="'+i+'"></button>').join('')+'</div>'
        +'<div id="lockSelection" class="lock-note" aria-live="polite"></div><div class="lock-elements">'+elements.map(e=>'<button type="button" class="lock-element" data-element="'+e+'" aria-label="'+e+'を選ぶ">'+e+'</button>').join('')+'</div>'
        +'<p id="lockMessage" role="status" tabindex="-1">'+esc(message)+'</p>'+knotHints()+'<div class="story-actions lock-actions">'+action('銘を読む','musubi')+action('灯を選び直す','reset')+'<button type="button" class="story-action primary" id="lockSubmit" data-action="knotsubmit">この順に灯す</button></div>';
      paintLockControls();
    } else if(mode==='musubiWon') {
      const art=(window.HitoyoCeremony&&window.HitoyoCeremony.trio)||[];
      body.innerHTML='<article class="story-paper notebook knot-won"><div class="won-seal knot-answer">'+(k?k.answer.split(''):[]).map((c,i)=>(i?'<span class="dot"> · </span>':'')+'<span>'+esc(c)+'</span>').join('')+'</div><div class="knot-trio" aria-label="三つの宮の主">'+(journal.records||[]).map((r,i)=>'<figure><div class="knot-frame"><span class="portrait-seal">蝕</span>'+(art[i]?'<img alt="" src="'+esc(art[i])+'" onerror="this.remove()">':'')+'</div><figcaption><span class="nobr">'+palaceName(r.palace)+'</span> · <span class="nobr">'+esc(r.lord)+'</span></figcaption></figure>').join('')+'</div>'+retellBox(k&&k.retell,'k')+'<p class="story-score knot-mark">'+esc(k?k.mark:'')+'</p></article>'+knotHints()+'<div class="story-actions">'+action('式書を開く','notebookm')+(k&&k.toEnd?'<button type="button" class="story-action primary" data-action="toend">'+esc(k.toEnd)+'</button>':'')+'</div>';
    } else if(mode==='won') {
      // 便6c直し: 「白い頁を開く」（四つ目の頁への唯一の入口）は記録の一覧より上に置く（全寸法で折り目の上）。
      //   結んだあとは、白い頁の案内も押し所も出さない（解いたことを画面が覚える）。印だけを記録の下に残す。
      const knotDone=!!(k&&k.won), invite=journal.complete&&journal.invite&&!knotDone;
      const curRec=(journal.records||[]).find(r=>r.palace===journal.palace), winNoGold=!!(curRec&&curRec.noGoldWin);
      // 便7c-1: 三の宮の満願のあとは「満願の札」。結んだあとは「終わりの一枚へ」を一番強く。どちらも白い頁の押し所と同じ段（折り目の上）に置く
      const cardBtn=journal.complete?action('満願の証','opencard'):'', endNow=knotDone&&k.toPage;
      const inviteBlock=invite?'<div class="knot-invite-block"><p class="story-lead knot-invite">'+pz(journal.invite)+'</p><div class="story-actions"><button type="button" class="story-action primary" data-action="musubi">白い頁を開く</button>'+cardBtn+'</div></div>'
        :endNow?'<div class="knot-invite-block"><div class="story-actions"><button type="button" class="story-action primary" data-action="toend">'+esc(k.toPage)+'</button>'+cardBtn+'</div></div>':'';
      body.innerHTML=inviteBlock+'<article class="story-paper notebook"><div class="won-seal">錠が、開いた。</div>'+retellBox(curRec&&curRec.retell,'p'+journal.palace)+'<p class="story-score">この宮の主は、'+esc(journal.lord)+'。<br>'+journal.day+'日目の満願 · 総歩数 '+journal.total+'</p><p class="lock-note">'+(journal.assisted?'栞の助けあり':'自力で三頁の謎を解きました。')+(winNoGold?'<br>金泥なし':'')+'</p></article>'+(journal.complete?'<p class="story-lead">三つの宮の主が、現れました。<br>栞の式書には、歩いた夜の記憶が残っています。</p><ol class="palace-results">'+journal.records.map(r=>'<li>'+palaceName(r.palace)+' · '+esc(r.lord)+'<br>'+r.day+'日目 · '+r.total+'歩'+(r.assisted?' · 栞の助けあり':' · 栞の助けなし')+(r.noGoldWin?' · 金泥なし':'')+'</li>').join('')+'</ol>'+(knotDone?'<p class="story-lead knot-invite">'+esc(k.mark)+'</p><div class="story-actions">'+action(esc(k.readLabel),'notebookm')+'</div>':''):'<p class="story-lead">次の宮では、新しい三頁を探します。<br>この宮の式書と満願の記録は、読み返せます。</p>')+'<div class="story-actions">'+action('式書を開く','notebook')+(!journal.complete?action(palaceName(journal.palace+1)+'へ','advance'):'')+'</div>'+(keepNote()?'<p class="lock-note keep-note">'+keepNote()+'</p>':'');
    } else if(mode==='card') {
      // 便7c-1: 札だけの窓（三の宮の満願の画面から）
      body.innerHTML='<div class="end-page solo"><p class="story-lead end-lead">'+pz('三つの宮の記録を、一枚に。答えは載りません。')+'</p>'+window.HitoyoCard.figure()+'<div class="story-actions">'+window.HitoyoCard.button('primary')+'</div></div>';
      window.HitoyoCard.paint();
    } else if(mode==='end') {
      // 便7c-1: 終わりの一枚。文はすべて結んだあとにだけ届く欄から。「閉じる」は上の押し所（storyClose）
      body.innerHTML=k?'<div class="end-page"><p class="story-lead end-lead">'+pz(k.endLead)+'</p>'+window.HitoyoCard.figure()+'<div class="end-side">'+voiceLine(k.endVoice||'')
        +'<div class="story-actions">'+window.HitoyoCard.button('primary')+action(esc(k.endBook),'notebookm')+'</div>'
        +'<div class="end-guide"><p>'+pz(k.endGuide)+'</p>'+action(esc(k.endOpenGuide),'openguide')+'</div></div></div>':'';
      window.HitoyoCard.paint();
    }
  }
  // 便7a: 手帳が開いている間に journal が届いたら、スクロール位置と焦点を保って描き直す（印を押すたびに頁の先頭へ飛ばない）。
  //   select に焦点がある間は描き直さない（開いた選び肢が閉じる）。change のあとで描く。
  // 12-15 実機: iPhone の Safari は select に焦点を当てるだけで選び肢の窓を開く。指で触る端末では select に焦点を戻さない（キーボードの端末は戻す）。
  function focusKeep(n){if(!n)return;if(n.tagName==='SELECT'&&matchMedia('(pointer:coarse)').matches)return;n.focus({preventScroll:true});}
  function rerender(){
    const st=body.scrollTop, f=document.activeElement, notes=body.querySelector('.nb-notes'), fold=!!body.querySelector('.nb-retell[open]');
    const key=f&&body.contains(f)?(f.dataset.mark?'[data-mark="'+f.dataset.mark+'"]':f.id?'#'+f.id:f.dataset.action?'[data-action="'+f.dataset.action+'"]':f.dataset.page?'[data-page="'+f.dataset.page+'"]':null):null;
    const keepOpen=notes?notes.open:null;
    render();
    const n2=body.querySelector('.nb-notes');if(n2&&keepOpen!==null&&!n2.open)n2.open=keepOpen;
    if(fold){const r2=body.querySelector('.nb-retell');if(r2)r2.open=true;}
    body.scrollTop=st;
    if(key){const n=body.querySelector(key);if(n)focusKeep(n);}
    deferRender=false;
  }
  function toggleMark(n){
    const k=n.dataset.mark,now=performance.now();
    if(markPending||(k===markAt.k&&now-markAt.t<300))return;   // 返事が来るまでの二度押しは一度に数える
    markPending=k;markAt={k,t:now};setTimeout(()=>{markPending='';},800);
    send('ToggleMark',k);
  }
  body.addEventListener('change',e=>{
    if(e.target.id==='archivePalace'){const v=e.target.value;archive=v==='m'?0:Number(v);clue=v==='m'?'m':'c1';fresh='';nbView='page';render();focusKeep($('archivePalace'));return;}
    if(e.target.id==='guessLord'||e.target.id==='guessFirst'){
      send('SetGuess',($('guessLord')?.value||'')+'|'+($('guessFirst')?.value||''));
      // 12-15 実機: 選んだ直後に描き直して焦点を戻すと、iPhone は選び肢の窓をもう一度開く。値は選び欄が持っているので描き直さない（journal が届いたら focusout のあとで描く）。
    }
  });
  body.addEventListener('focusout',e=>{if(deferRender&&e.target.tagName==='SELECT')setTimeout(()=>{if(deferRender&&dialog.open&&mode==='notebook'&&document.activeElement?.tagName!=='SELECT')rerender();},0);});
  body.addEventListener('keydown',e=>{const n=e.target.closest&&e.target.closest('[data-mark]');if(n&&(e.key==='Enter'||e.key===' ')){e.preventDefault();toggleMark(n);}});
  body.addEventListener('click', e=>{
    const ln=e.target.closest('[data-mark]');if(ln&&!pending){toggleMark(ln);return;}
    const b=e.target.closest('button');if(!b||b.disabled||pending)return;
    if(b.dataset.page){clue=b.dataset.page;nbView='page';render();body.querySelector('[data-page="'+clue+'"]').focus();return;}
    if(b.dataset.slot!==undefined){selected=Number(b.dataset.slot);paintLockControls();return;}
    if(b.dataset.element){lamps[selected]=b.dataset.element;selected=Math.min(4,selected+1);paintLockControls();return;}
    switch(b.dataset.action){
      case 'notebook':archive=0;send('OpenNotebook');break;
      case 'advance':pending=true;b.disabled=true;send('NextPalace');break;
      case 'prev':ledgerPage--;render();body.querySelector('[data-action=prev]:not(:disabled),[data-action=next]').focus();break;
      case 'next':ledgerPage++;render();body.querySelector('[data-action=next]:not(:disabled),[data-action=prev]').focus();break;
      case 'reset':lamps.fill('');selected=0;paintLockControls();break;
      case 'submit':if(lamps.every(Boolean)){pending=true;paintLockControls();send('TryLamps',lamps.join(''));}break;
      case 'musubi':archive=0;clue='m';send('OpenMusubi');break;
      case 'musubilock':send('OpenMusubiLock');break;
      case 'knotsubmit':if(lamps.every(Boolean)){pending=true;paintLockControls();send('TryMusubi',lamps.join(''));}break;
      // 便7a
      case 'notebookm':archive=0;clue='m';nbView='page';send('OpenNotebook','m');break;
      case 'guide':nbView=nbView==='guide'?'page':'guide';restartConfirm=false;render();body.querySelector('[data-action=guide]').focus();break;
      case 'askpanel':askOpen=!askOpen;askConfirm=false;render();body.querySelector('[data-action=askpanel]').focus();break;
      case 'askpath':send('AskPath');break;
      case 'askriddle':askConfirm=true;render();body.querySelector('[data-action=askno]').focus();break;
      case 'askno':askConfirm=false;render();body.querySelector('[data-action=askriddle]')?.focus();break;
      case 'askyes':askConfirm=false;send('AskRiddle');break;
      case 'restart':restartConfirm=true;render();body.querySelector('[data-action=restartno]').focus();break;
      case 'restartno':restartConfirm=false;render();body.querySelector('[data-action=restart]')?.focus();break;
      case 'restartyes':b.disabled=true;body.querySelectorAll('[data-action=restartno]').forEach(x=>x.disabled=true);send('Restart');break;
      // 便7c-1
      case 'toend':send('GoEnd');break;
      case 'opencard':send('OpenCard');break;
      case 'savecard':window.HitoyoCard.share();break;   // 押した手番のうちに共有を呼ぶ
      case 'openguide':archive=0;clue='m';openGuide=true;send('OpenNotebook','m');break;
      case 'soundon':case 'soundoff':window.HitoyoSound.set(b.dataset.action==='soundon');body.querySelectorAll('.nb-sound button').forEach(x=>x.setAttribute('aria-pressed',String((x.dataset.action==='soundon')===window.HitoyoSound.isOn())));{const d=body.querySelector('.nb-sound-diag');if(d)setTimeout(()=>{d.innerHTML=soundDiag();},300);}break;
      case 'sounddiag':b.innerHTML=soundDiag();break;   // 便9-音の様子   // 便7c-2
      case 'nogold':send('SetNoGold',journal.noGold?'0':'1');break;
    }
  });
  // 便7a: 白い頁を開いたあとは、手帳の開き先を四つ目に（それまでは今のまま）。
  $('bookBtn').addEventListener('click',()=>{if(journal.musubi){archive=0;clue='m';send('OpenNotebook','m');}else send('OpenNotebook');});
  // 便6c直し: 閉じる操作は一度だけ効かせる。「手帳に収める」の二度押しで、戻った満願の画面まで閉じて屋敷へ出ていた。
  //   Unity は閉じる要求を同じ手番で処理して次の画面を返すので、ページ側で「閉じたばかり」の間（450ms）は次の閉じるを捨てる。
  let closeSent=-1e9, escGuardUntil=0, openGuide=false;
  const CLOSE_GAP=450, ESC_HOLD=400;
  function requestClose(){const now=performance.now();if(now-closeSent<CLOSE_GAP)return;closeSent=now;send('CloseStory');}
  $('storyClose').addEventListener('click',requestClose);
  dialog.addEventListener('cancel',e=>{e.preventDefault();requestClose();});
  // 便6c直し: 演出中に押した Esc が、演出のあと開き直した錠（や満願の画面）まで閉じていた（Esc の連打）。
  //   演出の終わりから Esc を預かり、押され続けるあいだは預かりを延ばす。keydown を止めればダイアログの cancel も起きない
  //   （cancel の preventDefault は利用者の操作が無いと効かないことがあるので、keydown の段で止める）。
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||document.body.classList.contains('performing'))return;   // 演出中は演出の側がスキップに使う
    const now=performance.now();
    if(now<escGuardUntil||pending||now-closeSent<CLOSE_GAP){e.preventDefault();e.stopImmediatePropagation();if(now<escGuardUntil)escGuardUntil=now+ESC_HOLD;}
  },true);
  window.HitoyoStory={
    receive(m){
      if(m.t==='guide'){guide=m;return;}
      if(m.t==='journal') {if(m.palace!==journal.palace){archive=0;clue='c1';palaceLamps.fill('');selected=0;}journal=m;window.HitoyoCeremony.loadArt(m.palace);window.__hitoyo.journal=m;$('bookBtn').textContent=palaceName(m.palace)+' · 式書 '+m.read+'/3';
        markPending='';
        if(dialog.open&&mode==='notebook'){const f=document.activeElement;if(f&&f.tagName==='SELECT'&&body.contains(f))deferRender=true;else rerender();}
        return;}
      if(m.t!=='story')return;
      const old=mode;mode=m.mode;window.__hitoyo.story=m;pending=false;if(mode)$('deNext').disabled=false;
      if(mode==='notebook'&&old!=='notebook'){nbView=openGuide?'guide':'page';askOpen=false;askConfirm=false;restartConfirm=false;}
      if(mode==='notebook'&&m.clue==='m')archive=0;
      if(!mode){if(dialog.open)dialog.close();document.body.classList.remove('reading');if(previousFocus?.isConnected)previousFocus.focus();else $('bookBtn').focus();return;}
      if(m.clue){clue=m.clue;ledgerPage=0;}
      // 便6c: 四つ目の錠は宮の錠と別の皿（宮の灯を持ち込まない）。その皿は外しても、頁を読みに行っても保つ。
      if(mode==='musubiLock'){if(lamps!==knotLamps){lamps=knotLamps;selected=Math.max(0,knotLamps.indexOf(''));}}else if(mode==='lock'){if(lamps!==palaceLamps){lamps=palaceLamps;selected=0;}}
      if(mode==='lock'&&!old&&!m.preserve){lamps.fill('');selected=0;}
      fresh=m.fresh||'';if(mode==='musubi')clue='m';
      ready=!!m.ready;message=m.message||'';render();body.scrollTop=0;
      const toKeep=openGuide&&mode==='notebook';openGuide=false;   // 便7c-1: 終わりの一枚の「心得を開く」＝心得の記録の段まで送る（置いてある押し所は押さない）
      if(!dialog.open){previousFocus=document.activeElement;document.body.classList.add('reading');dialog.showModal();body.scrollTop=0;}   // 便7c-1: 閉じている間は送り位置を戻せない（前の頁の位置が残る）ので、開いてからもう一度
      if((mode==='lock'||mode==='musubiLock')&&message)$('lockMessage').focus();else $('storyClose').focus({preventScroll:true});
      if(toKeep)body.querySelector('.nb-keep')?.scrollIntoView({block:'end'});
    },
    canRead(value){$('bookBtn').disabled=!value;},
    guardEscape(ms){escGuardUntil=Math.max(escGuardUntil,performance.now()+ms);}
  };
})();
