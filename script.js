(function(){
"use strict";

/* ======================= UTILITIES ======================= */
function fa(n){ return Math.round(n).toLocaleString('fa-IR'); }
function rand(min,max){ return Math.random()*(max-min)+min; }
function clamp(v,min,max){ return Math.max(min,Math.min(max,v)); }
function dist(ax,ay,bx,by){ const dx=ax-bx, dy=ay-by; return Math.sqrt(dx*dx+dy*dy); }
function vibrate(ms){ try{ if(navigator.vibrate) navigator.vibrate(ms); }catch(e){} }

/* ======================= SAVE / LOAD (localStorage + cookie fallback) ======================= */
const SAVE_KEY = 'kharpelang_save_v1';

// localStorage can be unavailable or get wiped in some mobile webviews/in-app
// browsers. We always write to a long-lived cookie as a backup so progress
// survives even when localStorage doesn't persist on a given device.
function storageSet(key, value){
  try{ localStorage.setItem(key, value); }catch(e){}
  try{
    const maxAge = 60*60*24*365*2; // ~2 years
    document.cookie = key+'='+encodeURIComponent(value)+'; max-age='+maxAge+'; path=/; SameSite=Lax';
  }catch(e){}
}
function storageGet(key){
  try{
    const v = localStorage.getItem(key);
    if(v!=null) return v;
  }catch(e){}
  try{
    const escaped = key.replace(/([.$?*|{}()\[\]\\/+^])/g,'\\$1');
    const match = document.cookie.match(new RegExp('(?:^|; )'+escaped+'=([^;]*)'));
    if(match) return decodeURIComponent(match[1]);
  }catch(e){}
  return null;
}
function storageRemove(key){
  try{ localStorage.removeItem(key); }catch(e){}
  try{ document.cookie = key+'=; max-age=0; path=/'; }catch(e){}
}

function saveGame(){
  try{
    const data = {
      coins,
      bestScore,
      upgrades: {...upgrades},
      storyProgress: {...storyProgress},
      ownedSkins: [...ownedSkins],
      equippedSkin,
      ownedAbilities: [...ownedAbilities],
      equippedAbility,
      miniHighScores: {...miniHighScores},
    };
    storageSet(SAVE_KEY, JSON.stringify(data));
  }catch(e){ /* storage unavailable - game still works */ }
}

function loadGame(){
  try{
    const raw = storageGet(SAVE_KEY);
    if(!raw) return;
    const data = JSON.parse(raw);
    if(typeof data.coins === 'number') coins = data.coins;
    if(typeof data.bestScore === 'number') bestScore = data.bestScore;
    if(data.upgrades){
      Object.keys(upgrades).forEach(k=>{
        if(typeof data.upgrades[k]==='number') upgrades[k]=data.upgrades[k];
      });
    }
    if(data.storyProgress){
      if(typeof data.storyProgress.chapter==='number') storyProgress.chapter=data.storyProgress.chapter;
      if(typeof data.storyProgress.level==='number') storyProgress.level=data.storyProgress.level;
    }
    if(Array.isArray(data.ownedSkins)) ownedSkins = data.ownedSkins;
    if(typeof data.equippedSkin === 'string') equippedSkin = data.equippedSkin;
    if(Array.isArray(data.ownedAbilities)) ownedAbilities = data.ownedAbilities;
    if(typeof data.equippedAbility === 'string') equippedAbility = data.equippedAbility;
    if(data.miniHighScores){
      Object.keys(miniHighScores).forEach(k=>{
        if(typeof data.miniHighScores[k]==='number') miniHighScores[k]=data.miniHighScores[k];
      });
    }
  }catch(e){ /* corrupted save - start fresh */ }
}

// Wipes all saved progress (used by the Settings > Reset button).
function resetProgress(){
  storageRemove(SAVE_KEY);
  coins = 0;
  bestScore = 0;
  upgrades = { speed:0, damage:0, firerate:0, hp:0, shield:0, luck:0 };
  storyProgress = { chapter:1, level:1 };
  ownedSkins = ['classic'];
  equippedSkin = 'classic';
  ownedAbilities = [];
  equippedAbility = null;
  miniHighScores = { coinrain:0, asteroid:0, tictactoe:0, rps:0, whack:0, candy:0, pong:0, shooting:0, snake:0, minesweeper:0 };
  saveGame();
}

// Safety net: coins earned mid-run are only committed to the persistent
// total in memory, so if the player closes the tab/app mid-game (without
// hitting Game Over or opening the shop) we still want that progress saved.
document.addEventListener('visibilitychange', ()=>{ if(document.visibilityState==='hidden') saveGame(); });
window.addEventListener('pagehide', saveGame);
window.addEventListener('beforeunload', saveGame);

/* ======================= AUDIO ======================= */
let actx=null, masterGain=null, musicGain=null, sfxGain=null, muted=false;
let musicTimer=null, musicNoteIdx=0, musicNextTime=0;
const MUSIC_NOTES=[196,233,196,294,220,261,220,330,196,233,196,262,233,196,175,196];
const MUSIC_STEP=0.28;

function ensureAudio(){
  if(actx){ if(actx.state==='suspended') actx.resume(); return; }
  try{
    actx = new (window.AudioContext||window.webkitAudioContext)();
    masterGain = actx.createGain(); masterGain.gain.value = muted?0:1; masterGain.connect(actx.destination);
    musicGain = actx.createGain(); musicGain.gain.value = 0.5; musicGain.connect(masterGain);
    sfxGain = actx.createGain(); sfxGain.gain.value = 0.55; sfxGain.connect(masterGain);
    startMusic();
  }catch(e){}
}

function toggleMute(){
  muted=!muted;
  if(masterGain) masterGain.gain.value = muted?0:1;
  const btn=document.getElementById('muteBtn');
  if(btn) btn.textContent = muted?'🔇':'🔊';
}

function tone(freq, duration, opts){
  if(!actx) return;
  opts = opts||{};
  const type=opts.type||'square', gain=opts.gain!=null?opts.gain:0.2, slideTo=opts.slideTo||null, delay=opts.delay||0;
  const t0 = actx.currentTime + delay;
  const osc = actx.createOscillator(), g = actx.createGain();
  osc.type=type;
  osc.frequency.setValueAtTime(freq, t0);
  if(slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(slideTo,1), t0+duration);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0+0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0+duration);
  osc.connect(g); g.connect(sfxGain);
  osc.start(t0); osc.stop(t0+duration+0.03);
}
function noiseBurst(duration, opts){
  if(!actx) return;
  opts = opts||{};
  const gain=opts.gain!=null?opts.gain:0.25, delay=opts.delay||0;
  const t0 = actx.currentTime+delay;
  const len = Math.max(1,Math.floor(actx.sampleRate*duration));
  const buffer = actx.createBuffer(1, len, actx.sampleRate);
  const data = buffer.getChannelData(0);
  for(let i=0;i<len;i++){ data[i] = (Math.random()*2-1) * (1-i/len); }
  const src = actx.createBufferSource(); src.buffer=buffer;
  const filter = actx.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value=2200;
  const g = actx.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0+duration);
  src.connect(filter); filter.connect(g); g.connect(sfxGain);
  src.start(t0); src.stop(t0+duration+0.03);
}
function sfxShoot(){ tone(rand(760,820),0.06,{type:'square',gain:0.10,slideTo:1500}); }
function sfxHit(){ tone(rand(180,260),0.05,{type:'square',gain:0.09}); }
function sfxKill(){ noiseBurst(0.16,{gain:0.20}); tone(140,0.12,{type:'sawtooth',gain:0.10,slideTo:40}); }
function sfxPlayerHit(){ noiseBurst(0.2,{gain:0.28}); tone(110,0.18,{type:'sine',gain:0.16,slideTo:50}); }
function sfxLevelUp(){ [523,659,784,1047].forEach((f,i)=>tone(f,0.12,{type:'triangle',gain:0.13,delay:i*0.06})); }
function sfxBossWarning(){ tone(220,0.45,{type:'sawtooth',gain:0.16,slideTo:150}); tone(220,0.45,{type:'sawtooth',gain:0.16,slideTo:150,delay:0.5}); }
function sfxVictory(){ [523,659,784,1047,1318].forEach((f,i)=>tone(f,0.18,{type:'triangle',gain:0.15,delay:i*0.09})); }
function sfxGameOver(){ [392,330,262,196].forEach((f,i)=>tone(f,0.26,{type:'sawtooth',gain:0.15,delay:i*0.17})); }
function sfxClick(){ tone(700,0.05,{type:'sine',gain:0.09}); }
function sfxBuy(){ tone(660,0.07,{type:'triangle',gain:0.14,slideTo:990}); tone(990,0.08,{type:'triangle',gain:0.12,delay:0.07}); }
function sfxStoryWin(){ [523,659,784,1047,1318,1568].forEach((f,i)=>tone(f,0.16,{type:'triangle',gain:0.14,delay:i*0.07})); }

function scheduleMusic(){
  if(actx){
    while(musicNextTime < actx.currentTime + 0.6){
      const freq = MUSIC_NOTES[musicNoteIdx % MUSIC_NOTES.length];
      const t0 = musicNextTime;
      const osc=actx.createOscillator(), g=actx.createGain();
      osc.type='triangle';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001,t0);
      g.gain.exponentialRampToValueAtTime(0.45, t0+0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0+MUSIC_STEP*0.9);
      osc.connect(g); g.connect(musicGain);
      osc.start(t0); osc.stop(t0+MUSIC_STEP);
      if(musicNoteIdx%4===0){
        const osc2=actx.createOscillator(), g2=actx.createGain();
        osc2.type='sine'; osc2.frequency.setValueAtTime(freq*2, t0);
        g2.gain.setValueAtTime(0.0001,t0);
        g2.gain.exponentialRampToValueAtTime(0.16,t0+0.02);
        g2.gain.exponentialRampToValueAtTime(0.0001,t0+MUSIC_STEP*1.6);
        osc2.connect(g2); g2.connect(musicGain);
        osc2.start(t0); osc2.stop(t0+MUSIC_STEP*1.6);
      }
      musicNoteIdx++;
      musicNextTime += MUSIC_STEP;
    }
  }
  musicTimer = setTimeout(scheduleMusic, 150);
}
function startMusic(){
  if(musicTimer) return;
  musicNextTime = actx.currentTime + 0.05;
  scheduleMusic();
}
document.addEventListener('pointerdown', ensureAudio, { once:true });

/* ======================= CANVAS SETUP ======================= */
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
let W=0,H=0,DPR=1;
function resize(){
  DPR = Math.min(window.devicePixelRatio||1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = W*DPR; canvas.height = H*DPR;
  canvas.style.width = W+'px'; canvas.style.height = H+'px';
  ctx.setTransform(DPR,0,0,DPR,0,0);
  if(player){
    player.x = clamp(player.x, player.r, W-player.r);
    player.y = clamp(player.y, H*0.45, H-player.r-10);
  }
}
window.addEventListener('resize', resize);

/* ======================= NETWORK COORDINATE NORMALIZATION =======================
   Two players' phones almost always have different screen widths/heights.
   All gameplay-relevant positions (player ship, enemies, bullets, boss) are
   simulated in each device's own local pixel space (0..W, 0..H). If we sent
   those raw pixel values directly over the network, a device with a
   different W/H would interpret them as if they were its own pixels - e.g.
   an enemy spawned near the right edge on a 390px-wide host would land
   near the middle-right on a 414px-wide guest's screen, not the same
   relative spot, breaking dodging/collision feel and our own "is the
   partner standing here" checks.
   Fix: normalize x/y to a 0..1 fraction of the *sender's* W/H before
   sending, and convert back to the *receiver's* own W/H pixels on arrival.
   This keeps each side's internal simulation untouched (still raw pixels
   locally) and only translates at the network boundary. */
function nx(x){ return W>0 ? x/W : 0; }
function ny(y){ return H>0 ? y/H : 0; }
function dnx(fx){ return fx*W; }
function dny(fy){ return fy*H; }

/* ======================= SCREENS ======================= */
const screens = {
  loading: document.getElementById('loadingScreen'),
  menu: document.getElementById('menuScreen'),
  multi: document.getElementById('multiScreen'),
  shop: document.getElementById('shopScreen'),
  pause: document.getElementById('pauseScreen'),
  gameover: document.getElementById('gameOverScreen'),
  story: document.getElementById('storyScreen'),
  storyMulti: document.getElementById('storyMultiScreen'),
  storyCutscene: document.getElementById('storyCutscene'),
  storyWin: document.getElementById('storyWinScreen'),
  miniMenu: document.getElementById('miniMenuScreen'),
  miniRoom: document.getElementById('miniRoomScreen'),
  miniResult: document.getElementById('miniResultScreen'),
  settings: document.getElementById('settingsScreen'),
  lobby: document.getElementById('lobbyScreen'),
};
const hud = document.getElementById('hud');
function showScreen(name){
  Object.values(screens).forEach(s=>s.classList.add('hidden'));
  if(name && screens[name]) screens[name].classList.remove('hidden');
  hud.classList.toggle('hidden', name!==null);
  const abBtn=document.getElementById('abilityBtn');
  if(name!==null || !equippedAbility) abBtn.classList.add('hidden');
  else abBtn.classList.remove('hidden');
}

/* ======================= PERSISTENT STATE ======================= */
let coins = 0;
let bestScore = 0;
let upgrades = { speed:0, damage:0, firerate:0, hp:0, shield:0, luck:0 };
const UPGRADE_MAX = 10;
const UPGRADE_DEFS = [
  { key:'hp',       icon:'❤️', name:'جان بیشتر',    desc:'سپر بدن خرپلنگ رو تقویت می‌کنه', base:32 },
  { key:'damage',   icon:'💥', name:'قدرت شلیک',    desc:'به گلوله‌ها آسیب بیشتری می‌ده',  base:38 },
  { key:'firerate', icon:'⚡', name:'سرعت آتش',      desc:'فاصله بین شلیک‌ها رو کم می‌کنه', base:42 },
  { key:'speed',    icon:'🚀', name:'سرعت حرکت',    desc:'خرپلنگ سریع‌تر جا خالی می‌ده',   base:28 },
  { key:'shield',   icon:'🛡️', name:'زره پسیو',      desc:'هر دور با کمی HP اضافه شروع کن', base:50 },
  { key:'luck',     icon:'🍀', name:'شانس سکه',      desc:'احتمال افتادن سکه بیشتر می‌شه',   base:35 },
];
function upgradeCost(key){
  const def = UPGRADE_DEFS.find(d=>d.key===key);
  const lvl = upgrades[def.key];
  return Math.round(def.base * Math.pow(1.42, lvl));
}

function statMaxHp(){ return 100 + upgrades.hp*16 + (upgrades.shield||0)*8; }
function statDamage(){ return 10 + upgrades.damage*4.5; }
function statFireRate(){ return Math.max(120, 430 - upgrades.firerate*30); }
function statSpeed(){ return 26 + upgrades.speed*1.7; }
function statLuckBonus(){ return (upgrades.luck||0)*0.04; }

/* ======================= SKINS & ABILITIES (CUSTOMIZATION) ======================= */
let ownedSkins = ['classic'];
let equippedSkin = 'classic';
let ownedAbilities = [];
let equippedAbility = null;
let miniHighScores = { coinrain:0, asteroid:0, tictactoe:0, uno:0, rps:0, whack:0, candy:0, pong:0, shooting:0, snake:0, minesweeper:0 };

const SKIN_DEFS = [
  { key:'classic', name:'کلاسیک',      icon:'🐆', cost:0,   body:'#ff7a3d', wing:'#ff8c52', belly:'#ffb27a' },
  { key:'ice',     name:'یخی',          icon:'🧊', cost:120, body:'#28e8ff', wing:'#52d4ff', belly:'#cdf6ff' },
  { key:'gold',    name:'طلایی',        icon:'✨', cost:260, body:'#ffce45', wing:'#ffdd7a', belly:'#fff3c2' },
  { key:'phantom', name:'شبح بنفش',     icon:'👻', cost:400, body:'#b14dff', wing:'#c97bff', belly:'#e9c8ff' },
  { key:'crimson', name:'سرخ آتشین',    icon:'🔥', cost:400, body:'#ff3da6', wing:'#ff6fc2', belly:'#ffd0ea' },
  { key:'galaxy',  name:'کهکشانی',      icon:'🌌', cost:550, body:'#0a0f60', wing:'#1e2a99', belly:'#6fa3ef' },
  { key:'toxic',   name:'سمی',          icon:'☢️', cost:480, body:'#39ff14', wing:'#7dff6a', belly:'#c8ffb0' },
  { key:'robot',   name:'ربات',         icon:'🤖', cost:600, body:'#8899aa', wing:'#99aabb', belly:'#ccdde0' },
];

const ABILITY_DEFS = [
  { key:'shield',  name:'سپر دفاعی',    icon:'🛡️', cost:150, cooldown:24, desc:'۳ ثانیه بی‌آسیب می‌شی' },
  { key:'boost',   name:'شتاب نیترو',   icon:'🚀', cost:180, cooldown:20, desc:'سرعت و آتش رو موقتاً زیاد می‌کنه' },
  { key:'nova',    name:'انرژی نوا',    icon:'💥', cost:260, cooldown:30, desc:'دشمن‌های اطرافت رو منهدم می‌کنه' },
  { key:'magnet',  name:'آهنربای سکه',  icon:'🧲', cost:200, cooldown:18, desc:'همه سکه‌های صفحه رو جذب می‌کنه' },
  { key:'freeze',  name:'یخ‌زننده',     icon:'❄️', cost:220, cooldown:25, desc:'همه دشمنان رو ۲ ثانیه یخ می‌زنه' },
];

function getSkinDef(key){ return SKIN_DEFS.find(s=>s.key===key) || SKIN_DEFS[0]; }
function getAbilityDef(key){ return ABILITY_DEFS.find(a=>a.key===key); }

let abilityCooldown = 0;
let abilityActiveTimer = 0;

/* ======================= STORY PROGRESS ======================= */
let storyProgress = { chapter: 1, level: 1 };

const STORY_CHAPTERS = [
  {
    id:1, title:'شروع ماجرا', icon:'🐆🚀',
    levels:[
      {
        id:1, title:'اولین پرواز',
        cutscene:{ icon:'🐆', chapter:'فصل ۱', title:'شروع ماجرا', text:'خرپلنگ، قهرمان کهکشان ما، برای اولین بار سفینه‌اش رو روشن می‌کنه. اما دشمنان فضایی در کمین هستن...' },
        goal:{ type:'score', value:500, label:'به ۵۰۰ امتیاز برس' },
        reward:{ coins:40 },
      },
      {
        id:2, title:'موج اول',
        cutscene:{ icon:'🌟', chapter:'فصل ۱ - مرحله ۲', title:'موج اول', text:'سنگ‌های فضایی دارن میان! خرپلنگ باید ۱۰ دشمن رو نابود کنه تا مسیر رو باز کنه.' },
        goal:{ type:'kills', value:10, label:'۱۰ دشمن نابود کن' },
        reward:{ coins:60 },
      },
      {
        id:3, title:'کاوشگرهای سبز',
        cutscene:{ icon:'👾', chapter:'فصل ۱ - مرحله ۳', title:'کاوشگرهای سبز', text:'کاوشگرهای سبز ظاهر شدن! این موجودات سریع‌تر هستن. خرپلنگ باید تا مرحله ۳ پیش بره.' },
        goal:{ type:'level', value:3, label:'به مرحله ۳ برس' },
        reward:{ coins:80 },
      },
      {
        id:4, title:'باس اول',
        cutscene:{ icon:'😈', chapter:'فصل ۱ - مرحله ۴', title:'فرمانده تاریکی', text:'فرمانده تاریکی ظاهر شده! این باس قدرتمند است ولی خرپلنگ باید اون رو شکست بده.' },
        goal:{ type:'boss', value:1, label:'باس رو شکست بده' },
        reward:{ coins:120 },
      },
      {
        id:5, title:'پایان فصل اول',
        cutscene:{ icon:'🏆', chapter:'فصل ۱ - مرحله ۵', title:'پیروزی اول', text:'خرپلنگ از فصل اول پیروز بیرون اومد! حالا فصل جدید و چالش‌های بزرگ‌تر در پیشه...' },
        goal:{ type:'score', value:1500, label:'به ۱۵۰۰ امتیاز برس' },
        reward:{ coins:200 },
      },
    ],
  },
  {
    id:2, title:'اعماق کهکشان', icon:'🌌🔥',
    levels:[
      {
        id:1, title:'شکارچیان قرمز',
        cutscene:{ icon:'🔴', chapter:'فصل ۲', title:'اعماق کهکشان', text:'خرپلنگ وارد بخش خطرناک‌تری از کهکشان شد. شکارچیان قرمز شلیک می‌کنن!' },
        goal:{ type:'kills', value:20, label:'۲۰ دشمن نابود کن' },
        reward:{ coins:150 },
      },
      {
        id:2, title:'طوفان گلوله',
        cutscene:{ icon:'💫', chapter:'فصل ۲ - مرحله ۲', title:'طوفان گلوله', text:'دشمنان هم‌زمان از همه طرف شلیک می‌کنن! باید زیرک باشی.' },
        goal:{ type:'survive', value:90, label:'۹۰ ثانیه زنده بمون' },
        reward:{ coins:180 },
      },
      {
        id:3, title:'ربات‌های فضایی',
        cutscene:{ icon:'🤖', chapter:'فصل ۲ - مرحله ۳', title:'ربات‌های فضایی', text:'ربات‌های آبی با زره قوی پیدا شدن! به مرحله ۵ برس تا اون‌ها رو ببینی.' },
        goal:{ type:'level', value:5, label:'به مرحله ۵ برس' },
        reward:{ coins:200 },
      },
      {
        id:4, title:'باس دوم',
        cutscene:{ icon:'💎', chapter:'فصل ۲ - مرحله ۴', title:'کریستال‌شکن', text:'کریستال‌شکن قوی‌تر از باس اوله! آماده باش.' },
        goal:{ type:'boss', value:2, label:'۲ باس رو شکست بده' },
        reward:{ coins:250 },
      },
      {
        id:5, title:'فاتح کهکشان',
        cutscene:{ icon:'🌠', chapter:'فصل ۲ - مرحله ۵', title:'فاتح کهکشان', text:'خرپلنگ تمام کهکشان رو فتح کرد! تو یه قهرمان واقعی هستی!' },
        goal:{ type:'score', value:3000, label:'به ۳۰۰۰ امتیاز برس' },
        reward:{ coins:400 },
      },
    ],
  },
];

function getCurrentStoryChapter(){
  const ch = storyProgress.chapter;
  return STORY_CHAPTERS.find(c=>c.id===ch) || STORY_CHAPTERS[0];
}
function getCurrentStoryLevel(){
  const chapter = getCurrentStoryChapter();
  const lv = storyProgress.level;
  return chapter.levels.find(l=>l.id===lv) || chapter.levels[0];
}
function storyLevelCount(){ return getCurrentStoryChapter().levels.length; }

function updateStoryMenuDisplay(){
  const ch = getCurrentStoryChapter();
  const lv = getCurrentStoryLevel();
  document.getElementById('storyChapterVal').textContent = fa(storyProgress.chapter);
  document.getElementById('storyLevelVal').textContent = fa(storyProgress.level);
  document.getElementById('storyChapterTitle').textContent = `فصل ${fa(ch.id)}: ${ch.title}`;
  document.getElementById('storyChapterDesc').textContent = lv.goal.label;
  const pct = ((storyProgress.level-1)/storyLevelCount())*100;
  document.getElementById('storyProgressBar').style.width = pct+'%';
  document.getElementById('storyProgressText').textContent = `مرحله ${fa(storyProgress.level)} از ${fa(storyLevelCount())}`;
}

/* ======================= STORY GAME STATE ======================= */
let storyMode = false;
let storyGoal = null;
let storyKills = 0;
let storySurviveTimer = 0;
let storyBossesDefeated_run = 0;

function initStoryGoal(){
  const lv = getCurrentStoryLevel();
  storyGoal = { ...lv.goal };
  storyKills = 0;
  storySurviveTimer = 0;
  storyBossesDefeated_run = 0;
}

function checkStoryGoal(){
  if(!storyMode || !storyGoal) return false;
  switch(storyGoal.type){
    case 'score': return score >= storyGoal.value;
    case 'kills': return storyKills >= storyGoal.value;
    case 'level': return level >= storyGoal.value;
    case 'boss':  return storyBossesDefeated_run >= storyGoal.value;
    case 'survive': return storySurviveTimer >= storyGoal.value;
    default: return false;
  }
}

function completeStoryLevel(){
  const lv = getCurrentStoryLevel();
  coins += lv.reward.coins;
  runCoins += lv.reward.coins;
  saveGame();
  sfxStoryWin();
  vibrate(80);
  state = 'storywon';
  document.getElementById('storyWinScore').textContent = fa(Math.floor(score));
  document.getElementById('storyWinCoins').textContent = fa(lv.reward.coins);
  const chCount = STORY_CHAPTERS.length;
  const lvCount = storyLevelCount();
  if(storyProgress.level < lvCount){
    document.getElementById('storyWinText').textContent = 'مرحله بعد در انتظارته! 🌟';
    document.getElementById('storyNextBtn').textContent = 'مرحله بعد ▶';
    document.getElementById('storyNextBtn').disabled = false;
  } else if(storyProgress.chapter < chCount){
    document.getElementById('storyWinText').textContent = 'فصل جدید باز شد! 🎉';
    document.getElementById('storyNextBtn').textContent = 'فصل بعد ▶';
    document.getElementById('storyNextBtn').disabled = false;
  } else {
    document.getElementById('storyWinText').textContent = 'تمام داستان رو تموم کردی! 🏆 قهرمان واقعی!';
    document.getElementById('storyNextBtn').textContent = 'از اول بازی کن';
    document.getElementById('storyNextBtn').disabled = false;
  }
  showScreen('storyWin');

  // advance progress
  if(storyProgress.level < lvCount){
    storyProgress.level++;
  } else if(storyProgress.chapter < chCount){
    storyProgress.chapter++;
    storyProgress.level = 1;
  } else {
    storyProgress.chapter = 1;
    storyProgress.level = 1;
  }
  saveGame();
}

function openStoryScreen(){
  updateStoryMenuDisplay();
  showScreen('story');
  state = 'story';
}

function showStoryCutscene(onContinue){
  const lv = getCurrentStoryLevel();
  const cs = lv.cutscene;
  document.getElementById('cutsceneIcon').textContent = cs.icon;
  document.getElementById('cutsceneChapter').textContent = cs.chapter;
  document.getElementById('cutsceneTitle').textContent = cs.title;
  document.getElementById('cutsceneText').textContent = cs.text;
  showScreen('storyCutscene');
  state = 'cutscene';
  document.getElementById('cutsceneContinueBtn').onclick = ()=>{
    sfxClick();
    onContinue();
  };
}

function startStoryGame(isMulti){
  multiMode = !!isMulti;
  storyMode = true;
  initStoryGoal();
  resetRun();
  state = 'playing';
  // Show story HUD badge
  const lv = getCurrentStoryLevel();
  const ch = getCurrentStoryChapter();
  const badge = document.getElementById('storyHudBadge');
  badge.classList.remove('hidden');
  document.getElementById('storyHudLabel').textContent = `فصل ${fa(ch.id)} - مرحله ${fa(lv.id)}: ${lv.goal.label}`;
  showScreen(null);
  updateConnBadge(multiMode && conn && conn.open);
}

/* ======================= JUICE ======================= */
let shakeTime=0, shakeDur=0, shakeMag=0;
function triggerShake(mag,dur){ shakeMag=mag; shakeDur=dur; shakeTime=dur; }
let combo=0, comboTimer=0, comboBest=0;
function comboMultiplier(){ return 1+Math.min(combo,18)*0.07; }
function registerKillCombo(){
  combo++; comboTimer=1.6; if(combo>comboBest) comboBest=combo;
  if(combo===3||combo===6||combo===10) vibrate(25);
  if(storyMode) storyKills++;
}
function breakCombo(){ combo=0; comboTimer=0; }
const CRIT_CHANCE=0.14, CRIT_MULT=1.85;
let timeAccum=0;

/* ======================= MULTIPLAYER STATE (UNCHANGED) ======================= */
let peer = null;
let conn = null;
let isHost = false;
let multiMode = false;
let player2 = null;
let remoteProfile = { skin:'classic', ability:null };
let myRoomId = null;

// Story multiplayer peer (separate)
let storyPeer = null;
let storyConn = null;
let storyIsHost = false;
let storyMyRoomId = null;

/* ======================= PEERJS SETUP ======================= */
function generateRoomCode(){
  return Math.floor(100000 + Math.random()*900000).toString();
}

// Multiple independent STUN/TURN sources so that if one provider is
// down, rate-limited, or blocked on a given network, the others can
// still get a relay candidate through. This matters most when the two
// players are on different networks (e.g. one on WiFi, one on mobile
// data) where direct P2P (STUN-only) often fails and a TURN relay is
// required.
const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.relay.metered.ca:80' },
  // Open Relay Project (free, community-run TURN)
  { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
  // Metered free-plan TURN (correct free-tier region: "standard", not "global")
  { urls: 'turn:standard.relay.metered.ca:80', username: 'e9d36d4f2d6e8a0a2d4e1a5b', credential: 'uGzMsKd7P3kLvN2Q' },
  { urls: 'turn:standard.relay.metered.ca:80?transport=tcp', username: 'e9d36d4f2d6e8a0a2d4e1a5b', credential: 'uGzMsKd7P3kLvN2Q' },
  { urls: 'turn:standard.relay.metered.ca:443', username: 'e9d36d4f2d6e8a0a2d4e1a5b', credential: 'uGzMsKd7P3kLvN2Q' },
  { urls: 'turns:standard.relay.metered.ca:443?transport=tcp', username: 'e9d36d4f2d6e8a0a2d4e1a5b', credential: 'uGzMsKd7P3kLvN2Q' },
];

// Single official PeerJS cloud signaling broker. (A "fallback" to a second
// signaling host sounds appealing, but if only one of the two players
// fails over to a different broker, the two players end up registered on
// two different signaling servers and can never find each other — that
// failure mode is worse than just retrying the same broker.)
const PEER_SIGNAL_HOST = { host: '0.peerjs.com', port: 443, path: '/', secure: true };

function tryPeerHost(customId, hostCfg){
  return new Promise((resolve, reject)=>{
    let settled = false;
    const p = new Peer(customId, {
      host: hostCfg.host, port: hostCfg.port, path: hostCfg.path,
      secure: hostCfg.secure,
      config: { iceServers: ICE_SERVERS, iceCandidatePoolSize: 4 }
    });
    const timer = setTimeout(()=>{
      if(!settled){ settled=true; try{ p.destroy(); }catch(e){} reject(new Error('timeout')); }
    }, 12000);
    p.on('open', id => {
      if(settled) return;
      settled = true; clearTimeout(timer);
      resolve({ peer:p, id });
    });
    p.on('error', err => {
      if(settled) return;
      settled = true; clearTimeout(timer);
      try{ p.destroy(); }catch(e){}
      reject(err);
    });
  });
}

async function initPeer(customId){
  // Up to two retries against the same broker (covers transient hiccups)
  // instead of failing over to a different, unverified server.
  let lastErr = null;
  for(let attempt=0; attempt<3; attempt++){
    try{
      return await tryPeerHost(customId, PEER_SIGNAL_HOST);
    } catch(e){
      lastErr = e;
      if(e && e.type === 'unavailable-id') throw e;
      if(attempt<2) await new Promise(r=>setTimeout(r, 300));
    }
  }
  throw lastErr;
}

function setStatus(msg, cls=''){
  const el = document.getElementById('statusMsg');
  el.textContent = msg;
  el.className = cls;
}

function setStoryStatus(msg, cls=''){
  const el = document.getElementById('storyStatusMsg');
  el.textContent = msg;
  el.className = cls;
}

function updateConnBadge(connected){
  const badge = document.getElementById('connBadge');
  const dot = document.getElementById('connDot');
  const label = document.getElementById('connLabel');
  if(multiMode){
    badge.classList.remove('hidden');
    if(connected){
      dot.className='online';
      label.textContent = 'دوستت وصله 🟢';
    } else {
      dot.className='';
      label.textContent = 'منتظر اتصال...';
    }
  } else {
    badge.classList.add('hidden');
  }
}

async function openMultiScreen(){
  state='multi';
  showScreen('multi');
  document.getElementById('createSection').classList.remove('hidden');
  document.getElementById('orDivider').classList.remove('hidden');
  setStatus('در حال اتصال به سرور...');
  document.getElementById('waitForGuestBtn').disabled=true;
  document.getElementById('copyLinkBtn').disabled=true;
  document.getElementById('codeText').textContent='...';
  document.getElementById('joinBtn').disabled=true;

  if(conn){ try{ conn.close(); }catch(e){} conn=null; }
  if(peer){ try{ peer.destroy(); }catch(e){} peer=null; }
  isHost=false;

  try {
    const code = generateRoomCode();
    const result = await initPeer('kp-' + code);
    peer = result.peer;
    myRoomId = code;
    document.getElementById('codeText').textContent = code;
    document.getElementById('waitForGuestBtn').disabled=false;
    document.getElementById('copyLinkBtn').disabled=false;
    setStatus('آماده! کد یا لینک رو برای دوستت بفرست 📋', 'ok');
    document.getElementById('joinBtn').disabled=false;

    peer.on('connection', (c)=>{
      conn = c;
      isHost = true;
      setupConnection();
      setStatus('دوستت وصل شد! در حال شروع...', 'ok');
      updateConnBadge(true);
    });
    peer.on('error', (err)=>{
      if(state!=='multi') return;
      setStatus('اتصال به سرور قطع شد: ' + (err&&err.type?err.type:'خطا') + '. دوباره برگرد به این صفحه تا اتاق جدید بسازی.', 'err');
      document.getElementById('waitForGuestBtn').disabled=true;
      document.getElementById('copyLinkBtn').disabled=true;
    });
  } catch(e){
    setStatus('خطا در اتصال: ' + (e.message||'دوباره امتحان کن'), 'err');
    document.getElementById('joinBtn').disabled=false;
  }
}

async function autoJoinFromLink(code){
  state='multi';
  showScreen('multi');
  document.getElementById('createSection').classList.add('hidden');
  document.getElementById('orDivider').classList.add('hidden');
  if(conn){ try{ conn.close(); }catch(e){} conn=null; }
  if(peer){ try{ peer.destroy(); }catch(e){} peer=null; }
  isHost=false;
  document.getElementById('joinCodeInput').value = code;
  setStatus('در حال وصل شدن به دوستت...', '');
  await joinRoom();
}

async function joinRoom(){
  const code = document.getElementById('joinCodeInput').value.trim();
  if(!/^\d{6}$/.test(code)){ setStatus('کد ۶ رقمی وارد کن', 'err'); return; }
  setStatus('در حال وصل شدن...', '');
  document.getElementById('joinBtn').disabled=true;

  try {
    if(!peer){
      const result = await initPeer('kp-guest-' + Date.now());
      peer = result.peer;
    }
    conn = peer.connect('kp-' + code, { reliable:true });
    isHost = false;
    let settled = false;
    conn.on('open', ()=>{
      if(settled) return; settled = true;
      setupConnection();
      setStatus('وصل شدی! وارد لابی شدی...', 'ok');
      updateConnBadge(true);
      openLobby('main', false);
      setTimeout(()=>{ sendToPeer({ type:'ready' }); }, 200);
    });
    conn.on('error', ()=>{
      if(settled) return; settled = true;
      setStatus('اتصال ناموفق بود', 'err'); document.getElementById('joinBtn').disabled=false;
    });
    peer.on('error', (err)=>{
      if(settled || state!=='multi') return;
      if(err && (err.type==='peer-unavailable' || err.type==='network' || err.type==='server-error')){
        settled = true;
        setStatus('پیدا نشد. کد رو چک کن یا دوباره امتحان کن', 'err');
        document.getElementById('joinBtn').disabled=false;
      }
    });
    setTimeout(()=>{ if(!settled && !conn.open){ settled=true; setStatus('پیدا نشد. کد رو چک کن', 'err'); document.getElementById('joinBtn').disabled=false; } }, 15000);
  } catch(e){
    setStatus('خطا: ' + (e.message||'دوباره امتحان کن'), 'err');
    document.getElementById('joinBtn').disabled=false;
  }
}

function copyToClipboard(text, onCopied){
  function fallbackCopy(){
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position='fixed'; ta.style.opacity='0';
    document.body.appendChild(ta); ta.focus(); ta.select();
    try{ document.execCommand('copy'); onCopied(); }catch(e){}
    document.body.removeChild(ta);
  }
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(onCopied).catch(fallbackCopy);
  } else {
    fallbackCopy();
  }
}

function copyRoomCode(){
  if(!myRoomId) return;
  const el = document.getElementById('codeText');
  const orig = el.textContent;
  copyToClipboard(myRoomId, ()=>{ el.textContent='✅ کپی شد!'; setTimeout(()=>{ el.textContent=orig; },1800); });
}

function copyRoomLink(){
  if(!myRoomId) return;
  const btn = document.getElementById('copyLinkBtn');
  const orig = btn.textContent;
  const link = window.location.origin + window.location.pathname + '?join=' + myRoomId;
  copyToClipboard(link, ()=>{ btn.textContent='✅ لینک کپی شد!'; setTimeout(()=>{ btn.textContent=orig; },1800); });
}

function setupConnection(){
  conn.on('data', handlePeerData);
  conn.on('close', ()=>{
    updateConnBadge(false);
    player2 = null;
    document.getElementById('p2HpWrap').classList.add('hidden');
    if(state==='playing'){
      spawnFloat(W/2, H*0.4, 'دوستت قطع شد!', '#ff3da6');
    }
  });
  setTimeout(()=>{ sendToPeer({ type:'profile', skin:equippedSkin, ability:equippedAbility }); }, 150);
}

function sendToPeer(data){
  if(conn && conn.open){ try{ conn.send(data); }catch(e){} }
}

/* ======================= STORY MULTIPLAYER SETUP ======================= */
async function openStoryMultiScreen(){
  state = 'storyMulti';
  showScreen('storyMulti');
  document.getElementById('storyCreateSection').classList.remove('hidden');
  setStoryStatus('در حال اتصال به سرور...');
  document.getElementById('storyCopyLinkBtn').disabled=true;
  document.getElementById('storyCodeText').textContent='...';
  document.getElementById('storyJoinBtn').disabled=true;

  if(storyConn){ try{ storyConn.close(); }catch(e){} storyConn=null; }
  if(storyPeer){ try{ storyPeer.destroy(); }catch(e){} storyPeer=null; }
  storyIsHost=false;

  try {
    const code = generateRoomCode();
    const result = await initPeer('kps-' + code);
    storyPeer = result.peer;
    storyMyRoomId = code;
    document.getElementById('storyCodeText').textContent = code;
    document.getElementById('storyCopyLinkBtn').disabled=false;
    setStoryStatus('آماده! کد رو برای دوستت بفرست 📋', 'ok');
    document.getElementById('storyJoinBtn').disabled=false;

    storyPeer.on('connection', (c)=>{
      storyConn = c;
      storyIsHost = true;
      setupStoryConnection();
      setStoryStatus('دوستت وصل شد! در حال شروع...', 'ok');
      updateConnBadge(true);
    });
    storyPeer.on('error', (err)=>{
      if(state!=='storyMulti') return;
      setStoryStatus('اتصال به سرور قطع شد: ' + (err&&err.type?err.type:'خطا') + '. دوباره برگرد به این صفحه تا اتاق جدید بسازی.', 'err');
      document.getElementById('storyCopyLinkBtn').disabled=true;
    });
  } catch(e){
    setStoryStatus('خطا در اتصال: ' + (e.message||'دوباره امتحان کن'), 'err');
    document.getElementById('storyJoinBtn').disabled=false;
  }
}

async function joinStoryRoom(){
  const code = document.getElementById('storyJoinCodeInput').value.trim();
  if(!/^\d{6}$/.test(code)){ setStoryStatus('کد ۶ رقمی وارد کن', 'err'); return; }
  setStoryStatus('در حال وصل شدن...', '');
  document.getElementById('storyJoinBtn').disabled=true;
  try {
    if(!storyPeer){
      const result = await initPeer('kps-guest-' + Date.now());
      storyPeer = result.peer;
    }
    storyConn = storyPeer.connect('kps-' + code, { reliable:true });
    storyIsHost = false;
    let settled = false;
    storyConn.on('open', ()=>{
      if(settled) return; settled = true;
      // Must use the story-aware handler (not the generic setupConnection)
      // so this side actually reacts to 'storyReady'/'storyStart' messages.
      setupStoryConnection();
      setStoryStatus('وصل شدی! وارد لابی شدی...', 'ok');
      updateConnBadge(true);
      openLobby('story', false);
      setTimeout(()=>{ sendToPeer({ type:'storyReady', chapter: storyProgress.chapter, level: storyProgress.level }); }, 200);
    });
    storyConn.on('error', ()=>{
      if(settled) return; settled = true;
      setStoryStatus('اتصال ناموفق بود', 'err'); document.getElementById('storyJoinBtn').disabled=false;
    });
    storyPeer.on('error', (err)=>{
      if(settled || state!=='storyMulti') return;
      if(err && (err.type==='peer-unavailable' || err.type==='network' || err.type==='server-error')){
        settled = true;
        setStoryStatus('پیدا نشد. کد رو چک کن یا دوباره امتحان کن', 'err');
        document.getElementById('storyJoinBtn').disabled=false;
      }
    });
    setTimeout(()=>{ if(!settled && !storyConn.open){ settled=true; setStoryStatus('پیدا نشد. کد رو چک کن', 'err'); document.getElementById('storyJoinBtn').disabled=false; } }, 15000);
  } catch(e){
    setStoryStatus('خطا: ' + (e.message||'دوباره امتحان کن'), 'err');
    document.getElementById('storyJoinBtn').disabled=false;
  }
}


function copyStoryRoomCode(){
  if(!storyMyRoomId) return;
  const el = document.getElementById('storyCodeText');
  const orig = el.textContent;
  copyToClipboard(storyMyRoomId, ()=>{ el.textContent='✅ کپی شد!'; setTimeout(()=>{ el.textContent=orig; },1800); });
}

function copyStoryRoomLink(){
  if(!storyMyRoomId) return;
  const btn = document.getElementById('storyCopyLinkBtn');
  const orig = btn.textContent;
  const link = window.location.origin + window.location.pathname + '?storyjoin=' + storyMyRoomId + '&ch=' + storyProgress.chapter + '&lv=' + storyProgress.level;
  copyToClipboard(link, ()=>{ btn.textContent='✅ لینک کپی شد!'; setTimeout(()=>{ btn.textContent=orig; },1800); });
}

function setupStoryConnection(){
  // For story host: reuse main connection system but map to story
  conn = storyConn;
  peer = storyPeer;
  isHost = storyIsHost;
  conn.on('data', (data)=>{
    if(data.type==='storyReady'){
      if(storyIsHost){
        // Align both players on whichever chapter/level is further along,
        // so co-op play always uses real, defined story content and
        // neither side's own saved progress ever gets pushed backward.
        const remoteCh = (typeof data.chapter==='number' && data.chapter>0) ? data.chapter : 1;
        const remoteLv = (typeof data.level==='number' && data.level>0) ? data.level : 1;
        const hostIsFurther = storyProgress.chapter>remoteCh || (storyProgress.chapter===remoteCh && storyProgress.level>=remoteLv);
        if(!hostIsFurther){ storyProgress.chapter=remoteCh; storyProgress.level=remoteLv; }
        sendToPeer({ type:'storySync', chapter:storyProgress.chapter, level:storyProgress.level });
        openLobby('story', true);
      }
    } else if(data.type==='storyStart'){
      showStoryCutscene(()=>startStoryGame(true));
    } else {
      handlePeerData(data);
    }
  });
  conn.on('close', ()=>{
    updateConnBadge(false);
    player2 = null;
    document.getElementById('p2HpWrap').classList.add('hidden');
    if(state==='playing') spawnFloat(W/2, H*0.4, 'دوستت قطع شد!', '#ff3da6');
  });
  setTimeout(()=>{ sendToPeer({ type:'profile', skin:equippedSkin, ability:equippedAbility }); }, 150);
}

/* ======================= PEER DATA HANDLER (UNCHANGED) ======================= */
function handlePeerData(data){
  switch(data.type){
    case 'ready':
      if(isHost){
        openLobby('main', true);
      }
      break;
    case 'lobbyMsg':
      lobbyHandleIncoming(data);
      break;
    case 'start':
      startGame(true);
      break;
    case 'pos':
      { const px=dnx(data.x), py=dny(data.y);
      if(!player2) player2 = { x:px, y:py, r:26, hp:data.hp, maxHp:data.maxHp, invuln:data.invuln||0, isDead:false, skin:remoteProfile.skin };
      else { player2.x=px; player2.y=py; player2.hp=data.hp; player2.maxHp=data.maxHp; player2.invuln=data.invuln||0; }
      document.getElementById('p2HpWrap').classList.remove('hidden');
      document.getElementById('p2HpBar').style.width = clamp(player2.hp/player2.maxHp*100,0,100)+'%'; }
      break;
    case 'profile':
      remoteProfile.skin = data.skin || 'classic';
      remoteProfile.ability = data.ability || null;
      if(player2) player2.skin = remoteProfile.skin;
      break;
    case 'abilityUse':
      if(player2){
        if(data.ability==='shield'){ player2.shieldActive=true; setTimeout(()=>{ if(player2) player2.shieldActive=false; }, 3000); }
        spawnFloat(player2.x, player2.y-40, getAbilityDef(data.ability) ? getAbilityDef(data.ability).icon+' '+getAbilityDef(data.ability).name : '✨', '#ffce45');
        if(data.ability==='nova') spawnParticles(player2.x, player2.y, '#b14dff', 24);
      }
      break;
    case 'bullet':
      if(multiMode) bullets.push({ x:dnx(data.x), y:dny(data.y), r:5, speed:640, dmg:data.dmg, fromP2:true });
      break;
    case 'enemyHit':
      if(isHost){
        const e = enemies.find(en=>en._id===data.id);
        if(e){
          e.hp -= data.dmg;
          if(e.hp<=0){
            registerKillCombo();
            const pts=Math.round(e.type.points*comboMultiplier());
            spawnParticles(e.x,e.y,e.type.color,16);
            spawnFloat(e.x,e.y,'+'+fa(pts)+(combo>=3?' ×'+fa(combo):''), combo>=6?'#ffce45':undefined);
            score += pts; coins += e.type.coin; runCoins += e.type.coin; enemies.splice(enemies.indexOf(e),1);
          }
        }
        const bossTarget = boss;
        if(data.targetBoss && bossTarget){ bossTarget.hp -= data.dmg; spawnParticles(dnx(data.bx),dny(data.by),'#b14dff',6); if(bossTarget.hp<=0) defeatBoss(); }
      }
      break;
    case 'gameState':
      if(!isHost){
        score = data.score;
        level = data.level;
        coins = data.coins;
        runCoins = data.runCoins;
        const remoteEnemies = data.enemies;
        const remoteIds = new Set(remoteEnemies.map(e=>e._id));
        enemies = enemies.filter(e=>remoteIds.has(e._id));
        remoteEnemies.forEach(re=>{
          const rx=dnx(re.x), ry=dny(re.y);
          const local = enemies.find(e=>e._id===re._id);
          if(local){ local.x=rx; local.y=ry; local.hp=re.hp; }
          else {
            const type = ENEMY_TYPES.find(t=>t.key===re.typeKey)||ENEMY_TYPES[0];
            enemies.push({ _id:re._id, type, x:rx, y:ry, hp:re.hp, maxHp:re.maxHp, speed:re.speed, size:re.size, shootTimer:re.shootTimer||1 });
          }
        });
        if(data.boss){
          const bx2=dnx(data.boss.x), by2=dny(data.boss.y);
          if(!boss){ boss={...data.boss, x:bx2, y:by2}; document.getElementById('bossWrap').classList.remove('hidden'); document.getElementById('bossName').textContent=boss.name; }
          else { boss.x=bx2; boss.y=by2; boss.hp=data.boss.hp; boss.maxHp=data.boss.maxHp; }
        } else if(boss){ boss=null; document.getElementById('bossWrap').classList.add('hidden'); }
        document.getElementById('coinVal').textContent = fa(coins);
        document.getElementById('scoreVal').textContent = fa(Math.floor(score));
        document.getElementById('levelVal').textContent = fa(level);
        if(boss) document.getElementById('bossBar').style.width = clamp(boss.hp/boss.maxHp*100,0,100)+'%';
      }
      break;
    case 'gameover':
      if(!isHost){ endRun(); }
      break;
    case 'p2gameover':
      if(isHost && state==='playing'){
        player2 = null;
        document.getElementById('p2HpWrap').classList.add('hidden');
        spawnFloat(W/2, H*0.4, 'دوستت سقوط کرد!', '#ff3da6');
      }
      break;
    case 'enemyBullet':
      if(!isHost){ enemyBullets.push({ x:dnx(data.x), y:dny(data.y), r:6, vx:dnx(data.vx), vy:dny(data.vy) }); }
      break;
    case 'storyWin':
      if(!isHost && storyMode){ completeStoryLevel(); }
      break;
    case 'storySync':
      if(typeof data.chapter==='number' && typeof data.level==='number'){
        storyProgress.chapter = data.chapter;
        storyProgress.level = data.level;
        updateStoryMenuDisplay();
      }
      break;
  }
}

/* ======================= GAME STATE ======================= */
let state = 'loading';
let player = null;
let bullets = [], enemyBullets = [], enemies = [], particles = [], floats = [];
let stars = [];
// (player2 declared earlier near state)
let score = 0, runCoins = 0;
let spawnTimer = 0, spawnInterval = 1000;
let shotTimer = 0;
let autoSaveTimer = 0;
let level = 1;
let boss = null, bossesDefeated = 0, nextBossScore = 700, bossWarnTimer = 0;
let lastTime = 0;
let enemyIdCounter = 0;
let syncTimer = 0;
let posSyncTimer = 0;

const ENEMY_TYPES = [
  { key:'meteor', name:'سنگ فضایی', hp:3, speed:95,  size:30, color:'#9097a3', points:10, coin:1, shoot:false, unlock:0 },
  { key:'scout',  name:'کاوشگر سبز', hp:10, speed:115, size:32, color:'#36d676', points:18, coin:2, shoot:false, unlock:120 },
  { key:'hunter', name:'شکارچی قرمز',hp:22, speed:135, size:34, color:'#ff4d6d', points:32, coin:3, shoot:true,  bulletSpeed:230, unlock:380 },
  { key:'robot',  name:'ربات فضایی', hp:38, speed:100, size:40, color:'#5b6ee8', points:50, coin:5, shoot:true,  bulletSpeed:250, unlock:750 },
  { key:'phantom',name:'شبح بنفش',  hp:58,speed:155, size:36, color:'#b14dff', points:75, coin:7, shoot:true,  bulletSpeed:300, unlock:1200 },
];
const BOSS_NAMES = ['فرمانده تاریکی','کریستال‌شکن','اژدهای کهکشان','شبح بی‌پایان','حاکم سیاه‌چاله'];

/* ======================= STARS ======================= */
function initStars(){
  stars = [];
  const count = Math.floor((W*H)/9000);
  for(let i=0;i<count;i++){
    const tint=Math.random();
    stars.push({
      x:rand(0,W), y:rand(0,H), r:rand(0.6,2.2), s:rand(20,90), a:rand(0.3,1),
      phase:rand(0,Math.PI*2),
      color: tint<0.08 ? '#7de8ff' : (tint<0.14 ? '#ff9ddc' : '#cdd6ff'),
    });
  }
}
function updateStars(dt){
  for(const st of stars){ st.y += st.s*dt; if(st.y>H){ st.y=-2; st.x=rand(0,W); } }
}
function drawStars(){
  ctx.save();
  for(const st of stars){
    const twinkle=0.65+0.35*Math.sin(timeAccum*1.6+st.phase);
    ctx.globalAlpha=st.a*twinkle; ctx.fillStyle=st.color;
    ctx.beginPath(); ctx.arc(st.x,st.y,st.r,0,Math.PI*2); ctx.fill();
  }
  ctx.restore();
}

/* ======================= PLAYER ======================= */
function newPlayer(){
  return { x:W/2, y:H-120, r:26, targetX:W/2, targetY:H-120, hp:statMaxHp(), maxHp:statMaxHp(), invuln:0, dragging:false, trailTimer:0 };
}
function drawPlayer(p, isP2){
  ctx.save();
  ctx.translate(p.x,p.y);
  const skinKey = isP2 ? (p.skin||'classic') : equippedSkin;
  const skin = getSkinDef(skinKey);
  const flameLen = 12+Math.random()*8;
  ctx.fillStyle = 'rgba(255,180,60,'+(0.45+Math.random()*0.3).toFixed(2)+')';
  ctx.beginPath(); ctx.ellipse(0,p.r*0.85+flameLen*0.4,6,flameLen,0,0,Math.PI*2); ctx.fill();
  if(p.invuln>0 && Math.floor(p.invuln*12)%2===0){
    ctx.globalAlpha=0.35;
    ctx.fillStyle = isP2 ? '#3dffb4' : '#28e8ff';
    ctx.beginPath(); ctx.ellipse(0,0,p.r*1.25,p.r*1.05,0,0,Math.PI*2); ctx.fill();
    ctx.globalAlpha=1;
  }
  if(!isP2 && abilityActiveTimer>0 && equippedAbility==='shield'){
    ctx.globalAlpha=0.5+0.2*Math.sin(timeAccum*10);
    ctx.strokeStyle='#ffce45'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(0,0,p.r*1.4,0,Math.PI*2); ctx.stroke();
    ctx.globalAlpha=1;
  }
  if(isP2 && p.shieldActive){
    ctx.globalAlpha=0.5;
    ctx.strokeStyle='#ffce45'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(0,0,p.r*1.4,0,Math.PI*2); ctx.stroke();
    ctx.globalAlpha=1;
  }
  ctx.fillStyle = skin.wing;
  ctx.beginPath(); ctx.ellipse(-p.r*0.55,-p.r*0.9,7,17,-0.35,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(p.r*0.55,-p.r*0.9,7,17,0.35,0,Math.PI*2); ctx.fill();
  ctx.fillStyle = skin.body;
  ctx.beginPath(); ctx.ellipse(0,0,p.r*0.95,p.r*0.78,0,0,Math.PI*2); ctx.fill();
  ctx.fillStyle = isP2 ? '#1a5a8a' : '#8a431a';
  [[-11,-7],[9,-10],[1,7],[-15,5],[13,5],[-3,-2]].forEach(([dx,dy])=>{ ctx.beginPath(); ctx.arc(dx,dy,3,0,Math.PI*2); ctx.fill(); });
  ctx.fillStyle = skin.belly;
  ctx.beginPath(); ctx.ellipse(0,8,p.r*0.5,p.r*0.32,0,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#fff';
  ctx.beginPath(); ctx.arc(-7,-3,5.2,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(7,-3,5.2,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#13182c';
  ctx.beginPath(); ctx.arc(-6,-3,2.5,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(8,-3,2.5,0,Math.PI*2); ctx.fill();
  ctx.fillStyle = skin.belly;
  ctx.beginPath(); ctx.ellipse(0,4,6,4,0,0,Math.PI*2); ctx.fill();
  if(isP2){
    ctx.fillStyle='#3dffb4';
    ctx.font='bold 9px Vazirmatn, sans-serif';
    ctx.textAlign='center';
    ctx.fillText('P2', 0, -p.r-4);
  }
  ctx.restore();
}

/* ======================= INPUT ======================= */
function pointerToTarget(clientX, clientY){
  player.targetX = clamp(clientX, player.r+4, W-player.r-4);
  player.targetY = clamp(clientY-30, H*0.42, H-player.r-12);
}
canvas.addEventListener('pointerdown', e=>{
  if(state==='mini-coinrain'||state==='mini-asteroid'){ miniDragging=true; miniPointerX=e.clientX; return; }
  if(state!=='playing') return; player.dragging=true; pointerToTarget(e.clientX, e.clientY);
});
window.addEventListener('pointermove', e=>{
  if(state==='mini-coinrain'||state==='mini-asteroid'){ if(miniDragging) miniPointerX=e.clientX; return; }
  if(state!=='playing'||!player||!player.dragging) return; pointerToTarget(e.clientX, e.clientY);
});
window.addEventListener('pointerup', ()=>{ miniDragging=false; if(player) player.dragging=false; });
window.addEventListener('pointercancel', ()=>{ miniDragging=false; if(player) player.dragging=false; });

/* ======================= BULLETS / ENEMIES ======================= */
function spawnPlayerBullet(){
  const isCrit = Math.random()<CRIT_CHANCE;
  const dmg = isCrit ? statDamage()*CRIT_MULT : statDamage();
  const b = { x:player.x, y:player.y-player.r*0.7, r:5, speed:640, dmg, crit:isCrit };
  bullets.push(b);
  sfxShoot();
  if(multiMode) sendToPeer({ type:'bullet', x:nx(b.x), y:ny(b.y), dmg:b.dmg });
}
function spawnTrailParticle(x,y,color){
  particles.push({ x:x+rand(-4,4), y:y+rand(2,8), vx:rand(-12,12), vy:rand(10,40), life:0.32, maxLife:0.32, color });
}
function spawnEnemy(){
  const pool = ENEMY_TYPES.filter(t=>t.unlock<=score);
  const type = pool[Math.floor(Math.random()*pool.length)];
  const lvlScale = 1+(level-1)*0.18;
  const e = {
    _id: ++enemyIdCounter,
    type, x:rand(40,W-40), y:-40,
    hp:Math.ceil(type.hp*lvlScale), maxHp:Math.ceil(type.hp*lvlScale),
    speed:type.speed*(1+(level-1)*0.035),
    size:type.size, shootTimer:rand(0.6,1.8),
  };
  enemies.push(e);
}
function spawnEnemyBullet(x,y,speed,vx,vy){
  const b = { x, y, r:5, vx:vx||0, vy:vy||speed };
  enemyBullets.push(b);
  if(multiMode && isHost) sendToPeer({ type:'enemyBullet', x:nx(x), y:ny(y), vx:nx(b.vx), vy:ny(b.vy) });
}
function spawnParticles(x,y,color,count){
  for(let i=0;i<count;i++){
    const ang=rand(0,Math.PI*2), spd=rand(40,180);
    particles.push({ x,y, vx:Math.cos(ang)*spd, vy:Math.sin(ang)*spd, life:rand(0.3,0.7), maxLife:0.7, color });
  }
}
function spawnFloat(x,y,text,color){ floats.push({ x,y, text, life:1.1, color:color||'#ffce45' }); }

/* ======================= BOSS ======================= */
function triggerBossWarning(){
  bossWarnTimer=2.4;
  spawnFloat(W/2,H*0.3,'هشدار! باس در راهه','#ff3da6');
  sfxBossWarning();
}
function spawnBoss(){
  const scale=1+bossesDefeated*0.55;
  boss={
    name:BOSS_NAMES[bossesDefeated%BOSS_NAMES.length],
    x:W/2, y:-80, targetY:110,
    hp:Math.round(160*scale), maxHp:Math.round(160*scale),
    size:95, t:0, shootTimer:1.2,
    reward:280+bossesDefeated*90, coinReward:55+bossesDefeated*18,
  };
  document.getElementById('bossWrap').classList.remove('hidden');
  document.getElementById('bossName').textContent=boss.name;
  triggerShake(10,0.4);
}
function defeatBoss(){
  if(!boss) return;
  score+=boss.reward; coins+=boss.coinReward; runCoins+=boss.coinReward;
  spawnParticles(boss.x,boss.y,'#b14dff',40);
  spawnFloat(boss.x,boss.y-30,'باس شکست خورد! +'+fa(boss.reward),'#ff3da6');
  bossesDefeated++;
  if(storyMode) storyBossesDefeated_run++;
  nextBossScore=score+750+bossesDefeated*120;
  boss=null;
  document.getElementById('bossWrap').classList.add('hidden');
  triggerShake(16,0.5);
  sfxVictory();
}

/* ======================= LEVEL & DIFFICULTY ======================= */
function computeLevel(){ return Math.floor(score/110)+1; }
function computeSpawnInterval(){ return clamp(1150-level*32,260,1150); }

/* ======================= GAME FLOW ======================= */
function resetRun(){
  player=newPlayer();
  bullets=[]; enemyBullets=[]; enemies=[]; particles=[]; floats=[];
  score=0; runCoins=0; spawnTimer=0; shotTimer=0; syncTimer=0; posSyncTimer=0;
  level=1; spawnInterval=computeSpawnInterval();
  boss=null; bossesDefeated=0; nextBossScore=700; bossWarnTimer=0; enemyIdCounter=0;
  player2=null;
  combo=0; comboTimer=0; comboBest=0; shakeTime=0;
  abilityCooldown=0; abilityActiveTimer=0;
  document.getElementById('bossWrap').classList.add('hidden');
  document.getElementById('p2HpWrap').classList.add('hidden');
  document.getElementById('comboBadge').classList.add('hidden');
  document.getElementById('storyHudBadge').classList.add('hidden');
  const abBtn=document.getElementById('abilityBtn');
  if(equippedAbility){
    abBtn.classList.remove('hidden');
    abBtn.textContent = getAbilityDef(equippedAbility).icon;
  } else {
    abBtn.classList.add('hidden');
  }
}
function startGame(isMulti){
  storyMode = false;
  multiMode = !!isMulti;
  resetRun();
  state='playing';
  showScreen(null);
  updateConnBadge(multiMode && conn && conn.open);
}
function pauseGame(){ if(state!=='playing') return; state='paused'; showScreen('pause'); }
function resumeGame(){ state='playing'; showScreen(null); }
function goMenu(){
  state='menu';
  storyMode=false;
  multiMode=false;
  if(conn){ try{ conn.close(); }catch(e){} conn=null; }
  if(peer){ try{ peer.destroy(); }catch(e){} peer=null; }
  if(storyConn){ try{ storyConn.close(); }catch(e){} storyConn=null; }
  if(storyPeer){ try{ storyPeer.destroy(); }catch(e){} storyPeer=null; }
  isHost=false; storyIsHost=false;
  document.getElementById('connBadge').classList.add('hidden');
  document.getElementById('bestScoreVal').textContent=fa(bestScore);
  document.getElementById('coinValMenu').textContent=fa(coins);
  updateStoryMenuDisplay();
  showScreen('menu');
}
function openShop(from){ state='shop'; renderShop(); showScreen('shop'); openShop._from=from; }
function closeShop(){ if(openShop._from==='pause'){state='paused';showScreen('pause');}else{goMenu();} }
function openSettings(){
  document.getElementById('settingsBestVal').textContent=fa(bestScore);
  document.getElementById('settingsCoinVal').textContent=fa(coins);
  state='settings';
  showScreen('settings');
}
function endRun(){
  state='gameover';
  if(score>bestScore) bestScore=score;
  saveGame();
  document.getElementById('finalScoreVal').textContent=fa(score);
  document.getElementById('finalBestVal').textContent=fa(bestScore);
  document.getElementById('finalCoinsVal').textContent=fa(runCoins);
  document.getElementById('bossWrap').classList.add('hidden');
  showScreen('gameover');
  vibrate(120);
  sfxGameOver();
  if(multiMode){
    if(isHost) sendToPeer({ type:'gameover' });
    else sendToPeer({ type:'p2gameover' });
  }
}

/* ======================= SHOP ======================= */
let shopTab = 'upgrades';
function renderShop(){
  document.getElementById('coinValShop').textContent=fa(coins);
  const list=document.getElementById('shopList');
  list.innerHTML='';

  if(shopTab==='upgrades'){
    UPGRADE_DEFS.forEach(def=>{
      const lvl=upgrades[def.key];
      const maxed=lvl>=UPGRADE_MAX;
      const cost=upgradeCost(def.key);
      const card=document.createElement('div');
      card.className='upgrade-card';
      const dots=Array.from({length:UPGRADE_MAX}).map((_,i)=>`<div class="dot ${i<lvl?'filled':''}"></div>`).join('');
      card.innerHTML=`
        <div class="upgrade-info">
          <div class="upgrade-name">${def.icon} ${def.name}</div>
          <div class="upgrade-level">${def.desc}</div>
          <div class="level-dots">${dots}</div>
        </div>
        <button class="buy-btn" ${maxed||coins<cost?'disabled':''}>${maxed?'حداکثر':('خرید · '+fa(cost))}</button>
      `;
      card.querySelector('.buy-btn').addEventListener('click',()=>{
        if(maxed||coins<cost) return;
        coins-=cost; upgrades[def.key]++;
        if(player) player.maxHp=statMaxHp();
        sfxBuy();
        saveGame();
        renderShop();
      });
      list.appendChild(card);
    });
  } else if(shopTab==='skins'){
    SKIN_DEFS.forEach(def=>{
      const owned = ownedSkins.includes(def.key);
      const equipped = equippedSkin===def.key;
      const card=document.createElement('div');
      card.className='skin-card'+(equipped?' equipped':'');
      card.innerHTML=`
        <div class="upgrade-info" style="display:flex; align-items:center; gap:10px; flex-direction:row-reverse;">
          <div class="skin-swatch" style="background:${def.body};"></div>
          <div>
            <div class="upgrade-name">${def.icon} ${def.name}</div>
            <div class="upgrade-level">${equipped?'در حال استفاده':(owned?'خریداری شده':'قیمت: '+fa(def.cost)+' سکه')}</div>
          </div>
        </div>
        <button class="buy-btn" ${equipped?'disabled':(!owned&&coins<def.cost?'disabled':'')}>${equipped?'فعال':(owned?'استفاده':'خرید')}</button>
      `;
      card.querySelector('.buy-btn').addEventListener('click',()=>{
        if(equipped) return;
        if(!owned){
          if(coins<def.cost) return;
          coins-=def.cost; ownedSkins.push(def.key); sfxBuy();
        } else { sfxClick(); }
        equippedSkin = def.key;
        sendToPeer({ type:'profile', skin:equippedSkin, ability:equippedAbility });
        saveGame();
        renderShop();
      });
      list.appendChild(card);
    });
  } else if(shopTab==='abilities'){
    const card0=document.createElement('div');
    card0.className='ability-card'+(!equippedAbility?' equipped':'');
    card0.innerHTML=`
      <div class="upgrade-info">
        <div class="upgrade-name">🚫 بدون ابیلیتی</div>
        <div class="upgrade-level">دکمه ابیلیتی توی بازی نشون داده نمی‌شه</div>
      </div>
      <button class="buy-btn" ${!equippedAbility?'disabled':''}>${!equippedAbility?'فعال':'انتخاب'}</button>
    `;
    card0.querySelector('.buy-btn').addEventListener('click',()=>{
      equippedAbility=null;
      sendToPeer({ type:'profile', skin:equippedSkin, ability:equippedAbility });
      saveGame(); renderShop();
    });
    list.appendChild(card0);
    ABILITY_DEFS.forEach(def=>{
      const owned = ownedAbilities.includes(def.key);
      const equipped = equippedAbility===def.key;
      const card=document.createElement('div');
      card.className='ability-card'+(equipped?' equipped':'');
      card.innerHTML=`
        <div class="upgrade-info">
          <div class="upgrade-name">${def.icon} ${def.name}</div>
          <div class="upgrade-level">${def.desc}</div>
          <div class="upgrade-level">${equipped?'در حال استفاده':(owned?'خریداری شده':'قیمت: '+fa(def.cost)+' سکه')}</div>
        </div>
        <button class="buy-btn" ${equipped?'disabled':(!owned&&coins<def.cost?'disabled':'')}>${equipped?'فعال':(owned?'استفاده':'خرید')}</button>
      `;
      card.querySelector('.buy-btn').addEventListener('click',()=>{
        if(equipped) return;
        if(!owned){
          if(coins<def.cost) return;
          coins-=def.cost; ownedAbilities.push(def.key); sfxBuy();
        } else { sfxClick(); }
        equippedAbility = def.key;
        sendToPeer({ type:'profile', skin:equippedSkin, ability:equippedAbility });
        saveGame();
        renderShop();
      });
      list.appendChild(card);
    });
  }
}

document.querySelectorAll('.tab-btn').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    shopTab = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
    sfxClick();
    renderShop();
  });
});

/* ======================= HUD DOM CACHE ======================= */
const elHud = {
  coinVal: document.getElementById('coinVal'),
  scoreVal: document.getElementById('scoreVal'),
  levelVal: document.getElementById('levelVal'),
  hpBar: document.getElementById('hpBar'),
  bossBar: document.getElementById('bossBar'),
  comboBadge: document.getElementById('comboBadge'),
  comboVal: document.getElementById('comboVal'),
};
let hudLast = { coins:null, score:null, level:null, hpPct:null, bossPct:null, combo:null };

/* ======================= UPDATE ======================= */
function update(dt){
  timeAccum+=dt;
  if(shakeTime>0) shakeTime=Math.max(0,shakeTime-dt);
  updateStars(dt);
  if(state==='mini-coinrain' || state==='mini-asteroid'){ updateMiniGame(dt); return; }
  if(abilityCooldown>0){
    abilityCooldown=Math.max(0,abilityCooldown-dt);
    const abBtn=document.getElementById('abilityBtn');
    if(equippedAbility){
      abBtn.classList.toggle('cooldown', abilityCooldown>0);
      abBtn.title = abilityCooldown>0 ? Math.ceil(abilityCooldown)+'s' : '';
    }
  }
  if(abilityActiveTimer>0) abilityActiveTimer=Math.max(0,abilityActiveTimer-dt);
  if(state!=='playing') return;

  autoSaveTimer+=dt;
  if(autoSaveTimer>=5){ autoSaveTimer=0; saveGame(); }

  if(storyMode && storyGoal && storyGoal.type==='survive') storySurviveTimer+=dt;

  if(bossWarnTimer>0){ bossWarnTimer-=dt; if(bossWarnTimer<=0&&!boss) spawnBoss(); }

  const boostActive = abilityActiveTimer>0 && equippedAbility==='boost';
  const baseRate=statSpeed()*(boostActive?1.6:1);
  const followRate=player.dragging ? baseRate*1.8 : baseRate;
  const followT=1-Math.exp(-followRate*dt);
  player.x += (player.targetX-player.x)*followT;
  player.y += (player.targetY-player.y)*followT;
  if(player.dragging){
    player.trailTimer-=dt;
    if(player.trailTimer<=0){ player.trailTimer=0.035; spawnTrailParticle(player.x,player.y+player.r*0.5,'#ff7a3d'); }
  }
  if(player.invuln>0) player.invuln-=dt;

  shotTimer+=dt*1000;
  if(shotTimer>=statFireRate()*(boostActive?0.55:1)){ shotTimer=0; spawnPlayerBullet(); }

  if(!multiMode || isHost){
    if(!boss&&bossWarnTimer<=0){
      spawnTimer+=dt*1000;
      if(spawnTimer>=spawnInterval&&enemies.length<16){ spawnTimer=0; spawnEnemy(); }
    }
    score+=dt*3;
    if(comboTimer>0){ comboTimer-=dt; if(comboTimer<=0) combo=0; }
    const newLevel=computeLevel();
    if(newLevel>level){ level=newLevel; spawnInterval=computeSpawnInterval(); spawnFloat(player.x,player.y-50,'مرحله '+fa(level),'#28e8ff'); sfxLevelUp(); }
    if(!boss&&bossWarnTimer<=0&&score>=nextBossScore) triggerBossWarning();

    // Check story goal
    if(storyMode && checkStoryGoal()){
      if(multiMode && isHost) sendToPeer({ type:'storyWin' });
      completeStoryLevel();
      return;
    }

    if(multiMode){
      syncTimer+=dt;
      if(syncTimer>=0.05){
        syncTimer=0;
        sendToPeer({
          type:'gameState',
          score, level, coins, runCoins,
          enemies: enemies.map(e=>({ _id:e._id, typeKey:e.type.key, x:nx(e.x), y:ny(e.y), hp:e.hp, maxHp:e.maxHp, speed:e.speed, size:e.size })),
          boss: boss ? { name:boss.name, x:nx(boss.x), y:ny(boss.y), hp:boss.hp, maxHp:boss.maxHp, size:boss.size, t:boss.t } : null,
        });
      }
    }
  }

  if(multiMode){
    posSyncTimer+=dt;
    if(posSyncTimer>=0.05){
      posSyncTimer=0;
      sendToPeer({ type:'pos', x:nx(player.x), y:ny(player.y), hp:player.hp, maxHp:player.maxHp, invuln:player.invuln });
    }
  }

  for(let i=bullets.length-1;i>=0;i--){
    const b=bullets[i];
    b.y-=b.speed*dt;
    if(b.y<-20){ bullets.splice(i,1); continue; }
    let hit=false;
    for(let j=enemies.length-1;j>=0;j--){
      const e=enemies[j];
      if(dist(b.x,b.y,e.x,e.y)<b.r+e.size*0.5){
        if(!multiMode||isHost){
          e.hp-=b.dmg;
          hit=true;
          if(b.crit) spawnParticles(b.x,b.y,'#ffce45',6);
          if(e.hp<=0){
            registerKillCombo();
            const pts=Math.round(e.type.points*comboMultiplier());
            score+=pts; coins+=e.type.coin; runCoins+=e.type.coin;
            spawnParticles(e.x,e.y,e.type.color,16);
            const label=(b.crit?'💥 کریتیکال +':'+')+fa(pts)+(combo>=3?' ×'+fa(combo):'');
            spawnFloat(e.x,e.y,label, combo>=6?'#ffce45':(b.crit?'#ff7a3d':undefined));
            enemies.splice(j,1); sfxKill();
          }
          else sfxHit();
        } else {
          sendToPeer({ type:'enemyHit', id:e._id, dmg:b.dmg, targetBoss:false });
          hit=true;
        }
        break;
      }
    }
    if(!hit&&boss&&dist(b.x,b.y,boss.x,boss.y)<b.r+boss.size*0.45){
      if(!multiMode||isHost){
        boss.hp-=b.dmg; hit=true; spawnParticles(b.x,b.y,'#b14dff',6);
        if(b.crit) spawnParticles(b.x,b.y,'#ffce45',5);
        if(boss.hp<=0) defeatBoss(); else sfxHit();
      } else {
        sendToPeer({ type:'enemyHit', id:-1, dmg:b.dmg, targetBoss:true, bx:nx(b.x), by:ny(b.y) });
        hit=true;
      }
    }
    if(hit) bullets.splice(i,1);
  }

  for(let i=enemyBullets.length-1;i>=0;i--){
    const b=enemyBullets[i];
    b.x+=b.vx*dt; b.y+=b.vy*dt;
    if(b.y>H+20||b.x<-20||b.x>W+20){ enemyBullets.splice(i,1); continue; }
    if(player.invuln<=0&&dist(b.x,b.y,player.x,player.y)<b.r+player.r*0.75){
      enemyBullets.splice(i,1); damagePlayer(12);
    }
  }

  if(!multiMode||isHost){
    for(let i=enemies.length-1;i>=0;i--){
      const e=enemies[i];
      e.y+=e.speed*dt;
      if(e.type.shoot){ e.shootTimer-=dt; if(e.shootTimer<=0){ e.shootTimer=rand(1.1,2.0); spawnEnemyBullet(e.x,e.y+e.size*0.3, e.type.bulletSpeed,0,e.type.bulletSpeed); } }
      if(e.y>H+50){ enemies.splice(i,1); continue; }
      if(player.invuln<=0&&dist(e.x,e.y,player.x,player.y)<player.r*0.85+e.size*0.45){
        damagePlayer(16); spawnParticles(e.x,e.y,e.type.color,14); enemies.splice(i,1); continue;
      }
      if(multiMode&&player2&&player2.invuln<=0&&dist(e.x,e.y,player2.x,player2.y)<26*0.85+e.size*0.45){
        spawnParticles(e.x,e.y,e.type.color,8);
      }
    }

    if(boss){
      boss.t+=dt;
      if(boss.y<boss.targetY) boss.y+=90*dt;
      else {
        boss.x=W/2+Math.sin(boss.t*0.6)*(W*0.32);
        boss.shootTimer-=dt;
        if(boss.shootTimer<=0){
          boss.shootTimer=1.3;
          [-0.32,0,0.32].forEach(off=>{
            const b = { x:boss.x, y:boss.y+30, r:6, vx:Math.sin(off)*220, vy:Math.cos(off)*220 };
            enemyBullets.push(b);
            if(multiMode) sendToPeer({ type:'enemyBullet', x:nx(b.x), y:ny(b.y), vx:nx(b.vx), vy:ny(b.vy) });
          });
        }
      }
      if(player.invuln<=0&&dist(boss.x,boss.y,player.x,player.y)<player.r*0.8+boss.size*0.4) damagePlayer(22);
    }
  } else {
    for(const e of enemies){
      if(player.invuln<=0&&dist(e.x,e.y,player.x,player.y)<player.r*0.85+e.size*0.45){
        damagePlayer(16); spawnParticles(e.x,e.y,e.type.color,14); break;
      }
    }
    if(boss&&player.invuln<=0&&dist(boss.x,boss.y,player.x,player.y)<player.r*0.8+boss.size*0.4) damagePlayer(22);
  }

  for(let i=particles.length-1;i>=0;i--){ const p=particles[i]; p.x+=p.vx*dt; p.y+=p.vy*dt; p.life-=dt; if(p.life<=0) particles.splice(i,1); }
  for(let i=floats.length-1;i>=0;i--){ const f=floats[i]; f.y-=30*dt; f.life-=dt; if(f.life<=0) floats.splice(i,1); }

  if(!multiMode||isHost){
    if(hudLast.coins!==coins){ hudLast.coins=coins; elHud.coinVal.textContent=fa(coins); }
    const flooredScore=Math.floor(score);
    if(hudLast.score!==flooredScore){ hudLast.score=flooredScore; elHud.scoreVal.textContent=fa(flooredScore); }
    if(hudLast.level!==level){ hudLast.level=level; elHud.levelVal.textContent=fa(level); }
    if(hudLast.combo!==combo){
      hudLast.combo=combo;
      if(combo>=2){ elHud.comboBadge.classList.remove('hidden'); elHud.comboVal.textContent=fa(combo); }
      else { elHud.comboBadge.classList.add('hidden'); }
    }
  }
  const hpPct=clamp(player.hp/player.maxHp*100,0,100);
  if(hudLast.hpPct!==hpPct){ hudLast.hpPct=hpPct; elHud.hpBar.style.width=hpPct+'%'; }
  if(boss){
    const bossPct=clamp(boss.hp/boss.maxHp*100,0,100);
    if(hudLast.bossPct!==bossPct){ hudLast.bossPct=bossPct; elHud.bossBar.style.width=bossPct+'%'; }
  }
}

function damagePlayer(amount){
  if(abilityActiveTimer>0 && equippedAbility==='shield') return;
  player.hp-=amount; player.invuln=0.7; vibrate(40); sfxPlayerHit();
  triggerShake(7,0.18);
  breakCombo();
  if(player.hp<=0){ player.hp=0; spawnParticles(player.x,player.y,'#ff7a3d',26); triggerShake(20,0.55); endRun(); }
}

/* ======================= ABILITIES ======================= */
function activateAbility(){
  if(!equippedAbility || abilityCooldown>0 || state!=='playing') return;
  const def = getAbilityDef(equippedAbility);
  abilityCooldown = def.cooldown;
  sfxBuy();
  if(equippedAbility==='shield'){
    abilityActiveTimer = 3;
    spawnFloat(player.x, player.y-50, '🛡️ سپر فعال شد', '#ffce45');
  } else if(equippedAbility==='boost'){
    abilityActiveTimer = 5;
    spawnFloat(player.x, player.y-50, '🚀 شتاب فعال شد', '#28e8ff');
  } else if(equippedAbility==='nova'){
    spawnParticles(player.x, player.y, '#b14dff', 30);
    triggerShake(14,0.4);
    if(!multiMode || isHost){
      for(let i=enemies.length-1;i>=0;i--){
        const e=enemies[i];
        if(dist(e.x,e.y,player.x,player.y)<220){
          score+=Math.round(e.type.points*0.6); coins+=e.type.coin; runCoins+=e.type.coin;
          spawnParticles(e.x,e.y,e.type.color,10);
          enemies.splice(i,1);
        }
      }
    } else {
      // Guest: don't mutate local state directly, since it's authoritative
      // only on the host and would just get overwritten by the next
      // gameState sync. Instead ask the host to apply the kill so it
      // actually counts and persists.
      for(let i=enemies.length-1;i>=0;i--){
        const e=enemies[i];
        if(dist(e.x,e.y,player.x,player.y)<220){
          spawnParticles(e.x,e.y,e.type.color,10);
          sendToPeer({ type:'enemyHit', id:e._id, dmg:9999, targetBoss:false });
        }
      }
    }
    spawnFloat(player.x, player.y-50, '💥 انرژی نوا!', '#b14dff');
  }
  if(multiMode) sendToPeer({ type:'abilityUse', ability:equippedAbility });
}
document.getElementById('abilityBtn').addEventListener('click', activateAbility);

/* ======================= DRAW ======================= */
function drawEnemy(e){
  ctx.save(); ctx.translate(e.x,e.y);
  ctx.fillStyle=e.type.color;
  ctx.beginPath(); ctx.arc(0,0,e.size*0.5,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='rgba(0,0,0,.35)'; ctx.beginPath(); ctx.arc(0,e.size*0.12,e.size*0.5,0,Math.PI,false); ctx.fill();
  ctx.fillStyle='#0d0f1c'; ctx.beginPath(); ctx.arc(0,-2,e.size*0.16,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(-e.size*0.06,-4,e.size*0.05,0,Math.PI*2); ctx.fill();
  if(e.maxHp>1){
    const w=e.size*0.9;
    ctx.fillStyle='rgba(0,0,0,.4)'; ctx.fillRect(-w/2,-e.size*0.7,w,4);
    ctx.fillStyle='#ff4d6d'; ctx.fillRect(-w/2,-e.size*0.7,w*clamp(e.hp/e.maxHp,0,1),4);
  }
  ctx.restore();
}
function drawBoss(b){
  ctx.save(); ctx.translate(b.x,b.y);
  ctx.fillStyle='#2a1640'; ctx.beginPath(); ctx.arc(0,0,b.size*0.5,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#b14dff'; ctx.beginPath(); ctx.arc(0,0,b.size*0.36,0,Math.PI*2); ctx.fill();
  [-1,1].forEach(side=>{
    ctx.fillStyle='#ff3da6'; ctx.beginPath(); ctx.arc(side*b.size*0.22,-4,8,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#1a0a26'; ctx.beginPath(); ctx.arc(side*b.size*0.22,-4,3.5,0,Math.PI*2); ctx.fill();
  });
  ctx.fillStyle='#4a2766'; ctx.fillRect(-10,b.size*0.32,20,16);
  ctx.restore();
}
function drawBullets(){
  ctx.save();
  ctx.fillStyle='#28e8ff';
  for(const b of bullets){ if(!b.fromP2){ ctx.beginPath(); ctx.ellipse(b.x,b.y,b.r*0.7,b.r*1.4,0,0,Math.PI*2); ctx.fill(); } }
  ctx.fillStyle='#3dffb4';
  for(const b of bullets){ if(b.fromP2){ ctx.beginPath(); ctx.ellipse(b.x,b.y,b.r*0.7,b.r*1.4,0,0,Math.PI*2); ctx.fill(); } }
  ctx.fillStyle='#ff3da6';
  for(const b of enemyBullets){ ctx.beginPath(); ctx.arc(b.x,b.y,b.r,0,Math.PI*2); ctx.fill(); }
  ctx.restore();
}
function drawParticles(){
  ctx.save();
  for(const p of particles){ ctx.globalAlpha=clamp(p.life/p.maxLife,0,1); ctx.fillStyle=p.color; ctx.beginPath(); ctx.arc(p.x,p.y,3,0,Math.PI*2); ctx.fill(); }
  ctx.globalAlpha=1; ctx.restore();
}
function drawFloats(){
  ctx.save(); ctx.textAlign='center'; ctx.font='bold 15px Vazirmatn, sans-serif';
  for(const f of floats){ ctx.globalAlpha=clamp(f.life,0,1); ctx.fillStyle=f.color; ctx.fillText(f.text,f.x,f.y); }
  ctx.globalAlpha=1; ctx.restore();
}
function drawLowHpVignette(){
  if(!player) return;
  const pct=player.hp/player.maxHp;
  if(pct>=0.3) return;
  const pulse=0.4+0.3*Math.sin(timeAccum*5);
  const intensity=(0.3-pct)/0.3;
  ctx.save();
  const grad=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*0.32,W/2,H/2,Math.max(W,H)*0.78);
  grad.addColorStop(0,'rgba(255,30,30,0)');
  grad.addColorStop(1,'rgba(255,20,20,'+(pulse*intensity*0.55).toFixed(3)+')');
  ctx.fillStyle=grad; ctx.fillRect(0,0,W,H);
  ctx.restore();
}
function draw(){
  ctx.clearRect(0,0,W,H);
  drawStars();
  if(state==='mini-coinrain' || state==='mini-asteroid'){ drawMiniGame(); return; }
  if(state==='playing'||state==='paused'){
    ctx.save();
    if(shakeTime>0){
      const k=shakeTime/shakeDur;
      ctx.translate((Math.random()*2-1)*shakeMag*k, (Math.random()*2-1)*shakeMag*k);
    }
    drawParticles();
    for(const e of enemies) drawEnemy(e);
    if(boss) drawBoss(boss);
    drawBullets();
    if(player2) drawPlayer(player2, true);
    if(player) drawPlayer(player, false);
    drawFloats();
    ctx.restore();
    drawLowHpVignette();
  }
}

/* ======================= MAIN LOOP ======================= */
function loop(ts){
  if(!lastTime) lastTime=ts;
  let dt=(ts-lastTime)/1000;
  lastTime=ts;
  dt=Math.min(dt,0.05);
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

/* ======================= LOADING ======================= */
const loadTips=['بارگذاری سفینه...','چیدن ستاره‌ها...','تیز کردن چنگال‌ها...','روشن کردن موتور جت...','آماده‌سازی موجودات فضایی...','برقراری ارتباط فضایی...'];
function runLoading(){
  let p=0;
  const bar=document.getElementById('loadBar');
  const tip=document.getElementById('loadTip');
  loadGame(); // Load saved data
  const timer=setInterval(()=>{
    p+=rand(6,16);
    if(p>=100){ p=100; bar.style.width='100%'; clearInterval(timer); setTimeout(()=>{ goMenu(); checkAutoJoin(); },250); return; }
    bar.style.width=p+'%';
    tip.textContent=loadTips[Math.floor(p/100*loadTips.length)]||loadTips[0];
  },180);
}

function checkAutoJoin(){
  const params = new URLSearchParams(window.location.search);
  const joinCode = params.get('join');
  if(joinCode && /^\d{6}$/.test(joinCode)){
    autoJoinFromLink(joinCode);
    return;
  }
  const storyJoin = params.get('storyjoin');
  if(storyJoin && /^\d{6}$/.test(storyJoin)){
    const ch = parseInt(params.get('ch')) || storyProgress.chapter;
    const lv = parseInt(params.get('lv')) || storyProgress.level;
    storyProgress.chapter = ch;
    storyProgress.level = lv;
    openStoryScreen();
    setTimeout(()=>{
      state = 'storyMulti';
      showScreen('storyMulti');
      document.getElementById('storyCreateSection').classList.add('hidden');
      document.getElementById('storyJoinCodeInput').value = storyJoin;
      setStoryStatus('در حال وصل شدن به دوستت...', '');
      joinStoryRoom();
    }, 400);
    return;
  }
  const miniJoin = params.get('minijoin');
  if(miniJoin && /^\d{6}$/.test(miniJoin)){
    const validKeys=['coinrain','asteroid','tictactoe','rps','uno','whack','candy','pong','shooting','snake','minesweeper'];
    const key = validKeys.includes(params.get('minigame')) ? params.get('minigame') : 'coinrain';
    miniGameKey = key;
    miniOnline = true;
    openMiniMenu();
    setTimeout(()=>{
      state='miniRoom';
      showScreen('miniRoom');
      document.getElementById('miniRoomTitle').textContent = 'اتاق آنلاین: ' + miniGameLabel(key);
      document.getElementById('miniCreateSection').classList.add('hidden');
      document.getElementById('miniCodeText').textContent='...';
      document.getElementById('miniJoinCodeInput').value = miniJoin;
      document.getElementById('miniStatusMsg').textContent='در حال وصل شدن به دوستت...';
      document.getElementById('miniStatusMsg').className='';
      joinMiniRoom();
    }, 400);
  }
}

/* ======================= MINI GAMES ======================= */
let miniDragging=false, miniPointerX=W/2;
let miniGameKey=null, miniOnline=false, miniIsHost=false;
let miniPeer=null, miniConn=null, miniMyRoomId=null;
let mg = null; // active mini-game runtime state
let miniOppScore = 0, miniOppFinished=false, miniSelfFinished=false, miniScoreSyncTimer=0;

function openMiniMenu(){
  document.getElementById('mini1Best').textContent = fa(miniHighScores.coinrain);
  document.getElementById('mini2Best').textContent = fa(miniHighScores.asteroid);
  document.getElementById('mini3Best').textContent = fa(miniHighScores.tictactoe||0);
  document.getElementById('mini4Best').textContent = fa(miniHighScores.uno||0);
  document.getElementById('mini5Best').textContent = fa(miniHighScores.rps||0);
  document.getElementById('mini6Best').textContent = fa(miniHighScores.whack||0);
  document.getElementById('mini7Best').textContent = fa(miniHighScores.candy||0);
  document.getElementById('mini8Best').textContent = fa(miniHighScores.pong||0);
  document.getElementById('mini9Best').textContent = fa(miniHighScores.shooting||0);
  document.getElementById('mini10Best').textContent = fa(miniHighScores.snake||0);
  document.getElementById('mini11Best').textContent = fa(miniHighScores.minesweeper||0);
  state='miniMenu';
  showScreen('miniMenu');
}

function miniGameLabel(key){
  const labels = {
    coinrain:'🪙 سکه‌باران', asteroid:'☄️ فرار از سیارک',
    tictactoe:'⭕ بازی دوز', uno:'🃏 اونو', rps:'✂️ سنگ کاغذ قیچی',
    whack:'🔨 بزن رو خرپلنگ', candy:'🍬 کندی کراش',
    pong:'🏓 پینگ پونگ', shooting:'🎯 تیراندازی', snake:'🐍 مار', minesweeper:'💣 بمب‌چین'
  };
  return labels[key] || key;
}

document.querySelectorAll('#miniMenuScreen [data-game]').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    sfxClick();
    const key = btn.dataset.game, mode = btn.dataset.mode;
    miniGameKey = key;
    if(mode==='solo'){ miniOnline=false; startMiniGame(key); }
    else { miniOnline=true; openMiniRoomScreen(key); }
  });
});
document.getElementById('miniMenuBtn').addEventListener('click', ()=>{ sfxClick(); openMiniMenu(); });
document.getElementById('miniMenuBackBtn').addEventListener('click', ()=>{ sfxClick(); goMenu(); });

/* ---- Online room (mirrors main multiplayer room flow, prefix kpm-) ---- */
async function openMiniRoomScreen(key){
  state='miniRoom';
  showScreen('miniRoom');
  document.getElementById('miniRoomTitle').textContent = 'اتاق آنلاین: ' + miniGameLabel(key);
  document.getElementById('miniCreateSection').classList.remove('hidden');
  document.getElementById('miniCodeText').textContent='...';
  document.getElementById('miniCopyLinkBtn').disabled=true;
  document.getElementById('miniJoinBtn').disabled=true;
  document.getElementById('miniStatusMsg').textContent='در حال اتصال به سرور...';
  document.getElementById('miniStatusMsg').className='';
  if(miniConn){ try{ miniConn.close(); }catch(e){} miniConn=null; }
  if(miniPeer){ try{ miniPeer.destroy(); }catch(e){} miniPeer=null; }
  miniIsHost=false;
  try{
    const code=generateRoomCode();
    const result=await initPeer('kpm-'+code);
    miniPeer=result.peer; miniMyRoomId=code;
    document.getElementById('miniCodeText').textContent=code;
    document.getElementById('miniCopyLinkBtn').disabled=false;
    document.getElementById('miniJoinBtn').disabled=false;
    document.getElementById('miniStatusMsg').textContent='آماده! کد رو برای دوستت بفرست 📋';
    document.getElementById('miniStatusMsg').className='ok';
    miniPeer.on('connection', c=>{
      miniConn=c; miniIsHost=true;
      setupMiniConnection();
      document.getElementById('miniStatusMsg').textContent='دوستت وصل شد! وارد لابی شدی...';
      document.getElementById('miniStatusMsg').className='ok';
      setTimeout(()=>{ openLobby('mini', true, {miniKey:miniGameKey, title:'لابی: '+miniGameLabel(miniGameKey)}); }, 300);
    });
    miniPeer.on('error', (err)=>{
      if(state!=='miniRoom') return;
      document.getElementById('miniStatusMsg').textContent='اتصال به سرور قطع شد: ' + (err&&err.type?err.type:'خطا');
      document.getElementById('miniStatusMsg').className='err';
      document.getElementById('miniCopyLinkBtn').disabled=true;
    });
  }catch(e){
    document.getElementById('miniStatusMsg').textContent='خطا در اتصال';
    document.getElementById('miniStatusMsg').className='err';
  }
}
async function joinMiniRoom(){
  const code=document.getElementById('miniJoinCodeInput').value.trim();
  if(!/^\d{6}$/.test(code)){ document.getElementById('miniStatusMsg').textContent='کد ۶ رقمی وارد کن'; document.getElementById('miniStatusMsg').className='err'; return; }
  document.getElementById('miniStatusMsg').textContent='در حال وصل شدن...'; document.getElementById('miniStatusMsg').className='';
  document.getElementById('miniJoinBtn').disabled=true;
  try{
    if(!miniPeer){ const result=await initPeer('kpm-guest-'+Date.now()); miniPeer=result.peer; }
    miniConn=miniPeer.connect('kpm-'+code,{reliable:true});
    miniIsHost=false;
    let settled=false;
    miniConn.on('open', ()=>{
      if(settled) return; settled=true;
      setupMiniConnection();
      document.getElementById('miniStatusMsg').textContent='وصل شدی! وارد لابی شدی...'; document.getElementById('miniStatusMsg').className='ok';
      openLobby('mini', false, {miniKey:miniGameKey, title:'لابی: '+miniGameLabel(miniGameKey)});
    });
    miniConn.on('error', ()=>{
      if(settled) return; settled=true;
      document.getElementById('miniStatusMsg').textContent='اتصال ناموفق بود'; document.getElementById('miniStatusMsg').className='err'; document.getElementById('miniJoinBtn').disabled=false;
    });
    miniPeer.on('error', (err)=>{
      if(settled || state!=='miniRoom') return;
      if(err && (err.type==='peer-unavailable' || err.type==='network' || err.type==='server-error')){
        settled=true;
        document.getElementById('miniStatusMsg').textContent='پیدا نشد. کد رو چک کن یا دوباره امتحان کن'; document.getElementById('miniStatusMsg').className='err';
        document.getElementById('miniJoinBtn').disabled=false;
      }
    });
    setTimeout(()=>{ if(!settled && !miniConn.open){ settled=true; document.getElementById('miniStatusMsg').textContent='پیدا نشد. کد رو چک کن'; document.getElementById('miniStatusMsg').className='err'; document.getElementById('miniJoinBtn').disabled=false; } }, 15000);
  }catch(e){
    document.getElementById('miniStatusMsg').textContent='خطا'; document.getElementById('miniStatusMsg').className='err';
    document.getElementById('miniJoinBtn').disabled=false;
  }
}
function setupMiniConnection(){
  miniConn.on('data', data=>{
    if(data.type==='lobbyMsg'){ lobbyHandleIncoming(data); }
    else if(data.type==='miniScore'){ miniOppScore=data.score; }
    else if(data.type==='miniEnd'){ miniOppScore=data.score; miniOppFinished=true; checkMiniFinish(); }
    else if(data.type==='miniRestart'){ startMiniGame(miniGameKey); }
  });
  miniConn.on('close', ()=>{
    if(state==='miniRoom') { document.getElementById('miniStatusMsg').textContent='دوستت قطع شد'; document.getElementById('miniStatusMsg').className='err'; }
  });
  sendMini({ type:'profile', skin:equippedSkin, ability:equippedAbility });
}
function sendMini(data){ if(miniConn && miniConn.open){ try{ miniConn.send(data); }catch(e){} } }
document.getElementById('miniJoinBtn').addEventListener('click', joinMiniRoom);
document.getElementById('miniCopyLinkBtn').addEventListener('click', ()=>{
  if(!miniMyRoomId) return;
  const link=window.location.origin+window.location.pathname+'?minijoin='+miniMyRoomId+'&minigame='+miniGameKey;
  copyToClipboard(link, ()=>{});
});
document.getElementById('miniRoomBackBtn').addEventListener('click', ()=>{
  sfxClick();
  if(miniPeer){ try{ miniPeer.destroy(); }catch(e){} miniPeer=null; miniConn=null; }
  openMiniMenu();
});

/* ---- Core mini-game runner ---- */
function startMiniGame(key){
  miniGameKey=key;
  miniOppScore=0; miniOppFinished=false; miniSelfFinished=false; miniScoreSyncTimer=0;
  miniPointerX=W/2; miniDragging=false;
  document.getElementById('connBadge').classList.toggle('hidden', !miniOnline);
  if(miniOnline){ document.getElementById('connLabel').textContent='دونفره آنلاین 🟢'; document.getElementById('connDot').className='online'; }
  // Close all new overlays first
  ['tttOverlay','rpsOverlay','unoOverlay','whackOverlay','candyOverlay','pongOverlay','shootingOverlay','snakeOverlay','mswOverlay'].forEach(id=>{
    const el=document.getElementById(id); if(el) el.classList.add('hidden');
  });
  if(key==='coinrain'){
    mg={ duration:40, t:0, basketX:W/2, basketY:H-90, items:[], spawnT:0, score:0, lives:3 };
    state='mini-coinrain';
    showScreen(null); hud.classList.add('hidden');
  } else if(key==='asteroid'){
    mg={ t:0, shipX:W/2, shipY:H*0.78, rocks:[], spawnT:0, speed:260, score:0, dead:false };
    state='mini-asteroid';
    showScreen(null); hud.classList.add('hidden');
  } else if(key==='tictactoe'){
    showScreen(null); // hide all screens, show only overlay
    startTicTacToe();
  } else if(key==='uno'){
    showScreen(null);
    startUno();
  } else if(key==='rps'){
    showScreen(null);
    startRPS();
  } else if(key==='whack'){
    showScreen(null);
    startWhack();
  } else if(key==='candy'){
    showScreen(null);
    startCandy();
  } else if(key==='pong'){
    showScreen(null);
    startPong();
  } else if(key==='shooting'){
    showScreen(null);
    startShooting();
  } else if(key==='snake'){
    showScreen(null);
    startSnake();
  } else if(key==='minesweeper'){
    showScreen(null);
    startMinesweeper();
  }
}
function endMiniGame(finalScore){
  if(miniSelfFinished) return; // guard against being triggered twice
  miniSelfFinished=true;
  mg.score=finalScore;
  if(finalScore>miniHighScores[miniGameKey]){ miniHighScores[miniGameKey]=finalScore; saveGame(); }
  if(miniOnline) sendMini({ type:'miniEnd', score:finalScore });
  // Always leave the running mini-game state right away. Previously, in
  // online mode, the code stayed in 'mini-coinrain'/'mini-asteroid' while
  // waiting for the friend to finish too — gameplay kept ticking in the
  // background (lives could keep dropping below zero) with no menu/way out.
  showMiniResult();
}
function checkMiniFinish(){
  // Called when the opponent's result arrives. If we're already showing
  // the result screen, just refresh it with the now-known opponent score.
  if(state==='miniResult') showMiniResult();
}
function showMiniResult(){
  document.getElementById('miniResultTitle').textContent = miniGameLabel(miniGameKey)+' - تمام شد';
  document.getElementById('miniMyScore').textContent = fa(mg.score);
  const oppPill=document.getElementById('miniOppPill');
  if(miniOnline){
    document.getElementById('connBadge').classList.remove('hidden');
    oppPill.classList.remove('hidden');
    if(miniOppFinished){
      document.getElementById('connBadge').classList.add('hidden');
      document.getElementById('miniOppScore').textContent = fa(miniOppScore);
      document.getElementById('miniResultEmoji').textContent = mg.score>=miniOppScore ? '🏆' : '🥈';
    } else {
      document.getElementById('connLabel').textContent='منتظر دوستت...';
      document.getElementById('miniOppScore').textContent = '...';
      document.getElementById('miniResultEmoji').textContent = '⏳';
    }
  } else {
    document.getElementById('connBadge').classList.add('hidden');
    oppPill.classList.add('hidden');
    document.getElementById('miniResultEmoji').textContent = '🏆';
  }
  state='miniResult';
  showScreen('miniResult');
}
document.getElementById('miniRetryBtn').addEventListener('click', ()=>{
  sfxClick();
  if(miniOnline) sendMini({ type:'miniRestart' });
  startMiniGame(miniGameKey);
});
document.getElementById('miniResultMenuBtn').addEventListener('click', ()=>{
  sfxClick();
  if(miniPeer){ try{ miniPeer.destroy(); }catch(e){} miniPeer=null; miniConn=null; }
  goMenu();
});

function updateMiniGame(dt){
  if(miniOnline){
    miniScoreSyncTimer+=dt;
    if(miniScoreSyncTimer>=0.3 && mg){ miniScoreSyncTimer=0; sendMini({ type:'miniScore', score:Math.round(mg.score) }); }
  }
  if(state==='mini-coinrain') updateCoinRain(dt);
  else updateAsteroidDodge(dt);
}
function drawMiniGame(){
  if(state==='mini-coinrain') drawCoinRain();
  else drawAsteroidDodge();
}

/* ---- Mini-game 1: Coin Rain ---- */
function updateCoinRain(dt){
  if(miniDragging) mg.basketX = clamp(miniPointerX, 30, W-30);
  mg.t+=dt;
  mg.spawnT+=dt*1000;
  const spawnEvery = clamp(650 - mg.t*6, 220, 650);
  if(mg.spawnT>=spawnEvery){
    mg.spawnT=0;
    const isBomb = Math.random()<0.22;
    mg.items.push({ x:rand(30,W-30), y:-20, vy:rand(140,210)+mg.t*1.5, bomb:isBomb, r:isBomb?14:12 });
  }
  for(let i=mg.items.length-1;i>=0;i--){
    const it=mg.items[i];
    it.y+=it.vy*dt;
    if(dist(it.x,it.y,mg.basketX,mg.basketY)<it.r+24){
      if(it.bomb){ mg.lives--; triggerShake(8,0.2); vibrate(40); sfxPlayerHit(); if(mg.lives<=0){ endMiniGame(Math.round(mg.score)); return; } }
      else { mg.score+=10; sfxKill(); spawnFloat(it.x,it.y,'+۱۰','#ffce45'); }
      mg.items.splice(i,1); continue;
    }
    if(it.y>H+30) mg.items.splice(i,1);
  }
  if(mg.t>=mg.duration){ endMiniGame(Math.round(mg.score)); }
}
function drawCoinRain(){
  ctx.save();
  ctx.fillStyle='#fff'; ctx.font='bold 16px Vazirmatn, sans-serif'; ctx.textAlign='center';
  ctx.fillText('⏱ '+fa(Math.max(0,mg.duration-mg.t))+'  |  ⭐ '+fa(mg.score)+'  |  ❤️ '+fa(mg.lives), W/2, 50);
  if(miniOnline) ctx.fillText('دوستت: '+fa(miniOppScore), W/2, 76);
  for(const it of mg.items){
    ctx.font='22px sans-serif';
    ctx.fillText(it.bomb?'💣':'🪙', it.x, it.y);
  }
  ctx.font='34px sans-serif';
  ctx.fillText('🧺', mg.basketX, mg.basketY);
  drawFloats();
  ctx.restore();
}

/* ---- Mini-game 2: Asteroid Dodge ---- */
function updateAsteroidDodge(dt){
  if(miniDragging) mg.shipX = clamp(miniPointerX, 26, W-26);
  mg.t+=dt;
  mg.speed = 260+mg.t*16;
  mg.spawnT+=dt*1000;
  const spawnEvery = clamp(620-mg.t*10, 200, 620);
  if(mg.spawnT>=spawnEvery){
    mg.spawnT=0;
    mg.rocks.push({ x:rand(30,W-30), y:-30, size:rand(26,46) });
  }
  for(let i=mg.rocks.length-1;i>=0;i--){
    const r=mg.rocks[i];
    r.y+=mg.speed*dt;
    if(dist(r.x,r.y,mg.shipX,mg.shipY)<r.size*0.5+18){ endMiniGame(Math.round(mg.score)); return; }
    if(r.y>H+40) mg.rocks.splice(i,1);
  }
  mg.score+=dt*20;
}
function drawAsteroidDodge(){
  ctx.save();
  ctx.fillStyle='#fff'; ctx.font='bold 16px Vazirmatn, sans-serif'; ctx.textAlign='center';
  ctx.fillText('⭐ '+fa(Math.round(mg.score)), W/2, 50);
  if(miniOnline) ctx.fillText('دوستت: '+fa(Math.round(miniOppScore)), W/2, 76);
  for(const r of mg.rocks){ ctx.font=Math.round(r.size)+'px sans-serif'; ctx.fillText('☄️', r.x, r.y); }
  ctx.save(); ctx.translate(mg.shipX, mg.shipY); ctx.font='34px sans-serif'; ctx.fillText('🐆', 0, 0); ctx.restore();
  ctx.restore();
}

/* ======================= EVENTS ======================= */
document.getElementById('startBtn').addEventListener('click', ()=>startGame(false));
document.getElementById('multiBtn').addEventListener('click', openMultiScreen);
document.getElementById('shopBtnMenu').addEventListener('click', ()=>openShop('menu'));
document.getElementById('shopBackBtn').addEventListener('click', ()=>{ saveGame(); closeShop(); });
document.getElementById('settingsBtnMenu').addEventListener('click', ()=>{ sfxClick(); openSettings(); });
document.getElementById('settingsBackBtn').addEventListener('click', ()=>{ sfxClick(); goMenu(); });
document.getElementById('resetProgressBtn').addEventListener('click', ()=>{
  sfxClick();
  const sure = confirm('مطمئنی می‌خوای همه پیشرفتت (سکه، رکورد، ارتقاها، اسکین‌ها، ابیلیتی‌ها و پیشرفت داستان) پاک بشه؟ این کار برگشت‌پذیر نیست.');
  if(!sure) return;
  resetProgress();
  openSettings();
  alert('پیشرفت بازی پاک شد.');
});
document.getElementById('pauseBtn').addEventListener('click', pauseGame);
document.getElementById('resumeBtn').addEventListener('click', resumeGame);
document.getElementById('shopBtnPause').addEventListener('click', ()=>openShop('pause'));
document.getElementById('restartBtnPause').addEventListener('click', ()=>{
  if(storyMode) showStoryCutscene(()=>startStoryGame(multiMode));
  else startGame(multiMode);
});
document.getElementById('menuBtnPause').addEventListener('click', goMenu);
document.getElementById('retryBtn').addEventListener('click', ()=>{
  if(storyMode) showStoryCutscene(()=>startStoryGame(multiMode));
  else startGame(multiMode);
});
document.getElementById('shopBtnOver').addEventListener('click', ()=>openShop('menu'));
document.getElementById('menuBtnOver').addEventListener('click', goMenu);
document.getElementById('joinBtn').addEventListener('click', joinRoom);
document.getElementById('copyLinkBtn').addEventListener('click', copyRoomLink);
document.getElementById('waitForGuestBtn').addEventListener('click', ()=>{ sfxClick(); copyRoomCode(); });
document.getElementById('multiBackBtn').addEventListener('click', ()=>{ if(peer){ peer.destroy(); peer=null; conn=null; } goMenu(); });
document.getElementById('joinCodeInput').addEventListener('keydown', e=>{ if(e.key==='Enter') joinRoom(); });

// Story events
document.getElementById('storyBtn').addEventListener('click', ()=>{ sfxClick(); openStoryScreen(); });
document.getElementById('storyBackBtn').addEventListener('click', ()=>{ sfxClick(); goMenu(); });
document.getElementById('storySoloBtn').addEventListener('click', ()=>{
  sfxClick();
  showStoryCutscene(()=>startStoryGame(false));
});
document.getElementById('storyMultiBtn').addEventListener('click', ()=>{ sfxClick(); openStoryMultiScreen(); });
document.getElementById('storyMultiBackBtn').addEventListener('click', ()=>{
  sfxClick();
  const wasAliased = (peer===storyPeer && storyPeer!==null) || (conn===storyConn && storyConn!==null);
  if(storyPeer){ try{ storyPeer.destroy(); }catch(e){} storyPeer=null; storyConn=null; }
  if(wasAliased){ peer=null; conn=null; isHost=false; }
  storyIsHost=false;
  openStoryScreen();
});
document.getElementById('storyJoinBtn').addEventListener('click', joinStoryRoom);
document.getElementById('storyCopyLinkBtn').addEventListener('click', ()=>{ sfxClick(); copyStoryRoomLink(); });
document.getElementById('storyJoinCodeInput').addEventListener('keydown', e=>{ if(e.key==='Enter') joinStoryRoom(); });

document.getElementById('storyNextBtn').addEventListener('click', ()=>{
  sfxClick();
  updateStoryMenuDisplay();
  showStoryCutscene(()=>startStoryGame(multiMode));
});
document.getElementById('storyWinMenuBtn').addEventListener('click', ()=>{ sfxClick(); goMenu(); });

document.getElementById('muteBtn').addEventListener('click', toggleMute);
['startBtn','shopBtnMenu','shopBackBtn','pauseBtn','resumeBtn','shopBtnPause','restartBtnPause','menuBtnPause','retryBtn','shopBtnOver','menuBtnOver'].forEach(id=>{
  const el=document.getElementById(id);
  if(el) el.addEventListener('click', sfxClick);
});

/* ======================= ONLINE LOBBY (chat + emotes before match start) =======================
   Shared by: main multiplayer, story multiplayer, and online mini-games.
   'lobbyContext' tells lobbyDoStart() which actual start function to call. */
let lobbyContext = null; // 'main' | 'story' | 'mini'
let lobbyIsHost = false;
let lobbyMiniKey = null;

function lobbySend(payload){
  if(lobbyContext==='mini') sendMini(Object.assign({type:'lobbyMsg'}, payload));
  else sendToPeer(Object.assign({type:'lobbyMsg'}, payload));
}

function openLobby(context, isHostFlag, opts){
  opts = opts||{};
  lobbyContext = context;
  lobbyIsHost = isHostFlag;
  lobbyMiniKey = opts.miniKey || null;
  document.getElementById('lobbyChatLog').innerHTML='';
  document.getElementById('lobbyTitle').textContent = opts.title || '🛋️ لابی بازی دونفره';
  document.getElementById('lobbyStartBtn').classList.toggle('hidden', !isHostFlag);
  document.getElementById('lobbyWaitMsg').classList.toggle('hidden', isHostFlag);
  state='lobby';
  showScreen('lobby');
  lobbyAddMsg(isHostFlag ? 'دوستت وصل شد 🎉 هر وقت آماده بودی بازی رو شروع کن!' : 'وصل شدی! منتظر شروع بازی توسط هاست بمون و گپ بزن 💬', 'system');
}

function lobbyAddMsg(text, cls){
  const log = document.getElementById('lobbyChatLog');
  const div = document.createElement('div');
  div.className = 'lobby-msg ' + cls;
  div.textContent = text;
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
}

function lobbySendChat(){
  const input = document.getElementById('lobbyChatInput');
  const text = input.value.trim();
  if(!text) return;
  lobbyAddMsg(text, 'me');
  lobbySend({ kind:'chat', text });
  input.value='';
}

function lobbySendEmote(emoji){
  lobbyAddMsg(emoji, 'me emote');
  lobbySend({ kind:'emote', emoji });
}

function lobbyHandleIncoming(msg){
  if(msg.kind==='chat') lobbyAddMsg(msg.text, 'them');
  else if(msg.kind==='emote') lobbyAddMsg(msg.emoji, 'them emote');
  else if(msg.kind==='start') lobbyDoStart(false, msg.miniKey);
}

function lobbyDoStart(isLocalTrigger, remoteMiniKey){
  if(lobbyContext==='main'){
    if(isLocalTrigger) sendToPeer({ type:'lobbyMsg', kind:'start' });
    startGame(true);
  } else if(lobbyContext==='story'){
    if(isLocalTrigger) sendToPeer({ type:'lobbyMsg', kind:'start' });
    showStoryCutscene(()=>startStoryGame(true));
  } else if(lobbyContext==='mini'){
    const key = lobbyMiniKey;
    if(isLocalTrigger) sendMini({ type:'lobbyMsg', kind:'start', miniKey:key });
    startMiniGame(remoteMiniKey || key);
  }
}

function leaveLobby(){
  if(lobbyContext==='mini'){
    if(miniPeer){ try{ miniPeer.destroy(); }catch(e){} miniPeer=null; miniConn=null; }
    openMiniMenu();
  } else {
    if(peer){ try{ peer.destroy(); }catch(e){} peer=null; conn=null; }
    isHost=false; storyIsHost=false;
    goMenu();
  }
}

document.getElementById('lobbyStartBtn').addEventListener('click', ()=>{ sfxClick(); lobbyDoStart(true); });
document.getElementById('lobbySendBtn').addEventListener('click', lobbySendChat);
document.getElementById('lobbyChatInput').addEventListener('keydown', e=>{ if(e.key==='Enter') lobbySendChat(); });
document.querySelectorAll('#lobbyEmoteRow [data-emote]').forEach(btn=>{
  btn.addEventListener('click', ()=>{ sfxClick(); lobbySendEmote(btn.dataset.emote); });
});
document.getElementById('lobbyBackBtn').addEventListener('click', ()=>{ sfxClick(); leaveLobby(); });

/* ======================= INIT ======================= */
resize();
initStars();
showScreen('loading');
requestAnimationFrame(loop);
runLoading();

/* ============================================================
   COUNTER KHARPALANG -- Embedded 3D FPS Mini-Game Addon
   (Original counter-kharpalang-online-1.html packed as base64
   and rendered inside an isolated iframe so its internal
   variables never collide with the main game's code above.)
   ============================================================ */
const COUNTER_GAME_B64 = "PCFET0NUWVBFIGh0bWw+CjxodG1sIGxhbmc9ImZhIiBkaXI9InJ0bCI+CjxoZWFkPgo8bWV0YSBjaGFyc2V0PSJVVEYtOCI+CjxtZXRhIG5hbWU9InZpZXdwb3J0IiBjb250ZW50PSJ3aWR0aD1kZXZpY2Utd2lkdGgsIGluaXRpYWwtc2NhbGU9MSwgbWF4aW11bS1zY2FsZT0xLCB1c2VyLXNjYWxhYmxlPW5vLCB2aWV3cG9ydC1maXQ9Y292ZXIiPgo8dGl0bGU+2qnYp9mG2KrYsSDYrtix2b7ZhNmG2q8gLSDYotmG2YTYp9uM2YY8L3RpdGxlPgo8bGluayByZWw9InByZWNvbm5lY3QiIGhyZWY9Imh0dHBzOi8vZm9udHMuZ29vZ2xlYXBpcy5jb20iPgo8bGluayBocmVmPSJodHRwczovL2ZvbnRzLmdvb2dsZWFwaXMuY29tL2NzczI/ZmFtaWx5PU9yYml0cm9uOndnaHRANjAwOzgwMCZmYW1pbHk9UmFqZGhhbmk6d2dodEA1MDA7NjAwOzcwMCZkaXNwbGF5PXN3YXAiIHJlbD0ic3R5bGVzaGVldCI+CjxzY3JpcHQgc3JjPSJodHRwczovL2NkbmpzLmNsb3VkZmxhcmUuY29tL2FqYXgvbGlicy9wZWVyanMvMS41LjQvcGVlcmpzLm1pbi5qcyI+PC9zY3JpcHQ+CjxzY3JpcHQgc3JjPSJodHRwczovL2NkbmpzLmNsb3VkZmxhcmUuY29tL2FqYXgvbGlicy90aHJlZS5qcy8wLjE1OC4wL3RocmVlLm1pbi5qcyI+PC9zY3JpcHQ+CjxzdHlsZT4KICA6cm9vdHsKICAgIC0taHVkLWRhcms6IHJnYmEoOCwxMiwxNiwwLjcyKTsKICAgIC0taHVkLWRhcmtlcjogcmdiYSg2LDksMTIsMC44OCk7CiAgICAtLWN5YW46ICMwMGU1ZmY7CiAgICAtLXJlZDogI2ZmM2IzYjsKICAgIC0tZ3JlZW46ICM1ZWZmOGY7CiAgICAtLWFtYmVyOiAjZmZiMDIwOwogICAgLS10ZXh0OiAjZThmMWYyOwogICAgLS1wdXJwbGU6ICNjNzdkZmY7CiAgfQogICp7IGJveC1zaXppbmc6Ym9yZGVyLWJveDsgLXdlYmtpdC10YXAtaGlnaGxpZ2h0LWNvbG9yOnRyYW5zcGFyZW50OyB9CiAgaHRtbCxib2R5ewogICAgbWFyZ2luOjA7IHBhZGRpbmc6MDsgd2lkdGg6MTAwJTsgaGVpZ2h0OjEwMCU7IG92ZXJmbG93OmhpZGRlbjsKICAgIGJhY2tncm91bmQ6IzA1MDgwYTsgdG91Y2gtYWN0aW9uOm5vbmU7IHVzZXItc2VsZWN0Om5vbmU7IC13ZWJraXQtdXNlci1zZWxlY3Q6bm9uZTsKICAgIGZvbnQtZmFtaWx5OidSYWpkaGFuaScsc2Fucy1zZXJpZjsgY29sb3I6dmFyKC0tdGV4dCk7CiAgfQogICNnYW1lQ2FudmFzeyBwb3NpdGlvbjpmaXhlZDsgaW5zZXQ6MDsgZGlzcGxheTpibG9jazsgfQoKICAjcm90YXRlLXdhcm5pbmd7CiAgICBkaXNwbGF5Om5vbmU7IHBvc2l0aW9uOmZpeGVkOyBpbnNldDowOyB6LWluZGV4Ojk5OTsKICAgIGJhY2tncm91bmQ6IzA1MDgwYTsgZmxleC1kaXJlY3Rpb246Y29sdW1uOyBhbGlnbi1pdGVtczpjZW50ZXI7IGp1c3RpZnktY29udGVudDpjZW50ZXI7IGdhcDoxOHB4OyB0ZXh0LWFsaWduOmNlbnRlcjsgcGFkZGluZzoyMHB4OwogIH0KICAjcm90YXRlLXdhcm5pbmcgc3ZneyB3aWR0aDo3MHB4OyBoZWlnaHQ6NzBweDsgYW5pbWF0aW9uOnJvdGF0ZUljb24gMS42cyBlYXNlLWluLW91dCBpbmZpbml0ZTsgfQogIEBrZXlmcmFtZXMgcm90YXRlSWNvbnsgMCUsMTAwJXsgdHJhbnNmb3JtOnJvdGF0ZSgwZGVnKTt9IDUwJXsgdHJhbnNmb3JtOnJvdGF0ZSg5MGRlZyk7fSB9CiAgI3JvdGF0ZS13YXJuaW5nIHB7IGZvbnQtZmFtaWx5OidPcmJpdHJvbicsc2Fucy1zZXJpZjsgZm9udC1zaXplOjE1cHg7IGxldHRlci1zcGFjaW5nOjFweDsgY29sb3I6dmFyKC0tY3lhbik7IG1hcmdpbjowOyB9CiAgQG1lZGlhIChvcmllbnRhdGlvbjogcG9ydHJhaXQpewogICAgI3JvdGF0ZS13YXJuaW5neyBkaXNwbGF5OmZsZXg7IH0KICAgICNnYW1lLXJvb3R7IGRpc3BsYXk6bm9uZSAhaW1wb3J0YW50OyB9CiAgfQoKICAjZ2FtZS1yb290eyBwb3NpdGlvbjpmaXhlZDsgaW5zZXQ6MDsgfQoKICAuaHVkLXBhbmVsewogICAgYmFja2dyb3VuZDp2YXIoLS1odWQtZGFyayk7CiAgICBib3JkZXI6MXB4IHNvbGlkIHJnYmEoMCwyMjksMjU1LDAuMzUpOwogICAgY2xpcC1wYXRoOiBwb2x5Z29uKDEwcHggMCwxMDAlIDAsMTAwJSBjYWxjKDEwMCUgLSAxMHB4KSxjYWxjKDEwMCUgLSAxMHB4KSAxMDAlLDAgMTAwJSwwIDEwcHgpOwogICAgYmFja2Ryb3AtZmlsdGVyOiBibHVyKDNweCk7CiAgfQoKICAjaHAtd3JhcHsKICAgIHBvc2l0aW9uOmZpeGVkOyB0b3A6NDhweDsgbGVmdDoxNHB4OyB3aWR0aDo0MnZ3OyBtYXgtd2lkdGg6MjYwcHg7IHBhZGRpbmc6OHB4IDE0cHg7IHotaW5kZXg6MjA7CiAgfQogICNocC1sYWJlbHsgZm9udC1mYW1pbHk6J09yYml0cm9uJyxzYW5zLXNlcmlmOyBmb250LXNpemU6MTBweDsgbGV0dGVyLXNwYWNpbmc6MnB4OyBjb2xvcjp2YXIoLS1jeWFuKTsgZGlzcGxheTpmbGV4OyBqdXN0aWZ5LWNvbnRlbnQ6c3BhY2UtYmV0d2VlbjsgfQogICNocC1iYXItYmd7IHdpZHRoOjEwMCU7IGhlaWdodDoxMHB4OyBiYWNrZ3JvdW5kOnJnYmEoMjU1LDI1NSwyNTUsMC4wOCk7IG1hcmdpbi10b3A6NHB4OyBib3JkZXI6MXB4IHNvbGlkIHJnYmEoMjU1LDI1NSwyNTUsMC4xNSk7IH0KICAjaHAtYmFyLWZpbGx7IGhlaWdodDoxMDAlOyB3aWR0aDoxMDAlOyBiYWNrZ3JvdW5kOmxpbmVhci1ncmFkaWVudCg5MGRlZywjMmJmZjdhLCM1ZWZmOGYpOyB0cmFuc2l0aW9uOndpZHRoIC4xNXMgZWFzZSwgYmFja2dyb3VuZCAuM3MgZWFzZTsgfQoKICAjcDItaHAtd3JhcHsKICAgIHBvc2l0aW9uOmZpeGVkOyB0b3A6OTBweDsgbGVmdDoxNHB4OyB3aWR0aDo0MnZ3OyBtYXgtd2lkdGg6MjYwcHg7IHBhZGRpbmc6OHB4IDE0cHg7IHotaW5kZXg6MjA7IGRpc3BsYXk6bm9uZTsKICB9CiAgI3AyLWhwLWxhYmVseyBmb250LWZhbWlseTonT3JiaXRyb24nLHNhbnMtc2VyaWY7IGZvbnQtc2l6ZToxMHB4OyBsZXR0ZXItc3BhY2luZzoycHg7IGNvbG9yOnZhcigtLXB1cnBsZSk7IGRpc3BsYXk6ZmxleDsganVzdGlmeS1jb250ZW50OnNwYWNlLWJldHdlZW47IH0KICAjcDItaHAtYmFyLWJneyB3aWR0aDoxMDAlOyBoZWlnaHQ6OHB4OyBiYWNrZ3JvdW5kOnJnYmEoMjU1LDI1NSwyNTUsMC4wOCk7IG1hcmdpbi10b3A6NHB4OyBib3JkZXI6MXB4IHNvbGlkIHJnYmEoMTk5LDEyNSwyNTUsMC4yKTsgfQogICNwMi1ocC1iYXItZmlsbHsgaGVpZ2h0OjEwMCU7IHdpZHRoOjEwMCU7IGJhY2tncm91bmQ6bGluZWFyLWdyYWRpZW50KDkwZGVnLCNjNzdkZmYsI2UwYWFmZik7IHRyYW5zaXRpb246d2lkdGggLjE1cyBlYXNlOyB9CgogICNob21lLWJ0bnsKICAgIHBvc2l0aW9uOmZpeGVkOyB0b3A6MTBweDsgbGVmdDoxNHB4OyB3aWR0aDozMHB4OyBoZWlnaHQ6MzBweDsgei1pbmRleDoyMTsgYm9yZGVyLXJhZGl1czo1MCU7CiAgICBiYWNrZ3JvdW5kOnZhcigtLWh1ZC1kYXJrZXIpOyBib3JkZXI6MXB4IHNvbGlkIHJnYmEoMCwyMjksMjU1LDAuMzUpOyBkaXNwbGF5OmZsZXg7IGFsaWduLWl0ZW1zOmNlbnRlcjsganVzdGlmeS1jb250ZW50OmNlbnRlcjsgZm9udC1zaXplOjE0cHg7IGN1cnNvcjpwb2ludGVyOwogIH0KICAjaG9tZS1idG46YWN0aXZleyB0cmFuc2Zvcm06c2NhbGUoMC45KTsgfQoKICAjc2NvcmUtd3JhcHsKICAgIHBvc2l0aW9uOmZpeGVkOyB0b3A6MTRweDsgcmlnaHQ6MTRweDsgcGFkZGluZzo4cHggMTZweDsgei1pbmRleDoyMDsgdGV4dC1hbGlnbjpsZWZ0OyBmb250LWZhbWlseTonT3JiaXRyb24nLHNhbnMtc2VyaWY7CiAgfQogICNzY29yZS13cmFwIC5sYmx7IGZvbnQtc2l6ZTo5cHg7IGxldHRlci1zcGFjaW5nOjJweDsgY29sb3I6dmFyKC0tYW1iZXIpOyB9CiAgI3Njb3JlLXdyYXAgLnZhbHsgZm9udC1zaXplOjIwcHg7IGZvbnQtd2VpZ2h0OjgwMDsgY29sb3I6dmFyKC0tdGV4dCk7IGxpbmUtaGVpZ2h0OjEuMTsgfQoKICAjcm91bmQtaW5mby13cmFwewogICAgcG9zaXRpb246Zml4ZWQ7IHRvcDoxNHB4OyBsZWZ0OjUwJTsgdHJhbnNmb3JtOnRyYW5zbGF0ZVgoLTUwJSk7IHBhZGRpbmc6N3B4IDE4cHg7IHotaW5kZXg6MjA7IHRleHQtYWxpZ246Y2VudGVyOwogIH0KICAjcm91bmQtaW5mby10ZXh0eyBmb250LWZhbWlseTonT3JiaXRyb24nLHNhbnMtc2VyaWY7IGZvbnQtc2l6ZToxMXB4OyBsZXR0ZXItc3BhY2luZzoxLjVweDsgY29sb3I6dmFyKC0tdGV4dCk7IHdoaXRlLXNwYWNlOm5vd3JhcDsgfQogICNtb2RlLXRhZ3sgZm9udC1zaXplOjlweDsgY29sb3I6dmFyKC0tY3lhbik7IGxldHRlci1zcGFjaW5nOjJweDsgZGlzcGxheTpibG9jazsgbWFyZ2luLXRvcDoxcHg7IH0KCiAgLyogT25saW5lIHN0YXR1cyBiYWRnZSAqLwogICNvbmxpbmUtYmFkZ2V7CiAgICBwb3NpdGlvbjpmaXhlZDsgdG9wOjE0cHg7IGxlZnQ6NTAlOyB0cmFuc2Zvcm06dHJhbnNsYXRlWCgtNTAlKTsgbWFyZ2luLXRvcDo1MnB4OwogICAgcGFkZGluZzo0cHggMTJweDsgei1pbmRleDoyMjsgZm9udC1mYW1pbHk6J09yYml0cm9uJyxzYW5zLXNlcmlmOyBmb250LXNpemU6OXB4OwogICAgbGV0dGVyLXNwYWNpbmc6MXB4OyBib3JkZXItcmFkaXVzOjIwcHg7IGRpc3BsYXk6bm9uZTsKICAgIGJhY2tncm91bmQ6cmdiYSg4LDEyLDE2LDAuOCk7IGJvcmRlcjoxcHggc29saWQgcmdiYSgwLDIyOSwyNTUsMC4zKTsKICB9CiAgI29ubGluZS1iYWRnZS5jb25uZWN0ZWR7IGJvcmRlci1jb2xvcjpyZ2JhKDk0LDI1NSwxNDMsMC42KTsgY29sb3I6dmFyKC0tZ3JlZW4pOyB9CiAgI29ubGluZS1iYWRnZS53YWl0aW5neyBib3JkZXItY29sb3I6cmdiYSgyNTUsMTc2LDMyLDAuNik7IGNvbG9yOnZhcigtLWFtYmVyKTsgYW5pbWF0aW9uOmJsaW5rIDFzIGluZmluaXRlOyB9CiAgI29ubGluZS1iYWRnZS5vZmZsaW5leyBib3JkZXItY29sb3I6cmdiYSgyNTUsNTksNTksMC40KTsgY29sb3I6dmFyKC0tcmVkKTsgfQoKICAjd2F2ZS1iYW5uZXJ7CiAgICBwb3NpdGlvbjpmaXhlZDsgdG9wOjIyJTsgbGVmdDo1MCU7IHRyYW5zZm9ybTp0cmFuc2xhdGUoLTUwJSwtNTAlKTsgei1pbmRleDoyMjsgcG9pbnRlci1ldmVudHM6bm9uZTsKICAgIGZvbnQtZmFtaWx5OidPcmJpdHJvbicsc2Fucy1zZXJpZjsgZm9udC1zaXplOmNsYW1wKDE4cHgsNC40dncsMzBweCk7IGNvbG9yOnZhcigtLWN5YW4pOyBsZXR0ZXItc3BhY2luZzozcHg7CiAgICB0ZXh0LXNoYWRvdzowIDAgMThweCByZ2JhKDAsMjI5LDI1NSwwLjcpOyBvcGFjaXR5OjA7IHRyYW5zaXRpb246b3BhY2l0eSAuNHMgZWFzZTsKICB9CiAgI3dhdmUtYmFubmVyLnNob3d7IG9wYWNpdHk6MTsgfQoKICAjY3Jvc3NoYWlyewogICAgcG9zaXRpb246Zml4ZWQ7IHRvcDo1MCU7IGxlZnQ6NTAlOyB0cmFuc2Zvcm06dHJhbnNsYXRlKC01MCUsLTUwJSk7IHdpZHRoOjI2cHg7IGhlaWdodDoyNnB4OyBwb2ludGVyLWV2ZW50czpub25lOyB6LWluZGV4OjE1OwogIH0KICAjY3Jvc3NoYWlyOjpiZWZvcmUsI2Nyb3NzaGFpcjo6YWZ0ZXJ7CiAgICBjb250ZW50OicnOyBwb3NpdGlvbjphYnNvbHV0ZTsgYmFja2dyb3VuZDp2YXIoLS1jeWFuKTsgYm94LXNoYWRvdzowIDAgNHB4IHZhcigtLWN5YW4pOwogIH0KICAjY3Jvc3NoYWlyOjpiZWZvcmV7IGxlZnQ6NTAlOyB0b3A6MDsgd2lkdGg6MnB4OyBoZWlnaHQ6MTAwJTsgdHJhbnNmb3JtOnRyYW5zbGF0ZVgoLTFweCk7IH0KICAjY3Jvc3NoYWlyOjphZnRlcnsgdG9wOjUwJTsgbGVmdDowOyBoZWlnaHQ6MnB4OyB3aWR0aDoxMDAlOyB0cmFuc2Zvcm06dHJhbnNsYXRlWSgtMXB4KTsgfQogICNjcm9zc2hhaXIgLmRvdHsgcG9zaXRpb246YWJzb2x1dGU7IGxlZnQ6NTAlOyB0b3A6NTAlOyB3aWR0aDozcHg7IGhlaWdodDozcHg7IGJhY2tncm91bmQ6dmFyKC0tY3lhbik7IHRyYW5zZm9ybTp0cmFuc2xhdGUoLTUwJSwtNTAlKTsgYm9yZGVyLXJhZGl1czo1MCU7IH0KCiAgI2hpdG1hcmtlcnsKICAgIHBvc2l0aW9uOmZpeGVkOyB0b3A6NTAlOyBsZWZ0OjUwJTsgd2lkdGg6MzBweDsgaGVpZ2h0OjMwcHg7IHRyYW5zZm9ybTp0cmFuc2xhdGUoLTUwJSwtNTAlKSByb3RhdGUoNDVkZWcpOyBwb2ludGVyLWV2ZW50czpub25lOyB6LWluZGV4OjE2OyBvcGFjaXR5OjA7CiAgfQogICNoaXRtYXJrZXI6OmJlZm9yZSwjaGl0bWFya2VyOjphZnRlcnsgY29udGVudDonJzsgcG9zaXRpb246YWJzb2x1dGU7IGJhY2tncm91bmQ6dmFyKC0tcmVkKTsgfQogICNoaXRtYXJrZXI6OmJlZm9yZXsgbGVmdDo1MCU7IHRvcDowOyB3aWR0aDozcHg7IGhlaWdodDoxMDAlOyB0cmFuc2Zvcm06dHJhbnNsYXRlWCgtMS41cHgpOyB9CiAgI2hpdG1hcmtlcjo6YWZ0ZXJ7IHRvcDo1MCU7IGxlZnQ6MDsgaGVpZ2h0OjNweDsgd2lkdGg6MTAwJTsgdHJhbnNmb3JtOnRyYW5zbGF0ZVkoLTEuNXB4KTsgfQogICNoaXRtYXJrZXIuc2hvd3sgYW5pbWF0aW9uOmhpdGZsYXNoIC4yNXMgZWFzZS1vdXQ7IH0KICBAa2V5ZnJhbWVzIGhpdGZsYXNoeyAwJXtvcGFjaXR5OjE7IHRyYW5zZm9ybTp0cmFuc2xhdGUoLTUwJSwtNTAlKSByb3RhdGUoNDVkZWcpIHNjYWxlKDAuNik7fSAxMDAle29wYWNpdHk6MDsgdHJhbnNmb3JtOnRyYW5zbGF0ZSgtNTAlLC01MCUpIHJvdGF0ZSg0NWRlZykgc2NhbGUoMS4zKTt9IH0KCiAgI2RtZy1mbGFzaHsgcG9zaXRpb246Zml4ZWQ7IGluc2V0OjA7IGJhY2tncm91bmQ6cmFkaWFsLWdyYWRpZW50KGVsbGlwc2UgYXQgY2VudGVyLCByZ2JhKDI1NSwwLDAsMCkgNDAlLCByZ2JhKDI1NSwwLDAsMC4zNSkgMTAwJSk7IHBvaW50ZXItZXZlbnRzOm5vbmU7IHotaW5kZXg6MTQ7IG9wYWNpdHk6MDsgdHJhbnNpdGlvbjpvcGFjaXR5IC4yNXMgZWFzZTsgfQogICNkbWctZmxhc2guc2hvd3sgb3BhY2l0eToxOyB9CiAgI211enpsZS1mbGFzaHsgcG9zaXRpb246Zml4ZWQ7IGluc2V0OjA7IGJhY2tncm91bmQ6cmdiYSgyNTUsMjU1LDI1NSwwLjA2KTsgcG9pbnRlci1ldmVudHM6bm9uZTsgei1pbmRleDoxMzsgb3BhY2l0eTowOyB9CiAgI211enpsZS1mbGFzaC5zaG93eyBvcGFjaXR5OjE7IHRyYW5zaXRpb246bm9uZTsgfQoKICAjYW1tby13cmFwewogICAgcG9zaXRpb246Zml4ZWQ7IGJvdHRvbToxOHB4OyByaWdodDoxMzBweDsgcGFkZGluZzo2cHggMTRweDsgei1pbmRleDoyMDsgZm9udC1mYW1pbHk6J09yYml0cm9uJyxzYW5zLXNlcmlmOyB0ZXh0LWFsaWduOnJpZ2h0OwogIH0KICAjYW1tby13cmFwIC5sYmx7IGZvbnQtc2l6ZTo5cHg7IGxldHRlci1zcGFjaW5nOjJweDsgY29sb3I6dmFyKC0tY3lhbik7IH0KICAjYW1tby13cmFwIC52YWx7IGZvbnQtc2l6ZToyMnB4OyBmb250LXdlaWdodDo4MDA7IH0KICAjYW1tby13cmFwIC52YWwgc3BhbnsgZm9udC1zaXplOjEzcHg7IGNvbG9yOiM4YWE7IGZvbnQtd2VpZ2h0OjYwMDsgfQogICNyZWxvYWQtdGV4dHsgcG9zaXRpb246Zml4ZWQ7IGJvdHRvbTo2MnB4OyByaWdodDoxMzBweDsgZm9udC1mYW1pbHk6J09yYml0cm9uJyxzYW5zLXNlcmlmOyBmb250LXNpemU6MTFweDsgY29sb3I6dmFyKC0tYW1iZXIpOyBsZXR0ZXItc3BhY2luZzoycHg7IHotaW5kZXg6MjE7IG9wYWNpdHk6MDsgfQogICNyZWxvYWQtdGV4dC5zaG93eyBvcGFjaXR5OjE7IGFuaW1hdGlvbjpibGluayAwLjZzIGluZmluaXRlOyB9CiAgQGtleWZyYW1lcyBibGlua3sgNTAle29wYWNpdHk6MC4yO30gfQoKICAuY3RybC1idG57CiAgICBwb3NpdGlvbjpmaXhlZDsgei1pbmRleDoyNTsgYm9yZGVyLXJhZGl1czo1MCU7IGRpc3BsYXk6ZmxleDsgYWxpZ24taXRlbXM6Y2VudGVyOyBqdXN0aWZ5LWNvbnRlbnQ6Y2VudGVyOwogICAgZm9udC1mYW1pbHk6J09yYml0cm9uJyxzYW5zLXNlcmlmOyBjb2xvcjp2YXIoLS10ZXh0KTsgYm9yZGVyOjJweCBzb2xpZCByZ2JhKDI1NSwyNTUsMjU1LDAuMjUpOwogICAgLXdlYmtpdC11c2VyLXNlbGVjdDpub25lOyB1c2VyLXNlbGVjdDpub25lOwogIH0KICAjc2hvb3QtYnRuewogICAgYm90dG9tOjE4cHg7IHJpZ2h0OjE4cHg7IHdpZHRoOjg4cHg7IGhlaWdodDo4OHB4OwogICAgYmFja2dyb3VuZDpyYWRpYWwtZ3JhZGllbnQoY2lyY2xlIGF0IDM1JSAzMCUsIHJnYmEoMjU1LDgwLDYwLDAuOSksIHJnYmEoMTUwLDIwLDIwLDAuODUpKTsKICAgIGJveC1zaGFkb3c6MCAwIDE4cHggcmdiYSgyNTUsNjAsNDAsMC41KSwgaW5zZXQgMCAwIDEycHggcmdiYSgyNTUsMjU1LDI1NSwwLjIpOwogICAgZm9udC1zaXplOjExcHg7IGxldHRlci1zcGFjaW5nOjFweDsgZmxleC1kaXJlY3Rpb246Y29sdW1uOwogIH0KICAjc2hvb3QtYnRuOmFjdGl2ZXsgdHJhbnNmb3JtOnNjYWxlKDAuOTMpOyB9CiAgI3JlbG9hZC1idG57CiAgICBib3R0b206MTE4cHg7IHJpZ2h0OjM0cHg7IHdpZHRoOjU0cHg7IGhlaWdodDo1NHB4OwogICAgYmFja2dyb3VuZDpyYWRpYWwtZ3JhZGllbnQoY2lyY2xlIGF0IDM1JSAzMCUsIHJnYmEoMjU1LDE5MCw2MCwwLjg1KSwgcmdiYSgxNTAsOTAsMTAsMC44NSkpOwogICAgZm9udC1zaXplOjlweDsKICB9CiAgI3JlbG9hZC1idG46YWN0aXZleyB0cmFuc2Zvcm06c2NhbGUoMC45Mik7IH0KCiAgI2pveXN0aWNrLXpvbmV7IHBvc2l0aW9uOmZpeGVkOyBsZWZ0OjA7IGJvdHRvbTowOyB3aWR0aDo0NnZ3OyBoZWlnaHQ6NjB2aDsgei1pbmRleDoxODsgfQogICNqb3ktYmFzZXsKICAgIHBvc2l0aW9uOmZpeGVkOyB3aWR0aDoxMTBweDsgaGVpZ2h0OjExMHB4OyBib3JkZXItcmFkaXVzOjUwJTsKICAgIGJhY2tncm91bmQ6cmdiYSgyNTUsMjU1LDI1NSwwLjA2KTsgYm9yZGVyOjJweCBzb2xpZCByZ2JhKDAsMjI5LDI1NSwwLjM1KTsgei1pbmRleDoxOTsgZGlzcGxheTpub25lOwogIH0KICAjam95LXN0aWNrewogICAgcG9zaXRpb246Zml4ZWQ7IHdpZHRoOjQ4cHg7IGhlaWdodDo0OHB4OyBib3JkZXItcmFkaXVzOjUwJTsKICAgIGJhY2tncm91bmQ6cmdiYSgwLDIyOSwyNTUsMC41NSk7IGJvcmRlcjoxcHggc29saWQgcmdiYSgyNTUsMjU1LDI1NSwwLjUpOyB6LWluZGV4OjIwOyBkaXNwbGF5Om5vbmU7CiAgfQogICNsb29rLXpvbmV7IHBvc2l0aW9uOmZpeGVkOyByaWdodDowOyB0b3A6MDsgd2lkdGg6MTAwdnc7IGhlaWdodDoxMDB2aDsgei1pbmRleDoxMDsgfQoKICAvKiBLaWxsIGZlZWQgKi8KICAja2lsbC1mZWVkewogICAgcG9zaXRpb246Zml4ZWQ7IHRvcDoxNDBweDsgcmlnaHQ6MTRweDsgei1pbmRleDoyMjsgZGlzcGxheTpmbGV4OyBmbGV4LWRpcmVjdGlvbjpjb2x1bW47IGdhcDo0cHg7IHBvaW50ZXItZXZlbnRzOm5vbmU7CiAgfQogIC5raWxsLWVudHJ5ewogICAgZm9udC1mYW1pbHk6J09yYml0cm9uJyxzYW5zLXNlcmlmOyBmb250LXNpemU6OXB4OyBsZXR0ZXItc3BhY2luZzoxcHg7CiAgICBiYWNrZ3JvdW5kOnJnYmEoOCwxMiwxNiwwLjc1KTsgYm9yZGVyOjFweCBzb2xpZCByZ2JhKDAsMjI5LDI1NSwwLjIpOwogICAgcGFkZGluZzozcHggOHB4OyBib3JkZXItcmFkaXVzOjNweDsgYW5pbWF0aW9uOmtpbGxGYWRlSW4gLjJzIGVhc2U7CiAgICBjb2xvcjp2YXIoLS1hbWJlcik7CiAgfQogIEBrZXlmcmFtZXMga2lsbEZhZGVJbnsgZnJvbXtvcGFjaXR5OjA7IHRyYW5zZm9ybTp0cmFuc2xhdGVYKDIwcHgpO30gdG97b3BhY2l0eToxOyB0cmFuc2Zvcm06dHJhbnNsYXRlWCgwKTt9IH0KCiAgLyogT3ZlcmxheXMgKi8KICAub3ZlcmxheXsKICAgIHBvc2l0aW9uOmZpeGVkOyBpbnNldDowOyB6LWluZGV4OjUwOyBkaXNwbGF5OmZsZXg7IGZsZXgtZGlyZWN0aW9uOmNvbHVtbjsgYWxpZ24taXRlbXM6Y2VudGVyOyBqdXN0aWZ5LWNvbnRlbnQ6Y2VudGVyOwogICAgYmFja2dyb3VuZDpyYWRpYWwtZ3JhZGllbnQoZWxsaXBzZSBhdCBjZW50ZXIsIHJnYmEoMTUsMjUsMzAsMC45NCksIHJnYmEoMiw0LDYsMC45OCkpOyB0ZXh0LWFsaWduOmNlbnRlcjsgcGFkZGluZzoyMHB4OyBnYXA6MTRweDsKICAgIG92ZXJmbG93LXk6YXV0bzsKICB9CiAgLm92ZXJsYXkgaDF7IGZvbnQtZmFtaWx5OidPcmJpdHJvbicsc2Fucy1zZXJpZjsgZm9udC1zaXplOmNsYW1wKDIycHgsNXZ3LDM0cHgpOyBjb2xvcjp2YXIoLS1jeWFuKTsgbGV0dGVyLXNwYWNpbmc6M3B4OyBtYXJnaW46MDsgdGV4dC1zaGFkb3c6MCAwIDE4cHggcmdiYSgwLDIyOSwyNTUsMC41KTsgfQogIC5vdmVybGF5IC5zdWJ0aXRsZXsgZm9udC1mYW1pbHk6J09yYml0cm9uJyxzYW5zLXNlcmlmOyBmb250LXNpemU6MTFweDsgbGV0dGVyLXNwYWNpbmc6NXB4OyBjb2xvcjojNWE3NDgwOyBtYXJnaW4tdG9wOi04cHg7IH0KICAub3ZlcmxheSBweyBmb250LXNpemU6MTVweDsgY29sb3I6I2JjZDsgbWF4LXdpZHRoOjUyMHB4OyBsaW5lLWhlaWdodDoxLjk7IG1hcmdpbjowOyB9CiAgLm92ZXJsYXkgLnN0YXR7IGZvbnQtZmFtaWx5OidPcmJpdHJvbicsc2Fucy1zZXJpZjsgZm9udC1zaXplOjE0cHg7IGNvbG9yOnZhcigtLWFtYmVyKTsgbGV0dGVyLXNwYWNpbmc6MXB4OyB9CiAgLmJpZy1idG57CiAgICBmb250LWZhbWlseTonT3JiaXRyb24nLHNhbnMtc2VyaWY7IGZvbnQtc2l6ZToxNHB4OyBsZXR0ZXItc3BhY2luZzoycHg7IGNvbG9yOiMwNTA4MGE7IGJhY2tncm91bmQ6bGluZWFyLWdyYWRpZW50KDEzNWRlZyx2YXIoLS1jeWFuKSwjMDA5MWE4KTsKICAgIGJvcmRlcjpub25lOyBwYWRkaW5nOjE0cHggMzBweDsgY3Vyc29yOnBvaW50ZXI7IGNsaXAtcGF0aDogcG9seWdvbigxNHB4IDAsMTAwJSAwLDEwMCUgY2FsYygxMDAlIC0gMTRweCksY2FsYygxMDAlIC0gMTRweCkgMTAwJSwwIDEwMCUsMCAxNHB4KTsKICAgIGJveC1zaGFkb3c6MCAwIDI0cHggcmdiYSgwLDIyOSwyNTUsMC40KTsgZm9udC13ZWlnaHQ6NzAwOwogIH0KICAuYmlnLWJ0bjphY3RpdmV7IHRyYW5zZm9ybTpzY2FsZSgwLjk2KTsgfQogIC5naG9zdC1idG57CiAgICBmb250LWZhbWlseTonT3JiaXRyb24nLHNhbnMtc2VyaWY7IGZvbnQtc2l6ZToxMnB4OyBsZXR0ZXItc3BhY2luZzoycHg7IGNvbG9yOnZhcigtLWN5YW4pOyBiYWNrZ3JvdW5kOnRyYW5zcGFyZW50OwogICAgYm9yZGVyOjFweCBzb2xpZCByZ2JhKDAsMjI5LDI1NSwwLjQpOyBwYWRkaW5nOjEwcHggMjJweDsgY3Vyc29yOnBvaW50ZXI7IGNsaXAtcGF0aDogcG9seWdvbigxMHB4IDAsMTAwJSAwLDEwMCUgY2FsYygxMDAlIC0gMTBweCksY2FsYygxMDAlIC0gMTBweCkgMTAwJSwwIDEwMCUsMCAxMHB4KTsKICB9CiAgLmdob3N0LWJ0bjphY3RpdmV7IHRyYW5zZm9ybTpzY2FsZSgwLjk1KTsgfQogIC5ncmVlbi1idG57CiAgICBmb250LWZhbWlseTonT3JiaXRyb24nLHNhbnMtc2VyaWY7IGZvbnQtc2l6ZToxNHB4OyBsZXR0ZXItc3BhY2luZzoycHg7IGNvbG9yOiMwNTA4MGE7IGJhY2tncm91bmQ6bGluZWFyLWdyYWRpZW50KDEzNWRlZyx2YXIoLS1ncmVlbiksIzAwYzg1Myk7CiAgICBib3JkZXI6bm9uZTsgcGFkZGluZzoxNHB4IDMwcHg7IGN1cnNvcjpwb2ludGVyOyBjbGlwLXBhdGg6IHBvbHlnb24oMTRweCAwLDEwMCUgMCwxMDAlIGNhbGMoMTAwJSAtIDE0cHgpLGNhbGMoMTAwJSAtIDE0cHgpIDEwMCUsMCAxMDAlLDAgMTRweCk7CiAgICBib3gtc2hhZG93OjAgMCAyNHB4IHJnYmEoOTQsMjU1LDE0MywwLjQpOyBmb250LXdlaWdodDo3MDA7CiAgfQogIC5ncmVlbi1idG46YWN0aXZleyB0cmFuc2Zvcm06c2NhbGUoMC45Nik7IH0KICAuYnRuLXJvd3sgZGlzcGxheTpmbGV4OyBnYXA6MTJweDsgZmxleC13cmFwOndyYXA7IGp1c3RpZnktY29udGVudDpjZW50ZXI7IH0KICAuYmFjay1yb3d7IHBvc2l0aW9uOmFic29sdXRlOyB0b3A6MTZweDsgbGVmdDoxNnB4OyB9CgogIC5jYXJkLWdyaWR7IGRpc3BsYXk6ZmxleDsgZ2FwOjE2cHg7IGZsZXgtd3JhcDp3cmFwOyBqdXN0aWZ5LWNvbnRlbnQ6Y2VudGVyOyBtYXgtd2lkdGg6NjgwcHg7IH0KICAuY2FyZHsKICAgIHdpZHRoOjIzMHB4OyBwYWRkaW5nOjE4cHggMTZweDsgY3Vyc29yOnBvaW50ZXI7IHRleHQtYWxpZ246cmlnaHQ7CiAgICBiYWNrZ3JvdW5kOnZhcigtLWh1ZC1kYXJrKTsgYm9yZGVyOjFweCBzb2xpZCByZ2JhKDAsMjI5LDI1NSwwLjMpOwogICAgY2xpcC1wYXRoOiBwb2x5Z29uKDE0cHggMCwxMDAlIDAsMTAwJSBjYWxjKDEwMCUgLSAxNHB4KSxjYWxjKDEwMCUgLSAxNHB4KSAxMDAlLDAgMTAwJSwwIDE0cHgpOwogICAgdHJhbnNpdGlvbjp0cmFuc2Zvcm0gLjE1cyBlYXNlLCBib3JkZXItY29sb3IgLjE1cyBlYXNlOwogIH0KICAuY2FyZDphY3RpdmV7IHRyYW5zZm9ybTpzY2FsZSgwLjk2KTsgYm9yZGVyLWNvbG9yOnZhcigtLWN5YW4pOyB9CiAgLmNhcmQgLmljeyBmb250LXNpemU6MzBweDsgfQogIC5jYXJkIGgzeyBmb250LWZhbWlseTonT3JiaXRyb24nLHNhbnMtc2VyaWY7IGZvbnQtc2l6ZToxNHB4OyBjb2xvcjp2YXIoLS1jeWFuKTsgbWFyZ2luOjhweCAwIDRweDsgbGV0dGVyLXNwYWNpbmc6MXB4OyB9CiAgLmNhcmQgcHsgZm9udC1zaXplOjEzcHg7IGNvbG9yOiM5YmI7IG1hcmdpbjowOyBsaW5lLWhlaWdodDoxLjY7IG1heC13aWR0aDpub25lOyB9CiAgLmNhcmQgLnN3YXRjaHsgd2lkdGg6MTAwJTsgaGVpZ2h0OjhweDsgbWFyZ2luLXRvcDoxMHB4OyBib3JkZXItcmFkaXVzOjJweDsgfQoKICAvKiBNdWx0aSBzY3JlZW4gKi8KICAubXVsdGktY2FyZHsKICAgIGJhY2tncm91bmQ6dmFyKC0taHVkLWRhcmspOyBib3JkZXI6MXB4IHNvbGlkIHJnYmEoMCwyMjksMjU1LDAuMyk7IHBhZGRpbmc6MTZweCAyMHB4OwogICAgY2xpcC1wYXRoOiBwb2x5Z29uKDEwcHggMCwxMDAlIDAsMTAwJSBjYWxjKDEwMCUgLSAxMHB4KSxjYWxjKDEwMCUgLSAxMHB4KSAxMDAlLDAgMTAwJSwwIDEwcHgpOwogICAgd2lkdGg6bWluKDM0MHB4LDkwdncpOyB0ZXh0LWFsaWduOmNlbnRlcjsKICB9CiAgLm11bHRpLWNhcmQgaDN7IGZvbnQtZmFtaWx5OidPcmJpdHJvbicsc2Fucy1zZXJpZjsgZm9udC1zaXplOjE0cHg7IGNvbG9yOnZhcigtLWN5YW4pOyBtYXJnaW46MCAwIDEycHg7IGxldHRlci1zcGFjaW5nOjFweDsgfQogIC5yb29tLWNvZGUtYm94ewogICAgZm9udC1mYW1pbHk6J09yYml0cm9uJyxzYW5zLXNlcmlmOyBmb250LXNpemU6MjhweDsgZm9udC13ZWlnaHQ6ODAwOyBjb2xvcjp2YXIoLS1hbWJlcik7CiAgICBiYWNrZ3JvdW5kOnJnYmEoMCwwLDAsMC40KTsgYm9yZGVyOjFweCBzb2xpZCByZ2JhKDI1NSwxNzYsMzIsMC40KTsgcGFkZGluZzoxMnB4IDE4cHg7CiAgICBsZXR0ZXItc3BhY2luZzo2cHg7IG1hcmdpbjo4cHggMDsgY3Vyc29yOnBvaW50ZXI7IGJvcmRlci1yYWRpdXM6NHB4OwogICAgZGlzcGxheTpmbGV4OyBmbGV4LWRpcmVjdGlvbjpjb2x1bW47IGFsaWduLWl0ZW1zOmNlbnRlcjsgZ2FwOjRweDsKICB9CiAgLmNvcHktaGludHsgZm9udC1zaXplOjlweDsgY29sb3I6IzhhYTsgbGV0dGVyLXNwYWNpbmc6MnB4OyBmb250LXdlaWdodDo0MDA7IH0KICAuaW5wdXQtZmllbGR7CiAgICB3aWR0aDoxMDAlOyBwYWRkaW5nOjEycHggMTRweDsgYmFja2dyb3VuZDpyZ2JhKDAsMCwwLDAuNCk7IGJvcmRlcjoxcHggc29saWQgcmdiYSgwLDIyOSwyNTUsMC4zKTsKICAgIGNvbG9yOnZhcigtLXRleHQpOyBmb250LWZhbWlseTonT3JiaXRyb24nLHNhbnMtc2VyaWY7IGZvbnQtc2l6ZToyMHB4OyB0ZXh0LWFsaWduOmNlbnRlcjsKICAgIGxldHRlci1zcGFjaW5nOjRweDsgbWFyZ2luLWJvdHRvbToxMHB4OyBvdXRsaW5lOm5vbmU7IGJvcmRlci1yYWRpdXM6NHB4OwogIH0KICAjc3RhdHVzTXNneyBmb250LWZhbWlseTonT3JiaXRyb24nLHNhbnMtc2VyaWY7IGZvbnQtc2l6ZToxMXB4OyBsZXR0ZXItc3BhY2luZzoxcHg7IG1pbi1oZWlnaHQ6MThweDsgY29sb3I6dmFyKC0tYW1iZXIpOyB9CiAgI3N0YXR1c01zZy5lcnJ7IGNvbG9yOnZhcigtLXJlZCk7IH0KICAjc3RhdHVzTXNnLm9reyBjb2xvcjp2YXIoLS1ncmVlbik7IH0KCiAgI2dhbWVvdmVyLXNjcmVlbnsgZGlzcGxheTpub25lOyB9CiAgI21vZGUtc2VsZWN0eyBkaXNwbGF5Om5vbmU7IH0KICAjbWFwLXNlbGVjdHsgZGlzcGxheTpub25lOyB9CiAgI3ZpY3Rvcnktc2NyZWVueyBkaXNwbGF5Om5vbmU7IH0KICAjbXVsdGktc2NyZWVueyBkaXNwbGF5Om5vbmU7IH0KICAjbG9iYnktc2NyZWVueyBkaXNwbGF5Om5vbmU7IH0KCiAgLmxvYmJ5LWNoYXQtbG9newogICAgd2lkdGg6bWluKDQyMHB4LDkydncpOyBoZWlnaHQ6MTYwcHg7IG92ZXJmbG93LXk6YXV0bzsgYmFja2dyb3VuZDpyZ2JhKDAsMCwwLDAuMzUpOwogICAgYm9yZGVyOjFweCBzb2xpZCByZ2JhKDAsMjI5LDI1NSwwLjI1KTsgYm9yZGVyLXJhZGl1czo2cHg7IHBhZGRpbmc6OHB4IDEwcHg7CiAgICBkaXNwbGF5OmZsZXg7IGZsZXgtZGlyZWN0aW9uOmNvbHVtbjsgZ2FwOjZweDsgdGV4dC1hbGlnbjpyaWdodDsKICB9CiAgLmxvYmJ5LW1zZ3sgZm9udC1zaXplOjEzcHg7IHBhZGRpbmc6NXB4IDEwcHg7IGJvcmRlci1yYWRpdXM6MTBweDsgbWF4LXdpZHRoOjg1JTsgYWxpZ24tc2VsZjpmbGV4LWVuZDsgYmFja2dyb3VuZDpyZ2JhKDAsMjI5LDI1NSwwLjE4KTsgY29sb3I6dmFyKC0tdGV4dCk7IH0KICAubG9iYnktbXNnLnRoZW17IGFsaWduLXNlbGY6ZmxleC1zdGFydDsgYmFja2dyb3VuZDpyZ2JhKDE5OSwxMjUsMjU1LDAuMTgpOyB9CiAgLmxvYmJ5LW1zZy5zeXN0ZW17IGFsaWduLXNlbGY6Y2VudGVyOyBiYWNrZ3JvdW5kOnRyYW5zcGFyZW50OyBjb2xvcjojOGFhOyBmb250LXNpemU6MTFweDsgfQogIC5sb2JieS1tc2cuZW1vdGV7IGZvbnQtc2l6ZToyNHB4OyBiYWNrZ3JvdW5kOnRyYW5zcGFyZW50OyB9CiAgLmxvYmJ5LWVtb3RlLXJvd3sgZGlzcGxheTpmbGV4OyBnYXA6NnB4OyBmbGV4LXdyYXA6d3JhcDsganVzdGlmeS1jb250ZW50OmNlbnRlcjsgbWF4LXdpZHRoOm1pbig0MjBweCw5MnZ3KTsgfQogIC5lbW90ZS1idG57CiAgICBmb250LXNpemU6MjBweDsgYmFja2dyb3VuZDpyZ2JhKDAsMCwwLDAuMzUpOyBib3JkZXI6MXB4IHNvbGlkIHJnYmEoMCwyMjksMjU1LDAuMjUpOwogICAgYm9yZGVyLXJhZGl1czo4cHg7IHBhZGRpbmc6NnB4IDEwcHg7IGN1cnNvcjpwb2ludGVyOyBjb2xvcjp2YXIoLS10ZXh0KTsKICB9CiAgLmVtb3RlLWJ0bjphY3RpdmV7IHRyYW5zZm9ybTpzY2FsZSgwLjkpOyB9CiAgLmxvYmJ5LWlucHV0LXJvd3sgZGlzcGxheTpmbGV4OyBnYXA6OHB4OyB3aWR0aDptaW4oNDIwcHgsOTJ2dyk7IH0KICAubG9iYnktaW5wdXQtcm93IC5pbnB1dC1maWVsZHsgbWFyZ2luLWJvdHRvbTowOyBmbGV4OjE7IH0KCiAgLyogLS0tLSBHdW4gc2VsZWN0IC0tLS0gKi8KICAjZ3VuLXNlbGVjdHsgZGlzcGxheTpub25lOyB9CiAgLmd1bi1ncmlkeyBkaXNwbGF5OmZsZXg7IGdhcDoxMnB4OyBmbGV4LXdyYXA6d3JhcDsganVzdGlmeS1jb250ZW50OmNlbnRlcjsgbWF4LXdpZHRoOjc0MHB4OyB9CiAgLmd1bi1jYXJkewogICAgd2lkdGg6MTkwcHg7IHBhZGRpbmc6MTRweCAxMnB4OyBjdXJzb3I6cG9pbnRlcjsgdGV4dC1hbGlnbjpjZW50ZXI7CiAgICBiYWNrZ3JvdW5kOnZhcigtLWh1ZC1kYXJrKTsgYm9yZGVyOjJweCBzb2xpZCByZ2JhKDAsMjI5LDI1NSwwLjI1KTsKICAgIGNsaXAtcGF0aDogcG9seWdvbigxMnB4IDAsMTAwJSAwLDEwMCUgY2FsYygxMDAlIC0gMTJweCksY2FsYygxMDAlIC0gMTJweCkgMTAwJSwwIDEwMCUsMCAxMnB4KTsKICAgIHRyYW5zaXRpb246dHJhbnNmb3JtIC4xNXMsIGJvcmRlci1jb2xvciAuMTVzOwogICAgcG9zaXRpb246cmVsYXRpdmU7CiAgfQogIC5ndW4tY2FyZC5zZWxlY3RlZHsgYm9yZGVyLWNvbG9yOnZhcigtLWN5YW4pOyBiYWNrZ3JvdW5kOnJnYmEoMCwyMjksMjU1LDAuMTIpOyB9CiAgLmd1bi1jYXJkLmxvY2tlZHsgb3BhY2l0eTowLjU1OyBjdXJzb3I6ZGVmYXVsdDsgfQogIC5ndW4tY2FyZDpub3QoLmxvY2tlZCk6YWN0aXZleyB0cmFuc2Zvcm06c2NhbGUoMC45Nik7IH0KICAuZ3VuLWNhcmQgLmd1bi1pY3sgZm9udC1zaXplOjI4cHg7IG1hcmdpbi1ib3R0b206NnB4OyB9CiAgLmd1bi1jYXJkIGgzeyBmb250LWZhbWlseTonT3JiaXRyb24nLHNhbnMtc2VyaWY7IGZvbnQtc2l6ZToxMnB4OyBjb2xvcjp2YXIoLS1jeWFuKTsgbWFyZ2luOjAgMCA0cHg7IGxldHRlci1zcGFjaW5nOjFweDsgfQogIC5ndW4tY2FyZCAuZ3VuLXN0YXRzeyBmb250LXNpemU6MTBweDsgY29sb3I6IzhhYTsgbGluZS1oZWlnaHQ6MS43OyB9CiAgLmd1bi1jYXJkIC5sb2NrLWJhZGdleyBwb3NpdGlvbjphYnNvbHV0ZTsgdG9wOjZweDsgbGVmdDo2cHg7IGZvbnQtc2l6ZToxMHB4OyBiYWNrZ3JvdW5kOnJnYmEoMjU1LDE3NiwzMiwwLjIpOyBjb2xvcjp2YXIoLS1hbWJlcik7IHBhZGRpbmc6MnB4IDZweDsgYm9yZGVyLXJhZGl1czoxMHB4OyBmb250LWZhbWlseTonT3JiaXRyb24nLHNhbnMtc2VyaWY7IGxldHRlci1zcGFjaW5nOjFweDsgfQogIC5ndW4tY2FyZCAucHJpY2UtdGFneyBtYXJnaW4tdG9wOjZweDsgZm9udC1mYW1pbHk6J09yYml0cm9uJyxzYW5zLXNlcmlmOyBmb250LXNpemU6MTBweDsgY29sb3I6dmFyKC0tYW1iZXIpOyB9CgogIC8qIC0tLS0gU2hvcCBzY3JlZW4gLS0tLSAqLwogICNzaG9wLXNjcmVlbnsgZGlzcGxheTpub25lOyB9CiAgLnNob3AtaXRlbXsgd2lkdGg6bWluKDM0MHB4LDkwdncpOyBwYWRkaW5nOjE0cHggMTZweDsgYmFja2dyb3VuZDp2YXIoLS1odWQtZGFyayk7IGJvcmRlcjoxcHggc29saWQgcmdiYSgwLDIyOSwyNTUsMC4yNSk7CiAgICBjbGlwLXBhdGg6IHBvbHlnb24oMTBweCAwLDEwMCUgMCwxMDAlIGNhbGMoMTAwJSAtIDEwcHgpLGNhbGMoMTAwJSAtIDEwcHgpIDEwMCUsMCAxMDAlLDAgMTBweCk7CiAgICBkaXNwbGF5OmZsZXg7IGFsaWduLWl0ZW1zOmNlbnRlcjsgZ2FwOjEycHg7IH0KICAuc2hvcC1pdGVtIC5zaS1pY3sgZm9udC1zaXplOjI2cHg7IGZsZXgtc2hyaW5rOjA7IH0KICAuc2hvcC1pdGVtIC5zaS1pbmZveyBmbGV4OjE7IHRleHQtYWxpZ246cmlnaHQ7IH0KICAuc2hvcC1pdGVtIC5zaS1uYW1leyBmb250LWZhbWlseTonT3JiaXRyb24nLHNhbnMtc2VyaWY7IGZvbnQtc2l6ZToxMnB4OyBjb2xvcjp2YXIoLS1jeWFuKTsgbGV0dGVyLXNwYWNpbmc6MXB4OyB9CiAgLnNob3AtaXRlbSAuc2ktZGVzY3sgZm9udC1zaXplOjExcHg7IGNvbG9yOiM4YWE7IG1hcmdpbi10b3A6MnB4OyB9CiAgLnNob3AtaXRlbSAuc2ktYnRueyBmb250LWZhbWlseTonT3JiaXRyb24nLHNhbnMtc2VyaWY7IGZvbnQtc2l6ZToxMHB4OyBjb2xvcjojMDUwODBhOyBiYWNrZ3JvdW5kOmxpbmVhci1ncmFkaWVudCgxMzVkZWcsdmFyKC0tYW1iZXIpLCNlMDcwMDApOwogICAgYm9yZGVyOm5vbmU7IHBhZGRpbmc6N3B4IDEycHg7IGN1cnNvcjpwb2ludGVyOyBjbGlwLXBhdGg6IHBvbHlnb24oOHB4IDAsMTAwJSAwLDEwMCUgY2FsYygxMDAlIC0gOHB4KSxjYWxjKDEwMCUgLSA4cHgpIDEwMCUsMCAxMDAlLDAgOHB4KTsKICAgIHdoaXRlLXNwYWNlOm5vd3JhcDsgZmxleC1zaHJpbms6MDsgfQogIC5zaG9wLWl0ZW0gLnNpLWJ0bjpkaXNhYmxlZHsgb3BhY2l0eTowLjQ7IGN1cnNvcjpkZWZhdWx0OyBiYWNrZ3JvdW5kOmxpbmVhci1ncmFkaWVudCgxMzVkZWcsIzU1NSwjMzMzKTsgY29sb3I6Izg4ODsgfQogIC5zaG9wLWl0ZW0gLnNpLWJ0bi5vd25lZHsgYmFja2dyb3VuZDpsaW5lYXItZ3JhZGllbnQoMTM1ZGVnLHZhcigtLWdyZWVuKSwjMDBhMDQwKTsgY29sb3I6IzA1MDgwYTsgfQoKICAvKiAtLS0tIE1pbmltYXAgLS0tLSAqLwogICNtaW5pbWFwewogICAgcG9zaXRpb246Zml4ZWQ7IGJvdHRvbToxMTBweDsgbGVmdDoxNHB4OyB3aWR0aDoxMzBweDsgaGVpZ2h0OjEzMHB4OyB6LWluZGV4OjIyOwogICAgYmFja2dyb3VuZDpyZ2JhKDUsOCwxMCwwLjgyKTsgYm9yZGVyOjFweCBzb2xpZCByZ2JhKDAsMjI5LDI1NSwwLjQpOwogICAgYm9yZGVyLXJhZGl1czo0cHg7IG92ZXJmbG93OmhpZGRlbjsgZGlzcGxheTpub25lOwogIH0KICAjbWluaW1hcCBjYW52YXN7IHdpZHRoOjEwMCU7IGhlaWdodDoxMDAlOyB9CgogIC8qIC0tLS0gQ29pbiBIVUQgLS0tLSAqLwogICNjb2luLWh1ZHsKICAgIHBvc2l0aW9uOmZpeGVkOyBib3R0b206MThweDsgcmlnaHQ6MjU4cHg7IHBhZGRpbmc6NnB4IDE0cHg7IHotaW5kZXg6MjA7CiAgICBmb250LWZhbWlseTonT3JiaXRyb24nLHNhbnMtc2VyaWY7IGZvbnQtc2l6ZToxM3B4OyBjb2xvcjp2YXIoLS1hbWJlcik7IGxldHRlci1zcGFjaW5nOjFweDsKICAgIGRpc3BsYXk6bm9uZTsKICB9CgogIC8qIC0tLS0gR3VuIEhVRCAtLS0tICovCiAgI2d1bi1odWR7CiAgICBwb3NpdGlvbjpmaXhlZDsgYm90dG9tOjE4cHg7IGxlZnQ6MTRweDsgcGFkZGluZzo2cHggMTRweDsgei1pbmRleDoyMDsKICAgIGZvbnQtZmFtaWx5OidPcmJpdHJvbicsc2Fucy1zZXJpZjsgZm9udC1zaXplOjEwcHg7IGNvbG9yOnZhcigtLWN5YW4pOyBsZXR0ZXItc3BhY2luZzoxcHg7CiAgICBkaXNwbGF5Om5vbmU7IGJhY2tncm91bmQ6dmFyKC0taHVkLWRhcmspOyBib3JkZXI6MXB4IHNvbGlkIHJnYmEoMCwyMjksMjU1LDAuMyk7CiAgICBjbGlwLXBhdGg6IHBvbHlnb24oOHB4IDAsMTAwJSAwLDEwMCUgY2FsYygxMDAlIC0gOHB4KSxjYWxjKDEwMCUgLSA4cHgpIDEwMCUsMCAxMDAlLDAgOHB4KTsKICB9CiAgI2d1bi1odWQgLmduYW1leyBmb250LXNpemU6MTNweDsgY29sb3I6dmFyKC0tdGV4dCk7IH0KPC9zdHlsZT4KPC9oZWFkPgo8Ym9keT4KCjxkaXYgaWQ9InJvdGF0ZS13YXJuaW5nIj4KICA8c3ZnIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMDBlNWZmIiBzdHJva2Utd2lkdGg9IjEuNiI+PHJlY3QgeD0iNiIgeT0iMyIgd2lkdGg9IjEyIiBoZWlnaHQ9IjE4IiByeD0iMiIvPjxwYXRoIGQ9Ik0xMCAxOWg0Ii8+PC9zdmc+CiAgPHA+2q/ZiNi024wg2LHYpyDYqNmHINit2KfZhNiqINin2YHZgtuMIChMYW5kc2NhcGUpINio2obYsdiu2KfZhtuM2K88L3A+CjwvZGl2PgoKPGRpdiBpZD0iZ2FtZS1yb290Ij4KICA8Y2FudmFzIGlkPSJnYW1lQ2FudmFzIj48L2NhbnZhcz4KCiAgPCEtLSBIVUQgLS0+CiAgPGRpdiBpZD0iaG9tZS1idG4iPvCfj6A8L2Rpdj4KICA8ZGl2IGlkPSJocC13cmFwIiBjbGFzcz0iaHVkLXBhbmVsIj4KICAgIDxkaXYgaWQ9ImhwLWxhYmVsIj48c3Bhbj7inaTvuI8g2KrZiDwvc3Bhbj48c3BhbiBpZD0iaHAtbnVtIj4xMDA8L3NwYW4+PC9kaXY+CiAgICA8ZGl2IGlkPSJocC1iYXItYmciPjxkaXYgaWQ9ImhwLWJhci1maWxsIj48L2Rpdj48L2Rpdj4KICA8L2Rpdj4KICA8ZGl2IGlkPSJwMi1ocC13cmFwIiBjbGFzcz0iaHVkLXBhbmVsIj4KICAgIDxkaXYgaWQ9InAyLWhwLWxhYmVsIj48c3Bhbj7wn5+jINuM2KfYsdiqPC9zcGFuPjxzcGFuIGlkPSJwMi1ocC1udW0iPjEwMDwvc3Bhbj48L2Rpdj4KICAgIDxkaXYgaWQ9InAyLWhwLWJhci1iZyI+PGRpdiBpZD0icDItaHAtYmFyLWZpbGwiPjwvZGl2PjwvZGl2PgogIDwvZGl2PgoKICA8ZGl2IGlkPSJzY29yZS13cmFwIiBjbGFzcz0iaHVkLXBhbmVsIj4KICAgIDxkaXYgY2xhc3M9ImxibCI+2KfZhdiq24zYp9iyIC8g2qnYtNiq2YfigIzZh9inPC9kaXY+CiAgICA8ZGl2IGNsYXNzPSJ2YWwiPjxzcGFuIGlkPSJzY29yZS1udW0iPjA8L3NwYW4+IDxzcGFuIHN0eWxlPSJmb250LXNpemU6MTJweDtjb2xvcjojOGFhOyI+LyA8c3BhbiBpZD0ia2lsbC1udW0iPjA8L3NwYW4+PC9zcGFuPjwvZGl2PgogIDwvZGl2PgoKICA8ZGl2IGlkPSJyb3VuZC1pbmZvLXdyYXAiIGNsYXNzPSJodWQtcGFuZWwiPgogICAgPGRpdiBpZD0icm91bmQtaW5mby10ZXh0Ij7igJQ8L2Rpdj4KICAgIDxzcGFuIGlkPSJtb2RlLXRhZyI+PC9zcGFuPgogIDwvZGl2PgoKICA8ZGl2IGlkPSJvbmxpbmUtYmFkZ2UiPuKXjyDYotmG2YTYp9uM2YY8L2Rpdj4KICA8ZGl2IGlkPSJraWxsLWZlZWQiPjwvZGl2PgoKICA8ZGl2IGlkPSJ3YXZlLWJhbm5lciI+PC9kaXY+CiAgPGRpdiBpZD0iY3Jvc3NoYWlyIj48ZGl2IGNsYXNzPSJkb3QiPjwvZGl2PjwvZGl2PgogIDxkaXYgaWQ9ImhpdG1hcmtlciI+PC9kaXY+CiAgPGRpdiBpZD0iZG1nLWZsYXNoIj48L2Rpdj4KICA8ZGl2IGlkPSJtdXp6bGUtZmxhc2giPjwvZGl2PgoKICA8ZGl2IGlkPSJhbW1vLXdyYXAiIGNsYXNzPSJodWQtcGFuZWwiPgogICAgPGRpdiBjbGFzcz0ibGJsIj7ZhdmH2YXYp9iqPC9kaXY+CiAgICA8ZGl2IGNsYXNzPSJ2YWwiPjxzcGFuIGlkPSJhbW1vLW51bSI+MzA8L3NwYW4+PHNwYW4+LzMwPC9zcGFuPjwvZGl2PgogIDwvZGl2PgogIDxkaXYgaWQ9InJlbG9hZC10ZXh0Ij7Yr9ixINit2KfZhCDYtNin2LHamC4uLjwvZGl2PgoKICA8IS0tIFRvdWNoIGNvbnRyb2xzIC0tPgogIDxkaXYgaWQ9ImpveXN0aWNrLXpvbmUiPjwvZGl2PgogIDxkaXYgaWQ9ImpveS1iYXNlIj48L2Rpdj4KICA8ZGl2IGlkPSJqb3ktc3RpY2siPjwvZGl2PgogIDxkaXYgaWQ9Imxvb2stem9uZSI+PC9kaXY+CgogIDxkaXYgaWQ9InJlbG9hZC1idG4iIGNsYXNzPSJjdHJsLWJ0biI+4p+zPGJyPti02KfYsdqYPC9kaXY+CiAgPGRpdiBpZD0ic2hvb3QtYnRuIiBjbGFzcz0iY3RybC1idG4iPvCflKs8YnI+2LTZhNuM2qk8L2Rpdj4KCgogIDwhLS0gR1VOIFNFTEVDVCAtLT4KICA8ZGl2IGlkPSJndW4tc2VsZWN0IiBjbGFzcz0ib3ZlcmxheSI+CiAgICA8aDEgc3R5bGU9ImZvbnQtc2l6ZToyMHB4OyI+8J+UqyDYp9mG2KrYrtin2Kgg2LPZhNin2K08L2gxPgogICAgPGRpdiBzdHlsZT0iZm9udC1mYW1pbHk6J09yYml0cm9uJyxzYW5zLXNlcmlmOyBmb250LXNpemU6MTFweDsgY29sb3I6dmFyKC0tYW1iZXIpOyI+8J+qmSDYs9qp2Yc6IDxzcGFuIGlkPSJndW4tY29pbnMtZGlzcGxheSI+MDwvc3Bhbj48L2Rpdj4KICAgIDxkaXYgY2xhc3M9Imd1bi1ncmlkIiBpZD0iZ3VuLWdyaWQiPjwvZGl2PgogICAgPGRpdiBjbGFzcz0iYnRuLXJvdyIgc3R5bGU9Im1hcmdpbi10b3A6OHB4OyI+CiAgICAgIDxidXR0b24gY2xhc3M9ImJpZy1idG4iIGlkPSJndW4tY29uZmlybS1idG4iPtmI2KfYsdivINmG2KjYsdivINi02Ygg4pqU77iPPC9idXR0b24+CiAgICAgIDxidXR0b24gY2xhc3M9Imdob3N0LWJ0biIgaWQ9Imd1bi1zaG9wLWJ0biI+8J+bkiDZgdix2YjYtNqv2KfZhzwvYnV0dG9uPgogICAgICA8YnV0dG9uIGNsYXNzPSJnaG9zdC1idG4iIGlkPSJndW4tYmFjay1idG4iPuKGkCDYqNin2LLar9i02Ko8L2J1dHRvbj4KICAgIDwvZGl2PgogIDwvZGl2PgoKICA8IS0tIFNIT1AgLS0+CiAgPGRpdiBpZD0ic2hvcC1zY3JlZW4iIGNsYXNzPSJvdmVybGF5Ij4KICAgIDxoMSBzdHlsZT0iZm9udC1zaXplOjIwcHg7Ij7wn5uSINmB2LHZiNi02q/Yp9mHINiz2YTYp9itPC9oMT4KICAgIDxkaXYgc3R5bGU9ImZvbnQtZmFtaWx5OidPcmJpdHJvbicsc2Fucy1zZXJpZjsgZm9udC1zaXplOjEzcHg7IGNvbG9yOnZhcigtLWFtYmVyKTsgbWFyZ2luLXRvcDotOHB4OyI+8J+qmSDZhdmI2KzZiNiv24w6IDxzcGFuIGlkPSJzaG9wLWNvaW5zLWRpc3BsYXkiPjA8L3NwYW4+PC9kaXY+CiAgICA8ZGl2IGlkPSJzaG9wLWxpc3QiIHN0eWxlPSJkaXNwbGF5OmZsZXg7IGZsZXgtZGlyZWN0aW9uOmNvbHVtbjsgZ2FwOjEwcHg7IHdpZHRoOjEwMCU7IGFsaWduLWl0ZW1zOmNlbnRlcjsgbWF4LWhlaWdodDo2MHZoOyBvdmVyZmxvdy15OmF1dG87IHBhZGRpbmc6NHB4IDA7Ij48L2Rpdj4KICAgIDxidXR0b24gY2xhc3M9Imdob3N0LWJ0biIgaWQ9InNob3AtYmFjay1idG4iIHN0eWxlPSJtYXJnaW4tdG9wOjhweDsiPuKGkCDYqNin2LLar9i02Ko8L2J1dHRvbj4KICA8L2Rpdj4KCiAgPCEtLSBNSU5JTUFQIC0tPgogIDxkaXYgaWQ9Im1pbmltYXAiPjxjYW52YXMgaWQ9Im1pbmltYXBDYW52YXMiIHdpZHRoPSIxMzAiIGhlaWdodD0iMTMwIj48L2NhbnZhcz48L2Rpdj4KCiAgPCEtLSBDT0lOIEhVRCAtLT4KICA8ZGl2IGlkPSJjb2luLWh1ZCIgY2xhc3M9Imh1ZC1wYW5lbCI+8J+qmSA8c3BhbiBpZD0iY29pbi1odWQtdmFsIj4wPC9zcGFuPjwvZGl2PgoKICA8IS0tIEdVTiBIVUQgLS0+CiAgPGRpdiBpZD0iZ3VuLWh1ZCIgY2xhc3M9Imh1ZC1wYW5lbCI+CiAgICA8ZGl2IGNsYXNzPSJnbmFtZSIgaWQ9Imd1bi1odWQtbmFtZSI+2LHYp9uM2YHZhDwvZGl2PgogICAgPGRpdiBpZD0iZ3VuLWh1ZC1tb2RlIiBzdHlsZT0iZm9udC1zaXplOjlweDsgY29sb3I6IzhhYTsgbWFyZ2luLXRvcDoxcHg7Ij48L2Rpdj4KICA8L2Rpdj4KCiAgPCEtLSA9PT09PSBNQUlOIE1FTlUgPT09PT0gLS0+CiAgPGRpdiBpZD0ibWFpbi1tZW51IiBjbGFzcz0ib3ZlcmxheSI+CiAgICA8aDE+2qnYp9mG2KrYsSDYrtix2b7ZhNmG2q88L2gxPgogICAgPGRpdiBjbGFzcz0ic3VidGl0bGUiPkNPVU5URVIgS0hBUlBBTEFORzwvZGl2PgogICAgPHA+2YjYp9ix2K8g2YXZhti32YLZhyDZhtio2LHYryDYtNmILiDYotmG2YTYp9uM2YYg2KjYpyDbjNin2LHYqiDYqNis2YbaryDbjNinINiq2YbZh9inINio2KfbjNiz2KohPC9wPgogICAgPGRpdiBjbGFzcz0iYnRuLXJvdyI+CiAgICAgIDxidXR0b24gaWQ9InRvLW1vZGUtc2VsZWN0LWJ0biIgY2xhc3M9ImJpZy1idG4iPvCfjq4g2KraqeKAjNmG2YHYsdmHPC9idXR0b24+CiAgICAgIDxidXR0b24gaWQ9InRvLW9ubGluZS1idG4iIGNsYXNzPSJncmVlbi1idG4iPvCfjJAg2KLZhtmE2KfbjNmGINiv2YjZhtmB2LHZhzwvYnV0dG9uPgogICAgPC9kaXY+CiAgPC9kaXY+CgogIDwhLS0gPT09PT0gT05MSU5FIFNDUkVFTiA9PT09PSAtLT4KICA8ZGl2IGlkPSJtdWx0aS1zY3JlZW4iIGNsYXNzPSJvdmVybGF5Ij4KICAgIDxoMSBzdHlsZT0iZm9udC1zaXplOjIycHg7Ij7wn4yQINio2KfYstuMINii2YbZhNin24zZhjwvaDE+CiAgICA8ZGl2IGNsYXNzPSJtdWx0aS1jYXJkIiBpZD0iY3JlYXRlU2VjdGlvbiI+CiAgICAgIDxoMz7wn46uINiz2KfYrtiqINin2KrYp9mCPC9oMz4KICAgICAgPGRpdiBzdHlsZT0iZm9udC1zaXplOjEycHg7IGNvbG9yOiM4YWE7Ij7Yp9uM2YYg2qnYryDYsdmIINio2LHYp9uMINiv2YjYs9iq2Kog2KjZgdix2LPYqjo8L2Rpdj4KICAgICAgPGRpdiBjbGFzcz0icm9vbS1jb2RlLWJveCIgaWQ9Im15Um9vbUNvZGUiIG9uY2xpY2s9ImNvcHlSb29tQ29kZSgpIj4KICAgICAgICA8c3BhbiBpZD0iY29kZVRleHQiPi4uLjwvc3Bhbj4KICAgICAgICA8c3BhbiBjbGFzcz0iY29weS1oaW50Ij7wn5GGINio2LHYp9uMINqp2b7bjCDYqNiy2YY8L3NwYW4+CiAgICAgIDwvZGl2PgogICAgICA8YnV0dG9uIGNsYXNzPSJiaWctYnRuIiBpZD0iY29weUxpbmtCdG4iIGRpc2FibGVkIHN0eWxlPSJmb250LXNpemU6MTFweDsgcGFkZGluZzoxMHB4IDE4cHg7Ij7wn5SXINqp2b7bjCDZhNuM2YbaqSDYr9i52YjYqjwvYnV0dG9uPgogICAgPC9kaXY+CiAgICA8ZGl2IHN0eWxlPSJjb2xvcjojNWE3NDgwOyBmb250LXNpemU6MTNweDsiPuKAlCDbjNinIOKAlDwvZGl2PgogICAgPGRpdiBjbGFzcz0ibXVsdGktY2FyZCIgaWQ9ImpvaW5TZWN0aW9uIj4KICAgICAgPGgzPvCflJcg2YjYsdmI2K8g2KjZhyDYp9iq2KfZgiDYr9mI2LPYqjwvaDM+CiAgICAgIDxpbnB1dCBjbGFzcz0iaW5wdXQtZmllbGQiIGlkPSJqb2luQ29kZUlucHV0IiBwbGFjZWhvbGRlcj0i2qnYryDbtiDYsdmC2YXbjCDYr9mI2LPYqtiqIiBtYXhsZW5ndGg9IjYiIHR5cGU9InRleHQiIGlucHV0bW9kZT0ibnVtZXJpYyI+CiAgICAgIDxidXR0b24gY2xhc3M9ImJpZy1idG4iIGlkPSJqb2luQnRuIj7ZiNi12YQg2LTZiDwvYnV0dG9uPgogICAgPC9kaXY+CiAgICA8ZGl2IGlkPSJzdGF0dXNNc2ciPjwvZGl2PgogICAgPGJ1dHRvbiBjbGFzcz0iZ2hvc3QtYnRuIiBpZD0ibXVsdGlCYWNrQnRuIj7ihpAg2KjYp9iy2q/YtNiqPC9idXR0b24+CiAgPC9kaXY+CgogIDwhLS0gPT09PT0gT05MSU5FIExPQkJZID09PT09IC0tPgogIDxkaXYgaWQ9ImxvYmJ5LXNjcmVlbiIgY2xhc3M9Im92ZXJsYXkiPgogICAgPGgxIHN0eWxlPSJmb250LXNpemU6MjBweDsiPvCfm4vvuI8g2YTYp9io24wg2KLZhtmE2KfbjNmGPC9oMT4KICAgIDxkaXYgaWQ9ImxvYmJ5LWNoYXQtbG9nIiBjbGFzcz0ibG9iYnktY2hhdC1sb2ciPjwvZGl2PgogICAgPGRpdiBjbGFzcz0ibG9iYnktZW1vdGUtcm93Ij4KICAgICAgPGJ1dHRvbiBjbGFzcz0iZW1vdGUtYnRuIiBkYXRhLWVtb3RlPSLwn5GNIj7wn5GNPC9idXR0b24+CiAgICAgIDxidXR0b24gY2xhc3M9ImVtb3RlLWJ0biIgZGF0YS1lbW90ZT0i8J+UpSI+8J+UpTwvYnV0dG9uPgogICAgICA8YnV0dG9uIGNsYXNzPSJlbW90ZS1idG4iIGRhdGEtZW1vdGU9IvCfmIIiPvCfmII8L2J1dHRvbj4KICAgICAgPGJ1dHRvbiBjbGFzcz0iZW1vdGUtYnRuIiBkYXRhLWVtb3RlPSLwn5ixIj7wn5ixPC9idXR0b24+CiAgICAgIDxidXR0b24gY2xhc3M9ImVtb3RlLWJ0biIgZGF0YS1lbW90ZT0i8J+SqiI+8J+SqjwvYnV0dG9uPgogICAgICA8YnV0dG9uIGNsYXNzPSJlbW90ZS1idG4iIGRhdGEtZW1vdGU9IvCfjq8iPvCfjq88L2J1dHRvbj4KICAgICAgPGJ1dHRvbiBjbGFzcz0iZW1vdGUtYnRuIiBkYXRhLWVtb3RlPSLwn5iiIj7wn5iiPC9idXR0b24+CiAgICAgIDxidXR0b24gY2xhc3M9ImVtb3RlLWJ0biIgZGF0YS1lbW90ZT0i8J+RgCI+8J+RgDwvYnV0dG9uPgogICAgPC9kaXY+CiAgICA8ZGl2IGNsYXNzPSJsb2JieS1pbnB1dC1yb3ciPgogICAgICA8aW5wdXQgY2xhc3M9ImlucHV0LWZpZWxkIiBpZD0ibG9iYnlDaGF0SW5wdXQiIHBsYWNlaG9sZGVyPSLZvtuM2KfZhS4uLiIgbWF4bGVuZ3RoPSIxMjAiIHN0eWxlPSJmb250LXNpemU6MTRweDsgbGV0dGVyLXNwYWNpbmc6MDsgdGV4dC1hbGlnbjpyaWdodDsiPgogICAgICA8YnV0dG9uIGNsYXNzPSJiaWctYnRuIiBpZD0ibG9iYnlTZW5kQnRuIiBzdHlsZT0iZm9udC1zaXplOjExcHg7IHBhZGRpbmc6MTBweCAxNnB4OyI+2KfYsdiz2KfZhDwvYnV0dG9uPgogICAgPC9kaXY+CiAgICA8YnV0dG9uIGNsYXNzPSJncmVlbi1idG4iIGlkPSJsb2JieUhvc3RDb250aW51ZUJ0biI+4pa2INin2K/Yp9mF2Ycg2KjZhyDYp9mG2KrYrtin2Kgg2K3Yp9mE2Kog2KjYp9iy24w8L2J1dHRvbj4KICAgIDxkaXYgY2xhc3M9InN0YXQiIGlkPSJsb2JieVdhaXRNc2ciIHN0eWxlPSJkaXNwbGF5Om5vbmU7Ij7ij7Mg2YXZhtiq2LjYsSDYtNix2YjYuSDYqNin2LLbjCDYqtmI2LPYtyDZh9in2LPYqi4uLjwvZGl2PgogICAgPGJ1dHRvbiBjbGFzcz0iZ2hvc3QtYnRuIiBpZD0ibG9iYnlCYWNrQnRuIj7ihpAg2K7YsdmI2Kwg2KfYsiDZhNin2KjbjDwvYnV0dG9uPgogIDwvZGl2PgoKICA8IS0tID09PT09IE1PREUgU0VMRUNUID09PT09IC0tPgogIDxkaXYgaWQ9Im1vZGUtc2VsZWN0IiBjbGFzcz0ib3ZlcmxheSI+CiAgICA8aDEgc3R5bGU9ImZvbnQtc2l6ZToyMnB4OyI+24zaqSDZhdmI2K8g2KfZhtiq2K7Yp9ioINqp2YY8L2gxPgogICAgPGRpdiBjbGFzcz0iY2FyZC1ncmlkIj4KICAgICAgPGRpdiBjbGFzcz0iY2FyZCIgZGF0YS1tb2RlPSJ6b21iaWUiPgogICAgICAgIDxkaXYgY2xhc3M9ImljIj7wn6efPC9kaXY+CiAgICAgICAgPGgzPtmF2YjYryDYstin2YXYqNuMPC9oMz4KICAgICAgICA8cD7ZhdmI2KzigIzZh9in24wg2b7bjOKAjNiv2LHZvtuMINiy2KfZhdio24wg2KfYsiDZh9ixINi32LHZgSDZhduM2KfZhi4g2KrYpyDYrNin24zbjCDaqdmHINmF24zigIzYqtmI2YbbjCDYr9mI2KfZhSDYqNuM2KfYsSE8L3A+CiAgICAgICAgPGRpdiBjbGFzcz0ic3dhdGNoIiBzdHlsZT0iYmFja2dyb3VuZDpsaW5lYXItZ3JhZGllbnQoOTBkZWcsIzNmN2QzZiwjNmZhZTVhKTsiPjwvZGl2PgogICAgICA8L2Rpdj4KICAgICAgPGRpdiBjbGFzcz0iY2FyZCIgZGF0YS1tb2RlPSJhc3NhdWx0Ij4KICAgICAgICA8ZGl2IGNsYXNzPSJpYyI+8J+qljwvZGl2PgogICAgICAgIDxoMz7ZhdmI2K8g2KrbjNix2KfZhtiv2KfYstuMPC9oMz4KICAgICAgICA8cD7Yr9i02YXZhtin24wg2YXYs9mE2K0g2b7YtNiqINiz2Ybar9ixLiDaqdin2YjYsSDYqNqv24zYsSDZiCDZh9mF2Ycg2LHZiCDYrdiw2YEg2qnZhiE8L3A+CiAgICAgICAgPGRpdiBjbGFzcz0ic3dhdGNoIiBzdHlsZT0iYmFja2dyb3VuZDpsaW5lYXItZ3JhZGllbnQoOTBkZWcsIzU1NTg1YywjOWFhMGE1KTsiPjwvZGl2PgogICAgICA8L2Rpdj4KICAgIDwvZGl2PgogICAgPGRpdiBjbGFzcz0iYmFjay1yb3ciPjxidXR0b24gY2xhc3M9Imdob3N0LWJ0biIgaWQ9Im1vZGUtYmFjay1idG4iPuKGkCDYqNin2LLar9i02Ko8L2J1dHRvbj48L2Rpdj4KICA8L2Rpdj4KCiAgPCEtLSA9PT09PSBNQVAgU0VMRUNUID09PT09IC0tPgogIDxkaXYgaWQ9Im1hcC1zZWxlY3QiIGNsYXNzPSJvdmVybGF5Ij4KICAgIDxoMSBzdHlsZT0iZm9udC1zaXplOjIycHg7Ij7bjNqpINmG2YLYtNmHINin2YbYqtiu2KfYqCDaqdmGPC9oMT4KICAgIDxkaXYgY2xhc3M9ImNhcmQtZ3JpZCIgaWQ9Im1hcC1jYXJkLWdyaWQiPjwvZGl2PgogICAgPGRpdiBjbGFzcz0iYmFjay1yb3ciPjxidXR0b24gY2xhc3M9Imdob3N0LWJ0biIgaWQ9Im1hcC1iYWNrLWJ0biI+4oaQINio2KfYstqv2LTYqjwvYnV0dG9uPjwvZGl2PgogIDwvZGl2PgoKICA8IS0tID09PT09IFZJQ1RPUlkgPT09PT0gLS0+CiAgPGRpdiBpZD0idmljdG9yeS1zY3JlZW4iIGNsYXNzPSJvdmVybGF5Ij4KICAgIDxoMSBpZD0idmljdG9yeS10aXRsZSIgc3R5bGU9ImNvbG9yOnZhcigtLWdyZWVuKTt0ZXh0LXNoYWRvdzowIDAgMThweCByZ2JhKDk0LDI1NSwxNDMsMC41KTsiPtm+24zYsdmI2LIg2LTYr9uMITwvaDE+CiAgICA8cCBjbGFzcz0ic3RhdCIgaWQ9InZpY3Rvcnktc3RhdHMiPuKAlDwvcD4KICAgIDxkaXYgY2xhc3M9ImJ0bi1yb3ciPgogICAgICA8YnV0dG9uIGlkPSJjb250aW51ZS1idG4iIGNsYXNzPSJiaWctYnRuIiBzdHlsZT0iZGlzcGxheTpub25lOyI+2KfYr9in2YXZhyDZhtio2LHYrzwvYnV0dG9uPgogICAgICA8YnV0dG9uIGlkPSJ2aWN0b3J5LXJldHJ5LWJ0biIgY2xhc3M9Imdob3N0LWJ0biI+2KrZhNin2LQg2K/ZiNio2KfYsdmHPC9idXR0b24+CiAgICAgIDxidXR0b24gaWQ9InZpY3RvcnktbWVudS1idG4iIGNsYXNzPSJnaG9zdC1idG4iPtmF2YbZiNuMINin2LXZhNuMPC9idXR0b24+CiAgICA8L2Rpdj4KICA8L2Rpdj4KCiAgPCEtLSA9PT09PSBHQU1FIE9WRVIgPT09PT0gLS0+CiAgPGRpdiBpZD0iZ2FtZW92ZXItc2NyZWVuIiBjbGFzcz0ib3ZlcmxheSI+CiAgICA8aDEgc3R5bGU9ImNvbG9yOnZhcigtLXJlZCk7dGV4dC1zaGFkb3c6MCAwIDE4cHggcmdiYSgyNTUsNjAsNjAsMC41KTsiPtin2LIg2b7Yp9uMINiv2LHYotmF2K/bjDwvaDE+CiAgICA8cCBjbGFzcz0ic3RhdCIgaWQ9ImRlZmVhdC1zdGF0cyI+4oCUPC9wPgogICAgPGRpdiBjbGFzcz0iYnRuLXJvdyI+CiAgICAgIDxidXR0b24gaWQ9ImRlZmVhdC1yZXRyeS1idG4iIGNsYXNzPSJiaWctYnRuIj7YqtmE2KfYtCDYr9mI2KjYp9ix2Yc8L2J1dHRvbj4KICAgICAgPGJ1dHRvbiBpZD0iZGVmZWF0LW1lbnUtYnRuIiBjbGFzcz0iZ2hvc3QtYnRuIj7ZhdmG2YjbjCDYp9i12YTbjDwvYnV0dG9uPgogICAgPC9kaXY+CiAgPC9kaXY+CjwvZGl2PgoKPHNjcmlwdD4KKGZ1bmN0aW9uKCl7CiJ1c2Ugc3RyaWN0IjsKCi8qID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PQogICBDT05GSUcKICAgPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09ICovCmNvbnN0IEFSRU5BX0hBTEYgPSA0MjsKY29uc3QgUExBWUVSX0hFSUdIVCA9IDEuNjU7CmNvbnN0IFBMQVlFUl9SQURJVVMgPSAwLjQ1Owpjb25zdCBNT1ZFX1NQRUVEID0gNi4yOwpjb25zdCBNQUdfU0laRSA9IDMwOwpjb25zdCBSRUxPQURfVElNRSA9IDE2MDA7CmNvbnN0IEZJUkVfQ09PTERPV04gPSAxMzA7CmNvbnN0IEVORU1ZX0JBU0VfU1BFRUQgPSAxLjc7CmNvbnN0IEVORU1ZX0FUVEFDS19SQU5HRSA9IDIuNjsKY29uc3QgRU5FTVlfRFBTID0gOTsKY29uc3QgU09MRElFUl9SQU5HRSA9IDM0Owpjb25zdCBIUF9SRUdFTiA9IDMuNTsKY29uc3QgTUFYX0hQID0gMTAwOwpjb25zdCBaT01CSUVfVklDVE9SWV9XQVZFID0gMTA7CmNvbnN0IFBFRVJfU0lHTkFMX0hPU1QgPSB7IGhvc3Q6ICcwLnBlZXJqcy5jb20nLCBwb3J0OiA0NDMsIHBhdGg6ICcvJywgc2VjdXJlOiB0cnVlIH07CmNvbnN0IFNZTkNfSU5URVJWQUwgPSA2MDsgLy8gbXMKCi8qID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PQogICBNQVBTCiAgID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PSAqLwpjb25zdCBNQVBTID0gWwogIHsKICAgIGlkOidkZXNlcnQnLCBuYW1lOifYtdit2LHYp9uMINiz2YjYstin2YYnLCBkZXNjOifZgdi22KfbjCDYqNin2LIg2KjYpyDahtmG2K8g2LPZhtqv2LEg2LTZhtuMINm+2LHYp9qp2YbYr9mHJywKICAgIHNreToweDZmYjZkOSwgZm9nOjB4NmZiNmQ5LCBmb2dOZWFyOjI2LCBmb2dGYXI6OTUsCiAgICBncm91bmQ6MHhDMkIyODAsIHdhbGw6MHg0YTQ1MzgsIG9ic3RhY2xlQ29sb3I6MHg4YTZkM2IsCiAgICBvYnN0YWNsZXM6WwogICAgICB7eDo4LHo6NSx3OjMsZDozLGg6Mi4wfSx7eDotMTAsejotNix3OjQsZDoyLGg6Mi4wfSx7eDowLHo6MTYsdzo2LGQ6MixoOjIuNH0sCiAgICAgIHt4Oi0xNix6OjksdzoyLGQ6NSxoOjIuMH0se3g6MTUsejotMTMsdzozLGQ6MyxoOjIuMH0se3g6LTYsejotMTksdzo1LGQ6MixoOjIuMH0sCiAgICAgIHt4OjIwLHo6MTQsdzoyLjUsZDoyLjUsaDoxLjh9LHt4Oi0yMix6Oi0yLHc6MyxkOjMsaDoyLjJ9LAogICAgXSwKICAgIGVuZW15U3Bhd25zOlt7eDo5LHo6LTR9LHt4Oi0xMSx6Ojd9LHt4OjAsejotMTd9LHt4Oi0xNyx6Oi0xMH0se3g6MTYsejoxM30se3g6LTUsejoyMH0se3g6MjMsejotMTV9LHt4Oi0yMyx6OjF9XQogIH0sCiAgewogICAgaWQ6J2NpdHknLCBuYW1lOifYtNmH2LEg2YXYqtix2YjaqdmHJywgZGVzYzon2LPYp9iu2KrZhdin2YbigIzZh9in24wg2KjZhNmG2K/YjCDYr9uM2K8g2qnZiNiq2KfZh+KAjNiq2LHYjCDZhtio2LHYryDZgdi02LHYr9mHJywKICAgIHNreToweDhiOTdhMywgZm9nOjB4OTdhM2FkLCBmb2dOZWFyOjIwLCBmb2dGYXI6NzgsCiAgICBncm91bmQ6MHg2YjZmNzMsIHdhbGw6MHgzYTNkNDAsIG9ic3RhY2xlQ29sb3I6MHg1NTU4NWMsCiAgICBvYnN0YWNsZXM6WwogICAgICB7eDo2LHo6Nix3OjQsZDo0LGg6NX0se3g6LTgsejo4LHc6NSxkOjMsaDo2fSx7eDowLHo6LTEyLHc6OCxkOjMsaDo0fSwKICAgICAge3g6LTE2LHo6LTEwLHc6MyxkOjYsaDo1fSx7eDoxNSx6Oi00LHc6MyxkOjgsaDo1fSx7eDotNCx6OjE5LHc6NixkOjMsaDo0fSwKICAgICAge3g6MjEsejoxOCx3OjQsZDo0LGg6NX0se3g6LTIzLHo6Mix3OjMsZDozLGg6Nn0se3g6MTEsejotMjMsdzo1LGQ6MyxoOjR9LAogICAgXSwKICAgIGVuZW15U3Bhd25zOlt7eDo3LHo6LTd9LHt4Oi05LHo6LTd9LHt4OjAsejoxMn0se3g6LTE3LHo6MTF9LHt4OjE2LHo6Nn0se3g6LTQsejotMTl9LHt4OjIxLHo6LTE4fSx7eDotMjQsejotM30se3g6MTIsejoyM31dCiAgfSwKICB7CiAgICBpZDonYmFzZScsIG5hbWU6J9m+2KfbjNqv2KfZhyDYqNix2YHbjCcsIGRlc2M6J9iz2Ybar9ix2YfYp9uMINqp2YXigIzYp9ix2KrZgdin2LnYjCDYqtuM2LHYsdizINio2KfYsiDZiCDYrti32LHZhtin2qknLAogICAgc2t5OjB4YjlkNGUwLCBmb2c6MHhjZmUzZWMsIGZvZ05lYXI6MjAsIGZvZ0Zhcjo3NSwKICAgIGdyb3VuZDoweGU4ZWVmMiwgd2FsbDoweDVhNjc3MCwgb2JzdGFjbGVDb2xvcjoweDM5NDU1MCwKICAgIG9ic3RhY2xlczpbCiAgICAgIHt4OjUsejowLHc6NixkOjIsaDoyLjJ9LHt4Oi02LHo6NCx3OjIsZDo2LGg6Mi4yfSx7eDowLHo6LTEzLHc6MTAsZDoyLGg6Mi41fSwKICAgICAge3g6LTE4LHo6LTgsdzozLGQ6MyxoOjJ9LHt4OjE4LHo6LTYsdzozLGQ6MyxoOjJ9LHt4Oi0xMCx6OjE2LHc6NCxkOjIsaDoyfSwKICAgICAge3g6MTIsejoxNCx3OjIsZDo0LGg6Mn0se3g6MCx6OjI1LHc6OCxkOjIsaDoyLjJ9LAogICAgXSwKICAgIGVuZW15U3Bhd25zOlt7eDo2LHo6OH0se3g6LTcsejotNX0se3g6MCx6OjV9LHt4Oi0xOSx6OjF9LHt4OjE5LHo6Mn0se3g6LTExLHo6MjF9LHt4OjEzLHo6OH0se3g6Mix6Oi0yMn1dCiAgfSwKXTsKCi8qID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PQogICBBVURJTyBFTkdJTkUKICAgPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09ICovCmxldCBhY3R4ID0gbnVsbCwgc2Z4R2FpbiA9IG51bGw7CgpmdW5jdGlvbiBlbnN1cmVBdWRpbygpewogIGlmKGFjdHgpIHJldHVybjsKICB0cnl7CiAgICBhY3R4ID0gbmV3ICh3aW5kb3cuQXVkaW9Db250ZXh0IHx8IHdpbmRvdy53ZWJraXRBdWRpb0NvbnRleHQpKCk7CiAgICBzZnhHYWluID0gYWN0eC5jcmVhdGVHYWluKCk7IHNmeEdhaW4uZ2Fpbi52YWx1ZSA9IDAuNzsgc2Z4R2Fpbi5jb25uZWN0KGFjdHguZGVzdGluYXRpb24pOwogIH1jYXRjaChlKXt9Cn0KCmZ1bmN0aW9uIHRvbmUoZnJlcSwgZHVyLCBvcHRzKXsKICBpZighYWN0eCkgcmV0dXJuOwogIG9wdHMgPSBvcHRzIHx8IHt9OwogIGNvbnN0IHQwID0gYWN0eC5jdXJyZW50VGltZSArIChvcHRzLmRlbGF5IHx8IDApOwogIGNvbnN0IG9zYyA9IGFjdHguY3JlYXRlT3NjaWxsYXRvcigpLCBnID0gYWN0eC5jcmVhdGVHYWluKCk7CiAgb3NjLnR5cGUgPSBvcHRzLnR5cGUgfHwgJ3NxdWFyZSc7CiAgb3NjLmZyZXF1ZW5jeS5zZXRWYWx1ZUF0VGltZShmcmVxLCB0MCk7CiAgaWYob3B0cy5zbGlkZVRvKSBvc2MuZnJlcXVlbmN5LmV4cG9uZW50aWFsUmFtcFRvVmFsdWVBdFRpbWUoTWF0aC5tYXgob3B0cy5zbGlkZVRvLDEpLCB0MCtkdXIpOwogIGcuZ2Fpbi5zZXRWYWx1ZUF0VGltZSgwLjAwMDEsIHQwKTsKICBnLmdhaW4uZXhwb25lbnRpYWxSYW1wVG9WYWx1ZUF0VGltZShvcHRzLmdhaW4gfHwgMC4xNSwgdDArMC4wMSk7CiAgZy5nYWluLmV4cG9uZW50aWFsUmFtcFRvVmFsdWVBdFRpbWUoMC4wMDAxLCB0MCtkdXIpOwogIG9zYy5jb25uZWN0KGcpOyBnLmNvbm5lY3Qoc2Z4R2Fpbik7CiAgb3NjLnN0YXJ0KHQwKTsgb3NjLnN0b3AodDArZHVyKzAuMDUpOwp9CgpmdW5jdGlvbiBub2lzZUJ1cnN0KGR1ciwgb3B0cyl7CiAgaWYoIWFjdHgpIHJldHVybjsKICBvcHRzID0gb3B0cyB8fCB7fTsKICBjb25zdCB0MCA9IGFjdHguY3VycmVudFRpbWUgKyAob3B0cy5kZWxheSB8fCAwKTsKICBjb25zdCBsZW4gPSBNYXRoLm1heCgxLCBNYXRoLmZsb29yKGFjdHguc2FtcGxlUmF0ZSAqIGR1cikpOwogIGNvbnN0IGJ1ZiA9IGFjdHguY3JlYXRlQnVmZmVyKDEsIGxlbiwgYWN0eC5zYW1wbGVSYXRlKTsKICBjb25zdCBkYXRhID0gYnVmLmdldENoYW5uZWxEYXRhKDApOwogIGZvcihsZXQgaT0wO2k8bGVuO2krKykgZGF0YVtpXSA9IChNYXRoLnJhbmRvbSgpKjItMSkqKDEtaS9sZW4pOwogIGNvbnN0IHNyYyA9IGFjdHguY3JlYXRlQnVmZmVyU291cmNlKCk7IHNyYy5idWZmZXIgPSBidWY7CiAgY29uc3QgZmx0ID0gYWN0eC5jcmVhdGVCaXF1YWRGaWx0ZXIoKTsgZmx0LnR5cGU9J2xvd3Bhc3MnOyBmbHQuZnJlcXVlbmN5LnZhbHVlID0gMjUwMDsKICBjb25zdCBnID0gYWN0eC5jcmVhdGVHYWluKCk7CiAgZy5nYWluLnNldFZhbHVlQXRUaW1lKG9wdHMuZ2FpbiB8fCAwLjMsIHQwKTsKICBnLmdhaW4uZXhwb25lbnRpYWxSYW1wVG9WYWx1ZUF0VGltZSgwLjAwMDEsIHQwK2R1cik7CiAgc3JjLmNvbm5lY3QoZmx0KTsgZmx0LmNvbm5lY3QoZyk7IGcuY29ubmVjdChzZnhHYWluKTsKICBzcmMuc3RhcnQodDApOyBzcmMuc3RvcCh0MCtkdXIrMC4wNSk7Cn0KCi8vIC0tLSBHVU5TSE9UOiByZWFsaXN0aWMgMy1sYXllciBzb3VuZCAtLS0KZnVuY3Rpb24gc2Z4R3Vuc2hvdCgpewogIGlmKCFhY3R4KSByZXR1cm47CiAgLy8g2YXaqdin2YbbjNiy2YU6INmG2YjbjNiyINin2YbZgdis2KfYsSArINiq2YjZhiDaqdmFICsg2K/Zhtio2KfZhNmHCiAgbm9pc2VCdXJzdCgwLjA3LCB7Z2FpbjowLjU1fSk7CiAgbm9pc2VCdXJzdCgwLjE0LCB7Z2FpbjowLjI4LCBkZWxheTowLjAxfSk7CiAgdG9uZSgxMjAsIDAuMTIsIHt0eXBlOidzYXd0b290aCcsIGdhaW46MC4yMiwgc2xpZGVUbzo0MH0pOwogIHRvbmUoMjgwLCAwLjA1LCB7dHlwZTonc3F1YXJlJywgZ2FpbjowLjEyLCBzbGlkZVRvOjYwfSk7Cn0KCmZ1bmN0aW9uIHNmeEJ1bGxldFdoaXooKXsKICB0b25lKDE4MDArTWF0aC5yYW5kb20oKSo0MDAsIDAuMDYsIHt0eXBlOidzaW5lJywgZ2FpbjowLjA4LCBzbGlkZVRvOjYwMH0pOwp9CgpmdW5jdGlvbiBzZnhSZWxvYWQoKXsKICAvLyDaqdmE24zaqSDaqdmE24zZvgogIG5vaXNlQnVyc3QoMC4wNCwge2dhaW46MC4zNX0pOwogIHNldFRpbWVvdXQoKCk9PnsgaWYoYWN0eCl7IG5vaXNlQnVyc3QoMC4wMywge2dhaW46MC4yOH0pOyB0b25lKDkwMCwwLjA0LHt0eXBlOidzcXVhcmUnLGdhaW46MC4xfSk7IH0gfSwgNDAwKTsKICBzZXRUaW1lb3V0KCgpPT57IGlmKGFjdHgpeyBub2lzZUJ1cnN0KDAuMDUsIHtnYWluOjAuNH0pOyB9IH0sIDEyMDApOwp9CgpmdW5jdGlvbiBzZnhIaXQoKXsKICBub2lzZUJ1cnN0KDAuMDksIHtnYWluOjAuMzV9KTsKICB0b25lKDIwMCwgMC4wOCwge3R5cGU6J3NxdWFyZScsIGdhaW46MC4xMiwgc2xpZGVUbzo2MH0pOwp9CgpmdW5jdGlvbiBzZnhLaWxsKCl7CiAgbm9pc2VCdXJzdCgwLjE4LCB7Z2FpbjowLjR9KTsKICB0b25lKDE0MCwgMC4xNCwge3R5cGU6J3Nhd3Rvb3RoJywgZ2FpbjowLjE1LCBzbGlkZVRvOjQwfSk7Cn0KCmZ1bmN0aW9uIHNmeFBsYXllckhpdCgpewogIG5vaXNlQnVyc3QoMC4yMiwge2dhaW46MC40NX0pOwogIHRvbmUoMTEwLCAwLjIsIHt0eXBlOidzaW5lJywgZ2FpbjowLjIsIHNsaWRlVG86NTB9KTsKfQoKZnVuY3Rpb24gc2Z4VGVhbW1hdGVGaXJlKCl7CiAgLy8g2LXYr9in24wg2KrbjNixINuM2KfYsSAo2qnZhduMINmF2KrZgdin2YjYqikKICBub2lzZUJ1cnN0KDAuMDYsIHtnYWluOjAuMjJ9KTsKICB0b25lKDE4MCwgMC4wOCwge3R5cGU6J3Nhd3Rvb3RoJywgZ2FpbjowLjEsIHNsaWRlVG86NTB9KTsKfQoKCi8qID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PQogICBHVU5TCiAgID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PSAqLwpjb25zdCBHVU5TID0gWwogIHsgaWQ6J3JpZmxlJywgICAgbmFtZTon2LHYp9uM2YHZhCcsICAgIGljb246J/CflKsnLCBwcmljZTowLCAgICBkbWc6MSwgICBtYWc6MzAsIHJlbG9hZDoxNjAwLCBjb29sZG93bjoxMzAsICBtb2RlOidhdXRvJywgIHJhbmdlOjk5OSwgc3ByZWFkOjAgfSwKICB7IGlkOidzaG90Z3VuJywgIG5hbWU6J9i02KfYqtqv2KfZhicsICAgaWNvbjon8J+SpScsIHByaWNlOjIwMCwgIGRtZzozLCAgIG1hZzo4LCAgcmVsb2FkOjIwMDAsIGNvb2xkb3duOjkwMCwgIG1vZGU6J3NpbmdsZScscmFuZ2U6MjAsICBzcHJlYWQ6NSwgcGVsbGV0czo2IH0sCiAgeyBpZDonc25pcGVyJywgICBuYW1lOifYp9iz2YbYp9uM2b7YsScsICBpY29uOifwn46vJywgcHJpY2U6MzUwLCAgZG1nOjUsICAgbWFnOjUsICByZWxvYWQ6MjIwMCwgY29vbGRvd246MTIwMCwgbW9kZTonc2luZ2xlJyxyYW5nZTo5OTksIHNwcmVhZDowLCBoZWFkc2hvdDp0cnVlIH0sCiAgeyBpZDonc21nJywgICAgICBuYW1lOifYp9iz2YXarycsICAgICBpY29uOifimqEnLCBwcmljZToxNTAsICBkbWc6MC43LCBtYWc6NDUsIHJlbG9hZDoxNDAwLCBjb29sZG93bjo3MCwgICBtb2RlOidhdXRvJywgIHJhbmdlOjk5OSwgc3ByZWFkOjEuNSB9LAogIHsgaWQ6J3Bpc3RvbCcsICAgbmFtZTon2b7bjNiz2KrZiNmEJywgICBpY29uOifwn5SwJywgcHJpY2U6MCwgICAgZG1nOjAuOCwgbWFnOjE1LCByZWxvYWQ6MTEwMCwgY29vbGRvd246MzAwLCAgbW9kZTonc2luZ2xlJyxyYW5nZTo5OTksIHNwcmVhZDowIH0sCl07CgpsZXQgY29pbnMgPSBwYXJzZUludChsb2NhbFN0b3JhZ2UuZ2V0SXRlbSgnY2twX2NvaW5zJyl8fCcwJyk7CmxldCBvd25lZEd1bnMgPSBKU09OLnBhcnNlKGxvY2FsU3RvcmFnZS5nZXRJdGVtKCdja3BfZ3VucycpfHwnWyJyaWZsZSIsInBpc3RvbCJdJyk7CmxldCBzZWxlY3RlZEd1bklkID0gbG9jYWxTdG9yYWdlLmdldEl0ZW0oJ2NrcF9lcXVpcCcpIHx8ICdyaWZsZSc7CmxldCBjdXJyZW50R3VuID0gR1VOU1swXTsKCmZ1bmN0aW9uIHNhdmVQcm9ncmVzcygpeyBsb2NhbFN0b3JhZ2Uuc2V0SXRlbSgnY2twX2NvaW5zJyxjb2lucyk7IGxvY2FsU3RvcmFnZS5zZXRJdGVtKCdja3BfZ3VucycsSlNPTi5zdHJpbmdpZnkob3duZWRHdW5zKSk7IGxvY2FsU3RvcmFnZS5zZXRJdGVtKCdja3BfZXF1aXAnLHNlbGVjdGVkR3VuSWQpOyB9CmZ1bmN0aW9uIGFkZENvaW5zKG4peyBjb2lucys9bjsgc2F2ZVByb2dyZXNzKCk7IHVwZGF0ZUNvaW5IVUQoKTsgfQpmdW5jdGlvbiB1cGRhdGVDb2luSFVEKCl7IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdjb2luLWh1ZC12YWwnKS50ZXh0Q29udGVudD1jb2luczsgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2d1bi1jb2lucy1kaXNwbGF5JykudGV4dENvbnRlbnQ9Y29pbnM7IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdzaG9wLWNvaW5zLWRpc3BsYXknKS50ZXh0Q29udGVudD1jb2luczsgfQoKZnVuY3Rpb24gYnVpbGRHdW5HcmlkKCl7CiAgY29uc3QgZ3JpZD1kb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZ3VuLWdyaWQnKTsgZ3JpZC5pbm5lckhUTUw9Jyc7CiAgR1VOUy5mb3JFYWNoKGc9PnsKICAgIGNvbnN0IG93bmVkPW93bmVkR3Vucy5pbmNsdWRlcyhnLmlkKTsKICAgIGNvbnN0IGNhcmQ9ZG9jdW1lbnQuY3JlYXRlRWxlbWVudCgnZGl2Jyk7CiAgICBjYXJkLmNsYXNzTmFtZT0nZ3VuLWNhcmQnKyhzZWxlY3RlZEd1bklkPT09Zy5pZD8nIHNlbGVjdGVkJzonJykrKG93bmVkPycnOicgbG9ja2VkJyk7CiAgICAKICAgIGlmKG93bmVkKXsgY2FyZC5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsKCk9Pnsgc2VsZWN0ZWRHdW5JZD1nLmlkOyBzYXZlUHJvZ3Jlc3MoKTsgYnVpbGRHdW5HcmlkKCk7IH0pOyB9CiAgICBncmlkLmFwcGVuZENoaWxkKGNhcmQpOwogIH0pOwogIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdndW4tY29pbnMtZGlzcGxheScpLnRleHRDb250ZW50PWNvaW5zOwp9CgpmdW5jdGlvbiBidWlsZFNob3AoKXsKICBjb25zdCBsaXN0PWRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdzaG9wLWxpc3QnKTsgbGlzdC5pbm5lckhUTUw9Jyc7CiAgR1VOUy5maWx0ZXIoZz0+Zy5wcmljZT4wKS5mb3JFYWNoKGc9PnsKICAgIGNvbnN0IG93bmVkPW93bmVkR3Vucy5pbmNsdWRlcyhnLmlkKTsKICAgIGNvbnN0IGl0ZW09ZG9jdW1lbnQuY3JlYXRlRWxlbWVudCgnZGl2Jyk7IGl0ZW0uY2xhc3NOYW1lPSdzaG9wLWl0ZW0nOwogICAgY29uc3Qgb3duZWRDbHMgPSBvd25lZCA/ICcgb3duZWQnIDogJyc7CiAgICBjb25zdCBkaXNhYmxlZEF0dHIgPSBvd25lZCA/ICdkaXNhYmxlZCcgOiAnJzsKICAgIGNvbnN0IGJ0bkxhYmVsID0gb3duZWQgPyAn4pyFINiv2KfYsdmFJyA6ICfwn6qZICcrZy5wcmljZTsKICAgIGNvbnN0IGJ0bj0nPGJ1dHRvbiBjbGFzcz0ic2ktYnRuJytvd25lZENscysnIiAnK2Rpc2FibGVkQXR0cisnIGRhdGEtaWQ9IicrZy5pZCsnIj4nK2J0bkxhYmVsKyc8L2J1dHRvbj4nOwogICAgaXRlbS5pbm5lckhUTUw9JzxkaXYgY2xhc3M9InNpLWljIj4nK2cuaWNvbisnPC9kaXY+PGRpdiBjbGFzcz0ic2ktaW5mbyI+PGRpdiBjbGFzcz0ic2ktbmFtZSI+JytnLm5hbWUrJzwvZGl2PjxkaXYgY2xhc3M9InNpLWRlc2MiPtii2LPbjNioOicrZy5kbWcrJyB8INiu2LTYp9ioOicrZy5tYWcrJyB8INiq2KPYrtuM2LE6JytnLmNvb2xkb3duKydtczwvZGl2PjwvZGl2PicrYnRuOwogICAgaWYoIW93bmVkKXsgaXRlbS5xdWVyeVNlbGVjdG9yKCdidXR0b24nKS5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsKCk9PnsgaWYoY29pbnM+PWcucHJpY2UpeyBhZGRDb2lucygtZy5wcmljZSk7IG93bmVkR3Vucy5wdXNoKGcuaWQpOyBidWlsZFNob3AoKTsgYnVpbGRHdW5HcmlkKCk7IH0gZWxzZSB7IGl0ZW0ucXVlcnlTZWxlY3RvcignYnV0dG9uJykudGV4dENvbnRlbnQ9J9qp2YUhJzsgc2V0VGltZW91dCgoKT0+YnVpbGRTaG9wKCksODAwKTsgfSB9KTsgfQogICAgbGlzdC5hcHBlbmRDaGlsZChpdGVtKTsKICB9KTsKICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnc2hvcC1jb2lucy1kaXNwbGF5JykudGV4dENvbnRlbnQ9Y29pbnM7Cn0KCi8qID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PQogICBQRUVSIC8gT05MSU5FCiAgID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PSAqLwpsZXQgcGVlciA9IG51bGwsIGNvbm4gPSBudWxsOwpsZXQgaXNPbmxpbmUgPSBmYWxzZSwgaXNIb3N0ID0gZmFsc2U7CmxldCBwMlN0YXRlID0geyB4OjAsIHo6MCwgeWF3OjAsIGhwOk1BWF9IUCwgYWxpdmU6dHJ1ZSB9OwpsZXQgcDJNZXNoID0gbnVsbDsKbGV0IGxhc3RTeW5jU2VudCA9IDA7CmxldCBvbmxpbmVSb29tQ29kZSA9ICcnOwoKZnVuY3Rpb24gc2V0T25saW5lQmFkZ2UobW9kZSwgdGV4dCl7CiAgY29uc3QgZWwgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnb25saW5lLWJhZGdlJyk7CiAgZWwuc3R5bGUuZGlzcGxheSA9ICdibG9jayc7CiAgZWwuY2xhc3NOYW1lID0gbW9kZTsKICBlbC50ZXh0Q29udGVudCA9ICfil48gJyArIHRleHQ7Cn0KCmZ1bmN0aW9uIHRyeVBlZXJIb3N0KGN1c3RvbUlkKXsKICByZXR1cm4gbmV3IFByb21pc2UoKHJlc29sdmUsIHJlamVjdCk9PnsKICAgIGNvbnN0IHAgPSBuZXcgUGVlcihjdXN0b21JZCwgeyAuLi5QRUVSX1NJR05BTF9IT1NULCBkZWJ1ZzowIH0pOwogICAgbGV0IGRvbmUgPSBmYWxzZTsKICAgIHAub24oJ29wZW4nLCAoaWQpPT57IGlmKCFkb25lKXsgZG9uZT10cnVlOyByZXNvbHZlKHtwZWVyOnAsIGlkfSk7IH0gfSk7CiAgICBwLm9uKCdlcnJvcicsIChlcnIpPT57IGlmKCFkb25lKXsgZG9uZT10cnVlOyBwLmRlc3Ryb3koKTsgcmVqZWN0KGVycik7IH0gfSk7CiAgICBzZXRUaW1lb3V0KCgpPT57IGlmKCFkb25lKXsgZG9uZT10cnVlOyBwLmRlc3Ryb3koKTsgcmVqZWN0KG5ldyBFcnJvcigndGltZW91dCcpKTsgfSB9LCAxMDAwMCk7CiAgfSk7Cn0KCmFzeW5jIGZ1bmN0aW9uIGluaXRQZWVyKGN1c3RvbUlkKXsKICB0cnl7IHJldHVybiBhd2FpdCB0cnlQZWVySG9zdChjdXN0b21JZCwgUEVFUl9TSUdOQUxfSE9TVCk7IH0KICBjYXRjaChlKXsgcmV0dXJuIGF3YWl0IHRyeVBlZXJIb3N0KGN1c3RvbUlkLCBQRUVSX1NJR05BTF9IT1NUKTsgfQp9CgpmdW5jdGlvbiBnZW5lcmF0ZUNvZGUoKXsKICByZXR1cm4gTWF0aC5mbG9vcigxMDAwMDArTWF0aC5yYW5kb20oKSo5MDAwMDApLnRvU3RyaW5nKCk7Cn0KCmFzeW5jIGZ1bmN0aW9uIHNldHVwT25saW5lQ3JlYXRlKCl7CiAgY29uc3QgY29kZSA9IGdlbmVyYXRlQ29kZSgpOwogIG9ubGluZVJvb21Db2RlID0gY29kZTsKICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnY29kZVRleHQnKS50ZXh0Q29udGVudCA9IGNvZGU7CiAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2NvcHlMaW5rQnRuJykuZGlzYWJsZWQgPSBmYWxzZTsKICBzZXRTdGF0dXMoJ9iv2LEg2KfZhtiq2LjYp9ixINiv2YjYs9iq2KouLi4nLCAnd2FpdCcpOwogIHNldE9ubGluZUJhZGdlKCd3YWl0aW5nJywgJ9mF2YbYqti42LEg24zYp9ixLi4uJyk7CgogIGlmKGNvbm4peyB0cnl7Y29ubi5jbG9zZSgpO31jYXRjaChlKXt9IGNvbm49bnVsbDsgfQogIGlmKHBlZXIpeyB0cnl7cGVlci5kZXN0cm95KCk7fWNhdGNoKGUpe30gcGVlcj1udWxsOyB9CgogIHRyeXsKICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IGluaXRQZWVyKCdja3AtJytjb2RlKTsKICAgIHBlZXIgPSByZXN1bHQucGVlcjsKICAgIHBlZXIub24oJ2Nvbm5lY3Rpb24nLCAoYyk9PnsKICAgICAgY29ubiA9IGM7CiAgICAgIGNvbm4ub24oJ29wZW4nLCAoKT0+ewogICAgICAgIGlzSG9zdCA9IHRydWU7IGlzT25saW5lID0gdHJ1ZTsKICAgICAgICBzZXRTdGF0dXMoJ9uM2KfYsdiqINmI2LXZhCDYtNivIScsICdvaycpOwogICAgICAgIHNldE9ubGluZUJhZGdlKCdjb25uZWN0ZWQnLCAn2KLZhtmE2KfbjNmGIHwg2YXbjNiy2KjYp9mGJyk7CiAgICAgICAgc2V0dXBDb25uSGFuZGxlcnMoKTsKICAgICAgICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnY29weUxpbmtCdG4nKS5kaXNhYmxlZCA9IGZhbHNlOwogICAgICAgIC8vIGhvc3QgZW50ZXJzIHRoZSBsb2JieSBmaXJzdCAoY2hhdC9lbW90ZXMpLCB0aGVuIHBpY2tzIG1vZGUrbWFwCiAgICAgICAgb3BlbkxvYmJ5U2NyZWVuKHRydWUpOwogICAgICB9KTsKICAgICAgY29ubi5vbignZXJyb3InLCAoKT0+eyBzZXRTdGF0dXMoJ9iu2LfYpyDYr9ixINin2KrYtdin2YQnLCAnZXJyJyk7IHNldE9ubGluZUJhZGdlKCdvZmZsaW5lJywn2YLYt9i5INi02K8nKTsgfSk7CiAgICB9KTsKICAgIHBlZXIub24oJ2Vycm9yJywgKGVycik9PnsKICAgICAgc2V0U3RhdHVzKCfYrti32Kc6ICcrZXJyLnR5cGUsICdlcnInKTsgc2V0T25saW5lQmFkZ2UoJ29mZmxpbmUnLCfYrti32KcnKTsKICAgIH0pOwogIH1jYXRjaChlKXsKICAgIHNldFN0YXR1cygn2K7Yt9inINiv2LEg2KfYqti12KfZhCDYqNmHINiz2LHZiNixJywgJ2VycicpOwogIH0KfQoKYXN5bmMgZnVuY3Rpb24gZG9Kb2luKCl7CiAgY29uc3QgY29kZSA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdqb2luQ29kZUlucHV0JykudmFsdWUudHJpbSgpOwogIGlmKGNvZGUubGVuZ3RoICE9PSA2KXsgc2V0U3RhdHVzKCfaqdivINio2KfbjNivINu2INix2YLZhSDYqNin2LTZhycsICdlcnInKTsgcmV0dXJuOyB9CiAgc2V0U3RhdHVzKCfYr9ixINit2KfZhCDYp9iq2LXYp9mELi4uJywgJ3dhaXQnKTsKICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnam9pbkJ0bicpLmRpc2FibGVkID0gdHJ1ZTsKICBzZXRPbmxpbmVCYWRnZSgnd2FpdGluZycsICfYr9ixINit2KfZhCDYp9iq2LXYp9mELi4uJyk7CgogIGlmKGNvbm4peyB0cnl7Y29ubi5jbG9zZSgpO31jYXRjaChlKXt9IGNvbm49bnVsbDsgfQogIGlmKHBlZXIpeyB0cnl7cGVlci5kZXN0cm95KCk7fWNhdGNoKGUpe30gcGVlcj1udWxsOyB9CgogIHRyeXsKICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IGluaXRQZWVyKCdja3AtZ3Vlc3QtJytEYXRlLm5vdygpKTsKICAgIHBlZXIgPSByZXN1bHQucGVlcjsKICAgIGNvbm4gPSBwZWVyLmNvbm5lY3QoJ2NrcC0nK2NvZGUsIHtyZWxpYWJsZTp0cnVlfSk7CiAgICBsZXQgc2V0dGxlZCA9IGZhbHNlOwogICAgY29ubi5vbignb3BlbicsICgpPT57CiAgICAgIHNldHRsZWQgPSB0cnVlOwogICAgICBpc0hvc3QgPSBmYWxzZTsgaXNPbmxpbmUgPSB0cnVlOwogICAgICBzZXRTdGF0dXMoJ9mI2LXZhCDYtNiv24whINmF2YbYqti42LEg2LTYsdmI2Lkg2KjYp9iy24wuLi4nLCAnb2snKTsKICAgICAgc2V0T25saW5lQmFkZ2UoJ2Nvbm5lY3RlZCcsICfYotmG2YTYp9uM2YYgfCDZhdmH2YXYp9mGJyk7CiAgICAgIHNldHVwQ29ubkhhbmRsZXJzKCk7CiAgICAgIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdqb2luQnRuJykuZGlzYWJsZWQgPSBmYWxzZTsKICAgICAgb3BlbkxvYmJ5U2NyZWVuKGZhbHNlKTsKICAgIH0pOwogICAgY29ubi5vbignZXJyb3InLCAoKT0+ewogICAgICBpZighc2V0dGxlZCl7IHNldFN0YXR1cygn2KfYqti12KfZhCDZhtin2YXZiNmB2YIg2KjZiNivJywgJ2VycicpOyBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnam9pbkJ0bicpLmRpc2FibGVkPWZhbHNlOyB9CiAgICAgIHNldE9ubGluZUJhZGdlKCdvZmZsaW5lJywn2YLYt9i5INi02K8nKTsKICAgIH0pOwogICAgcGVlci5vbignZXJyb3InLCAoZXJyKT0+ewogICAgICBpZighc2V0dGxlZCl7IHNldFN0YXR1cygn2b7bjNiv2Kcg2YbYtNivLiDaqdivINix2Ygg2obaqSDaqdmGJywgJ2VycicpOyBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnam9pbkJ0bicpLmRpc2FibGVkPWZhbHNlOyB9CiAgICAgIHNldE9ubGluZUJhZGdlKCdvZmZsaW5lJywn2K7Yt9inJyk7CiAgICB9KTsKICAgIHNldFRpbWVvdXQoKCk9PnsgaWYoIXNldHRsZWQpeyBzZXRTdGF0dXMoJ9m+24zYr9inINmG2LTYry4g2qnYryDYsdmIINqG2qkg2qnZhicsICdlcnInKTsgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2pvaW5CdG4nKS5kaXNhYmxlZD1mYWxzZTsgfSB9LCAxMjAwMCk7CiAgfWNhdGNoKGUpewogICAgc2V0U3RhdHVzKCfYrti32Kcg2K/YsSDYp9iq2LXYp9mEJywgJ2VycicpOwogICAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2pvaW5CdG4nKS5kaXNhYmxlZCA9IGZhbHNlOwogIH0KfQoKZnVuY3Rpb24gc2V0dXBDb25uSGFuZGxlcnMoKXsKICBjb25uLm9uKCdkYXRhJywgaGFuZGxlUGVlckRhdGEpOwogIGNvbm4ub24oJ2Nsb3NlJywgKCk9PnsKICAgIGlzT25saW5lID0gZmFsc2U7CiAgICBzZXRPbmxpbmVCYWRnZSgnb2ZmbGluZScsJ9mC2LfYuSDYtNivJyk7CiAgICBhZGRLaWxsRmVlZCgn8J+ToSDYp9iq2LXYp9mEINiv2YjYs9iq2Kog2YLYt9i5INi02K8nKTsKICB9KTsKfQoKZnVuY3Rpb24gc2VuZFRvUGVlcihkYXRhKXsKICBpZihjb25uICYmIGNvbm4ub3Blbil7IHRyeXsgY29ubi5zZW5kKGRhdGEpOyB9Y2F0Y2goZSl7fSB9Cn0KCi8qID09PT09PSBPTkxJTkUgTE9CQlkgKGNoYXQgKyBlbW90ZXMgYmVmb3JlIG1hdGNoIHN0YXJ0KSA9PT09PT0gKi8KZnVuY3Rpb24gbG9iYnlBZGRNc2codGV4dCwgY2xzKXsKICBjb25zdCBsb2c9ZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2xvYmJ5LWNoYXQtbG9nJyk7CiAgY29uc3QgZGl2PWRvY3VtZW50LmNyZWF0ZUVsZW1lbnQoJ2RpdicpOwogIGRpdi5jbGFzc05hbWU9J2xvYmJ5LW1zZyAnK2NsczsKICBkaXYudGV4dENvbnRlbnQ9dGV4dDsKICBsb2cuYXBwZW5kQ2hpbGQoZGl2KTsKICBsb2cuc2Nyb2xsVG9wPWxvZy5zY3JvbGxIZWlnaHQ7Cn0KZnVuY3Rpb24gbG9iYnlTZW5kQ2hhdCgpewogIGNvbnN0IGlucHV0PWRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdsb2JieUNoYXRJbnB1dCcpOwogIGNvbnN0IHRleHQ9aW5wdXQudmFsdWUudHJpbSgpOwogIGlmKCF0ZXh0KSByZXR1cm47CiAgbG9iYnlBZGRNc2codGV4dCwnbWUnKTsKICBzZW5kVG9QZWVyKHt0eXBlOidsb2JieUNoYXQnLCB0ZXh0fSk7CiAgaW5wdXQudmFsdWU9Jyc7Cn0KZnVuY3Rpb24gbG9iYnlTZW5kRW1vdGUoZW1vamkpewogIGxvYmJ5QWRkTXNnKGVtb2ppLCdtZSBlbW90ZScpOwogIHNlbmRUb1BlZXIoe3R5cGU6J2xvYmJ5RW1vdGUnLCBlbW9qaX0pOwp9CmZ1bmN0aW9uIG9wZW5Mb2JieVNjcmVlbihpc0hvc3RGbGFnKXsKICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnbG9iYnktY2hhdC1sb2cnKS5pbm5lckhUTUw9Jyc7CiAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2xvYmJ5SG9zdENvbnRpbnVlQnRuJykuc3R5bGUuZGlzcGxheSA9IGlzSG9zdEZsYWcgPyAnYmxvY2snIDogJ25vbmUnOwogIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdsb2JieVdhaXRNc2cnKS5zdHlsZS5kaXNwbGF5ID0gaXNIb3N0RmxhZyA/ICdub25lJyA6ICdibG9jayc7CiAgbG9iYnlBZGRNc2coaXNIb3N0RmxhZyA/ICfbjNin2LHYqiDZiNi12YQg2LTYryEg2YfYsSDZiNmC2Kog2KLZhdin2K/ZhyDYqNmI2K/bjCDYqNix2Ygg2KjYsdin24wg2KfZhtiq2K7Yp9ioINit2KfZhNiqINio2KfYstuMJyA6ICfZiNi12YQg2LTYr9uMISDZhdmG2KrYuNixINio2YXZiNmGINiq2Kcg2YfYp9iz2Kog2KjYp9iy24wg2LHZiCDYtNix2YjYuSDaqdmG2Ycg2Ygg2q/ZviDYqNiy2YYnLCAnc3lzdGVtJyk7CiAgc2hvd1NjcmVlbignbG9iYnktc2NyZWVuJyk7Cn0KZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2xvYmJ5U2VuZEJ0bicpLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgbG9iYnlTZW5kQ2hhdCk7CmRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdsb2JieUNoYXRJbnB1dCcpLmFkZEV2ZW50TGlzdGVuZXIoJ2tleWRvd24nLCBlPT57IGlmKGUua2V5PT09J0VudGVyJykgbG9iYnlTZW5kQ2hhdCgpOyB9KTsKZG9jdW1lbnQucXVlcnlTZWxlY3RvckFsbCgnLmxvYmJ5LWVtb3RlLXJvdyBbZGF0YS1lbW90ZV0nKS5mb3JFYWNoKGJ0bj0+ewogIGJ0bi5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsICgpPT5sb2JieVNlbmRFbW90ZShidG4uZ2V0QXR0cmlidXRlKCdkYXRhLWVtb3RlJykpKTsKfSk7CmRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdsb2JieUhvc3RDb250aW51ZUJ0bicpLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKCk9PnsKICBzaG93U2NyZWVuKCdtb2RlLXNlbGVjdCcpOwp9KTsKZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2xvYmJ5QmFja0J0bicpLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKCk9PnsKICBpZihwZWVyKXsgdHJ5eyBwZWVyLmRlc3Ryb3koKTsgfWNhdGNoKGUpe30gfQogIHBlZXI9bnVsbDsgY29ubj1udWxsOyBpc09ubGluZT1mYWxzZTsKICBzaG93U2NyZWVuKCdtYWluLW1lbnUnKTsKfSk7CgpmdW5jdGlvbiBoYW5kbGVQZWVyRGF0YShkYXRhKXsKICBpZighZGF0YSB8fCAhZGF0YS50eXBlKSByZXR1cm47CiAgc3dpdGNoKGRhdGEudHlwZSl7CiAgICBjYXNlICdsb2JieUNoYXQnOgogICAgICBsb2JieUFkZE1zZyhkYXRhLnRleHQsICd0aGVtJyk7CiAgICAgIGJyZWFrOwogICAgY2FzZSAnbG9iYnlFbW90ZSc6CiAgICAgIGxvYmJ5QWRkTXNnKGRhdGEuZW1vamksICd0aGVtIGVtb3RlJyk7CiAgICAgIGJyZWFrOwogICAgY2FzZSAnc3RhcnQnOgogICAgICAvLyBob3N0IHNlbmRzIG1hcCttb2RlIGNob2ljZSDihpIgZ3Vlc3Qgc3RhcnRzIGdhbWUKICAgICAgc2VsZWN0ZWRNb2RlID0gZGF0YS5tb2RlOwogICAgICBzZWxlY3RlZE1hcEluZGV4ID0gZGF0YS5tYXBJbmRleDsKICAgICAgc3RhcnRHYW1lKCk7CiAgICAgIGJyZWFrOwogICAgY2FzZSAncG9zJzoKICAgICAgLy8gdGVhbW1hdGUgcG9zaXRpb24gdXBkYXRlCiAgICAgIHAyU3RhdGUueCA9IGRhdGEueDsgcDJTdGF0ZS56ID0gZGF0YS56OwogICAgICBwMlN0YXRlLnlhdyA9IGRhdGEueWF3OyBwMlN0YXRlLmhwID0gZGF0YS5ocDsKICAgICAgcDJTdGF0ZS5hbGl2ZSA9IGRhdGEuYWxpdmUgIT09IGZhbHNlOwogICAgICB1cGRhdGVQMk1lc2goKTsKICAgICAgdXBkYXRlUDJIVUQoKTsKICAgICAgYnJlYWs7CiAgICBjYXNlICdzaG90JzoKICAgICAgLy8gdGVhbW1hdGUgZmlyZWQKICAgICAgc2Z4VGVhbW1hdGVGaXJlKCk7CiAgICAgIC8vIHZpc3VhbDogYnJpZWYgZmxhc2ggZnJvbSBkaXJlY3Rpb24KICAgICAgYnJlYWs7CiAgICBjYXNlICdoaXQnOgogICAgICAvLyBwZWVyIGhpdCBhbiBlbmVteQogICAgICBpZihkYXRhLmlkICE9PSB1bmRlZmluZWQpewogICAgICAgIGNvbnN0IGUgPSBlbmVtaWVzLmZpbmQoZT0+ZS5faWQ9PT1kYXRhLmlkKTsKICAgICAgICBpZihlICYmIGUuYWxpdmUpewogICAgICAgICAgZS5ocCAtPSBkYXRhLmRtZzsKICAgICAgICAgIHNob3dIaXRNYXJrZXIoKTsKICAgICAgICAgIGlmKGUuaHAgPD0gMCkga2lsbEVuZW15KGUsIGRhdGEubmFtZSB8fCAn8J+QhiDbjNin2LHYqicpOwogICAgICAgICAgZWxzZSB7IGUuYm9keU1hdC5lbWlzc2l2ZSA9IG5ldyBUSFJFRS5Db2xvcigweGZmNDQwMCk7IHNldFRpbWVvdXQoKCk9PnsgaWYoZS5ib2R5TWF0KSBlLmJvZHlNYXQuZW1pc3NpdmUuc2V0KDAsMCwwKTsgfSwxMjApOyB9CiAgICAgICAgfQogICAgICB9CiAgICAgIGJyZWFrOwogICAgY2FzZSAnZW5lbXlIcFN5bmMnOgogICAgICAvLyBob3N0IHN5bmNzIGVuZW15IEhQIHRvIGd1ZXN0CiAgICAgIGlmKGlzT25saW5lICYmICFpc0hvc3QpewogICAgICAgIGRhdGEubGlzdC5mb3JFYWNoKHM9PnsgY29uc3QgZT1lbmVtaWVzLmZpbmQoZT0+ZS5faWQ9PT1zLmlkKTsgaWYoZSkgZS5ocD1zLmhwOyB9KTsKICAgICAgfQogICAgICBicmVhazsKICAgIGNhc2UgJ3BsYXllckhpdCc6CiAgICAgIC8vIHBlZXIgaXMgZGFtYWdpbmcgcGxheWVyIChlLmcuIGZyaWVuZGx5IGZpcmUgaW4gZnV0dXJlIC8gb3IgZW5lbXkgcGFzc2VkLXRocm91Z2gpCiAgICAgIHBsYXllci5ocCA9IE1hdGgubWF4KDAsIHBsYXllci5ocCAtIChkYXRhLmRtZ3x8MCkpOwogICAgICBmbGFzaERhbWFnZSgpOwogICAgICBicmVhazsKICAgIGNhc2UgJ2dhbWVvdmVyJzoKICAgICAgaWYocnVubmluZykgb25QbGF5ZXJEZWF0aCgpOwogICAgICBicmVhazsKICB9Cn0KCmZ1bmN0aW9uIHNldFN0YXR1cyhtc2csIHR5cGUpewogIGNvbnN0IGVsID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3N0YXR1c01zZycpOwogIGVsLnRleHRDb250ZW50ID0gbXNnOwogIGVsLmNsYXNzTmFtZSA9IHR5cGV8fCcnOwp9CgpmdW5jdGlvbiBjb3B5Um9vbUNvZGUoKXsKICB0cnl7IG5hdmlnYXRvci5jbGlwYm9hcmQud3JpdGVUZXh0KG9ubGluZVJvb21Db2RlKTsgfWNhdGNoKGUpe30KICBkb2N1bWVudC5xdWVyeVNlbGVjdG9yKCcjbXlSb29tQ29kZSAuY29weS1oaW50JykudGV4dENvbnRlbnQgPSAn4pyFINqp2b7bjCDYtNivISc7CiAgc2V0VGltZW91dCgoKT0+eyBkb2N1bWVudC5xdWVyeVNlbGVjdG9yKCcjbXlSb29tQ29kZSAuY29weS1oaW50JykudGV4dENvbnRlbnQgPSAn8J+RhiDYqNix2KfbjCDaqdm+24wg2KjYstmGJzsgfSwyMDAwKTsKfQoKLyogPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09CiAgIFRIUkVFIFNFVFVQCiAgID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PSAqLwpsZXQgc2NlbmUsIGNhbWVyYSwgcmVuZGVyZXIsIGNsb2NrOwpsZXQgcGxheWVyID0geyB4OjAsIHo6MCwgeWF3OjAsIHBpdGNoOjAsIGhwOk1BWF9IUCB9OwpsZXQgYW1tbyA9IE1BR19TSVpFLCByZWxvYWRpbmcgPSBmYWxzZSwgbGFzdFNob3RUaW1lID0gMDsKbGV0IHNjb3JlID0gMCwga2lsbHMgPSAwLCBsYXN0RGFtYWdlVGltZSA9IDA7CmxldCBydW5uaW5nID0gZmFsc2U7CmxldCBlbmVtaWVzID0gW10sIF9lbmVteUlkID0gMDsKbGV0IGVuZW1pZXNDb250YWluZXI7CmxldCBvYnN0YWNsZU1lc2hlcyA9IFtdLCB3YWxsTWVzaGVzID0gW10sIGdyb3VuZE1lc2ggPSBudWxsOwpsZXQgY3VycmVudE1hcCA9IG51bGwsIGN1cnJlbnRPYnN0YWNsZXNEYXRhID0gW107CmxldCBnYW1lTW9kZSA9IG51bGwsIHNlbGVjdGVkTW9kZSA9IG51bGwsIHNlbGVjdGVkTWFwSW5kZXggPSAwOwpsZXQgd2F2ZU51bWJlciA9IDEsIHpvbWJpZVNwZWVkTXVsdCA9IDEsIHdhdmVUcmFuc2l0aW9uID0gZmFsc2U7CmxldCBhc3NhdWx0VG90YWxFbmVtaWVzID0gMDsKCmNvbnN0IGpveSA9IHsgYWN0aXZlOmZhbHNlLCBpZDpudWxsLCBiYXNlWDowLCBiYXNlWTowLCBkeDowLCBkeTowIH07CmNvbnN0IGxvb2sgPSB7IGFjdGl2ZTpmYWxzZSwgaWQ6bnVsbCwgbGFzdFg6MCwgbGFzdFk6MCB9Owpjb25zdCBzaG9vdEJ0blN0YXRlID0geyBob2xkaW5nOmZhbHNlLCBpbnRlcnZhbDpudWxsIH07CgpmdW5jdGlvbiBpbml0VGhyZWUoKXsKICBzY2VuZSA9IG5ldyBUSFJFRS5TY2VuZSgpOwogIGNhbWVyYSA9IG5ldyBUSFJFRS5QZXJzcGVjdGl2ZUNhbWVyYSg3NSwgd2luZG93LmlubmVyV2lkdGgvd2luZG93LmlubmVySGVpZ2h0LCAwLjEsIDIwMCk7CiAgcmVuZGVyZXIgPSBuZXcgVEhSRUUuV2ViR0xSZW5kZXJlcih7IGNhbnZhczogZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2dhbWVDYW52YXMnKSwgYW50aWFsaWFzOnRydWUgfSk7CiAgcmVuZGVyZXIuc2V0UGl4ZWxSYXRpbyhNYXRoLm1pbih3aW5kb3cuZGV2aWNlUGl4ZWxSYXRpbywyKSk7CiAgcmVuZGVyZXIuc2V0U2l6ZSh3aW5kb3cuaW5uZXJXaWR0aCwgd2luZG93LmlubmVySGVpZ2h0KTsKICBzY2VuZS5hZGQobmV3IFRIUkVFLkFtYmllbnRMaWdodCgweGZmZmZmZiwgMC42NSkpOwogIGNvbnN0IHN1biA9IG5ldyBUSFJFRS5EaXJlY3Rpb25hbExpZ2h0KDB4ZmZmMmQwLCAwLjkpOwogIHN1bi5wb3NpdGlvbi5zZXQoMzAsNDAsMTApOyBzY2VuZS5hZGQoc3VuKTsKICBlbmVtaWVzQ29udGFpbmVyID0gbmV3IFRIUkVFLkdyb3VwKCk7IHNjZW5lLmFkZChlbmVtaWVzQ29udGFpbmVyKTsKICBjbG9jayA9IG5ldyBUSFJFRS5DbG9jaygpOwogIHdpbmRvdy5hZGRFdmVudExpc3RlbmVyKCdyZXNpemUnLCBvblJlc2l6ZSk7CiAgYnVpbGRNYXAoTUFQU1swXSk7Cn0KCmZ1bmN0aW9uIG9uUmVzaXplKCl7CiAgY2FtZXJhLmFzcGVjdCA9IHdpbmRvdy5pbm5lcldpZHRoL3dpbmRvdy5pbm5lckhlaWdodDsKICBjYW1lcmEudXBkYXRlUHJvamVjdGlvbk1hdHJpeCgpOwogIHJlbmRlcmVyLnNldFNpemUod2luZG93LmlubmVyV2lkdGgsIHdpbmRvdy5pbm5lckhlaWdodCk7Cn0KCmZ1bmN0aW9uIGJ1aWxkTWFwKG1hcCl7CiAgY3VycmVudE1hcCA9IG1hcDsgY3VycmVudE9ic3RhY2xlc0RhdGEgPSBtYXAub2JzdGFjbGVzOwogIHNjZW5lLmJhY2tncm91bmQgPSBuZXcgVEhSRUUuQ29sb3IobWFwLnNreSk7CiAgc2NlbmUuZm9nID0gbmV3IFRIUkVFLkZvZyhtYXAuZm9nLCBtYXAuZm9nTmVhciwgbWFwLmZvZ0Zhcik7CiAgaWYoZ3JvdW5kTWVzaCl7IHNjZW5lLnJlbW92ZShncm91bmRNZXNoKTsgZ3JvdW5kTWVzaC5nZW9tZXRyeS5kaXNwb3NlKCk7IGdyb3VuZE1lc2gubWF0ZXJpYWwuZGlzcG9zZSgpOyB9CiAgd2FsbE1lc2hlcy5mb3JFYWNoKHc9Pnsgc2NlbmUucmVtb3ZlKHcpOyB3Lmdlb21ldHJ5LmRpc3Bvc2UoKTsgdy5tYXRlcmlhbC5kaXNwb3NlKCk7IH0pOyB3YWxsTWVzaGVzPVtdOwogIG9ic3RhY2xlTWVzaGVzLmZvckVhY2gobz0+eyBzY2VuZS5yZW1vdmUobyk7IG8uZ2VvbWV0cnkuZGlzcG9zZSgpOyBvLm1hdGVyaWFsLmRpc3Bvc2UoKTsgfSk7IG9ic3RhY2xlTWVzaGVzPVtdOwoKICBjb25zdCBncm91bmRHZW8gPSBuZXcgVEhSRUUuUGxhbmVHZW9tZXRyeShBUkVOQV9IQUxGKjIrMTAsIEFSRU5BX0hBTEYqMisxMCk7CiAgZ3JvdW5kTWVzaCA9IG5ldyBUSFJFRS5NZXNoKGdyb3VuZEdlbywgbmV3IFRIUkVFLk1lc2hTdGFuZGFyZE1hdGVyaWFsKHsgY29sb3I6bWFwLmdyb3VuZCwgcm91Z2huZXNzOjEgfSkpOwogIGdyb3VuZE1lc2gucm90YXRpb24ueCA9IC1NYXRoLlBJLzI7IHNjZW5lLmFkZChncm91bmRNZXNoKTsKCiAgY29uc3Qgd2FsbE1hdCA9IG5ldyBUSFJFRS5NZXNoU3RhbmRhcmRNYXRlcmlhbCh7IGNvbG9yOm1hcC53YWxsLCByb3VnaG5lc3M6MC45IH0pOwogIGNvbnN0IHdhbGxIPTQsIHdhbGxUPTEsIHNwYW49QVJFTkFfSEFMRioyK3dhbGxUOwogIFtbMCx3YWxsSC8yLC1BUkVOQV9IQUxGLXdhbGxULzIsc3Bhbix3YWxsSCx3YWxsVF0sWzAsd2FsbEgvMixBUkVOQV9IQUxGK3dhbGxULzIsc3Bhbix3YWxsSCx3YWxsVF0sCiAgIFstQVJFTkFfSEFMRi13YWxsVC8yLHdhbGxILzIsMCx3YWxsVCx3YWxsSCxzcGFuXSxbQVJFTkFfSEFMRit3YWxsVC8yLHdhbGxILzIsMCx3YWxsVCx3YWxsSCxzcGFuXQogIF0uZm9yRWFjaChwPT57IGNvbnN0IG09bmV3IFRIUkVFLk1lc2gobmV3IFRIUkVFLkJveEdlb21ldHJ5KHBbM10scFs0XSxwWzVdKSx3YWxsTWF0KTsgbS5wb3NpdGlvbi5zZXQocFswXSxwWzFdLHBbMl0pOyBzY2VuZS5hZGQobSk7IHdhbGxNZXNoZXMucHVzaChtKTsgfSk7CgogIGNvbnN0IGNyYXRlTWF0ID0gbmV3IFRIUkVFLk1lc2hTdGFuZGFyZE1hdGVyaWFsKHsgY29sb3I6bWFwLm9ic3RhY2xlQ29sb3IsIHJvdWdobmVzczowLjg1IH0pOwogIG1hcC5vYnN0YWNsZXMuZm9yRWFjaChvPT57IGNvbnN0IG09bmV3IFRIUkVFLk1lc2gobmV3IFRIUkVFLkJveEdlb21ldHJ5KG8udyxvLmgsby5kKSxjcmF0ZU1hdCk7IG0ucG9zaXRpb24uc2V0KG8ueCxvLmgvMixvLnopOyBtLnVzZXJEYXRhLmlzT2JzdGFjbGU9dHJ1ZTsgc2NlbmUuYWRkKG0pOyBvYnN0YWNsZU1lc2hlcy5wdXNoKG0pOyB9KTsKfQoKLyogUDIgYXZhdGFyIG1lc2ggKHRlYW1tYXRlKSAqLwpmdW5jdGlvbiBidWlsZFAyTWVzaCgpewogIGlmKHAyTWVzaCl7IHNjZW5lLnJlbW92ZShwMk1lc2gpOyB9CiAgY29uc3QgZyA9IG5ldyBUSFJFRS5Hcm91cCgpOwogIGNvbnN0IGJvZHkgPSBuZXcgVEhSRUUuTWVzaChuZXcgVEhSRUUuQ3lsaW5kZXJHZW9tZXRyeSgwLjMyLDAuMzQsMS4yLDEwKSwgbmV3IFRIUkVFLk1lc2hTdGFuZGFyZE1hdGVyaWFsKHtjb2xvcjoweDdiMmZmZiwgcm91Z2huZXNzOjAuNn0pKTsKICBib2R5LnBvc2l0aW9uLnkgPSAwLjY7IGcuYWRkKGJvZHkpOwogIGNvbnN0IGhlYWQgPSBuZXcgVEhSRUUuTWVzaChuZXcgVEhSRUUuU3BoZXJlR2VvbWV0cnkoMC4yOCwxMCwxMCksIG5ldyBUSFJFRS5NZXNoU3RhbmRhcmRNYXRlcmlhbCh7Y29sb3I6MHhjNzdkZmYsIHJvdWdobmVzczowLjV9KSk7CiAgaGVhZC5wb3NpdGlvbi55ID0gMS40NjsgZy5hZGQoaGVhZCk7CiAgLy8gbmFtZSB0YWcKICBwMk1lc2ggPSBnOyBzY2VuZS5hZGQocDJNZXNoKTsKfQoKZnVuY3Rpb24gdXBkYXRlUDJNZXNoKCl7CiAgaWYoIXAyTWVzaCB8fCAhaXNPbmxpbmUpIHJldHVybjsKICBwMk1lc2gucG9zaXRpb24uc2V0KHAyU3RhdGUueCwgMCwgcDJTdGF0ZS56KTsKICBwMk1lc2gucm90YXRpb24ueSA9IHAyU3RhdGUueWF3OwogIHAyTWVzaC52aXNpYmxlID0gcDJTdGF0ZS5hbGl2ZSAmJiBydW5uaW5nOwp9CgpmdW5jdGlvbiB1cGRhdGVQMkhVRCgpewogIGlmKCFpc09ubGluZSkgcmV0dXJuOwogIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdwMi1ocC13cmFwJykuc3R5bGUuZGlzcGxheSA9ICdibG9jayc7CiAgY29uc3QgcGN0ID0gTWF0aC5tYXgoMCwgcDJTdGF0ZS5ocC9NQVhfSFAqMTAwKTsKICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncDItaHAtYmFyLWZpbGwnKS5zdHlsZS53aWR0aCA9IHBjdCsnJSc7CiAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3AyLWhwLW51bScpLnRleHRDb250ZW50ID0gTWF0aC5yb3VuZChwMlN0YXRlLmhwKTsKfQoKLyogPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09CiAgIEVORU1ZCiAgID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PSAqLwpmdW5jdGlvbiBjcmVhdGVFbmVteU1lc2godHlwZSl7CiAgY29uc3QgaXNaID0gdHlwZT09PSd6b21iaWUnOwogIGNvbnN0IGJvZHlNYXQgPSBuZXcgVEhSRUUuTWVzaFN0YW5kYXJkTWF0ZXJpYWwoeyBjb2xvcjogaXNaPzB4M2Y3ZDNmOjB4NTU1ODVjLCByb3VnaG5lc3M6MC43IH0pOwogIGNvbnN0IGhlYWRNYXQgPSBuZXcgVEhSRUUuTWVzaFN0YW5kYXJkTWF0ZXJpYWwoeyBjb2xvcjogaXNaPzB4NmZhZTVhOjB4ZDlhMDY2LCByb3VnaG5lc3M6MC42IH0pOwogIGNvbnN0IGdyb3VwID0gbmV3IFRIUkVFLkdyb3VwKCk7CiAgY29uc3QgYm9keSA9IG5ldyBUSFJFRS5NZXNoKG5ldyBUSFJFRS5DeWxpbmRlckdlb21ldHJ5KDAuMzIsMC4zNCwxLjIsMTApLCBib2R5TWF0KTsKICBib2R5LnBvc2l0aW9uLnk9MC42OwogIGNvbnN0IGhlYWQgPSBuZXcgVEhSRUUuTWVzaChuZXcgVEhSRUUuU3BoZXJlR2VvbWV0cnkoMC4yOCwxMCwxMCksIGhlYWRNYXQpOwogIGhlYWQucG9zaXRpb24ueT0xLjQ2OwogIGdyb3VwLmFkZChib2R5LGhlYWQpOwogIGJvZHkudXNlckRhdGEucm9vdEVuZW15PWdyb3VwOyBoZWFkLnVzZXJEYXRhLnJvb3RFbmVteT1ncm91cDsKICBpZighaXNaKXsKICAgIGNvbnN0IGd1bj1uZXcgVEhSRUUuTWVzaChuZXcgVEhSRUUuQm94R2VvbWV0cnkoMC41LDAuMDgsMC4wOCksbmV3IFRIUkVFLk1lc2hTdGFuZGFyZE1hdGVyaWFsKHtjb2xvcjoweDIyMjIyMn0pKTsKICAgIGd1bi5wb3NpdGlvbi5zZXQoMC4yNSwwLjk1LDAuMyk7IGdyb3VwLmFkZChndW4pOyBndW4udXNlckRhdGEucm9vdEVuZW15PWdyb3VwOwogIH0KICByZXR1cm4ge2dyb3VwLGJvZHksaGVhZCxib2R5TWF0fTsKfQoKZnVuY3Rpb24gc3Bhd25ab21iaWUoKXsKICBjb25zdCBhbmdsZT1NYXRoLnJhbmRvbSgpKk1hdGguUEkqMiwgcmFkaXVzPUFSRU5BX0hBTEYtMzsKICBjb25zdCB7Z3JvdXAsYm9keSxoZWFkLGJvZHlNYXR9PWNyZWF0ZUVuZW15TWVzaCgnem9tYmllJyk7CiAgZ3JvdXAucG9zaXRpb24uc2V0KE1hdGguY29zKGFuZ2xlKSpyYWRpdXMsMCxNYXRoLnNpbihhbmdsZSkqcmFkaXVzKTsKICBjb25zdCBkYXRhPXt0eXBlOid6b21iaWUnLGdyb3VwLGJvZHksaGVhZCxib2R5TWF0LGhwOjIsYWxpdmU6dHJ1ZSxfaWQ6X2VuZW15SWQrKyxzcGVlZDpFTkVNWV9CQVNFX1NQRUVEKigwLjg1K01hdGgucmFuZG9tKCkqMC40KSp6b21iaWVTcGVlZE11bHR9OwogIGdyb3VwLnVzZXJEYXRhLmVuZW15PWRhdGE7IGVuZW1pZXNDb250YWluZXIuYWRkKGdyb3VwKTsgZW5lbWllcy5wdXNoKGRhdGEpOwp9CgpmdW5jdGlvbiBzcGF3blNvbGRpZXIocG9zKXsKICBjb25zdCB7Z3JvdXAsYm9keSxoZWFkLGJvZHlNYXR9PWNyZWF0ZUVuZW15TWVzaCgnc29sZGllcicpOwogIGdyb3VwLnBvc2l0aW9uLnNldChwb3MueCwwLHBvcy56KTsKICBjb25zdCBkYXRhPXt0eXBlOidzb2xkaWVyJyxncm91cCxib2R5LGhlYWQsYm9keU1hdCxocDozLGFsaXZlOnRydWUsX2lkOl9lbmVteUlkKyssZmlyZVRpbWVyOk1hdGgucmFuZG9tKCkqODAwLGZpcmVJbnRlcnZhbDo5MDArTWF0aC5yYW5kb20oKSo3MDB9OwogIGdyb3VwLnVzZXJEYXRhLmVuZW15PWRhdGE7IGVuZW1pZXNDb250YWluZXIuYWRkKGdyb3VwKTsgZW5lbWllcy5wdXNoKGRhdGEpOwp9Cgpjb25zdCBsb3NSYXljYXN0ZXIgPSBuZXcgVEhSRUUuUmF5Y2FzdGVyKCk7CgpmdW5jdGlvbiB1cGRhdGVFbmVtaWVzKGRlbHRhKXsKICBmb3IobGV0IGk9ZW5lbWllcy5sZW5ndGgtMTtpPj0wO2ktLSl7CiAgICBjb25zdCBlPWVuZW1pZXNbaV07IGlmKCFlLmFsaXZlKSBjb250aW51ZTsKICAgIGlmKGUudHlwZT09PSd6b21iaWUnKSB1cGRhdGVab21iaWUoZSxkZWx0YSk7CiAgICBlbHNlIHVwZGF0ZVNvbGRpZXIoZSxkZWx0YSk7CiAgfQogIC8vIGhvc3Qgc3luY3MgZW5lbXkgSFAgdG8gZ3Vlc3QgZXZlcnkgNTAwbXMKICBpZihpc09ubGluZSAmJiBpc0hvc3QgJiYgcnVubmluZyAmJiBEYXRlLm5vdygpLWxhc3RTeW5jU2VudCA+IDUwMCl7CiAgICBsYXN0U3luY1NlbnQgPSBEYXRlLm5vdygpOwogICAgc2VuZFRvUGVlcih7dHlwZTonZW5lbXlIcFN5bmMnLCBsaXN0OiBlbmVtaWVzLmZpbHRlcihlPT5lLmFsaXZlKS5tYXAoZT0+KHtpZDplLl9pZCxocDplLmhwfSkpfSk7CiAgfQp9CgpmdW5jdGlvbiB1cGRhdGVab21iaWUoZSxkZWx0YSl7CiAgY29uc3QgZHg9cGxheWVyLngtZS5ncm91cC5wb3NpdGlvbi54LCBkej1wbGF5ZXIuei1lLmdyb3VwLnBvc2l0aW9uLno7CiAgY29uc3QgZGlzdD1NYXRoLnNxcnQoZHgqZHgrZHoqZHopOwogIGlmKGRpc3Q+RU5FTVlfQVRUQUNLX1JBTkdFKXsKICAgIGNvbnN0IG54PWR4L2Rpc3Qsbno9ZHovZGlzdDsKICAgIGUuZ3JvdXAucG9zaXRpb24ueCs9bngqZS5zcGVlZCpkZWx0YTsKICAgIGUuZ3JvdXAucG9zaXRpb24ueis9bnoqZS5zcGVlZCpkZWx0YTsKICAgIGUuZ3JvdXAucm90YXRpb24ueT1NYXRoLmF0YW4yKG54LG56KTsKICB9IGVsc2UgeyBwbGF5ZXIuaHA9TWF0aC5tYXgoMCxwbGF5ZXIuaHAtRU5FTVlfRFBTKmRlbHRhKTsgZmxhc2hEYW1hZ2UoKTsgfQogIGUuYm9keS5wb3NpdGlvbi55PTAuNitNYXRoLnNpbihwZXJmb3JtYW5jZS5ub3coKSowLjAwNitlLmdyb3VwLmlkKSowLjAzOwp9CgpmdW5jdGlvbiB1cGRhdGVTb2xkaWVyKGUsZGVsdGEpewogIGNvbnN0IGR4PXBsYXllci54LWUuZ3JvdXAucG9zaXRpb24ueCwgZHo9cGxheWVyLnotZS5ncm91cC5wb3NpdGlvbi56OwogIGNvbnN0IGRpc3Q9TWF0aC5zcXJ0KGR4KmR4K2R6KmR6KTsKICBpZihkaXN0PjAuMDEpIGUuZ3JvdXAucm90YXRpb24ueT1NYXRoLmF0YW4yKGR4LGR6KTsKICBsZXQgY2FuU2VlPWZhbHNlOwogIGlmKGRpc3Q8U09MRElFUl9SQU5HRSl7CiAgICBjb25zdCBvcmlnaW49bmV3IFRIUkVFLlZlY3RvcjMoZS5ncm91cC5wb3NpdGlvbi54LDEuNCxlLmdyb3VwLnBvc2l0aW9uLnopOwogICAgY29uc3QgdGFyZ2V0PW5ldyBUSFJFRS5WZWN0b3IzKHBsYXllci54LFBMQVlFUl9IRUlHSFQscGxheWVyLnopOwogICAgY29uc3QgZGlyPXRhcmdldC5jbG9uZSgpLnN1YihvcmlnaW4pLm5vcm1hbGl6ZSgpOwogICAgbG9zUmF5Y2FzdGVyLnNldChvcmlnaW4sZGlyKTsgbG9zUmF5Y2FzdGVyLmZhcj1kaXN0OwogICAgY2FuU2VlPWxvc1JheWNhc3Rlci5pbnRlcnNlY3RPYmplY3RzKG9ic3RhY2xlTWVzaGVzLGZhbHNlKS5sZW5ndGg9PT0wOwogIH0KICBpZihjYW5TZWUpewogICAgZS5maXJlVGltZXIrPWRlbHRhKjEwMDA7CiAgICBpZihlLmZpcmVUaW1lcj5lLmZpcmVJbnRlcnZhbCl7CiAgICAgIGUuZmlyZVRpbWVyPTA7IGUuZmlyZUludGVydmFsPTg1MCtNYXRoLnJhbmRvbSgpKjY1MDsKICAgICAgdHJpZ2dlclNvbGRpZXJTaG90KGUsZGlzdCk7CiAgICB9CiAgfSBlbHNlIHsgZS5maXJlVGltZXI9TWF0aC5tYXgoMCxlLmZpcmVUaW1lci1kZWx0YSo2MDApOyB9CiAgZS5ib2R5LnBvc2l0aW9uLnk9MC42K01hdGguc2luKHBlcmZvcm1hbmNlLm5vdygpKjAuMDA0KSowLjAyOwp9CgpmdW5jdGlvbiB0cmlnZ2VyU29sZGllclNob3QoZSxkaXN0KXsKICBlLmJvZHlNYXQuZW1pc3NpdmU9bmV3IFRIUkVFLkNvbG9yKDB4ZmZmZmZmKTsKICBzZXRUaW1lb3V0KCgpPT57IGlmKGUuYm9keU1hdCkgZS5ib2R5TWF0LmVtaXNzaXZlLnNldCgwLDAsMCk7IH0sODApOwogIHNmeEJ1bGxldFdoaXooKTsKICBpZihNYXRoLnJhbmRvbSgpPE1hdGgubWF4KDAuMTYsMC42LWRpc3QqMC4wMTIpKXsKICAgIGNvbnN0IGRtZz02K01hdGgucmFuZG9tKCkqOTsKICAgIHBsYXllci5ocD1NYXRoLm1heCgwLHBsYXllci5ocC1kbWcpOyBmbGFzaERhbWFnZSgpOwogIH0KfQoKZnVuY3Rpb24ga2lsbEVuZW15KGRhdGEsIGtpbGxlck5hbWUpewogIGRhdGEuYWxpdmU9ZmFsc2U7CiAgZW5lbWllc0NvbnRhaW5lci5yZW1vdmUoZGF0YS5ncm91cCk7CiAgY29uc3QgaWR4PWVuZW1pZXMuaW5kZXhPZihkYXRhKTsgaWYoaWR4Pj0wKSBlbmVtaWVzLnNwbGljZShpZHgsMSk7CiAga2lsbHMrKzsgc2NvcmUrPTEwMDsgYWRkQ29pbnMoMTApOwogIHVwZGF0ZUhVRFNjb3JlKCk7IHVwZGF0ZVJvdW5kSW5mbygpOwogIGFkZEtpbGxGZWVkKChraWxsZXJOYW1lfHwn2KrZiCcpKycg24zZhyDYr9i02YXZhiDaqdi02Kog8J+SgCcpOwogIGlmKGdhbWVNb2RlPT09J2Fzc2F1bHQnKSBjaGVja0Fzc2F1bHRDb21wbGV0ZSgpOwp9CgovKiA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0KICAgQ09MTElTSU9OCiAgID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PSAqLwpmdW5jdGlvbiBjb2xsaWRlc0F0KHgseil7CiAgaWYoeDwtQVJFTkFfSEFMRisxfHx4PkFSRU5BX0hBTEYtMXx8ejwtQVJFTkFfSEFMRisxfHx6PkFSRU5BX0hBTEYtMSkgcmV0dXJuIHRydWU7CiAgZm9yKGNvbnN0IG8gb2YgY3VycmVudE9ic3RhY2xlc0RhdGEpewogICAgaWYoeD5vLngtby53LzItUExBWUVSX1JBRElVUyYmeDxvLngrby53LzIrUExBWUVSX1JBRElVUyYmej5vLnotby5kLzItUExBWUVSX1JBRElVUyYmejxvLnorby5kLzIrUExBWUVSX1JBRElVUykgcmV0dXJuIHRydWU7CiAgfQogIHJldHVybiBmYWxzZTsKfQoKLyogPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09CiAgIFNIT09USU5HCiAgID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PSAqLwpjb25zdCByYXljYXN0ZXIgPSBuZXcgVEhSRUUuUmF5Y2FzdGVyKCk7CgpmdW5jdGlvbiB0cnlTaG9vdCgpewogIGlmKCFydW5uaW5nKSByZXR1cm47CiAgY29uc3Qgbm93PXBlcmZvcm1hbmNlLm5vdygpOwogIGlmKHJlbG9hZGluZykgcmV0dXJuOwogIGlmKGFtbW88PTApeyBzdGFydFJlbG9hZCgpOyByZXR1cm47IH0KICBjb25zdCBjZCA9IGN1cnJlbnRHdW4gPyBjdXJyZW50R3VuLmNvb2xkb3duIDogRklSRV9DT09MRE9XTjsKICBpZihub3ctbGFzdFNob3RUaW1lPGNkKSByZXR1cm47CiAgbGFzdFNob3RUaW1lPW5vdzsgYW1tby0tOwogIHVwZGF0ZUhVREFtbW8oKTsKICB0cmlnZ2VyTXV6emxlRmxhc2goKTsKICBzZnhHdW5zaG90KCk7CiAgaWYoaXNPbmxpbmUpIHNlbmRUb1BlZXIoe3R5cGU6J3Nob3QnLCB5YXc6cGxheWVyLnlhdywgcGl0Y2g6cGxheWVyLnBpdGNofSk7CgogIGNvbnN0IHBlbGxldHMgPSAoY3VycmVudEd1biAmJiBjdXJyZW50R3VuLnBlbGxldHMpID8gY3VycmVudEd1bi5wZWxsZXRzIDogMTsKICBjb25zdCBzcHJlYWQgID0gKGN1cnJlbnRHdW4gJiYgY3VycmVudEd1bi5zcHJlYWQpICA/IGN1cnJlbnRHdW4uc3ByZWFkICA6IDA7CiAgY29uc3QgZG1nTXVsdCA9IGN1cnJlbnRHdW4gPyBjdXJyZW50R3VuLmRtZyA6IDE7CgogIGZvcihsZXQgcD0wO3A8cGVsbGV0cztwKyspewogICAgY29uc3Qgb3ggPSAoc3ByZWFkID8gKE1hdGgucmFuZG9tKCktMC41KSpzcHJlYWQqMC4wMTggOiAwKTsKICAgIGNvbnN0IG95ID0gKHNwcmVhZCA/IChNYXRoLnJhbmRvbSgpLTAuNSkqc3ByZWFkKjAuMDE4IDogMCk7CiAgICByYXljYXN0ZXIuc2V0RnJvbUNhbWVyYSh7eDpveCx5Om95fSwgY2FtZXJhKTsKICAgIGNvbnN0IHRhcmdldHM9Wy4uLm9ic3RhY2xlTWVzaGVzLCAuLi5lbmVtaWVzQ29udGFpbmVyLmNoaWxkcmVuLmZsYXRNYXAoZz0+Zy5jaGlsZHJlbildOwogICAgY29uc3QgaGl0cz1yYXljYXN0ZXIuaW50ZXJzZWN0T2JqZWN0cyh0YXJnZXRzLGZhbHNlKTsKICAgIGlmKGhpdHMubGVuZ3RoKXsKICAgICAgY29uc3Qgb2JqPWhpdHNbMF0ub2JqZWN0OwogICAgICBpZihvYmoudXNlckRhdGEucm9vdEVuZW15KXsKICAgICAgICBjb25zdCBkYXRhPW9iai51c2VyRGF0YS5yb290RW5lbXkudXNlckRhdGEuZW5lbXk7CiAgICAgICAgaWYoZGF0YSYmZGF0YS5hbGl2ZSl7CiAgICAgICAgICBkYXRhLmhwLT1kbWdNdWx0OwogICAgICAgICAgc2hvd0hpdE1hcmtlcigpOwogICAgICAgICAgaWYoaXNPbmxpbmUpIHNlbmRUb1BlZXIoe3R5cGU6J2hpdCcsIGlkOmRhdGEuX2lkLCBkbWc6ZG1nTXVsdCwgbmFtZTon2KrZiCd9KTsKICAgICAgICAgIGlmKGRhdGEuaHA8PTApeyBraWxsRW5lbXkoZGF0YSwn2KrZiCcpOyB9CiAgICAgICAgICBlbHNlIHsgZGF0YS5ib2R5TWF0LmVtaXNzaXZlPW5ldyBUSFJFRS5Db2xvcigweGZmMDAwMCk7IHNldFRpbWVvdXQoKCk9PnsgaWYoZGF0YS5ib2R5TWF0KSBkYXRhLmJvZHlNYXQuZW1pc3NpdmUuc2V0KDAsMCwwKTsgfSwxMjApOyB9CiAgICAgICAgICBzZnhIaXQoKTsKICAgICAgICB9CiAgICAgIH0KICAgIH0KICB9CiAgaWYoYW1tbz09PTApIHN0YXJ0UmVsb2FkKCk7Cn0KCmZ1bmN0aW9uIHN0YXJ0UmVsb2FkKCl7CiAgY29uc3QgbWFnPWN1cnJlbnRHdW4/Y3VycmVudEd1bi5tYWc6TUFHX1NJWkU7CiAgaWYocmVsb2FkaW5nfHxhbW1vPT09bWFnKSByZXR1cm47CiAgcmVsb2FkaW5nPXRydWU7CiAgc2Z4UmVsb2FkKCk7CiAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3JlbG9hZC10ZXh0JykuY2xhc3NMaXN0LmFkZCgnc2hvdycpOwogIHNldFRpbWVvdXQoKCk9PnsKICAgIGFtbW89bWFnOyByZWxvYWRpbmc9ZmFsc2U7CiAgICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncmVsb2FkLXRleHQnKS5jbGFzc0xpc3QucmVtb3ZlKCdzaG93Jyk7CiAgICB1cGRhdGVIVURBbW1vKCk7CiAgfSxjdXJyZW50R3VuP2N1cnJlbnRHdW4ucmVsb2FkOlJFTE9BRF9USU1FKTsKfQoKbGV0IG11enpsZVRpbWVvdXQ9bnVsbDsKZnVuY3Rpb24gdHJpZ2dlck11enpsZUZsYXNoKCl7CiAgY29uc3QgZWw9ZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ211enpsZS1mbGFzaCcpOwogIGVsLmNsYXNzTGlzdC5hZGQoJ3Nob3cnKTsgY2xlYXJUaW1lb3V0KG11enpsZVRpbWVvdXQpOwogIG11enpsZVRpbWVvdXQ9c2V0VGltZW91dCgoKT0+ZWwuY2xhc3NMaXN0LnJlbW92ZSgnc2hvdycpLDQ1KTsKfQoKZnVuY3Rpb24gc2hvd0hpdE1hcmtlcigpewogIGNvbnN0IGVsPWRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdoaXRtYXJrZXInKTsKICBlbC5jbGFzc0xpc3QucmVtb3ZlKCdzaG93Jyk7IHZvaWQgZWwub2Zmc2V0V2lkdGg7IGVsLmNsYXNzTGlzdC5hZGQoJ3Nob3cnKTsKfQoKbGV0IGRtZ0ZsYXNoVGltZW91dD1udWxsOwpmdW5jdGlvbiBmbGFzaERhbWFnZSgpewogIGxhc3REYW1hZ2VUaW1lPXBlcmZvcm1hbmNlLm5vdygpOwogIHNmeFBsYXllckhpdCgpOwogIGNvbnN0IGVsPWRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdkbWctZmxhc2gnKTsKICBlbC5jbGFzc0xpc3QuYWRkKCdzaG93Jyk7IGNsZWFyVGltZW91dChkbWdGbGFzaFRpbWVvdXQpOwogIGRtZ0ZsYXNoVGltZW91dD1zZXRUaW1lb3V0KCgpPT5lbC5jbGFzc0xpc3QucmVtb3ZlKCdzaG93JyksMjAwKTsKICB1cGRhdGVIVURIUCgpOwogIGlmKHBsYXllci5ocDw9MCkgb25QbGF5ZXJEZWF0aCgpOwp9CgovKiA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0KICAgS0lMTCBGRUVECiAgID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PSAqLwpmdW5jdGlvbiBhZGRLaWxsRmVlZCh0ZXh0KXsKICBjb25zdCBmZWVkPWRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdraWxsLWZlZWQnKTsKICBjb25zdCBlbnRyeT1kb2N1bWVudC5jcmVhdGVFbGVtZW50KCdkaXYnKTsKICBlbnRyeS5jbGFzc05hbWU9J2tpbGwtZW50cnknOwogIGVudHJ5LnRleHRDb250ZW50PXRleHQ7CiAgZmVlZC5hcHBlbmRDaGlsZChlbnRyeSk7CiAgc2V0VGltZW91dCgoKT0+eyBpZihlbnRyeS5wYXJlbnROb2RlKSBmZWVkLnJlbW92ZUNoaWxkKGVudHJ5KTsgfSwzNTAwKTsKfQoKLyogPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09CiAgIFdBVkUgLyBNSVNTSU9OCiAgID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PSAqLwpmdW5jdGlvbiB6b21iaWVzUGVyV2F2ZShuKXsgcmV0dXJuIE1hdGgubWluKDQrbioyLDI0KTsgfQoKZnVuY3Rpb24gYmVnaW5ab21iaWVXYXZlKG4pewogIHdhdmVOdW1iZXI9bjsgem9tYmllU3BlZWRNdWx0PTErKG4tMSkqMC4wNDU7CiAgY29uc3QgY291bnQ9em9tYmllc1BlcldhdmUobik7CiAgZm9yKGxldCBpPTA7aTxjb3VudDtpKyspIHNwYXduWm9tYmllKCk7CiAgc2hvd1dhdmVCYW5uZXIoJ9mF2YjYrCAnK24pOyB1cGRhdGVSb3VuZEluZm8oKTsKfQoKZnVuY3Rpb24gY2hlY2tab21iaWVXYXZlQ2xlYXIoKXsKICBpZihnYW1lTW9kZSE9PSd6b21iaWUnfHwhcnVubmluZ3x8d2F2ZVRyYW5zaXRpb24pIHJldHVybjsKICBpZihlbmVtaWVzLmxlbmd0aD09PTApewogICAgd2F2ZVRyYW5zaXRpb249dHJ1ZTsKICAgIGlmKHdhdmVOdW1iZXI+PVpPTUJJRV9WSUNUT1JZX1dBVkUpeyBzZXRUaW1lb3V0KG9uWm9tYmllTWlsZXN0b25lVmljdG9yeSw1MDApOyB9CiAgICBlbHNleyBzaG93V2F2ZUJhbm5lcign2YXZiNisICcrd2F2ZU51bWJlcisnINm+2KfaqSDYtNivIScpOyBzZXRUaW1lb3V0KCgpPT57IHdhdmVUcmFuc2l0aW9uPWZhbHNlOyBiZWdpblpvbWJpZVdhdmUod2F2ZU51bWJlcisxKTsgfSwyNDAwKTsgfQogIH0KfQoKZnVuY3Rpb24gb25ab21iaWVNaWxlc3RvbmVWaWN0b3J5KCl7CiAgcnVubmluZz1mYWxzZTsKICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgndmljdG9yeS10aXRsZScpLnRleHRDb250ZW50PSfYtNmF2Kcg2LLZhtiv2Ycg2YXZiNmG2K/bjNivISc7CiAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3ZpY3Rvcnktc3RhdHMnKS50ZXh0Q29udGVudD0n2YXZiNisINmG2YfYp9uM24w6ICcrd2F2ZU51bWJlcisnICB8ICDaqdi02KrZh+KAjNmH2Kc6ICcra2lsbHMrJyAgfCAg2KfZhdiq24zYp9iyOiAnK3Njb3JlOwogIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdjb250aW51ZS1idG4nKS5zdHlsZS5kaXNwbGF5PSdpbmxpbmUtYmxvY2snOwogIHNob3dTY3JlZW4oJ3ZpY3Rvcnktc2NyZWVuJyk7Cn0KCmZ1bmN0aW9uIGNoZWNrQXNzYXVsdENvbXBsZXRlKCl7CiAgaWYoZ2FtZU1vZGUhPT0nYXNzYXVsdCd8fCFydW5uaW5nKSByZXR1cm47CiAgaWYoZW5lbWllcy5sZW5ndGg9PT0wKXsKICAgIHJ1bm5pbmc9ZmFsc2U7CiAgICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgndmljdG9yeS10aXRsZScpLnRleHRDb250ZW50PSfZhdin2YXZiNix24zYqiDaqdin2YXZhCDYtNivISc7CiAgICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgndmljdG9yeS1zdGF0cycpLnRleHRDb250ZW50PSfYr9i02YXZhtin2YYg2K3YsNmB4oCM2LTYr9mHOiAnK2Fzc2F1bHRUb3RhbEVuZW1pZXMrJyAgfCAg2qnYtNiq2YfigIzZh9inOiAnK2tpbGxzKycgIHwgINin2YXYqtuM2KfYsjogJytzY29yZTsKICAgIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdjb250aW51ZS1idG4nKS5zdHlsZS5kaXNwbGF5PSdub25lJzsKICAgIHNob3dTY3JlZW4oJ3ZpY3Rvcnktc2NyZWVuJyk7CiAgfQp9CgpsZXQgd2F2ZUJhbm5lclRpbWVvdXQ9bnVsbDsKZnVuY3Rpb24gc2hvd1dhdmVCYW5uZXIodGV4dCl7CiAgY29uc3QgZWw9ZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3dhdmUtYmFubmVyJyk7CiAgZWwudGV4dENvbnRlbnQ9dGV4dDsgZWwuY2xhc3NMaXN0LnJlbW92ZSgnc2hvdycpOyB2b2lkIGVsLm9mZnNldFdpZHRoOyBlbC5jbGFzc0xpc3QuYWRkKCdzaG93Jyk7CiAgY2xlYXJUaW1lb3V0KHdhdmVCYW5uZXJUaW1lb3V0KTsgd2F2ZUJhbm5lclRpbWVvdXQ9c2V0VGltZW91dCgoKT0+ZWwuY2xhc3NMaXN0LnJlbW92ZSgnc2hvdycpLDIyMDApOwp9CgpmdW5jdGlvbiB1cGRhdGVSb3VuZEluZm8oKXsKICBjb25zdCBlbD1kb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncm91bmQtaW5mby10ZXh0Jyk7CiAgY29uc3QgdGFnPWRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdtb2RlLXRhZycpOwogIGlmKGdhbWVNb2RlPT09J3pvbWJpZScpewogICAgZWwudGV4dENvbnRlbnQ9J9mF2YjYrCAnK3dhdmVOdW1iZXIrJyAgIOKAoiAgINiy2KfZhdio24wg2KjYp9mC24w6ICcrZW5lbWllcy5sZW5ndGg7CiAgICB0YWcudGV4dENvbnRlbnQ9KGlzT25saW5lPyfwn4yQINii2YbZhNin24zZhiB8ICc6JycpKyfZhdmI2K8g2LLYp9mF2KjbjCDigJQgJysoY3VycmVudE1hcD9jdXJyZW50TWFwLm5hbWU6JycpOwogIH0gZWxzZSBpZihnYW1lTW9kZT09PSdhc3NhdWx0Jyl7CiAgICBlbC50ZXh0Q29udGVudD0n2K/YtNmF2YbYp9mGINio2KfZgtuMOiAnK2VuZW1pZXMubGVuZ3RoKycg2KfYsiAnK2Fzc2F1bHRUb3RhbEVuZW1pZXM7CiAgICB0YWcudGV4dENvbnRlbnQ9KGlzT25saW5lPyfwn4yQINii2YbZhNin24zZhiB8ICc6JycpKyfZhdmI2K8g2KrbjNix2KfZhtiv2KfYstuMIOKAlCAnKyhjdXJyZW50TWFwP2N1cnJlbnRNYXAubmFtZTonJyk7CiAgfQp9CgovKiA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0KICAgSFVECiAgID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PSAqLwpmdW5jdGlvbiB1cGRhdGVIVURIUCgpewogIGNvbnN0IHBjdD1NYXRoLm1heCgwLHBsYXllci5ocC9NQVhfSFAqMTAwKTsKICBjb25zdCBmaWxsPWRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdocC1iYXItZmlsbCcpOwogIGZpbGwuc3R5bGUud2lkdGg9cGN0KyclJzsKICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnaHAtbnVtJykudGV4dENvbnRlbnQ9TWF0aC5yb3VuZChwbGF5ZXIuaHApOwogIGlmKHBjdDwzMCkgZmlsbC5zdHlsZS5iYWNrZ3JvdW5kPSdsaW5lYXItZ3JhZGllbnQoOTBkZWcsI2ZmM2IzYiwjZmY3YTVlKSc7CiAgZWxzZSBpZihwY3Q8NjApIGZpbGwuc3R5bGUuYmFja2dyb3VuZD0nbGluZWFyLWdyYWRpZW50KDkwZGVnLCNmZmIwMjAsI2ZmZDI1ZSknOwogIGVsc2UgZmlsbC5zdHlsZS5iYWNrZ3JvdW5kPSdsaW5lYXItZ3JhZGllbnQoOTBkZWcsIzJiZmY3YSwjNWVmZjhmKSc7Cn0KZnVuY3Rpb24gdXBkYXRlSFVEQW1tbygpeyBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnYW1tby1udW0nKS50ZXh0Q29udGVudD1hbW1vOyB9CmZ1bmN0aW9uIHVwZGF0ZUhVRFNjb3JlKCl7IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdzY29yZS1udW0nKS50ZXh0Q29udGVudD1zY29yZTsgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2tpbGwtbnVtJykudGV4dENvbnRlbnQ9a2lsbHM7IH0KCi8qID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PQogICBHQU1FIEZMT1cKICAgPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09ICovCmZ1bmN0aW9uIG9uUGxheWVyRGVhdGgoKXsKICBpZighcnVubmluZykgcmV0dXJuOwogIHJ1bm5pbmc9ZmFsc2U7CiAgaWYoaXNPbmxpbmUpIHNlbmRUb1BlZXIoe3R5cGU6J2dhbWVvdmVyJ30pOwogIGNvbnN0IHJlbWFpbmluZz1lbmVtaWVzLmZpbHRlcihlPT5lLmFsaXZlKS5sZW5ndGg7CiAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2RlZmVhdC1zdGF0cycpLnRleHRDb250ZW50PQogICAgKGdhbWVNb2RlPT09J3pvbWJpZSc/J9mF2YjYrCDYsdiz24zYr9mHOiAnK3dhdmVOdW1iZXI6J9iv2LTZhdmG2KfZhiDYqNin2YLbjOKAjNmF2KfZhtiv2Yc6ICcrcmVtYWluaW5nKSsKICAgICcgIHwgINqp2LTYqtmH4oCM2YfYpzogJytraWxscysnICB8ICDYp9mF2KrbjNin2LI6ICcrc2NvcmU7CiAgc2hvd1NjcmVlbignZ2FtZW92ZXItc2NyZWVuJyk7Cn0KCmZ1bmN0aW9uIHJlc2V0Q29tbW9uU3RhdGUoKXsKICBwbGF5ZXI9e3g6MCx6OjAseWF3OjAscGl0Y2g6MCxocDpNQVhfSFB9OwogIGFtbW89KGN1cnJlbnRHdW4/Y3VycmVudEd1bi5tYWc6TUFHX1NJWkUpOyByZWxvYWRpbmc9ZmFsc2U7IHNjb3JlPTA7IGtpbGxzPTA7IF9lbmVteUlkPTA7CiAgbGFzdERhbWFnZVRpbWU9cGVyZm9ybWFuY2Uubm93KCk7CiAgZW5lbWllcy5mb3JFYWNoKGU9PmVuZW1pZXNDb250YWluZXIucmVtb3ZlKGUuZ3JvdXApKTsgZW5lbWllcz1bXTsKICB1cGRhdGVIVURIUCgpOyB1cGRhdGVIVURBbW1vKCk7IHVwZGF0ZUhVRFNjb3JlKCk7CiAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3JlbG9hZC10ZXh0JykuY2xhc3NMaXN0LnJlbW92ZSgnc2hvdycpOwogIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdwMi1ocC13cmFwJykuc3R5bGUuZGlzcGxheT0nbm9uZSc7CiAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2tpbGwtZmVlZCcpLmlubmVySFRNTD0nJzsKfQoKZnVuY3Rpb24gc3RhcnRHYW1lKCl7CiAgZ2FtZU1vZGU9c2VsZWN0ZWRNb2RlOwogIGN1cnJlbnRHdW4gPSBHVU5TLmZpbmQoZz0+Zy5pZD09PXNlbGVjdGVkR3VuSWQpfHxHVU5TWzBdOwogIGNvbnN0IG1hcD1NQVBTW3NlbGVjdGVkTWFwSW5kZXhdOwogIGJ1aWxkTWFwKG1hcCk7IHJlc2V0Q29tbW9uU3RhdGUoKTsKICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnbWluaW1hcCcpLnN0eWxlLmRpc3BsYXk9J2Jsb2NrJzsKICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnY29pbi1odWQnKS5zdHlsZS5kaXNwbGF5PSdibG9jayc7CiAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2d1bi1odWQnKS5zdHlsZS5kaXNwbGF5PSdibG9jayc7CiAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2d1bi1odWQtbmFtZScpLnRleHRDb250ZW50PWN1cnJlbnRHdW4uaWNvbisnICcrY3VycmVudEd1bi5uYW1lOwogIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdndW4taHVkLW1vZGUnKS50ZXh0Q29udGVudD1jdXJyZW50R3VuLm1vZGU9PT0nYXV0byc/J9iq2YXYp9mF4oCM2K7ZiNiv2qnYp9ixJzon2KraqeKAjNi02YTbjNqpJzsKICB1cGRhdGVDb2luSFVEKCk7CgogIGlmKGlzT25saW5lKXsKICAgIGJ1aWxkUDJNZXNoKCk7CiAgICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncDItaHAtd3JhcCcpLnN0eWxlLmRpc3BsYXk9J2Jsb2NrJzsKICAgIHAyU3RhdGU9e3g6aXNIb3N0Py01OjUsejowLHlhdzowLGhwOk1BWF9IUCxhbGl2ZTp0cnVlfTsKICAgIC8vIFNwYXduIHBsYXllciBhcGFydCBmcm9tIHRlYW1tYXRlCiAgICBwbGF5ZXIueCA9IGlzSG9zdCA/IDUgOiAtNTsKICB9CgogIGlmKGdhbWVNb2RlPT09J3pvbWJpZScpewogICAgd2F2ZVRyYW5zaXRpb249ZmFsc2U7IGJlZ2luWm9tYmllV2F2ZSgxKTsKICB9IGVsc2UgewogICAgYXNzYXVsdFRvdGFsRW5lbWllcz1tYXAuZW5lbXlTcGF3bnMubGVuZ3RoOwogICAgbWFwLmVuZW15U3Bhd25zLmZvckVhY2gocG9zPT5zcGF3blNvbGRpZXIocG9zKSk7IHVwZGF0ZVJvdW5kSW5mbygpOwogIH0KCiAgLy8gSWYgaG9zdCBpbiBvbmxpbmUgbW9kZSwgdGVsbCBndWVzdCB0byBzdGFydAogIGlmKGlzT25saW5lICYmIGlzSG9zdCl7CiAgICBzZW5kVG9QZWVyKHt0eXBlOidzdGFydCcsIG1vZGU6c2VsZWN0ZWRNb2RlLCBtYXBJbmRleDpzZWxlY3RlZE1hcEluZGV4fSk7CiAgICBhZGRLaWxsRmVlZCgn8J+MkCDYqNin2LLbjCDYotmG2YTYp9uM2YYg2LTYsdmI2Lkg2LTYryEnKTsKICB9CgogIHJ1bm5pbmc9dHJ1ZTsgaGlkZUFsbFNjcmVlbnMoKTsKICB0cnl7IGRvY3VtZW50LmRvY3VtZW50RWxlbWVudC5yZXF1ZXN0RnVsbHNjcmVlbiYmZG9jdW1lbnQuZG9jdW1lbnRFbGVtZW50LnJlcXVlc3RGdWxsc2NyZWVuKCkuY2F0Y2goKCk9Pnt9KTsgfWNhdGNoKGUpe30KICB0cnl7IHNjcmVlbi5vcmllbnRhdGlvbiYmc2NyZWVuLm9yaWVudGF0aW9uLmxvY2smJnNjcmVlbi5vcmllbnRhdGlvbi5sb2NrKCdsYW5kc2NhcGUnKS5jYXRjaCgoKT0+e30pOyB9Y2F0Y2goZSl7fQogIGNsb2NrLmdldERlbHRhKCk7Cn0KCmZ1bmN0aW9uIGNvbnRpbnVlWm9tYmllKCl7CiAgcGxheWVyLmhwPU1BWF9IUDsgYW1tbz1NQUdfU0laRTsgdXBkYXRlSFVESFAoKTsgdXBkYXRlSFVEQW1tbygpOwogIHdhdmVUcmFuc2l0aW9uPWZhbHNlOyBydW5uaW5nPXRydWU7IGhpZGVBbGxTY3JlZW5zKCk7IGJlZ2luWm9tYmllV2F2ZSh3YXZlTnVtYmVyKzEpOwp9CgovKiA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0KICAgU0NSRUVOUwogICA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0gKi8KY29uc3QgU0NSRUVOUz1bJ21haW4tbWVudScsJ21vZGUtc2VsZWN0JywnbWFwLXNlbGVjdCcsJ3ZpY3Rvcnktc2NyZWVuJywnZ2FtZW92ZXItc2NyZWVuJywnbXVsdGktc2NyZWVuJywnbG9iYnktc2NyZWVuJywnZ3VuLXNlbGVjdCcsJ3Nob3Atc2NyZWVuJ107CmZ1bmN0aW9uIHNob3dTY3JlZW4oaWQpeyBTQ1JFRU5TLmZvckVhY2gocz0+eyBkb2N1bWVudC5nZXRFbGVtZW50QnlJZChzKS5zdHlsZS5kaXNwbGF5PShzPT09aWQpPydmbGV4Jzonbm9uZSc7IH0pOyB9CmZ1bmN0aW9uIGhpZGVBbGxTY3JlZW5zKCl7IFNDUkVFTlMuZm9yRWFjaChzPT57IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKHMpLnN0eWxlLmRpc3BsYXk9J25vbmUnOyB9KTsgfQoKZnVuY3Rpb24gYnVpbGRNYXBDYXJkcygpewogIGNvbnN0IGdyaWQ9ZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ21hcC1jYXJkLWdyaWQnKTsgZ3JpZC5pbm5lckhUTUw9Jyc7CiAgTUFQUy5mb3JFYWNoKChtLGkpPT57CiAgICBjb25zdCBjYXJkPWRvY3VtZW50LmNyZWF0ZUVsZW1lbnQoJ2RpdicpOyBjYXJkLmNsYXNzTmFtZT0nY2FyZCc7CiAgICBjYXJkLmlubmVySFRNTD0nPGRpdiBjbGFzcz0iaWMiPvCfl7rvuI88L2Rpdj48aDM+JyttLm5hbWUrJzwvaDM+PHA+JyttLmRlc2MrJzwvcD4nKwogICAgICAnPGRpdiBjbGFzcz0ic3dhdGNoIiBzdHlsZT0iYmFja2dyb3VuZDojJyttLmdyb3VuZC50b1N0cmluZygxNikucGFkU3RhcnQoNiwnMCcpKyc7XCI+PC9kaXY+JzsKICAgIGNhcmQuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCgpPT57IHNlbGVjdGVkTWFwSW5kZXg9aTsgYnVpbGRHdW5HcmlkKCk7IHNob3dTY3JlZW4oJ2d1bi1zZWxlY3QnKTsgfSk7CiAgICBncmlkLmFwcGVuZENoaWxkKGNhcmQpOwogIH0pOwp9CgovKiA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0KICAgVUkgRVZFTlRTCiAgID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PSAqLwpkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgndG8tbW9kZS1zZWxlY3QtYnRuJykuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCgpPT57IGlzT25saW5lPWZhbHNlOyBzaG93U2NyZWVuKCdtb2RlLXNlbGVjdCcpOyB9KTsKZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3RvLW9ubGluZS1idG4nKS5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsKCk9Pnsgc2hvd1NjcmVlbignbXVsdGktc2NyZWVuJyk7IHNldHVwT25saW5lQ3JlYXRlKCk7IH0pOwpkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnbXVsdGlCYWNrQnRuJykuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCgpPT57IGlmKHBlZXIpe3RyeXtwZWVyLmRlc3Ryb3koKTt9Y2F0Y2goZSl7fX0gcGVlcj1udWxsOyBjb25uPW51bGw7IGlzT25saW5lPWZhbHNlOyBzaG93U2NyZWVuKCdtYWluLW1lbnUnKTsgfSk7CmRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdtb2RlLWJhY2stYnRuJykuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCgpPT5zaG93U2NyZWVuKCdtYWluLW1lbnUnKSk7CmRvY3VtZW50LnF1ZXJ5U2VsZWN0b3JBbGwoJyNtb2RlLXNlbGVjdCAuY2FyZCcpLmZvckVhY2goY2FyZD0+ewogIGNhcmQuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCgpPT57IHNlbGVjdGVkTW9kZT1jYXJkLmdldEF0dHJpYnV0ZSgnZGF0YS1tb2RlJyk7IHNob3dTY3JlZW4oJ21hcC1zZWxlY3QnKTsgfSk7Cn0pOwpkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnbWFwLWJhY2stYnRuJykuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCgpPT5zaG93U2NyZWVuKCdtb2RlLXNlbGVjdCcpKTsKZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2NvbnRpbnVlLWJ0bicpLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJyxjb250aW51ZVpvbWJpZSk7CmRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCd2aWN0b3J5LXJldHJ5LWJ0bicpLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJyxzdGFydEdhbWUpOwpkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgndmljdG9yeS1tZW51LWJ0bicpLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywoKT0+c2hvd1NjcmVlbignbWFpbi1tZW51JykpOwpkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZGVmZWF0LXJldHJ5LWJ0bicpLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJyxzdGFydEdhbWUpOwpkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZGVmZWF0LW1lbnUtYnRuJykuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCgpPT5zaG93U2NyZWVuKCdtYWluLW1lbnUnKSk7CmRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdob21lLWJ0bicpLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywoKT0+eyBydW5uaW5nPWZhbHNlOyBzaG93U2NyZWVuKCdtYWluLW1lbnUnKTsgfSk7CmRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdqb2luQnRuJykuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCgpPT57IGVuc3VyZUF1ZGlvKCk7IGRvSm9pbigpOyB9KTsKZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2NvcHlMaW5rQnRuJykuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCgpPT57CiAgY29uc3QgdXJsPWxvY2F0aW9uLmhyZWYuc3BsaXQoJz8nKVswXSsnP3Jvb209JytvbmxpbmVSb29tQ29kZTsKICB0cnl7bmF2aWdhdG9yLmNsaXBib2FyZC53cml0ZVRleHQodXJsKTt9Y2F0Y2goZSl7fQogIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdjb3B5TGlua0J0bicpLnRleHRDb250ZW50PSfinIUg2YTbjNmG2qkg2qnZvtuMINi02K8hJzsKICBzZXRUaW1lb3V0KCgpPT57IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdjb3B5TGlua0J0bicpLnRleHRDb250ZW50PSfwn5SXINqp2b7bjCDZhNuM2YbaqSDYr9i52YjYqic7IH0sMjAwMCk7Cn0pOwoKLyogPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09CiAgIElOUFVUIOKAlCBUT1VDSAogICA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0gKi8KY29uc3Qgam95QmFzZT1kb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnam95LWJhc2UnKTsKY29uc3Qgam95U3RpY2s9ZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2pveS1zdGljaycpOwpjb25zdCBzaG9vdEJ0bj1kb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnc2hvb3QtYnRuJyk7CmNvbnN0IHJlbG9hZEJ0bj1kb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncmVsb2FkLWJ0bicpOwoKZnVuY3Rpb24gaW5SZWN0KGVsLHgseSl7IGNvbnN0IHI9ZWwuZ2V0Qm91bmRpbmdDbGllbnRSZWN0KCk7IHJldHVybiB4Pj1yLmxlZnQmJng8PXIucmlnaHQmJnk+PXIudG9wJiZ5PD1yLmJvdHRvbTsgfQoKZnVuY3Rpb24gc3RhcnRKb3kodG91Y2gpewogIGpveS5hY3RpdmU9dHJ1ZTsgam95LmlkPXRvdWNoLmlkZW50aWZpZXI7IGpveS5iYXNlWD10b3VjaC5jbGllbnRYOyBqb3kuYmFzZVk9dG91Y2guY2xpZW50WTsgam95LmR4PTA7IGpveS5keT0wOwogIGpveUJhc2Uuc3R5bGUubGVmdD0odG91Y2guY2xpZW50WC01NSkrJ3B4Jzsgam95QmFzZS5zdHlsZS50b3A9KHRvdWNoLmNsaWVudFktNTUpKydweCc7IGpveUJhc2Uuc3R5bGUuZGlzcGxheT0nYmxvY2snOwogIGpveVN0aWNrLnN0eWxlLmxlZnQ9KHRvdWNoLmNsaWVudFgtMjQpKydweCc7IGpveVN0aWNrLnN0eWxlLnRvcD0odG91Y2guY2xpZW50WS0yNCkrJ3B4Jzsgam95U3RpY2suc3R5bGUuZGlzcGxheT0nYmxvY2snOwp9CmZ1bmN0aW9uIG1vdmVKb3kodG91Y2gpewogIGNvbnN0IG1heFI9NTA7IGxldCBkeD10b3VjaC5jbGllbnRYLWpveS5iYXNlWCwgZHk9dG91Y2guY2xpZW50WS1qb3kuYmFzZVk7CiAgY29uc3QgZD1NYXRoLnNxcnQoZHgqZHgrZHkqZHkpOyBpZihkPm1heFIpe2R4PWR4L2QqbWF4UjtkeT1keS9kKm1heFI7fQogIGpveS5keD1keC9tYXhSOyBqb3kuZHk9ZHkvbWF4UjsKICBqb3lTdGljay5zdHlsZS5sZWZ0PShqb3kuYmFzZVgrZHgtMjQpKydweCc7IGpveVN0aWNrLnN0eWxlLnRvcD0oam95LmJhc2VZK2R5LTI0KSsncHgnOwp9CmZ1bmN0aW9uIGVuZEpveSgpeyBqb3kuYWN0aXZlPWZhbHNlOyBqb3kuaWQ9bnVsbDsgam95LmR4PTA7IGpveS5keT0wOyBqb3lCYXNlLnN0eWxlLmRpc3BsYXk9J25vbmUnOyBqb3lTdGljay5zdHlsZS5kaXNwbGF5PSdub25lJzsgfQoKZnVuY3Rpb24gaGFuZGxlVG91Y2hTdGFydChlKXsKICBlbnN1cmVBdWRpbygpOwogIGlmKCFydW5uaW5nKSByZXR1cm47CiAgZm9yKGNvbnN0IHQgb2YgZS5jaGFuZ2VkVG91Y2hlcyl7CiAgICBpZihpblJlY3Qoc2hvb3RCdG4sdC5jbGllbnRYLHQuY2xpZW50WSkpeyBzaG9vdEJ0blN0YXRlLmhvbGRpbmc9dHJ1ZTsgdHJ5U2hvb3QoKTsgY2xlYXJJbnRlcnZhbChzaG9vdEJ0blN0YXRlLmludGVydmFsKTsgc2hvb3RCdG5TdGF0ZS5pbnRlcnZhbD1zZXRJbnRlcnZhbCh0cnlTaG9vdCxGSVJFX0NPT0xET1dOKTsgY29udGludWU7IH0KICAgIGlmKGluUmVjdChyZWxvYWRCdG4sdC5jbGllbnRYLHQuY2xpZW50WSkpeyBzdGFydFJlbG9hZCgpOyBjb250aW51ZTsgfQogICAgaWYodC5jbGllbnRYPHdpbmRvdy5pbm5lcldpZHRoKjAuNSYmIWpveS5hY3RpdmUpeyBzdGFydEpveSh0KTsgY29udGludWU7IH0KICAgIGlmKCFsb29rLmFjdGl2ZSl7IGxvb2suYWN0aXZlPXRydWU7IGxvb2suaWQ9dC5pZGVudGlmaWVyOyBsb29rLmxhc3RYPXQuY2xpZW50WDsgbG9vay5sYXN0WT10LmNsaWVudFk7IH0KICB9Cn0KZnVuY3Rpb24gaGFuZGxlVG91Y2hNb3ZlKGUpewogIGlmKCFydW5uaW5nKSByZXR1cm47CiAgZm9yKGNvbnN0IHQgb2YgZS5jaGFuZ2VkVG91Y2hlcyl7CiAgICBpZihqb3kuYWN0aXZlJiZ0LmlkZW50aWZpZXI9PT1qb3kuaWQpeyBtb3ZlSm95KHQpOyBjb250aW51ZTsgfQogICAgaWYobG9vay5hY3RpdmUmJnQuaWRlbnRpZmllcj09PWxvb2suaWQpewogICAgICBjb25zdCBkeD10LmNsaWVudFgtbG9vay5sYXN0WCwgZHk9dC5jbGllbnRZLWxvb2subGFzdFk7CiAgICAgIGxvb2subGFzdFg9dC5jbGllbnRYOyBsb29rLmxhc3RZPXQuY2xpZW50WTsKICAgICAgcGxheWVyLnlhdy09ZHgqMC4wMDQyOyBwbGF5ZXIucGl0Y2gtPWR5KjAuMDA0MjsKICAgICAgcGxheWVyLnBpdGNoPU1hdGgubWF4KC0xLjI1LE1hdGgubWluKDEuMjUscGxheWVyLnBpdGNoKSk7CiAgICB9CiAgfQp9CmZ1bmN0aW9uIGhhbmRsZVRvdWNoRW5kKGUpewogIGZvcihjb25zdCB0IG9mIGUuY2hhbmdlZFRvdWNoZXMpewogICAgaWYoam95LmFjdGl2ZSYmdC5pZGVudGlmaWVyPT09am95LmlkKSBlbmRKb3koKTsKICAgIGlmKGxvb2suYWN0aXZlJiZ0LmlkZW50aWZpZXI9PT1sb29rLmlkKXsgbG9vay5hY3RpdmU9ZmFsc2U7IGxvb2suaWQ9bnVsbDsgfQogIH0KICBsZXQgYW55RG93bj1mYWxzZTsKICBmb3IoY29uc3QgdCBvZiBlLnRvdWNoZXMpeyBpZihpblJlY3Qoc2hvb3RCdG4sdC5jbGllbnRYLHQuY2xpZW50WSkpIGFueURvd249dHJ1ZTsgfQogIGlmKCFhbnlEb3duKXsgc2hvb3RCdG5TdGF0ZS5ob2xkaW5nPWZhbHNlOyBjbGVhckludGVydmFsKHNob290QnRuU3RhdGUuaW50ZXJ2YWwpOyB9Cn0KCmRvY3VtZW50LmFkZEV2ZW50TGlzdGVuZXIoJ3RvdWNoc3RhcnQnLGhhbmRsZVRvdWNoU3RhcnQse3Bhc3NpdmU6dHJ1ZX0pOwpkb2N1bWVudC5hZGRFdmVudExpc3RlbmVyKCd0b3VjaG1vdmUnLGhhbmRsZVRvdWNoTW92ZSx7cGFzc2l2ZTp0cnVlfSk7CmRvY3VtZW50LmFkZEV2ZW50TGlzdGVuZXIoJ3RvdWNoZW5kJyxoYW5kbGVUb3VjaEVuZCx7cGFzc2l2ZTp0cnVlfSk7CmRvY3VtZW50LmFkZEV2ZW50TGlzdGVuZXIoJ3RvdWNoY2FuY2VsJyxoYW5kbGVUb3VjaEVuZCx7cGFzc2l2ZTp0cnVlfSk7CgovKiBEZXNrdG9wICovCmNvbnN0IGtleXM9e307CndpbmRvdy5hZGRFdmVudExpc3RlbmVyKCdrZXlkb3duJyxlPT57a2V5c1tlLmtleS50b0xvd2VyQ2FzZSgpXT10cnVlO30pOwp3aW5kb3cuYWRkRXZlbnRMaXN0ZW5lcigna2V5dXAnLGU9PntrZXlzW2Uua2V5LnRvTG93ZXJDYXNlKCldPWZhbHNlO30pOwpsZXQgbW91c2VEb3duPWZhbHNlLCBsYXN0TVg9MCwgbGFzdE1ZPTA7CmRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdnYW1lQ2FudmFzJykuYWRkRXZlbnRMaXN0ZW5lcignbW91c2Vkb3duJyxlPT57IGVuc3VyZUF1ZGlvKCk7IG1vdXNlRG93bj10cnVlOyBsYXN0TVg9ZS5jbGllbnRYOyBsYXN0TVk9ZS5jbGllbnRZOyB9KTsKd2luZG93LmFkZEV2ZW50TGlzdGVuZXIoJ21vdXNldXAnLCgpPT5tb3VzZURvd249ZmFsc2UpOwp3aW5kb3cuYWRkRXZlbnRMaXN0ZW5lcignbW91c2Vtb3ZlJyxlPT57CiAgaWYoIW1vdXNlRG93bnx8IXJ1bm5pbmcpIHJldHVybjsKICBjb25zdCBkeD1lLmNsaWVudFgtbGFzdE1YLGR5PWUuY2xpZW50WS1sYXN0TVk7IGxhc3RNWD1lLmNsaWVudFg7IGxhc3RNWT1lLmNsaWVudFk7CiAgcGxheWVyLnlhdy09ZHgqMC4wMDM7IHBsYXllci5waXRjaD1NYXRoLm1heCgtMS4yNSxNYXRoLm1pbigxLjI1LHBsYXllci5waXRjaC1keSowLjAwMykpOwp9KTsKd2luZG93LmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJyxlPT57IGlmKHJ1bm5pbmcmJmUudGFyZ2V0LmlkPT09J2dhbWVDYW52YXMnKXsgZW5zdXJlQXVkaW8oKTsgdHJ5U2hvb3QoKTsgfSB9KTsKd2luZG93LmFkZEV2ZW50TGlzdGVuZXIoJ2tleWRvd24nLGU9PnsgaWYoZS5rZXkudG9Mb3dlckNhc2UoKT09PSdyJykgc3RhcnRSZWxvYWQoKTsgfSk7CgovKiA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0KICAgTUFJTiBMT09QCiAgID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PSAqLwpmdW5jdGlvbiB1cGRhdGVQbGF5ZXJNb3ZlbWVudChkZWx0YSl7CiAgaWYoTWF0aC5hYnMoam95LmR4KTwwLjA1JiZNYXRoLmFicyhqb3kuZHkpPDAuMDUmJiFrZXlzWyd3J10mJiFrZXlzWydhJ10mJiFrZXlzWydzJ10mJiFrZXlzWydkJ10pIHJldHVybjsKICBsZXQgZng9MCxmej0wOwogIGlmKE1hdGguYWJzKGpveS5keCk+MC4wNXx8TWF0aC5hYnMoam95LmR5KT4wLjA1KXsgZng9am95LmR4OyBmej1qb3kuZHk7IH0KICBlbHNleyBpZihrZXlzWyd3J10pZnotPTE7IGlmKGtleXNbJ3MnXSlmeis9MTsgaWYoa2V5c1snYSddKWZ4LT0xOyBpZihrZXlzWydkJ10pZngrPTE7IH0KICBjb25zdCBmdz0tTWF0aC5zaW4ocGxheWVyLnlhdyksIGZ6Mj0tTWF0aC5jb3MocGxheWVyLnlhdyk7CiAgY29uc3Qgcng9TWF0aC5jb3MocGxheWVyLnlhdyksIHJ6PS1NYXRoLnNpbihwbGF5ZXIueWF3KTsKICBjb25zdCBteD1mdyooLWZ6KStyeCpmeCwgbXo9ZnoyKigtZnopK3J6KmZ4OwogIGNvbnN0IGxlbj1NYXRoLnNxcnQobXgqbXgrbXoqbXopfHwxOwogIGNvbnN0IHN4PShteC9sZW4pKk1PVkVfU1BFRUQqZGVsdGEsIHN6PShtei9sZW4pKk1PVkVfU1BFRUQqZGVsdGE7CiAgY29uc3Qgbng9cGxheWVyLngrc3g7IGlmKCFjb2xsaWRlc0F0KG54LHBsYXllci56KSkgcGxheWVyLng9bng7CiAgY29uc3Qgbno9cGxheWVyLnorc3o7IGlmKCFjb2xsaWRlc0F0KHBsYXllci54LG56KSkgcGxheWVyLno9bno7Cn0KCmxldCBsYXN0UG9zU2VudD0wOwpmdW5jdGlvbiBhbmltYXRlKCl7CiAgcmVxdWVzdEFuaW1hdGlvbkZyYW1lKGFuaW1hdGUpOwogIGNvbnN0IGRlbHRhPU1hdGgubWluKGNsb2NrLmdldERlbHRhKCksMC4wNSk7CiAgaWYocnVubmluZyl7CiAgICB1cGRhdGVQbGF5ZXJNb3ZlbWVudChkZWx0YSk7CiAgICB1cGRhdGVFbmVtaWVzKGRlbHRhKTsKICAgIGlmKGdhbWVNb2RlPT09J3pvbWJpZScpIGNoZWNrWm9tYmllV2F2ZUNsZWFyKCk7CiAgICBpZihwbGF5ZXIuaHA8TUFYX0hQJiZwZXJmb3JtYW5jZS5ub3coKS1sYXN0RGFtYWdlVGltZT4zMDAwKXsKICAgICAgcGxheWVyLmhwPU1hdGgubWluKE1BWF9IUCxwbGF5ZXIuaHArSFBfUkVHRU4qZGVsdGEpOyB1cGRhdGVIVURIUCgpOwogICAgfQogICAgY2FtZXJhLnBvc2l0aW9uLnNldChwbGF5ZXIueCxQTEFZRVJfSEVJR0hULHBsYXllci56KTsKICAgIGNhbWVyYS5yb3RhdGlvbi5vcmRlcj0nWVhaJzsgY2FtZXJhLnJvdGF0aW9uLnk9cGxheWVyLnlhdzsgY2FtZXJhLnJvdGF0aW9uLng9cGxheWVyLnBpdGNoOwoKICAgIC8vIFNlbmQgcG9zaXRpb24gdG8gcGVlcgogICAgaWYoaXNPbmxpbmUgJiYgY29ubiAmJiBjb25uLm9wZW4gJiYgcGVyZm9ybWFuY2Uubm93KCktbGFzdFBvc1NlbnQgPiBTWU5DX0lOVEVSVkFMKXsKICAgICAgbGFzdFBvc1NlbnQ9cGVyZm9ybWFuY2Uubm93KCk7CiAgICAgIHNlbmRUb1BlZXIoe3R5cGU6J3BvcycsIHg6cGxheWVyLngsIHo6cGxheWVyLnosIHlhdzpwbGF5ZXIueWF3LCBocDpwbGF5ZXIuaHAsIGFsaXZlOnBsYXllci5ocD4wfSk7CiAgICB9CiAgICB1cGRhdGVQMk1lc2goKTsKICB9CiAgcmVuZGVyZXIucmVuZGVyKHNjZW5lLGNhbWVyYSk7CiAgaWYocnVubmluZykgZHJhd01pbmltYXAoKTsKfQoKCi8qID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PQogICBNSU5JTUFQCiAgID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PSAqLwpjb25zdCBtbUNhbnZhcyA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdtaW5pbWFwQ2FudmFzJyk7CmNvbnN0IG1tQ3R4ID0gbW1DYW52YXMuZ2V0Q29udGV4dCgnMmQnKTsKY29uc3QgTU1fU0laRSA9IDEzMDsKY29uc3QgTU1fU0NBTEUgPSBNTV9TSVpFIC8gKEFSRU5BX0hBTEYqMik7CgpmdW5jdGlvbiBkcmF3TWluaW1hcCgpewogIGlmKCFjdXJyZW50TWFwKSByZXR1cm47CiAgbW1DdHguY2xlYXJSZWN0KDAsMCxNTV9TSVpFLE1NX1NJWkUpOwogIC8vIGJhY2tncm91bmQKICBtbUN0eC5maWxsU3R5bGU9J3JnYmEoNSw4LDEwLDAuODUpJzsKICBtbUN0eC5maWxsUmVjdCgwLDAsTU1fU0laRSxNTV9TSVpFKTsKICAvLyBvYnN0YWNsZXMKICBtbUN0eC5maWxsU3R5bGU9J3JnYmEoMCwyMjksMjU1LDAuMzUpJzsKICBmb3IoY29uc3QgbyBvZiBjdXJyZW50T2JzdGFjbGVzRGF0YSl7CiAgICBjb25zdCBteD0oby54K0FSRU5BX0hBTEYpKk1NX1NDQUxFLCBtej0oby56K0FSRU5BX0hBTEYpKk1NX1NDQUxFOwogICAgbW1DdHguZmlsbFJlY3QobXgtby53Kk1NX1NDQUxFLzIsIG16LW8uZCpNTV9TQ0FMRS8yLCBvLncqTU1fU0NBTEUsIG8uZCpNTV9TQ0FMRSk7CiAgfQogIC8vIHdhbGxzIGJvcmRlcgogIG1tQ3R4LnN0cm9rZVN0eWxlPSdyZ2JhKDAsMjI5LDI1NSwwLjYpJzsKICBtbUN0eC5saW5lV2lkdGg9MS41OwogIG1tQ3R4LnN0cm9rZVJlY3QoMSwxLE1NX1NJWkUtMixNTV9TSVpFLTIpOwogIC8vIGVuZW1pZXMKICBmb3IoY29uc3QgZSBvZiBlbmVtaWVzKXsKICAgIGlmKCFlLmFsaXZlKSBjb250aW51ZTsKICAgIGNvbnN0IGV4PShlLmdyb3VwLnBvc2l0aW9uLngrQVJFTkFfSEFMRikqTU1fU0NBTEU7CiAgICBjb25zdCBlej0oZS5ncm91cC5wb3NpdGlvbi56K0FSRU5BX0hBTEYpKk1NX1NDQUxFOwogICAgbW1DdHguZmlsbFN0eWxlPWUudHlwZT09PSd6b21iaWUnPycjNmZhZTVhJzonI2ZmNDQ0NCc7CiAgICBtbUN0eC5iZWdpblBhdGgoKTsgbW1DdHguYXJjKGV4LGV6LDMsMCxNYXRoLlBJKjIpOyBtbUN0eC5maWxsKCk7CiAgfQogIC8vIHRlYW1tYXRlCiAgaWYoaXNPbmxpbmUgJiYgcDJTdGF0ZS5hbGl2ZSl7CiAgICBjb25zdCBwMng9KHAyU3RhdGUueCtBUkVOQV9IQUxGKSpNTV9TQ0FMRSwgcDJ6PShwMlN0YXRlLnorQVJFTkFfSEFMRikqTU1fU0NBTEU7CiAgICBtbUN0eC5maWxsU3R5bGU9JyNjNzdkZmYnOwogICAgbW1DdHguYmVnaW5QYXRoKCk7IG1tQ3R4LmFyYyhwMngscDJ6LDQsMCxNYXRoLlBJKjIpOyBtbUN0eC5maWxsKCk7CiAgfQogIC8vIHBsYXllciAod2l0aCBkaXJlY3Rpb24gYXJyb3cpCiAgY29uc3QgcHg9KHBsYXllci54K0FSRU5BX0hBTEYpKk1NX1NDQUxFLCBwej0ocGxheWVyLnorQVJFTkFfSEFMRikqTU1fU0NBTEU7CiAgbW1DdHguZmlsbFN0eWxlPScjMDBlNWZmJzsKICBtbUN0eC5iZWdpblBhdGgoKTsgbW1DdHguYXJjKHB4LHB6LDUsMCxNYXRoLlBJKjIpOyBtbUN0eC5maWxsKCk7CiAgLy8gZGlyZWN0aW9uIGxpbmUKICBjb25zdCBhbmdsZSA9IC1wbGF5ZXIueWF3IC0gTWF0aC5QSS8yOwogIG1tQ3R4LnN0cm9rZVN0eWxlPScjMDBlNWZmJzsKICBtbUN0eC5saW5lV2lkdGg9MS41OwogIG1tQ3R4LmJlZ2luUGF0aCgpOwogIG1tQ3R4Lm1vdmVUbyhweCxweik7CiAgbW1DdHgubGluZVRvKHB4K01hdGguY29zKGFuZ2xlKSoxMCwgcHorTWF0aC5zaW4oYW5nbGUpKjEwKTsKICBtbUN0eC5zdHJva2UoKTsKfQoKCi8vIEd1bi1zZWxlY3QgZXZlbnRzCmRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdndW4tYmFjay1idG4nKS5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsKCk9PnNob3dTY3JlZW4oJ21hcC1zZWxlY3QnKSk7CmRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdndW4tc2hvcC1idG4nKS5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsKCk9PnsgYnVpbGRTaG9wKCk7IHNob3dTY3JlZW4oJ3Nob3Atc2NyZWVuJyk7IH0pOwpkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnc2hvcC1iYWNrLWJ0bicpLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywoKT0+eyBidWlsZEd1bkdyaWQoKTsgc2hvd1NjcmVlbignZ3VuLXNlbGVjdCcpOyB9KTsKZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2d1bi1jb25maXJtLWJ0bicpLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywoKT0+eyBzdGFydEdhbWUoKTsgfSk7CgovKiA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0KICAgQk9PVAogICA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0gKi8KaW5pdFRocmVlKCk7IGJ1aWxkTWFwQ2FyZHMoKTsgYnVpbGRHdW5HcmlkKCk7IHVwZGF0ZUNvaW5IVUQoKTsKdXBkYXRlSFVESFAoKTsgdXBkYXRlSFVEQW1tbygpOyB1cGRhdGVIVURTY29yZSgpOwpzaG93U2NyZWVuKCdtYWluLW1lbnUnKTsgYW5pbWF0ZSgpOwoKLy8gQXV0by1qb2luIGZyb20gVVJMID9yb29tPUNPREUKY29uc3QgdXJsUm9vbSA9IG5ldyBVUkxTZWFyY2hQYXJhbXMobG9jYXRpb24uc2VhcmNoKS5nZXQoJ3Jvb20nKTsKaWYodXJsUm9vbSAmJiB1cmxSb29tLmxlbmd0aD09PTYpewogIHNob3dTY3JlZW4oJ211bHRpLXNjcmVlbicpOwogIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdqb2luQ29kZUlucHV0JykudmFsdWU9dXJsUm9vbTsKICBzZXRUaW1lb3V0KCgpPT57IGVuc3VyZUF1ZGlvKCk7IGRvSm9pbigpOyB9LDgwMCk7Cn0KCn0pKCk7Cjwvc2NyaXB0Pgo8L2JvZHk+CjwvaHRtbD4K";

/* ======================= NEW MINI GAMES ======================= */

/* ---- TicTacToe ---- */
let ttt = { board:[], turn:'X', mySymbol:'X', scores:{X:0,O:0}, waiting:false };

function startTicTacToe(){
  const overlay = document.getElementById('tttOverlay');
  overlay.classList.remove('hidden');
  ttt.board = Array(9).fill('');
  ttt.mySymbol = miniOnline ? (miniIsHost ? 'X' : 'O') : 'X';
  ttt.turn = 'X';
  ttt.waiting = false;
  ttt.scores = {X:0,O:0};
  renderTTT();
}

function renderTTT(){
  const board = document.getElementById('tttBoard');
  board.innerHTML = '';
  const isMyTurn = !miniOnline || ttt.turn === ttt.mySymbol;
  ttt.board.forEach((cell,i)=>{
    const div = document.createElement('div');
    div.className = 'ttt-cell' + (cell?' '+cell.toLowerCase():'');
    div.textContent = cell==='X'?'❌':cell==='O'?'⭕':'';
    div.addEventListener('click', ()=>tttClick(i));
    board.appendChild(div);
  });
  const status = document.getElementById('tttStatus');
  const sym = ttt.turn==='X'?'❌':'⭕';
  if(!miniOnline){
    status.textContent = ttt.turn==='X' ? `نوبت تو (❌)` : `نوبت هوش مصنوعی (⭕)`;
  } else {
    status.textContent = isMyTurn ? `نوبت توئه! (${ttt.mySymbol==='X'?'❌':'⭕'})` : `منتظر حریف... (${sym})`;
  }
  const sc = document.getElementById('tttScore');
  if(sc){
    const mySc = ttt.scores[ttt.mySymbol]||0;
    const oppSym = ttt.mySymbol==='X'?'O':'X';
    sc.innerHTML = `تو: <b>${mySc}</b> | دوستت: <b>${ttt.scores[oppSym]||0}</b>`;
  }
}

function tttClick(i){
  if(ttt.board[i]) return;
  const isMyTurn = !miniOnline || ttt.turn === ttt.mySymbol;
  if(!isMyTurn) return;
  ttt.board[i] = ttt.turn;
  if(miniOnline) sendMini({type:'tttMove', index:i});
  sfxClick();
  checkTTT();
  renderTTT();
  if(!miniOnline && !tttWinner(ttt.board) && ttt.board.includes('') && ttt.turn==='O'){
    setTimeout(tttAI, 400);
  }
}

function tttAI(){
  // Minimax AI
  let best = -Infinity, move = -1;
  for(let i=0;i<9;i++){
    if(!ttt.board[i]){
      ttt.board[i]='O';
      const score = minimax(ttt.board, 0, false);
      ttt.board[i]='';
      if(score>best){best=score;move=i;}
    }
  }
  if(move>=0){ ttt.board[move]='O'; sfxClick(); checkTTT(); renderTTT(); }
}

function minimax(board, depth, isMax){
  const w = tttWinner(board);
  if(w==='O') return 10-depth;
  if(w==='X') return depth-10;
  if(!board.includes('')) return 0;
  if(isMax){
    let best=-Infinity;
    for(let i=0;i<9;i++) if(!board[i]){ board[i]='O'; best=Math.max(best,minimax(board,depth+1,false)); board[i]=''; }
    return best;
  } else {
    let best=Infinity;
    for(let i=0;i<9;i++) if(!board[i]){ board[i]='X'; best=Math.min(best,minimax(board,depth+1,true)); board[i]=''; }
    return best;
  }
}

function tttWinner(board){
  const lines=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  for(const [a,b,c] of lines) if(board[a]&&board[a]===board[b]&&board[a]===board[c]) return board[a];
  return null;
}

function checkTTT(){
  const w = tttWinner(ttt.board);
  if(w){
    ttt.scores[w]=(ttt.scores[w]||0)+1;
    const isMe = w===ttt.mySymbol;
    const emoji = w==='X'?'❌':'⭕';
    setTimeout(()=>{
      const msg = !miniOnline ? (w==='X'?'تو بردی! 🎉':'هوش مصنوعی برد! 🤖') : (isMe?'تو بردی! 🎉':'حریف برد!');
      alert(msg);
      ttt.board=Array(9).fill(''); ttt.turn='X';
      if(!miniOnline || miniIsHost) renderTTT();
      else renderTTT();
    }, 100);
    if(!miniHighScores.tictactoe) miniHighScores.tictactoe=0;
    if(isMe||(!miniOnline&&w==='X')){ miniHighScores.tictactoe=(miniHighScores.tictactoe||0)+1; saveGame(); }
    return;
  }
  if(!ttt.board.includes('')){
    setTimeout(()=>{ alert('مساوی! 🤝'); ttt.board=Array(9).fill(''); ttt.turn='X'; renderTTT(); },100);
    return;
  }
  ttt.turn = ttt.turn==='X'?'O':'X';
}

document.getElementById('tttRestartBtn').addEventListener('click',()=>{
  ttt.board=Array(9).fill(''); ttt.turn='X'; renderTTT();
  if(miniOnline) sendMini({type:'tttRestart'});
});
document.getElementById('tttBackBtn').addEventListener('click',()=>{
  document.getElementById('tttOverlay').classList.add('hidden');
  openMiniMenu();
});

/* ---- RPS (Rock Paper Scissors) ---- */
let rps = { round:1, totalRounds:5, myWins:0, oppWins:0, myChoice:null, oppChoice:null, waiting:false };

function startRPS(){
  const overlay = document.getElementById('rpsOverlay');
  overlay.classList.remove('hidden');
  rps = { round:1, totalRounds:5, myWins:0, oppWins:0, myChoice:null, oppChoice:null, waiting:false };
  renderRPS();
}

function renderRPS(){
  document.getElementById('rpsRoundInfo').textContent = `دور ${fa(rps.round)} از ${fa(rps.totalRounds)}`;
  document.getElementById('rpsMyW').textContent = fa(rps.myWins);
  document.getElementById('rpsOppW').textContent = fa(rps.oppWins);
  const resultBox = document.getElementById('rpsResult');
  resultBox.textContent = rps.waiting ? '⏳ منتظر حریف...' : (rps.round>rps.totalRounds ? '' : 'انتخاب کن!');
  document.querySelectorAll('.rps-btn').forEach(btn=>{
    btn.classList.toggle('chosen', btn.dataset.choice===rps.myChoice);
    btn.disabled = rps.waiting || rps.round>rps.totalRounds;
  });
}

function rpsChoose(choice){
  if(rps.waiting || rps.round>rps.totalRounds) return;
  rps.myChoice=choice; sfxClick();
  if(miniOnline){ rps.waiting=true; sendMini({type:'rpsChoice',choice}); renderRPS(); }
  else {
    const ai=['rock','paper','scissors'][Math.floor(Math.random()*3)];
    rps.oppChoice=ai;
    setTimeout(()=>resolveRPS(choice,ai),300);
  }
}

function resolveRPS(mine, opp){
  const beats={rock:'scissors',paper:'rock',scissors:'paper'};
  const emojis={rock:'🪨',paper:'📄',scissors:'✂️'};
  let res='';
  if(mine===opp){ res='مساوی 🤝'; }
  else if(beats[mine]===opp){ res='تو بردی! 🎉'; rps.myWins++; }
  else { res=`حریف برد! (${emojis[opp]})`; rps.oppWins++; }
  document.getElementById('rpsResult').textContent = `${emojis[mine]} vs ${emojis[opp]} — ${res}`;
  rps.myChoice=null; rps.oppChoice=null; rps.waiting=false;
  rps.round++;
  if(rps.round>rps.totalRounds){
    setTimeout(()=>{
      const finalMsg = rps.myWins>rps.oppWins ? '🏆 تو بردی!' : rps.myWins<rps.oppWins ? '😢 حریف برد!' : '🤝 مساوی!';
      alert(finalMsg);
      if(rps.myWins>rps.oppWins){ miniHighScores.rps=(miniHighScores.rps||0)+1; saveGame(); }
      rps = { round:1, totalRounds:5, myWins:0, oppWins:0, myChoice:null, oppChoice:null, waiting:false };
      renderRPS();
    },600);
  } else {
    setTimeout(renderRPS, 600);
  }
  renderRPS();
}

document.querySelectorAll('.rps-btn').forEach(btn=>{
  btn.addEventListener('click',()=>rpsChoose(btn.dataset.choice));
});
document.getElementById('rpsBackBtn').addEventListener('click',()=>{
  document.getElementById('rpsOverlay').classList.add('hidden');
  openMiniMenu();
});

/* ---- UNO ---- */
const UNO_COLORS=['red','green','blue','yellow'];
const UNO_COLOR_STYLE={red:'#e74c3c',green:'#27ae60',blue:'#2980b9',yellow:'#f39c12'};
const UNO_SPECIAL=['Skip','Reverse','+2'];
let uno = {};

function makeUnoDeck(){
  const deck=[];
  for(const c of UNO_COLORS){
    deck.push({color:c,value:'0'});
    for(let n=1;n<=9;n++){ deck.push({color:c,value:String(n)}); deck.push({color:c,value:String(n)}); }
    for(const s of UNO_SPECIAL) deck.push({color:c,value:s});
    for(const s of UNO_SPECIAL) deck.push({color:c,value:s});
  }
  deck.push({color:'black',value:'Wild'},{color:'black',value:'Wild'},{color:'black',value:'Wild'},{color:'black',value:'Wild'});
  deck.push({color:'black',value:'+4'},{color:'black',value:'+4'},{color:'black',value:'+4'},{color:'black',value:'+4'});
  return deck.sort(()=>Math.random()-.5);
}

function unoCanPlay(card){
  const top = uno.discard[uno.discard.length-1];
  return card.color==='black' || card.color===top.color || card.value===top.value;
}

function startUno(){
  const overlay = document.getElementById('unoOverlay');
  overlay.classList.remove('hidden');
  const deck = makeUnoDeck();
  uno = {
    deck, discard:[], myHand:[], oppHand:[],
    myTurn:true, direction:1, unoSaid:false
  };
  // Deal 7 each
  for(let i=0;i<7;i++){ uno.myHand.push(deck.pop()); uno.oppHand.push(deck.pop()); }
  let starter = deck.pop();
  while(starter.color==='black') deck.unshift(starter), starter=deck.pop();
  uno.discard.push(starter);
  renderUno();
}

function renderUno(){
  const top = uno.discard[uno.discard.length-1];
  document.getElementById('unoStatus').textContent = uno.myTurn ? 'نوبت توئه!' : 'نوبت حریف...';
  document.getElementById('unoOppCount').textContent = uno.oppHand.length;
  // Discard pile
  const discardArea = document.getElementById('unoDiscardArea');
  discardArea.innerHTML = '';
  const topEl = makeUnoCardEl(top, false);
  topEl.style.cursor='default';
  // Back card for opp
  const back = document.createElement('div');
  back.className='uno-card back'; back.textContent='🃏';
  back.style.background='#1a1a2e';
  discardArea.appendChild(back);
  discardArea.appendChild(topEl);
  // My hand
  const hand = document.getElementById('unoHand');
  hand.innerHTML='';
  for(let i=0;i<uno.myHand.length;i++){
    const card=uno.myHand[i];
    const el=makeUnoCardEl(card, unoCanPlay(card)&&uno.myTurn);
    el.addEventListener('click',()=>unoPlayCard(i));
    hand.appendChild(el);
  }
}

function makeUnoCardEl(card, playable){
  const el=document.createElement('div');
  el.className='uno-card'+(playable?' playable':'');
  el.style.background=card.color==='black'?'#222':UNO_COLOR_STYLE[card.color];
  el.textContent = card.value==='0'?'0':card.value;
  el.style.fontSize = card.value.length>2?'13px':'22px';
  return el;
}

function unoPlayCard(i){
  if(!uno.myTurn) return;
  const card=uno.myHand[i];
  if(!unoCanPlay(card)) return;
  uno.myHand.splice(i,1);
  // Wild: pick color randomly (could prompt but simplified)
  if(card.color==='black') card.color=UNO_COLORS[Math.floor(Math.random()*4)];
  uno.discard.push(card);
  sfxClick();
  if(uno.myHand.length===0){ setTimeout(()=>{ alert('🏆 تو بردی! همه کارت‌هاتو انداختی!'); miniHighScores.uno=(miniHighScores.uno||0)+1; saveGame(); startUno(); },100); return; }
  applyUnoEffect(card, true);
  if(miniOnline) sendMini({type:'unoPlay',card,handCount:uno.myHand.length});
  if(!miniOnline) setTimeout(unoAI, 600);
  renderUno();
}

function applyUnoEffect(card, isPlayer){
  if(card.value==='Skip'||card.value==='Reverse'){ uno.myTurn=isPlayer; return; }
  if(card.value==='+2'){ if(!isPlayer){ for(let i=0;i<2;i++) uno.myHand.push(uno.deck.pop()||{color:'red',value:'1'}); } else { for(let i=0;i<2;i++) uno.oppHand.push(uno.deck.pop()||{color:'red',value:'1'}); } uno.myTurn=isPlayer; return; }
  if(card.value==='+4'){ if(!isPlayer){ for(let i=0;i<4;i++) uno.myHand.push(uno.deck.pop()||{color:'red',value:'1'}); } else { for(let i=0;i<4;i++) uno.oppHand.push(uno.deck.pop()||{color:'red',value:'1'}); } uno.myTurn=isPlayer; return; }
  uno.myTurn=!isPlayer;
}

function unoAI(){
  if(uno.myTurn) return;
  const playable=uno.oppHand.filter(c=>unoCanPlay(c));
  if(playable.length>0){
    const card=playable[0];
    const idx=uno.oppHand.indexOf(card);
    uno.oppHand.splice(idx,1);
    if(card.color==='black') card.color=UNO_COLORS[Math.floor(Math.random()*4)];
    uno.discard.push(card);
    if(uno.oppHand.length===0){ setTimeout(()=>{ alert('😢 هوش مصنوعی برد!'); startUno(); },100); return; }
    applyUnoEffect(card, false);
  } else {
    uno.oppHand.push(uno.deck.pop()||{color:'red',value:'1'});
    uno.myTurn=true;
  }
  renderUno();
}

document.getElementById('unoDrawBtn').addEventListener('click',()=>{
  if(!uno.myTurn) return;
  uno.myHand.push(uno.deck.pop()||{color:'red',value:'1'});
  uno.myTurn=false;
  sfxClick();
  if(!miniOnline) setTimeout(unoAI,600);
  renderUno();
});
document.getElementById('unoSayUnoBtn').addEventListener('click',()=>{
  sfxClick(); alert('UNO! 🃏');
  if(miniOnline) sendMini({type:'unoSaid'});
});
document.getElementById('unoBackBtn').addEventListener('click',()=>{
  document.getElementById('unoOverlay').classList.add('hidden');
  openMiniMenu();
});

/* ---- Whack A Mole ---- */
let whack = { score:0, timeLeft:30, holes:Array(9).fill(false), timer:null, moleTimer:null, active:false };

function startWhack(){
  const overlay = document.getElementById('whackOverlay');
  overlay.classList.remove('hidden');
  whack = { score:0, timeLeft:30, holes:Array(9).fill(false), timer:null, moleTimer:null, active:true };
  renderWhack();
  const grid = document.getElementById('whackGrid');
  grid.innerHTML='';
  for(let i=0;i<9;i++){
    const hole=document.createElement('div');
    hole.className='whack-hole';
    hole.dataset.i=i;
    hole.addEventListener('click',()=>whackHit(i));
    grid.appendChild(hole);
  }
  if(miniOnline) document.getElementById('whackOppScore').classList.remove('hidden');
  // Countdown
  whack.timer = setInterval(()=>{
    whack.timeLeft--;
    document.getElementById('whackTime').textContent=whack.timeLeft;
    if(whack.timeLeft<=0){ clearInterval(whack.timer); clearInterval(whack.moleTimer); whack.active=false;
      setTimeout(()=>{ if(miniOnline) sendMini({type:'miniEnd',score:whack.score}); endWhack(); },200); }
  },1000);
  // Moles
  whack.moleTimer = setInterval(()=>{
    // hide all
    whack.holes.fill(false);
    const count = Math.min(1+Math.floor((30-whack.timeLeft)/8),3);
    for(let c=0;c<count;c++){
      const idx=Math.floor(Math.random()*9);
      whack.holes[idx]=true;
    }
    renderWhackHoles();
  },700);
}

function renderWhack(){
  document.getElementById('whackScore').textContent=whack.score;
}

function renderWhackHoles(){
  document.querySelectorAll('.whack-hole').forEach((el,i)=>{
    el.classList.toggle('active', whack.holes[i]);
    el.textContent = whack.holes[i]?'🐆':'';
  });
}

function whackHit(i){
  if(!whack.active||!whack.holes[i]) return;
  whack.holes[i]=false;
  whack.score+=10;
  sfxKill(); vibrate(20);
  const el=document.querySelectorAll('.whack-hole')[i];
  el.classList.remove('active'); el.textContent='💥';
  el.classList.add('hit');
  setTimeout(()=>{el.classList.remove('hit'); el.textContent='';},300);
  renderWhack();
  if(miniOnline) sendMini({type:'miniScore',score:whack.score});
}

function endWhack(){
  if(whack.score>miniHighScores.whack){ miniHighScores.whack=whack.score; saveGame(); }
  document.getElementById('whackOverlay').classList.add('hidden');
  mg={score:whack.score};
  miniSelfFinished=true;
  showMiniResult();
}

document.getElementById('whackBackBtn').addEventListener('click',()=>{
  clearInterval(whack.timer); clearInterval(whack.moleTimer);
  document.getElementById('whackOverlay').classList.add('hidden');
  openMiniMenu();
});

/* ---- Candy Crush ---- */
const CANDY_EMOJIS=['🐆','🦁','🐯','🦊','🐻','🐼'];
const CANDY_COLS=6, CANDY_ROWS=7;
let candy={board:[],selected:null,score:0,moves:20,active:false};

function startCandy(){
  const overlay=document.getElementById('candyOverlay');
  overlay.classList.remove('hidden');
  candy={board:[],selected:null,score:0,moves:20,active:true};
  for(let r=0;r<CANDY_ROWS;r++){
    candy.board.push([]);
    for(let c=0;c<CANDY_COLS;c++) candy.board[r].push(Math.floor(Math.random()*CANDY_EMOJIS.length));
  }
  // Ensure no initial matches
  for(let r=0;r<CANDY_ROWS;r++) for(let c=0;c<CANDY_COLS;c++) while(candyHasMatchAt(r,c)){candy.board[r][c]=Math.floor(Math.random()*CANDY_EMOJIS.length);}
  renderCandy();
}

function candyHasMatchAt(r,c){
  const v=candy.board[r][c];
  if(c>=2&&candy.board[r][c-1]===v&&candy.board[r][c-2]===v) return true;
  if(r>=2&&candy.board[r-1][c]===v&&candy.board[r-2][c]===v) return true;
  return false;
}

function renderCandy(){
  document.getElementById('candyScore').textContent=candy.score;
  document.getElementById('candyMoves').textContent=candy.moves;
  const board=document.getElementById('candyBoard');
  board.innerHTML='';
  for(let r=0;r<CANDY_ROWS;r++){
    for(let c=0;c<CANDY_COLS;c++){
      const cell=document.createElement('div');
      cell.className='candy-cell';
      const v=candy.board[r][c];
      cell.textContent=v>=0?CANDY_EMOJIS[v]:'';
      cell.style.background=`hsla(${v*60},60%,30%,.5)`;
      if(candy.selected&&candy.selected[0]===r&&candy.selected[1]===c) cell.classList.add('selected');
      cell.addEventListener('click',()=>candyClick(r,c));
      board.appendChild(cell);
    }
  }
}

function candyClick(r,c){
  if(!candy.active) return;
  if(!candy.selected){ candy.selected=[r,c]; renderCandy(); return; }
  const [sr,sc]=candy.selected;
  if(Math.abs(r-sr)+Math.abs(c-sc)===1){
    // Swap
    const tmp=candy.board[r][c];
    candy.board[r][c]=candy.board[sr][sc];
    candy.board[sr][sc]=tmp;
    candy.moves--;
    candy.selected=null;
    sfxClick();
    const matched=findCandyMatches();
    if(matched.length>0){ applyCandyMatches(matched); }
    else {
      // Swap back (no match)
      const tmp2=candy.board[r][c];
      candy.board[r][c]=candy.board[sr][sc];
      candy.board[sr][sc]=tmp2;
      candy.moves++;
    }
    if(miniOnline) sendMini({type:'miniScore',score:candy.score});
    if(candy.moves<=0){
      candy.active=false;
      setTimeout(()=>{
        if(candy.score>miniHighScores.candy){miniHighScores.candy=candy.score; saveGame();}
        if(miniOnline) sendMini({type:'miniEnd',score:candy.score});
        mg={score:candy.score}; miniSelfFinished=true;
        document.getElementById('candyOverlay').classList.add('hidden');
        showMiniResult();
      },400);
    }
  } else {
    candy.selected=[r,c];
  }
  renderCandy();
}

function findCandyMatches(){
  const matched=new Set();
  for(let r=0;r<CANDY_ROWS;r++){
    for(let c=0;c<CANDY_COLS-2;c++){
      const v=candy.board[r][c];
      if(v>=0&&v===candy.board[r][c+1]&&v===candy.board[r][c+2]){
        matched.add(r*CANDY_COLS+c); matched.add(r*CANDY_COLS+c+1); matched.add(r*CANDY_COLS+c+2);
      }
    }
  }
  for(let c=0;c<CANDY_COLS;c++){
    for(let r=0;r<CANDY_ROWS-2;r++){
      const v=candy.board[r][c];
      if(v>=0&&v===candy.board[r+1][c]&&v===candy.board[r+2][c]){
        matched.add(r*CANDY_COLS+c); matched.add((r+1)*CANDY_COLS+c); matched.add((r+2)*CANDY_COLS+c);
      }
    }
  }
  return [...matched];
}

function applyCandyMatches(matched){
  candy.score+=matched.length*10;
  sfxKill();
  for(const idx of matched){ const r=Math.floor(idx/CANDY_COLS),c=idx%CANDY_COLS; candy.board[r][c]=-1; }
  // Drop
  for(let c=0;c<CANDY_COLS;c++){
    let empty=CANDY_ROWS-1;
    for(let r=CANDY_ROWS-1;r>=0;r--){
      if(candy.board[r][c]>=0){ candy.board[empty][c]=candy.board[r][c]; if(empty!==r) candy.board[r][c]=-1; empty--; }
    }
    for(let r=empty;r>=0;r--) candy.board[r][c]=Math.floor(Math.random()*CANDY_EMOJIS.length);
  }
  // Check cascades
  setTimeout(()=>{
    const m2=findCandyMatches();
    if(m2.length>0) applyCandyMatches(m2);
    renderCandy();
  },150);
  renderCandy();
}

document.getElementById('candyBackBtn').addEventListener('click',()=>{
  candy.active=false;
  document.getElementById('candyOverlay').classList.add('hidden');
  openMiniMenu();
});

/* ---- Handle online messages for new games ---- */
const origSetupMiniConnection = setupMiniConnection;
function setupMiniConnectionExtended(){
  miniConn.on('data', data=>{
    if(data.type==='lobbyMsg'){ lobbyHandleIncoming(data); return; }
    if(data.type==='miniScore'){ miniOppScore=data.score;
      const oppEl=document.getElementById('whackOppVal')||document.getElementById('candyOppVal');
      if(document.getElementById('whackOppVal')) document.getElementById('whackOppVal').textContent=fa(data.score);
      if(document.getElementById('candyOppVal')) document.getElementById('candyOppVal').textContent=fa(data.score);
      return;
    }
    if(data.type==='miniEnd'){ miniOppScore=data.score; miniOppFinished=true; checkMiniFinish(); return; }
    if(data.type==='miniRestart'){ startMiniGame(miniGameKey); return; }
    // Pong online
    if(data.type==='pongPaddle'&&pong.aiPaddle){pong.aiPaddle.x=data.x*pong.pw;return;}
    if(data.type==='pongScore'){document.getElementById('pongOppScore').textContent=fa(data.my||0);return;}
    if(data.type==='tttMove'){
      const oppSym = ttt.mySymbol==='X'?'O':'X';
      ttt.board[data.index]=oppSym; checkTTT(); renderTTT(); return;
    }
    if(data.type==='tttRestart'){ ttt.board=Array(9).fill(''); ttt.turn='X'; renderTTT(); return; }
    // RPS online
    if(data.type==='rpsChoice'){
      if(rps.myChoice){ resolveRPS(rps.myChoice, data.choice); }
      else { rps.oppChoice=data.choice; }
      return;
    }
    // UNO online
    if(data.type==='unoPlay'){
      uno.oppHand.splice(0,1); // simulate remove one
      uno.discard.push(data.card);
      if(data.handCount===0){ setTimeout(()=>{ alert('😢 حریف برد!'); startUno(); },100); return; }
      applyUnoEffect(data.card, false); renderUno(); return;
    }
  });
  miniConn.on('close', ()=>{
    if(state==='miniRoom'){ document.getElementById('miniStatusMsg').textContent='دوستت قطع شد'; document.getElementById('miniStatusMsg').className='err'; }
  });
  sendMini({ type:'profile', skin:equippedSkin, ability:equippedAbility });
}

// Override setupMiniConnection
function setupMiniConnection(){
  setupMiniConnectionExtended();
}

/* ---- PONG ---- */
let pong={}, pongRAF=null, pongCanvas=null, pongCtx=null;

function startPong(){
  const overlay=document.getElementById('pongOverlay');
  overlay.classList.remove('hidden');
  pongCanvas=document.getElementById('pongCanvas');
  const W2=Math.min(360,window.innerWidth-32);
  pongCanvas.width=W2; pongCanvas.height=Math.round(W2*0.65);
  pongCtx=pongCanvas.getContext('2d');
  const pw=pongCanvas.width, ph=pongCanvas.height;
  pong={
    pw,ph, myScore:0, oppScore:0, maxScore:7,
    ball:{x:pw/2,y:ph/2,vx:(Math.random()>0.5?1:-1)*2.8,vy:(Math.random()>0.5?1:-1)*2.4,r:7},
    myPaddle:{x:pw/2,y:ph-18,w:60,h:10},
    aiPaddle:{x:pw/2,y:18,w:60,h:10},
    active:true, lastTime:performance.now()
  };
  document.getElementById('pongMyScore').textContent=0;
  document.getElementById('pongOppScore').textContent=0;
  // Touch control
  pongCanvas.ontouchstart=pongCanvas.ontouchmove=e=>{
    e.preventDefault();
    const rect=pongCanvas.getBoundingClientRect();
    const tx=(e.touches[0].clientX-rect.left)*(pw/rect.width);
    pong.myPaddle.x=clamp(tx,pong.myPaddle.w/2,pw-pong.myPaddle.w/2);
    if(miniOnline) sendMini({type:'pongPaddle',x:pong.myPaddle.x/pw});
  };
  if(pongRAF) cancelAnimationFrame(pongRAF);
  function loop(ts){
    if(!pong.active){return;}
    const dt=Math.min((ts-pong.lastTime)/1000,0.05); pong.lastTime=ts;
    updatePong(dt);
    drawPong();
    pongRAF=requestAnimationFrame(loop);
  }
  pongRAF=requestAnimationFrame(loop);
}

function updatePong(dt){
  if(!pong.active) return;
  const b=pong.ball, pw=pong.pw, ph=pong.ph;
  const spd = 1 + (pong.myScore+pong.oppScore)*0.06;
  b.x+=b.vx*spd; b.y+=b.vy*spd;
  if(b.x<b.r||b.x>pw-b.r) b.vx*=-1;
  // AI movement
  const ai=pong.aiPaddle;
  const diff=b.x-ai.x; ai.x+=Math.sign(diff)*Math.min(Math.abs(diff),3.2);
  ai.x=clamp(ai.x,ai.w/2,pw-ai.w/2);
  // My paddle collision (bottom)
  const mp=pong.myPaddle;
  if(b.y+b.r>ph-mp.h-8&&b.x>mp.x-mp.w/2&&b.x<mp.x+mp.w/2&&b.vy>0){b.vy*=-1;b.y=ph-mp.h-8-b.r;sfxHit();}
  // AI paddle collision (top)
  if(b.y-b.r<ai.h+8&&b.x>ai.x-ai.w/2&&b.x<ai.x+ai.w/2&&b.vy<0){b.vy*=-1;b.y=ai.h+8+b.r;sfxHit();}
  // Score
  if(b.y>ph+10){pong.oppScore++;sfxPlayerHit();document.getElementById('pongOppScore').textContent=pong.oppScore;resetPongBall(1);}
  if(b.y<-10){pong.myScore++;sfxKill();document.getElementById('pongMyScore').textContent=pong.myScore;resetPongBall(-1);
    if(miniOnline) sendMini({type:'pongScore',my:pong.myScore,opp:pong.oppScore});}
  if(pong.myScore>=pong.maxScore||pong.oppScore>=pong.maxScore){
    pong.active=false;
    const won=pong.myScore>=pong.maxScore;
    setTimeout(()=>{
      alert(won?'🏆 تو بردی!':'😢 حریف برد!');
      if(won){miniHighScores.pong=(miniHighScores.pong||0)+1;saveGame();}
      if(miniOnline){mg={score:pong.myScore};miniSelfFinished=true;sendMini({type:'miniEnd',score:pong.myScore});document.getElementById('pongOverlay').classList.add('hidden');showMiniResult();}
      else startPong();
    },300);
  }
}

function resetPongBall(dir){const b=pong.ball;b.x=pong.pw/2;b.y=pong.ph/2;b.vx=(Math.random()>0.5?1:-1)*2.8;b.vy=dir*2.4;}

function drawPong(){
  const c=pongCtx, pw=pong.pw, ph=pong.ph;
  c.fillStyle='#06081a';c.fillRect(0,0,pw,ph);
  c.strokeStyle='rgba(40,232,255,.15)';c.setLineDash([8,8]);c.beginPath();c.moveTo(0,ph/2);c.lineTo(pw,ph/2);c.stroke();c.setLineDash([]);
  // Ball
  c.fillStyle='#ffce45';c.beginPath();c.arc(pong.ball.x,pong.ball.y,pong.ball.r,0,Math.PI*2);c.fill();
  // Paddles
  const mp=pong.myPaddle, ai=pong.aiPaddle;
  c.fillStyle='#28e8ff';
  c.beginPath();c.roundRect(mp.x-mp.w/2,ph-mp.h-8,mp.w,mp.h,5);c.fill();
  c.fillStyle='#ff3da6';
  c.beginPath();c.roundRect(ai.x-ai.w/2,8,ai.w,ai.h,5);c.fill();
}

document.getElementById('pongBackBtn').addEventListener('click',()=>{
  pong.active=false; if(pongRAF) cancelAnimationFrame(pongRAF);
  document.getElementById('pongOverlay').classList.add('hidden'); openMiniMenu();
});

/* ---- SHOOTING GALLERY ---- */
let sg={}, sgRAF=null, sgCanvas=null, sgCtx=null;

function startShooting(){
  const overlay=document.getElementById('shootingOverlay');
  overlay.classList.remove('hidden');
  sgCanvas=document.getElementById('shootingCanvas');
  const sw=Math.min(360,window.innerWidth-32);
  sgCanvas.width=sw; sgCanvas.height=Math.round(sw*0.7);
  sgCtx=sgCanvas.getContext('2d');
  sg={sw,sh:sgCanvas.height,targets:[],score:0,timeLeft:30,active:true,lastTime:performance.now(),spawnT:0,bullets:[]};
  document.getElementById('shootingScore').textContent=0;
  document.getElementById('shootingTime').textContent=30;
  if(miniOnline) document.getElementById('shootingOppScore').classList.remove('hidden');
  // Spawn targets
  sg.timer=setInterval(()=>{
    sg.timeLeft--; document.getElementById('shootingTime').textContent=sg.timeLeft;
    if(sg.timeLeft<=0){clearInterval(sg.timer);sg.active=false;
      setTimeout(()=>{
        if(sg.score>miniHighScores.shooting){miniHighScores.shooting=sg.score;saveGame();}
        if(miniOnline){sendMini({type:'miniEnd',score:sg.score});mg={score:sg.score};miniSelfFinished=true;document.getElementById('shootingOverlay').classList.add('hidden');showMiniResult();}
        else{alert('تموم شد! امتیاز: '+sg.score);startShooting();}
      },200);}
  },1000);
  // Touch to shoot
  sgCanvas.onclick=sgShoot;
  sgCanvas.ontouchstart=e=>{e.preventDefault();const r=sgCanvas.getBoundingClientRect();const tx=(e.touches[0].clientX-r.left)*(sg.sw/r.width);const ty=(e.touches[0].clientY-r.top)*(sg.sh/r.height);sgShootAt(tx,ty);};
  if(sgRAF) cancelAnimationFrame(sgRAF);
  function loop(ts){
    if(!sg.active){return;}
    const dt=Math.min((ts-sg.lastTime)/1000,0.05);sg.lastTime=ts;
    updateSG(dt);drawSG();sgRAF=requestAnimationFrame(loop);
  }
  sgRAF=requestAnimationFrame(loop);
}

function sgShoot(e){
  const r=sgCanvas.getBoundingClientRect();
  sgShootAt((e.clientX-r.left)*(sg.sw/r.width),(e.clientY-r.top)*(sg.sh/r.height));
}
function sgShootAt(tx,ty){
  if(!sg.active) return;
  sg.bullets.push({x:sg.sw/2,y:sg.sh,tx,ty,prog:0});
  let hit=false;
  for(let i=sg.targets.length-1;i>=0;i--){
    const t=sg.targets[i];
    if(Math.hypot(tx-t.x,ty-t.y)<t.r){sg.targets.splice(i,1);sg.score+=t.pts;
      document.getElementById('shootingScore').textContent=sg.score;
      sfxKill();hit=true;
      if(miniOnline) sendMini({type:'miniScore',score:sg.score}); break;}
  }
  if(!hit) sfxHit();
}
function updateSG(dt){
  sg.spawnT+=dt;
  const interval=Math.max(0.6,1.8-sg.timeLeft*0.015);
  if(sg.spawnT>=interval){sg.spawnT=0;
    sg.targets.push({x:rand(30,sg.sw-30),y:rand(30,sg.sh*0.7),r:rand(16,28),pts:Math.random()<0.2?30:10,life:2+Math.random(),maxLife:2+Math.random(),vx:(Math.random()-.5)*60});
  }
  for(let i=sg.targets.length-1;i>=0;i--){
    const t=sg.targets[i];
    t.life-=dt; t.x+=t.vx*dt;
    if(t.x<t.r||t.x>sg.sw-t.r) t.vx*=-1;
    if(t.life<=0) sg.targets.splice(i,1);
  }
  for(let i=sg.bullets.length-1;i>=0;i--){sg.bullets[i].prog+=dt*3;if(sg.bullets[i].prog>=1)sg.bullets.splice(i,1);}
}
function drawSG(){
  const c=sgCtx;
  c.fillStyle='#06081a';c.fillRect(0,0,sg.sw,sg.sh);
  for(const t of sg.targets){
    const a=clamp(t.life/t.maxLife,0,1);
    c.globalAlpha=a;
    c.fillStyle=t.pts>10?'#ffce45':'#ff3da6';
    c.beginPath();c.arc(t.x,t.y,t.r,0,Math.PI*2);c.fill();
    c.fillStyle='#fff';c.font='bold 11px sans-serif';c.textAlign='center';
    c.fillText('🎯',t.x,t.y+4);
    c.globalAlpha=1;
  }
  c.fillStyle='#ffce45';
  for(const b of sg.bullets){
    const bx=sg.sw/2+(b.tx-sg.sw/2)*b.prog, by=sg.sh+(b.ty-sg.sh)*b.prog;
    c.beginPath();c.arc(bx,by,4,0,Math.PI*2);c.fill();
  }
}
document.getElementById('shootingBackBtn').addEventListener('click',()=>{
  sg.active=false;clearInterval(sg.timer);if(sgRAF)cancelAnimationFrame(sgRAF);
  sgCanvas.onclick=null; sgCanvas.ontouchstart=null;
  document.getElementById('shootingOverlay').classList.add('hidden');openMiniMenu();
});

/* ---- SNAKE ---- */
const SNAKE_CELL=22, SNAKE_COLS=15, SNAKE_ROWS=15;
let snk={}, snkTimer=null, snkCanvas=null, snkCtx=null;

function startSnake(){
  const overlay=document.getElementById('snakeOverlay');
  overlay.classList.remove('hidden');
  snkCanvas=document.getElementById('snakeCanvas');
  snkCanvas.width=SNAKE_COLS*SNAKE_CELL;snkCanvas.height=SNAKE_ROWS*SNAKE_CELL;
  snkCtx=snkCanvas.getContext('2d');
  snk={body:[{x:7,y:7},{x:6,y:7},{x:5,y:7}],dir:{x:1,y:0},nextDir:{x:1,y:0},food:{x:12,y:7},score:0,active:true};
  document.getElementById('snakeLen').textContent=3;
  document.getElementById('snakeScore').textContent=0;
  if(miniOnline) document.getElementById('snakeOppScore').classList.remove('hidden');
  if(snkTimer) clearInterval(snkTimer);
  snkTimer=setInterval(()=>{updateSnake();drawSnake();},150);
  // Dpad
  document.getElementById('dUp').onclick=()=>{if(snk.dir.y!==1)snk.nextDir={x:0,y:-1};};
  document.getElementById('dDown').onclick=()=>{if(snk.dir.y!==-1)snk.nextDir={x:0,y:1};};
  document.getElementById('dLeft').onclick=()=>{if(snk.dir.x!==1)snk.nextDir={x:-1,y:0};};
  document.getElementById('dRight').onclick=()=>{if(snk.dir.x!==-1)snk.nextDir={x:1,y:0};};
}

function updateSnake(){
  if(!snk.active) return;
  snk.dir=snk.nextDir;
  const head={x:snk.body[0].x+snk.dir.x,y:snk.body[0].y+snk.dir.y};
  if(head.x<0||head.x>=SNAKE_COLS||head.y<0||head.y>=SNAKE_ROWS||snk.body.some(s=>s.x===head.x&&s.y===head.y)){
    snk.active=false;clearInterval(snkTimer);
    const len=snk.body.length;
    if(len>miniHighScores.snake){miniHighScores.snake=len;saveGame();}
    if(miniOnline){sendMini({type:'miniEnd',score:snk.score});mg={score:snk.score};miniSelfFinished=true;document.getElementById('snakeOverlay').classList.add('hidden');showMiniResult();}
    else setTimeout(()=>{alert('خوردی! طول: '+len);startSnake();},200);
    return;
  }
  snk.body.unshift(head);
  if(head.x===snk.food.x&&head.y===snk.food.y){
    snk.score+=10;sfxKill();spawnSnakeFood();
    document.getElementById('snakeLen').textContent=snk.body.length;
    document.getElementById('snakeScore').textContent=snk.score;
    if(miniOnline) sendMini({type:'miniScore',score:snk.score});
  } else snk.body.pop();
}

function spawnSnakeFood(){
  let fx,fy;
  do{fx=Math.floor(Math.random()*SNAKE_COLS);fy=Math.floor(Math.random()*SNAKE_ROWS);}
  while(snk.body.some(s=>s.x===fx&&s.y===fy));
  snk.food={x:fx,y:fy};
}

function drawSnake(){
  const c=snkCtx,cs=SNAKE_CELL;
  c.fillStyle='#06081a';c.fillRect(0,0,snkCanvas.width,snkCanvas.height);
  // Grid
  c.strokeStyle='rgba(255,255,255,.04)';c.lineWidth=1;
  for(let x=0;x<SNAKE_COLS;x++){c.beginPath();c.moveTo(x*cs,0);c.lineTo(x*cs,snkCanvas.height);c.stroke();}
  for(let y=0;y<SNAKE_ROWS;y++){c.beginPath();c.moveTo(0,y*cs);c.lineTo(snkCanvas.width,y*cs);c.stroke();}
  // Food
  c.font=(cs-2)+'px sans-serif';c.textAlign='center';
  c.fillText('🍎',snk.food.x*cs+cs/2,snk.food.y*cs+cs-2);
  // Snake
  snk.body.forEach((s,i)=>{
    c.fillStyle=i===0?'#ff7a3d':'#ff9e6d';
    c.fillRect(s.x*cs+2,s.y*cs+2,cs-4,cs-4);
    if(i===0){c.font='14px sans-serif';c.fillText('🐆',s.x*cs+cs/2,s.y*cs+cs-2);}
  });
}

document.getElementById('snakeBackBtn').addEventListener('click',()=>{
  snk.active=false;clearInterval(snkTimer);
  document.getElementById('snakeOverlay').classList.add('hidden');openMiniMenu();
});

/* ---- MINESWEEPER (competitive: most safe cells revealed wins) ---- */
const MSW_COLS=8, MSW_ROWS=8, MSW_BOMBS=10;
let msw={};

function startMinesweeper(){
  const overlay=document.getElementById('mswOverlay');
  overlay.classList.remove('hidden');
  const total=MSW_COLS*MSW_ROWS;
  const bombs=new Set();
  while(bombs.size<MSW_BOMBS) bombs.add(Math.floor(Math.random()*total));
  msw={cols:MSW_COLS,rows:MSW_ROWS,bombs,cells:Array(total).fill(null).map((_,i)=>({bomb:bombs.has(i),revealed:false,flagged:false,adj:0})),safe:0,active:true};
  // Calc adj
  for(let i=0;i<total;i++){
    if(msw.cells[i].bomb) continue;
    let adj=0;
    const r=Math.floor(i/MSW_COLS),co=i%MSW_COLS;
    for(let dr=-1;dr<=1;dr++) for(let dc=-1;dc<=1;dc++){
      const nr=r+dr,nc=co+dc;
      if(nr>=0&&nr<MSW_ROWS&&nc>=0&&nc<MSW_COLS&&msw.bombs.has(nr*MSW_COLS+nc)) adj++;
    }
    msw.cells[i].adj=adj;
  }
  document.getElementById('mswSafe').textContent=0;
  document.getElementById('mswBombs').textContent=MSW_BOMBS;
  if(miniOnline) document.getElementById('mswOppScore').classList.remove('hidden');
  renderMSW();
}

function renderMSW(){
  const board=document.getElementById('mswBoard');
  const cellSize=Math.floor(Math.min(window.innerWidth-48,320)/MSW_COLS);
  board.style.gridTemplateColumns=`repeat(${MSW_COLS},${cellSize}px)`;
  board.innerHTML='';
  msw.cells.forEach((cell,i)=>{
    const div=document.createElement('div');
    div.className='msw-cell'+(cell.revealed?' revealed':'')+(cell.bomb&&cell.revealed?' bomb':'');
    div.style.width=div.style.height=cellSize+'px';div.style.fontSize=(cellSize-10)+'px';
    if(cell.revealed){
      if(cell.bomb) div.textContent='💥';
      else if(cell.adj>0) div.textContent=['','1','2','3','4','5','6','7','8'][cell.adj];
    } else if(cell.flagged) div.textContent='🚩';
    div.addEventListener('click',()=>mswReveal(i));
    div.addEventListener('contextmenu',e=>{e.preventDefault();mswFlag(i);});
    board.appendChild(div);
  });
}

function mswReveal(i){
  const cell=msw.cells[i];
  if(!msw.active||cell.revealed||cell.flagged) return;
  cell.revealed=true;
  if(cell.bomb){
    sfxPlayerHit();vibrate(40);
    // Reveal all bombs
    msw.cells.forEach(c=>{if(c.bomb)c.revealed=true;});
    msw.active=false;
    renderMSW();
    setTimeout(()=>{
      const scored=msw.safe;
      if(scored>miniHighScores.minesweeper){miniHighScores.minesweeper=scored;saveGame();}
      if(miniOnline){sendMini({type:'miniEnd',score:scored});mg={score:scored};miniSelfFinished=true;document.getElementById('mswOverlay').classList.add('hidden');showMiniResult();}
      else{alert('💥 بمب خوردی! امن: '+scored);startMinesweeper();}
    },400);
    return;
  }
  sfxClick(); msw.safe++;
  document.getElementById('mswSafe').textContent=msw.safe;
  if(miniOnline) sendMini({type:'miniScore',score:msw.safe});
  // Flood fill if adj=0
  if(cell.adj===0){
    const r=Math.floor(i/MSW_COLS),co=i%MSW_COLS;
    for(let dr=-1;dr<=1;dr++) for(let dc=-1;dc<=1;dc++){
      const ni=(r+dr)*MSW_COLS+(co+dc);
      if(r+dr>=0&&r+dr<MSW_ROWS&&co+dc>=0&&co+dc<MSW_COLS&&!msw.cells[ni].revealed) mswReveal(ni);
    }
  }
  // Win check
  const safeLeft=msw.cells.filter(c=>!c.bomb&&!c.revealed).length;
  if(safeLeft===0){
    msw.active=false;
    setTimeout(()=>{
      alert('🏆 همه خانه‌های امن رو پیدا کردی!');
      if(msw.safe>miniHighScores.minesweeper){miniHighScores.minesweeper=msw.safe;saveGame();}
      startMinesweeper();
    },200);
  }
  renderMSW();
}

function mswFlag(i){
  if(!msw.active||msw.cells[i].revealed) return;
  msw.cells[i].flagged=!msw.cells[i].flagged;renderMSW();
}

document.getElementById('mswBackBtn').addEventListener('click',()=>{
  msw.active=false;
  document.getElementById('mswOverlay').classList.add('hidden');openMiniMenu();
});

/* End new mini-games */

function decodeCounterGameHTML(){
  const binary = atob(COUNTER_GAME_B64);
  const bytes = new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

let counterGameUrl = null;

function ensureCounterGameOverlay(){
  let overlay = document.getElementById('counterGameOverlay');
  if(overlay) return overlay;
  overlay = document.createElement('div');
  overlay.id = 'counterGameOverlay';
  overlay.innerHTML =
    '<button id="counterGameCloseBtn">✕ بازگشت به منو</button>' +
    '<iframe id="counterGameFrame" title="کانتر خرپلنگ"></iframe>';
  document.body.appendChild(overlay);
  document.getElementById('counterGameCloseBtn').addEventListener('click', closeCounterGame);
  return overlay;
}

function openCounterGame(){
  const overlay = ensureCounterGameOverlay();
  const frame = document.getElementById('counterGameFrame');
  if(!counterGameUrl){
    const html = decodeCounterGameHTML();
    const blob = new Blob([html], {type:'text/html'});
    counterGameUrl = URL.createObjectURL(blob);
  }
  frame.src = counterGameUrl;
  overlay.classList.add('show');
}

function closeCounterGame(){
  const overlay = document.getElementById('counterGameOverlay');
  if(!overlay) return;
  overlay.classList.remove('show');
  const frame = document.getElementById('counterGameFrame');
  if(frame) frame.src = 'about:blank';
}

function bindCounterGameButton(){
  const btn = document.getElementById('counterGameBtn');
  if(btn) btn.addEventListener('click', openCounterGame);
}

if(document.readyState==='loading'){
  document.addEventListener('DOMContentLoaded', bindCounterGameButton);
} else {
  bindCounterGameButton();
}
})();
