import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as core from '../web/core.mjs';

// Exercise the actual UI module with a small DOM/audio harness when a browser is unavailable.
const songs=JSON.parse(readFileSync(new URL('../dist/assets/songs.json',import.meta.url)));
const source=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8').replace(/^import .*;\n/,'');
function element(id='') {
  const handlers={}, attrs={}, classes=new Set();
  return {id,value:0,textContent:'',style:{},dataset:{},disabled:true,checked:false,hidden:true,scrollLeft:0,
    classList:{toggle(name,on){if(on)classes.add(name);else classes.delete(name);},contains(name){return classes.has(name);}},
    setAttribute(k,v){attrs[k]=v;},getAttribute(k){return attrs[k];},
    addEventListener(k,fn){handlers[k]=fn;},dispatchEvent(e){return handlers[e.type]?.(e);},
    querySelectorAll(selector){return selector==='button'?this.buttons??[]:this.notes??[];},
    querySelector(){return this.notes?.find(n=>n.classList.contains('active'));},
    getBoundingClientRect(){return {left:0,right:900,width:900};},
    set innerHTML(text){this.markup=text;this.notes=[...text.matchAll(/data-index="(\d+)"/g)].map(m=>{const n=element();n.dataset.index=m[1];return n;});this.buttons=[...text.matchAll(/data-song="(\d+)"/g)].map(m=>{const n=element();n.dataset.song=m[1];return n;});},
    get innerHTML(){return this.markup;}
  };
}
async function harness(data=songs) {
  const nodes=new Map(), oscillators=[];let frame;
  const get=id=>{if(!nodes.has(id))nodes.set(id,element(id));return nodes.get(id);};
  get('tempo').value=80;get('volume').value=60;get('zoom').value=100;
  class AudioContext {
    constructor(){this.currentTime=0;this.destination={};AudioContext.instance=this;}
    async resume(){}
    createGain(){return {connect(){},disconnect(){},gain:{setValueAtTime(){},linearRampToValueAtTime(){},setTargetAtTime(){}}};}
    createPeriodicWave(){return {};}
    createOscillator(){const osc={frequency:{},connect(){},setPeriodicWave(){},start(t){this.starts=t;},stop(t){this.stops=t;}};oscillators.push(osc);return osc;}
  }
  const document={getElementById:get,body:element(),documentElement:{},addEventListener(){}};
  const window={AudioContext,addEventListener(){}};
  vm.runInNewContext(source,{...core,document,window,localStorage:{getItem(){return null;},setItem(){}},fetch:async()=>({ok:true,json:async()=>data}),requestAnimationFrame:fn=>{frame=fn;return 1;},cancelAnimationFrame(){frame=null;},Event:class{constructor(type){this.type=type;}},console});
  await new Promise(resolve=>setImmediate(resolve));
  return {get,document,oscillators,context:()=>AudioContext.instance,frame:()=>frame?.()};
}

test('UI shows only the first five calls and wraps navigation within them',async()=>{
  const app=await harness();
  assert.equal(app.get('songs').buttons.length,5);
  assert.equal(app.get('title').textContent,"Zelda's Lullaby");
  assert.equal(app.get('score').notes.length,6);
  assert.equal(app.get('play').disabled,false);
  for(let i=0;i<5;i++) {
    assert.equal(app.get('title').textContent,songs[i].title);
    assert.equal(app.get('score').notes.length,songs[i].notes.length);
    assert.equal(app.get('wav').href,`assets/${songs[i].audio}`);
    app.get('next').dispatchEvent({type:'click'});
  }
  assert.equal(app.get('title').textContent,songs[0].title);
  app.get('previous').dispatchEvent({type:'click'});
  assert.equal(app.get('title').textContent,songs[4].title);
});

test('play, pause, resume, highlighting and reset use the same score timing',async()=>{
  const app=await harness();
  await app.get('play').dispatchEvent({type:'click'});
  assert.equal(app.oscillators.length,6);
  assert.equal(app.get('play').textContent,'Ⅱ Pause');
  assert.ok(Math.abs(app.oscillators[0].frequency.value-246.94165)<.001);
  app.context().currentTime=.55;app.frame();
  assert.equal(app.get('score').notes[0].classList.contains('active'),true);
  await app.get('play').dispatchEvent({type:'click'});
  assert.equal(app.get('status').textContent,'Paused');
  await app.get('play').dispatchEvent({type:'click'});
  assert.equal(app.get('play').textContent,'Ⅱ Pause');
  app.get('stop').dispatchEvent({type:'click'});
  assert.equal(app.get('progress').value,0);
  assert.equal(app.get('score').notes.some(n=>n.classList.contains('active')),false);
});

