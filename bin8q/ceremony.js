/* 便5: 演出の時計と完了はUnityが持つ。ページは幕・字幕・スキップを描く。 */
(() => {
  'use strict';
  const sources = [{ink:'https://kura.vibe.co.jp/fuda/fuda_izuna_03.webp',color:'https://kura.vibe.co.jp/fuda/fuda_izuna_10.webp'},
    {ink:'https://kura.vibe.co.jp/fuda/v2/fuda_aun_03.webp',color:'https://kura.vibe.co.jp/fuda/v2/fuda_aun_10.webp'},
    {ink:'https://kura.vibe.co.jp/fuda/v2/fuda_tart_03.webp',color:'https://kura.vibe.co.jp/fuda/v2/fuda_tart_10.webp'}];
  const panel=document.createElement('section');panel.id='ceremony';panel.hidden=true;
  panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','屋敷の演出');
  panel.innerHTML='<div class="dawn-haze"></div><div class="ceremony-caption"><p id="ceremonyKicker"></p><h2 id="ceremonyTitle"></h2><div id="ceremonyLamps" aria-label="五つの灯"></div><p id="ceremonyWords" aria-live="polite"></p></div><div id="memorySeal" aria-hidden="true"><span>式書</span><i></i><i></i><i></i></div><div id="lordPortrait" aria-label="宮の主の掛け軸"><div class="portrait-seal">蝕</div><img id="lordInk" alt=""><img id="lordColor" alt=""></div><div id="trioPortraits" aria-hidden="true"></div><button type="button" id="ceremonySkip">演出をスキップ</button>';
  document.body.appendChild(panel);
  const $=id=>document.getElementById(id), skip=$('ceremonySkip');
  let active='', oldFocus, artPalace=0;
  const restore=new Map();
  const send=(method,value='')=>window.unityInstance?.SendMessage('Hitoyo',method,value);
  skip.addEventListener('click',()=>{skip.disabled=true;send('SkipCeremony');});
  panel.addEventListener('keydown',e=>{if(e.key==='Tab'){e.preventDefault();skip.focus();}});
  // 便6c直し: 演出中の Esc はどこに焦点があってもスキップに使い、演出のあと開き直した錠へ漏らさない（HitoyoStory.guardEscape）。
  let escDuring=false;
  document.addEventListener('keydown',e=>{if(e.key!=='Escape'||panel.hidden)return;e.preventDefault();e.stopImmediatePropagation();escDuring=true;if(!skip.disabled)skip.click();},true);
  function artwork(kind,url,palace) {
    const img=new Image();img.crossOrigin='anonymous';
    img.onload=()=>{
      if(palace!==artPalace)return;
      try {
        const c=document.createElement('canvas'),scale=Math.min(1,640/img.height);
        c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);c.getContext('2d').drawImage(img,0,0,c.width,c.height);
        send('ReceiveLordArt',palace+':'+kind+':'+c.toDataURL('image/png').split(',')[1]);
        $('lord'+(kind==='ink'?'Ink':'Color')).src=url;
        window.__hitoyo.art=Object.assign(window.__hitoyo.art||{},{[kind]:'loaded'});
      }catch(e){window.__hitoyo.art=Object.assign(window.__hitoyo.art||{},{[kind]:'unavailable'});}
    };
    img.onerror=()=>{if(palace!==artPalace)return;window.__hitoyo.art=Object.assign(window.__hitoyo.art||{},{[kind]:'unavailable'});};img.src=url;
  }
  // 光の時計は進行通知へ追従する。描画だけで、錠・歩数・宮の状態は変更しない。
  const fx=document.createElement('canvas');fx.id='ceremonyFx';fx.setAttribute('aria-hidden','true');panel.prepend(fx);
  const ctx=fx.getContext('2d'), reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let effectFrame=0, effectMessage=null, effectStamp=0, lastDraw=0;
  const clamp=x=>Math.max(0,Math.min(1,x));
  const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
  function glow(x,y,r,a,color='226,190,111'){
    if(r<=0||a<=0)return;const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,'rgba('+color+','+a+')');g.addColorStop(.25,'rgba('+color+','+(a*.28)+')');g.addColorStop(1,'rgba('+color+',0)');
    ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  function ring(x,y,r,a){if(r<=0||a<=0)return;ctx.strokeStyle='rgba(235,201,133,'+a+')';ctx.lineWidth=1.2;ctx.beginPath();ctx.ellipse(x,y,r,r*.86,0,0,Math.PI*2);ctx.stroke();}
  function paintEffect(now){
    if(!effectMessage||panel.hidden||!ctx)return;
    const m=effectMessage,w=innerWidth,h=innerHeight,dpr=Math.min(devicePixelRatio||1,1.5);
    if(fx.width!==Math.round(w*dpr)||fx.height!==Math.round(h*dpr)){fx.width=Math.round(w*dpr);fx.height=Math.round(h*dpr);}
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    const duration=m.mode==='dawn'?4:m.mode==='fulfil'?6:2.7;
    const p=clamp(m.progress+(reduced.matches?0:Math.min(.12,(now-effectStamp)/1000)/duration));
    const wide=h<=500, cx=w*(wide?.72:.5),cy=h*(wide?.41:.57);
    const reveal=ease((p*6-2.6)/.85);panel.style.setProperty('--unroll',reduced.matches?'1':String(reveal));
    if(m.mode==='dawn'){
      const strength=Math.sin(p*Math.PI)*.4;
      glow(w*.45,h*.38,Math.max(w,h)*.8,strength,'203,212,225');
      // 消えてゆく屋敷から式書へ、月白と金泥の細片が集まる。
      const tx=w*(wide?.74:.5),ty=h*(wide?.52:.76), pull=ease((p-.52)/.43);
      if(reduced.matches){glow(tx,ty,90,.28);return;}
      for(let i=0;i<88;i++){
        const phase=(i*.6180339)%1, sx=((i*73.7)%w), sy=h*(.35+((i*.371)%1)*.6);
        const life=clamp((p-phase*.45)/.5), a=Math.sin(life*Math.PI)*.85;
        const x=sx+(tx-sx)*pull+Math.sin(i+p*7)*18*(1-pull),y=sy-life*100+(ty-sy+life*100)*pull;
        ctx.fillStyle='rgba('+(i%3?'223,193,130':'215,225,237')+','+a+')';ctx.fillRect(x,y,i%7===0?3:1.5,i%7===0?9:3);
      }
      glow(tx,ty,110,pull*.4);ring(tx,ty,20+pull*70,Math.sin(pull*Math.PI)*.65);
      return;
    }
    const lights=[...$('ceremonyLamps').children],count=(m.lamps||'').length;
    const fade=m.mode==='mistake'?clamp((1-p)*4):1;
    lights.forEach((el,i)=>{
      if(i>=count)return;const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
      glow(x,y,46,.30*fade);
      if(i>0){const a=lights[i-1].getBoundingClientRect();ctx.strokeStyle='rgba(233,195,116,'+(.8*fade)+')';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(a.right,a.y+a.height/2);ctx.lineTo(r.left,y);ctx.stroke();}
    });
    // 便6c: 四つ目の錠の満願だけ、五つ目から一つ目へ戻る一本の光（五つ灯り切ったあと）。誤答では引かない。
    if(m.ring&&m.mode==='fulfil'&&count===5&&lights.length===5){
      const a=lights[4].getBoundingClientRect(),z=lights[0].getBoundingClientRect(),ax=a.x+a.width/2,zx=z.x+z.width/2,y0=a.bottom;
      const grow=reduced.matches?1:clamp((p*6-1.75)/.7),lift=Math.max(34,(ax-zx)*.32);
      ctx.strokeStyle='rgba(246,217,148,'+(.9*grow)+')';ctx.lineWidth=2;ctx.shadowColor='rgba(233,195,116,.8)';ctx.shadowBlur=10;
      ctx.beginPath();ctx.moveTo(ax,y0);ctx.bezierCurveTo(ax,y0+lift*grow,zx,y0+lift*grow,zx,y0);ctx.stroke();ctx.shadowBlur=0;
      const h=window.__hitoyo;h.ringArc=(h.ringArc||0)+1;h.ringArcModes=h.ringArcModes||{};h.ringArcModes[m.mode]=(h.ringArcModes[m.mode]||0)+1;
    }
    if(m.mode!=='fulfil')return;
    const opening=ease((p-.32)/.20), radius=Math.min(w*.43,h*.29);
    glow(cx,cy,radius*1.7,opening*.38);
    ring(cx,cy,radius*(.75+opening*.45),opening*.62);
    ring(cx,cy,radius*(.8+opening*.5),opening*.24);
    if(reduced.matches)return;
    // 開扉で一度だけ広がる波紋。明滅や画面揺れは使わない。
    const wave=clamp((p-.35)/.32);ring(cx,cy,radius*(.55+wave*2.1),Math.sin(wave*Math.PI)*.9);
    ctx.save();ctx.translate(cx,cy);ctx.rotate(p*.13);
    for(let i=0;i<32;i++){
      const a=i*Math.PI/16, r0=radius*.88,r1=radius*(1.3+(i%3)*.2);
      ctx.strokeStyle='rgba(209,171,88,'+(opening*.16)+')';ctx.lineWidth=i%4===0?2:1;
      ctx.beginPath();ctx.moveTo(Math.cos(a)*r0,Math.sin(a)*r0);ctx.lineTo(Math.cos(a)*r1,Math.sin(a)*r1);ctx.stroke();
    }ctx.restore();
    for(let i=0;i<100;i++){
      const angle=i*2.39996+p*.2, travel=((p*.62+i*.618)%1), r=radius*(.65+travel*1.2);
      const a=Math.sin(travel*Math.PI)*opening*.85, x=cx+Math.cos(angle)*r,y=cy+Math.sin(angle)*r*.85-p*25;
      ctx.fillStyle='rgba(236,204,143,'+a+')';const size=i%9===0?3:1.5;ctx.fillRect(x,y,size,size);
      if(i%9===0){ctx.fillRect(x-3,y+1,9,1);ctx.fillRect(x+1,y-3,1,9);}
    }
  }
  function effectTick(now){
    effectFrame=0;if(!effectMessage||panel.hidden)return;
    if(now-lastDraw>=32&&!document.hidden){paintEffect(now);lastDraw=now;}
    if(!reduced.matches)effectFrame=requestAnimationFrame(effectTick);
  }
  function updateEffect(m){
    effectMessage=m.mode?m:null;effectStamp=performance.now();
    if(!m.mode){cancelAnimationFrame(effectFrame);effectFrame=0;if(ctx)ctx.clearRect(0,0,fx.width,fx.height);return;}
    if(reduced.matches)paintEffect(effectStamp);else if(!effectFrame)effectFrame=requestAnimationFrame(effectTick);
  }

  // 便6c: 三柱の極彩色を並べる（3D の掛け軸は使わない）。宮の絵の読み込み（artPalace）とは別に持つ。取れない柱は蝕の印のまま。
  const trio=sources.map(x=>x.color);let trioLoaded=false;
  function loadTrio(){
    if(trioLoaded)return;trioLoaded=true;const box=$('trioPortraits');box.textContent='';window.__hitoyo.trio=['loading','loading','loading'];
    trio.forEach((url,i)=>{const f=document.createElement('div');f.className='trio-frame';f.innerHTML='<div class="portrait-seal">蝕</div>';box.appendChild(f);
      const img=new Image();img.alt='';img.onload=()=>{f.appendChild(img);window.__hitoyo.trio[i]='loaded';};img.onerror=()=>{window.__hitoyo.trio[i]='unavailable';};img.src=url;});
  }
  window.HitoyoCeremony={
    trio,
    loadArt(palace=1){if(!window.unityInstance||palace===artPalace||!sources[palace-1])return;artPalace=palace;window.__hitoyo.art={palace,ink:'loading',color:'loading'};['lordInk','lordColor'].forEach(id=>$(id).removeAttribute('src'));Object.entries(sources[palace-1]).forEach(([k,v])=>artwork(k,v,palace));},
    receive(m){
      const h=window.__hitoyo;h.ceremony=m;
      if(m.phase==='start'||m.phase==='complete'||m.room){(h.ceremonyEvents||(h.ceremonyEvents=[])).push(m);if(h.ceremonyEvents.length>150)h.ceremonyEvents.shift();}
      if(!m.mode){
        updateEffect(m);panel.hidden=true;document.body.classList.remove('performing');
        for(const [el,was]of restore){el.inert=was;}restore.clear();active='';
        if(escDuring){escDuring=false;window.HitoyoStory?.guardEscape?.(700);}
        if(oldFocus?.isConnected&&!oldFocus.closest('dialog:not([open])'))oldFocus.focus();else $('bookBtn').focus();return;
      }
      if(!active){
        oldFocus=document.activeElement;panel.hidden=false;document.body.classList.add('performing');
        for(const el of document.body.children){if(el===panel||el.tagName==='SCRIPT')continue;restore.set(el,el.inert);el.inert=true;}
        skip.disabled=false;skip.focus();escDuring=false;
      }
      if(m.ring)loadTrio();
      active=m.mode;panel.dataset.mode=m.mode;panel.dataset.phase=m.phase;panel.dataset.ring=m.ring?'1':'';panel.dataset.finale=m.finale?'1':'';
      panel.style.setProperty('--progress',m.progress);
      panel.style.setProperty('--mist',String(m.mode==='dawn'?Math.sin(m.progress*Math.PI)*.62:0));
      panel.style.setProperty('--reveal',String(Math.max(0,Math.min(1,(m.progress*6-2.6)/2.2))));
      $('ceremonyKicker').textContent=m.mode==='dawn'?m.day+'日目の終わり':'奥の間 · 五つの灯';
      $('ceremonyTitle').textContent=m.mode==='dawn'?(m.phase==='memory'?'写した頁は、消えない。':'夜が、ほどけてゆく。'):m.mode==='mistake'?'灯を、たどる。':m.phase==='portrait'?'主が、顕れる。':'五つの灯が、つながる。';
      $('ceremonyWords').textContent=m.mode==='dawn'?'栞の式書に、'+m.pages+' / 3 頁。':m.mode==='mistake'?'灯は、夜へ還る。':m.phase==='portrait'?'墨に眠っていた色が、よみがえる。':'はじめの灯から、一つずつ。';
      if(m.finale&&m.phase==='start')window.__hitoyo.cue('finale');   // 便7c-1: 終幕（四つ目のあとの最後の朝）。字幕は Unity から
      if(m.ring||m.finale){$('ceremonyKicker').textContent=m.kicker||'';$('ceremonyTitle').textContent=m.title||'';$('ceremonyWords').textContent=m.words||'';}
      // 便6c直し: 四つ目の錠の演出（ring）では字幕を戻る光の谷の下へ下げてある（ceremony.css）。三柱の掛け軸は字幕の下端＋16px に追従させる（縦持ち）。
      if(m.ring&&innerHeight>500){const w=$('ceremonyWords').getBoundingClientRect();panel.style.setProperty('--trio-top',Math.round(w.bottom+16)+'px');}
      else panel.style.removeProperty('--trio-top');
      const lamps=$('ceremonyLamps');
      if(!lamps.children.length)for(let i=0;i<5;i++){const l=document.createElement('span');lamps.appendChild(l);}
      const colors={'木':'#65a87a','火':'#dc7255','土':'#cfa65f','金':'#f1de9f','水':'#6fa0d5'};
      [...lamps.children].forEach((el,i)=>{const e=(m.lamps||'')[i];el.textContent=e||'・';if(e&&!el.classList.contains('lit')){el.classList.remove('ignite');void el.offsetWidth;el.classList.add('ignite');}if(!e)el.classList.remove('ignite');el.classList.toggle('lit',!!e);el.style.setProperty('--lamp',colors[e]||'#777');});
      updateEffect(m);
    }
  };
})();