test('fullscreen falls back to a focused readable layout',async()=>{
  const app=await harness();
  await app.get('fullscreen').dispatchEvent({type:'click'});
  assert.equal(app.document.body.classList.contains('focus-mode'),true);
  await app.get('fullscreen').dispatchEvent({type:'click'});
  assert.equal(app.document.body.classList.contains('focus-mode'),false);
});

test('changing key to Bb adjusts note frequencies, range, signature, and tips',async()=>{
  const app=await harness();
  app.get('key-select').value='Bb';
  app.get('key-select').dispatchEvent({type:'change'});
  assert.equal(app.get('clef-range').textContent,'B♭2–B♭3');
  assert.ok(app.get('category').textContent.includes('KEY OF B♭'));
  assert.ok(app.get('tip').textContent.includes('B♭3'));
  assert.ok(app.get('score').innerHTML.includes('♭'));
  await app.get('play').dispatchEvent({type:'click'});
  assert.ok(Math.abs(app.oscillators[0].frequency.value-195.9977)<0.01);
});

test('switching to expanded mode loads full melody measures and updates score',async()=>{
  const app=await harness();
  assert.equal(app.get('score').notes.length,6);
  app.get('mode-select').value='expanded';
  app.get('mode-select').dispatchEvent({type:'change'});
  assert.equal(app.get('score').notes.length,25);
  assert.ok(app.get('category').textContent.includes('EXPANDED MELODY'));
  await app.get('play').dispatchEvent({type:'click'});
  assert.equal(app.oscillators.length,25);
});

test('switching to Majora\'s Mask loads its calls, links and section labels',async()=>{
  const app=await harness();
  const mm=songs.filter(s=>s.game==='mm');
  app.get('game-select').value='mm';
  app.get('game-select').dispatchEvent({type:'change'});
  assert.equal(app.get('songs').buttons.length,5);
  assert.equal(app.get('title').textContent,'Song of Time');
  assert.ok(app.get('game-title').innerHTML.includes('Majora'));
  assert.equal(app.document.body.classList.contains('theme-mm'),true);
  assert.equal(app.get('relic').src,'clock-seal.svg');
  assert.ok(app.get('category').textContent.includes('THE TIME & TRAVEL CALLS'));
  assert.equal(app.get('booklet').href,'assets/majoras_mask_trombone.pdf');
  assert.equal(app.get('archive').href,'assets/majoras_mask_audio_examples.zip');
  app.get('next').dispatchEvent({type:'click'});
  assert.equal(app.get('title').textContent,'Inverted Song of Time');
  assert.equal(app.get('wav').href,`assets/${mm[1].audio}`);
  app.get('mode-select').value='expanded';
  app.get('mode-select').dispatchEvent({type:'change'});
  assert.equal(app.get('score').notes.length,mm[1].notes.length);
  assert.ok(app.get('category').textContent.includes('NO EXPANDED VERSION'));
});

test('built assets carry a cache-busting hash and songs are revalidated',()=>{
  const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
  const app=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');
  assert.ok(!html.includes('__BUILD__') && !app.includes('__BUILD__'));
  assert.match(html,/styles\.css\?v=[0-9a-f]{12}/);
  assert.match(html,/app\.js\?v=[0-9a-f]{12}/);
  assert.match(app,/core\.mjs\?v=[0-9a-f]{12}/);
  assert.match(app,/songs\.json\?v=[0-9a-f]{12}',\{cache:'no-cache'\}/);
});

test('a stale songbook without Majora\'s Mask keeps the current game and shows guidance',async()=>{
  const stale=songs.filter(s=>s.game==='oot').map(({game,...rest})=>rest);
  const app=await harness(stale);
  app.get('game-select').value='mm';
  app.get('game-select').dispatchEvent({type:'change'});
  assert.equal(app.get('game-select').value,'oot');
  assert.equal(app.get('title').textContent,"Zelda's Lullaby");
  assert.equal(app.get('error').hidden,false);
});
