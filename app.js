/* DuoNest – two-person home app. Vanilla JS PWA, Supabase for sync, auth, push and photos.
   Without config.js values it runs in a local demo mode (data stays on this phone). */
(() => {
'use strict';
if (window.DN_HALT) return;
const CFG = window.DUONEST_CONFIG || {};
const ONLINE = !!(CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase);
const sb = ONLINE ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'duonest-auth' } }) : null;
const LS = {
  get(k, d) { try { const v = localStorage.getItem('dn-' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('dn-' + k, JSON.stringify(v)); } catch (e) {} }
};

/* ---------- utils ---------- */
const $ = id => document.getElementById(id);
const main = $('main');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const isoOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const T0 = () => isoOf(new Date());
const parse = s => { const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c); };
const addD = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return isoOf(d); };
const diff = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
const left = s => diff(T0(), s);
const md = s => { const d = parse(s); return (d.getMonth() + 1) + '/' + d.getDate(); };
const ago = s => { const n = -left(s); return n <= 0 ? '今天' : n === 1 ? '昨天' : md(s); };
const WD = '日一二三四五六';
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const nowIso = () => new Date().toISOString();
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
// tap the message itself to dismiss it early
document.addEventListener('click', e => { const sp = e.target.closest && e.target.closest('#toast span'); if (sp) { $('toast').classList.remove('on'); toast.undo = null; } });
function toast(t, undo) { const e = $('toast'); e.innerHTML = '<span>' + esc(t) + '</span>' + (undo ? '<button type="button">復原</button>' : ''); e.classList.toggle('und', !!undo); e.classList.add('on'); toast.undo = undo || null; clearTimeout(toast.h); toast.h = setTimeout(() => { e.classList.remove('on'); toast.undo = null; }, undo ? 3200 : 2000); }
$('toast').addEventListener('click', () => { const u = toast.undo; if (!u) return; toast.undo = null; u(); haptic(); sfx('pop'); toast('已復原'); });
/* "not yet": the thing you tapped wobbles in place, a dull double knock plays, and a small bubble says why */
function nope(el, msg) {
  if (el) { el.classList.remove('nope'); void el.offsetWidth; el.classList.add('nope'); setTimeout(() => el.classList.remove('nope'), 500); }
  sfx('nope'); haptic(); if (msg) tip(el, msg);
}
function tip(el, msg) {
  document.querySelectorAll('.tipb').forEach(x => x.remove());
  const b = document.createElement('div'); b.className = 'tipb'; b.textContent = msg; document.body.appendChild(b);
  const r = el ? el.getBoundingClientRect() : { left: innerWidth / 2, width: 0, top: innerHeight / 2, bottom: innerHeight / 2 };
  const w = b.offsetWidth, x = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2)), above = r.top > 90;
  b.style.left = x + 'px'; b.style.top = (above ? r.top - b.offsetHeight - 10 : r.bottom + 10) + 'px'; b.style.setProperty('--ax', (r.left + r.width / 2 - x) + 'px'); b.classList.add(above ? 'up' : 'dn');
  setTimeout(() => { b.classList.add('bye'); setTimeout(() => b.remove(), 260); }, 1900);
}
document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('.tk.big'); if (!t) return; t.classList.remove('hop'); void t.offsetWidth; t.classList.add('hop'); sfx('pop'); });
// tapping something disabled answers instead of doing nothing
document.addEventListener('pointerup', e => { const d = e.target.closest && e.target.closest('button[disabled]'); if (d) nope(d, d.dataset.why || (d.closest('.calgrid') ? (d.closest('.calbox[data-past]') ? '不能選未來的日子' : '過去的日子不能選') : '')); }, true);
function bad(id, msg) { const e = $(id); if (e) { const q = e.closest('.fq'); if (q) { q.classList.remove('nope'); void q.offsetWidth; q.classList.add('nope'); } e.classList.remove('bad'); void e.offsetWidth; e.classList.add('bad'); e.focus(); e.addEventListener('input', () => e.classList.remove('bad'), { once: true }); } sfx('del'); toast(msg); }
/* sound: short synthesized effects for taps, toggles, completing and stamping */
let AC = null;
const soundOn = () => LS.get('sound', true) !== false;
function ac() { if (!AC) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; AC = new C(); } if (AC.state === 'suspended') AC.resume(); return AC; }
// Master bus: everything goes through a gentle compressor and a make-up gain, so sounds sit at the level of other apps without clipping
let BUS = null;
function OUT(a) {
  if (BUS && BUS.ctx === a) return BUS.in;
  const c = a.createDynamicsCompressor(), g = a.createGain(); c.threshold.value = -18; c.knee.value = 12; c.ratio.value = 4; c.attack.value = 0.002; c.release.value = 0.15; g.gain.value = 3.2;
  g.connect(c).connect(a.destination); BUS = { ctx: a, in: g }; return g;
}
function tone(a, f, t0, dur, type, vol, f2) {
  const o = a.createOscillator(), g = a.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(OUT(a)); o.start(t0); o.stop(t0 + dur + 0.02);
}
function noise(a, t0, dur, vol, freq) {
  const n = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); src.buffer = n; f.type = 'lowpass'; f.frequency.value = freq || 900; g.gain.value = vol;
  src.connect(f).connect(g).connect(OUT(a)); src.start(t0);
}
// Band-passed noise with a moving centre: paper, breath, fabric
function swish(a, t0, dur, vol, f1, f2, q) {
  const n = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); src.buffer = n; f.type = 'bandpass'; f.Q.value = q || 1.2;
  f.frequency.setValueAtTime(f1, t0); f.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(OUT(a)); src.start(t0); src.stop(t0 + dur + 0.02);
}
// Kalimba / thumb piano: a sine with its odd 2.76 overtone, fast attack, ringing decay
function pluck(a, f, t0, vol, dur) { dur = dur || 0.45; tone(a, f, t0, dur, 'sine', vol); tone(a, f * 2.76, t0, dur * 0.35, 'sine', vol * 0.35); tone(a, f * 5.4, t0, 0.04, 'sine', vol * 0.18); }
// Glass / music-box bell from two-operator FM
function bell(a, f, t0, vol, dur) {
  dur = dur || 0.6; const c = a.createOscillator(), m = a.createOscillator(), mg = a.createGain(), g = a.createGain();
  c.frequency.value = f; m.frequency.value = f * 3.5; mg.gain.setValueAtTime(f * 1.6, t0); mg.gain.exponentialRampToValueAtTime(1, t0 + dur);
  m.connect(mg).connect(c.frequency); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  c.connect(g).connect(OUT(a)); c.start(t0); m.start(t0); c.stop(t0 + dur + 0.02); m.stop(t0 + dur + 0.02);
}
// Wood block: a woody triangle knock plus a tiny click of air
function wood(a, f, t0, vol) { tone(a, f, t0, 0.07, 'triangle', vol, f * 0.82); swish(a, t0, 0.018, vol * 0.5, 3200, 2600, 3); }
function sfx(k) {
  if (!soundOn()) return; const a = ac(); if (!a) return; const t = a.currentTime + 0.005;
  const V = 0.6; // overall quieter
  if (k === 'tap') wood(a, 880, t, 0.1 * V);                                   // any ordinary button: a soft wooden tok
  else if (k === 'pick') pluck(a, 1175, t, 0.08 * V, 0.3);                       // choosing a chip / option: one kalimba note
  else if (k === 'tab') { bell(a, 1318, t, 0.06 * V, 0.4); wood(a, 660, t, 0.05 * V); }                       // bottom tabs and page switches: a glass tink
  else if (k === 'open') { swish(a, t, 0.16, 0.05 * V, 700, 2600, 0.9); wood(a, 523, t + 0.05, 0.03 * V); } // a sheet slides up like paper
  else if (k === 'close') swish(a, t, 0.13, 0.04 * V, 2400, 600, 0.9);           // and slides back down
  else if (k === 'toggle') { wood(a, 1400, t, 0.04 * V); wood(a, 1050, t + 0.045, 0.03 * V); } // a little click-clack switch
  else if (k === 'pop') { tone(a, 380, t, 0.09, 'sine', 0.06 * V, 1250); tone(a, 1900, t + 0.06, 0.05, 'sine', 0.02 * V); } // a bubble pop for hearts
  else if (k === 'done') { pluck(a, 784, t, 0.05 * V); pluck(a, 1175, t + 0.09, 0.045 * V, 0.6); } // two kalimba notes going up
  else if (k === 'nope') { tone(a, 233, t, 0.08, 'triangle', 0.07 * V, 196); tone(a, 196, t + 0.09, 0.1, 'triangle', 0.06 * V, 165); } // a dull 'uh-uh' double knock
  else if (k === 'charge') tone(a, 330, t, 0.7, 'sine', 0.025 * V, 990);
  else if (k === 'stamp') { /* a soft thud on paper, the knock of the wooden handle, then a small sparkle */
    tone(a, 170, t, 0.18, 'sine', 0.26 * V, 58); tone(a, 430, t, 0.05, 'triangle', 0.07 * V, 190); noise(a, t, 0.07, 0.14 * V, 520);
    noise(a, t + 0.3, 0.035, 0.035 * V, 2400); [1568, 2093].forEach((f, i) => bell(a, f, t + 0.36 + i * 0.07, 0.02 * V, 0.4)); }
  else if (k === 'whoosh') swish(a, t, 0.24, 0.04 * V, 500, 1800, 0.8);
  else if (k === 'reward') { [1047, 1319, 1568, 2093, 2637].forEach((f, i) => bell(a, f, t + i * 0.09, 0.025 * V, 0.7)); } // a music-box run
  else if (k === 'send') { swish(a, t, 0.2, 0.05 * V, 600, 3000, 1.4); bell(a, 2093, t + 0.16, 0.018 * V, 0.4); } // a breath that flies off, then a chime
  else if (k === 'del') { [0, 0.045, 0.1].forEach((d, i) => swish(a, t + d, 0.05, (0.05 - i * 0.012) * V, 1800 - i * 400, 900, 2)); } // paper crumple
}
/* Opening sound, timed to the logo animation (1.4s, starts with the first paint):
   0–0.7s the two circles glide in from left and right → two soft breaths panned left/right, rising;
   0.73s they meet → a warm two-note bloom;  0.9–1.2s they part → two tiny bells drifting apart;  then the screen fades. */
const SOUNDS = [
  ['intro', 'spark', '開場', '打開 App，兩個圓合在一起再彈開'],
  ['tap', 'hand', '木頭輕敲', '一般按鈕、連結、展開收合'],
  ['pick', 'check', '拇指琴單音', '選選項、日期、篩選、顏色和圖示'],
  ['tab', 'house', '玻璃輕響', '下方 Dock 換頁'],
  ['open', 'note', '紙張滑上來', '打開視窗、新增、查看詳細'],
  ['close', 'note', '紙張滑下去', '關掉視窗'],
  ['toggle', 'tune', '喀噠開關', '打開或關掉開關'],
  ['pop', 'heart', '泡泡', '按愛心、選頭貼'],
  ['done', 'check', '拇指琴兩音', '完成家事、儲存、補好了'],
  ['send', 'mail', '送出', '請對方蓋章、貼便利貼、申請兌換'],
  ['del', 'trash', '揉紙', '刪除、撤銷'],
  ['nope', 'clock', '嗯嗯', '還不能做的事（會跟著晃一下）'],
  ['charge', 'star', '集氣', '按住印章時'],
  ['stamp', 'star', '蓋章', '印章蓋下去'],
  ['reward', 'gift', '音樂盒', '兌換成功、拿到票券']
];
// replay the opening sound on its own (from the sound list), as if the animation were starting now
function introDemo() { const a = ac(); if (!a) return; const t = a.currentTime, V = 0.6;
  [[-0.7, 400, 1200], [0.7, 450, 1300]].forEach(([x, f1, f2]) => { swish(a, t + 0.05, 0.68, 0.045 * V, f1, f2, 2); });
  [[392, 0, 0.05], [587, 0.03, 0.035], [784, 0, 0.015]].forEach(([f, d, v]) => tone(a, f, t + 0.73 + d, f === 784 ? 0.25 : 0.85, 'sine', v * V));
  [1568, 2093].forEach((f, i) => tone(a, f, t + 0.95 + i * 0.08, 0.45, 'sine', 0.022 * V)); }
let INTRO_OK = false;
function introSound(base) {
  base = base || 0;
  if (!soundOn() || !document.getElementById('intro') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // never create the audio engine before the first touch: iPhone can leave an engine made that early stuck in silence
  const a = AC; if (!a) return;
  const go = () => {
    const el = performance.now() / 1000 - base; if (el > 1.1) return; // too late to line up with the picture
    INTRO_OK = true;
    const t0 = a.currentTime - el + 0.02, V = 0.6, pan = (x, node) => { if (!a.createStereoPanner) return node; const p = a.createStereoPanner(); p.pan.value = x; node.connect(p); return p; };
    const breath = (x, f1, f2, at, dur, vol) => { const n = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); src.buffer = n; f.type = 'bandpass'; f.Q.value = 2; f.frequency.setValueAtTime(f1, at); f.frequency.exponentialRampToValueAtTime(f2, at + dur);
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      src.connect(f).connect(g); pan(x, g).connect(OUT(a)); src.start(at); src.stop(at + dur + 0.02); };
    const ring = (x, f, at, dur, vol) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + dur); o.connect(g); pan(x, g).connect(OUT(a)); o.start(at); o.stop(at + dur + 0.02); };
    const now = Math.max(t0, a.currentTime);
    if (t0 + 0.1 >= a.currentTime) { breath(-0.7, 400, 1200, Math.max(now, t0 + 0.05), 0.68, 0.05 * V); breath(0.7, 450, 1300, Math.max(now, t0 + 0.05), 0.68, 0.04 * V); }
    const m = t0 + 0.73; if (m > a.currentTime) { ring(0, 392, m, 0.9, 0.05 * V); ring(0, 587, m + 0.03, 0.8, 0.035 * V); ring(0, 784, m, 0.25, 0.015 * V); }
    const sp = t0 + 0.95; [[-0.6, 1568], [0.6, 2093]].forEach(([x, f], i) => ring(x, f, sp + i * 0.08, 0.45, 0.022 * V));
  };
  if (a.state === 'running') go(); else a.resume().then(() => { if (a.state === 'running') go(); }).catch(() => {});
}
// iOS only lets audio start inside a user gesture: unlock on every gesture until it runs
function unlockAudio() { if (!soundOn()) return; if (AC && (AC.state === 'closed' || AC.state === 'interrupted')) { try { AC.close(); } catch (_) {} AC = null; BUS = null; unlockAudio.ok = false; } const a = ac(); if (!a) return; if (a.state === 'running' && unlockAudio.ok) return; const b = a.createBuffer(1, 1, 22050), src = a.createBufferSource(); src.buffer = b; src.connect(OUT(a)); src.start(0); a.resume().then(() => { unlockAudio.ok = true; }); }
['touchend', 'click', 'pointerup'].forEach(ev => addEventListener(ev, unlockAudio, { capture: true, passive: true }));
// unlock audio on the first touch (iOS needs a user gesture)
function haptic() { try { if (navigator.vibrate) { navigator.vibrate(12); return; } $('hap').click(); } catch (e) {} }

/* ---------- icons ---------- */
const P = {
  lips: '<path d="M3 11.5c2-3.5 4.5-5 6.5-4.2 1 .4 1.6 1 2.5 1s1.5-.6 2.5-1c2-.8 4.5.7 6.5 4.2"/><path d="M3 11.5c3 5 6 6.5 9 6.5s6-1.5 9-6.5c-3 1-6 1.5-9 1.5s-6-.5-9-1.5z"/>',
  flame: '<path d="M12 21.5c-4 0-7-2.8-7-6.8 0-3.6 2.5-5.6 3.7-8 .5 1.9 1.4 3 2.6 3.6C11 7 12 4.5 14.5 2.5c-.3 3 1 5 2.6 7 1.4 1.7 1.9 3.3 1.9 5.2 0 4-3 6.8-7 6.8z"/><path d="M12 21.5c-1.7 0-3-1.3-3-3.1 0-1.9 1.6-2.9 2.4-4.4.9 1.6 3.6 2.4 3.6 4.4 0 1.8-1.3 3.1-3 3.1z"/>',
  cuffs: '<circle cx="7" cy="15.5" r="4"/><circle cx="17" cy="15.5" r="4"/><path d="M9.5 9.5 11 8h2l1.5 1.5M7 11.5V9.8M17 11.5V9.8"/><path d="M11 8V6.5h2V8"/>',
  candle: '<rect x="8" y="10" width="8" height="11" rx="1.5"/><path d="M12 10V7.5"/><path d="M12 6.5c1 0 1.7-.8 1.7-1.7 0-1.2-1.7-2.8-1.7-2.8s-1.7 1.6-1.7 2.8c0 .9.7 1.7 1.7 1.7z"/><path d="M8 14h3"/>',
  peach: '<path d="M12 7c-4.5-1.5-8.5 1.5-8.5 6.5 0 4.4 3.8 7.5 8.5 7.5s8.5-3.1 8.5-7.5C20.5 8.5 16.5 5.5 12 7z"/><path d="M12 7c-1.5 3-1.5 9 0 14"/><path d="M12 7c.5-2 2-3.5 4.5-4-.3 2.3-1.8 3.7-4.5 4z"/>',
  eggplant: '<path d="M15.5 6.5c-3 0-5.5 2-7.5 5s-4 6-2.5 8 4.5.5 7.5-1.5 5.5-4.5 5.5-7.5c0-2.3-1-4-3-4z"/><path d="M15.5 6.5c.5-1.5 1.5-2.5 3-3M14 7.5c1-.2 2.4.3 3 1.5"/>',
  mask: '<path d="M2.5 9.5c0-1.5 1-2.5 2.5-2.5h14c1.5 0 2.5 1 2.5 2.5 0 4-2.5 6.5-5.5 6.5-2 0-3-1.5-4-1.5s-2 1.5-4 1.5c-3 0-5.5-2.5-5.5-6.5z"/><path d="M6.5 11c.8-.8 2.2-.8 3 0M14.5 11c.8-.8 2.2-.8 3 0"/>',
  feather: '<path d="M20 4c-6 0-11 3-13 9l-2.5 7"/><path d="M20 4c0 6-3 11-9 12.5L7 17"/><path d="M15 9 9 15"/>',
  kiss: '<path d="M12 20.5s-8-4.6-8-10.4A4.4 4.4 0 0 1 12 7.8a4.4 4.4 0 0 1 8 2.3c0 5.8-8 10.4-8 10.4z"/><path d="M9.5 12.5c.8.9 1.6 1.3 2.5 1.3s1.7-.4 2.5-1.3"/>',
  coffee: '<path d="M5 9h11v4.5A4.5 4.5 0 0 1 11.5 18h-2A4.5 4.5 0 0 1 5 13.5z"/><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8.5 3.5c0 1 1 1 1 2M12 3.5c0 1 1 1 1 2"/><path d="M4 21h13"/>',
  cake: '<path d="M4 20h16v-6.5A2.5 2.5 0 0 0 17.5 11h-11A2.5 2.5 0 0 0 4 13.5z"/><path d="M4 15.5c2.3 1.4 3.7 1.4 5.3 0 1.6 1.4 3.8 1.4 5.4 0 1.6 1.4 3 1.4 5.3 0"/><path d="M12 11V7.5"/><path d="M12 5.5c.8 0 1.3-.6 1.3-1.3S12 2.5 12 2.5s-1.3 1-1.3 1.7.5 1.3 1.3 1.3z"/>',
  plane: '<path d="M2.5 12.5 21 4.5l-4.5 15-5-5.5-4.5 2.5.5-5z"/><path d="M11.5 14 21 4.5"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 7 8.5 6 8.5-6"/>',
  hand: '<path d="M8 12V6a1.5 1.5 0 0 1 3 0v5"/><path d="M11 10.5V4.5a1.5 1.5 0 0 1 3 0v6"/><path d="M14 10.5V6a1.5 1.5 0 0 1 3 0v5.5"/><path d="M17 11a1.5 1.5 0 0 1 3 0v3a7 7 0 0 1-7 7h-1.3a6 6 0 0 1-4.9-2.6l-2.9-4.2a1.6 1.6 0 0 1 2.6-1.9L8 14"/>',
  ticket: '<path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4z"/><path d="M14.5 7.5v1.5M14.5 11.25v1.5M14.5 15v1.5"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  flower: '<circle cx="12" cy="9" r="2"/><path d="M12 7c-.5-3 3.5-4 4-1.5C18.5 5 19 9 16 9.3c2.5 1.7.5 5.2-2 3.7C13.5 16 10 15.5 10 13c-2.5 1.5-4.5-2-2-3.7C5 9 5.5 5 8 5.5 8.5 3 12.5 4 12 7z"/><path d="M12 13v8.5M12 18.5c-2 0-3.5-1-4-2.5"/>',
  leaf: '<path d="M5 19.5C5 10.5 11 5 20 4.5c0 9-5.5 15-15 15z"/><path d="M5 19.5l8.5-8.5"/>',
  crown: '<path d="M3.5 8.5 8 12l4-6.5 4 6.5 4.5-3.5-1.8 10H5.3z"/><path d="M6 21h12"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 9.5h18M3 14.5h18M8 5v4.5M16 5v4.5M8 14.5V19M16 14.5V19"/>',
  music: '<path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  game: '<rect x="2.5" y="7" width="19" height="11" rx="5.5"/><path d="M7.5 10.5v4M5.5 12.5h4"/><path d="M15.5 11.5h.01M17.5 13.5h.01"/>',
  bag: '<path d="M5 8h14l-1.2 12.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8z"/><path d="M9 10V6.5a3 3 0 0 1 6 0V10"/>',
  wine: '<path d="M7 3h10l-.8 6.5a4.2 4.2 0 0 1-8.4 0z"/><path d="M12 14v6.5M8.5 21h7"/>',
  paw: '<circle cx="6.5" cy="10.5" r="1.7"/><circle cx="10.5" cy="6.5" r="1.7"/><circle cx="15" cy="6.8" r="1.7"/><circle cx="18" cy="11" r="1.7"/><path d="M8.5 17c0-3 1.8-5.2 4-5.2s4 2.2 4 5.2c0 2.1-2 2.6-4 2.6s-4-.5-4-2.6z"/>',
  mountain: '<path d="M2.5 20 9 9.5l4 6.5 2.5-3.5 6 7.5z"/><path d="M9 9.5l1.7 2.8"/><circle cx="17" cy="6" r="1.8"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5V5.5M20 18v3H6.5"/><path d="M8.5 7.5h7"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>', dish: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/>',
  cat: '<path d="M5 20v-8L4 5l4 3h8l4-3-1 7v8z"/><path d="M9.5 14h.01M14.5 14h.01"/>', laundry: '<rect x="5" y="3" width="14" height="18" rx="3"/><circle cx="12" cy="13" r="4"/><path d="M8.5 6.5h.01"/>',
  mop: '<path d="M12 3v10M7 21l2-8h6l2 8z"/>', bed: '<path d="M3 19v-9h18v9M3 15h18M6 10V7h5v3"/>', air: '<rect x="3" y="5" width="18" height="8" rx="3"/><path d="M7 17v2M12 17v3M17 17v2"/>',
  fridge: '<rect x="6" y="3" width="12" height="18" rx="3"/><path d="M6 10h12M9 6v2M9 13v3"/>', bath: '<path d="M4 12h16v2a5 5 0 01-5 5H9a5 5 0 01-5-5z"/><path d="M6 12V6a2 2 0 014 0"/>',
  window: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 4v16M4 12h16"/>', tool: '<path d="M14 6a4 4 0 00-5 5l-5 5 3 3 5-5a4 4 0 005-5l-2 2-3-3z"/>',
  box: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>', drop: '<path d="M12 3s6 7 6 11a6 6 0 01-12 0c0-4 6-11 6-11z"/>',
  roll: '<rect x="5" y="4" width="14" height="16" rx="7"/><circle cx="12" cy="10" r="2.5"/>', can: '<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v10c0 1.7 3 3 7 3s7-1.3 7-3V7"/>',
  house: '<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-5h4v5"/>', wifi: '<path d="M2.5 9a14 14 0 0119 0M5.5 12.5a9.5 9.5 0 0113 0M9 16a4.5 4.5 0 016 0"/><circle cx="12" cy="19" r=".8"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>', tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8"/>', card: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M7 15h3"/>',
  swap: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>', spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>', clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>', pin: '<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', tune: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  note: '<path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5"/>', heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.5-7 10-7 10z"/>',
  photo: '<rect x="3" y="6" width="18" height="14" rx="3"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l2-2h4l2 2"/>', talk: '<path d="M4 5h11v8H8l-4 3z"/><path d="M15 9h5v8l-3-2h-6v-2"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M3 9h18M12 9v11M12 9c-1-3-5-5-6-3s3 3 6 3zM12 9c1-3 5-5 6-3s-3 3-6 3z"/>', check: '<path d="M5 12l5 5 9-10"/>',
  star: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
  cart: '<path d="M3 4h2.5l2.2 10.5h9.8L19.5 7H7"/><circle cx="9.5" cy="18.5" r="1.4"/><circle cx="16" cy="18.5" r="1.4"/>', chart: '<path d="M5 20V11M12 20V5M19 20v-6"/><path d="M3.5 20h17"/>', ticket: '<path d="M4 8a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2a2 2 0 000-4z"/><path d="M14 6.5v2M14 11v2M14 15.5v2"/>', bell: '<path d="M6 16v-5a6 6 0 0112 0v5l2 2H4z"/><path d="M10 21h4"/>',
  users: '<circle cx="8.5" cy="12" r="5.5"/><circle cx="15.5" cy="12" r="5.5"/>', key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>',
  chev: '<path d="M9 6l6 6-6 6"/>', share: '<path d="M12 3v12M7 8l5-5 5 5M5 14v6h14v-6"/>'
};
const svg = k => '<svg viewBox="0 0 24 24">' + (P[k] || P.house) + '</svg>';
const KW = [['Bong', 'drop', 'var(--sky)'], ['吸拖', 'mop', 'var(--teal)'], ['風扇', 'air', 'var(--sky)'], ['頭髮', 'spark', 'var(--lilac)'], ['牙', 'spark', 'var(--sky)'], ['紙巾', 'roll', 'var(--pink)'], ['Paper', 'roll', 'var(--amber)'], ['濾嘴', 'roll', 'var(--amber)'], ['瓶', 'drop', ''], ['煙', 'can', ''], ['菸', 'can', ''], ['垃圾', 'trash', 'var(--teal)'], ['回收', 'trash', 'var(--teal)'], ['碗', 'dish', 'var(--sky)'], ['貓砂', 'cat', 'var(--amber)'], ['貓', 'cat', 'var(--amber)'], ['衣', 'laundry', 'var(--peri)'], ['拖地', 'mop', 'var(--teal)'], ['吸地', 'mop', 'var(--teal)'], ['床', 'bed', 'var(--lilac)'], ['冷氣', 'air', 'var(--sky)'], ['冰箱', 'fridge', 'var(--lime)'], ['浴', 'bath', 'var(--sky)'], ['廁所', 'bath', 'var(--sky)'], ['窗', 'window', 'var(--sky)'], ['修', 'tool', 'var(--coral)'], ['濾', 'drop', 'var(--sky)'], ['衛生紙', 'roll', 'var(--pink)'], ['罐', 'can', 'var(--coral)'], ['房租', 'house', 'var(--or)'], ['網路', 'wifi', 'var(--peri)'], ['電', 'bolt', 'var(--amber)'], ['水費', 'drop', 'var(--sky)'], ['Netflix', 'tv', 'var(--coral)'], ['Spotify', 'tv', 'var(--lime)'], ['精', 'drop', 'var(--lime)']];
/* color logic: every icon is colored by WHAT it is (category); people get their own two colors */
/* Colour system: one colour per kind of thing, never per person (avatars say whose).
   peach = 家事 / 家事幫手卡 (orange --or is the UI accent) · pink = 心意 (便利貼, 感謝卡, 心意券) · lilac = 我們 (就愛卡)
   amber = 集點 in general · teal = 補貨 · periwinkle = 帳單 · lime = 行程 · sky = 和好
   coral = needs you now (等你處理, 存旅行基金) · green = done */
const CAT = { chore: 'var(--peach)', supply: 'var(--teal)', bill: 'var(--peri)', stamp: 'var(--amber)', note: 'var(--pink)', us: 'var(--lilac)', talk: 'var(--sky)', plan: 'var(--lime)' };
const PCOL = { d: 'var(--pd)', b: 'var(--pb)' };
const HCAT = { chore: CAT.chore, add: CAT.chore, supply: CAT.supply, bill: CAT.bill, stamp: CAT.stamp, redeem: CAT.stamp, note: CAT.note, makeup: CAT.talk, photo: CAT.us };
const look = (t, def, c) => { const k = KW.find(x => String(t).includes(x[0])); return [k ? k[1] : def, c]; };
const chip = (k, c) => '<span class="ic" style="--c:' + c + '">' + svg(k) + '</span>';
const PAL = ['var(--peach)', 'var(--pink)', 'var(--amber)', 'var(--peri)', 'var(--teal)', 'var(--sky)', 'var(--lime)', 'var(--lilac)'];
const NOTECOL = ['var(--amber)', 'var(--pink)', 'var(--sky)', 'var(--lime)', 'var(--lilac)', '#ffffff', '#2b2b31'];

/* ---------- state ---------- */
let HOME = null;            // {id, code}
let ME = 'd';
const NAME = { d: '', b: '' };
let JOINED = !!LS.get('joined', false); // has the partner joined? (remembered so a cold start doesn't flash 等 … 加入)
const ENTS = new Map();     // id -> row
let cardF = null; // null = not picked yet: open on my own cards
let hisOpen = false;
let choreW = null, choreQ = '', choreS = false; // chores list: whose (null = not picked yet: open on mine) and search text
let tab = 'today', homeSeg = 'chore', choreF = '全部', noteColor = 0, cardColor = 0;
const other = u => (u === 'd' ? 'b' : 'd');
const ini = u => ((NAME[u] || '?').trim().charAt(0) || '?').toUpperCase();
const AVC = ['#eba27a', '#e39aa8', '#b3978a', '#7eb0ac', '#dcb873', '#b5a2cf', '#8fafd2', '#aabd7c'];
const AVS = [
  '<circle cx="32" cy="33" r="20"/>',
  '<rect x="13" y="14" width="38" height="38" rx="13"/>',
  '<circle cx="23" cy="24" r="11"/><circle cx="41" cy="24" r="11"/><circle cx="23" cy="42" r="11"/><circle cx="41" cy="42" r="11"/>',
  '<rect x="16" y="17" width="32" height="32" rx="7" transform="rotate(45 32 33)"/>',
  '<polygon points="32.0,12.0 37.5,19.6 46.8,18.2 45.4,27.5 53.0,33.0 45.4,38.5 46.8,47.8 37.5,46.4 32.0,54.0 26.5,46.4 17.2,47.8 18.6,38.5 11.0,33.0 18.6,27.5 17.2,18.2 26.5,19.6"/>',
  '<path d="M14 47V32a18 18 0 0 1 36 0v15a6 6 0 0 1-12 0a6 6 0 0 1-12 0a6 6 0 0 1-12 0z"/>',
  '<circle cx="22" cy="37" r="10"/><circle cx="33" cy="26" r="12"/><circle cx="43" cy="36" r="10"/><rect x="13" y="34" width="39" height="15" rx="7.5"/>',
  '<rect x="11" y="17" width="42" height="32" rx="16"/>'];
/* each mascot has its own simple face: eyes and mouth differ, all drawn with a few strokes */
const AVT = ['#ffe9db', '#ffe4ea', '#f1e8e2', '#dcefef', '#fdf0d3', '#efe4f8', '#e0ecfa', '#ecf4d8'];
function avSvg(i) {
  const c = AVC[i % AVC.length];
  return '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="' + AVT[i % AVT.length] + '"/><g fill="' + c + '" filter="url(#avblur)"><g transform="translate(32 32.5) scale(.72) translate(-32 -33)">' + AVS[i % AVS.length] + '</g></g></svg>';
}
const empty = (k, c) => '<span class="eic" style="--c:' + c + '">' + svg(k) + '</span>';
const avOf = u => all('avatar').find(a => a.slot === u);
function avHtml(u, cls) {
  const a = avOf(u), k = 'av ' + u + (cls ? ' ' + cls : '');
  if (a && a.path) { const src = a.src || URLS.get(a.path); if (src) return '<span class="' + k + ' pic"><img src="' + esc(src) + '" alt=""></span>'; needAv(a.path); }
  if (a && a.preset != null) return '<span class="' + k + ' pic">' + avSvg(a.preset) + '</span>';
  return '<span class="' + k + '">' + esc(ini(u)) + '</span>';
}
const AVQ = new Set(); let avT = 0;
function needAv(path) {
  if (!ONLINE || URLS.has(path) || AVQ.has(path)) return; AVQ.add(path);
  clearTimeout(avT); avT = setTimeout(async () => { const ps = [...AVQ]; AVQ.clear(); const { data } = await sb.storage.from('photos').createSignedUrls(ps, 3600); (data || []).forEach(x => x.signedUrl && URLS.set(x.path, x.signedUrl)); soon(); }, 30);
}
async function setAvatar(v) {
  const a = avOf(ME); const o = Object.assign(a ? { id: a.id } : {}, { slot: ME, preset: null, path: null, src: null }, v);
  await put('avatar', o); render(); if ($('avpick')) $('avpick').outerHTML = avPicker();
}
function avPicker() {
  const a = avOf(ME) || {};
  return '<div id="avpick"><div class="avrow">' + avHtml(ME, 'lg') + '<div class="t"><b>我的頭貼</b><span>選一個，或上傳自己的照片</span></div></div><div class="avgrid">' + AVS.map((_, i) => '<button data-act="av-pre" data-i="' + i + '" class="' + (a.preset === i ? 'on' : '') + '" aria-label="頭貼 ' + (i + 1) + '">' + avSvg(i) + '</button>').join('') + '</div><div class="btns" style="margin-top:12px"><button class="btn soft" style="flex:1" data-act="av-up">上傳照片</button>' + (a.preset != null || a.path ? '<button class="btn ghost" data-act="av-none">用名字</button>' : '') + '</div></div>';
}
const who = o => (o === ME ? '我' : esc(NAME[o]));

const all = k => [...ENTS.values()].filter(e => e.kind === k && !e.deleted).map(e => Object.assign({ id: e.id }, e.data));
const one = id => { const e = ENTS.get(id); return e && !e.deleted ? Object.assign({ id: e.id }, e.data) : null; };
const settings = () => all('settings')[0] || { digest: '20:00', bill: 3, prefs: {} };
const myPrefs = () => Object.assign({ chore: true, supply: true, partner: true, thanks: true }, (settings().prefs || {})[ME]);
function persist() { LS.set('ents', [...ENTS.values()]); }
let renderQ = 0;
function soon() { cancelAnimationFrame(renderQ); renderQ = requestAnimationFrame(render); }
async function put(kind, obj) {
  const id = obj.id || uuid();
  const data = Object.assign({}, obj); delete data.id;
  const row = { id, home_id: HOME ? HOME.id : 'local', kind, data, deleted: false, updated_at: nowIso() };
  ENTS.set(id, row); persist(); soon();
  if (ONLINE) { const { error } = await sb.from('entities').upsert(row); if (error) toast('同步失敗，網路恢復後再試一次'); }
  return id;
}
async function del(id) {
  const e = ENTS.get(id); if (!e) return;
  e.deleted = true; e.updated_at = nowIso(); persist(); soon();
  if (ONLINE) await sb.from('entities').update({ deleted: true, updated_at: e.updated_at }).eq('id', id);
}
function log(ic, text, type, ref, extra) { const id = uuid(); put('hist', Object.assign({ id, who: ME, ic, text, type, ref: ref || null, day: T0(), at: nowIso() }, extra || {})); return id; }
const prevOf = c => ({ next: c.next, owner: c.owner == null ? null : c.owner, last: c.last || null, claimed: c.claimed || null });
async function undel(id) { const e = ENTS.get(id); if (!e) return; e.deleted = false; e.updated_at = nowIso(); persist(); soon(); if (ONLINE) await sb.from('entities').update({ deleted: false, updated_at: e.updated_at }).eq('id', id); }
const snap = id => { const e = ENTS.get(id); return e ? { kind: e.kind, id, data: JSON.parse(JSON.stringify(e.data)) } : null; };
const unsnap = s => s && put(s.kind, Object.assign({ id: s.id }, s.data));
const DAYP = [[7, '一週'], [15, '半個月'], [30, '一個月'], [60, '兩個月'], [90, '三個月'], [180, '半年'], [365, '一年']];
const days = (id, v, min, unit, list) => '<div class="inline">' + num(id, v, min, 999) + '<span>' + unit + '</span></div><div class="chips wrap dayp" data-for="' + id + '">' + (list || DAYP).map(d => '<button type="button" class="' + (+v === d[0] ? 'on' : '') + '" data-act="dayp" data-k="' + d[0] + '">' + d[1] + '</button>').join('') + '</div>';
const num = (id, v, min, max) => '<span class="stp"><button type="button" data-act="stp" data-d="-1" aria-label="減少">' + svg('minus') + '</button><input type="number" id="' + id + '" min="' + min + '"' + (max ? ' max="' + max + '"' : '') + ' inputmode="numeric" value="' + v + '"><button type="button" data-act="stp" data-d="1" aria-label="增加">' + svg('plus') + '</button></span>';
/* 旅行基金: a card can ask both people to put money aside for every stamp (c.fund each).
   Each stamp batch leaves a 'dep' reminder on the home page until both have tapped 我存了. */
function fundDue(c, n, why) {
  if (!c || !(+c.fund > 0) || !(n > 0)) return;
  const amt = +c.fund * n;
  put('dep', { card: c.id, t: c.t, c: c.c, amt, n, why: why || '', day: T0(), paid: {} });
  ping('⏰ 記得存旅行基金', c.t + ' 蓋了 ' + n + ' 枚：兩人各存 $' + amt.toLocaleString());
  setTimeout(() => toast('⏰ 記得存旅行基金：兩人各存 $' + amt.toLocaleString()), 1600);
}
function depTodo() {
  return all('dep').filter(d => !(d.paid || {})[ME]).sort((a, b) => (a.day < b.day ? -1 : 1)).map(d => { const him = (d.paid || {})[other(ME)];
    return '<div class="req">' + chip('card', d.c || CAT.us) + '<div class="t"><b>' + esc(d.t) + '：各存 $' + Number(d.amt).toLocaleString() + '</b><span>' + md(d.day) + ' · ' + esc(NAME[other(ME)]) + (him ? ' 已存' : ' 還沒存') + '</span></div><div class="acts2"><button class="btn sm" data-act="dep-paid" data-id="' + d.id + '">我存了</button></div></div>'; });
}
function agreeTodo() {
  return all('enjoy').filter(t => t.who === 'us' && !t.used && (t.agree || {})[other(ME)] && !(t.agree || {})[ME] && tkState(t) === 'ok').map(t =>
    '<div class="req">' + chip(tkIc(t), t.c || CAT.us) + '<div class="t" data-act="tk-open" data-id="' + t.id + '"><b>' + esc(NAME[other(ME)]) + ' 想用「' + esc(t.r) + '」</b><span>兩人都同意才會用掉</span></div><div class="acts2"><button class="btn sm" data-act="used" data-id="' + t.id + '">同意</button></div></div>');
}
function depBlock() {
  const ds = all('dep').filter(d => !(d.paid || {})[ME] || !(d.paid || {})[other(ME)]).sort((a, b) => (a.day < b.day ? -1 : 1));
  if (!ds.length) return '';
  return '<h2><span class="hd">' + chip('clock', 'var(--coral)') + '旅行基金要存</span></h2><div class="list">' + ds.map(d => {
    const p = d.paid || {}, me = p[ME], him = p[other(ME)];
    return '<div class="row dep">' + chip('card', d.c || CAT.us) + '<div class="t"><b>各存 $' + Number(d.amt).toLocaleString() + '</b><span>' + esc(d.t) + ' · ' + md(d.day) + (d.n > 1 ? ' · ' + d.n + ' 枚' : '') + ' · ' + (him ? esc(NAME[other(ME)]) + ' 存好了' : esc(NAME[other(ME)]) + ' 還沒存') + '</span></div><div class="end">' + (me ? '<span class="pill" style="--c:var(--ok)">我存了</span>' : '<button class="btn sm" data-act="dep-paid" data-id="' + d.id + '">我存了</button>') + '</div></div>';
  }).join('') + '</div>';
}
function ping(title, body) { if (ONLINE && JOINED) sb.functions.invoke('notify', { body: { title, body } }).catch(() => {}); }

/* ---------- schedule logic ---------- */
function nextDate(f, base, inclusive) {
  const s = inclusive ? 0 : 1;
  if (f.type === 'daily') return addD(base, s);
  if (f.type === 'interval') return addD(base, inclusive ? 0 : f.n);
  if (f.type === 'weekly') { for (let k = s; k <= 7 + s; k++) { const d = addD(base, k); if ((f.days || []).includes(parse(d).getDay())) return d; } return addD(base, 7); }
  if (f.type === 'monthly') { for (let k = s; k <= 62; k++) { const x = addD(base, k), p = parse(x), last = new Date(p.getFullYear(), p.getMonth() + 1, 0).getDate(); if (p.getDate() === Math.min(f.day, last)) return x; } return addD(base, 30); }
  if (f.type === 'once') return inclusive ? f.date : null;
  return addD(base, 1);
}
function freqTxt(f) {
  if (f.type === 'daily') return '每天';
  if (f.type === 'interval') return '每 ' + f.n + ' 天';
  if (f.type === 'weekly') return (f.days || []).length === 7 ? '每天' : '每週' + [...(f.days || [])].sort((a, b) => a - b).map(d => WD[d]).join('、');
  if (f.type === 'monthly') return '每月 ' + f.day + ' 號';
  return '單次 · ' + md(f.date);
}
const dueTxt = n => (n < 0 ? '過了 ' + (-n) + ' 天' : n === 0 ? '今天' : n === 1 ? '明天' : n + ' 天後');
const ym = d => d.slice(0, 7);
function billDate(b) {
  const n = new Date(); let y = n.getFullYear(), m = n.getMonth();
  if (b.paidMonth === y + '-' + pad(m + 1)) { m++; if (m > 11) { m = 0; y++; } }
  const last = new Date(y, m + 1, 0).getDate();
  return isoOf(new Date(y, m, Math.min(b.day, last)));
}
const supLeft = s => Number(s.every) - diff(s.lastAt || T0(), T0());
function learnEvery(s, dates) {
  // average of the last three real intervals; only adjust when there are at least two and the change is meaningful
  const ds = dates.slice(-4), gaps = [];
  for (let i = 1; i < ds.length; i++) gaps.push(diff(ds[i - 1], ds[i]));
  const g = gaps.filter(x => x >= 1);
  if (g.length < 2) return null;
  const avg = Math.round(g.reduce((a, b) => a + b, 0) / g.length);
  if (Math.abs(avg - s.every) < 2 || avg < s.every * 0.4 || avg > s.every * 2.5) return null;
  return avg;
}

/* ---------- rows ---------- */
const choreCol = () => CAT.chore;
const lact = (kind, id, snooze) => '<div class="lact">' + (snooze ? '<button data-act="snooze" data-id="' + id + '" style="--u:var(--sky)">' + svg('clock') + '<b>明天</b></button>' : '') + '<button data-act="row-edit" data-k="' + kind + '" data-id="' + id + '" style="--u:var(--peri)">' + svg('tune') + '<b>編輯</b></button><button data-act="row-del" data-id="' + id + '" style="--u:var(--coral)">' + svg('trash') + '<b>刪除</b></button></div>';
const memoTag = x => x.memo ? '<i class="memo">' + svg('note') + esc(x.memo) + '</i>' : '';
const swipeWrap = (row, kind, id, label, ic, col, snooze) => '<div class="swipe"><div class="under" style="--u:' + col + '">' + (label ? svg(ic) + label : '') + '</div>' + lact(kind, id, snooze) + row + '</div>';
function choreRow(c) {
  const [k, col] = look(c.t, 'house', choreCol(c)), due = left(c.next);
  const claim = c.owner == null && due <= 1;
  const right = '<div class="end">' + (claim ? '<button class="btn sm soft" data-act="claim" data-id="' + c.id + '">我來</button>' : '<button class="chk" data-act="done" data-id="' + c.id + '" aria-label="完成 ' + esc(c.t) + '"></button>') + '</div>';
  const ow = c.owner === 'us' ? '<span class="duo">' + avHtml(ME, 'xs') + avHtml(other(ME), 'xs') + '</span>' : c.owner ? avHtml(c.owner, 'xs') + (c.rot ? svg('swap') : '') : '<span class="nob" title="誰有空">' + svg('users') + '</span>';
  const row = '<div class="row" data-open="chore:' + c.id + '" data-lp="chore:' + c.id + '" data-swipe="' + c.id + '" data-kind="' + (claim ? 'claim' : 'chore') + '">' + chip(k, col) + '<div class="t"><b>' + esc(c.t) + (c.big ? '<i class="tag">大掃除</i>' : '') + '</b><span class="meta2">' + ow + '<em class="' + (due < 0 ? 'late' : due === 0 ? 'now' : '') + '">' + dueTxt(due) + '</em><i>' + esc(freqTxt(c.f)) + '</i>' + (chV(c) > 0 ? '<i class="stn' + (chV(c) < 12 ? ' pt' : '') + '">' + svg('star') + fracC(chV(c)) + '</i>' : '') + memoTag(c) + '</span></div>' + right + '</div>';
  return claim ? swipeWrap(row, 'chore', c.id, '我來', 'users', 'var(--or)', true) : swipeWrap(row, 'chore', c.id, '完成', 'check', 'var(--ok)', true);
}
function supplyRow(s) {
  const [k, col] = look(s.t, 'box', CAT.supply), l = supLeft(s), pct = Math.max(4, Math.min(100, Math.round(l / s.every * 100)));
  return swipeWrap('<div class="row" data-open="supply:' + s.id + '" data-lp="supply:' + s.id + '" data-swipe="' + s.id + '" data-kind="supply">' + chip(k, col) + '<div class="t"><b>' + esc(s.t) + '</b><span class="meta2"><em class="' + (l <= 0 ? 'late' : l <= 3 ? 'now' : '') + '">' + (l <= 0 ? '該換了' : '剩 ' + l + ' 天') + '</em><i>每 ' + s.every + ' 天</i>' + (s.learned ? svg('spark') : '') + memoTag(s) + '</span><div class="meter" style="--c:' + (l <= 3 ? 'var(--coral)' : 'var(--teal)') + '"><i style="width:' + pct + '%"></i></div></div><div class="end"><button class="btn sm soft" data-act="restock" data-id="' + s.id + '">補好了</button></div></div>', 'supply', s.id, '已補貨', 'check', 'var(--teal)');
}
function billRow(b) {
  const [k, col] = look(b.t, 'card', CAT.bill), l = left(billDate(b)), paid = b.paidMonth === ym(T0()) && l > 0;
  return swipeWrap('<div class="row" data-open="bill:' + b.id + '" data-lp="bill:' + b.id + '" data-swipe="' + b.id + '" data-kind="bill"' + (paid ? ' data-nor="1"' : '') + '>' + chip(k, col) + '<div class="t"><b>' + esc(b.t) + '</b><span class="meta2">' + (b.payer === 'us' ? '<span class="duo">' + avHtml(ME, 'xs') + avHtml(other(ME), 'xs') + '</span>' : avHtml(b.payer, 'xs')) + '<em class="' + (paid ? '' : l <= 3 ? 'now' : '') + '">' + (paid ? '下次 ' + md(billDate(b)) : dueTxt(l)) + '</em><i>$' + Number(b.amt).toLocaleString() + '</i>' + memoTag(b) + '</span></div><div class="end">' + (paid ? '<span class="pill" style="--c:var(--ok)">已繳</span>' : '<button class="btn sm soft" data-act="paid" data-id="' + b.id + '">繳好了</button>') + '</div></div>', 'bill', b.id, paid ? '' : '已繳', 'check', 'var(--peri)');
}
function reqBox(r) {
  const card = one(r.card); if (!card) return '';
  const st = r.type === 'stamp', u = st ? reqU(r) : 0;
  return '<div class="req" data-lp="req:' + r.id + '">' + chip(st ? look(r.text, 'star', '')[0] : 'gift', st ? CAT.chore : CAT.stamp) + '<div class="t"' + (st ? ' data-act="ask-info" data-id="' + r.id + '"' : '') + '><b>' + esc(r.text) + '</b><span>' + esc(NAME[r.from]) + (st ? ' 想要 <i class="stn' + (u < 12 ? ' pt' : '') + '">' + svg('star') + frac(u) + '</i> 枚章' : ' 申請兌換 · ' + esc(card.t)) + '</span></div><div class="acts2"><button class="btn sm" data-act="approve" data-id="' + r.id + '">' + (st ? '蓋章' : '核准') + '</button><button class="xbtn" data-act="decline" data-id="' + r.id + '" aria-label="先不要">' + svg('plus') + '</button></div></div>';
}
const TTL = [[1, '1 天'], [3, '3 天'], [7, '7 天'], [0, '一直貼著']];
const noteTtl = n => (n.ttl == null ? 1 : n.ttl);
const noteLeft = n => { const t = noteTtl(n); if (!t) return Infinity; return new Date(n.at || n.day).getTime() + t * 864e5 - Date.now(); };
const noteOn = n => noteLeft(n) > 0;
const fmtAt = n => { const d = new Date(n.at || n.day); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const fmtShort = n => { const d = new Date(n.at || n.day); return isoOf(d) === T0() ? pad(d.getHours()) + ':' + pad(d.getMinutes()) : (d.getMonth() + 1) + '/' + d.getDate(); };
const leftTxt = n => { const l = noteLeft(n); if (l === Infinity) return '一直貼著'; if (l <= 0) return '已收起'; const h = Math.ceil(l / 36e5); return h >= 24 ? '剩 ' + Math.ceil(h / 24) + ' 天' : '剩 ' + h + ' 小時'; };
const leftIc = n => { const l = noteLeft(n); return (l === Infinity ? svg('pin') : '') + (l === Infinity ? '' : leftTxt(n)); };
const tilt = id => { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) | 0; return ((Math.abs(h) % 7) - 3) * 0.7; };
function sticky(n, big) {
  const c = NOTECOL[n.color || 0], on = noteOn(n);
  return '<div class="sticky' + (n.color === 5 ? ' wh' : n.color === 6 ? ' bk' : '') + (on ? '' : ' off') + (big ? ' big' : '') + '" style="--c:' + c + ';--r:' + (big ? 0 : tilt(n.id)) + 'deg"' + (big ? '' : ' data-act="view-note" data-id="' + n.id + '" data-lp="note:' + n.id + '"') + '><span class="glow"></span><div class="top"><span class="by">' + avHtml(n.from, 'xs') + '<span>' + esc(n.from === ME ? '我' : NAME[n.from]) + '</span></span><span class="state">' + leftIc(n) + '</span></div><p>' + esc(n.text) + '</p><div class="meta"><span class="at">' + (big ? fmtAt(n) : fmtShort(n)) + '</span>' + ((n.replies || []).length ? '<span class="rc">' + svg('talk') + n.replies.length + '</span>' : '') + (n.to === ME ? '<button class="hbtn' + (n.heart ? ' on' : '') + '" data-act="heart" data-id="' + n.id + '" aria-label="' + (n.heart ? '收回愛心' : '回一個愛心') + '">' + svg('heart') + '</button>' : n.heart ? '<button class="hearted" data-act="heart-info" data-id="' + n.id + '" aria-label="' + esc(NAME[n.to]) + ' 回了愛心">' + svg('heart') + '</button>' : '') + '</div></div>';
}
let noteBox = 'in', noteTtlSel = 1;
function noteCompose() { return '<div class="sticky big edit" id="ncard" style="--c:' + NOTECOL[noteColor] + ';--r:0deg"><span class="glow"></span><div class="top"><span>給 ' + esc(NAME[other(ME)]) + '</span><span class="state" id="nstate"></span></div><textarea id="nt" maxlength="40" rows="3" enterkeyhint="done" placeholder="點這裡寫字…"></textarea><div class="meta"><span class="by">' + avHtml(ME, 'xs') + '<span>我</span></span><span id="ncount">0/40</span></div></div>'; }
function notePv() { const c = $('ncard'); if (!c) return; c.style.setProperty('--c', NOTECOL[noteColor]); c.classList.toggle('wh', noteColor === 5); c.classList.toggle('bk', noteColor === 6); $('nstate').innerHTML = leftIc({ at: nowIso(), ttl: noteTtlSel }); $('ncount').textContent = $('nt').value.length + '/40'; }
function noteBoard() {
  const mine = all('note').filter(n => n.from === ME).sort(byNewest), got = all('note').filter(n => n.to === ME).sort(byNewest), l = noteBox === 'in' ? got : mine;
  sheet('<h3>便利貼</h3><div class="seg"><button class="' + (noteBox === 'in' ? 'on' : '') + '" data-act="nbox" data-k="in">' + esc(NAME[other(ME)]) + ' 貼給我 ' + got.length + '</button><button class="' + (noteBox === 'out' ? 'on' : '') + '" data-act="nbox" data-k="out">我貼給 ' + esc(NAME[other(ME)]) + ' ' + mine.length + '</button></div>' +
    (l.length ? '<div class="stickies">' + l.map(n => sticky(n)).join('') + '</div>' : '<div class="empty">' + empty('note', CAT.note) + (noteBox === 'in' ? '還沒收到便利貼' : '還沒貼過便利貼') + '</div>') +
    '<div class="btns"><button class="btn" style="flex:1" data-act="new-note">貼一張給 ' + esc(NAME[other(ME)]) + '</button></div>');
}
const heartBtn = n => (n.to === ME ? '<button class="heart' + (n.heart ? ' on' : '') + '" data-act="heart" data-id="' + n.id + '" aria-label="回一個愛心">' + svg('heart') + '</button>' : '<span class="sub">' + (n.heart ? '收到愛心' : '已送出') + '</span>');
function ringSvg(p) { const r = 40, C = 2 * Math.PI * r; return '<svg viewBox="0 0 96 96"><circle cx="48" cy="48" r="' + r + '" fill="none" stroke="color-mix(in srgb,var(--or) 12%,var(--card))" stroke-width="10"/>' + (p > 0 ? '<circle cx="48" cy="48" r="' + r + '" fill="none" stroke="var(--or)" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + (C * p).toFixed(1) + ' ' + C.toFixed(1) + '"/>' : '') + '</svg>'; }
// stamps: say who did what from the reader's side. The stored reason is kept as written; only the display is rephrased.
const whoP = u => u === ME ? '你' : u === 'us' ? '我們' : NAME[u];
const stampWhy = (c, st) => {
  const w = String(st.why || '').trim(), doer = c.owner, by = st.by;
  if (!w) return whoP(doer) + '得到一枚章';
  if (doer === 'us' || doer === by) return w;
  const D = whoP(doer), B = whoP(by), sp = x => /^[A-Za-z0-9]/.test(x) || /[A-Za-z0-9]$/.test(x) ? ' ' + x + ' ' : x;
  let m = w.match(/^認領做了\s*(.+)$/); if (m) return D + (/[A-Za-z0-9]$/.test(D) ? ' ' : '') + '認領了' + m[1];
  m = w.match(/^幫(你|我)\s*(.+)$/); if (m) return (D + ' 幫' + sp(B) + m[2]).replace(/\s+/g, ' ').replace('你 幫', '你幫');
  if (/(給|陪|為|對|跟|和)我/.test(w)) return (D + ' ' + w.replace(/(給|陪|為|對|跟|和)我/g, (_, p) => p + sp(B))).replace(/\s+/g, ' ').replace(/^你 /, '你').trim();
  return w;
};
const stampBy = (c, st) => st.auto ? '做家事自動集到的' : c.owner === 'us' ? (st.by === ME ? '我' : NAME[st.by]) + ' 蓋的' : st.by === c.owner ? '自己蓋的' : st.by === ME ? '你蓋給 ' + NAME[c.owner] : NAME[st.by] + ' 蓋給' + (c.owner === ME ? '你' : ' ' + NAME[c.owner]);
const stampAv = (c, st) => avHtml(c.owner === 'us' ? st.by : c.owner, 'xs');
const histRow = h => '<div class="hist" data-lp="hist:' + h.id + '">' + chip(h.ic, HCAT[h.type] || CAT.chore) + '<p>' + avHtml(h.who, 'xs') + ' ' + esc(h.text) + '</p><time>' + ago(h.day) + '</time></div>';
const byNewest = (a, b) => (a.at < b.at ? 1 : -1);

function askItems(r) {
  if (r.items && r.items.length) return r.items;
  const m = /做滿 (\d+) 件輕鬆家事/.exec(r.text || ''); if (!m || r.chore) return null;
  const N = +m[1], e = ENTS.get(r.id), u0 = e && e.updated_at ? new Date(e.updated_at).getTime() : NaN, until = isNaN(u0) ? Date.now() : u0 + 2000, them = NAME[other(r.from)];
  const l = all('hist').filter(h => h.type === 'chore' && h.who === r.from && h.at && new Date(h.at).getTime() <= until && (h.text || '').indexOf('（' + them + ' 的）') > 0 && (() => { const c = h.ref && one(h.ref); return !c || chEasy(c); })())
    .sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, N).reverse();
  return l.length ? l.map(h => ({ t: h.text, u: Math.round(12 / N), day: h.day, guess: true })) : null;
}
const itemList = l => '<div class="group">' + l.map(it => '<div class="brow"><span>' + esc(it.t) + '</span><small>' + (it.day ? md(it.day) : '') + '</small><b>' + svg('star') + frac(it.u) + '</b></div>').join('') + '</div>';
const label2 = o => o === 'us' ? '我們一起' : o === ME ? '我的' : NAME[o] + ' 的';
const stampSrc = st => st.src && st.src.length ? '<div class="glabel">這枚章是這些家事湊的</div>' + itemList(st.src) : /累積滿|輕鬆家事/.test(st.why || '') ? '<p class="hint">這枚是舊版累積的，當時沒有記下是哪幾件家事。之後湊滿的章都會留下明細。</p>' : '';
/* ---------- pages ---------- */
const PAGES = {
  today() {
    const t0 = T0();
    const reqs = all('req').filter(r => r.to === ME);
    const due = all('chore').filter(c => left(c.next) <= 0).sort(choreOrder);
    const mineC = due.filter(c => c.owner === ME), usC = due.filter(c => c.owner === 'us'), hisC = due.filter(c => c.owner === other(ME)), freeC = due.filter(c => c.owner !== ME && c.owner !== 'us' && c.owner !== other(ME));
    const doneToday = all('hist').filter(h => h.type === 'chore' && h.day === t0).length;
    const total = doneToday + due.length, p = total ? doneToday / total : 0;
    const low = all('supply').filter(s => supLeft(s) <= 3);
    const bills = all('bill').map(b => Object.assign(b, { _l: left(billDate(b)) })).sort((a, b) => a._l - b._l);
    const myCards = all('card').filter(c => c.owner === ME), stamps = myCards.reduce((a, c) => a + (c.stamps || []).length, 0);
    let h = '';
    if (!JOINED && HOME) h += '<div class="invite">' + chip('users', CAT.us) + '<div class="t"><b>等 ' + esc(NAME.b) + ' 加入</b><span>' + (ONLINE ? '配對碼 ' + esc(HOME.code) : '示範模式，資料只存在這支手機') + '</span></div>' + (ONLINE ? '<button class="btn sm soft" data-act="invite">分享</button>' : '') + '</div>';
    const live = all('note').filter(noteOn).sort(byNewest);
    const tp = plans(t0).filter(p => !p.ok), tm = plans(addD(t0, 1)), nowM = new Date().getHours() * 60 + new Date().getMinutes(), np = tp.find(p => p.s + p.d > nowM) || tp[0];
    // 等你處理: everything that needs your tap, in one list — stamp asks, redeem asks, travel-fund deposits, shared tickets the other wants to use
    const todo = [...reqs.map(reqBox).filter(Boolean), ...depTodo(), ...agreeTodo()];
    h += quickHtml();
    if (todo.length) h += '<h2 id="confirm" class="first"><span class="hd">等你處理<small class="cnt2">' + todo.length + '</small></span>' + (stampReqs().length > 1 ? '<button class="btn sm soft" data-act="stamp-all">' + svg('star') + '一次蓋完</button>' : '') + '</h2><div class="list">' + todo.join('') + '</div>';
    /* hero: the one block that says how today stands — chores left, what is next, and anything waiting on you */
    const headline = due.length ? '還有 <b>' + due.length + '</b> 件家事' : total ? '今天的家事都做完了' : '今天沒有排家事';
    const sub = due.length ? [mineC.length ? '你負責 ' + mineC.length + ' 件' : '', usC.length ? '一起做 ' + usC.length + ' 件' : '', freeC.length ? freeC.length + ' 件誰有空都能做' : '', hisC.length ? esc(NAME[other(ME)]) + ' 負責 ' + hisC.length + ' 件' : ''].filter(Boolean).join('<br>') : total ? '完成 ' + doneToday + ' 件，好好休息' : '可以排點想做的事';
    const flags = [low.length ? ['supply', 'box', CAT.supply, '快用完', low.length] : null, bills[0] && bills[0]._l <= 3 ? ['bill', 'card', CAT.bill, esc(bills[0].t) + (bills[0]._l <= 0 ? ' 今天繳' : ' ' + bills[0]._l + ' 天後'), ''] : null].filter(Boolean);
    h += '<section class="hero"><button class="hero-a" data-act="go-chores"><span class="hero-x"><span class="hero-h">' + headline + '</span>' + '' + '</span></span><span class="ring">' + ringSvg(p) + (total ? '<b>' + Math.round(p * 100) + '%</b>' : '<b class="rest">休息日</b>') + '</span></button>' +
      '<button class="hero-p" data-act="go-plan"><span class="pc-h">' + chip('cal', CAT.plan) + '<b>今天行程</b><em>' + (tp.length ? tp.length + ' 項' : '') + '</em><i>' + (tp.length ? '看全部' : '排行程') + svg('chev') + '</i></span>' + (tp.length ? '<span class="pc-l">' + tp.slice(0, 3).map(p => '<span class="' + (p === np ? 'nx' : '') + '"><u>' + pad(Math.floor(p.s / 60)) + ':' + pad(p.s % 60) + '</u><b>' + esc(p.t) + '</b></span>').join('') + '</span>' : '<span class="pc-e">' + (plans(t0).length ? '今天的行程都完成了' : '') + '</span>') + (tm.length ? '<span class="pc-tm"><u>明天</u><b>' + esc(tm.slice(0, 2).map(p => hm(p.s) + ' ' + p.t).join('　')) + (tm.length > 2 ? '　+' + (tm.length - 2) : '') + '</b></span>' : '') + '</button>' +
      (flags.length ? '<div class="hero-f">' + flags.map(f => '<button ' + (f[0] === 'tk' ? 'data-act="tk-all"' : f[0] === 'shop' ? 'data-act="shop-open"' : f[0] === 'wk' ? 'data-act="week-log"' : 'data-go="' + f[0] + '"') + ' style="--c:' + f[2] + '">' + svg(f[1]) + '<span>' + f[3] + '</span>' + (f[4] !== '' ? '<b>' + f[4] + '</b>' : '') + '</button>').join('') + '</div>' : '') + '</section>';
    // Home shows only notes still up, plus 貼一張; the full history lives on 我們 (全部 goes there)
    const showN = [...live.filter(n => n.to === ME), ...live.filter(n => n.from === ME)];
    h += '<h2><span class="hd">便利貼</span><span class="h2b">' + (all('note').length ? '<button class="btn sm ghost" data-tab="us">全部</button>' : '') + '<button class="btn sm soft" data-act="new-note">' + svg('plus') + '貼一張</button></span></h2>' +
      (showN.length ? '<div class="stickies row1">' + showN.map(n => sticky(n)).join('') + '</div>' : '<div class="empty sm tapable" data-act="new-note">' + empty('note', CAT.note) + '現在沒有貼著的便利貼，點一下貼一張</div>');
    const myDo = [...mineC, ...usC, ...freeC].sort(choreOrder);
    h += '<h2 class="tapable" data-act="go-chores"><span class="hd">今天要做</span>' + (myDo.length ? '<small>' + myDo.length + '</small>' : '') + '</h2><div class="list">' + (myDo.map(choreRow).join('') || '<div class="empty sm">' + empty('check', 'var(--ok)') + '今天的都做完了</div>') + '</div>';
    if (hisC.length) h += '<button class="tally his' + (hisOpen ? ' open' : '') + '" data-act="his-open">' + avHtml(other(ME), 'xs') + '<span style="flex:1">' + esc(NAME[other(ME)]) + ' 今天還有 ' + hisC.length + ' 件</span>' + svg('chev') + '</button>' + (hisOpen ? '<div class="list hisl">' + hisC.map(choreRow).join('') + '</div>' : '');
    // weekly numbers live on 我們 (本週分工) and 集點; home stays about today
    return h;
  },
  home() {
    let h = '<div class="seg">' + [['chore', '家事', 'house'], ['supply', '補貨', 'box'], ['bill', '帳單', 'card']].map(([k, v, i]) => '<button class="' + (homeSeg === k ? 'on' : '') + '" data-act="seg" data-k="' + k + '">' + svg(i) + v + '</button>').join('') + '</div>';
    if (homeSeg === 'chore') {
      
      if (nxStale().length) h += '<button class="tally nxl" data-act="nx-fix">' + svg('clock') + '<span style="flex:1">' + nxStale().length + ' 件長週期家事排在今天，最近做過就改日期</span>' + svg('chev') + '</button>';
      // 'Brian 做了家事' banner removed: long-press a chore to say who did it, and finishing asks for a stamp anyway
      h += choreTools() + '<div id="chList">' + choreList() + '</div><div class="btns"><button class="btn add" style="flex:1" data-act="new-item" data-k="chore">' + svg('plus') + '新增家事</button></div>' + '';
    } else if (homeSeg === 'supply') {
      const lowS = all('supply').filter(x => supLeft(x) <= 3);
      { const sp = shopPlan(); if (sp) h += '<button class="tally shopb" data-act="shop-open">' + svg('cart') + '<span style="flex:1">採買清單 · ' + shopItems(sp).length + ' 樣 · ' + dayLabel(sp.day) + '</span>' + svg('chev') + '</button>'; }
      if (lowS.length) h += '<button class="tally shopb" data-act="shop-low">' + svg('cal') + '<span style="flex:1">把快用完的 ' + lowS.length + ' 樣加進週日採買</span>' + svg('chev') + '</button>';
      h += listView('supply', supplyRow, '<div class="empty">' + empty('box', CAT.supply) + '還沒有補貨項目</div>') + '<div class="btns"><button class="btn add" style="flex:1" data-act="new-item" data-k="supply">' + svg('plus') + '新增補貨項目</button></div>' + packBtn('supply') + '<p class="hint">補過幾次後，天數會自動調整</p>';
    } else {
      h += listView('bill', billRow, '<div class="empty tapable" data-act="new-item" data-k="bill">' + empty('card', CAT.bill) + '還沒有固定支出，點一下新增</div>') + '<div class="btns"><button class="btn add" style="flex:1" data-act="new-item" data-k="bill">' + svg('plus') + '新增固定支出</button></div>';
    }
    // gesture hint sits above the list (until the first swipe), not after it
    const gest = ''; // how-to-swipe now lives in a bubble on the first row (coach), not above the list
    const at = h.search(/<div id="chList">|<section class="grp|<div class="list">/);
    return at < 0 ? h + gest : h.slice(0, at) + gest + h.slice(at);
  },
  cards() {
    const label = o => (o === 'us' ? '<span class="duo">' + avHtml(ME, 'xs') + avHtml(other(ME), 'xs') + '</span>我們一起' : avHtml(o, 'xs') + (o === ME ? '我的' : esc(NAME[o]) + ' 的'));
    let h = '';
    const reqs = all('req'), rank = c => (c.owner === ME ? 0 : c.owner === 'us' ? 1 : 2);
    const allCards = all('card'), cnt = o => allCards.filter(c => c.owner === o).reduce((a, c) => a + (c.stamps || []).length, 0);
    const duo = '<span class="duo">' + avHtml(ME, 'xs') + avHtml(other(ME), 'xs') + '</span>';
    const nCards = o => allCards.filter(c => c.owner === o).length, F2 = [['all', '全部', allCards.length], [ME, '我', nCards(ME)], [other(ME), NAME[other(ME)], nCards(other(ME))], ['us', '一起', nCards('us')]];
    const myAsk = reqs.filter(r => r.from === ME && r.type === 'stamp').sort(byDay);
    if (myAsk.length) h += '<h2 class="first"><span class="hd">' + chip('clock', CAT.stamp) + '等 ' + esc(NAME[other(ME)]) + ' 蓋章<small class="cnt2">' + myAsk.length + '</small></span><small>共 ' + uSum(myAsk.map(reqU)) + '</small></h2><div class="list">' + myAsk.map(r => '<div class="row ask" data-act="ask-info" data-lp="askd:' + r.id + '" data-id="' + r.id + '">' + chip(look(r.text, 'star', '')[0], CAT.stamp) + '<div class="t"><b>' + esc(r.text) + '</b><span class="meta2"><i class="stn' + (reqU(r) < 12 ? ' pt' : '') + '">' + svg('star') + frac(reqU(r)) + '</i><i>' + ago(r.day || T0()) + '</i></span></div><div class="end"><button class="btn sm ghost" data-act="ask-undo" data-id="' + r.id + '">收回</button></div></div>').join('') + '</div>';
    // the page is already called 集點, so no second 集點卡 header; the add button sits under the cards like 新增家事 does
    if (cardF === null) cardF = ME;
    { const lv = tkLive(), tot = all('enjoy').length, plv = all('enjoy').filter(t => (t.who === other(ME) || t.who === 'us') && tkState(t) === 'ok').length; h += '<button class="tkbar' + (lv ? ' has' : '') + '" data-act="tk-all">' + chip('ticket', CAT.stamp) + '<span class="t"><b>票券夾</b><small>' + (lv && plv ? '我 ' + lv + ' 張 · ' + esc(NAME[other(ME)]) + ' ' + plv + ' 張' : lv ? '有 ' + lv + ' 張可以用' : plv ? esc(NAME[other(ME)]) + ' 有 ' + plv + ' 張可以用' : tot ? '目前沒有可以用的票券' : '集滿章兌換後，票券會收在這裡') + '</small></span>' + (lv ? '<i class="tkbar-n">' + lv + '</i>' : '') + svg('chev') + '</button>'; }
    h += '<div class="seg cseg">' + F2.map(([k2, l, n]) => '<button class="' + (cardF === k2 ? 'on' : '') + '" data-act="cardf" data-k="' + k2 + '">' + esc(l) + ' <small>' + n + '</small></button>').join('') + '</div>';
    const KORD = ['感謝卡', '家事幫手卡', '就愛卡'], kr = c => { const i = KORD.indexOf(c.t); return i < 0 ? 9 : i; };
    const cards = allCards.filter(c => cardF === 'all' || c.owner === cardF).sort((a, b) => kr(a) - kr(b) || rank(a) - rank(b));
    if (allCards.length && !cards.length) h += '<div class="empty">' + empty('star', CAT.stamp) + '這個分類還沒有卡片</div>';
    if (!allCards.length) h += '<div class="empty">' + empty('star', CAT.stamp) + '還沒有集點卡，按「新增卡片」建立第一張</div>';
    h += cards.map(c => {
      const st = c.stamps || [], n = st.length, tiers = c.tiers || [], max = tiers.length ? tiers[tiers.length - 1].n : 10, shown = Math.min(Math.max(10, Math.ceil((n + 1) / 5) * 5), Math.max(max, n));
      const tierAt = new Set(tiers.map(t => t.n));
      let g = ''; for (let i = 1; i <= shown; i++) { const on = i <= n, gift = tierAt.has(i), s = st[i - 1], nx = i === n + 1; g += (nx && c.owner === ME && thxCard(c) ? '<button class="slot wait' + (gift ? ' gift' : '') + '" data-act="slot" data-id="' + c.id + '" aria-label="等對方送">' + (gift ? svg('gift') : i) + '</button>' : nx ? '<button class="slot next' + (gift ? ' gift' : '') + (potMax(c) ? ' part' : '') + '"' + (potMax(c) ? ' style="--fp:' + (potMax(c) / 12).toFixed(3) + '"' : '') + ' data-act="slot" data-id="' + c.id + '" aria-label="' + (c.owner === ME && !c.self ? '請對方蓋章' : '蓋一枚章') + '">' + '<svg class="plus" viewBox="0 0 24 24"><path d="M12 6v12M6 12h12"/></svg>' + '</button>' : (on ? '<button class="slot on' + (gift ? ' gift' : '') + (s && s.src ? ' mix' : '') + '" data-act="stamp-info" data-lp="stamp:' + c.id + '#' + (i - 1) + '" data-id="' + c.id + '" data-i="' + (i - 1) + '" aria-label="第 ' + i + ' 枚章">' + (gift ? svg('gift') : svg('star')) + '</button>' : '<button class="slot' + (gift ? ' gift' : '') + '" data-act="nope" data-id="' + c.id + '" data-k="' + esc(gift ? '第 ' + i + ' 枚可以換「' + (tiers.find(t => t.n === i) || {}).r + '」，還差 ' + (i - n) + ' 枚' : '還沒集到第 ' + i + ' 枚，先蓋閃爍的那一格') + '">' + (gift ? svg('gift') : i) + '</button>')); }
      const pend = reqs.some(r => r.type === 'redeem' && r.card === c.id);
      return '<div class="sc" data-card="' + c.id + '" style="--c:' + c.c + '"><div class="head" data-open="card:' + c.id + '" data-lp="card:' + c.id + '">' + chip(cardIc(c), c.c) + '<div style="flex:1;min-width:0"><h3>' + esc(c.t) + '</h3><span class="owner">' + label(c.owner) + '' + '</span></div><div class="cnt">' + n + '<small> / ' + max + '</small></div></div>' + (c.rule || +c.fund ? '<div class="cdef" data-open="card:' + c.id + '">' + (c.rule ? '<p>' + esc(c.rule) + '</p>' : '') + (+c.fund || c.daily ? '<div class="cdef-tags">' + (+c.fund ? '<span>' + svg('card') + '每枚各存 $' + Number(c.fund).toLocaleString() + '</span>' : '') + (c.daily ? '<span>' + svg('clock') + '一天最多 ' + c.daily + ' 枚</span>' : '') + '</div>' : '') + '</div>' : '') + (potList(c).length ? '<p class="rule part" data-act="pot-info" data-id="' + c.id + '">' + svg('star') + esc(potTxt(c)) + '</p>' : '') + '<div class="grid">' + g + '</div><div class="tiers">' + tiers.map((t, i) => { const can = !t.got && n >= t.n && (c.owner === ME || c.owner === 'us') && !pend, gap = t.n - n, nx = tiers.find(x => x.n > n) === t, prev = tiers.filter(x => x.n < t.n).reduce((a, x) => Math.max(a, x.n), 0), pct = nx ? Math.max(4, Math.round((n - prev) / (t.n - prev) * 100)) : 0;
        const meta = [t.how || '', 'NT$ ' + (t.val ? Number(t.val).toLocaleString() : '心意無價')].filter(Boolean).map(esc).join(' · ');
        const end = can ? '<button class="btn sm" data-act="redeem" data-id="' + c.id + '" data-i="' + i + '">兌換</button>' : pend && n >= t.n ? '<span class="tw-st">等核准</span>' : '<span class="tw-n"><b>' + t.n + '</b>枚</span>';
        const why = can ? '' : pend && n >= t.n ? '已經送出申請，等 ' + NAME[other(ME)] + ' 核准' : n >= t.n ? '這是 ' + NAME[c.owner] + ' 的卡，集滿由 ' + NAME[c.owner] + ' 兌換' : '還差 ' + gap + ' 枚才能換「' + t.r + '」';
        return '<div class="tw' + (can ? ' ready' : ' locked') + (nx ? ' tw-next' : '') + '"' + (why ? ' data-act="nope" data-id="' + c.id + '" data-k="' + esc(why) + '"' : '') + '><span class="tw-ic">' + svg(tkIc(t)) + '</span><span class="tw-t"><b>' + esc(t.r) + '</b><small>' + (nx ? '還差 ' + gap + ' 枚' : esc(t.how || (t.val ? 'NT$ ' + Number(t.val).toLocaleString() : '心意無價'))) + '</small>' + (nx ? '<i class="tw-bar"><em style="width:' + pct + '%"></em></i>' : '') + '</span>' + end + '</div>'; }).join('') + '</div></div>';
    }).join('');
    h += '<div class="btns"><button class="btn add" style="flex:1" data-act="edit-card">' + svg('plus') + '新增集點卡</button></div>';
    return h;
  },
  us() {
    const from = addD(T0(), -6), wk = all('hist').filter(x => x.type === 'chore' && x.day >= from);
    const cd = wk.filter(x => x.who === 'd').length, cb = wk.filter(x => x.who === 'b').length, mx = Math.max(cd, cb, 1);
    let h = ''; const wkH = '<h2 class="tapable" data-act="week-log"><span class="hd">' + chip('house', CAT.chore) + '本週分工</span><small>7 天</small></h2><div class="panel tapable" data-act="week-log"><div class="bars">' + [['d', cd, PCOL.d], ['b', cb, PCOL.b]].map(([u, n, c]) => '<div class="bar" data-act="week-log" data-k="' + u + '"><span>' + avHtml(u, 'xs') + esc(NAME[u]) + '</span><div class="tr"><i style="width:' + Math.round(n / mx * 100) + '%;background:' + c + '"></i></div><b>' + n + ' 件</b></div>').join('') + '</div><div class="cap">' + (cd === cb ? (cd ? '這週剛好一樣多' : '這週還沒有紀錄') : ((cd > cb ? 'd' : 'b') === ME ? '你這週多做了 ' + Math.abs(cd - cb) + ' 件，辛苦了' : esc(NAME[other(ME)]) + ' 這週多做了 ' + Math.abs(cd - cb) + ' 件，記得說聲謝謝')) + '</div></div>';
    const everyN = all('note').sort(byNewest), gotN = everyN.filter(n => n.to === ME), outN = everyN.filter(n => n.from === ME), allN = noteBox === 'in' ? gotN : outN, liveN = allN.filter(noteOn), offN = allN.filter(n => !noteOn(n)), notes = [...liveN, ...offN].slice(0, 4);
    h += '<h2 class="first"><span class="hd">' + chip('note', CAT.note) + '便利貼</span><span class="h2b">' + (everyN.length ? '<button class="btn sm ghost" data-act="nbox">全部 ' + everyN.length + '</button>' : '') + '<button class="btn sm soft" data-act="new-note">' + svg('plus') + '貼一張</button></span></h2><div class="seg nseg"><button class="' + (noteBox === 'in' ? 'on' : '') + '" data-act="nbox2" data-k="in">' + esc(NAME[other(ME)]) + ' 貼給我 ' + gotN.length + '</button><button class="' + (noteBox === 'out' ? 'on' : '') + '" data-act="nbox2" data-k="out">我貼給 ' + esc(NAME[other(ME)]) + ' ' + outN.length + '</button></div>' + (notes.length ? (offN.length ? '<p class="hint" style="margin:-6px 0 10px;text-align:left">' + (liveN.length ? '貼著 ' + liveN.length + ' 張 · ' : '') + '已收起 ' + offN.length + ' 張</p>' : '') + '<div class="stickies">' + notes.map(n => sticky(n)).join('') + '</div>' : '<div class="empty">' + empty('note', CAT.note) + (noteBox === 'in' ? '還沒收到便利貼' : '還沒貼過便利貼') + '</div>');
    const mks = all('makeup').sort(byNewest);
    h += '<h2><span class="hd">' + chip('talk', CAT.talk) + '和好紀錄</span><button class="btn sm soft" data-act="new-mk">' + svg('plus') + '新增</button></h2>' + (mks.length ? '' : '<div class="empty tapable" data-act="new-mk">' + empty('heart', CAT.talk) + '希望這裡一直空空的</div>');
    h += mks.map(m => {
      const mine = m[ME], his = m[other(ME)];
      const stt = m.done ? '<span class="pill" style="--c:var(--ok)">和好了</span>' : !mine ? '<span class="pill" style="--c:var(--coral)">等你寫</span>' : !his ? '<span class="pill" style="--c:var(--amber)">等對方寫</span>' : '<span class="pill">可以一起看</span>';
      let b = '<div class="mk" data-lp="mk:' + m.id + '"><div class="head">' + chip('talk', m.done ? 'var(--lime)' : 'var(--peri)') + '<div style="flex:1;min-width:0"><b>' + esc(m.title) + '</b><div class="sub">' + ago(m.day) + '</div></div>' + stt + '</div>';
      const both = () => '<div class="half">' + ['d', 'b'].map(u => m[u] && (u === ME || mine || m.done) ? '<div><b>' + esc(NAME[u]) + '</b><br>' + esc(m[u].what) + '<br><span class="sub">感受：' + esc(m[u].feel) + '</span></div>' : '<div class="wait"><b>' + esc(NAME[u]) + '</b><br><span class="sub">' + (m[u] ? '寫好了，你寫完就看得到' : u === ME ? '你還沒寫' : '還沒寫，可以之後再補') + '</span></div>').join('') + '</div>';
      const wr = mine ? '' : '<div class="btns"><button class="btn sm soft" data-act="write-mk" data-id="' + m.id + '">' + (m.done ? '補上我的版本' : '寫我的版本') + '</button></div>';
      const fin = '<label for="agree' + m.id + '">我們說好下次這樣做</label><input type="text" id="agree' + m.id + '" placeholder="例如：先講感受，再講事情"><div class="btns"><button class="btn" style="flex:1" data-act="mk-photo" data-id="' + m.id + '">' + svg('photo') + '拍張合照，和好了</button></div><button class="link mkskip" data-act="makeup" data-id="' + m.id + '">先和好，合照之後再補</button>';
      const ph = mkPhoto(m.id);
      if (m.done) b += (ph ? '<figure class="mkp" data-act="view-photo" data-id="' + ph.id + '" data-lp="photo:' + ph.id + '">' + pimg(ph) + '</figure>' : '') + both() + '<div class="agree">說好了：' + esc(m.agree) + '</div>' + wr + (ph ? '' : '<div class="btns"><button class="btn add" data-act="mk-photo" data-id="' + m.id + '">' + svg('photo') + '補一張和好合照</button></div>');
      else b += both() + wr + fin;
      return b + '</div>';
    }).join('');
    const photos = all('photo').sort(byNewest);
    const oldP = photos.filter(p => !p.mk || !one(p.mk));
    if (oldP.length) h += '<p class="hint old">之前的合照</p><div class="photos">' + oldP.map(p => '<figure data-act="view-photo" data-id="' + p.id + '" data-lp="photo:' + p.id + '">' + pimg(p) + '<figcaption>' + esc(p.cap) + '</figcaption></figure>').join('') + '</div>';
    const hist = all('hist').sort(byNewest).slice(0, 5);
    h += wkH; h += '<h2><span class="hd">' + chip('clock', 'var(--mut)') + '最近動態</span><button class="btn sm ghost" data-act="history">全部</button></h2><div class="panel" style="padding:4px 20px">' + (hist.map(histRow).join('') || '<div class="empty" style="background:none">還沒有動態</div>') + '</div>';
    return h;
  }
};
function greet() { const h = new Date().getHours(); return h < 5 ? '夜深了' : h < 11 ? '早安' : h < 14 ? '午安' : h < 18 ? '下午好' : '晚上好'; }
let MKP = null;
/* every list on the chores page: one "group by" and one "sort by", remembered on this phone */
const VIEWS = {
  chore: [['due', '最近要做', 'due', 'due'], ['owner', '誰負責', 'owner', 'due'], ['big', '大掃除', 'due', 'due', c => c.big], ['lv', '難度', 'lv', 'due'], ['freq', '多久一次', 'freq', 'due']],
  supply: [['left', '快用完的', 'left', 'left'], ['cat', '種類', 'cat', 'left']],
  bill: [['due', '快到期的', 'state', 'due'], ['payer', '誰付', 'payer', 'due'], ['amt', '金額高的', 'none', 'amt']]
};
const VIEW = Object.assign({ chore: 'due', supply: 'left', bill: 'due' }, LS.get('view2', null) || {}), FOLD = {};
const curView = k => VIEWS[k].find(v => v[0] === VIEW[k]) || VIEWS[k][0];
// Chores toolbar. Row 1: whose chores, as chips that scroll sideways (an empty group hides unless picked).
// Row 2: how the list is arranged, how many, and a search button that turns the row into a search field.
const chOwn = (c, w) => w === 'all' || (w === 'none' ? c.owner !== ME && c.owner !== 'us' && c.owner !== other(ME) : c.owner === w);
function choreTools() {
  const cs = all('chore'); if (!cs.length) return '';
  if (choreW === null) choreW = 'all';
  const n = w => cs.filter(c => chOwn(c, w)).length;
  const W = [['all', '全部'], ['none', '誰有空'], [ME, '我'], [other(ME), NAME[other(ME)]], ['us', '一起']].filter(([k]) => k === 'all' || k === choreW || n(k));
  return '<div class="chips fchips' + (choreS ? ' dim' : '') + '">' + W.map(([k, l]) => '<button class="' + (choreW === k ? 'on' : '') + '" data-act="chw" data-k="' + esc(k) + '">' + esc(l) + '<small>' + n(k) + '</small></button>').join('') + '</div>' +
    '<div class="vbar chbar" id="chBar">' + choreBar() + '</div>';
}
function choreBar() {
  if (choreS) return '<label class="csearch">' + svg('search') + '<input type="search" id="chq" enterkeyhint="search" autocomplete="off" placeholder="找全部的家事" aria-label="找家事" value="' + esc(choreQ) + '"></label><button class="cq-cancel" data-act="chq-x" onpointerdown="event.preventDefault()">取消</button>';
  const v = curView('chore');
  return '<button class="vsel" data-act="vw-menu" data-k="chore">' + svg('tune') + '<span>' + esc(v[1]) + '</span>' + svg('chev') + '</button><span class="chbar-r"><button class="cq-btn" data-act="chq-open" aria-label="找家事">' + svg('search') + '</button></span>';
}
// While searching, every chore is searched whoever does it; otherwise the chip filter applies.
function chorePick() {
  const q = choreQ.trim().toLowerCase(), w = choreW || 'all';
  return choreS && q ? c => String(c.t).toLowerCase().includes(q) : choreS ? null : w === 'all' ? null : c => chOwn(c, w);
}
function choreList() {
  const q = choreQ.trim(), pick = chorePick(), v = curView('chore'), k = all('chore').filter(c => (!v[4] || v[4](c)) && (!pick || pick(c))).length;
  setTimeout(() => { const e = $('chN'); if (e) e.textContent = k + ' 項'; }, 0);
  return listView('chore', choreRow, '<div class="empty">' + empty('house', CAT.chore) + '還沒有家事</div>', pick, choreS && q ? '找不到「' + esc(q) + '」' : null, true);
}
function chqRefresh() { const l = $('chList'); if (l) l.innerHTML = choreList(); }
document.addEventListener('input', e => { if (e.target && e.target.id === 'chq') { choreQ = e.target.value; chqRefresh(); } });
document.addEventListener('keydown', e => { if (e.target && e.target.id === 'chq' && e.key === 'Enter') e.target.blur(); });
const whoG = o => o === ME ? [0, '我的'] : o === other(ME) ? [1, NAME[other(ME)] + ' 的'] : o === 'us' ? [2, '一起'] : [3, '誰有空'];
const VGRP = {
  chore: { owner: c => whoG(c.owner), lv: c => { const l = +c.lv || 1; return [3 - l, LV[l - 1][1]]; }, freq: c => c.f.type === 'daily' ? [0, '每天'] : c.f.type === 'once' ? [4, '單次'] : c.f.type === 'weekly' || (c.f.type === 'interval' && c.f.n <= 7) ? [1, '每週內'] : c.f.type === 'interval' && c.f.n <= 31 ? [2, '每月內'] : [3, '久久一次'], due: c => { const d = left(c.next); return d < 0 ? [0, '過期了'] : d === 0 ? [1, '今天'] : d <= 7 ? [2, '這週內'] : [3, '之後']; } },
  supply: { cat: x => { const i = SGRP.findIndex(g => g[0] === x.g); return [i < 0 ? 99 : i, x.g || '其他']; }, left: x => { const l = supLeft(x); return l <= 0 ? [0, '該換了'] : l <= 7 ? [1, '7 天內'] : l <= 30 ? [2, '一個月內'] : [3, '還很久']; } },
  bill: { payer: b => whoG(b.payer), state: b => b.paidMonth === ym(T0()) ? [1, '已繳'] : [0, '還沒繳'] }
};
const byDay = (a, b) => String(b.day || '').localeCompare(String(a.day || ''));
const byName = (a, b) => String(a.t).localeCompare(String(b.t), 'zh-Hant');
/* one ordering for chores everywhere: by date, then the same area of the home together, then the same stamp value,
   then steps of one flow in order (洗 → 晾/曬 → 收), then name. So 洗衣服 and 晾衣服 due the same day sit side by side. */
const FLOW = [/洗衣/, /晾衣|曬衣/, /收衣|摺衣|折衣/];
const flowI = t => { const i = FLOW.findIndex(re => re.test(t)); return i < 0 ? 9 : i; };
const catI = t => { try { return CH_CAT.findIndex(([, re]) => re.test(t)); } catch (_) { return 9; } };
const choreOrder = (a, b) => (String(a.next || '9') < String(b.next || '9') ? -1 : String(a.next || '9') > String(b.next || '9') ? 1 : 0) || catI(a.t) - catI(b.t) || chV(b) - chV(a) || flowI(a.t) - flowI(b.t) || byName(a, b);
const VSORT = {
  chore: { due: choreOrder, name: byName, lv: (a, b) => (+b.lv || 1) - (+a.lv || 1) || choreOrder(a, b), st: (a, b) => chSt(b) - chSt(a) || choreOrder(a, b) },
  supply: { left: (a, b) => supLeft(a) / a.every - supLeft(b) / b.every, name: byName, every: (a, b) => a.every - b.every || byName(a, b) },
  bill: { due: (a, b) => left(billDate(a)) - left(billDate(b)), amt: (a, b) => (+b.amt || 0) - (+a.amt || 0), name: byName }
};
function listView(kind, rowFn, emptyHtml, pick, none, bare) {
  const v = curView(kind), src = all(kind), items = (v[4] ? src.filter(v[4]) : src).filter(pick || (() => true)).sort(VSORT[kind][v[3]]);
  let h = bare ? '' : '<div class="vbar"><button class="vsel" data-act="vw-menu" data-k="' + kind + '">' + svg('tune') + '<span>' + esc(v[1]) + '</span>' + svg('chev') + '</button></div>';
  if (!src.length) return h + '<div class="list">' + emptyHtml + '</div>';
  if (!items.length) return h + '<div class="list"><div class="empty sm">' + empty('check', 'var(--ok)') + (none || '這裡目前沒有項目') + '</div></div>';
  const gf = VGRP[kind][v[2]]; if (!gf) return h + '<div class="list">' + items.map(rowFn).join('') + '</div>';
  const G = new Map(); items.forEach(it => { const [o, l] = gf(it); if (!G.has(l)) G.set(l, { o, l, a: [] }); G.get(l).a.push(it); });
  return h + [...G.values()].sort((a, b) => a.o - b.o).map(g => { const key = kind + ':' + v[2] + ':' + g.l, off = !!FOLD[key]; return '<section class="grp' + (off ? ' off' : '') + '"><button class="gh" data-act="fold" data-k="' + esc(key) + '" aria-expanded="' + !off + '"><b>' + esc(g.l) + '</b><small>' + g.a.length + '</small>' + svg('chev') + '</button>' + (off ? '' : '<div class="list">' + g.a.map(rowFn).join('') + '</div>') + '</section>'; }).join('');
}
const nxStale = () => all('chore').filter(c => !c.last && left(c.next) <= 0 && ((c.f.type === 'interval' && c.f.n >= 7) || c.f.type === 'monthly')).sort(byName);
const stampReqs = () => all('req').filter(r => r.to === ME && r.type === 'stamp' && one(r.card)).sort(byDay);
const reqN = r => Math.max(1, Math.min(5, +r.n || 1));
const reqU = r => r.u != null ? Math.max(1, +r.u || 0) : 12 * reqN(r);
/* add twelfths of a stamp to a card: whole stamps land, the rest waits on the card as part of the next one */
/* each kind of part (1/3, 1/2, ...) fills its own pot: three 1/3 chores make one stamp, two 1/2 chores make another, and they never mix.
   A stamp made from a pot keeps the list of chores that filled it (st.src), so it can be shown later. */
const denOf = r => 12 / gcd(r, 12);
function potsOf(c) {
  const P = {}; Object.entries(c.pots || {}).forEach(([d, p]) => { if (p && +p.u > 0) P[d] = { u: +p.u, items: [...(p.items || [])] }; });
  if (+c.part > 0) { const d = denOf(+c.part); P[d] = P[d] || { u: 0, items: [] }; P[d].u += +c.part; P[d].items.unshift({ t: '之前累積的', u: +c.part, day: '' }); }
  return P;
}
function addU(c, u, why, by, auto, src0, day) {
  day = day || T0();
  const add = [], mk = (w, src = src0) => { const st = { id: uuid(), by: by || ME, why: w, day }; if (auto) st.auto = true; if (src) st.src = src; add.push(st); };
  for (let i = 0; i < Math.floor(u / 12); i++) mk(why);
  const r = u % 12, P = potsOf(c);
  if (r) {
    const d = denOf(r), pot = P[d] = P[d] || { u: 0, items: [] };
    pot.u += r; pot.items.push({ t: why, u: r, day });
    while (pot.u >= 12) {
      const taken = []; let got = 0;
      while (got < 12 && pot.items.length) { const it = pot.items.shift(), need = 12 - got; if (it.u <= need) { taken.push(it); got += it.u; } else { taken.push(Object.assign({}, it, { u: need })); pot.items.unshift(Object.assign({}, it, { u: it.u - need })); got = 12; } }
      pot.u -= 12; mk(taken.length + ' 件 1/' + d + ' 家事湊滿 1 枚', taken);
    }
    if (!pot.u) delete P[d];
  }
  c.pots = P; c.part = 0; c.stamps = [...(c.stamps || []), ...add]; return add;
}
const potList = c => Object.entries(potsOf(c)).sort((a, b) => b[0] - a[0]).map(([d, p]) => { const k = Math.round(p.u / (12 / d)); return { d: +d, k, left: d - k, u: p.u, items: p.items }; });
const potTxt = (c, short) => potList(c).map(p => '1/' + p.d + (short ? ' 有 ' + p.k + ' 件' : ' 的家事已有 ' + p.k + ' 件，再 ' + p.left + ' 件滿一枚')).join(short ? ' · ' : '；');
const potMax = c => potList(c).reduce((a, p) => Math.max(a, p.u), 0);
/* totals of several asks without adding unlike parts: "4 枚 · 1/3 ×4 · 1/2 ×1" */
function uSum(us) {
  let w = 0; const cnt = {};
  us.forEach(u => { w += Math.floor(u / 12); const r = u % 12; if (r) { const d = denOf(r); cnt[d] = (cnt[d] || 0) + r / (12 / d); } });
  return [w ? w + ' 枚' : '', ...Object.keys(cnt).sort((a, b) => b - a).map(d => '1/' + d + ' ×' + cnt[d])].filter(Boolean).join(' · ') || '0 枚';
}
const packMiss = k => { const have = new Set(all(k).map(x => x.t)); return (k === 'chore' ? TPL_C : TPL_S).filter(t => !have.has(t[0])); };
const packBtn = k => packMiss(k).length ? '<button class="link pack" data-act="pack" data-k="' + k + '">從常用清單一次加入（還有 ' + packMiss(k).length + ' 項）</button>' : '';
const mkPhoto = id => all('photo').filter(p => p.mk === id).sort(byNewest)[0];
const pimg = p => p.src ? '<img src="' + esc(p.src) + '" alt="">' : '<img data-path="' + esc(p.path) + '" alt="">';
const TABS = ['today', 'home', 'cards', 'us'], TITLE = { today: '今天', home: '家務', cards: '集點', us: '我們' };
let lastTab = 'today';
function render() {
  if (!HOME) return;
  shopFollow();
  const a = document.activeElement;
  if (a && main.contains(a) && /INPUT|TEXTAREA/.test(a.tagName)) { a.addEventListener('blur', soon, { once: true }); return; }
  const d = new Date();
  $('title').textContent = tab === 'today' ? greet() + '，' + NAME[ME] : TITLE[tab]; $('title').classList.toggle('greet', tab === 'today');
  $('date').textContent = (settings().homeName ? settings().homeName + ' · ' : '') + (d.getMonth() + 1) + '月' + d.getDate() + '日 週' + WD[d.getDay()];
  $('who').innerHTML = avHtml(ME) + avHtml(other(ME)) + svg('tune'); if ($('mtitle')) { $('mtitle').textContent = tab === 'today' ? '今天' : TITLE[tab]; $('mwho').innerHTML = avHtml(ME, 'xs') + avHtml(other(ME), 'xs'); }
  const y = scrollY, pst = $('pwrap') ? $('pwrap').scrollTop : null;
  main.innerHTML = PAGES[tab]();
  if ($('pwrap')) $('pwrap').scrollTop = pst != null ? pst : planTop();
  if (tab !== lastTab) { main.classList.remove('enter-r', 'enter-l'); void main.offsetWidth; main.classList.add(TABS.indexOf(tab) > TABS.indexOf(lastTab) ? 'enter-r' : 'enter-l'); lastTab = tab; dock(true); document.documentElement.classList.remove('fs'); scrollTo(0, 0); } else scrollTo(0, y);
  fitMode();
  requestAnimationFrame(navSlide);
  document.querySelectorAll('nav [data-tab]').forEach(b => { b.classList.toggle('on', b.dataset.tab === tab); const n = b.dataset.tab === 'today' && tab !== 'today' ? all('req').filter(r => r.to === ME).length + depTodo().length + agreeTodo().length : 0; const dd = b.querySelector('.dot'); if (dd) dd.remove(); if (n) b.insertAdjacentHTML('beforeend', '<span class="dot">' + n + '</span>'); });
  if (tab === 'us') fillPhotos();
  if ($('sheet').classList.contains('on') && $('shb') && $('shb').querySelector('.duesh')) { const st = $('shb').scrollTop; A['due-list'](); $('shb').scrollTop = st; }
  checkEnjoy(); motion();
  coach();
}
/* Until someone has swiped once, the first swipeable row carries a small speech bubble saying how to use it,
   and on the first view of each session the row slides right then left to show what is underneath. */
let coachPlayed = false;
function coach() {
  const old = document.getElementById('coach'), w = !LS.get('swiped', 0) && main.querySelector('.swipe'), r = w && w.querySelector('.row');
  if (!r) { if (old) old.remove(); return; }
  const k = r.dataset.kind, done = k === 'supply' ? '補好了' : k === 'bill' ? '繳好了' : k === 'claim' ? '我來做' : '完成';
  const html = '<div class="co-demo" aria-hidden="true"><i class="co-l">' + svg('chev') + '</i><span class="co-row"><em></em><em></em></span><i class="co-r">' + svg('chev') + '</i></div><div class="co-t"><b>右滑' + done + '・左滑更多</b><span>長按可以開選單</span></div><button class="co-x" data-act="coach-x">知道了</button>';
  if (old) { old.querySelector('.co-t b').textContent = '右滑' + done + '・左滑更多'; }
  else { const c = document.createElement('div'); c.id = 'coach'; c.className = 'coach'; c.setAttribute('role', 'note'); c.innerHTML = html; document.body.appendChild(c); }
  if (!coachPlayed) { coachPlayed = true; setTimeout(() => { if (r.isConnected) { r.classList.remove('nudge'); void r.offsetWidth; r.classList.add('nudge'); } }, 700); }
}
/* small motion touches after each paint: the selected pill of a segmented control glides to its new place, the progress ring sweeps from its old value, a changed count ticks over */
const SEGP = new Map(), CALM = matchMedia('(prefers-reduced-motion: reduce)');
let ringPrev = null, heroPrev = null;
/* the pill stretches towards where it is going: the leading edge runs ahead, the trailing edge catches up */
function glide(i, a, b) {
  if (CALM.matches || !i.animate || (a.x === b.x && a.w === b.w)) return;
  const fw = b.x > a.x, l = fw ? a.x + (b.x - a.x) * .45 : b.x, r = fw ? b.x + b.w : a.x + a.w + (b.x + b.w - a.x - a.w) * .45, T = (x, y) => 'translate(' + x + 'px,' + y + 'px)';
  i.getAnimations().forEach(x => x.cancel());
  i.animate([{ transform: T(a.x, b.y), width: a.w + 'px', easing: 'cubic-bezier(.3,0,.2,1)' }, { transform: T(l, b.y), width: (r - l) + 'px', offset: .4, easing: 'cubic-bezier(.3,1.2,.45,1)' }, { transform: T(b.x, b.y), width: b.w + 'px' }], { duration: 420 });
}
function navSlide() {
  const n = $('nav'), on = n && n.querySelector('button.on'); if (!n) return; let i = n.querySelector('.nav-i');
  if (!on || !n.offsetWidth) { if (i) i.remove(); n.classList.remove('np'); return; }
  const fresh = !i; if (fresh) { i = document.createElement('i'); i.className = 'nav-i'; n.prepend(i); n.classList.add('np'); }
  const to = { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight }, a = i._p;
  i.style.transform = 'translate(' + to.x + 'px,' + to.y + 'px)'; i.style.width = to.w + 'px'; i.style.height = to.h + 'px';
  if (a && a.y === to.y) glide(i, a, to); i._p = to;
}
function slide(root) {
  (root || document).querySelectorAll('.seg').forEach(g => {
    const on = g.querySelector('button.on'); let i = g.querySelector(':scope > .seg-i');
    if (!on || !g.offsetWidth) { if (i) i.remove(); g.classList.remove('sl'); return; }
    const first = g.querySelector('button'), key = (g.id || (first && first.dataset.act) || '') + ':' + g.querySelectorAll('button').length + (g.closest('#sheet') ? ':s' : ''), fresh = !i;
    if (fresh) { g.classList.remove('sl'); const cs = getComputedStyle(on); i = document.createElement('i'); i.className = 'seg-i'; i.style.background = cs.backgroundColor; i.style.borderRadius = cs.borderRadius; i.style.boxShadow = cs.boxShadow; g.prepend(i); g.classList.add('sl'); }
    const to = { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight }, from = fresh && !g.closest('#sheet') ? SEGP.get(key) : null;
    const put = (r, anim) => { i.style.transition = anim ? '' : 'none'; i.style.transform = 'translate(' + r.x + 'px,' + r.y + 'px)'; i.style.width = r.w + 'px'; i.style.height = r.h + 'px'; };
    const a = fresh ? from : i._p; put(to, false); if (a && a.y === to.y && a.h === to.h) glide(i, a, to); i._p = to;
    SEGP.set(key, to);
  });
}
function motion() {
  slide(main);
  const c = main.querySelector('.hero .ring circle + circle'), cur = c ? c.getAttribute('stroke-dasharray') : null;
  if (c && !CALM.matches && cur !== ringPrev) { const C = cur.split(' ')[1]; c.style.strokeDasharray = ringPrev || '0 ' + C; void c.getBoundingClientRect(); c.style.transition = 'stroke-dasharray .8s cubic-bezier(.3,1,.4,1)'; c.style.strokeDasharray = cur; }
  if (tab === 'today') ringPrev = cur;
  const n = main.querySelector('.hero-h b'), nv = n ? n.textContent : null;
  if (n && heroPrev != null && nv !== heroPrev && !CALM.matches) n.classList.add(+nv < +heroPrev ? 'tick-d' : 'tick-u');
  if (tab === 'today') heroPrev = nv;
}
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#sheet')) requestAnimationFrame(() => slide($('sheet'))); });
new MutationObserver(() => requestAnimationFrame(() => slide($('sheet')))).observe($('sheet'), { childList: true, subtree: false });
addEventListener('resize', () => { slide(); navSlide(); });
const URLS = new Map();
async function fillPhotos() {
  if (!ONLINE) return;
  const imgs = [...main.querySelectorAll('img[data-path]')], need = imgs.map(i => i.dataset.path).filter(p => !URLS.has(p));
  if (need.length) { const { data } = await sb.storage.from('photos').createSignedUrls(need, 3600); (data || []).forEach(x => x.signedUrl && URLS.set(x.path, x.signedUrl)); }
  imgs.forEach(i => { const u = URLS.get(i.dataset.path); if (u) i.src = u; });
}
let popSkip = 0;
/* Forms read as a stack of question cards: each label and the controls under it share one white card */
function formify(root) {
  if (!root || !root.querySelector('input:not([type=hidden]),textarea,select,.seg,.chips,.who,.colors')) return;
  const BRK = '.btns,.glabel,.group,.fold,.link,.delink,details,.fq,.press,.menu,.acts,.cprev,.tprev,h3,.empty,.demo';
  const walk = box => {
    let cur = null;
    [...box.children].forEach(el => {
      if (el.tagName === 'LABEL' && !el.classList.contains('set')) { cur = document.createElement('section'); cur.className = 'fq'; el.before(cur); el.classList.add('fq-h'); cur.appendChild(el); return; }
      if (el.matches(BRK)) { cur = null; return; }
      if (!cur && box.classList.contains('fold-b') && !(el.tagName === 'INPUT' && el.type === 'hidden')) { cur = document.createElement('section'); cur.className = 'fq fq-anon'; el.before(cur); }
      if (cur) cur.appendChild(el);
    });
    box.querySelectorAll(':scope > .fold > .fold-b').forEach(walk);
  };
  walk(root);
  const f = root.querySelector(':scope > .fq'); if (f && f.querySelector(':scope > input[type=text]')) f.classList.add('fq-name');
  root.classList.add('isform');
}
function sheet(html) {
  const s = $('sheet'), was = s.classList.contains('on'), h0 = was ? s.offsetHeight : 0, t0 = was && s.querySelector('.sh-h h3') ? s.querySelector('.sh-h h3').textContent : null; s.style.transform = '';
  let title = ''; html = html.replace(/^<h3>([\s\S]*?)<\/h3>/, (m, t) => { title = t; return ''; });
  s.innerHTML = '<div class="sh-top"><div class="grab"></div><div class="sh-h"><h3>' + title + '</h3><button class="sh-x" data-act="close" aria-label="關閉"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><div class="shp" aria-hidden="true"><i></i></div></div><div class="sh-body" id="shb">' + html + '</div>';
  formify($('shb'));
  const mb = [...s.querySelectorAll('.sh-body > .btns')].find(b => b.querySelector('.btn:not(.ghost):not(.soft)')); if (mb && !mb.nextElementSibling) mb.classList.add('stick');
  s.classList.add('on'); $('bg').classList.add('on'); document.documentElement.classList.add('lock');
  if (!was) { try { if (!(history.state && history.state.sheet)) history.pushState({ sheet: 1 }, ''); } catch (e) {} }
  /* one sheet turning into another: the same panel grows to its new size and the new content comes into focus */
  else if (!CALM.matches && s.animate && t0 !== s.querySelector('.sh-h h3').textContent) {
    const dh = s.offsetHeight - h0; if (dh > 8) s.animate([{ transform: 'translate(-50%,' + dh + 'px)' }, { transform: 'translate(-50%,0)' }], { duration: 340, easing: 'cubic-bezier(.3,1.15,.45,1)' });
    [s.querySelector('.sh-h h3'), $('shb')].forEach(el => el && el.animate([{ opacity: 0, filter: 'blur(5px)' }, { opacity: 1, filter: 'blur(0)' }], { duration: 240, easing: 'ease-out' }));
  }
}
function closeNow() { TKT_BACK = null; $('sheet').classList.remove('typing'); // a closed sheet never leaves a half-finished flow behind
  const s = $('sheet'); s.style.transform = ''; $('bg').style.opacity = ''; s.classList.remove('on', 'drag'); $('bg').classList.remove('on'); document.documentElement.classList.remove('lock'); if (document.activeElement && s.contains(document.activeElement)) document.activeElement.blur(); }
function close() { const was = $('sheet').classList.contains('on'); closeNow(); if (was) { try { if (history.state && history.state.sheet) { popSkip++; history.back(); } } catch (e) {} } }
addEventListener('popstate', () => { if (popSkip > 0) { popSkip--; return; } closeNow(); });
/* sheets follow the finger: drag down from the handle (or from the content when it is scrolled to the top) to close */
(() => {
  const s = $('sheet'); let d = null;
  s.addEventListener('touchstart', e => { if (e.touches.length !== 1) return; const t = e.target, b = $('shb'), inB = b && b.contains(t); if (t.closest('.stamp-btn,.crop,input[type=range]')) return; if (inB && (b.scrollTop > 0 || t.closest('input,textarea,select'))) return; d = { y: e.touches[0].clientY, x: e.touches[0].clientX, on: false, dy: 0, t: Date.now() }; }, { passive: true });
  s.addEventListener('touchmove', e => {
    if (!d) return; const dy = e.touches[0].clientY - d.y, dx = e.touches[0].clientX - d.x;
    if (!d.on) { if (dy < -6 || Math.abs(dx) > Math.abs(dy) + 4) { d = null; return; } if (dy <= 10) return; d.on = true; s.classList.add('drag'); }
    if (e.cancelable) e.preventDefault(); d.dy = Math.max(0, dy - 10); s.style.transform = 'translate(-50%,' + d.dy + 'px)'; $('bg').style.opacity = Math.max(0.25, 1 - d.dy / 420);
  }, { passive: false });
  const end = () => { if (!d) return; const x = d; d = null; if (!x.on) return; s.classList.remove('drag'); $('bg').style.opacity = ''; const v = x.dy / Math.max(1, Date.now() - x.t); if (x.dy > 110 || (v > 0.55 && x.dy > 36)) { sfx('tap'); close(); } else s.style.transform = ''; };
  s.addEventListener('touchend', end); s.addEventListener('touchcancel', end);
  $('bg').addEventListener('touchmove', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  /* keep the sheet above the on-screen keyboard */
  if (window.visualViewport) { const vv = visualViewport, R = document.documentElement, upd = () => { const kb = Math.max(0, R.clientHeight - vv.height - vv.offsetTop); R.style.setProperty('--kb', (kb > 80 ? Math.round(kb) : 0) + 'px'); R.style.setProperty('--vvh', Math.round(vv.height) + 'px'); }; vv.addEventListener('resize', upd); vv.addEventListener('scroll', upd); upd(); }
  document.addEventListener('focusin', e => { if (e.target.id === 'rp') return; if (e.target.matches && e.target.matches('input:not([type=checkbox]),textarea') && s.contains(e.target)) setTimeout(() => { try { e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) {} }, 350); });
  /* replying to a note: the sheet becomes a compact chat — note on top, replies, and the input right above the keyboard */
  document.addEventListener('focusin', e => { if (e.target.id !== 'rp') return; s.classList.add('typing'); setTimeout(() => { const b = $('shb'); if (b) b.scrollTop = b.scrollHeight; }, 380); });
  document.addEventListener('focusout', e => { if (e.target.id !== 'rp') return; setTimeout(() => { if (document.activeElement && document.activeElement.id === 'rp') return; s.classList.remove('typing'); }, 120); });
})();
/* stamping: tap the blinking slot, pick a reason, press and hold the stamp until the ring fills */
// chores grouped for picking: what is due today first, then by area of the home
const CH_CAT = [['廚房', /碗|煮|飯|備料|冰箱|廚|瓶|菜/], ['貓咪', /貓/], ['衣物', /衣|床單|被/], ['浴廁', /廁|馬桶|洗手台|浴|鏡/], ['打掃', /地|窗|風扇|冷氣|清淨機|灰|擦|吸|拖/], ['日常', /./]];
const chCat = t => CH_CAT.find(([, re]) => re.test(t))[0];
function chGroups(xs) {
  const due = xs.filter(x => x.next && x.next <= T0()), rest = xs.filter(x => !(x.next && x.next <= T0())), out = [];
  if (due.length) out.push(['今天要做', due]);
  CH_CAT.forEach(([g]) => { const a = rest.filter(x => chCat(x.t) === g); if (a.length) out.push([g, a]); });
  return out;
}
function stampSheet(c, mode, req, thx, pre0) {
  const st = c.stamps || [], today = st.filter(s => s.day === T0()).length;
  if (mode === 'give' && c.daily && today >= c.daily) { nope(document.querySelector('.sc[data-card="' + c.id + '"] .slot.next'), '今天已經蓋了 ' + today + ' 枚，明天再來'); return; }
  const target = c.owner === 'us' ? '我們' : c.owner === ME ? '自己' : NAME[c.owner];
  // quick reasons fit the kind of card (the card's definition is not a reason)
  const reasons = thx ? THX : c.owner === 'us' ? ['一起去旅行', '一起完成大掃除', '吵架後和好了', '一起達成目標'] : /感謝/.test(c.t) ? ['謝謝你照顧我', '陪我', '說到做到', '聽我說話'] : ['幫我做家事', '煮飯給我吃', '整理家裡', '幫我跑腿'];
  const pre = req ? req.text : '', P = other(ME);
  const chs = !req && !thx && ((mode === 'give' && c.owner === P && (helpCard(P) || {}).id === c.id) || (mode === 'ask' && (helpCard(ME) || {}).id === c.id)) ? all('chore').slice().sort(choreOrder): [];
  const d0 = (req && req.day && req.day < T0()) ? req.day : T0();
  const when = thx ? '' : '<label>什麼時候做的<small class="lhint">之前做的也可以補蓋</small></label><div class="chips wrap dayp sdq">' + [[0, '今天'], [1, '昨天'], [2, '前天'], ['x', '更早…']].map(o => '<button type="button" data-act="sd-q" data-k="' + o[0] + '">' + o[1] + '</button>').join('') + '</div><div id="sdcal" hidden>' + calGrid('sd', d0, null, true) + '</div>';
  const pick = chs.length ? '<label>' + (mode === 'ask' ? '我做了哪一件家事' : esc(NAME[P]) + ' 做了哪一件家事') + '<small class="lhint">點一件就好，右邊是這件可以得到的章數</small></label>' + chGroups(chs).map(([g, xs]) => '<div class="chg"><span class="chg-h">' + g + '</span><div class="chips wrap chpick">' + xs.map(x => '<button data-act="sq-ch" data-id="' + x.id + '"' + (x.id === pre0 ? ' class="on"' : '') + '>' + svg(look(x.t, 'house', '')[0]) + esc(x.t) + (chV(x) ? '<small class="cv">+' + fracC(chV(x)) + '</small>' : '') + '</button>').join('') + '</div></div>').join('') : '';
  sheet('<h3>' + (thx ? '送 ' + esc(target) + ' 一枚感謝章' : mode === 'ask' ? '請 ' + esc(NAME[other(ME)]) + ' 幫我蓋章' : '幫 ' + esc(target) + ' 蓋' + (req && reqU(req) !== 12 ? ' ' + frac(reqU(req)) + ' 枚' : '一枚') + '章') + '</h3><p class="sub" style="margin-top:-8px">' + (thx ? '蓋在 ' + esc(target) + ' 的「' + esc(c.t) + '」 · 第 ' + (st.length + 1) + ' 枚' : esc(c.t) + ' · 第 ' + (st.length + 1) + ' 枚') + (req ? ' · ' + esc(NAME[req.from]) + (req.direct ? ' 做的' : ' 的申請') : '') + '</p>' + pick + when +
    '<label for="sw-why">' + (thx ? '想謝謝什麼' : mode === 'ask' ? '為什麼值得一枚章' : pick ? '或是其他原因' : '蓋章的原因') + '</label>' + (pick || req ? '' : '<div class="chips wrap">' + reasons.map(q => '<button data-act="sq" data-k="' + esc(q) + '"' + (q === pre ? ' class="on"' : '') + '>' + esc(q) + '</button>').join('') + '</div>') + '<input type="text" id="sw-why" maxlength="30" value="' + esc(pre) + '" placeholder="' + (pick ? '自己寫原因' : '或自己寫') + '">' +
    (mode === 'ask' ? '<div class="btns"><button class="btn" style="flex:1" id="askBtn" data-act="ask-stamp" data-id="' + c.id + '">送出，請 ' + esc(NAME[other(ME)]) + ' 蓋章</button></div>'
      : '<div class="press" style="--c:' + c.c + '"><button class="stamp-btn" id="stampBtn" data-card="' + c.id + '"' + (req ? ' data-req="' + req.id + '"' : '') + ' aria-label="按住蓋章"><span class="face">' + esc(ini(ME)) + '</span></button><p>按住印章，圈圈滿了就蓋上去</p></div>'));
  const b = $('stampBtn'); if (b) holdToStamp(b);
  if ($('sd')) { if (d0 < addD(T0(), -2)) $('sdcal').hidden = false; sdSync(); }
  if (pre0) { const x = one(pre0), sb = $('stampBtn') || $('askBtn'); if (x && sb) { sb.dataset.chore = x.id; $('sw-why').value = x.t; } }
}
const sdDay = () => ($('sd') && $('sd').value) || T0();
function sdSync() {
  const v = sdDay(), k = [0, 1, 2].find(n => addD(T0(), -n) === v), g = document.querySelector('.sdq'); if (!g) return;
  g.querySelectorAll('button').forEach(b => b.classList.toggle('on', k != null ? b.dataset.k === String(k) : b.dataset.k === 'x'));
  const x = g.querySelector('[data-k="x"]'); if (x) x.textContent = k != null ? '更早…' : md(v) + ' 週' + WD[parse(v).getDay()];
}
function adSync(v) {
  const k = [0, 1, 2].find(n => addD(T0(), -n) === v), g = document.querySelector('.adq'); if (!g) return;
  g.querySelectorAll('button').forEach(b => b.classList.toggle('on', k != null ? b.dataset.k === String(k) : b.dataset.k === 'x'));
  const x = g.querySelector('[data-k="x"]'); if (x) x.textContent = k != null ? '更早…' : md(v) + ' 週' + WD[parse(v).getDay()];
}
/* change the day on a stamp ask; the chore record of that day and, if it was the latest one, the chore's schedule follow */
async function setAskDay(rid, day) {
  const r = one(rid); if (!r) return; const old = r.day || T0(); if (old === day) { adSync(day); return; }
  r.day = day; await put('req', r);
  if (r.chore) {
    const h = all('hist').find(x => x.type === 'chore' && x.ref === r.chore && x.day === old && x.who === r.from); if (h) { h.day = day; await put('hist', h); }
    const c = one(r.chore);
    if (c && c.last === old) { const nx = nextDate(c.f, day, false); if (nx) { c.last = day; c.next = nx; await put('chore', c); } }
  }
  haptic(); toast('日期改成 ' + md(day)); A['ask-info']({ dataset: { id: rid } }); render();
}
function holdToStamp(b) {
  let t0 = 0, raf = 0, done = false; const DUR = 700;
  const tick = now => { const p = Math.min(1, (now - t0) / DUR); b.style.setProperty('--p', p); if (p >= 1) { finish(); return; } raf = requestAnimationFrame(tick); };
  const start = e => { if (done) return; e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (_) {} haptic(); sfx('charge'); b.classList.add('hold'); t0 = performance.now(); raf = requestAnimationFrame(tick); };
  const stop = () => { if (done) return; cancelAnimationFrame(raf); b.classList.remove('hold'); b.style.setProperty('--p', 0); };
  const finish = () => { done = true; b.classList.remove('hold'); b.classList.add('down'); haptic(); setTimeout(() => (b.dataset.batch ? giveBatch() : giveStamp(b.dataset.card, b.dataset.req, b.dataset.chore)), 160); };
  b.addEventListener('pointerdown', start); b.addEventListener('pointerup', stop); b.addEventListener('pointercancel', stop); b.addEventListener('pointerleave', stop);
  b.addEventListener('contextmenu', e => e.preventDefault());
  b.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !done) { e.preventDefault(); finish(); } });
}
async function giveBatch() {
  await syncEnts();
  const rs = stampReqs(); if (!rs.length) { close(); return; }
  const by = new Map(); rs.forEach(r => { if (!by.has(r.card)) by.set(r.card, []); by.get(r.card).push(r); });
  const done = []; let total = 0, totU = 0; const allU = [];
  by.forEach((list, cid) => { const s0 = snap(cid), c = one(cid), add = []; list.forEach(r => { totU += reqU(r); allU.push(reqU(r)); add.push(...addU(c, reqU(r), r.text || '謝謝你', null, false, askItems(r) || undefined)); }); total += add.length; done.push({ c, add, list, s0 }); });
  const f = done[0]; close(); if (total) await ritual(ini(ME), f.c.c, f.c.stamps.length);
  for (const d of done) { await put('card', d.c); d.list.forEach(r => del(r.id)); }
  const hid = log('star', '一次幫 ' + NAME[other(ME)] + ' 蓋了 ' + uSum(allU), 'stamp');
  const undo = () => { done.forEach(d => { unsnap(d.s0); d.list.forEach(r => undel(r.id)); }); del(hid); };
  ping(NAME[ME] + ' 幫你蓋了 ' + uSum(allU), rs.slice(0, 3).map(r => r.text).join('、'));
  tab = 'cards'; render();
  if (!total) { sfx('pop'); toast('蓋好了，' + NAME[other(ME)] + ' ' + potTxt(f.c), undo); return; }
  requestAnimationFrame(() => {
    const card = document.querySelector('[data-card="' + f.c.id + '"]'); if (!card) return; card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const sl = card.querySelectorAll('.grid .slot'), idx = f.c.stamps.length;
    f.add.forEach((_, k) => { const el = sl[idx - f.add.length + k]; if (el) setTimeout(() => { el.classList.add('land'); haptic(); sfx('pop'); }, 380 + k * 220); });
    setTimeout(() => { const tier = (f.c.tiers || []).filter(t => t.n > idx - f.add.length && t.n <= idx).pop(); if (tier) sfx('reward'); toast(tier ? '集到 ' + idx + ' 枚，可以換「' + tier.r + '」了' : '一次蓋了 ' + total + ' 枚，現在 ' + idx + ' 枚', undo); }, 420 + f.add.length * 220);
  });
}
/* the partner did a chore: write it down under their name and move the chore on; returns an undo */
/* move a chore on after it was done on `day`; an older catch-up entry leaves the schedule alone */
async function moveOn(c, day, who) {
  if (c.last && c.last > day) return;
  const o = c.owner, nx = nextDate(c.f, day, false);
  if (nx === null) { await del(c.id); return; }
  const c2 = Object.assign({}, c, { next: nx > c.next || day >= T0() ? nx : c.next, owner: c.claimed === who && o === who ? null : c.rot && o && o !== 'us' ? other(o) : o, last: day }); delete c2.claimed; await put('chore', c2);
}
async function markFor(c, day) {
  day = day || T0();
  const P = other(ME), s0 = snap(c.id), o = c.owner, help = o && o !== P && o !== 'us';
  const hid = uuid(); await put('hist', { id: hid, who: P, ic: look(c.t, 'house', '')[0], prev: prevOf(c), text: c.t + (o === 'us' ? '（一起的）' : help ? '（' + NAME[o] + ' 的）' : ''), type: 'chore', ref: c.id, day, at: nowIso() });
  await moveOn(c, day, P);
  return () => { unsnap(s0); del(hid); };
}
async function giveStamp(cid, rid, chid) {
  if (rid && !(await fresh(rid))) { close(); toast('對方已經收回這個申請了'); render(); return; }
  await fresh(cid); const c = one(cid); if (!c) return;
  if (chid && !rid) { const ask = all('req').find(r => r.type === 'stamp' && r.to === ME && r.from === c.owner && r.chore === chid && r.card === cid); if (ask) { rid = ask.id; chid = null; } }
  const s0 = snap(cid);
  const day = sdDay(), ch = chid && one(chid), rq = rid && one(rid), why = ch ? ch.t : ($('sw-why') && $('sw-why').value.trim()) || (rq && rq.text) || '謝謝你';
  const u = ch ? chV(ch) || 12 : rq ? reqU(rq) : 12, add = addU(c, u, why, null, false, (rq && askItems(rq)) || undefined, day), n = add.length, idx = c.stamps.length;
  close(); if (n) await ritual(ini(ME), c.c, idx, day); await put('card', c); if (rid) del(rid); fundDue(c, n, why);
  const chUndo = ch ? await markFor(ch, day) : null;
  const to = c.owner === 'us' ? null : c.owner;
  const hid = log('star', (to && to !== ME ? '幫 ' + NAME[to] + ' 蓋 ' + frac(u) + ' 枚章：' : '蓋章：') + why + (day < T0() ? '（補 ' + md(day) + '）' : ''), 'stamp');
  const undo = () => { unsnap(s0); del(hid); if (rid) undel(rid); if (chUndo) { chUndo(); setTimeout(render, 50); } };
  if (to !== ME) ping(NAME[ME] + ' 幫你蓋了 ' + frac(u) + ' 枚章', why);
  tab = 'cards'; render();
  if (!n) { sfx('pop'); haptic(); toast('蓋好了 ' + frac(u) + ' 枚，' + (to && to !== ME ? NAME[to] + ' ' : '') + potTxt(c), undo); return; }
  requestAnimationFrame(() => {
    const card = document.querySelector('[data-card="' + cid + '"]'); if (!card) return;
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const sl = card.querySelectorAll('.grid .slot')[idx - 1];
    if (sl) setTimeout(() => { sl.classList.add('land'); haptic(); for (let k = 2; k <= n; k++) { const s2 = card.querySelectorAll('.grid .slot')[idx - k]; if (s2) s2.classList.add('land'); } const tier = (c.tiers || []).filter(t => t.n > idx - n && t.n <= idx).pop(); sfx(tier ? 'reward' : 'pop'); toast(tier ? '集到 ' + idx + ' 枚，可以換「' + tier.r + '」了' : n > 1 ? '一次蓋了 ' + n + ' 枚，現在 ' + idx + ' 枚' : '蓋好了，第 ' + idx + ' 枚', undo); }, 380);
  });
}
/* the stamping ritual: the stamp comes down, presses, lifts, and leaves a seal with today's date */
function ritual(letter, color, n, day) {
  const f = $('fx'), d = day ? parse(day) : new Date();
  f.innerHTML = '<div class="rt" style="--c:' + color + '"><div class="seal"><b>' + esc(letter) + '</b><small>' + (d.getMonth() + 1) + '.' + d.getDate() + '</small></div><div class="rip"></div><div class="rip r2"></div><div class="stamper"></div></div><div class="cap">第 ' + n + ' 枚</div>';
  f.classList.remove('on', 'party', 'rit'); void f.offsetWidth; f.classList.add('on', 'rit'); sfx('whoosh');
  setTimeout(() => { sfx('stamp'); haptic(); setTimeout(haptic, 90); document.body.classList.add('thud'); setTimeout(() => document.body.classList.remove('thud'), 260); }, 400);
  return new Promise(r => { clearTimeout(stampFx.h); stampFx.h = setTimeout(() => { f.classList.remove('on', 'rit'); r(); }, 1750); });
}
function stampFx(letter, color, caption) {
  const f = $('fx'); f.innerHTML = '<div class="big" style="--c:' + color + '">' + esc(letter) + '</div><div class="cap">' + esc(caption || '') + '</div>';
  f.classList.remove('on', 'party', 'rit'); void f.offsetWidth; f.classList.add('on'); haptic(); sfx('stamp'); setTimeout(haptic, 380);
  clearTimeout(stampFx.h); stampFx.h = setTimeout(() => f.classList.remove('on'), 1250);
}
function celebrate(text, color) {
  const f = $('fx'), cols = ['var(--or)', 'var(--amber)', 'var(--pink)', 'var(--peri)', 'var(--teal)', 'var(--lime)', 'var(--lilac)'];
  let h = '<div class="big gift" style="--c:' + color + '">' + svg('gift') + '</div><div class="cap">' + esc(text) + '</div>';
  for (let i = 0; i < 48; i++) { const a = Math.random() * Math.PI * 2, d = 110 + Math.random() * 230; h += '<i class="cf" style="--x:' + Math.round(Math.cos(a) * d) + 'px;--y:' + Math.round(Math.sin(a) * d - 90) + 'px;--r:' + Math.round(Math.random() * 720 - 360) + 'deg;--d:' + (Math.random() * 0.22).toFixed(2) + 's;background:' + cols[i % cols.length] + ';' + (i % 3 === 0 ? 'border-radius:50%;' : i % 3 === 1 ? 'width:6px;height:14px;' : '') + '"></i>'; }
  f.innerHTML = h; f.classList.remove('on', 'party', 'rit'); void f.offsetWidth; f.classList.add('on', 'party'); haptic(); sfx('reward'); setTimeout(haptic, 220); setTimeout(haptic, 460);
  clearTimeout(stampFx.h); stampFx.h = setTimeout(() => f.classList.remove('on', 'party'), 2600);
}
/* 票券夾: an approved reward becomes a ticket to use whenever. It carries the reward's value (fixed),
   a detail line and an expiry (2 months by default); name, detail and expiry can be edited. */
const tkExp = (day, mo) => { const d = parse(day); const m = d.getMonth() + (mo || 2), x = new Date(d.getFullYear(), m, d.getDate()); if (x.getMonth() !== ((m % 12) + 12) % 12) x.setDate(0); return isoOf(x); };
const tkMine = t => t.who === ME || t.who === 'us';
const tkLeft = t => t.exp ? left(t.exp) : Infinity;
const tkState = t => t.used ? 'used' : tkLeft(t) < 0 ? 'exp' : 'ok';
const ymd = s => { const d = parse(s); return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate(); };
const tkSort = (a, b) => (tkState(a) === 'ok' ? 0 : 1) - (tkState(b) === 'ok' ? 0 : 1) || tkLeft(a) - tkLeft(b);
function ticket(t, big) {
  const st = tkState(t), l = tkLeft(t), c = t.c || 'var(--or)';
  const ag = t.who === 'us' ? (t.agree || {}) : {}, half = st === 'ok' && (ag.d || ag.b);
  const due = half ? (ag[ME] ? '等 ' + NAME[other(ME)] + ' 同意' : NAME[other(ME)] + ' 想使用') : st === 'used' ? '已使用 · ' + md(t.used) : st === 'exp' ? '已過期' : l === Infinity ? '沒有期限' : l === 0 ? '今天到期' : '剩 ' + l + ' 天';
  return '<div class="tk ' + st + (big ? ' big' : '') + (st === 'ok' && l <= 7 ? ' soon' : '') + '" style="--c:' + c + '"' + (big ? '' : ' data-act="tk-open" data-id="' + t.id + '"') + '>' +
    '<div class="tk-top"><span class="tk-ic">' + svg(tkIc(t)) + '</span><span class="tk-from">' + esc(t.from || '集點卡') + '</span><b class="tk-name">' + esc(t.r) + '</b>' + (t.how ? '<span class="tk-how">' + esc(t.how) + '</span>' : '') + '</div>' +
    '<div class="tk-cut"></div>' +
    '<div class="tk-bot"><span class="tk-val">' + '<small>NT$</small>' + (t.val ? Number(t.val).toLocaleString() : '<em class="tk-free">心意無價</em>') + '</span>' + (t.exp ? '<span class="tk-exp">期限 ' + ymd(t.exp) + '</span>' : '') + '<span class="tk-due">' + due + '</span></div>' +
    (st === 'used' ? '<span class="tk-stamp">已使用</span>' : st === 'exp' ? '<span class="tk-stamp">過期</span>' : '') + '</div>';
}
function tkSheet(id) {
  const t = one(id); if (!t) return; const st = tkState(t), mine = tkMine(t);
  sheet('<h3>' + (t.who === 'us' ? '我們的票券' : tkMine(t) ? '我的票券' : esc(NAME[t.who] || '') + ' 的票券') + '</h3><div class="tkview">' + ticket(t, true) + '</div>' + (t.why ? '<p class="tkwhy">「' + esc(t.why) + '」</p>' : '') + '<p class="sub" style="text-align:center;margin-top:12px">' + (t.at ? ymd(t.at) + (t.gift ? ' ' + esc(NAME[t.by] || '') + ' 送的' : t.sys ? ' 兩人集齊' : ' 兌換') : '') + (t.n ? ' · ' + t.n + ' 枚章' : '') + '</p>' +
    (st === 'ok' && t.who === 'us' ? ((t.agree || {})[ME] ? '<p class="tkwhy" style="color:var(--mut)">你已同意，等 ' + esc(NAME[other(ME)]) + ' 同意</p>' : '<p class="tkwhy" style="color:var(--mut)">' + ((t.agree || {})[other(ME)] ? esc(NAME[other(ME)]) + ' 已同意，你同意就會用掉' : '兩人都同意才會用掉') + '</p><div class="btns"><button class="btn" style="flex:1" data-act="used" data-id="' + t.id + '">同意使用</button></div>') :
     st === 'ok' && mine ? '<div class="btns"><button class="btn" style="flex:1" data-act="used" data-id="' + t.id + '">現在使用</button></div>' : '') +
    (st !== 'used' ? '<div class="btns"><button class="btn soft" style="flex:1" data-act="tk-edit" data-id="' + t.id + '">編輯票券</button></div>' : ''));
}
function tkEdit(id) {
  const t = one(id); if (!t) return;
  sheet('<h3>編輯票券</h3><p class="sub" style="margin-top:-8px">價值固定是兌換時的 ' + (t.val ? 'NT$' + Number(t.val).toLocaleString() : '設定') + '，不能改</p>' +
    '<label for="tk-r">票券名稱</label><input type="text" id="tk-r" maxlength="20" value="' + esc(t.r) + '">' +
    '<label for="tk-how">使用時長或說明</label><input type="text" id="tk-how" maxlength="24" value="' + esc(t.how || '') + '" placeholder="例如 30 分鐘、一頓飯">' +
    '<label for="tk-exp">使用期限</label><input type="date" id="tk-exp" value="' + esc(t.exp || '') + '" min="' + T0() + '">' +
    '<div class="btns"><button class="btn" style="flex:1" data-act="tk-save" data-id="' + t.id + '">儲存</button></div>');
}
// Give the partner a ticket straight away, no stamps: pick a ticket type as a start or write your own
let GIFT = { ic: 'gift', from: '' };
const GIFT_C = 'var(--sky)'; // tickets given as a present have their own colour, apart from 感謝卡 pink / 家事 peach / 就愛 lilac
function giftForm(pre) {
  const P2 = other(ME), ks = tktList(), k = pre ? one(pre) : null, mo = k ? +k.mo || 0 : 2;
  GIFT = { ic: k ? tkIc(k) : 'gift', from: k ? k.id : '', set: !!k, c: GIFT_C };
  sheet('<h3>送 ' + esc(NAME[P2]) + ' 一張票券</h3><p class="sub" style="margin-top:-8px">不用集章，直接放進 ' + esc(NAME[P2]) + ' 的票券夾</p>' +
    '<div class="tprev" id="gprev"></div>' +
    '<label for="g-r">送什麼</label><input type="text" id="g-r" maxlength="20" value="' + (k ? esc(k.r) : '') + '" placeholder="例如：按摩券、今晚聽你的">' +
    (ks.length ? '<p class="hint qlab">或從票券類型挑一張</p><div class="chips wrap gpick">' + ks.map(x => '<button type="button" class="' + (k && k.id === x.id ? 'on' : '') + '" data-act="gift-pick" data-id="' + x.id + '">' + svg(tkIc(x)) + esc(x.r) + '</button>').join('') + '</div>' : '') +
    '<label for="g-w">為什麼送這張<small class="lhint">必填，' + esc(NAME[P2]) + ' 收到時會看到</small></label><textarea id="g-w" rows="2" maxlength="40" placeholder="例如：最近加班很累，給你放鬆一下"></textarea>' +
    '<label for="g-v">價值<small class="lhint">不填就是「心意無價」</small></label><div class="inline money"><span>NT$</span><input type="number" id="g-v" min="0" inputmode="numeric" value="' + (k && k.val ? k.val : '') + '" placeholder="心意無價"></div>' +
    '<label for="g-h">內容</label><input type="text" id="g-h" maxlength="24" value="' + (k ? esc(k.how || '') : '') + '" placeholder="例如：30 分鐘、一頓飯">' +
    '<label>多久內要用</label><input type="hidden" id="g-m" value="' + mo + '"><div class="chips wrap" id="gms">' + [[1, '1 個月'], [2, '2 個月'], [3, '3 個月'], [6, '半年'], [12, '1 年'], [0, '沒有期限']].map(([v, t]) => '<button type="button" class="' + (v === mo ? 'on' : '') + '" data-act="gm-pick" data-k="' + v + '">' + t + '</button>').join('') + '</div>' +
    '<label>圖示<small class="lhint">打字時會自動配</small></label><div class="icpick tkic gic">' + TK_IC.map(x => '<button type="button" data-act="gift-ic" data-k="' + x + '" class="' + (x === GIFT.ic ? 'on' : '') + '" aria-label="' + x + '">' + svg(x) + '</button>').join('') + '</div>' +
    '<div class="btns stick"><button class="btn" style="flex:1" data-act="gift-send">送給 ' + esc(NAME[P2]) + '</button></div>');
  gprev();
}
function gprev() {
  const el = $('gprev'); if (!el) return; const r = $('g-r').value.trim(), mo = +$('g-m').value || 0;
  if (!GIFT.set) { GIFT.ic = tkGuess(r); document.querySelectorAll('.gic button').forEach(b => b.classList.toggle('on', b.dataset.k === GIFT.ic)); }
  el.innerHTML = ticket({ id: 'pv', r: r || '票券名稱', ic: GIFT.ic, how: $('g-h').value.trim(), val: +$('g-v').value || 0, from: NAME[ME] + ' 送的', c: GIFT.c, exp: mo ? addD(T0(), mo * 30) : '' }, true);
}
document.addEventListener('input', e => { if (/^g-[rvh]$/.test(e.target.id)) gprev(); });
const tkLive = () => all('enjoy').filter(t => (t.who === 'us' || t.who === ME) && tkState(t) === 'ok').length;
/* wallet row: a wide ticket, body on the left, a tear-off stub with value and days left on the right */
function ticketRow(t) {
  const st = tkState(t), l = tkLeft(t), c = t.c || 'var(--or)';
  const ag = t.who === 'us' ? (t.agree || {}) : {}, half = st === 'ok' && (ag.d || ag.b);
  const due = half ? (ag[ME] ? '等 ' + NAME[other(ME)] + ' 同意' : NAME[other(ME)] + ' 想使用') : st === 'used' ? '已使用' : st === 'exp' ? '已過期' : l === Infinity ? '沒有期限' : l === 0 ? '今天到期' : '剩 ' + l + ' 天';
  return '<button class="tkh ' + st + (st === 'ok' && l <= 7 ? ' soon' : '') + '" style="--c:' + c + '" data-act="tk-open" data-id="' + t.id + '">' +
    '<span class="tkh-ic">' + svg(tkIc(t)) + '</span>' +
    '<span class="tkh-m"><small>' + esc(t.from || '集點卡') + '</small><b class="tkh-n">' + esc(t.r) + '</b>' + (t.how ? '<span class="tkh-how">' + esc(t.how) + '</span>' : '') + '</span>' +
    '<span class="tkh-s"><b>' + (t.val ? '<small>NT$</small>' + Number(t.val).toLocaleString() : svg('heart')) + '</b><em>' + due + '</em></span></button>';
}
let TK_TAB = '';
function tkAll(k) {
  const P2 = other(ME), a = all('enjoy'), by = { me: a.filter(t => t.who === ME || t.who === 'us'), p: a.filter(t => t.who === P2 || t.who === 'us') };
  const live = xs => xs.filter(t => tkState(t) === 'ok');
  const tabs = [['me', '我的'], ['p', esc(NAME[P2]) + ' 的']];
  if (k) TK_TAB = k; else if (!TK_TAB || !tabs.some(x => x[0] === TK_TAB) || !by[TK_TAB].length) TK_TAB = (tabs.find(x => live(by[x[0]]).length) || tabs.find(x => by[x[0]].length) || tabs[0])[0];
  const cur = by[TK_TAB].slice().sort(tkSort), on = live(cur), old = cur.filter(t => tkState(t) !== 'ok');
  const none = TK_TAB === 'me' ? ['還沒有可以用的票券', '集滿章兌換，或 ' + esc(NAME[P2]) + ' 送你的票券會收在這裡'] : [esc(NAME[P2]) + ' 還沒有可以用的票券', '送一張，給 ' + esc(NAME[P2]) + ' 一個驚喜'];
  sheet('<h3>票券夾</h3><div class="seg tkseg">' + tabs.map(([x, l]) => '<button class="' + (TK_TAB === x ? 'on' : '') + '" data-act="tk-tab" data-k="' + x + '">' + l + ' <small>' + live(by[x]).length + '</small></button>').join('') + '</div>' +
    (on.length ? '<div class="tkl">' + on.map(ticketRow).join('') + '</div>' : '<div class="tknone">' + empty('ticket', CAT.stamp) + '<b>' + none[0] + '</b><span>' + none[1] + '</span></div>') +
    (old.length ? '<details class="tkold"><summary>用過或過期的 <small>' + old.length + '</small>' + svg('chev') + '</summary><div class="tkl">' + old.map(ticketRow).join('') + '</div></details>' : '') +
    '<div class="btns"><button class="btn" style="flex:1" data-act="gift-new">' + svg('gift') + '送 ' + esc(NAME[P2]) + ' 一張票券</button></div><button class="tkset" data-act="tkt-manage">票券類型設定</button>');
}
/* gifts the partner approved for me: celebrate each one once, wherever it first shows up */
function checkEnjoy() {
  const mine = all('enjoy').filter(e => e.who === ME || e.who === 'us'), seen = LS.get('enjoySeen', null);
  if (seen === null) { LS.set('enjoySeen', mine.map(e => e.id)); return; }
  const fresh = mine.filter(e => !seen.includes(e.id)); if (!fresh.length) return;
  LS.set('enjoySeen', [...seen, ...fresh.map(e => e.id)].slice(-200));
  if (document.visibilityState === 'visible') celebrate('可以享用：' + fresh[0].r, 'var(--amber)');
}
function menu(title, sub, items) {
  sheet('<h3>' + esc(title) + '</h3>' + (sub ? '<p class="sub">' + esc(sub) + '</p>' : '') + '<div class="menu">' + items.filter(Boolean).map(([act, ic, label, id, extra, danger]) => '<button data-act="' + act + '" data-id="' + id + '"' + (extra || '') + (danger ? ' class="danger"' : '') + '>' + svg(ic) + '<span>' + esc(label) + '</span></button>').join('') + '</div>');
}
function longPress(kind, id) {
  let pday = ''; if (kind === 'plan') [id, pday] = id.split('@');
  const it = kind === 'reply' ? {} : one(id); if (!it) return;
  const ed = k => ['row-edit', 'tune', '編輯', id, ' data-k="' + k + '"'], rm = ['row-del', 'trash', '刪除', id, '', 1];
  if (kind === 'chore') menu(it.t, freqTxt(it.f) + ' · ' + dueTxt(left(it.next)), [['m-done', 'check', '我做的，請 ' + NAME[other(ME)] + ' 幫我蓋章', id], JOINED || !ONLINE ? ['m-for', 'star', NAME[other(ME)] + (pEarns(it) ? ' 做的，幫 ' + NAME[other(ME)] + ' 蓋章' : ' 做完了'), id] : null, ['snooze', 'clock', '明天再做', id], ed('chore'), rm]);
  else if (kind === 'supply') menu(it.t, '每 ' + it.every + ' 天', [['m-restock', 'check', '已補貨', id], ['shop-add', 'cal', '加進週日採買', id], ed('supply'), rm]);
  else if (kind === 'bill') menu(it.t, '每月 ' + it.day + ' 號 · $' + Number(it.amt).toLocaleString(), [['m-paid', 'check', '已繳', id], ed('bill'), rm]);
  else if (kind === 'note') menu('便利貼', it.text, [it.to === ME ? ['m-heart', 'heart', it.heart ? '收回愛心' : '回一個愛心', id] : null, it.from === ME ? ['repost', 'pin', noteOn(it) ? '再貼久一點' : '再貼一次', id] : null, ['view-note', 'note', '打開', id], ['del-note', 'trash', '撕掉', id, '', 1]]);
  else if (kind === 'card') { const st = it.stamps || [], last = st[st.length - 1]; menu(it.t, st.length + ' 枚章', [it.owner === ME && thxCard(it) ? null : ['slot', 'star', it.owner === ME && !it.self ? '請 ' + NAME[other(ME)] + ' 蓋一枚' : '蓋一枚章', id], ['open-card', 'clock', '蓋章紀錄', id], last && (last.by === ME || last.auto) ? ['unstamp', 'swap', '撤銷最後一枚', id, ' data-i="' + (st.length - 1) + '"'] : null, ['edit-card', 'tune', '編輯卡片', id], ['del', 'trash', '刪除卡片', id, '', 1]]); }
  else if (kind === 'plan') { const dy = pday || it.day, okd = it.rp ? (it.oks || []).includes(dy) : it.ok, dd = ' data-day="' + dy + '"'; menu(it.t, dayLabel(dy) + ' · ' + hm(it.s) + ' – ' + hm(it.s + it.d) + (it.rp ? ' · ' + RP[it.rp] : ''), [shopItems(it).length && !okd ? ['shop-open', 'cart', '採買模式', id] : null, ['plan-ok', 'check', okd ? '改回還沒完成' : '完成', id, ' data-menu="1"' + dd], ['plan-edit', 'tune', '編輯', id, dd], it.rp ? ['plan-del', 'trash', '只刪這一次', id, dd, 1] : null, ['plan-del', 'trash', it.rp ? '刪除整個重複行程' : '刪除', id, '', 1]]); }
  else if (kind === 'wish') menu(it.t, '待排清單', [['wish-use', 'cal', '排進行程', id], ['wish-edit', 'tune', '修改', id], rm]);
  else if (kind === 'ptpl') menu(it.t, '假日範本', [rm]);
  else if (kind === 'mk') menu(it.title || '和好紀錄', ago(it.day), [rm]);
  else if (kind === 'photo') menu(it.cap || '合照', ago(it.day), [['view-photo', 'photo', '打開', id], rm]);
  else if (kind === 'req') menu(it.type === 'stamp' ? '蓋章請求' : '兌換請求', it.text || '', [rm]);
  else if (kind === 'hist') menu('動態紀錄', it.text || '', [it.type === 'chore' && it.ref ? ['hist-undo', 'swap', '撤銷這次完成', id] : null, rm].filter(Boolean));
  else if (kind === 'reply') { const [nid, i] = id.split('#'); const n = one(nid), r = n && (n.replies || [])[+i]; if (r) menu('回覆', r.text, [['rp-del', 'trash', '刪除這則回覆', nid, ' data-i="' + i + '"', 1]]); }
}

/* ---------- editors ---------- */
let F = { type: 'daily' };
/* day-of-month grid and month calendar; both keep a hidden input so the forms read them like before */
const dayGrid = (id, v) => {
  const n = new Date(), first = new Date(n.getFullYear(), n.getMonth(), 1).getDay(), last = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate();
  let g = ''; for (let i = 0; i < first; i++) g += '<span></span>';
  for (let d = 1; d <= 31; d++) g += '<button type="button" class="' + (d === +v ? 'on' : '') + (d > last ? ' xm' : '') + '" data-act="dpick" data-k="' + d + '">' + d + '</button>';
  return '<input type="hidden" id="' + id + '" value="' + v + '"><div class="calbox mgrid" data-for="' + id + '"><div class="calhd"><b>每月幾號 · 以 ' + (n.getMonth() + 1) + ' 月為例</b></div><div class="calwd">' + [0, 1, 2, 3, 4, 5, 6].map(d => '<i>' + WD[d] + '</i>').join('') + '</div><div class="calgrid" data-for="' + id + '">' + g + '</div><p class="hint dnote" id="' + id + '-n">' + dayNote(v) + '</p></div>';
};
const dayNote = v => '每月 ' + v + ' 號' + (+v > 28 ? '，沒有這一天的月份會改在月底' : '');
function calGrid(id, iso, ym0, past) {
  const sel = parse(iso), base = ym0 ? parse(ym0 + '-01') : new Date(sel.getFullYear(), sel.getMonth(), 1), y = base.getFullYear(), m = base.getMonth(), first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate(), today = T0();
  const ymS = y + '-' + String(m + 1).padStart(2, '0'), nav = d => { const x = new Date(y, m + d, 1); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0'); };
  let g = ''; for (let i = 0; i < first; i++) g += '<span></span>';
  for (let d = 1; d <= days; d++) { const v = ymS + '-' + String(d).padStart(2, '0'); g += '<button type="button" class="' + (v === iso ? 'on' : '') + (v === today ? ' td' : '') + '"' + ((past ? v > today : v < today) ? ' disabled' : '') + ' data-act="cal-pick" data-k="' + v + '">' + d + '</button>'; }
  return '<div class="calbox" id="' + id + '-box" data-for="' + id + '"' + (past ? ' data-past="1"' : '') + '><input type="hidden" id="' + id + '" value="' + iso + '"><div class="calhd"><button type="button" data-act="cal-nav" data-k="' + nav(-1) + '" aria-label="上個月"' + (!past && ymS <= today.slice(0, 7) ? ' disabled' : '') + '>' + svg('chev') + '</button><b>' + y + ' 年 ' + (m + 1) + ' 月</b><button type="button" data-act="cal-nav" data-k="' + nav(1) + '" aria-label="下個月"' + (past && ymS >= today.slice(0, 7) ? ' disabled' : '') + '>' + svg('chev') + '</button></div><div class="calwd">' + [0, 1, 2, 3, 4, 5, 6].map(d => '<i>' + WD[d] + '</i>').join('') + '</div><div class="calgrid">' + g + '</div><p class="hint dnote">' + (sel.getMonth() + 1) + ' 月 ' + sel.getDate() + ' 日 星期' + WD[sel.getDay()] + '</p></div>';
}
function syncDayp(i) { const g = document.querySelector('.dayp[data-for="' + i.id + '"]'); if (g) g.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === String(+i.value))); }
document.addEventListener('input', e => { if (e.target.matches && e.target.matches('.stp input')) syncDayp(e.target); });
document.addEventListener('focusin', e => { if (e.target.matches && e.target.matches('.stp input')) setTimeout(() => { try { e.target.select(); } catch (_) {} }, 0); });
document.addEventListener('focusout', e => { if (e.target.matches && e.target.matches('.stp input')) { const i = e.target, mn = +i.min || 0, mx = i.max ? +i.max : 999; i.value = Math.min(mx, Math.max(mn, Math.round(+i.value || mn))); syncDayp(i); } });
function freqUI() {
  const types = [['daily', '每天'], ['weekly', '每週'], ['interval', '每隔'], ['monthly', '每月'], ['once', '單次']];
  let h = '<div class="seg" id="ftype">' + types.map(([k, v]) => '<button class="' + (F.type === k ? 'on' : '') + '" data-act="ftype" data-k="' + k + '">' + v + '</button>').join('') + '</div>';
  if (F.type === 'weekly') h += '<div class="wd">' + [0, 1, 2, 3, 4, 5, 6].map(d => '<button class="' + ((F.days || []).includes(d) ? 'on' : '') + '" data-act="wday" data-k="' + d + '">' + WD[d] + '</button>').join('') + '</div>';
  if (F.type === 'interval') h += '<div class="fnrow">' + days('fn', F.n || 3, 1, '天一次') + '</div>';
  if (F.type === 'monthly') h += dayGrid('fday', F.day || 1);
  if (F.type === 'once') h += calGrid('fdate', F.date && F.date >= T0() ? F.date : addD(T0(), 1));
  return h;
}
function readFreq() {
  const f = { type: F.type };
  if (f.type === 'weekly') f.days = F.days && F.days.length ? [...F.days] : [new Date().getDay()];
  if (f.type === 'interval') f.n = Math.max(1, +$('fn').value || 1);
  if (f.type === 'monthly') f.day = Math.min(31, Math.max(1, +$('fday').value || 1));
  if (f.type === 'once') f.date = $('fdate').value || addD(T0(), 1);
  return f;
}
function whoSeg(key, v, none, names) {
  const N = names || NAME, opts = (none ? [['', '誰有空']] : []).concat([['d', N.d], ['b', N.b], ['us', '一起']]);
  const cur = v == null ? '' : v;
  return '<div class="who" data-who="' + key + '">' + opts.map(([k, l]) => '<button type="button" class="' + (cur === k ? 'on' : '') + '" data-act="who" data-k="' + k + '">' + (k === 'd' || k === 'b' ? (HOME ? avHtml(k, 'xs') : '<span class="av xs ' + k + '">' + esc(((N[k] || '?').trim()[0] || '?').toUpperCase()) + '</span>') : k === 'us' ? svg('heart') : svg('users')) + '<span>' + esc(l) + '</span></button>').join('') + '</div>';
}
const whoVal = key => { const b = document.querySelector('[data-who="' + key + '"] button.on'); return b ? b.dataset.k || null : null; };
const ownerSel = (v, none, lab) => '<label>' + lab + '</label>' + whoSeg('iw', v, none);
const ownerSelOld = (v, none, lab) => '<label for="iw">' + lab + '</label><select id="iw"><option value="' + ME + '"' + (v === ME ? ' selected' : '') + '>我</option><option value="' + other(ME) + '"' + (v === other(ME) ? ' selected' : '') + '>' + esc(NAME[other(ME)]) + '</option>' + (none ? '<option value=""' + (v == null ? ' selected' : '') + '>先不指定，誰有空誰認領</option>' : '') + '</select>';
const sw = (id, label, small, on) => '<label class="set" style="margin:0;color:var(--ink);font-size:15px"><span>' + label + '<small>' + small + '</small></span><input type="checkbox" class="sw" id="' + id + '"' + (on ? ' checked' : '') + '></label>';
// 一起 chores split their stamps: say so right under the picker, with what each person gets
function usHint() {
  const h = $('ushint'); if (!h) return; const on = whoVal('iw') === 'us'; h.hidden = !on; if (!on) return;
  const v = $('iv') ? +$('iv').dataset.v || 0 : 0;
  h.innerHTML = svg('heart') + (v ? '一起做：完成後 ' + frac(v) + ' 枚章兩人平分，各得 ' + frac(Math.ceil(v / 2)) + ' 枚' : '一起做：完成後的章數兩人平分');
}
function choreForm(c) {
  F = c ? JSON.parse(JSON.stringify(c.f)) : { type: 'daily' };
  return '<label for="in">名稱</label><input type="text" id="in" maxlength="20" value="' + (c ? esc(c.t) : '') + '" placeholder="例如：倒資源回收"><label>多久一次</label><div id="freq">' + freqUI() + '</div>' + ownerSel(c ? c.owner : null, true, '誰負責') + '<p class="hint ushint" id="ushint"' + (c && c.owner === 'us' ? '' : ' hidden') + '></p>[[F:rw:難度與集章]]<label>難度</label><div class="seg" id="ilv" data-v="' + ((c && c.lv) || 1) + '">' + LV.map(l => '<button type="button" class="' + (((c && c.lv) || 1) === l[0] ? 'on' : '') + '" data-act="lv" data-k="' + l[0] + '">' + l[1] + '</button>').join('') + '</div><label>做一次得幾枚章</label>' + vPick(c ? chV(c) : 4) + '<p class="hint dnote">勾完成就會請對方蓋這麼多。零頭的 1/3 和 1/2 各自累積，湊滿 1 枚自動變成一枚章。</p>[[/F]][[F:nx:下次什麼時候做]]<div class="chips wrap dayp nxq">' + [['0', '今天'], ['1', '明天'], ['7', '一週後'], ['f', '剛做過']].map(o => '<button type="button" data-act="nx-q" data-k="' + o[0] + '">' + o[1] + '</button>').join('') + '</div><div style="margin-top:12px">' + calGrid('inx', c && c.next > T0() ? c.next : T0()) + '</div><p class="hint dnote">最近才做過的，選下一次要做的日子就好。</p>[[/F]][[F:more:輪流、大掃除、備註]]<div class="group">' + sw('irot', '兩個人輪流', '做完一次就換對方', c && c.rot) + sw('ibig', '大掃除', '週末一起看、一起認領', c && c.big) + '</div>[[MEMO]][[/F]]';
}
const supplyForm = s => '<label for="in">名稱</label><input type="text" id="in" maxlength="20" value="' + (s ? esc(s.t) : '') + '" placeholder="例如：貓砂"><label for="ig">分類</label><select id="ig">' + SGRP.map(g => '<option' + ((s ? s.g === g[0] : g[0] === '日用品') ? ' selected' : '') + '>' + g[0] + '</option>').join('') + '</select><label for="ie">大約多久換一次</label>' + days('ie', s ? s.every : 14, 1, '天') + '<label for="il">現在還剩</label>' + days('il', s ? Math.max(0, supLeft(s)) : 14, 0, '天左右', [[0, '用完了'], [3, '快沒了'], [7, '一週'], [15, '半個月'], [30, '一個月'], [60, '兩個月']]) + '[[F:more:自動調整、備註]]<div class="group">' + sw('iauto', '自動調整天數', '依你們實際補貨的間隔慢慢學', !s || s.auto !== false) + '</div>[[MEMO]][[/F]]';
const billForm = b => '<label for="in">名稱</label><input type="text" id="in" maxlength="20" value="' + (b ? esc(b.t) : '') + '" placeholder="例如：管理費"><label for="ia">金額</label><div class="inline"><span>$</span><input type="number" id="ia" min="0" inputmode="numeric" value="' + (b ? b.amt : 1000) + '" style="width:140px"></div>[[F:day:每月幾號繳]]' + dayGrid('id2', b ? b.day : 10) + '[[/F]]' + ownerSel(b ? b.payer : ME, false, '誰付') + '[[F:more:備註]][[MEMO]][[/F]]';
/* form folds: secondary settings collapse to one line that shows the current value */
function folds(h) {
  const m = h.match(/\[\[F:rw:[^\]]*\]\][\s\S]*?\[\[\/F\]\]/), n = h.match(/\[\[F:nx:[^\]]*\]\][\s\S]*?\[\[\/F\]\]/);
  if (m && n) h = h.replace(m[0] + n[0], n[0] + m[0]);
  return h.replace(/\[\[F:(\w+):([^\]]*)\]\]/g, (x, id, lab) => '<div class="fold" data-fold="' + id + '"><button type="button" class="fold-h" data-act="fold-tg"><span>' + lab + '</span><b></b>' + svg('chev') + '</button><div class="fold-b" hidden>').replace(/\[\[\/F\]\]/g, '</div></div>');
}
const FS = {
  nx: () => { const v = $('inx').value, n = left(v); return n <= 0 ? '今天' : n === 1 ? '明天' : md(v) + ' 週' + WD[parse(v).getDay()]; },
  rw: () => LV[(+$('ilv').dataset.v || 1) - 1][1] + ' · ' + (+$('iv').dataset.v ? '每次 ' + frac(+$('iv').dataset.v) + ' 枚' : '不蓋章'),
  day: () => $('id2').value + ' 號',
  more: () => [$('irot') && $('irot').checked && '輪流', $('ibig') && $('ibig').checked && '大掃除', $('iauto') && ($('iauto').checked ? '自動調整' : '固定天數'), $('imemo') && $('imemo').value.trim() && '有備註'].filter(Boolean).join('、') || '沒有設定',
  pd: () => { const v = $('pd').value, n = left(v); return (n === 0 ? '今天 ' : n === 1 ? '明天 ' : '') + md(v) + ' 週' + WD[parse(v).getDay()]; },
  prp: () => RP[$('prp').dataset.v || ''],
  prm: () => +$('prm').dataset.v ? $('prm').dataset.v + ' 分鐘前' : '不提醒',
  pmore: () => [PT[$('pty').dataset.v][2], $('ploc').value.trim() && '有地點', $('pbuy').value.trim() && '有清單', $('pm').value.trim() && '有備註'].filter(Boolean).join('、')
};
function syncFolds() { document.querySelectorAll('#sheet .fold').forEach(f => { const g = FS[f.dataset.fold]; if (g) { try { f.querySelector('.fold-h b').textContent = g(); } catch (e) {} } }); }
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#sheet')) setTimeout(() => { syncFolds(); usHint(); }, 0); });
document.addEventListener('input', e => { if (e.target.closest && e.target.closest('#sheet')) setTimeout(syncFolds, 0); });
function openItem(kind, id) {
  const it = id ? one(id) : null;
  const have = new Set(all('chore').map(c => c.t)), presets = [];
  const form = (presets.length ? '<label>常見家事</label><div class="chips wrap">' + presets.map(t => '<button data-act="tpl" data-k="' + esc(t[0]) + '">' + esc(t[0]) + '</button>').join('') + '</div>' : '') + (kind === 'chore' ? choreForm(it) : kind === 'supply' ? supplyForm(it) : billForm(it));
  const hist = it ? all('hist').filter(h => h.ref === it.id).sort(byNewest).slice(0, 4) : [];
  const memo = '<label for="imemo">備註（選填）</label><input type="text" id="imemo" maxlength="60" value="' + (it && it.memo ? esc(it.memo) : '') + '" placeholder="' + { chore: '例如：用浴室那支刷子', supply: '例如：品牌、規格、在哪買', bill: '例如：轉帳帳號後五碼、自動扣款' }[kind] + '">';
  sheet('<h3>' + (it ? '修改' : '新增') + { chore: '家事', supply: '補貨項目', bill: '固定支出' }[kind] + '</h3>' + folds(form.replace('[[MEMO]]', memo)) +
    (hist.length ? '<div class="glabel">最近紀錄</div><div class="group">' + hist.map(histRow).join('') + '</div>' : '') +
    (it ? '<button class="link delink" data-act="del" data-id="' + it.id + '">' + svg('trash') + '刪除這一項</button>' : '') +
    '<div class="btns stick"><button class="btn" style="flex:1" data-act="save" data-k="' + kind + '" data-id="' + (it ? it.id : '') + '">' + (it ? '儲存' : '新增') + '</button></div>');
  syncFolds(); usHint();
}
function openCard(id) {
  const c = one(id); if (!c) return;
  const st = [...(c.stamps || [])].reverse();
  sheet('<h3>' + esc(c.t) + '</h3><p class="sub" style="margin-top:-8px">' + st.length + ' 枚章，點一枚看詳細</p><div class="group" style="margin-top:12px">' + (st.map((s, j) => '<div class="hist tap" data-act="stamp-info" data-id="' + c.id + '" data-i="' + (st.length - 1 - j) + '">' + chip('star', c.c) + '<p class="two"><b>' + esc(stampWhy(c, s)) + '</b><span>' + esc(stampBy(c, s)) + ' · ' + ago(s.day) + '</span></p>' + svg('chev') + '</div>').join('') || '<div class="empty" style="background:none">還沒有章</div>') + '</div>' + ((c.spent || []).length ? '<div class="glabel">兌換用掉的 ' + c.spent.length + ' 枚</div><div class="group">' + [...c.spent].reverse().map(s => '<div class="hist">' + chip('gift', c.c) + '<p class="two"><b>' + esc(stampWhy(c, s)) + '</b><span>換了「' + esc(s.for || '') + '」 · ' + ago(s.day) + '</span></p></div>').join('') + '</div>' : '') + '<div class="btns"><button class="btn soft" style="flex:1" data-act="edit-card" data-id="' + c.id + '">修改卡片和獎品</button></div>');
}
let TIERS = [], CF = { id: '', sel: new Set() }, TKT_BACK = null, KIC = 'gift';
function nextLine(c, n) {
  // progress toward the next reward not yet reached; rewards already in reach show their own 兌換 button
  const t = (c.tiers || []).find(x => x.n > n); if (!t) return (c.tiers || []).length ? '<div class="next done">' + svg('check') + '<span>每個獎品都夠換了</span></div>' : '';
  const prev = (c.tiers || []).filter(x => x.n < t.n).reduce((a, x) => Math.max(a, x.n), 0), pct = Math.round((n - prev) / (t.n - prev) * 100);
  return '<div class="next"><span>再 <b>' + (t.n - n) + '</b> 枚換「' + esc(t.r) + '」</span><i><em style="width:' + Math.max(4, pct) + '%"></em></i></div>';
}
const CARD_IC = ['star', 'heart', 'house', 'gift', 'check', 'cat', 'paw', 'dish', 'talk', 'plane', 'sun', 'moon', 'flower', 'leaf', 'smile', 'crown'];
// ticket icons, and a first guess from the ticket's name
const TK_IC = ['gift', 'hand', 'bowl', 'coffee', 'cake', 'mail', 'heart', 'plane', 'mountain', 'spark', 'crown', 'bag', 'film', 'music', 'game', 'wine',
  'kiss', 'lips', 'flame', 'bed', 'bath', 'candle', 'mask', 'feather', 'cuffs', 'peach', 'eggplant', 'moon'];
const tkGuess = r => { r = String(r || ''); return /屌|雞雞|肉棒|口交|吹/.test(r) ? 'eggplant' : /舔|奶|胸/.test(r) ? 'lips' : /屁股|臀/.test(r) ? 'peach' : /做愛|愛愛|性愛|嘿咻/.test(r) ? 'flame' : /綁|手銬|束縛/.test(r) ? 'cuffs' : /眼罩|矇眼/.test(r) ? 'mask' : /挑逗|撩/.test(r) ? 'feather' : /吻|親親/.test(r) ? 'kiss' : /泡澡|洗澡|共浴/.test(r) ? 'bath' : /床|今晚|過夜/.test(r) ? 'bed' : /蠟燭|浪漫/.test(r) ? 'candle' : /按摩/.test(r) ? 'hand' : /信/.test(r) ? 'mail' : /晚餐|請客|吃|飯/.test(r) ? 'bowl' : /肉桂|甜|蛋糕/.test(r) ? 'cake' : /飲|咖啡|小確幸/.test(r) ? 'coffee' : /日本|泰國|出國|機/.test(r) ? 'plane' : /旅行|旅遊|露營|爬山/.test(r) ? 'mountain' : /驚喜/.test(r) ? 'spark' : /願望/.test(r) ? 'crown' : /電影/.test(r) ? 'film' : 'gift'; };
const tkIc = k => (k && k.ic) || tkGuess(k && k.r);
const thxCard = c => /感謝/.test(c.t || '');
const cardIc = c => c.ic || (String(c.t).includes('感謝') ? 'heart' : c.owner === 'us' ? 'star' : 'house');
let cardIcon = 'star';
function cardForm(c0, draft) {
  // draft: the form's unsaved values, kept while a ticket type is being added or edited from here
  // Rewards made before ticket types existed become ticket types the first time the card is edited
  const legacy = c0 && !draft ? (c0.tiers || []).filter(t => !t.tk) : [];
  if (legacy.length) { legacy.forEach(t => { const id = uuid(); put('tkt', { id, r: t.r, n: +t.n, val: +t.val || 0, how: t.how || '', mo: 2, cards: [c0.id] }); t.tk = id; }); put('card', c0); }
  const c = draft ? Object.assign({}, c0 || {}, draft) : c0;
  CF = { id: c0 ? c0.id : '', sel: draft ? draft.sel : new Set(c0 ? (c0.tiers || []).map(t => t.tk).filter(Boolean) : []) };
  cardColor = draft ? draft.ci : c ? Math.max(0, PAL.indexOf(c.c)) : 0; cardIcon = draft ? draft.ic : c ? cardIc(c) : 'star';
  const ow = c ? c.owner : ME, P = other(ME), dl = c ? c.daily || 0 : 0;
  const owOpt = [[ME, '我', NAME[P] + ' 幫我蓋'], [P, NAME[P], '我幫 ' + NAME[P] + ' 蓋'], ['us', '我們', '兩人一起集']];
  sheet('<h3>' + (c0 ? '修改集點卡' : '新增集點卡') + '</h3>' +
    '<label for="cn">卡片名稱</label><input type="text" id="cn" maxlength="16" value="' + (c ? esc(c.t) : '') + '" placeholder="例如：早起運動卡">' +
    '<label>誰集這張卡</label><input type="hidden" id="co" value="' + ow + '"><div class="opt3" id="cos">' + owOpt.map(o => '<button type="button" class="' + (o[0] === ow ? 'on' : '') + '" data-act="co-pick" data-k="' + o[0] + '">' + (o[0] === 'us' ? '<span class="opt-us">' + svg('heart') + '</span>' : avHtml(o[0], 'xs')) + '<b>' + esc(o[1]) + '</b><small>' + esc(o[2]) + '</small></button>').join('') + '</div>' +
    '<label for="crule">什麼時候可以蓋一枚</label><textarea id="crule" rows="2" maxlength="80" placeholder="例如：每次早上 7 點前出門運動">' + (c ? esc(c.rule || '') : '') + '</textarea>' +
    '<label>集滿可以換什麼</label><div id="tiers"></div>' +
    '<label for="cfund">旅行基金<small class="lhint">每蓋一枚，兩人各存多少；不用就留空</small></label><div class="inline money"><span>$</span><input type="number" id="cfund" min="0" step="100" inputmode="numeric" value="' + (c && c.fund ? c.fund : '') + '" placeholder="例如 2000"></div>' +
    '<label>每天最多蓋幾枚</label><input type="hidden" id="cdaily" value="' + dl + '"><div class="seg" id="cdl">' + [[0, '不限'], [1, '1'], [2, '2'], [3, '3'], [5, '5']].map(([v, t]) => '<button type="button" class="' + (dl === v ? 'on' : '') + '" data-act="cdl-pick" data-k="' + v + '">' + t + '</button>').join('') + '</div>' +
    '<label>蓋章方式</label>' + sw('cself', '自己就能蓋', '不用等對方確認', c && c.self) +
    '<label>顏色和圖示</label><div class="colors">' + PAL.map((p, i) => '<button data-act="cc" data-i="' + i + '" class="' + (i === cardColor ? 'on' : '') + '" style="background:' + p + '" aria-label="顏色 ' + (i + 1) + '"></button>').join('') + '</div><div class="icpick">' + CARD_IC.map(k => '<button data-act="ci" data-k="' + k + '" class="' + (k === cardIcon ? 'on' : '') + '" aria-label="' + k + '">' + svg(k) + '</button>').join('') + '</div>' +
    (c0 ? '<button class="link delink" data-act="del-card" data-id="' + c0.id + '">' + svg('trash') + '刪除這張卡</button>' : '') +
    '<div class="btns stick"><button class="btn" style="flex:1" data-act="save-card" data-id="' + (c0 ? c0.id : '') + '">' + (c0 ? '儲存' : '建立集點卡') + '</button></div>');
  cprev();
  drawTiers();
}
function cprev() {
  if (!$('co')) return; const ow = $('co').value; const f0 = $('cfund'), q0 = f0 && f0.closest('.fq'); if (q0) q0.hidden = ow !== 'us' && !(+f0.value);
  const el = $('cprev'); if (!el) return; const n = CF.sel.size, ks = tktList().filter(k => CF.sel.has(k.id)), mx = ks.reduce((a, k) => Math.max(a, +k.n || 0), 0);
  el.style.setProperty('--c', PAL[cardColor]);
  el.innerHTML = '<span class="cp-ic">' + svg(cardIcon) + '</span><span class="cp-t"><b>' + esc($('cn').value.trim() || '卡片名稱') + '</b><small>' + esc(ow === 'us' ? '我們一起集' : ow === ME ? '我的 · ' + NAME[other(ME)] + ' 幫我蓋' : NAME[ow] + ' 的 · 我幫忙蓋') + '</small></span><span class="cp-n">' + (mx ? '0<small>/' + mx + '</small>' : '') + '</span>' +
    '<span class="cp-dots">' + Array.from({ length: Math.min(10, mx || 10) }, (_, i) => '<i class="' + (ks.some(k => +k.n === i + 1) ? 'g' : '') + '"></i>').join('') + '</span>' + (n ? '<span class="cp-r">' + ks.map(k => svg(tkIc(k)) + esc(k.r)).slice(0, 3).join('<em>·</em>') + '</span>' : '');
  const f = $('cfund'), q = f && f.closest('.fq'); if (q) q.hidden = ow !== 'us' && !(+f.value);
}
document.addEventListener('input', e => { if (e.target.id === 'cn') cprev(); if (e.target.id === 'kr' || e.target.id === 'kv' || e.target.id === 'kh' || e.target.id === 'kn') tprev(); });
const tktList = () => all('tkt').sort((x, y) => x.n - y.n || String(x.r).localeCompare(String(y.r), 'zh-Hant'));
const moTxt = m => +m ? (+m === 1 ? '1 個月' : m + ' 個月') + '內使用' : '沒有期限';
const tktMeta = k => [k.val ? '$' + Number(k.val).toLocaleString() : '心意無價', +k.mo ? k.mo + ' 個月' : '無期限'].join(' · ');
function drawTiers() {
  const ks = tktList(), on = ks.filter(k => CF.sel.has(k.id)), off = ks.filter(k => !CF.sel.has(k.id));
  const cards = all('card'), cardName = id => { const c = one(id); return c ? c.t : ''; };
  // tickets not on this card, grouped by the kind of card they already belong to
  const groups = new Map(); off.forEach(k => { const n = [...new Set((k.cards || []).map(cardName).filter(Boolean))][0] || '還沒套用'; if (!groups.has(n)) groups.set(n, []); groups.get(n).push(k); });
  const meta = k => k.val ? 'NT$ ' + Number(k.val).toLocaleString() : '心意無價';
  $('tiers').innerHTML = '<div class="group tklist">' + (on.length ? on.map(k => '<div class="tkline"><span class="tkn" data-act="tkt-edit" data-id="' + k.id + '"><b>' + k.n + '</b><small>枚</small></span><button class="tkmid" data-act="tkt-edit" data-id="' + k.id + '"><b>' + svg(tkIc(k)) + esc(k.r) + '</b><small>' + esc(meta(k)) + '</small></button><button class="tkrm" data-act="tkt-tog" data-id="' + k.id + '" aria-label="從這張卡移除">' + svg('plus') + '</button></div>').join('') : '<p class="sub tkempty">還沒有票券</p>') +
    '<button class="tkadd" data-act="tkt-new">' + svg('plus') + '新增票券</button></div>' +
    (off.length ? '<details class="tkmore"><summary>從其他卡加入<small>' + off.length + '</small>' + svg('chev') + '</summary>' + [...groups].map(([n, xs]) => '<div class="tkgl">' + esc(n) + '</div>' + xs.map(k => '<button class="tkline add" data-act="tkt-tog" data-id="' + k.id + '"><span class="tkn"><b>' + k.n + '</b><small>枚</small></span><span class="tkmid"><b>' + svg(tkIc(k)) + esc(k.r) + '</b><small>' + esc(meta(k)) + '</small></span><span class="tkplus">' + svg('plus') + '</span></button>').join('')).join('') + '</details>' : '');
}
// What the open card form holds right now, so it can come back after editing a ticket type
function cardDraft() { return { t: $('cn').value, owner: $('co').value, rule: $('crule').value, fund: +$('cfund').value || 0, self: $('cself').checked, daily: +$('cdaily').value || 0, ci: cardColor, ic: cardIcon, sel: new Set(CF.sel), id: CF.id }; }
// Rebuild each card's reward list from the ticket types applied to it (keeps redeem logic on c.tiers)
function applyTkt(cardIds) {
  const ks = tktList();
  [...new Set(cardIds)].forEach(id => { const c = one(id); if (!c) return; const tiers = ks.filter(k => (k.cards || []).includes(id)).map(k => ({ tk: k.id, n: +k.n, r: k.r, ic: tkIc(k), val: +k.val || 0, how: k.how || '', mo: +k.mo || 0, got: false })); if (JSON.stringify(tiers) !== JSON.stringify(c.tiers || [])) put('card', Object.assign(c, { tiers })); });
}
let KIC_SET = false, WK_FIRST = null;
function tktForm(k, back) {
  TKT_BACK = back || null; KIC = tkIc(k); KIC_SET = !!(k && k.ic);
  const cards = all('card'), on = new Set(k ? k.cards || [] : back && back.id ? [back.id] : []), mo = k ? +k.mo || 0 : 2;
  sheet('<h3>' + (k ? '修改票券類型' : '新增票券類型') + '</h3>' +
    '<div class="tprev" id="tprev"></div>' +
    '<label for="kr">票券名稱<small class="lhint">打字時會自動配圖示</small></label><input type="text" id="kr" maxlength="20" value="' + (k ? esc(k.r) : '') + '" placeholder="例如：按摩券">' +
    '<label for="kn">要幾枚章才能換</label><div class="inline">' + num('kn', k ? k.n : 5, 1, 99) + '<span>枚章</span></div>' +
    '<label for="kv">價值<small class="lhint">不填就是「心意無價」，約 1 枚 60 元</small></label><div class="inline money"><span>NT$</span><input type="number" id="kv" min="0" inputmode="numeric" value="' + (k && k.val ? k.val : '') + '" placeholder="心意無價"></div>' +
    '<label for="kh">內容</label><input type="text" id="kh" maxlength="24" value="' + (k ? esc(k.how || '') : '') + '" placeholder="例如：15 分鐘、一頓晚餐">' +
    '<label for="kw">為什麼有這張票券</label><textarea id="kw" rows="2" maxlength="40" placeholder="例如：謝謝你每天幫忙清貓砂">' + (k ? esc(k.why || '') : '') + '</textarea>' +
    '<label>兌換後多久內要用</label><input type="hidden" id="km" value="' + mo + '"><div class="chips wrap" id="kms">' + [[1, '1 個月'], [2, '2 個月'], [3, '3 個月'], [6, '半年'], [12, '1 年'], [0, '沒有期限']].map(([v, t]) => '<button type="button" class="' + (v === mo ? 'on' : '') + '" data-act="km-pick" data-k="' + v + '">' + t + '</button>').join('') + '</div>' +
    '<label>圖示</label><div class="icpick tkic">' + TK_IC.map(x => '<button type="button" data-act="kic" data-k="' + x + '" class="' + (x === KIC ? 'on' : '') + '" aria-label="' + x + '">' + svg(x) + '</button>').join('') + '</div>' +
    '<label>哪些集點卡可以換</label>' + (cards.length ? cards.map(c => '<label class="set tkcard"><span>' + esc(c.t) + '<small>' + esc(c.owner === 'us' ? '我們一起' : c.owner === ME ? '我的' : NAME[c.owner] + ' 的') + '</small></span><input type="checkbox" class="sw" data-kc="' + c.id + '"' + (on.has(c.id) ? ' checked' : '') + '></label>').join('') : '<p class="sub">還沒有集點卡</p>') + (back && !back.id ? '<p class="hint">也會套用到正在新增的這張卡</p>' : '') +
    '<p class="hint">只影響之後兌換的票券</p>' +
    (k ? '<button class="link delink" data-act="tkt-del" data-id="' + k.id + '">' + svg('trash') + '刪除這個票券類型</button>' : '') +
    '<div class="btns stick">' + (back ? '<button class="btn ghost" style="flex:1" data-act="tkt-back">返回集點卡</button>' : '') + '<button class="btn" style="flex:1" data-act="tkt-save" data-id="' + (k ? k.id : '') + '">儲存</button></div>');
  tprev();
}
function tprev() {
  const el = $('tprev'); if (!el) return; const r = $('kr').value.trim();
  if (!KIC_SET) { KIC = tkGuess(r); document.querySelectorAll('.tkic button').forEach(b => b.classList.toggle('on', b.dataset.k === KIC)); }
  const mo = +$('km').value || 0, bc = TKT_BACK ? PAL[TKT_BACK.ci] : (one([...document.querySelectorAll('[data-kc]')].filter(x => x.checked).map(x => x.dataset.kc)[0] || '') || {}).c;
  el.innerHTML = ticket({ id: 'pv', r: r || '票券名稱', ic: KIC, how: $('kh').value.trim(), val: +$('kv').value || 0, from: (+$('kn').value || 1) + ' 枚章換', c: bc || 'var(--or)', exp: mo ? addD(T0(), mo * 30) : '' }, true);
}
function tktManage() {
  const ks = tktList(), cards = all('card');
  // Group by card kind (cards sharing a name, e.g. both 感謝卡), in the order the cards are shown
  const order = ['感謝卡', '家事幫手卡'], names = [...new Set(cards.map(c => c.t))].sort((x, y) => (order.indexOf(x) + 1 || 9) - (order.indexOf(y) + 1 || 9));
  const whoOf = c => c.owner === 'us' ? '' : c.owner === ME ? '我' : NAME[c.owner];
  const row = (k, grp) => { const on = grp ? grp.filter(c => (k.cards || []).includes(c.id)) : [], part = grp && on.length < grp.length && grp.length > 1 ? on.map(whoOf).filter(Boolean).join('、') + ' 的卡' : '';
    return '<button class="hist tap tkrowbtn" data-act="tkt-edit" data-id="' + k.id + '">' + chip(tkIc(k), grp ? grp[0].c : CAT.stamp) + '<p class="two"><b>' + k.n + ' 枚 · ' + esc(k.r) + '</b><span>' + esc([tktMeta(k), part].filter(Boolean).join(' · ')) + '</span></p>' + svg('chev') + '</button>'; };
  let h = '';
  names.forEach(n => { const grp = cards.filter(c => c.t === n), ids = new Set(grp.map(c => c.id)), xs = ks.filter(k => (k.cards || []).some(id => ids.has(id)));
    h += '<div class="glabel">' + esc(n) + ' · ' + xs.length + '</div><div class="group">' + (xs.map(k => row(k, grp)).join('') || '<p class="sub" style="padding:12px 16px">這張卡還沒有票券</p>') + '</div>'; });
  const none = ks.filter(k => !(k.cards || []).some(id => one(id)));
  if (none.length) h += '<div class="glabel">沒有套用到卡片 · ' + none.length + '</div><div class="group">' + none.map(k => row(k, null)).join('') + '</div>';
  sheet('<h3>票券類型</h3><p class="sub" style="margin-top:-8px">每種票券要幾枚章、價值多少、可以在哪些卡上兌換</p>' + (h || '<div class="empty">還沒有票券類型</div>') + '<div class="btns"><button class="btn" style="flex:1" data-act="tkt-new">＋ 新增票券類型</button></div>');
}
// Settings rows read like a list of white cards, each with a line icon picked from its title
const SET_IC = [[/頭貼/, 'photo'], [/小窩|家的名字/, 'house'], [/名字|稱呼|^我$/, 'users'], [/通知/, 'bell'], [/家事/, 'house'], [/補貨/, 'box'], [/對方/, 'users'], [/感謝/, 'heart'], [/音效|聲音/, 'music'], [/集章|章/, 'star'], [/摘要|時間/, 'clock'], [/繳費|帳單|提前/, 'card'], [/配對碼/, 'key'], [/帳號|Email|密碼|登入/, 'key'], [/外觀|深色|主題/, 'moon'], [/介紹|關於/, 'smile'], [/登出|離開/, 'share']];
function setIcons() {
  document.querySelectorAll('#setbox .set, #setbox .setrow').forEach(r => {
    if (r.querySelector(':scope > .set-ic')) return;
    const sp = r.querySelector('span') || r, t = ((sp.firstChild && sp.firstChild.textContent) || sp.textContent || '').trim(), m = t === NAME[other(ME)] || t === NAME[ME] ? [0, 'users'] : SET_IC.find(([re]) => re.test(t));
    const i = document.createElement('span'); i.className = 'set-ic'; i.innerHTML = svg(m ? m[1] : 'tune'); r.insertBefore(i, r.firstChild);
  });
}
function openSettings() {
  if (ONLINE && !openSettings.busy) { openSettings.busy = true; refreshUser().finally(() => { openSettings.busy = false; if ($('sheet').classList.contains('on') && $('sheet').querySelector('#n1')) openSettingsNow(); }); }
  openSettingsNow();
}
function openSettingsNow() {
  const s = settings(), p = myPrefs(), chev = svg('chev').replace('<svg', '<svg style="width:18px;height:18px;stroke:var(--mut);fill:none;stroke-width:2"');
  const notifOn = typeof Notification !== 'undefined' && Notification.permission === 'granted';
  sheet('<h3>設定</h3><div id="setbox"><div class="glabel">頭貼</div><div class="group" style="padding:16px">' + avPicker() + '</div><div class="glabel">小窩和名字</div><div class="group"><label class="set" style="margin:0;color:var(--ink);font-size:15px"><span>小窩名稱<small>兩個人共用</small></span><input type="text" id="n0" maxlength="14" value="' + esc(s.homeName || '') + '" placeholder="我們的小窩" style="width:150px;min-height:38px"></label><label class="set" style="margin:0;color:var(--ink);font-size:15px"><span>我</span><input type="text" id="n1" maxlength="12" value="' + esc(NAME[ME]) + '" style="width:150px;min-height:38px"></label>' + (JOINED ? '<div class="set" data-act="nope" data-k="' + esc(NAME[other(ME)]) + ' 的名字由 ' + esc(NAME[other(ME)]) + ' 自己改"><span>' + esc(NAME[other(ME)]) + '<small>對方自己可以改</small></span></div>' : '<label class="set" style="margin:0;color:var(--ink);font-size:15px"><span>對方</span><input type="text" id="n2" maxlength="12" value="' + esc(NAME[other(ME)]) + '" style="width:150px;min-height:38px"></label>') + '</div>' +
    '<div class="glabel">這支手機的通知</div><div class="group"><button class="set" style="width:100%;border-left:0;border-right:0;border-top:0;background:none;text-align:left;padding:0" data-act="push"><span>' + (notifOn ? '通知已開啟' : '開啟通知') + '<small>' + (notifOn ? '重新連結這支手機' : '要先加到主畫面，iOS 16.4 以上') + '</small></span>' + chev + '</button>' +
    '<button class="set" style="width:100%;border-left:0;border-right:0;border-top:0;background:none;text-align:left;padding:0" data-act="push-check"><span>通知檢查<small>看兩支手機有沒有開，寄一則測試通知</small></span>' + chev + '</button>' +
    sw('p-chore', '家事到期', '摘要裡列出今天要做的', p.chore) + sw('p-supply', '補貨', '剩 3 天時列在摘要裡', p.supply) + sw('p-partner', '對方的動作', '蓋章、兌換、便利貼', p.partner) + sw('p-thanks', '感謝提醒', '每週日提醒說聲謝謝', p.thanks) + sw('p-sound', '音效', '點按、完成和蓋章時的聲音', soundOn()) + '<button type="button" class="setrow" data-act="snd-list"><span>試聽音效</span><b>每種動作一種聲音</b>' + svg('chev') + '</button></div>' +
    '<div class="glabel">集章規則</div><div class="group"><button type="button" class="setrow" data-act="easy-info"><span>家事怎麼集章</span><b>勾完請對方蓋</b>' + svg('chev') + '</button></div>' +
    '<div class="glabel">兩個人共用</div><div class="group"><label class="set" style="margin:0;color:var(--ink);font-size:15px"><span>每日摘要</span><input type="time" id="s-digest" value="' + esc(s.digest || '20:00') + '"></label><label class="set" style="margin:0;color:var(--ink);font-size:15px"><span>繳費提前提醒</span><select id="s-bill">' + [1, 3, 5, 7].map(n => '<option value="' + n + '"' + (Number(s.bill || 3) === n ? ' selected' : '') + '>' + n + ' 天前</option>').join('') + '</select></label></div>' +
    '</div>' + acctRow() + '<div class="glabel">其他</div><div class="group">' + (ONLINE ? '<div class="set"><span>配對碼<small>新手機或對方重新加入時用</small></span><b style="letter-spacing:.12em">' + esc(HOME.code || '') + '</b></div>' : '') + '<button class="set" style="width:100%;border:0;background:none;text-align:left;padding:0" data-act="ob-open"><span>重新看使用介紹</span>' + chev + '</button></div>' +
    (ONLINE ? '' : '<p class="demo">示範模式：資料只存在這支手機</p>'));
  setIcons();
}

/* ---------- onboarding ---------- */
const TPL_C = [['倒垃圾', { type: 'daily' }, 'b', false, 1], ['洗碗', { type: 'daily' }, 'd', false, 1], ['清貓砂', { type: 'daily' }, 'd', false, 1], ['洗衣服', { type: 'interval', n: 3 }, 'b', false, 1], ['晾衣服', { type: 'interval', n: 3 }, 'd', false, 1], ['拖地', { type: 'weekly', days: [3, 6] }, 'b', false, 2], ['換床單', { type: 'interval', n: 14 }, 'd', false, 2], ['刷浴室', { type: 'weekly', days: [0] }, 'd', true, 3], ['洗冷氣濾網', { type: 'interval', n: 90 }, null, true, 2], ['整理冰箱', { type: 'interval', n: 30 }, null, true, 2], ['擦窗戶', { type: 'interval', n: 60 }, null, true, 3], ['吸地板', { type: 'interval', n: 2 }, null, false, 1], ['洗瓶子', { type: 'daily' }, null, false, 1], ['換煙杯', { type: 'interval', n: 2 }, null, false, 1],
  ['大吸拖', { type: 'weekly', days: [6] }, null, true, 3], ['洗貓砂盆', { type: 'interval', n: 14 }, null, false, 3], ['剪貓指甲', { type: 'interval', n: 14 }, null, false, 2], ['剃頭髮', { type: 'interval', n: 21 }, null, false, 2], ['洗 Bong', { type: 'interval', n: 3 }, null, false, 1], ['洗廁所（客用）', { type: 'interval', n: 7 }, null, false, 3], ['洗廁所（主臥）', { type: 'interval', n: 7 }, null, false, 3], ['洗電風扇', { type: 'interval', n: 90 }, null, true, 3]];
const SGRP = [['貓咪', 'cat'], ['日用品', 'box'], ['盥洗', 'drop'], ['清潔', 'spark'], ['菸具', 'can']];
const TPL_S = [['貓砂', '貓咪', 14], ['飲水機濾芯', '貓咪', 30], ['貓罐頭', '貓咪', 10], ['貓飼料', '貓咪', 30], ['衛生紙', '日用品', 21], ['濾水壺濾心', '日用品', 60], ['垃圾袋', '日用品', 30], ['廚房紙巾', '日用品', 21],
  ['洗髮精', '盥洗', 60], ['潤髮乳', '盥洗', 60], ['沐浴乳', '盥洗', 45], ['洗面乳', '盥洗', 45], ['牙膏', '盥洗', 45], ['牙刷', '盥洗', 90],
  ['洗碗精', '清潔', 45], ['菜瓜布', '清潔', 30], ['洗衣精', '清潔', 40], ['洗衣球', '清潔', 40], ['浴室清潔劑', '清潔', 60], ['通水管劑', '清潔', 90],
  ['丙酮', '菸具', 60], ['Paper', '菸具', 14], ['菸草', '菸具', 14], ['紙濾嘴', '菸具', 21]];
const LV = [[1, '輕鬆'], [2, '普通'], [3, '費力']];
// how long a chore takes on the timeline: 輕鬆 15 min, 普通 30, 費力 60, 大掃除 90
const chDur = c => c.big ? 90 : [15, 30, 60][Math.min(3, Math.max(1, +c.lv || 1)) - 1];
const easyN = () => Math.max(2, Math.min(10, +settings().easyN || 3));
const myTally = () => all('tally').find(t => t.who === ME);
const chEasy = c => +c.lv === 1 || (c.f && c.f.type === 'daily');
const chRw = c => c.rw === 'no' ? 'no' : c.rwSet ? (c.rw === 'pt' ? 'pt' : 'st') : c.rw === 'pt' || chEasy(c) ? 'pt' : 'st';
const chSt = c => Math.max(1, Math.min(5, +c.st || +c.lv || 1));
/* chore stamps: whoever ticks a chore off earns its value on their own 家事幫手卡, whoever it was assigned to.
   Parts of a stamp pile up on the card and turn into a stamp by themselves. Values are in twelfths of a stamp. */
/* stamps per chore: whole stamps plus an optional part, e.g. 1 + 1/2 */
const vParts = v => { v = Math.max(0, +v || 0); return [Math.min(3, Math.floor(v / 12)), v % 12]; };
const vFr = f => { const l = [[0, '不加'], [4, '＋1/3'], [6, '＋1/2']]; if (f && !l.some(x => x[0] === f)) l.push([f, '＋' + frac(f)]); return l; };
const vTot = v => +v ? '每次 ' + frac(+v) + ' 枚' : '不蓋章';
function vPick(v) {
  const [w, f] = vParts(v);
  return '<div id="iv" data-v="' + (w * 12 + f) + '"><small class="vlab">整枚</small><div class="seg" id="ivw">' + [[0, '0'], [1, '1'], [2, '2'], [3, '3']].map(o => '<button type="button" class="' + (o[0] === w ? 'on' : '') + '" data-act="vw" data-k="' + o[0] + '">' + o[1] + '</button>').join('') + '</div>' +
    '<small class="vlab">再加零頭</small><div class="seg" id="ivf">' + vFr(f).map(o => '<button type="button" class="' + (o[0] === f ? 'on' : '') + '" data-act="vf" data-k="' + o[0] + '">' + o[1] + '</button>').join('') + '</div><p class="vtot" id="ivt">' + vTot(w * 12 + f) + '</p></div>';
}
const V_OPTS = [[0, '不算'], [4, '1/3'], [6, '1/2'], [12, '1'], [24, '2'], [36, '3']];
const vDef = lv => (+lv || 1) === 1 ? 4 : 12 * ((+lv || 1) - 1);
const chV = c => c.v != null ? Math.max(0, +c.v || 0) : chRw(c) === 'no' ? 0 : chRw(c) === 'pt' ? Math.max(1, Math.round(12 / easyN())) : 12 * chSt(c);
const gcd = (a, b) => b ? gcd(b, a % b) : a;
// compact form for tight one-line spots: 1又1/2 → 1½, 1/3 → ⅓
const UF = { 2: '⅙', 3: '¼', 4: '⅓', 6: '½', 8: '⅔', 9: '¾', 10: '⅚' };
const fracC = u => { u = Math.max(0, Math.round(u)); const w = Math.floor(u / 12), r = u % 12; if (!r) return String(w); return UF[r] ? (w ? w + '\u00a0' : '') + UF[r] : frac(u); }; // a gap between whole and fraction: 2 ½
const frac = u => { u = Math.max(0, Math.round(u)); const w = Math.floor(u / 12), r = u % 12; if (!r) return String(w); const g = gcd(r, 12), f = r / g + '/' + 12 / g; return w ? w + '又' + f : f; };
const helpCard = who => cardOf(who, '家事幫手卡');
const partOf = who => { const c = helpCard(who); return c ? potMax(c) : 0; };
async function earn(who, ch) {
  const u = chV(ch), card = helpCard(who); if (!u || !card) return null;
  const s0 = snap(card.id), t = all('tally').find(x => x.who === who), t0 = t && +t.n > 0 ? snap(t.id) : null;
  let tot = (+card.part || 0) + u;
  if (t0) { tot += Math.round(+t.n * 12 / easyN()); await put('tally', Object.assign({}, t, { n: 0 })); }
  const got = Math.floor(tot / 12), before = (card.stamps || []).length, add = Array.from({ length: got }, () => ({ id: uuid(), by: who, auto: true, why: u >= 12 ? ch.t : '家事累積滿 1 枚', day: T0() }));
  card.part = tot % 12; card.stamps = [...(card.stamps || []), ...add]; await put('card', card);
  const tier = (card.tiers || []).filter(x => x.n > before && x.n <= card.stamps.length).pop();
  return { u, got, part: card.part, idx: card.stamps.length, card, tier, undo: () => { unsnap(s0); if (t0) unsnap(t0); } };
}
const earnMsg = e => e.got ? '自動蓋上 ' + e.got + ' 枚章，現在 ' + e.idx + ' 枚' + (e.tier ? '，可以換「' + e.tier.r + '」了' : e.part ? '，還累積 ' + frac(e.part) : '') : '+' + frac(e.u) + ' 枚，累積 ' + frac(e.part) + '，再 ' + frac(12 - e.part) + ' 滿一枚';
const OB = { step: 0, path: 'create', c: TPL_C.map(t => ({ on: t[0] !== '擦窗戶', own: t[2] })), s: TPL_S.map(t => ({ on: true })), err: '', busy: false, home: '', cc: [], sc: [] };
const INTRO = [['house', 'var(--or)', '一起把家顧好', '每天各自的家事、週末的大掃除、貓咪和日用品補貨、每月的固定支出，都放在同一個地方，時間到了會提醒。'], ['star', 'var(--pink)', '幫忙會被看見', '不分誰負責，誰有空誰做。做完往右一滑，App 會自動請對方幫你蓋章，集滿就能換成票券。'], ['heart', 'var(--peri)', '說不出口的，貼一張', '便利貼、感謝卡、票券夾和和好紀錄，讓平常的小心意有地方放。']];
// steps: 0-2 intro, 3 choose, create: 4 names, 5 chores, 6 supplies, 7 code ; join: 10 code entry
function ob() {
  const o = $('ob'), s = OB.step; let body = '', next = '下一步', back = s > 0 && s !== 7, dots = s <= 7 && s !== 3;
  if (s < 3) { const it = INTRO[s]; body = '<div class="intro"><span class="ic big-ic" style="--c:' + it[1] + '">' + svg(it[0]) + '</span><h2>' + it[2] + '</h2><p>' + it[3] + '</p></div>'; }
  else if (s === 3) { body = '<div class="intro"><h2>開始使用</h2><p>一個人建立「我們的家」，另一個人用配對碼加入。</p><div class="choice" style="margin-top:24px"><button class="act" data-act="ob-path" data-k="create">' + chip('house', 'var(--or)') + '<b>建立我們的家</b><span>第一次使用，由我來設定</span></button><button class="act" data-act="ob-path" data-k="join">' + chip('key', 'var(--peri)') + '<b>我有配對碼</b><span>對方已經建好了，我要加入</span></button></div><button class="link" style="margin-top:18px" data-act="ob-path" data-k="login">已經綁定過 Email？登入</button></div>'; next = ''; }
  else if (s === 4) body = '<div class="step-h">幫小窩取個名字</div><p class="step-p">之後都可以在設定裡改。印章上會蓋名字的第一個字。</p><label for="o0">小窩名稱</label><input type="text" id="o0" maxlength="14" value="' + esc(OB.home) + '" placeholder="例如：我們的小窩"><label for="o1">我的名字</label><input type="text" id="o1" maxlength="12" value="' + esc(NAME.d) + '" placeholder="例如：Darcy"><label for="o2">對方的名字</label><input type="text" id="o2" maxlength="12" value="' + esc(NAME.b) + '" placeholder="例如：Brian"><div class="err">' + esc(OB.err) + '</div>';
  else if (s === 5) {
    const tile = (t, idx, on, ic, kind) => '<button class="tg' + (on ? ' on' : '') + '" data-act="ob-tg" data-k="' + kind + '" data-i="' + idx + '">' + svg(ic) + '<span>' + esc(t) + '</span></button>';
    const G = [['日常', t => !t[3] && (t[1].type === 'daily')], ['每週幾次', t => !t[3] && t[1].type !== 'daily' && !(t[1].type === 'interval' && t[1].n > 7)], ['定期大掃除', t => t[3] || (t[1].type === 'interval' && t[1].n > 7)]];
    body = '<div class="step-h">你們家有哪些家事？</div><p class="step-p">點選要放進來的。誰做、多久一次，之後在家務頁再調。</p>' +
      G.map(([g, f]) => '<div class="tglabel">' + g + '</div><div class="tgs">' + TPL_C.map((t, idx) => f(t) ? tile(t[0], idx, OB.c[idx].on, look(t[0], 'house', '')[0], 'c') : '').join('') + '</div>').join('') +
      '<div class="tglabel">自己加的</div><div class="tgs">' + OB.cc.map((t, idx) => tile(t.t, idx, t.on, look(t.t, 'house', '')[0], 'cc')).join('') + '</div>' +
      '<div class="addrow"><input type="text" id="obadd" maxlength="16" placeholder="例如：澆花、餵魚"><button class="btn soft" data-act="ob-add" data-k="c">' + svg('plus') + '加入</button></div>';
  }
  else if (s === 6) { body = '<div class="step-h">要提醒哪些補貨？</div><p class="step-p">先抓大概的天數，之後會自動學你們的速度。</p>' +
      SGRP.map(([g, ic]) => '<div class="tglabel">' + g + '</div><div class="tgs">' + TPL_S.map((t, idx) => t[1] === g ? '<button class="tg sup' + (OB.s[idx].on ? ' on' : '') + '" data-act="ob-tg" data-k="s" data-i="' + idx + '">' + svg(look(t[0], ic, '')[0]) + '<span>' + esc(t[0]) + '</span></button>' : '').join('') + '</div>').join('') +
      '<div class="tglabel">自己加的</div><div class="tgs">' + OB.sc.map((t, idx) => '<button class="tg sup' + (t.on ? ' on' : '') + '" data-act="ob-tg" data-k="sc" data-i="' + idx + '">' + svg(look(t.t, 'box', '')[0]) + '<span>' + esc(t.t) + '</span></button>').join('') + '</div>' +
      '<div class="addrow"><input type="text" id="obadd" maxlength="16" placeholder="例如：洗衣球、咖啡豆"><button class="btn soft" data-act="ob-add" data-k="s">' + svg('plus') + '加入</button></div><div class="err">' + esc(OB.err) + '</div>'; next = OB.busy ? '建立中…' : '建立小窩'; }
  else if (s === 7) { body = '<div class="intro"><span class="ic big-ic" style="--c:var(--lime)">' + svg('users') + '</span><h2>邀請 ' + esc(NAME.b) + ' 加入</h2>' + (settings().homeName ? '<p style="margin-bottom:10px">小窩：' + esc(settings().homeName) + '</p>' : '') + (ONLINE ? '<p>請 ' + esc(NAME.b) + ' 用 iPhone 的 Safari 打開同一個網址，選「我有配對碼」，輸入：</p><div class="code">' + esc(HOME.code) + '</div><div class="btns"><button class="btn soft" style="flex:1" data-act="invite">' + svg('share').replace('<svg', '<svg style="width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;vertical-align:-3px;margin-right:6px"') + '傳給 ' + esc(NAME.b) + '</button></div>' : '<p>目前是示範模式，資料只存在這支手機。接上雲端之後，這裡會顯示 6 位數配對碼。</p>') + '<p style="margin-top:18px;font-size:14px">小提示：在 Safari 按「分享 → 加入主畫面」，就能像 App 一樣打開並收到通知。</p></div>'; next = '開始使用'; }
  else if (s === 11) { body = '<div class="step-h">登入</div><p class="step-p">用綁定過的 Email 和密碼，回到原本的小窩。</p><label for="l1">Email</label><input type="email" id="l1" autocomplete="username" inputmode="email" placeholder="you@example.com"><label for="l2">密碼</label><input type="password" id="l2" autocomplete="current-password" placeholder="至少 6 個字"><div class="err">' + esc(OB.err) + '</div>'; next = OB.busy ? '登入中…' : '登入'; dots = false; }
  else if (s === 10) { body = '<div class="step-h">輸入配對碼</div><p class="step-p">請對方在設定裡看配對碼，或看他傳給你的訊息。</p><label for="j1">配對碼</label><input type="text" id="j1" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="6 位數字" style="font-size:22px;letter-spacing:.2em;text-align:center"><label for="j2">我的名字</label><input type="text" id="j2" maxlength="12" placeholder="例如：Brian"><div class="err">' + esc(OB.err) + '</div>'; next = OB.busy ? '加入中…' : '加入'; dots = false; }
  const total = 8;
  o.innerHTML = (s < 3 ? '<button class="link skip" data-act="ob-skip">略過介紹</button>' : '<div style="min-height:36px"></div>') + '<div class="body">' + body + '</div><div class="foot"><div class="dots">' + (dots ? Array.from({ length: total }, (_, i) => '<i class="' + (i === s ? 'on' : '') + '"></i>').join('') : '') + '</div><div style="display:flex;gap:8px">' + (back ? '<button class="btn ghost" data-act="ob-back">上一步</button>' : '') + (next ? '<button class="btn" data-act="ob-next"' + (OB.busy ? ' disabled' : '') + '>' + next + '</button>' : '') + '</div></div>';
  o.classList.add('on'); document.body.classList.add('obon'); scrollTo(0, 0); fitMode();
}
function obSave() {
  if (OB.step === 4) { OB.home = $('o0').value.trim(); NAME.d = $('o1').value.trim(); NAME.b = $('o2').value.trim(); }
}
async function ensureAuth() {
  const { data: { session } } = await sb.auth.getSession();
  if (session) return session.user;
  const { data, error } = await sb.auth.signInAnonymously();
  if (error) throw new Error('登入失敗：' + error.message);
  return data.user;
}
async function obCreate() {
  OB.busy = true; OB.err = ''; ob();
  try {
    if (ONLINE) {
      await ensureAuth();
      const { data, error } = await sb.rpc('create_home', { my_name: NAME.d });
      if (error) throw new Error(error.message);
      HOME = { id: data.home_id, code: data.code }; ME = 'd';
    } else { HOME = { id: 'local', code: '------' }; ME = 'd'; LS.set('home', HOME); LS.set('names', NAME); }
    const t0 = T0();
    await put('settings', { homeName: OB.home || '我們的小窩', digest: '20:00', bill: 3, partnerName: NAME.b, prefs: {} });
    for (let i = 0; i < TPL_C.length; i++) { const t = TPL_C[i], x = OB.c[i]; if (!x.on) continue; await put('chore', { t: t[0], f: JSON.parse(JSON.stringify(t[1])), owner: null, rot: false, big: t[3], lv: t[4] || 1, st: t[4] || 1, v: vDef(t[4]), next: t[1].type === 'daily' ? t0 : nextDate(t[1], t0, false), by: 'd' }); }
    for (const x of OB.cc) if (x.on) await put('chore', { t: x.t, f: { type: 'weekly', days: [6] }, owner: null, rot: false, big: false, next: nextDate({ type: 'weekly', days: [6] }, t0, true), by: 'd' });
    for (const x of OB.sc) if (x.on) await put('supply', { t: x.t, g: '日用品', every: 30, lastAt: t0, dates: [], auto: true });
    for (let i = 0; i < TPL_S.length; i++) { const t = TPL_S[i]; if (!OB.s[i].on) continue; await put('supply', { t: t[0], g: t[1], every: t[2], lastAt: t0, dates: [], auto: true }); }
    const CARDS = [['家事幫手卡', 'd', 'var(--peach)', [[5, '手搖飲一杯'], [10, '選週末晚餐'], [20, '免洗碗一週']]], ['家事幫手卡', 'b', 'var(--peach)', [[5, '按摩 15 分鐘'], [10, '打一整晚電動不被念']]], ['感謝卡', 'd', 'var(--pink)', [[10, '一封手寫信']]], ['感謝卡', 'b', 'var(--pink)', [[10, '一封手寫信']]], ['就愛卡', 'us', 'var(--lilac)', [[10, '週末散步小約會'], [30, '一起去外縣市玩']]]];
    for (const c of CARDS) await put('card', { t: c[0], owner: c[1], c: c[2], tiers: c[3].map(([n, r]) => ({ n, r, got: false })), stamps: [] });
    OB.busy = false; OB.step = 7; ob();
    afterEnter();
    if (ONLINE) { LS.set('home', HOME); LS.set('me', ME); await loadMembers(); subscribe(); }
  } catch (e) { OB.busy = false; OB.err = e.message.includes('anonymous') ? '雲端還沒開啟匿名登入，請先完成設定步驟' : e.message; OB.step = 6; ob(); }
}
async function obJoin() {
  const code = $('j1').value.replace(/\D/g, ''), name = $('j2').value.trim();
  if (code.length !== 6 || !name) { OB.err = '請輸入 6 位數配對碼和名字'; ob(); return; }
  if (!ONLINE) { OB.err = '示範模式不能配對，接上雲端後才能使用'; ob(); return; }
  OB.busy = true; OB.err = ''; ob(); $('j1').value = code; $('j2').value = name;
  try {
    await ensureAuth();
    const { data, error } = await sb.rpc('join_home', { p_code: code, my_name: name });
    if (error) throw new Error(/not found/.test(error.message) ? '找不到這組配對碼' : /full/.test(error.message) ? '這個家已經有兩個人了；如果是你換手機，名字要和原本一樣' : error.message);
    await enterHome({ home_id: data.home_id, slot: data.slot });
    OB.busy = false; obClose(); LS.set('ob', 1); toast('加入成功，歡迎回家'); stampFx(ini(ME), ME === 'd' ? 'var(--or)' : 'var(--peri)', '歡迎加入');
  } catch (e) { OB.busy = false; OB.err = e.message; ob(); }
}
async function obLogin() {
  const em = $('l1').value.trim(), pw = $('l2').value;
  if (!em || pw.length < 6) { OB.err = '請輸入 Email 和至少 6 個字的密碼'; ob(); $('l1').value = em; return; }
  if (!ONLINE) { OB.err = '示範模式不能登入'; ob(); return; }
  OB.busy = true; OB.err = ''; ob(); $('l1').value = em;
  try {
    const { data, error } = await sb.auth.signInWithPassword({ email: em, password: pw });
    if (error) throw new Error(/Invalid login/.test(error.message) ? 'Email 或密碼不對' : /not confirmed/i.test(error.message) ? '這個 Email 還沒確認，先到信箱點確認信' : error.message);
    const { data: m } = await sb.from('members').select('home_id,slot').eq('user_id', data.user.id).maybeSingle();
    if (!m) throw new Error('這個帳號還沒有加入小窩');
    await enterHome(m); OB.busy = false; obClose(); LS.set('ob', 1); toast('歡迎回來');
  } catch (e) { OB.busy = false; OB.err = e.message; ob(); $('l1').value = em; }
}
/* account: an anonymous session lives only in this browser's storage. Binding an email + password
   turns the same user into a permanent one, so any phone or browser can log back into the same seat. */
let USER = null;
async function refreshUser() { if (!ONLINE) return null; const { data } = await sb.auth.getUser(); USER = data && data.user; return USER; }
function acctRow() {
  if (!ONLINE) return '';
  const u = USER, bound = u && u.email && !u.is_anonymous, pending = u && u.new_email;
  return '<div class="glabel">帳號</div><div class="group">' + (bound
    ? '<div class="set"><span>' + esc(u.email) + '<small>換手機或瀏覽器時用這個登入</small></span>' + svg('check').replace('<svg', '<svg style="width:20px;height:20px;stroke:var(--ok);fill:none;stroke-width:2.2"') + '</div><button class="set" style="width:100%;border:0;background:none;text-align:left;padding:0" data-act="acct-pw"><span>更改密碼</span></button><button class="set" style="width:100%;border:0;background:none;text-align:left;padding:0;color:var(--coral)" data-act="acct-out"><span>登出這支手機</span></button>'
    : '<button class="set" style="width:100%;border:0;background:none;text-align:left;padding:0" data-act="acct-bind"><span>' + (pending ? '等你到信箱確認' : '綁定 Email 帳號') + '<small>' + (pending ? esc(pending) + ' · 點信裡的連結就完成' : '沒綁定的話，換手機或清掉瀏覽器資料就要重新配對') + '</small></span>' + svg('chev').replace('<svg', '<svg style="width:18px;height:18px;stroke:var(--mut);fill:none;stroke-width:2"') + '</button>') + '</div>';
}
function obClose() { $('ob').classList.remove('on'); document.body.classList.remove('obon'); fitMode(); }
/* Pages scroll the document itself so in-app browsers (Threads, IG) see real scrolling.
   A page that fits in one screen gets a 1px-taller document kept at scrollY=1, so a downward
   swipe is never read as "pull down to close". Long pages are left alone so they scroll freely. */
function fitMode() {
  const H = document.documentElement; H.classList.remove('fs');
  requestAnimationFrame(() => { if (H.scrollHeight <= innerHeight + 1) { H.classList.add('fs'); if (scrollY < 1) scrollTo(0, 1); } });
}
addEventListener('scroll', () => { if (document.documentElement.classList.contains('fs') && scrollY < 1) scrollTo(0, 1); }, { passive: true });
// back to top: an arrow appears once you have scrolled more than a screen down
(() => { const b = document.createElement('button'); b.id = 'totop'; b.setAttribute('aria-label', '回到最上面'); b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7"/></svg>'; document.body.appendChild(b);
  b.addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));
  const upd = () => b.classList.toggle('on', scrollY > innerHeight * 0.9 && !document.body.classList.contains('obon')); addEventListener('scroll', upd, { passive: true }); })();
addEventListener('resize', () => fitMode());
/* docks: hide on scroll down, show on scroll up (or near the top / bottom) */
let dockY = scrollY, dockAcc = 0, dockQ = 0;
function dock(on) { document.body.classList.toggle('dock-off', !on); }
addEventListener('scroll', () => {
  if (dockQ) return;
  dockQ = requestAnimationFrame(() => {
    dockQ = 0; const y = Math.max(0, scrollY), d = y - dockY; dockY = y; document.body.classList.toggle('hmini', y > 64);
    if (document.body.classList.contains('obon') || $('sheet').classList.contains('on')) return;
    dockAcc = (d > 0) === (dockAcc > 0) ? dockAcc + d : d;
    const end = y + innerHeight >= document.documentElement.scrollHeight - 4;
    if (y < 40) dock(true);
    else if (dockAcc > 14) dock(false);
    else if (dockAcc < -10 && !end) dock(true);
  });
}, { passive: true });
function afterEnter() { LS.set('ob', 1); }

/* ---------- actions ---------- */
const QUICK = ['冰箱有吃的給你', '今天辛苦了', '記得帶傘', '我愛你', '晚餐我來買', '早點睡'];
const THX = ['謝謝你煮飯', '謝謝你等我', '謝謝你照顧咪咪', '謝謝你今天陪我'];
const cardOf = (owner, t) => all('card').find(c => c.owner === owner && c.t === t) || all('card').find(c => c.owner === owner);
/* Laundry is one flow in three steps: 洗衣服 and 晾衣服 happen the same day, 收衣服 the day after 晾衣服. */
function laundryChain(c, day, made) {
  const L = all('chore'), find = re => L.find(x => x.id !== c.id && re.test(x.t)), set = (x, next) => { if (!x || x.next === next) return; const s0 = snap(x.id); made.push(() => unsnap(s0)); x.next = next; put('chore', x); };
  if (/洗衣服/.test(c.t)) set(find(/晾衣|曬衣/), day);
  if (/晾衣|曬衣/.test(c.t)) { set(find(/收衣/), addD(day, 1)); const w = find(/洗衣服/); if (w && w.next <= day) set(w, c.next); }
}
async function completeChore(id, day) {
  day = day || T0();
  const c = one(id); if (!c) return; sfx('done');
  const s0 = snap(id), made = [], o = c.owner, nx = nextDate(c.f, day, false);
  made.push(log(look(c.t, 'house', '')[0], c.t + (o === 'us' ? '（一起的）' : o && o !== ME ? '（' + NAME[o] + ' 的）' : ''), 'chore', c.id, { prev: prevOf(c), day }));
  await moveOn(c, day, ME); laundryChain(c, day, made);
  const P = other(ME), both = o === 'us', full = chV(c), u = both ? Math.ceil(full / 2) : full, card = helpCard(ME);
  if (u && card) made.push(await put('req', { type: 'stamp', from: ME, to: P, card: card.id, u, chore: c.id, text: c.t, day }));
  // A chore done together splits its stamps: my half waits for the partner as usual, theirs goes straight onto their card.
  let pe = null; if (both && full > 1) { pe = await earn(P, Object.assign({}, c, { v: Math.floor(full / 2) })); if (pe) made.push(() => pe.undo()); }
  const undo = () => { unsnap(s0); made.forEach(x => typeof x === 'function' ? x() : del(x)); setTimeout(render, 50); };
  if (u && card && pe) { ping(NAME[ME] + ' 和你一起做了' + c.t, '章平分，你那份已經蓋上了'); toast('一起完成！章平分，' + NAME[P] + ' 那份已蓋上，你這份等 ' + NAME[P] + ' 蓋', undo); }
  else if (u && card) { ping(NAME[ME] + ' 做了' + c.t, '幫 ' + NAME[ME] + ' 蓋 ' + frac(u) + ' 枚章'); toast('完成！已請 ' + NAME[P] + ' 幫你蓋 ' + frac(u) + ' 枚章', undo); }
  else toast(day < T0() ? '補記了 ' + md(day) + ' 做的' + c.t : nx === null ? '完成，這件一次性的家事結束了' : '完成，下次是 ' + md(nx) + (c.rot && o && o !== 'us' ? '，換 ' + NAME[other(o)] : ''), undo);
  haptic(); render();
}
/* the partner did it and told me out loud: I tick it off in their name and stamp right away, no request from them needed */
const pEarns = c => chV(c) > 0;
async function completeFor(id) {
  const c = one(id); if (!c) return; const P = other(ME), card = helpCard(P);
  if (!chV(c) || !card) { sfx('done'); const un = await markFor(c); haptic(); render(); toast('記下了：' + NAME[P] + ' 做了' + c.t, () => { un(); setTimeout(render, 50); }); return; }
  tab = 'cards'; render(); stampSheet(card, 'give', null, null, c.id);
}
const A = {
  async 'ask-undo'(e) { const r = await fresh(e.dataset.id); if (!r) { toast('對方已經處理好了'); render(); return; } del(r.id); toast('收回了：' + r.text, () => undel(r.id)); haptic(); },
  'due-list'() {
    const t0 = T0(), due = all('chore').filter(c => left(c.next) <= 0).sort(choreOrder), P = other(ME);
    const done = all('hist').filter(x => x.type === 'chore' && x.day === t0).sort(byNewest);
    const grp = [['你的', due.filter(c => c.owner === ME)], ['一起', due.filter(c => c.owner === 'us')], ['誰有空', due.filter(c => c.owner !== ME && c.owner !== 'us' && c.owner !== P)], [NAME[P] + ' 的', due.filter(c => c.owner === P)]].filter(g => g[1].length);
    const body = grp.map(g => '<div class="glabel">' + esc(g[0]) + ' · ' + g[1].length + '</div><div class="list">' + g[1].map(choreRow).join('') + '</div>').join('') +
      (done.length ? '<div class="glabel">今天做完的 · ' + done.length + '</div><div class="group">' + done.map(h => histRow(h).replace(/<time>[^<]*<\/time><\/div>$/, '<button class="btn sm ghost hundo" data-act="hist-undo" data-id="' + h.id + '">撤銷</button></div>')).join('') + '</div>' : '');
    sheet('<h3>今天的家事</h3><div class="duesh">' + (body || '<div class="empty" style="background:none">今天沒有排家事</div>') + '</div><div class="btns"><button class="btn ghost" style="flex:1" data-go="chore">看全部家事</button></div>');
  },
  'his-open'() { hisOpen = !hisOpen; render(); },
  close() { close(); },
  'm-for'(e) { close(); completeFor(e.dataset.id); },
  'row-edit'(e) { closeRow(); openItem(e.dataset.k, e.dataset.id); },
  'row-del'(e) { closeRow(); A.del(e); },
  'm-done'(e) { close(); completeChore(e.dataset.id); },
  'm-claim'(e) { close(); A.claim(e); },
  'm-restock'(e) { close(); A.restock(e); },
  'm-paid'(e) { close(); A.paid(e); },
  'm-heart'(e) { close(); const n = one(e.dataset.id); if (!n) return; n.heart = !n.heart; n.heartAt = n.heart ? new Date().toISOString() : null; put('note', n); if (n.heart) { haptic(); ping(NAME[ME] + ' 回了你一個愛心', n.text); toast('回了一個愛心'); } },
  snooze(e) { close(); closeRow(); const c = one(e.dataset.id); if (!c) return; const s0 = snap(c.id), t0 = T0(); c.next = addD(c.next > t0 ? c.next : t0, 1); put('chore', c); toast(c.t + ' 延到 ' + md(c.next), () => unsnap(s0)); haptic(); },
  handover(e) { close(); const c = one(e.dataset.id); if (!c) return; const s0 = snap(c.id); c.owner = other(c.owner); put('chore', c); if (c.owner !== ME) ping(NAME[ME] + ' 把一件家事交給你', c.t); toast('交給 ' + NAME[c.owner] + ' 了', () => unsnap(s0)); haptic(); },
  'open-card'(e) { openCard(e.dataset.id); },
  /* take back a finished chore: it is due again as before, its record goes, and a stamp request not yet stamped is withdrawn */
  'hist-undo'(e) {
    const h = one(e.dataset.id); if (!h || h.type !== 'chore') return;
    if (!($('shb') && $('shb').querySelector('.duesh'))) close();
    const ent = h.ref && ENTS.get(h.ref), c = ent ? ent.data : null, s0 = h.ref ? snap(h.ref) : null, wasDel = ent && ent.deleted;
    const rq = all('req').find(r => r.type === 'stamp' && r.chore === h.ref && r.day === h.day && (r.from === h.who || r.from === ME));
    if (c) {
      const p = h.prev || { next: h.day < c.next ? h.day : c.next, owner: c.owner, last: null, claimed: null };
      const c2 = Object.assign({}, c, { next: p.next, owner: p.owner, last: p.last }); if (p.claimed) c2.claimed = p.claimed; else delete c2.claimed;
      if (wasDel) undel(h.ref); put('chore', c2);
    }
    if (rq) del(rq.id); del(h.id);
    const stamped = !rq && c && chV(c) > 0 && h.who === ME;
    toast('撤銷了：' + (c ? c.t : h.text) + (stamped ? '。章已經蓋了，要撤銷請到集點卡點那枚章' : ''), () => { if (s0) unsnap(s0); if (wasDel) del(h.ref); undel(h.id); if (rq) undel(rq.id); setTimeout(render, 50); });
    haptic(); render();
  },
  'ask-info'(e) {
    const r = one(e.dataset.id); if (!r) return; const u = reqU(r), ch = r.chore && one(r.chore), card = one(r.card), mine = r.from === ME, r12 = u % 12, d = r12 ? denOf(r12) : 0;
    const legacy = !r.chore && /輕鬆家事/.test(r.text || '');
    const pot = d && card ? potList(card).find(p => p.d === d) : null;
    const rows = [['想要', frac(u) + ' 枚章'], ['誰做的', NAME[r.from]], ['蓋在', card ? card.t + '（' + label2(card.owner) + '）' : '—']];
    if (ch) rows.push(['家事', ch.t + ' · ' + freqTxt(ch.f)]);
    const dv = r.day || T0();
    const dayEd = '<label>什麼時候做的<small class="lhint">點一下就改好</small></label><div class="chips wrap dayp adq" data-id="' + r.id + '">' + [[0, '今天'], [1, '昨天'], [2, '前天'], ['x', '更早…']].map(o => '<button type="button" data-act="ad-q" data-id="' + r.id + '" data-k="' + o[0] + '">' + o[1] + '</button>').join('') + '</div><div id="adcal"' + (dv < addD(T0(), -2) ? '' : ' hidden') + '>' + calGrid('ad', dv, null, true) + '</div>';
    sheet('<h3>' + esc(r.text) + '</h3><div class="group kv">' + rows.map(x => '<div class="kvr"><span>' + x[0] + '</span><b>' + esc(x[1]) + '</b></div>').join('') + '</div>' + dayEd +
      (d ? '<p class="hint">這件是 1/' + d + ' 枚，蓋了之後和其他 1/' + d + ' 的家事一起湊，不會跟其他分數混在一起。' + (pot ? '目前 1/' + d + ' 那組已有 ' + pot.k + ' 件，再 ' + pot.left + ' 件滿一枚。' : '') + '</p>' : '') +
      (legacy ? (askItems(r) ? '<div class="glabel">換這枚章的 ' + askItems(r).length + ' 件輕鬆家事</div>' + itemList(askItems(r)) + (askItems(r)[0].guess ? '<p class="hint">舊版沒有直接存這份清單，這是照家事紀錄找出來的。</p>' : '') : '<p class="hint">這是舊版的「輕鬆家事累積」，找不到對應的家事紀錄。</p>') : '') +
      (mine ? '<div class="btns"><button class="btn ghost danger" style="flex:1" data-act="ask-undo2" data-id="' + r.id + '">收回這個請求</button></div>' : ''));
    adSync(dv);
  },
  'ad-q'(e) { const k = e.dataset.k; if (k === 'x') { $('adcal').hidden = !$('adcal').hidden; return; } setAskDay(e.dataset.id, addD(T0(), -k)); },
  'ask-undo2'(e) { close(); A['ask-undo'](e); },
  'pot-info'(e) {
    const c = one(e.dataset.id); if (!c) return; const l = potList(c);
    sheet('<h3>還沒湊滿的章</h3><p class="sub" style="margin-top:-6px">1/3 和 1/2 分開算，各自湊滿 1 枚就自動蓋上。</p>' + (l.map(p => '<div class="glabel">1/' + p.d + ' · ' + p.k + '/' + p.d + '，再 ' + p.left + ' 件</div><div class="group">' + p.items.map(it => '<div class="brow"><span>' + esc(it.t) + '</span><small>' + (it.day ? md(it.day) : '') + '</small><b>' + svg('star') + frac(it.u) + '</b></div>').join('') + '</div>').join('') || '<div class="empty" style="background:none">目前沒有累積</div>'));
  },
  'stamp-info'(e) {
    const c = one(e.dataset.id), i = +e.dataset.i; if (!c) return; const st = (c.stamps || [])[i]; if (!st) return; const mine = st.by === ME || st.auto, d = parse(st.day);
    sheet('<h3>第 ' + (i + 1) + ' 枚章</h3><div class="stampview" style="--c:' + c.c + '"><div class="seal still"><b>' + svg('star') + '</b><small>' + (d.getMonth() + 1) + '.' + d.getDate() + '</small></div><b class="sv-t">' + stampAv(c, st) + esc(stampWhy(c, st)) + '</b><span>' + esc(stampBy(c, st)) + ' · ' + esc(c.t) + '</span></div>' + stampSrc(st) +
      (mine ? '<label for="rv-why">撤銷的原因（可以不填）</label><div class="chips wrap">' + ['蓋錯了', '重複蓋了', '蓋錯卡片'].map(q => '<button data-act="rvq" data-k="' + q + '">' + q + '</button>').join('') + '</div><input type="text" id="rv-why" maxlength="30" placeholder="或自己寫"><div class="btns"><button class="btn ghost danger" style="flex:1" data-act="unstamp" data-id="' + c.id + '" data-i="' + i + '">撤銷這枚章</button></div>' : '<p class="hint">只有蓋章的人可以撤銷</p>'));
  },
  rvq(e) { $('rv-why').value = e.dataset.k; document.querySelectorAll('.sheet .chips button').forEach(b => b.classList.toggle('on', b === e)); },
  async unstamp(e) { const c = await fresh(e.dataset.id), i = +e.dataset.i; if (!c) return; const st = [...(c.stamps || [])]; if (!st[i] || (st[i].by !== ME && !st[i].auto)) return; const [rm] = st.splice(i, 1), rv = ($('rv-why') && $('rv-why').value.trim()) || ''; c.stamps = st; put('card', c); close(); const hid = log('star', '撤銷一枚章：' + rm.why + (rv ? '（' + rv + '）' : ''), 'stamp'); if (c.owner !== ME) ping(NAME[ME] + ' 撤銷了一枚章', rm.why + (rv ? '，原因：' + rv : '')); toast('已撤銷這枚章', () => { const c2 = one(c.id); if (!c2) return; const s2 = [...(c2.stamps || [])]; s2.splice(Math.min(i, s2.length), 0, rm); c2.stamps = s2; put('card', c2); del(hid); }); haptic(); },
  stp(e) { const i = e.parentElement.querySelector('input'), mn = +i.min || 0, mx = i.max ? +i.max : 999; const v0 = +i.value || 0; i.value = Math.min(mx, Math.max(mn, v0 + +e.dataset.d)); if (+i.value !== v0) { i.classList.remove('tick-u', 'tick-d'); void i.offsetWidth; i.classList.add(+e.dataset.d > 0 ? 'tick-u' : 'tick-d'); } haptic(); syncDayp(i); if (i.id === 'kn') tprev(); },
  dayp(e) { const i = $(e.parentElement.dataset.for); i.value = e.dataset.k; syncDayp(i); haptic(); },
  sheet() {
    // + always opens the same 新增 menu, wherever you are; the current page's item is highlighted
    const hot = tab === 'home' ? homeSeg : tab === 'cards' ? 'card' : tab === 'plan' ? 'plan' : '';
    const row = a => '<div class="acts c4">' + a.map(a => '<button class="act' + (a[5] === hot ? ' hot' : '') + '" style="--c:' + a[2] + '" data-act="' + a[0] + '"' + (a[4] ? ' data-k="' + a[4] + '"' : '') + '>' + chip(a[1], a[2]) + '<b>' + a[3] + '</b></button>').join('') + '</div>';
    sheet('<h3>新增</h3><div class="tglabel addl">家裡的事</div>' + row([['new-item', 'house', CAT.chore, '家事', 'chore', 'chore'], ['new-item', 'box', CAT.supply, '補貨', 'supply', 'supply'], ['new-item', 'card', CAT.bill, '帳單', 'bill', 'bill'], ['plan-add', 'cal', CAT.plan, '行程', '', 'plan']]) +
      '<div class="tglabel addl">兩個人</div>' + row([['new-note', 'note', CAT.note, '便利貼', '', 'note'], ['edit-card', 'star', CAT.stamp, '集點卡', '', 'card'], ['gift-new', 'gift', 'var(--coral)', '送票券', '', 'tk'], ['new-mk', 'talk', CAT.talk, '和好紀錄', '', 'mk']]));
  },
  done(e) { e.classList.add('done'); e.innerHTML = svg('check'); haptic(); const r = e.closest('.swipe'); setTimeout(() => { if (r) r.classList.add('gone'); }, 200); setTimeout(() => completeChore(e.dataset.id), 420); },
  claim(e) { const c = one(e.dataset.id), s0 = snap(c.id); put('chore', Object.assign(c, { owner: ME, claimed: ME, next: T0() })); toast('認領了：' + c.t + (chRw(c) === 'st' ? '，做完可以拿 ' + chSt(c) + ' 枚章' : chRw(c) === 'pt' ? '，做完累積 1 件' : ''), () => unsnap(s0)); haptic(); },
  restock(e) {
    const s = one(e.dataset.id), s0 = snap(e.dataset.id), t0 = T0(), dates = [...(s.dates || []), t0].slice(-6);
    let every = s.every, msg = s.t + ' 已補貨，約 ' + every + ' 天後提醒';
    if (s.auto !== false) { const n = learnEvery(s, dates); if (n) { every = n; msg = '依你們最近的補貨，' + s.t + ' 改成約每 ' + n + ' 天'; } }
    put('supply', Object.assign(s, { lastAt: t0, dates, every, learned: s.learned || every !== s.every }));
    const h = log('box', '補貨：' + s.t, 'supply', s.id); toast(msg, () => { unsnap(s0); del(h); }); haptic();
  },
  paid(e) { const b = one(e.dataset.id), s0 = snap(b.id); put('bill', Object.assign(b, { paidMonth: ym(billDate(b)) })); const h = log('card', '繳費：' + b.t, 'bill', b.id); toast(b.t + ' 已繳，下個月再提醒', () => { unsnap(s0); del(h); }); haptic(); },
  async approve(e) {
    const r = await fresh(e.dataset.id); if (!r) { toast('對方已經收回這個申請了'); render(); return; } await fresh(r.card); const c = one(r.card); if (!c) { del(r.id); return; }
    if (r.type === 'stamp') { stampSheet(c, 'give', r); return; }
    else { const t = Object.assign({}, (r.tk && (c.tiers || []).find(x => x.tk === r.tk)) || c.tiers[r.tier]); if (!t.r) { del(r.id); toast('這個票券已經不能換了'); return; } spendTier(c, t); await put('card', c); const eid = uuid(); LS.set('enjoySeen', [...(LS.get('enjoySeen', []) || []), eid]); await put('enjoy', { id: eid, r: t.r, who: c.owner === 'us' ? 'us' : r.from, from: c.t, card: c.id, c: c.c, n: t.n, val: +t.val || 0, how: t.how || '', why: ((t.tk && one(t.tk)) || {}).why || '', ic: tkIc(t), tk: t.tk || null, at: T0(), exp: t.mo === 0 ? '' : tkExp(T0(), t.mo || 2), by: ME }); log('gift', '核准兌換：' + t.r, 'redeem'); celebrate('兌換成功：' + t.r, c.c); ping(NAME[ME] + ' 核准了你的兌換', t.r); }
    del(r.id);
  },
  cardf(e) { cardF = cardF === e.dataset.k ? 'all' : e.dataset.k; render(); },
  'acct-bind'() { sheet('<h3>綁定 Email 帳號</h3><p class="sub" style="margin-top:-6px">綁定後，換手機、從主畫面或 Safari 打開，都能用 Email 和密碼回到這個小窩，資料不會變。</p><label for="b1">Email</label><input type="email" id="b1" autocomplete="username" inputmode="email" value="' + esc((USER && USER.new_email) || '') + '"><label for="b2">設定密碼</label><input type="password" id="b2" autocomplete="new-password" placeholder="至少 6 個字"><div class="btns"><button class="btn" style="flex:1" data-act="acct-save">綁定</button></div>'); },
  async 'acct-save'() {
    const em = $('b1').value.trim(), pw = $('b2').value; if (!/^\S+@\S+\.\S+$/.test(em)) { toast('Email 格式不對'); return; } if (pw.length < 6) { toast('密碼至少 6 個字'); return; }
    const r1 = await sb.auth.updateUser({ email: em }, { emailRedirectTo: location.origin + location.pathname });
    if (r1.error) { toast(/already/.test(r1.error.message) ? '這個 Email 已經被用過了' : '綁定失敗：' + r1.error.message); return; }
    const r2 = await sb.auth.updateUser({ password: pw });
    await refreshUser(); close();
    if (USER && USER.email && !USER.is_anonymous && !r2.error) { sfx('reward'); toast('綁定好了，之後用 ' + em + ' 登入'); }
    else { LS.set('pendingPw', 1); toast('已寄確認信到 ' + em + '，點連結後回來設定密碼'); }
  },
  'acct-pw'() { sheet('<h3>更改密碼</h3><label for="b2">新密碼</label><input type="password" id="b2" autocomplete="new-password" placeholder="至少 6 個字"><div class="btns"><button class="btn" style="flex:1" data-act="acct-pw-save">儲存</button></div>'); },
  async 'acct-pw-save'() { const pw = $('b2').value; if (pw.length < 6) { toast('密碼至少 6 個字'); return; } const { error } = await sb.auth.updateUser({ password: pw }); if (error) { toast('沒有成功：' + error.message); return; } LS.set('pendingPw', 0); close(); toast('密碼已更新'); },
  async 'acct-out'(e) { if (e.dataset.sure !== '1') { e.dataset.sure = '1'; e.querySelector('span').textContent = '再按一次登出'; return; } await sb.auth.signOut(); LS.set('home', null); LS.set('ents', []); location.reload(); },
  who(e) { const g = e.closest('[data-who]'); g.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e)); const k = g.dataset.who; if (k.startsWith('ob')) OB.c[+k.slice(2)].own = e.dataset.k || null; if (k === 'iw') usHint(); haptic(); },
  pack(e) {
    const k = e.dataset.k, miss = packMiss(k), tg = (t, ic) => '<button class="tg on' + (k === 'supply' ? ' sup' : '') + '" data-act="pk-tg" data-k="' + esc(t[0]) + '">' + svg(look(t[0], ic, '')[0]) + '<span>' + esc(t[0]) + '</span>' + (k === 'chore' ? '<small>' + LV[(t[4] || 1) - 1][1] + '</small>' : '') + '</button>';
    const body = k === 'chore' ? '<div class="tgs">' + miss.map(t => tg(t, 'house')).join('') + '</div>' : SGRP.map(([g, ic]) => { const l = miss.filter(t => t[1] === g); return l.length ? '<div class="tglabel">' + g + '</div><div class="tgs">' + l.map(t => tg(t, ic)).join('') + '</div>' : ''; }).join('');
    sheet('<h3>' + (k === 'chore' ? '常用家事' : '常用補貨') + '</h3><p class="sub" style="margin-top:-6px">已經有的不會重複。不要的點一下取消，加入後都可以再改。' + (k === 'chore' ? '家事會先放在「誰有空」。' : '') + '</p>' + body + '<div class="btns stick"><button class="btn" style="flex:1" data-act="pk-save" data-k="' + k + '">加入 ' + miss.length + ' 項</button></div>');
  },
  'pk-tg'(e) { e.classList.toggle('on'); haptic(); const b = document.querySelector('[data-act="pk-save"]'), n = document.querySelectorAll('.sheet .tg.on').length; b.textContent = n ? '加入 ' + n + ' 項' : '沒有選任何項目'; b.disabled = !n; },
  async 'pk-save'(e) {
    const k = e.dataset.k, pick = new Set([...document.querySelectorAll('.sheet .tg.on')].map(b => b.dataset.k)), have = new Set(all(k).map(x => x.t)), t0 = T0(); let n = 0; e.disabled = true;
    for (const t of (k === 'chore' ? TPL_C : TPL_S)) { if (!pick.has(t[0]) || have.has(t[0])) continue; n++;
      if (k === 'chore') await put('chore', { t: t[0], f: JSON.parse(JSON.stringify(t[1])), owner: null, rot: false, big: t[3], lv: t[4] || 1, st: t[4] || 1, v: vDef(t[4]), next: t[1].type === 'daily' ? t0 : nextDate(t[1], t0, false), by: ME });
      else await put('supply', { t: t[0], g: t[1], every: t[2], lastAt: t0, dates: [], auto: true }); }
    close(); render(); toast('加入了 ' + n + ' 項');
  },
  lv(e) { const v = +e.dataset.k, g = $('ilv'); if (!g) return; g.dataset.v = v; g.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.k === v)); A.vopt({ dataset: { k: vDef(v) } }); },
  tpl(e) { const t = TPL_C.find(x => x[0] === e.dataset.k); if (!t) return; $('in').value = t[0]; F = JSON.parse(JSON.stringify(t[1])); $('freq').innerHTML = freqUI(); document.querySelectorAll('[data-who="iw"] button').forEach(b => b.classList.toggle('on', b.dataset.k === (t[2] || ''))); $('ibig').checked = !!t[3]; A.lv({ dataset: { k: t[4] || 1 } }); A.rw({ dataset: { k: (t[4] || 1) === 1 ? 'pt' : 'st' } }); document.querySelectorAll('.sheet .chips button').forEach(b => b.classList.toggle('on', b === e)); },
  'ob-tg'(e) { const k = e.dataset.k, i = +e.dataset.i, L = k === 'c' ? OB.c : k === 's' ? OB.s : k === 'cc' ? OB.cc : OB.sc; L[i].on = !L[i].on; e.classList.toggle('on', L[i].on); haptic(); },
  'ob-add'(e) { const v = $('obadd').value.trim(); if (!v) { $('obadd').focus(); return; } const L = e.dataset.k === 'c' ? OB.cc : OB.sc; if (!L.some(x => x.t === v)) L.push({ t: v, on: true }); sfx('pop'); ob(); setTimeout(() => $('obadd') && $('obadd').focus(), 50); },
  // 感謝章 can only be given by the other person; you can't ask for one on your own 感謝卡 (家事章 you can ask for)
  slot(e) { const c = one(e.dataset.id); if (!c) return; if (c.owner === ME && thxCard(c)) { nope(e, '感謝章要由 ' + NAME[other(ME)] + ' 主動送給你，不能自己申請'); return; } stampSheet(c, c.owner === ME && !c.self ? 'ask' : 'give'); },
  async 'ask-stamp'(e) { const c = one(e.dataset.id), chid = e.dataset.chore, day = sdDay(); if (chid && one(chid)) { close(); await completeChore(chid, day); return; } const why = $('sw-why').value.trim(); if (!why) { bad('sw-why', '選一件家事，或寫一下原因'); return; } put('req', { type: 'stamp', from: ME, to: other(ME), card: c.id, text: why, day }); ping(NAME[ME] + ' 想要一枚章', why); close(); haptic(); toast('已送出，等 ' + NAME[other(ME)] + ' 幫你蓋'); },
  sq(e) { $('sw-why').value = e.dataset.k; document.querySelectorAll('.sheet .chips button').forEach(b => b.classList.toggle('on', b === e)); const sb = $('stampBtn'); if (sb) delete sb.dataset.chore; },
  'sd-q'(e) { const k = e.dataset.k; if (k === 'x') { $('sdcal').hidden = !$('sdcal').hidden; return; } $('sdcal').hidden = true; $('sd-box').outerHTML = calGrid('sd', addD(T0(), -k), null, true); sdSync(); haptic(); },
  'sq-ch'(e) { const x = one(e.dataset.id), sb = $('stampBtn') || $('askBtn'); if (!x || !sb) return; if (sb.dataset.chore === x.id) { delete sb.dataset.chore; $('sw-why').value = ''; e.classList.remove('on'); return; } $('sw-why').value = x.t; sb.dataset.chore = x.id; document.querySelectorAll('.sheet .chips button').forEach(b => b.classList.toggle('on', b === e)); haptic(); },
  'for-stamp'() { const c = cardOf(other(ME), '家事幫手卡'); if (!c) { toast('先幫 ' + NAME[other(ME)] + ' 建一張「家事幫手卡」'); return; } stampSheet(c, 'give'); },
  async decline(e) { const id = e.dataset.id; if (!(await fresh(id))) { toast('對方已經收回了'); render(); return; } del(id); toast('已略過', () => undel(id)); },
  redeem(e) { const c = one(e.dataset.id), i = +e.dataset.i;
    // A card the two of you fill together needs no approval: whoever taps 兌換, the app hands you both the ticket
    if (c.owner === 'us') { const t = Object.assign({}, c.tiers[i]), k = t.tk && one(t.tk); spendTier(c, t); put('card', c); const eid = uuid(); LS.set('enjoySeen', [...(LS.get('enjoySeen', []) || []), eid]);
      put('enjoy', { id: eid, r: t.r, who: 'us', from: c.t + ' · 兩人集齊', sys: true, by: ME, card: c.id, c: c.c, n: t.n, val: +t.val || 0, how: t.how || '', why: (k && k.why) || '', ic: tkIc(t), tk: t.tk || null, at: T0(), exp: t.mo === 0 ? '' : tkExp(T0(), t.mo || 2) });
      log('gift', '兩人集齊，換到「' + t.r + '」', 'redeem'); ping('你們集齊了 ' + t.n + ' 枚', '換到「' + t.r + '」，收在票券夾'); celebrate('換到了：' + t.r, c.c); return; }
    put('req', { type: 'redeem', from: ME, to: other(ME), card: c.id, tier: i, tk: c.tiers[i].tk || null, text: '想換：' + c.tiers[i].r }); ping(NAME[ME] + ' 想兌換獎品', c.tiers[i].r); toast('已送出，等 ' + NAME[other(ME)] + ' 核准'); },
  async used(e) { const t = await fresh(e.dataset.id); if (!t) return; if (t.used) { close(); toast('這張已經用掉了'); render(); return; } const prev = JSON.parse(JSON.stringify(t));
    // tickets the two of you hold together are only used once both have agreed
    if (t.who === 'us') { const ag = Object.assign({}, t.agree, { [ME]: T0() }), both = ag.d && ag.b;
      put('enjoy', Object.assign(t, { agree: ag }, both ? { used: T0() } : {})); close(); haptic();
      if (both) { toast('兩個人都同意了，「' + t.r + '」用掉了', () => put('enjoy', prev)); ping('「' + t.r + '」兩人都同意了', '這張票券用掉了，好好享受'); }
      else { toast('你同意了，等 ' + NAME[other(ME)] + ' 也同意', () => put('enjoy', prev)); ping(NAME[ME] + ' 想用「' + t.r + '」', '你也同意的話就會用掉'); }
      return; } put('enjoy', Object.assign(t, { used: T0() })); close(); toast('用掉了，好好享受', () => put('enjoy', prev)); haptic(); },
  'tk-open'(e) { tkSheet(e.dataset.id); },
  'tk-edit'(e) { tkEdit(e.dataset.id); },
  'tk-save'(e) { const t = one(e.dataset.id); if (!t) return; const r = $('tk-r').value.trim(); if (!r) { bad('tk-r', '票券名稱不能空白'); return; } const exp = $('tk-exp').value || ''; put('enjoy', Object.assign(t, { r, how: $('tk-how').value.trim(), exp })); tkSheet(t.id); toast('票券更新了'); },
  async 'dep-paid'(e) { const d = await fresh(e.dataset.id); if (!d) return; const prev = JSON.parse(JSON.stringify(d.paid || {})); d.paid = Object.assign({}, d.paid, { [ME]: T0() }); put('dep', d); ping(NAME[ME] + ' 存好旅行基金了', '$' + Number(d.amt).toLocaleString() + ' · ' + d.t); toast('存好了 $' + Number(d.amt).toLocaleString(), () => put('dep', Object.assign(d, { paid: prev }))); haptic(); },
  nope(e) { nope(e, e.dataset.k); if (e.classList.contains('slot') && e.dataset.id) { const nx = document.querySelector('.sc[data-card="' + e.dataset.id + '"] .slot.next'); if (nx) { nx.classList.remove('beckon'); void nx.offsetWidth; nx.classList.add('beckon'); } } },
  'snd-list'() {
    sheet('<h3>試聽音效</h3><p class="sub" style="margin-top:-8px">點一下聽，右邊是會出現這個聲音的動作</p><div class="group sndl">' + SOUNDS.map(([k, ic, n, w]) => '<button class="hist tap" data-act="snd-play" data-k="' + k + '">' + chip(ic, CAT.stamp) + '<p class="two"><b>' + n + '</b><span>' + w + '</span></p><span class="snd-p">' + svg('music') + '</span></button>').join('') + '</div>' + (soundOn() ? '' : '<p class="hint">音效目前關著，試聽時會暫時播放</p>') + '<p class="hint">iPhone 開靜音模式時聽不到 App 的音效</p>');
  },
  'snd-play'(e) { const k = e.dataset.k, was = soundOn(); if (!was) LS.set('sound', true); sfx(k); if (k === 'intro') introDemo(); if (!was) LS.set('sound', false); e.classList.remove('nope'); void e.offsetWidth; e.classList.add('played'); setTimeout(() => e.classList.remove('played'), 600); },
  'week-log'(e) {
    WK_FIRST = (e && e.dataset && e.dataset.k) || WK_FIRST || ME;
    const from = addD(T0(), -6), wk = all('hist').filter(x => x.type === 'chore' && x.day >= from).sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : String(b.at || '').localeCompare(String(a.at || ''))));
    const first = WK_FIRST, order = [first, first === 'd' ? 'b' : 'd'];
    const day = d => { const x = parse(d); return md(d) + ' 週' + WD[x.getDay()]; };
    const stIn = all('card').flatMap(c => (c.stamps || []).filter(x => x.day >= from).map(x => ({ o: c.owner, by: x.by, thx: thxCard(c) })));
    const cnt = u => wk.filter(x => x.who === u).length, got = u => stIn.filter(x => x.o === u).length, thx = u => stIn.filter(x => x.thx && x.by === u && x.o !== u).length;
    const late = all('chore').filter(c => c.next && c.next < T0()).sort((a, b) => (a.next < b.next ? -1 : 1)).slice(0, 3);
    const top = Object.entries(wk.reduce((m, x) => { const k = x.text.replace(/（.*）$/, ''); m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1])[0];
    const recap = '<div class="recap">' + ['d', 'b'].map(u => '<div class="rc"><div class="rc-h">' + avHtml(u, 'xs') + '<b>' + esc(NAME[u]) + '</b></div><div class="rc-n"><b>' + cnt(u) + '</b><small>件家事</small></div><div class="rc-s"><span>' + svg('star') + '拿到 ' + got(u) + ' 枚章</span><span>' + svg('heart') + '送出 ' + thx(u) + ' 枚感謝</span></div></div>').join('') + '</div>' +
      (top || late.length || stIn.some(x => x.o === 'us') ? '<div class="recap-x">' + (top ? '<p>' + svg('check') + '<span>最常做：<b>' + esc(top[0]) + '</b> ' + top[1] + ' 次</span></p>' : '') + (late.length ? '<p>' + svg('clock') + '<span>還拖著：' + late.map(c => '<b>' + esc(c.t) + '</b> ' + Math.abs(left(c.next)) + ' 天').join('、') + '</span></p>' : '') + (stIn.filter(x => x.o === 'us').length ? '<p>' + svg('heart') + '<span>一起的卡多了 <b>' + stIn.filter(x => x.o === 'us').length + '</b> 枚章</span></p>' : '') + '</div>' : '');
    sheet('<h3>本週回顧</h3><p class="sub" style="margin-top:-8px">' + md(from) + ' – ' + md(T0()) + '</p>' + recap + '<p class="sub" style="margin:18px 4px 0">點一筆可以改日期或撤銷</p>' + order.map(u => { const xs = wk.filter(x => x.who === u);
      return '<div class="glabel">' + avHtml(u, 'xs') + ' ' + esc(u === ME ? '我' : NAME[u]) + ' · ' + xs.length + ' 件</div><div class="group">' + (xs.slice(0, WK_ALL[u] ? 999 : 4).map(x => '<button class="hist tap wkrow" data-act="wk-row" data-id="' + x.id + '">' + chip(x.ic || look(x.text, 'house', '')[0], CAT.chore) + '<p>' + esc(x.text) + '</p><small class="wk-d">' + day(x.day) + '</small>' + svg('chev') + '</button>').join('') || '<p class="sub" style="padding:14px 16px">這週還沒有</p>') + (xs.length > 4 ? '<button class="wkmore" data-act="wk-more" data-k="' + u + '">' + (WK_ALL[u] ? '收起來' : '看全部 ' + xs.length + ' 筆') + '</button>' : '') + '</div>'; }).join(''));
  },
  'wk-more'(e) { WK_ALL[e.dataset.k] = !WK_ALL[e.dataset.k]; const b = $('shb'), y = b ? b.scrollTop : 0; A['week-log'](); if ($('shb')) $('shb').scrollTop = y; },
  'wk-row'(e) {
    const h = one(e.dataset.id); if (!h) return;
    sheet('<h3>' + esc(h.text) + '</h3><p class="sub" style="margin-top:-8px">' + esc(NAME[h.who] || '') + ' · ' + md(h.day) + ' 週' + WD[parse(h.day).getDay()] + '</p><div class="menu">' +
      '<button data-act="wk-date" data-id="' + h.id + '">' + svg('cal') + '<span>改成別天做的</span></button>' +
      (h.ref ? '<button data-act="wk-undo" data-id="' + h.id + '">' + svg('swap') + '<span>撤銷這次完成<small>只刪這筆紀錄，章不受影響</small></span></button>' : '') +
      '</div><div class="btns"><button class="btn ghost" style="flex:1" data-act="week-log">返回本週回顧</button></div>');
  },
  'wk-date'(e) {
    const h = one(e.dataset.id); if (!h) return;
    sheet('<h3>改成哪一天</h3><p class="sub" style="margin-top:-8px">' + esc(h.text) + '</p><label>做的日期</label>' + calGrid('wkd', h.day > T0() ? T0() : h.day, null, true) + '<div class="btns stick"><button class="btn ghost" style="flex:1" data-act="wk-row" data-id="' + h.id + '">返回</button><button class="btn" style="flex:1" data-act="wk-date-save" data-id="' + h.id + '">儲存</button></div>');
  },
  'wk-date-save'(e) {
    const h = one(e.dataset.id), nd = $('wkd') && $('wkd').value; if (!h || !nd) return; const od = h.day; if (nd === od) { A['week-log'](); return; }
    const undo = [snap(h.id)]; h.day = nd; put('hist', h);
    const c = h.ref && one(h.ref); if (c && c.last === od) { undo.push(snap(c.id)); c.last = nd; try { const nx = nextDate(c.f, nd, false); if (nx) c.next = nx; } catch (_) {} put('chore', c); }
    toast('改成 ' + md(nd) + ' 做的', () => { undo.forEach(unsnap); setTimeout(() => { render(); }, 50); }); render(); A['week-log']();
  },
  // week-log fixes only tidy the record and the chore's schedule; stamps and stamp requests are never touched
  'wk-undo'(e) {
    const h = one(e.dataset.id); if (!h) return; const undo = [snap(h.id)];
    const c = h.ref && one(h.ref), latest = c && !all('hist').some(x => x.id !== h.id && x.ref === h.ref && x.type === 'chore' && x.day > h.day);
    if (latest && h.prev) { undo.push(snap(c.id)); c.next = h.prev.next || c.next; c.last = h.prev.last || null; put('chore', c); }
    del(h.id); toast('已撤銷：' + (c ? c.t : h.text) + '，章不受影響', () => { undel(h.id); undo.slice(1).forEach(unsnap); setTimeout(() => { render(); if ($('sheet').classList.contains('on')) A['week-log'](); }, 60); });
    render(); A['week-log']();
  },
  'coach-x'() { LS.set('swiped', 1); document.querySelectorAll('.coach').forEach(c => { c.classList.add('bye'); setTimeout(() => c.remove(), 250); }); },
  'gift-new'() { giftForm(null); },
  'gift-pick'(e) { const w = $('g-w') ? $('g-w').value : ''; giftForm(e.dataset.id); if (w) $('g-w').value = w; },
  'gift-ic'(e) { GIFT.ic = e.dataset.k; GIFT.set = true; document.querySelectorAll('.gic button').forEach(b => b.classList.toggle('on', b.dataset.k === GIFT.ic)); gprev(); },
  'gm-pick'(e) { $('g-m').value = e.dataset.k; document.querySelectorAll('#gms button').forEach(b => b.classList.toggle('on', b === e)); gprev(); },
  async 'gift-send'() {
    const r = $('g-r').value.trim(); if (!r) { bad('g-r', '先填票券名稱'); return; }
    const why = $('g-w').value.trim(); if (!why) { bad('g-w', '寫一下為什麼送這張'); return; }
    const P2 = other(ME), mo = +$('g-m').value || 0, k = GIFT.from ? one(GIFT.from) : null, kc = k && (k.cards || []).map(one).find(Boolean);
    await put('enjoy', { r, who: P2, from: NAME[ME] + ' 送的', gift: true, by: ME, why, c: GIFT_C, val: Math.max(0, Math.round(+$('g-v').value || 0)), how: $('g-h').value.trim(), ic: GIFT.ic, tk: k ? k.id : null, at: T0(), exp: mo ? tkExp(T0(), mo) : '' });
    log('gift', '送 ' + NAME[P2] + ' 一張「' + r + '」', 'redeem'); ping(NAME[ME] + ' 送你一張票券', r + '：' + why);
    close(); celebrate('送出了：' + r, 'var(--pink)'); haptic();
  },
  'go-chores'() { tab = 'home'; homeSeg = 'chore'; render(); scrollTo(0, 0); },
  'tk-all'() { TK_TAB = ''; tkAll(); },
  'tk-tab'(e) { tkAll(e.dataset.k); },
  async reply(e) { const n = one(e.dataset.id), i = $('rp'), t = i ? i.value.trim() : ''; if (!n) return; if (!t) { bad('rp', '先寫一句話'); return; } n.replies = [...(n.replies || []), { by: ME, text: t, at: nowIso() }].slice(-20); await put('note', n); sfx('send'); haptic(); ping(NAME[ME] + ' 回了你的便利貼', t); A['view-note']({ dataset: { id: n.id } }); render(); },
  'heart-info'(e) { const n = one(e.dataset.id); if (!n) return; const d = n.heartAt && new Date(n.heartAt); haptic(); sfx('pop'); toast('❤️ ' + NAME[n.to] + (d ? ' 在 ' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) : '') + ' 回了你一個愛心'); },
  heart(e) { const n = one(e.dataset.id); n.heart = !n.heart; n.heartAt = n.heart ? new Date().toISOString() : null; put('note', n); if ($('sheet').classList.contains('on')) A['view-note']({ dataset: { id: n.id } }); if (n.heart) { haptic(); ping(NAME[ME] + ' 回了你一個愛心', n.text); } },
  seg(e) { homeSeg = e.dataset.k; render(); },
  cf(e) { choreF = e.dataset.k; render(); },
  chw(e) { choreW = e.dataset.k; choreS = false; choreQ = ''; render(); },
  'chq-open'() { choreS = true; choreQ = ''; render(); setTimeout(() => { const i = $('chq'); if (i) i.focus(); }, 0); },
  'chq-x'() { choreS = false; choreQ = ''; const i = $('chq'); if (i) i.blur(); render(); },
  'fold-tg'(e) { const f = e.parentElement, b = f.querySelector('.fold-b'), open = b.hidden; f.parentElement.querySelectorAll('.fold.open').forEach(o => { if (o !== f) { o.classList.remove('open'); o.querySelector('.fold-b').hidden = true; } }); b.hidden = !open; f.classList.toggle('open', open); if (open) setTimeout(() => f.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60); haptic(); },
  'nx-q'(e) { const k = e.dataset.k, d = k === 'f' ? (nextDate(readFreq(), T0(), false) || T0()) : addD(T0(), +k); $('inx-box').outerHTML = calGrid('inx', d); e.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e)); haptic(); },
  'nx-fix'() { const l = nxStale(); if (!l.length) { close(); render(); return; } sheet('<h3>調整下次日期</h3><p class="sub" style="margin-top:-6px">這些長週期的家事還沒做過紀錄，所以排在今天。最近做過的，選下次什麼時候再做。</p>' + l.map(c => '<div class="nxrow"><b>' + esc(c.t) + '</b><small>' + esc(freqTxt(c.f)) + '</small><div class="chips wrap dayp">' + [['7', '一週後'], ['30', '一個月後'], ['f', '剛做過（' + md(nextDate(c.f, T0(), false) || T0()) + '）']].map(o => '<button type="button" data-act="nx-set" data-id="' + c.id + '" data-k="' + o[0] + '">' + o[1] + '</button>').join('') + '</div></div>').join('') + '<div class="btns stick"><button class="btn" style="flex:1" data-act="close">好了</button></div>'); },
  async 'nx-set'(e) { const c = one(e.dataset.id); if (!c) return; const k = e.dataset.k; c.next = k === 'f' ? (nextDate(c.f, T0(), false) || T0()) : addD(T0(), +k); haptic(); await put('chore', c); toast(c.t + '：下次 ' + md(c.next)); A['nx-fix'](); soon(); },
  'easy-info'() {
    const P = other(ME), l = all('chore').slice().sort((x, y) => chV(y) - chV(x) || (x.t < y.t ? -1 : 1)), bar = w => { const c = helpCard(w), l = c ? potList(c) : []; return (l.length ? l : [null]).map(p => '<div class="tally in">' + avHtml(w, 'xs') + '<span>' + esc(w === ME ? '我' : NAME[w]) + (p ? ' · 1/' + p.d : '') + '</span><span class="pbar"><em style="width:' + (p ? Math.round(p.u / 12 * 100) : 0) + '%"></em></span><b>' + (p ? p.k + '/' + p.d : '0') + '</b></div>').join(''); };
    sheet('<h3>家事怎麼集章</h3><ul class="rules"><li>家事勾完成，會自動<b>請對方幫你蓋章</b>，章數照那件家事設定的。</li><li>清貓砂這類小事可以是 <b>1/3 或 1/2 枚</b>，對方蓋了先累積在卡上。<b>1/3 和 1/2 分開算</b>：3 件 1/3 湊一枚、2 件 1/2 湊一枚。</li><li>每件家事的章數，在家事的「難度與集章」裡改。</li></ul><label>現在累積</label><div class="pgrid">' + bar(ME) + bar(P) + '</div>');
  },
  cv(e) { const c = one(e.dataset.id); if (!c) return; const v = +e.dataset.k; c.v = v; c.rw = v ? 'st' : 'no'; c.rwSet = true; put('chore', c); e.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e)); haptic(); },
  'stamp-all'() { const rs = stampReqs(); if (!rs.length) return; const tot = rs.reduce((a, r) => a + reqU(r), 0), c = one(rs[0].card); sheet('<h3>一次蓋完 ' + uSum(rs.map(reqU)) + '</h3><p class="sub" style="margin-top:-6px">' + esc(NAME[other(ME)]) + ' 做了這些，按住印章一次蓋給他。</p><div class="group ballist">' + rs.map(r => '<div class="brow"><span>' + esc(r.text) + '</span><b>' + svg('star') + frac(reqU(r)) + '</b></div>').join('') + '</div><div class="press" style="--c:' + c.c + '"><button class="stamp-btn" id="stampBtn" data-batch="1" data-card="' + c.id + '" aria-label="按住蓋章"><span class="face">' + esc(ini(ME)) + '</span></button><p>按住印章，圈圈滿了就一次蓋上去</p></div>'); holdToStamp($('stampBtn')); },
  'vw-set'(e) { VIEW[e.dataset.k] = e.dataset.v; LS.set('view2', VIEW); close(); render(); },
  'vw-menu'(e) { const k = e.dataset.k, v = curView(k); menu('排列方式', '', VIEWS[k].map(o => ['vw-set', o === v ? 'check' : 'chev', o[1], '', ' data-k="' + k + '" data-v="' + o[0] + '"'])); },
  fold(e) { FOLD[e.dataset.k] = !FOLD[e.dataset.k]; render(); },
  'new-item'(e) { const k = e.dataset && e.dataset.k; if (k) { openItem(k); return; } sheet('<h3>新增家務</h3><div class="acts c3">' + [['chore', 'house', 'var(--or)', '家事', '頻率、輪流'], ['supply', 'box', CAT.supply, '補貨', '多久換一次'], ['bill', 'card', 'var(--peri)', '固定支出', '每月幾號繳']].map(a => '<button class="act" data-act="new-item" data-k="' + a[0] + '">' + chip(a[1], a[2]) + '<b>' + a[3] + '</b><span>' + a[4] + '</span></button>').join('') + '</div>'); },
  dpick(e) { const g = e.parentElement, id = g.dataset.for; $(id).value = e.dataset.k; g.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e)); $(id + '-n').textContent = dayNote(e.dataset.k); haptic(); },
  'cal-pick'(e) { const box = e.closest('.calbox'), id = box.dataset.for, past = !!box.dataset.past; box.outerHTML = calGrid(id, e.dataset.k, null, past); if (id === 'sd') sdSync(); if (id === 'ad') { const q = document.querySelector('.adq'); if (q) setAskDay(q.dataset.id, e.dataset.k); } haptic(); },
  'cal-nav'(e) { const box = e.closest('.calbox'), id = box.dataset.for; box.outerHTML = calGrid(id, $(id).value, e.dataset.k, !!box.dataset.past); },
  vopt(e) { const g = $('iv'); if (!g) return; g.outerHTML = vPick(+e.dataset.k); },
  vw(e) { const g = $('iv'); if (!g) return; const [, f] = vParts(g.dataset.v), v = +e.dataset.k * 12 + f; g.dataset.v = v; $('ivw').querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e)); $('ivt').textContent = vTot(v); haptic(); },
  vf(e) { const g = $('iv'); if (!g) return; const [w] = vParts(g.dataset.v), v = w * 12 + +e.dataset.k; g.dataset.v = v; $('ivf').querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e)); $('ivt').textContent = vTot(v); haptic(); },
  ftype(e) { if (e.dataset.k === 'weekly' && !F.days) F.days = [new Date().getDay()]; F.type = e.dataset.k; $('freq').innerHTML = freqUI(); },
  wday(e) { const d = +e.dataset.k; F.days = F.days || []; F.days = F.days.includes(d) ? F.days.filter(x => x !== d) : [...F.days, d]; e.classList.toggle('on'); },
  save(e) {
    const k = e.dataset.k, id = e.dataset.id, t = $('in').value.trim(); if (!t) { bad('in', '先填名稱'); return; }
    if (k === 'chore') {
      const f = readFreq(), old = id ? one(id) : null, c = old || { by: ME };
      const changed = !old || JSON.stringify(old.f) !== JSON.stringify(f);
      Object.assign(c, { t, f, owner: whoVal('iw'), rot: $('irot').checked, big: $('ibig').checked, lv: +$('ilv').dataset.v || 1, v: +$('iv').dataset.v || 0, rwSet: true, memo: $('imemo').value.trim() }); c.rw = c.v ? 'st' : 'no'; if (c.owner !== ME) delete c.claimed;
      { const nx = $('inx').value, was = old && old.next > T0() ? old.next : T0(); c.next = nx !== was || !old ? (f.type === 'once' ? f.date : nx) : changed && (f.type === 'weekly' || f.type === 'monthly' || f.type === 'once') ? nextDate(f, T0(), true) : old.next; }
      put('chore', c); if (!old) { log(look(t, 'house', '')[0], '新增家事：' + t, 'add'); ping(NAME[ME] + ' 新增了家事', t + ' · ' + freqTxt(f)); }
    } else if (k === 'supply') {
      const s = (id ? one(id) : null) || { dates: [] }, every = Math.max(1, +$('ie').value || 1), l = Math.max(0, +$('il').value || 0);
      Object.assign(s, { t, g: $('ig').value, every, lastAt: addD(T0(), l - every), auto: $('iauto').checked, memo: $('imemo').value.trim() }); put('supply', s);
    } else {
      const b = (id ? one(id) : null) || {}; Object.assign(b, { t, amt: +$('ia').value || 0, day: Math.min(31, Math.max(1, +$('id2').value || 1)), payer: whoVal('iw') || ME, memo: $('imemo').value.trim() }); put('bill', b);
    }
    close(); tab = 'home'; homeSeg = k; toast(id ? '已儲存' : '已新增：' + t); render();
  },
  del(e) { const id = e.dataset.id, it = one(id); del(id); close(); toast('已刪除', () => undel(id)); if (ONLINE && it && it.path) setTimeout(() => { const x = ENTS.get(id); if (x && x.deleted) sb.storage.from('photos').remove([it.path]); }, 9000); },
  'rp-del'(e) { const n = one(e.dataset.id), i = +e.dataset.i; if (!n || !(n.replies || [])[i]) return; const s0 = snap(n.id); n.replies = n.replies.filter((_, k) => k !== i); put('note', n); close(); toast('已刪除回覆', () => unsnap(s0)); },
  'edit-card'(e) { const id = e.dataset && e.dataset.id; cardForm(id ? one(id) : null); },
  kic(e) { KIC = e.dataset.k; KIC_SET = true; document.querySelectorAll('.tkic button').forEach(b => b.classList.toggle('on', b.dataset.k === KIC)); tprev(); },
  ci(e) { cardIcon = e.dataset.k; document.querySelectorAll('.icpick button').forEach(b => b.classList.toggle('on', b.dataset.k === cardIcon)); cprev(); },
  cc(e) { cardColor = +e.dataset.i; document.querySelectorAll('.colors button').forEach((b, i) => b.classList.toggle('on', i === cardColor)); cprev(); },
  'co-pick'(e) { $('co').value = e.dataset.k; document.querySelectorAll('#cos button').forEach(b => b.classList.toggle('on', b === e)); cprev(); },
  'cdl-pick'(e) { $('cdaily').value = e.dataset.k; document.querySelectorAll('#cdl button').forEach(b => b.classList.toggle('on', b === e)); },
  'km-pick'(e) { $('km').value = e.dataset.k; document.querySelectorAll('#kms button').forEach(b => b.classList.toggle('on', b === e)); tprev(); },
  'tkt-tog'(e) { const id = e.dataset.id, d = document.querySelector('.tkmore'), op = d && d.open; CF.sel.has(id) ? CF.sel.delete(id) : CF.sel.add(id); drawTiers(); cprev(); const d2 = document.querySelector('.tkmore'); if (d2 && op) d2.open = true; },
  'tkt-new'() { tktForm(null, $('cn') ? cardDraft() : null); },
  'tkt-edit'(e) { tktForm(one(e.dataset.id), $('cn') ? cardDraft() : null); },
  'tkt-manage'() { tktManage(); },
  'tkt-back'() { const b = TKT_BACK; TKT_BACK = null; if (b) cardForm(b.id ? one(b.id) : null, b); else tktManage(); },
  'tkt-save'(e) {
    const r = $('kr').value.trim(); if (!r) { bad('kr', '先填票券名稱'); return; }
    const k = (e.dataset.id ? one(e.dataset.id) : null) || { id: uuid() }, before = k.cards || [];
    const cards = [...document.querySelectorAll('[data-kc]')].filter(x => x.checked).map(x => x.dataset.kc), b = TKT_BACK;
    Object.assign(k, { r, ic: KIC, n: Math.max(1, Math.round(+$('kn').value || 1)), val: Math.max(0, Math.round(+$('kv').value || 0)), how: $('kh').value.trim(), why: $('kw').value.trim(), mo: +$('km').value || 0, cards });
    put('tkt', k); applyTkt([...before, ...cards]); TKT_BACK = null;
    if (b) { if (!b.id || cards.includes(b.id)) b.sel.add(k.id); else b.sel.delete(k.id); cardForm(b.id ? one(b.id) : null, b); } else tktManage();
    toast('票券類型已儲存');
  },
  'tkt-del'(e) { const k = one(e.dataset.id); if (!k) return; const b = TKT_BACK; del(k.id); setTimeout(() => applyTkt(k.cards || []), 0); TKT_BACK = null; if (b) { b.sel.delete(k.id); cardForm(b.id ? one(b.id) : null, b); } else tktManage(); toast('刪除了：' + k.r, () => { undel(k.id); setTimeout(() => applyTkt(k.cards || []), 0); }); },
  'save-card'(e) {
    const t = $('cn').value.trim(); if (!t) { bad('cn', '先填卡片名稱'); return; }
    if (!CF.sel.size) { const q = $('tiers'); nope(q && q.closest('.fq'), '至少加一種可以兌換的票券'); if (q) q.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    const c = (e.dataset.id ? one(e.dataset.id) : null) || { id: uuid(), stamps: [] }; Object.assign(c, { t, owner: $('co').value, c: PAL[cardColor], ic: cardIcon, rule: $('crule').value.trim(), fund: Math.max(0, Math.round(+$('cfund').value || 0)), self: $('cself').checked, daily: +$('cdaily').value || 0 }); put('card', c);
    tktList().forEach(k => { const has = (k.cards || []).includes(c.id), want = CF.sel.has(k.id); if (has !== want) put('tkt', Object.assign(k, { cards: want ? [...(k.cards || []), c.id] : (k.cards || []).filter(x => x !== c.id) })); });
    applyTkt([c.id]);
    close(); tab = 'cards'; toast('集點卡已儲存'); render();
  },
  'del-card'(e) { A.del(e); },
  history() { sheet('<h3>所有動態</h3><div class="group">' + (all('hist').sort(byNewest).slice(0, 200).map(histRow).join('') || '<div class="empty" style="background:none">還沒有動態</div>') + '</div>'); },
  'new-note'() {
    noteColor = 0; noteTtlSel = 1;
    sheet('<h3>給 ' + esc(NAME[other(ME)]) + ' 的便利貼</h3><div id="npv">' + noteCompose() + '</div><label>快速選一句</label><div class="chips wrap">' + QUICK.map(q => '<button data-act="q" data-k="' + esc(q) + '">' + esc(q) + '</button>').join('') + '</div><label>顏色</label><div class="colors">' + NOTECOL.map((c, i) => '<button data-act="nc" data-i="' + i + '" class="' + (i === 0 ? 'on' : '') + (c === '#ffffff' ? ' sw-w' : '') + '" style="background:' + c + '" aria-label="顏色 ' + (i + 1) + '"></button>').join('') + '</div><label>貼多久</label><div class="seg" id="nttl">' + TTL.map(([v, t]) => '<button class="' + (v === 1 ? 'on' : '') + '" data-act="nttl" data-k="' + v + '">' + t + '</button>').join('') + '</div><p class="hint" style="text-align:left;margin-top:8px">到期後收進「全部」</p><div class="btns"><button class="btn" style="flex:1" data-act="send-note">貼上</button></div>');
    $('nt').addEventListener('input', notePv); notePv();
  },
  q(e) { $('nt').value = e.dataset.k; notePv(); }, tq(e) { $('tt').value = e.dataset.k; },
  nc(e) { noteColor = +e.dataset.i; document.querySelectorAll('.colors button').forEach((b, i) => b.classList.toggle('on', i === noteColor)); notePv(); },
  nttl(e) { noteTtlSel = +e.dataset.k; document.querySelectorAll('#nttl button').forEach(b => b.classList.toggle('on', b === e)); notePv(); },
  notes() { noteBox = all('note').some(n => n.to === ME) ? 'in' : 'out'; noteBoard(); },
  nbox(e) { if (e.dataset.k) noteBox = e.dataset.k; noteBoard(); },
  nbox2(e) { noteBox = e.dataset.k; render(); },
  'view-note'(e) { const n = one(e.dataset.id); if (!n) return; const mine = n.from === ME; sheet('<h3>' + (mine ? '給 ' + esc(NAME[other(ME)]) + ' 的便利貼' : esc(NAME[n.from] || '') + ' 的便利貼') + '</h3><div class="viewnote">' + sticky(n, true) + '</div><p class="sub" style="text-align:center;margin-top:14px">' + (mine ? '貼給 ' + esc(NAME[n.to]) : esc(NAME[n.from]) + ' 貼給你') + ' · ' + fmtAt(n) + ' · ' + leftTxt(n) + '</p>' + ((n.replies || []).length ? '<div class="replies">' + n.replies.map((r, ri) => '<div class="rp' + (r.by === ME ? ' me' : '') + '" data-lp="reply:' + n.id + '#' + ri + '">' + avHtml(r.by, 'xs') + '<p>' + esc(r.text) + '</p></div>').join('') + '</div>' : '') + '<div class="rpbox"><input type="text" id="rp" maxlength="60" enterkeyhint="send" placeholder="' + (mine ? '補一句話' : '回 ' + esc(NAME[n.from]) + ' 一句話') + '"><button class="btn sm" data-act="reply" data-id="' + n.id + '">送出</button></div><div class="btns">' + (n.to === ME ? '<button class="btn' + (n.heart ? ' ghost' : '') + '" style="flex:1" data-act="heart" data-id="' + n.id + '">' + (n.heart ? '收回愛心' : '回一個愛心') + '</button>' : '') + (mine ? '<button class="btn soft" style="flex:1" data-act="repost" data-id="' + n.id + '">' + (noteOn(n) ? '再貼久一點' : '再貼一次') + '</button>' : '') + '</div><div class="btns"><button class="btn ghost danger" style="flex:1" data-act="del-note" data-id="' + n.id + '">撕掉這張</button></div>'); },
  repost(e) { const n = one(e.dataset.id); n.at = nowIso(); n.day = T0(); if (n.ttl === 0) n.ttl = 0; put('note', n); toast('已重新貼上'); close(); },
  'del-note'(e) { const id = e.dataset.id; del(id); close(); toast('撕掉了', () => undel(id)); },
  'send-note'() { const t = $('nt').value.trim(); if (!t) { bad('nt', '點一句或寫一句'); return; } put('note', { from: ME, to: other(ME), text: t, color: noteColor, ttl: noteTtlSel, heart: false, day: T0(), at: nowIso() }); log('note', '貼了便利貼', 'note'); ping(NAME[ME] + ' 留了便利貼給你', t); close(); haptic(); toast('貼好了，會出現在 ' + NAME[other(ME)] + ' 的首頁'); },
  thanks() { const c = cardOf(other(ME), '感謝卡'); if (!c) { toast('先幫 ' + NAME[other(ME)] + ' 建一張集點卡'); return; } stampSheet(c, 'give', null, true); },
  async 'send-thx'() {
    const t = $('tt').value.trim() || '謝謝你', c = cardOf(other(ME), '感謝卡'), sid = uuid(), nid = uuid(); close();
    if (c) { c.stamps = [...(c.stamps || []), { id: sid, by: ME, why: t, day: T0() }]; await put('card', c); stampFx(ini(ME), c.c, '謝謝你'); }
    put('note', { id: nid, from: ME, to: other(ME), text: t, color: 1, heart: false, day: T0(), at: nowIso() });
    const hid = log('heart', '送 ' + NAME[other(ME)] + ' 一枚感謝章', 'stamp'); ping(NAME[ME] + ' 送你一枚感謝章', t);
    setTimeout(() => toast('感謝章蓋好了', () => { if (c) { const c2 = one(c.id); if (c2) { c2.stamps = (c2.stamps || []).filter(x => x.id !== sid); put('card', c2); } } del(nid); del(hid); }), 1300);
  },
  photo() { MKP = null; $('file').click(); },
  'mk-photo'(e) { const m = one(e.dataset.id); if (!m) return; const a = $('agree' + m.id); MKP = { id: m.id, agree: a ? a.value.trim() : '' }; if (a) a.blur(); $('file').click(); },
  'av-pre'(e) { haptic(); setAvatar({ preset: +e.dataset.i }); },
  'av-none'() { setAvatar({}); },
  'av-up'() { $('afile').click(); },
  'crop-save'(e) { cropSave(e); },
  'view-photo'(e) { const p = one(e.dataset.id); if (!p) return; const src = p.src || URLS.get(p.path) || ''; sheet('<h3>照片</h3><div class="viewer"><img src="' + esc(src) + '" alt=""></div><h3 style="margin-top:14px">' + esc(p.cap) + '</h3><p class="sub" style="margin-top:-8px">' + esc(NAME[p.by] || '') + ' · ' + ago(p.day) + '</p><div class="btns"><button class="btn ghost danger" style="flex:1" data-act="del-photo" data-id="' + p.id + '">刪除這張</button></div>'); },
  'del-photo'(e) { A.del(e); },
  async 'save-photo'() {
    const blob = PENDING; if (!blob) return; const mk = MKP && one(MKP.id) ? MKP : null, mm = mk && one(mk.id); const cap = mk ? mm.title : ($('pc').value.trim() || '今天'); const btn = document.querySelector('[data-act="save-photo"]'); btn.disabled = true; btn.textContent = '上傳中…';
    try {
      if (ONLINE) { const path = HOME.id + '/' + uuid() + '.jpg'; const { error } = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' }); if (error) throw error; await put('photo', Object.assign({ path, cap, by: ME, day: T0(), at: nowIso() }, mk ? { mk: mk.id } : {})); }
      else { const src = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); }); await put('photo', Object.assign({ src, cap, by: ME, day: T0(), at: nowIso() }, mk ? { mk: mk.id } : {})); }
      MKP = null; close(); tab = 'us';
      if (mk && !mm.done) await A._mk(mm, mk.agree); else { log('photo', mk ? '補了和好合照：' + cap : '加了一張合照', 'photo'); ping(NAME[ME] + (mk ? ' 補了和好合照' : ' 加了一張合照'), cap); toast(mk ? '合照存進紀錄了' : '加到合照了'); }
      render();
    } catch (err) { btn.disabled = false; btn.textContent = '再試一次'; toast('上傳失敗，請再試一次'); }
  },
  'new-mk'() { sheet('<h3>和好紀錄</h3><p class="sub" style="margin-top:-6px">各自寫完，才會看到對方的</p><label for="mt">這次是什麼事</label><input type="text" id="mt" placeholder="例如：週末要不要回家"><label for="mw">發生了什麼（我這邊的版本）</label><textarea id="mw"></textarea><label for="mf">我當時的感受</label><input type="text" id="mf" placeholder="例如：覺得被忽略"><p class="hint" style="text-align:left;margin-top:16px">和好後拍張合照，' + esc(NAME[other(ME)]) + ' 可以晚點寫</p><div class="btns stick"><button class="btn" style="flex:1" data-act="save-mk" data-k="photo">' + svg('photo') + '送出，拍合照和好</button><button class="link mkskip" data-act="save-mk">先送出，晚點再和好</button></div>'); },
  'save-mk'(e) { const t = $('mt').value.trim(), w = $('mw').value.trim(); if (!t || !w) { toast('寫一下是什麼事和發生什麼'); return; } const m = { id: uuid(), title: t, d: null, b: null, agree: '', done: false, day: T0(), at: nowIso() }; m[ME] = { what: w, feel: $('mf').value.trim() || '沒寫' }; const pr = put('makeup', m); ping(NAME[ME] + ' 寫了和好紀錄', '也可以補上你這邊的版本'); if (e && e.dataset.k === 'photo') { MKP = { id: m.id, agree: '' }; $('file').click(); } Promise.resolve(pr).then(() => { close(); tab = 'us'; render(); toast(e && e.dataset.k === 'photo' ? '已送出，選一張合照就和好了' : '已送出，隨時可以拍合照和好'); }); },
  'write-mk'(e) { const m = one(e.dataset.id); sheet('<h3>' + esc(m.title) + '</h3><label for="mw">發生了什麼（我這邊的版本）</label><textarea id="mw"></textarea><label for="mf">我當時的感受</label><input type="text" id="mf"><div class="btns"><button class="btn" style="flex:1" data-act="save-mk2" data-id="' + m.id + '">送出我的版本</button></div>'); },
  async 'save-mk2'(e) { const m = await fresh(e.dataset.id), w = $('mw').value.trim(); if (!m) return; if (!w) { toast('寫一下發生什麼'); return; } m[ME] = { what: w, feel: $('mf').value.trim() || '沒寫' }; put('makeup', m); ping(NAME[ME] + ' 也寫好和好紀錄了', '可以一起看了'); close(); toast(m[other(ME)] ? '兩個人都寫好了，可以一起看' : '已送出'); },
  async makeup(e) { const m = one(e.dataset.id), a = $('agree' + m.id), v = a ? a.value.trim() : ''; if (a) a.blur(); await A._mk(m, v); render(); },
  async _mk(m, agree) { m = (await fresh(m.id)) || m; m.agree = agree || '下次先好好說'; m.done = true; await put('makeup', m); const c = cardOf('us', '就愛卡'); if (c) { c.stamps = [...(c.stamps || []), { by: ME, why: '和好：' + m.title, day: T0() }]; await put('card', c); stampFx('♥', c.c, '和好了'); fundDue(c, 1, '和好：' + m.title); } log('talk', '和好了：' + m.title, 'makeup'); ping('和好了', m.agree); },
  'save-set'() { saveSet(); },
  async push() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) { sheet('<h3>先加到主畫面</h3><p>iPhone 要先把 DuoNest 加到主畫面才能收通知：</p><ol style="line-height:2;padding-left:20px"><li>用 Safari 打開這個網址</li><li>按下方的「分享」按鈕</li><li>選「加入主畫面」</li><li>從主畫面打開 DuoNest，再回到這裡開啟通知</li></ol><p class="sub">需要 iOS 16.4 以上。</p>'); return; }
    if (!ONLINE || !CFG.vapidPublicKey) { toast('接上雲端後才能開啟通知'); return; }
    try {
      const perm = await Notification.requestPermission(); if (perm !== 'granted') { toast('通知沒有被允許，可以到 iPhone 設定裡打開'); return; }
      const reg = await navigator.serviceWorker.ready;
      const key = Uint8Array.from(atob(CFG.vapidPublicKey.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - CFG.vapidPublicKey.length % 4) % 4)), c => c.charCodeAt(0));
      const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
      const { data: { user } } = await sb.auth.getUser();
      const { error } = await sb.from('push_subs').upsert({ endpoint: sub.endpoint, user_id: user.id, home_id: HOME.id, sub: sub.toJSON() });
      if (error) throw error; close(); toast('通知開好了'); haptic();
    } catch (err) { toast('開啟通知失敗：' + (err.message || err)); }
  },
  async 'push-check'() {
    const P = NAME[other(ME)];
    sheet('<h3>通知檢查</h3><div id="pchk"><p class="sub">檢查中…</p></div>');
    if (!ONLINE) { $('pchk').innerHTML = '<p class="sub">示範模式沒有通知，接上雲端後才能檢查。</p>'; return; }
    let local = false; try { if ('serviceWorker' in navigator && 'PushManager' in window && Notification.permission === 'granted') { const reg = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 2500))]); local = !!(reg && await reg.pushManager.getSubscription()); } } catch (_) {}
    let st = null; try { const r = await sb.functions.invoke('notify', { body: { status: true } }); st = r.data; } catch (_) {}
    const box = $('pchk'); if (!box) return;
    const line = (ok, t, d) => '<div class="pck' + (ok ? ' ok' : '') + '">' + svg(ok ? 'check' : 'clock') + '<span><b>' + t + '</b><small>' + d + '</small></span></div>';
    box.innerHTML = '<div class="group pad">' +
      line(local, '這支手機', local ? '通知已開啟' : '還沒開啟，按下面的按鈕開啟') +
      (st ? line(st.me > 0, '我的帳號', st.me > 0 ? '伺服器登記了 ' + st.me + ' 支手機' : '伺服器還沒有登記到我的手機') + line(st.partner > 0, esc(P) + ' 的手機', st.partner > 0 ? '通知已開啟' : '還沒開啟。請 ' + esc(P) + ' 在自己的手機打開 DuoNest，右上角設定 → 開啟通知') : line(false, '伺服器', '現在連不上，等一下再試')) +
      '</div><div class="btns">' + (local ? '<button class="btn" style="flex:1" data-act="push-test">寄一則測試通知到這支手機</button>' : '<button class="btn" style="flex:1" data-act="push">開啟通知</button>') + '</div>' +
      '<p class="hint">每天 ' + esc(settings().digest || '20:00') + ' 的摘要和行程提醒都走同一條路，測試通知收得到，那些就收得到。</p>';
  },
  async 'push-test'(e) {
    if (e) e.disabled = true;
    try { const r = await sb.functions.invoke('notify', { body: { self: true } }), d = r.data || {};
      if (r.error) toast('伺服器現在連不上，等一下再試');
      else if (d.sent > 0) toast('已寄出，幾秒內會跳出來。沒看到就檢查 iPhone 設定 → 通知 → DuoNest，還有專注模式');
      else if ((d.errs || []).length) toast('寄不出去（代碼 ' + d.errs[0] + '），請回設定按「重新連結這支手機」');
      else toast('伺服器沒有登記到這支手機，請回設定按「開啟通知」');
    } catch (err) { toast('寄不出去：' + (err.message || err)); }
    if (e) e.disabled = false;
  },
  /* shopping mode: the Sunday list in big type; either of us ticks, both phones follow */
  'shop-open'(e) { const p = (e && e.dataset && e.dataset.id && one(e.dataset.id)) || shopPlan(); SHOP = p ? p.id : null; if (p) shopSheet(); else shopEmpty(); },
  async 'shop-tick'(e) { const p = await fresh(SHOP); if (!p) return; const n = e.dataset.k, got = new Set(p.got || []); got.has(n) ? got.delete(n) : got.add(n); p.got = [...got]; haptic(); sfx(got.has(n) ? 'done' : 'tap'); await put('plan', p); shopSheet(); },
  'shop-pick'(e) { e.classList.toggle('on'); haptic(); },
  async 'shop-more'() { const i = $('shop-in'), v = i ? i.value.trim() : '';
    if (!SHOP) { const names = [...document.querySelectorAll('#sheet .shoppick button.on')].map(b => b.dataset.k).concat(v.split(/[、,，]\s*/).map(x => x.trim()).filter(Boolean)).filter((x, k, a) => a.indexOf(x) === k); if (!names.length) { toast('先選或寫一樣要買的'); return; } const sun = nextSun(); SHOP = await put('plan', { t: '採買', type: 'out', day: sun, s: 14 * 60, d: 60, who: 'us', shop: true, buy: names.join('、'), by: ME }); render(); shopSheet(); return; }
    if (!v) return; const p = await fresh(SHOP); if (!p) return; const have = shopItems(p), add = v.split(/[、,，]\s*/).map(x => x.trim()).filter(x => x && !have.includes(x)); if (add.length) { p.buy = have.concat(add).join('、'); p.shop = true; await put('plan', p); } shopSheet(); const j = $('shop-in'); if (j) j.focus(); },
  async 'shop-done'() {
    const p = await fresh(SHOP); if (!p) return; const got = (p.got || []).filter(n => shopItems(p).includes(n)), left = shopItems(p).filter(n => !got.includes(n)), s0 = snap(p.id), snaps = [];
    const sups = all('supply').filter(x => got.includes(x.t)); sups.forEach(x => { snaps.push(snap(x.id)); const t0 = T0(), dates = [...(x.dates || []), t0].slice(-6); put('supply', Object.assign(x, { lastAt: t0, dates })); });
    if (p.rp) p.oks = [...new Set([...(p.oks || []), p.day <= T0() ? T0() : p.day])]; else p.ok = true;
    await put('plan', p); SHOP = null; close(); render(); haptic(); sfx('done');
    ping(NAME[ME] + ' 採買完成', got.length ? '買了：' + got.join('、') : '');
    toast('採買完成' + (sups.length ? '，' + sups.length + ' 樣補貨已更新' : '') + (left.length ? '，還有 ' + left.length + ' 樣沒買到' : ''), () => { unsnap(s0); snaps.forEach(unsnap); setTimeout(render, 50); });
  },
  async invite() { const text = '來加入我們的 DuoNest！用 Safari 打開 ' + location.href.split('#')[0] + ' ，選「我有配對碼」，輸入 ' + HOME.code; try { if (navigator.share) { await navigator.share({ text }); return; } await navigator.clipboard.writeText(text); toast('已複製邀請訊息'); } catch (e) {} },
  'ob-open'() { close(); LS.set('swiped', 0); coachPlayed = false; OB.step = 0; ob(); },
  'ob-skip'() { OB.step = 3; ob(); },
  'ob-path'(e) { OB.path = e.dataset.k; OB.err = ''; OB.step = e.dataset.k === 'join' ? 10 : e.dataset.k === 'login' ? 11 : 4; ob(); },
  'ob-back'() { obSave(); OB.err = ''; OB.step = OB.step === 10 || OB.step === 4 || OB.step === 11 ? 3 : Math.max(0, OB.step - 1); ob(); },
  'ob-next'() {
    obSave(); OB.err = '';
    if (OB.step === 4 && (!NAME.d || !NAME.b)) { OB.err = '兩個名字都要填'; ob(); return; }
    if (OB.step === 6) { if (HOME && LS.get('ob', 0)) { OB.step = 7; ob(); return; } obCreate(); return; }
    if (OB.step === 7) { obClose(); render(); toast('準備好了，從今天開始'); return; }
    if (OB.step === 10) { obJoin(); return; }
    if (OB.step === 11) { obLogin(); return; }
    if (OB.step === 3) return;
    if (HOME && OB.step === 2) { obClose(); return; } // replaying the intro
    OB.step++; ob();
  },
  'ob-own'() {}
};
async function saveSet() {
  if (!$('n1')) return; const a = $('n1').value.trim(); if (!a) { bad('n1', '名字不能空白'); return; }
  const s = settings(); s.homeName = $('n0').value.trim() || '我們的小窩'; s.digest = $('s-digest').value || '20:00'; s.bill = +$('s-bill').value; s.prefs = Object.assign({}, s.prefs); LS.set('sound', $('p-sound').checked); s.prefs[ME] = { chore: $('p-chore').checked, supply: $('p-supply').checked, partner: $('p-partner').checked, thanks: $('p-thanks').checked };
  if (!JOINED && $('n2')) { const b = $('n2').value.trim(); if (b) { s.partnerName = b; NAME[other(ME)] = b; } }
  const renamed = NAME[ME] !== a; NAME[ME] = a; await put('settings', s);
  if (renamed) { if (ONLINE) await sb.from('members').update({ name: a }).eq('home_id', HOME.id).eq('slot', ME); else LS.set('names', NAME); }
  if (!ONLINE) LS.set('names', NAME);
  render(); toast('已儲存');
}
document.addEventListener('change', e => { if (e.target.closest && e.target.closest('#setbox')) saveSet(); });
let PENDING = null;
async function shrinkSquare(file, size) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const m = Math.min(img.width, img.height), cv = document.createElement('canvas'); cv.width = cv.height = size;
  cv.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, size, size); URL.revokeObjectURL(url);
  return new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85));
}
async function shrink(file, max) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const k = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement('canvas');
  cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
  return new Promise(r => cv.toBlob(r, 'image/jpeg', 0.82));
}

/* ---------- events ---------- */
/* iOS: stop double-tap and pinch from zooming the page (quick taps on steppers used to zoom in) */
['gesturestart', 'gesturechange', 'gestureend'].forEach(ev => document.addEventListener(ev, e => e.preventDefault(), { passive: false }));
document.addEventListener('dblclick', e => e.preventDefault());
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'rp') { e.preventDefault(); const b = document.querySelector('[data-act="reply"]'); if (b) b.click(); } });
let swp = null, justSwiped = 0, openRow = null, lp = null, lpFired = false, lastScroll = 0;
let lastY = 0;
addEventListener('scroll', e => { if (e.target === document) { if (scrollY === lastY) return; lastY = scrollY; } lastScroll = Date.now(); }, { passive: true, capture: true });
const lactW = r => { const l = r.parentElement.querySelector('.lact'); return l ? l.offsetWidth : 0; };
function closeRow(r) { r = r || openRow; if (!r) return; r.style.setProperty('--dx', '0px'); r.classList.remove('open', 'arm'); const w = r.parentElement; setTimeout(() => { if (!r.classList.contains('open') && !r.classList.contains('dragging')) w.classList.remove('swon', 'l'); }, 240); if (openRow === r) openRow = null; }
function lpCancel() { if (lp) { clearTimeout(lp.t); lp = null; } }
/* rows: swipe right = main action, swipe left = reveal more actions, long press = menu.
   Touches that start at the screen edge are left alone so the system back gesture keeps working. */
main.addEventListener('pointerdown', e => {
  if (swp || e.isPrimary === false) return;
  const r = e.target.closest('.row[data-swipe]'); if (openRow && openRow !== r) closeRow();
  if (!r || e.target.closest('button') || e.clientX < 22 || e.clientX > innerWidth - 22 || Date.now() - lastScroll < 320) return;
  swp = { r, id: e.pointerId, x: e.clientX, y: e.clientY, sy: scrollY, dx: 0, dir: 0, on: false, base: r.classList.contains('open') ? -lactW(r) : 0 };
});
main.addEventListener('pointermove', e => {
  if (!swp || e.pointerId !== swp.id) return; const dx = e.clientX - swp.x, dy = e.clientY - swp.y, r = swp.r;
  if (!swp.on) {
    if ((Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx) * 0.6) || scrollY !== swp.sy || Date.now() - lastScroll < 320 || !r.isConnected) { swp = null; return; }
    if (Math.abs(dx) > 26 && Math.abs(dx) > Math.abs(dy) * 2.5) {
      const bx = r.parentElement.getBoundingClientRect(), hit = document.elementFromPoint(swp.x, swp.y), hr = hit && hit.closest('.swipe');
      if (swp.y < bx.top || swp.y > bx.bottom || (hr && hr !== r.parentElement)) { swp = null; return; }
      main.querySelectorAll('.swipe.swon').forEach(w => { if (w !== r.parentElement) { const o = w.querySelector('.row'); if (o) { o.classList.remove('dragging', 'open', 'arm'); o.style.setProperty('--dx', '0px'); } w.classList.remove('swon', 'l'); } });
      if (openRow && openRow !== r) openRow = null;
      swp.on = true; swp.dir = swp.base ? 0 : (dx > 0 ? 1 : -1); swp.x = e.clientX; lpCancel(); try { r.setPointerCapture(e.pointerId); } catch (_) {} r.classList.add('dragging'); r.parentElement.classList.add('swon');
    }
  }
  if (swp && swp.on) { const W = lactW(r); let v = swp.base + (e.clientX - swp.x); if (swp.dir > 0) v = Math.max(0, v); if (swp.dir < 0) v = Math.min(0, v); v = Math.min(r.dataset.nor ? 0 : r.offsetWidth, v); if (v < -W) v = -W + (v + W) * 0.3; swp.dx = v; r.parentElement.classList.toggle('l', v < 0); r.style.setProperty('--dx', v + 'px'); const arm = v > r.offsetWidth * 0.45; if (arm !== r.classList.contains('arm')) { r.classList.toggle('arm', arm); if (arm) haptic(); } }
});
function swipeEnd(e) {
  if (!swp || (e && e.pointerId !== swp.id)) return; const { r, dx, on } = swp; swp = null; if (!on || !r.isConnected) return; justSwiped = Date.now(); if (Math.abs(dx) > 30 && !LS.get('swiped', 0)) { LS.set('swiped', 1); document.querySelectorAll('.coach').forEach(c => c.remove()); } r.classList.remove('dragging'); const W = lactW(r), w = r.parentElement, id = r.dataset.swipe, k = r.dataset.kind;
  if (dx > r.offsetWidth * 0.45) {
    LS.set('swiped', 1);
    if (k === 'chore') { w.classList.add('go'); r.style.setProperty('--dx', r.offsetWidth + 'px'); w.style.maxHeight = w.offsetHeight + 'px'; setTimeout(() => w.classList.add('gone'), 120); setTimeout(() => completeChore(id), 380); }
    else { closeRow(r); sfx('done'); setTimeout(() => A[k === 'claim' ? 'claim' : k === 'supply' ? 'restock' : 'paid']({ dataset: { id } }), 180); }
  } else if (dx < -W * 0.55) { r.style.setProperty('--dx', -W + 'px'); r.classList.remove('arm'); r.classList.add('open'); openRow = r; haptic(); }
  else closeRow(r);
}
addEventListener('pointerup', swipeEnd, true); addEventListener('pointercancel', swipeEnd, true);
/* swipe the page sideways to move between tabs. Rows, notes and anything that scrolls sideways keep their own swipes,
   and the outer 28px are left to the phone's own back gesture */
(() => {
  let g = null;
  const own = t => { for (let e = t; e && e !== main && e.nodeType === 1; e = e.parentElement) { if (e.matches('.swipe,.chips,.stickies,input,textarea,select,[data-noswipe],#pwrap,.pcal,.crop,.dragging')) return true; if (e.scrollWidth > e.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true; } return false; };
  const rest = () => { main.style.transform = ''; main.style.opacity = ''; };
  main.addEventListener('touchstart', e => { g = null; if (e.touches.length !== 1 || $('sheet').classList.contains('on') || document.documentElement.classList.contains('fs')) return; const t = e.touches[0]; if (t.clientX < 28 || t.clientX > innerWidth - 28 || own(e.target)) return; g = { x: t.clientX, y: t.clientY, t: Date.now(), on: false, dx: 0 }; }, { passive: true });
  main.addEventListener('touchmove', e => {
    if (!g) return; const t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y;
    if (!g.on) { if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { g = null; return; } if (Math.abs(dx) < 16 || Math.abs(dx) < Math.abs(dy) * 1.8) return; g.on = true; lpCancel(); }
    g.dx = dx; const i = TABS.indexOf(tab), edge = (dx > 0 && i === 0) || (dx < 0 && i === TABS.length - 1);
    main.style.transition = 'none'; main.style.transform = 'translateX(' + Math.round(dx * (edge ? .1 : .32)) + 'px)'; main.style.opacity = edge ? '' : Math.max(.55, 1 - Math.abs(dx) / 520);
  }, { passive: true });
  const end = () => {
    if (!g) return; const x = g; g = null; if (!x.on) return;
    const v = Math.abs(x.dx) / Math.max(1, Date.now() - x.t), to = TABS[TABS.indexOf(tab) + (x.dx < 0 ? 1 : -1)];
    if (to && (Math.abs(x.dx) > 72 || (v > .5 && Math.abs(x.dx) > 36))) {
      choreS = false; choreQ = ''; tab = to; haptic(); sfx('tap'); rest(); render();
      if (!CALM.matches) { main.classList.remove('pg-r', 'pg-l'); void main.offsetWidth; main.classList.add(x.dx < 0 ? 'pg-r' : 'pg-l'); setTimeout(() => main.classList.remove('pg-r', 'pg-l'), 320); }
    } else { main.style.transition = 'transform .24s cubic-bezier(.3,1.15,.45,1),opacity .2s'; rest(); setTimeout(() => { main.style.transition = ''; }, 260); }
  };
  main.addEventListener('touchend', end); main.addEventListener('touchcancel', end);
})();
/* long press (or right click) on a row, note or stamp card opens its menu */
function lpOpen(el) { lpFired = true; if (swp && swp.on) return; swp = null; closeRow(); haptic(); sfx('open'); const [k, id] = el.dataset.lp.split(':'); if (k === 'stamp') { const [cid, i] = id.split('#'); A['stamp-info']({ dataset: { id: cid, i } }); return; } if (k === 'askd') { A['ask-info']({ dataset: { id } }); setTimeout(() => { const q = document.querySelector('.adq'); if (q) q.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 60); return; } longPress(k, id); }
document.addEventListener('pointerdown', e => { lpFired = false; lpCancel(); const el = e.target.closest('[data-lp]'), bt = e.target.closest('button'); if (!el || (bt && bt !== el)) return; lp = { x: e.clientX, y: e.clientY, t: setTimeout(() => { lp = null; lpOpen(el); }, 480) }; }, true);
document.addEventListener('pointermove', e => { if (lp && (Math.abs(e.clientX - lp.x) > 9 || Math.abs(e.clientY - lp.y) > 9)) lpCancel(); }, true);
['pointerup', 'pointercancel', 'scroll'].forEach(ev => addEventListener(ev, lpCancel, true));
// no system selection / copy menu anywhere except inside fields
document.addEventListener('selectstart', e => { if (!(e.target.closest && e.target.closest('input,textarea'))) e.preventDefault(); });
document.addEventListener('contextmenu', e => { if (!(e.target.closest && e.target.closest('input,textarea,[data-lp]'))) e.preventDefault(); });
document.addEventListener('contextmenu', e => { const el = e.target.closest('[data-lp]'); if (!el) return; e.preventDefault(); lpCancel(); if (!lpFired) lpOpen(el); });
const SND = { 'snd-play': '', nope: '', 'stamp-info': 'open', snooze: 'done', handover: 'send', unstamp: 'del', 'row-del': 'del', 'm-done': '', 'm-heart': 'pop', stp: 'pick', done: '', claim: '', slot: 'open', sheet: 'open', 'edit-card': 'open', 'av-pre': 'pop', 'ask-stamp': 'send', 'send-note': 'send', redeem: 'send', 'send-thx': '', approve: 'tap', del: 'del', 'del-card': 'del', 'del-photo': 'del', 'save-set': 'done', 'save-card': 'done', save: 'done', 'save-photo': 'done', heart: 'pop', paid: 'done', restock: 'done', thanks: 'open', 'new-note': 'open', 'new-mk': 'open', history: 'open' };
const PICK = /(^|-)(pick|seg|who|lv|ftype|wday|dayp|dpick|dur|rp|rm|ty|when|cc|ci|kic|q|sq|chw|cardf|vopt|vw|vf|cv|fold-tg|cal-nav|ym|day|n|shift|view|nbox2|sd-q|sq-ch)$|^(cc|ci|kic|chw|cardf|seg|who|lv|cv)$/;
const sndOf = k => k in SND ? SND[k] : k === 'close' ? 'close' : PICK.test(k) ? 'pick' : /^(new|edit|open|view|history|nbox|tk-|tkt-|gift-new|wish-edit|stamp-info|pot-info|plan-tpl|plan-tray|vw-menu|his)/.test(k) ? 'open' : /(del|remove|rm)$/.test(k) ? 'del' : 'tap';
document.addEventListener('change', e => { if (e.target.matches('input[type=checkbox]')) sfx('toggle'); });
// buttons and links that have no action of their own (folds, summaries, plain links) still answer with a tap
document.addEventListener('click', e => { if (e.target.closest && !e.target.closest('[data-tab],[data-act],[data-go],[data-open]') && e.target.closest('button,summary,a,[role=button]')) sfx('tap'); }, true);
document.addEventListener('click', e => {
  if (lpFired) { lpFired = false; return; }
  if (Date.now() - justSwiped < 350) return;
  if (openRow && !e.target.closest('.lact')) { const same = e.target.closest('.row') === openRow; closeRow(); if (same) return; }
  const t = e.target.closest('[data-tab],[data-act],[data-go],[data-open]'); if (!t) return;
  sfx(t.dataset.act ? sndOf(t.dataset.act) : t.dataset.open ? 'open' : 'tab');
  if (t.dataset.act) { const f = A[t.dataset.act]; if (f) f(t); return; }
  if (t.dataset.tab) { if (t.dataset.tab !== tab) { choreS = false; choreQ = ''; } if (t.dataset.tab === tab && t.closest('nav') && !$('sheet').classList.contains('on')) { scrollTo({ top: 0, behavior: 'smooth' }); dock(true); return; } tab = t.dataset.tab; close(); render(); return; }
  if (t.dataset.go) { const g = t.dataset.go; if (g === 'confirm') { const el = $('confirm'); if (el) el.scrollIntoView({ behavior: 'smooth' }); else { tab = 'cards'; render(); } return; } tab = 'home'; homeSeg = g; close(); render(); return; }
  if (t.dataset.open) { const [k, id] = t.dataset.open.split(':'); if (k === 'card') openCard(id); else openItem(k, id); }
});
$('bg').addEventListener('click', () => { if (lpFired) { lpFired = false; return; } close(); });
$('who').addEventListener('click', openSettings); $('mwho').addEventListener('click', openSettings);
$('file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { PENDING = await shrink(f, ONLINE ? 1600 : 900); } catch (_) { toast('這張照片打不開'); return; }
  const url = URL.createObjectURL(PENDING);
  const mk = MKP && one(MKP.id);
  if (mk) { sheet('<h3>和好合照</h3><img class="preview" src="' + url + '" alt=""><p class="sub" style="margin-top:12px">這張會存進「' + esc(mk.title) + '」的紀錄裡。</p><div class="btns"><button class="btn" style="flex:1" data-act="save-photo">' + (mk.done ? '存進紀錄' : '存下來，和好了') + '</button></div>'); return; }
  sheet('<h3>加一張合照</h3><img class="preview" src="' + url + '" alt=""><label for="pc">寫一句話</label><input type="text" id="pc" maxlength="24" placeholder="例如：第一次一起煮火鍋"><div class="btns"><button class="btn" style="flex:1" data-act="save-photo">存到合照</button></div>');
});

$('afile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { await cropOpen(f); } catch (_) { toast('這張照片打不開'); }
});
let CROP = null;
async function cropOpen(f) {
  const url = URL.createObjectURL(f), img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  sheet('<h3>調整頭貼</h3><div class="crop" id="crop"><img src="' + url + '" alt="" draggable="false"><i></i></div><p class="hint">拖曳移動，兩指或用下面的滑桿放大縮小</p><input type="range" id="cz" min="100" max="400" value="100" aria-label="縮放"><div class="btns stick"><button class="btn" style="flex:1" data-act="crop-save">用這張</button></div>');
  const box = $('crop'), el = box.querySelector('img'), S = box.clientWidth, base = S / Math.min(img.width, img.height);
  CROP = { img, url, S, base, z: 1, x: 0, y: 0 };
  const draw = () => { const c = CROP, k = c.base * c.z, w = img.width * k, h = img.height * k; c.x = Math.min(0, Math.max(S - w, c.x)); c.y = Math.min(0, Math.max(S - h, c.y)); el.style.width = w + 'px'; el.style.height = h + 'px'; el.style.transform = 'translate(' + c.x + 'px,' + c.y + 'px)'; };
  const zoom = (z, cx, cy) => { const c = CROP, z2 = Math.min(4, Math.max(1, z)), r = z2 / c.z; c.x = cx - (cx - c.x) * r; c.y = cy - (cy - c.y) * r; c.z = z2; $('cz').value = Math.round(z2 * 100); draw(); };
  CROP.x = (S - img.width * base) / 2; CROP.y = (S - img.height * base) / 2; draw();
  const pts = new Map(); let d0 = 0, z0 = 1;
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  box.addEventListener('pointerdown', e => { e.preventDefault(); try { box.setPointerCapture(e.pointerId); } catch (_) {} pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) { d0 = dist(); z0 = CROP.z; } });
  box.addEventListener('pointermove', e => { const p0 = pts.get(e.pointerId); if (!p0) return; const dx = e.clientX - p0.x, dy = e.clientY - p0.y; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { CROP.x += dx; CROP.y += dy; draw(); } else if (pts.size === 2 && d0) { const r = box.getBoundingClientRect(), [a, b] = [...pts.values()]; zoom(z0 * dist() / d0, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top); } });
  const up = e => { pts.delete(e.pointerId); d0 = 0; }; box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  $('cz').addEventListener('input', e => zoom(+e.target.value / 100, S / 2, S / 2));
}
async function cropSave(btn) {
  const c = CROP; if (!c) return; btn.disabled = true; btn.textContent = '儲存中…';
  const k = c.base * c.z, cv = document.createElement('canvas'); cv.width = cv.height = 320;
  cv.getContext('2d').drawImage(c.img, -c.x / k, -c.y / k, c.S / k, c.S / k, 0, 0, 320, 320);
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85));
  try {
    if (ONLINE) { const path = HOME.id + '/avatar-' + ME + '-' + uuid() + '.jpg'; const { error } = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' }); if (error) throw error; URLS.set(path, URL.createObjectURL(blob)); await setAvatar({ path }); }
    else { const src = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); }); await setAvatar({ src, path: 'local' }); }
    URL.revokeObjectURL(c.url); CROP = null; close(); toast('頭貼換好了');
  } catch (err) { btn.disabled = false; btn.textContent = '再試一次'; toast('上傳失敗，再試一次'); }
}

/* ---------- sync ---------- */
async function loadMembers() {
  const { data, error } = await sb.from('members').select('slot,name').eq('home_id', HOME.id);
  if (error || !data) return; // offline: keep what we knew
  const s = settings(); NAME.b = s.partnerName || NAME.b || '另一半'; JOINED = false;
  (data || []).forEach(m => { NAME[m.slot] = m.name; if (m.slot === 'b') JOINED = true; }); LS.set('joined', JOINED);
}
let chan = null;
const tms = t => Date.parse(t) || 0;
function subscribe() {
  if (chan) sb.removeChannel(chan);
  chan = sb.channel('home-' + HOME.id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'entities', filter: 'home_id=eq.' + HOME.id }, p => {
      const row = p.new; if (!row || !row.id) return;
      const prev = ENTS.get(row.id);
      if (prev && tms(prev.updated_at) > tms(row.updated_at)) return;
      if (row.kind === 'card' && !row.deleted && (row.data.owner === ME || row.data.owner === 'us')) {
        const before = prev ? (prev.data.stamps || []).length : 0, after = (row.data.stamps || []).length;
        const last = (row.data.stamps || [])[after - 1];
        if (after > before && last && last.by !== ME) setTimeout(() => stampFx(ini(last.by), row.data.c, NAME[last.by] + ' 幫你蓋了章' + (last.why ? '：' + stampWhy(row.data, last) : '')), 50);
      }
      ENTS.set(row.id, row); persist(); soon();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'members', filter: 'home_id=eq.' + HOME.id }, async () => { await loadMembers(); soon(); });
  /* phones drop the live connection when the app sleeps or the network blips: reconnect and catch up instead of going quiet */
  const mine = chan;
  mine.subscribe(st => {
    if (chan !== mine) return;
    if (st === 'SUBSCRIBED') { if (subscribe.lost) { subscribe.lost = false; syncEnts(); } return; }
    if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') { subscribe.lost = true; clearTimeout(subscribe.t); subscribe.t = setTimeout(() => { if (chan === mine && HOME && document.visibilityState === 'visible') subscribe(); }, 2500); }
  });
}
/* fetch everything and keep whichever copy of each row is newer; re-render only when something changed */
async function fresh(id) {
  if (ONLINE && HOME && id) { try { const { data } = await sb.from('entities').select('*').eq('id', id).maybeSingle(); if (data) { const p = ENTS.get(id); if (!p || tms(p.updated_at) <= tms(data.updated_at)) { ENTS.set(id, data); persist(); } } } catch (_) {} }
  return one(id);
}
async function syncEnts() {
  if (!ONLINE || !HOME || syncEnts.busy) return; syncEnts.busy = true;
  try {
    const { data, error } = await sb.from('entities').select('*').eq('home_id', HOME.id); if (error || !data) return;
    let ch = false; data.forEach(r => { const p = ENTS.get(r.id); if (!p || tms(p.updated_at) < tms(r.updated_at) || (p.deleted !== r.deleted && tms(p.updated_at) <= tms(r.updated_at))) { ENTS.set(r.id, r); ch = true; } });
    if (ch) { persist(); soon(); }
  } finally { syncEnts.busy = false; }
}
// Redeeming a reward spends that many stamps (oldest first); the card counts again from what is left.
function spendTier(c, t) {
  const st = c.stamps || [], k = Math.min(t.n, st.length);
  c.spent = (c.spent || []).concat(st.slice(0, k).map(x => Object.assign({}, x, { for: t.r })));
  c.stamps = st.slice(k); (c.tiers || []).forEach(x => x.got = false); c.rounds = (c.rounds || 0) + 1;
}
// Cards redeemed before stamps were spent still show the reward as 已換 with every stamp kept: spend them now.
function settleCards() {
  all('card').forEach(c => { const got = (c.tiers || []).filter(t => t.got); if (!got.length) return; got.forEach(t => spendTier(c, Object.assign({}, t))); put('card', c); });
}
async function loadEnts() {
  const { data, error } = await sb.from('entities').select('*').eq('home_id', HOME.id);
  if (error) { toast('讀取失敗，顯示上次的資料'); return; }
  ENTS.clear(); (data || []).forEach(r => ENTS.set(r.id, r)); persist();
}
async function enterHome(m) {
  ME = m.slot; HOME = { id: m.home_id, code: (LS.get('home', {}) || {}).code };
  const { data: h } = await sb.from('homes').select('code').eq('id', HOME.id).maybeSingle(); if (h) HOME.code = h.code;
  LS.set('home', HOME); LS.set('me', ME);
  await loadEnts(); settleCards(); await loadMembers(); subscribe(); render();
  refreshUser().then(u => { if (u && u.email && !u.is_anonymous && LS.get('pendingPw', 0)) { toast('Email 確認好了，設定一個密碼'); A['acct-pw'](); } });
}
document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible' && ONLINE && HOME) { await loadEnts(); settleCards(); await loadMembers(); subscribe(); soon(); } else if (document.visibilityState === 'visible') soon(); });

/* ---------- planner: calendar + timeline for a day off ---------- */
Object.assign(P, {
  cal: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  bowl: '<path d="M4 11h16a8 8 0 01-16 0zM9 7c0-1.5 1-1.5 1-3M14 7c0-1.5 1-1.5 1-3"/>',
  walk: '<circle cx="13" cy="4.5" r="1.8"/><path d="M9 21l2-6-2-3 1-4 4 2 3 1M11 15l4 2 1 4"/>'
});
TITLE.plan = '行程規劃';
const PT = { meal: ['bowl', 'var(--amber)', '吃飯'], chore: ['house', 'var(--peach)', '家事'], out: ['walk', 'var(--teal)', '出門'], other: ['spark', 'var(--peri)', '其他'] };
const PQ = [['早餐', 'meal', 30], ['午餐', 'meal', 60], ['晚餐', 'meal', 60], ['下午茶', 'meal', 45], ['出門', 'out', 120], ['採買', 'out', 60], ['散步', 'out', 45], ['休息', 'other', 60]];
const PDUR = [[15, '15 分'], [30, '30 分'], [45, '45 分'], [60, '1 小時'], [90, '1.5 小時'], [120, '2 小時'], [180, '3 小時']];
const H0 = 6, H1 = 24, HH = 56, SNAP = 15;
const PL = Object.assign({ n: 1 }, LS.get('plan', null) || {}, { view: 'cal', day: T0(), ym: null });
const hm = m => pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const RP = { '': '不重複', w: '每週', '2w': '每兩週', m: '每月' };
const occurs = (p, day) => { if ((p.ex || []).includes(day)) return false; if (p.day === day) return true; if (!p.rp || day < p.day) return false; const n = diff(p.day, day); if (p.rp === 'w') return n % 7 === 0; if (p.rp === '2w') return n % 14 === 0; const d = parse(day); return p.rp === 'm' && d.getDate() === Math.min(parse(p.day).getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()); };
/* a repeating plan is stored once; each day gets a throw-away copy carrying that day and its own done mark (never saved back) */
const plans = day => all('plan').filter(p => occurs(p, day)).map(p => p.rp ? Object.assign({}, p, { day, ok: (p.oks || []).includes(day) }) : p).sort((a, b) => a.s - b.s || a.d - b.d);
const nextSun = () => { const d = new Date(); return addD(T0(), (7 - d.getDay()) % 7); };
const clash = (p, day) => plans(day).find(q => q.id !== p.id && q.s < p.s + p.d && q.s + q.d > p.s && (q.who === 'us' || p.who === 'us' || q.who === p.who));
const dayExtras = day => { const d = parse(day), last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); return { bills: all('bill').filter(b => Math.min(+b.day || 1, last) === d.getDate()), bigs: all('chore').filter(c => c.big && c.next === day) }; };
let SHOP = null, SHOP_SIG = '', WK_ALL = {};
/* 常用: the things people look for, one tap from the first screen, each with its current state in plain words */
const notifState = () => typeof Notification === 'undefined' || !('PushManager' in window) ? 'none' : Notification.permission === 'granted' ? 'on' : 'off';
function quickHtml() {
  const sp = shopPlan(), from = addD(T0(), -6), wk = all('hist').filter(x => x.type === 'chore' && x.day >= from), n = u => wk.filter(x => x.who === u).length, lv = tkLive(), ns = notifState();
  const tile = (act, ic, col, t, badge) => '<button class="qk" data-act="' + act + '"><span class="qk-i">' + chip(ic, col) + (badge ? '<i>' + badge + '</i>' : '') + '</span><b>' + t + '</b></button>';
  return '<div class="qkrow">' +
    tile('shop-open', 'cart', CAT.supply, '採買清單', sp ? shopItems(sp).length : '') +
    tile('week-log', 'chart', CAT.us, '本週回顧', '') +
    tile('tk-all', 'ticket', CAT.stamp, '票券夾', lv || '') +
    tile('push-check', 'bell', ns === 'on' ? 'var(--ok)' : 'var(--coral)', '通知', ns === 'on' || !ONLINE ? '' : '!') + '</div>' +
    (ns !== 'on' && ONLINE ? '<button class="qkwarn" data-act="' + (ns === 'off' ? 'push' : 'push-check') + '">' + svg('bell') + '<span><b>這支手機還沒開通知</b><small>現在收不到每日摘要和行程提醒，點這裡開啟</small></span>' + svg('chev') + '</button>' : '');
}
const shopItems = p => p && p.buy ? p.buy.split(/[、,，]\s*/).map(x => x.trim()).filter(Boolean) : [];
const shopPlan = () => all('plan').filter(x => (x.shop || x.buy) && shopItems(x).length && !x.ok && (x.rp || x.day >= addD(T0(), -1))).sort((a, b) => (a.day < b.day ? -1 : 1))[0] || null;
function shopEmpty() {
  const low = all('supply').filter(x => supLeft(x) <= 3).map(x => x.t), sun = nextSun();
  sheet('<h3>採買清單</h3><p class="sub" style="margin-top:-8px">還沒有清單。選好要買的，會排在 ' + md(sun) + ' 週日的採買</p>' +
    (low.length ? '<label>快用完的</label><div class="chips wrap shoppick">' + low.map(x => '<button class="on" data-act="shop-pick" data-k="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>' : '') +
    '<label for="shop-in">其他要買的</label><input type="text" id="shop-in" maxlength="60" placeholder="例如：牛奶、雞蛋">' +
    '<div class="btns"><button class="btn" style="flex:1" data-act="shop-more">建立採買清單</button></div>');
}
function shopSheet() {
  const p = SHOP && one(SHOP); if (!p) { SHOP = null; return; }
  const items = shopItems(p), got = new Set(p.got || []), n = items.filter(x => got.has(x)).length, ord = items.filter(x => !got.has(x)).concat(items.filter(x => got.has(x)));
  SHOP_SIG = p.buy + '|' + (p.got || []).join(',');
  sheet('<h3>採買清單</h3><p class="sub" style="margin-top:-8px">' + esc(p.t) + ' · ' + dayLabel(p.day) + ' · 買了 ' + n + ' / ' + items.length + '</p><div class="shopbar"><i style="width:' + (items.length ? Math.round(n / items.length * 100) : 0) + '%"></i></div>' +
    '<div class="shopl">' + ord.map(x => '<button class="' + (got.has(x) ? 'got' : '') + '" data-act="shop-tick" data-k="' + esc(x) + '"><i class="shopc">' + (got.has(x) ? svg('check') : '') + '</i><span>' + esc(x) + '</span></button>').join('') + '</div>' +
    '<div class="shopadd"><input type="text" id="shop-in" maxlength="40" enterkeyhint="done" placeholder="再加一樣"><button class="btn sm soft" data-act="shop-more">加入</button></div>' +
    '<div class="btns"><button class="btn" style="flex:1" data-act="shop-done">' + (n === items.length ? '買完了' : '先買到這裡，結束採買') + '</button></div>');
}
/* the partner ticked something while my list is open: follow along */
function shopFollow() { if (!SHOP || !$('sheet').classList.contains('on')) return; const h = $('sheet').querySelector('.sh-h h3'); if (!h || h.textContent !== '採買清單') { SHOP = null; return; } const p = one(SHOP); if (!p || p.ok) { SHOP = null; close(); return; } if (document.activeElement && document.activeElement.id === 'shop-in') return; if (p.buy + '|' + (p.got || []).join(',') !== SHOP_SIG) shopSheet(); }
async function shopAdd(names) {
  const sun = nextSun(); let p = all('plan').find(x => x.shop && x.day === sun && !x.ok) || all('plan').find(x => x.day === sun && !x.ok && /採買/.test(x.t));
  const have = p && p.buy ? p.buy.split(/[、,，]\s*/).filter(Boolean) : [], add = names.filter(n => !have.includes(n));
  if (p) await put('plan', Object.assign(p, { shop: true, buy: have.concat(add).join('、') }));
  else await put('plan', { t: '採買', type: 'out', day: sun, s: 14 * 60, d: 60, who: 'us', shop: true, buy: add.join('、'), by: ME });
  render(); toast(add.length ? '加進 ' + md(sun) + ' 週日的採買：' + add.join('、') : '已經在週日的採買清單裡了');
}
const pWho = p => p.who === 'us' ? '<span class="duo">' + avHtml(ME, 'xs') + avHtml(other(ME), 'xs') + '</span>' : avHtml(p.who || ME, 'xs');
const dayLabel = iso => { const d = parse(iso); return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 · 週' + WD[d.getDay()]; };
const planFree = day => { const now = new Date(), base = day === T0() ? Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30 : 9 * 60; let s = clamp(base, H0 * 60, H1 * 60 - 30); plans(day).forEach(p => { if (p.s < s + 30 && p.s + p.d > s) s = p.s + p.d; }); return clamp(Math.ceil(s / SNAP) * SNAP, H0 * 60, H1 * 60 - 30); };
// a chore counts as already scheduled only if it sits on today or later; yesterday's unticked plan no longer hides it
const planChores = day => { const used = new Set(all('plan').filter(p => p.ref && !p.ok && p.day >= T0()).map(p => p.ref)); return all('chore').filter(c => c.next <= day && !used.has(c.id)).sort(choreOrder); };
const planRow = p => { const t = PT[p.type] || PT.other; return '<div class="row prow' + (p.ok ? ' ok' : '') + '" data-act="plan-edit" data-id="' + p.id + '" data-day="' + p.day + '" data-lp="plan:' + p.id + '@' + p.day + '">' + chip(t[0], t[1]) + '<div class="t"><b>' + esc(p.t) + '</b><span class="meta2">' + pWho(p) + '<em>' + hm(p.s) + ' – ' + hm(p.s + p.d) + '</em>' + (p.rp ? '<i class="memo">' + svg('swap') + RP[p.rp] + '</i>' : '') + (clash(p, p.day) ? '<i class="memo clash">撞期</i>' : '') + (p.loc ? '<i class="memo">' + svg('pin') + esc(p.loc) + '</i>' : '') + (p.buy ? '<i class="memo">' + svg('box') + esc(p.buy) + '</i>' : '') + (p.memo ? '<i class="memo">' + svg('note') + esc(p.memo) + '</i>' : '') + '</span></div><div class="end"><button class="chk' + (p.ok ? ' done' : '') + '" data-act="plan-ok" data-id="' + p.id + '" data-day="' + p.day + '" aria-label="完成">' + (p.ok ? svg('check') : '') + '</button></div></div>'; };

function planCal() {
  const sel = parse(PL.day), base = PL.ym ? parse(PL.ym + '-01') : new Date(sel.getFullYear(), sel.getMonth(), 1), y = base.getFullYear(), m = base.getMonth(), first = new Date(y, m, 1).getDay(), n = new Date(y, m + 1, 0).getDate(), today = T0();
  const by = {}, mk = {}; for (let d = 1; d <= n; d++) { const v = y + '-' + pad(m + 1) + '-' + pad(d), a = plans(v), x = dayExtras(v); if (a.length) by[v] = a; if (x.bills.length || x.bigs.length) mk[v] = (x.bills.length ? '<u class="bl"></u>' : '') + (x.bigs.length ? '<u class="bg"></u>' : ''); }
  let g = ''; for (let i = 0; i < first; i++) g += '<span></span>';
  for (let d = 1; d <= n; d++) { const v = y + '-' + pad(m + 1) + '-' + pad(d), a = (by[v] || []).sort((p, q) => p.s - q.s); g += '<button type="button" class="' + (v === PL.day ? 'on' : '') + (v === today ? ' td' : '') + '" data-act="plan-day" data-k="' + v + '"><b>' + d + '</b><span class="dots">' + a.slice(0, 3).map(p => '<i style="--c:' + (PT[p.type] || PT.other)[1] + '"></i>').join('') + (mk[v] || '') + '</span></button>'; }
  const a = plans(PL.day), ex = dayExtras(PL.day), okN = a.filter(p => p.ok).length, wl = all('wish'), tp = all('ptpl'), pch = planChores(PL.day);
  return '<div class="calbox pcal"><div class="calhd"><button type="button" data-act="plan-ym" data-k="-1" aria-label="上個月">' + svg('chev') + '</button><b>' + y + ' 年 ' + (m + 1) + ' 月</b><button type="button" data-act="plan-ym" data-k="1" aria-label="下個月">' + svg('chev') + '</button></div><div class="calwd">' + [0, 1, 2, 3, 4, 5, 6].map(d => '<i>' + WD[d] + '</i>').join('') + '</div><div class="calgrid">' + g + '</div></div>' +
    '<h2><span class="hd">' + chip('cal', CAT.plan) + dayLabel(PL.day) + (a.length ? '<small class="pprog">完成 ' + okN + '/' + a.length + '</small>' : '') + '</span><span class="h2b">' + (PL.day !== today ? '<button class="btn sm ghost" data-act="plan-today">今天</button>' : '') + '<button class="btn sm soft" data-act="plan-new">' + svg('plus') + '新增</button></span></h2>' +
    (ex.bills.length || ex.bigs.length ? '<div class="pxs">' + ex.bills.map(b => '<button data-go="bill" style="--c:' + CAT.bill + '">' + svg('card') + '<span>繳 ' + esc(b.t) + ' $' + Number(b.amt).toLocaleString() + '</span></button>').join('') + ex.bigs.map(c => '<button data-go="chore" style="--c:' + CAT.chore + '">' + svg('spark') + '<span>大掃除：' + esc(c.t) + '</span></button>').join('') + '</div>' : '') +
    '<div class="list">' + (a.map(planRow).join('') || '<div class="empty sm tapable" data-act="plan-new">' + empty('cal', CAT.plan) + '這天還沒有安排，點一下新增</div>') + '</div>' +
    '<div class="btns"><button class="btn soft" style="flex:1" data-act="plan-view" data-k="tl">' + svg('clock') + '用時間軸排</button><button class="btn soft" style="flex:1" data-act="plan-tpl">' + svg('spark') + '假日範本</button></div>' +
    '<h2><span class="hd">' + chip('pin', CAT.plan) + '待排清單</span><span class="h2b"><button class="btn sm soft" data-act="wish-new">' + svg('plus') + '加一個</button></span></h2>' + (pch.length ? '<div class="tglabel">' + (PL.day === T0() ? '今天' : md(PL.day)) + '要做的家事 · 點一下排進空檔</div><div class="tgs wishes">' + pch.map(c => '<button class="tg" data-act="plan-chore" data-id="' + c.id + '">' + svg(look(c.t, 'house', '')[0]) + '<span>' + esc(c.t) + '<small> · ' + (c.big ? '大掃除' : LV[Math.min(3, +c.lv || 1) - 1][1]) + ' ' + chDur(c) + ' 分</small></span></button>').join('') + '</div>' : '') + (wl.length ? '<div class="tglabel">想做的事</div>' + '<div class="tgs wishes">' + wl.map(w => '<button class="tg" data-act="wish-edit" data-id="' + w.id + '" data-lp="wish:' + w.id + '">' + svg((PT[w.type] || PT.other)[0]) + '<span>' + esc(w.t) + (w.when && w.when !== 'any' ? '<small> · ' + WHEN[w.when] + '</small>' : '') + '</span></button>').join('') + '</div><p class="hint">點一下看詳細、排進 ' + md(PL.day) + '</p>' : '<p class="hint" style="text-align:left;margin-top:0">想吃的店、想去的地方先丟這裡，排行程時再點進來</p>');
}
function planLanes(a) {
  const out = []; let grp = [], end = -1;
  const flush = () => { const lanes = []; grp.forEach(p => { let i = lanes.findIndex(e => e <= p.s); if (i < 0) { i = lanes.length; lanes.push(0); } lanes[i] = p.s + Math.max(p.d, 30); p._l = i; }); grp.forEach(p => { p._n = lanes.length; out.push(p); }); grp = []; };
  a.forEach(p => { if (grp.length && p.s >= end) flush(); grp.push(p); end = Math.max(end, p.s + Math.max(p.d, 30)); if (grp.length === 1) end = p.s + Math.max(p.d, 30); });
  if (grp.length) flush(); return out;
}
const pevHtml = p => { const t = PT[p.type] || PT.other, top = (p.s - H0 * 60) / 60 * HH, h = Math.max(p.d / 60 * HH, 28), w = 100 / p._n; return '<div class="pev' + (p.ok ? ' ok' : '') + (h < 46 ? ' sm' : '') + '" data-id="' + p.id + '" data-day="' + p.day + '" style="--c:' + t[1] + ';top:' + top + 'px;height:' + h + 'px;left:calc(' + (p._l * w) + '% + 3px);width:calc(' + w + '% - 6px)"><i class="pev-h top" aria-hidden="true"></i><span class="pev-i">' + svg(t[0]) + '</span><span class="pev-x"><b>' + esc(p.t) + '</b><span class="pev-t">' + hm(p.s) + ' – ' + hm(p.s + p.d) + '</span></span><span class="pev-w">' + pWho(p) + '</span><i class="pev-h" aria-hidden="true"></i></div>'; };
const planTop = () => { const now = new Date(), m = PL.day === T0() ? now.getHours() * 60 + now.getMinutes() - 90 : 8 * 60, first = plans(PL.day)[0], t = first ? Math.min(first.s - 45, m) : m; return Math.max(0, (clamp(t, H0 * 60, H1 * 60) - H0 * 60) / 60 * HH); };
function planTl() {
  const n = PL.n, days = Array.from({ length: n }, (_, i) => addD(PL.day, i)), today = T0(), now = new Date(), nowM = now.getHours() * 60 + now.getMinutes();
  const rng = n === 1 ? dayLabel(PL.day) : md(days[0]) + ' – ' + md(days[n - 1]);
  const ch = planChores(days[n - 1]), trayN = ch.length + all('wish').length;
  let h = '<div class="ptool"><button type="button" class="pnav" data-act="plan-shift" data-k="-1" aria-label="往前">' + svg('chev') + '</button><button type="button" class="pdate" data-act="plan-today"><b>' + rng + '</b>' + (days.includes(today) ? '' : '<small>回到今天</small>') + '</button><button type="button" class="pnav" data-act="plan-shift" data-k="1" aria-label="往後">' + svg('chev') + '</button></div>';
  h += '<div class="pbar"><div class="seg pn">' + [1, 3, 5, 7].map(k => '<button type="button" class="' + (n === k ? 'on' : '') + '" data-act="plan-n" data-k="' + k + '">' + k + ' 日</button>').join('') + '</div>' + (trayN ? '<button type="button" class="ptray-b" data-act="plan-tray">' + svg('pin') + '待排<b>' + trayN + '</b></button>' : '') + '</div>';
  h += '<div class="ptl n' + n + '" id="ptl"><div class="phd"><span class="pgut"></span>' + days.map(d => { const x = parse(d); return '<button type="button" class="' + (d === today ? 'td' : '') + '" data-act="plan-pick" data-k="' + d + '"><i>週' + WD[x.getDay()] + '</i><b>' + x.getDate() + '</b></button>'; }).join('') + '</div>';
  h += '<div class="pwrap" id="pwrap"><div class="pgrid" style="height:' + (H1 - H0) * HH + 'px"><div class="pgut">' + Array.from({ length: H1 - H0 }, (_, i) => '<i style="top:' + i * HH + 'px">' + pad(H0 + i) + ':00</i>').join('') + '</div>';
  h += days.map(d => '<div class="pcol' + (d === today ? ' td' : '') + '" data-day="' + d + '">' + planLanes(plans(d)).map(pevHtml).join('') + (d === today && nowM >= H0 * 60 ? '<u class="pnow" style="top:' + (nowM - H0 * 60) / 60 * HH + 'px"></u>' : '') + '</div>').join('');
  return h + '</div></div></div><p class="hint gest"><span>' + svg('plus') + '點空白處新增</span><span>' + svg('clock') + '長按拖曳</span><span>' + svg('swap') + '上下拉桿改長短</span></p>';
}
PAGES.plan = () => '<div class="seg pseg">' + [['cal', 'cal', '月曆'], ['tl', 'clock', '時間軸']].map(v => '<button type="button" class="' + (PL.view === v[0] ? 'on' : '') + '" data-act="plan-view" data-k="' + v[0] + '">' + svg(v[1]) + v[2] + '</button>').join('') + '</div>' + (PL.view === 'cal' ? planCal() : planTl());
const planSave = () => LS.set('plan', { view: PL.view, n: PL.n });
function planScroll() { requestAnimationFrame(() => { const w = $('pwrap'); if (w) w.scrollTop = planTop(); scrollTo(0, 0); }); }
const WHEN = { soon: '這個週末', month: '這個月', next: '下個月', any: '有空再說' };
function wishForm(w) {
  const ty = w ? w.type || 'meal' : 'meal', who = w ? w.who || 'us' : 'us', wh = w ? w.when || 'any' : 'any', d = w ? w.d || 60 : 60;
  const seg = (id, act, v, opts) => '<div class="seg" id="' + id + '" data-v="' + v + '">' + opts.map(([k, l]) => '<button type="button" class="' + (String(v) === String(k) ? 'on' : '') + '" data-act="' + act + '" data-k="' + k + '">' + esc(l) + '</button>').join('') + '</div>';
  sheet('<h3>' + (w ? '修改待排' : '加進待排清單') + '</h3><p class="sub" style="margin-top:-8px">想吃的店、想去的地方先放這裡，排行程時點一下就帶入</p>' +
    '<label for="wt">想做什麼</label><input type="text" id="wt" maxlength="24" value="' + (w ? esc(w.t) : '') + '" placeholder="例如：去吃那間咖哩">' +
    '<label>類型</label>' + seg('wty', 'wish-ty', ty, Object.keys(PT).filter(k => k !== 'chore').map(k => [k, PT[k][2]])) +
    '<label>誰想做</label>' + seg('wwho', 'wish-who', who, [[ME, '我'], [other(ME), NAME[other(ME)]], ['us', '一起']]) +
    '<label>想在什麼時候</label>' + seg('wwhen', 'wish-when', wh, Object.entries(WHEN)) +
    '<label>大概要多久</label><div class="chips wrap" id="wdur" data-v="' + d + '">' + PDUR.map(x => '<button type="button" class="' + (d === x[0] ? 'on' : '') + '" data-act="wish-dur" data-k="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
    '<label for="wloc">地點<small class="lhint">選填</small></label><input type="text" id="wloc" maxlength="40" value="' + (w ? esc(w.loc || '') : '') + '" placeholder="例如：赤峰街 咖哩店">' +
    '<label for="wbud">預算<small class="lhint">選填</small></label><div class="inline money"><span>$</span><input type="number" id="wbud" min="0" inputmode="numeric" value="' + (w && w.bud ? w.bud : '') + '" placeholder="例如 800"></div>' +
    '<label for="wm">備註或網址<small class="lhint">選填</small></label><input type="text" id="wm" maxlength="80" value="' + (w ? esc(w.memo || '') : '') + '" placeholder="例如：要先訂位、IG 連結">' +
    (w ? '<button class="link delink" data-act="del" data-id="' + w.id + '">' + svg('trash') + '從清單刪除</button>' : '') +
    '<div class="btns stick">' + (w ? '<button class="btn ghost" style="flex:1" data-act="wish-use" data-id="' + w.id + '">排進行程</button>' : '') + '<button class="btn" style="flex:1" data-act="wish-save" data-id="' + (w ? w.id : '') + '">' + (w ? '儲存' : '加進清單') + '</button></div>');
  if (!w) setTimeout(() => $('wt') && $('wt').focus(), 250);
}
function planForm(p, isNew, occ, wish) {
  const ch = isNew ? planChores(p.day) : [];
  sheet('<h3>' + (isNew ? '新增行程' : '修改行程') + '</h3>' +
    '<label for="pt">要做什麼</label><input type="text" id="pt" maxlength="24" value="' + esc(p.t || '') + '" placeholder="例如：午餐吃拉麵"><input type="hidden" id="pref" value="' + esc(p.ref || '') + '"><input type="hidden" id="pwish" value="' + esc(wish || '') + '"><input type="hidden" id="pd0" value="' + (p.day < T0() ? T0() : p.day) + '">' +
    (isNew ? '<div class="chips wrap pq">' + PQ.map((q, i) => '<button type="button" data-act="plan-q" data-k="' + i + '">' + q[0] + '</button>').join('') + '</div>' + (ch.length ? '<p class="hint qlab">或把到期的家事排進來</p><div class="chips wrap pq">' + ch.slice(0, 12).map(c => '<button type="button" data-act="plan-q" data-id="' + c.id + '">' + esc(c.t) + '</button>').join('') + '</div>' : '') : '') +
        '<label for="ps">幾點開始</label><div class="inline ptime"><input type="time" id="ps" step="900" value="' + hm(p.s) + '"><span id="pe">到 ' + hm(p.s + p.d) + '</span></div>' +
    '<label>多久</label><div class="chips wrap dayp" id="pdur" data-v="' + p.d + '">' + (PDUR.some(x => x[0] === p.d) ? PDUR : PDUR.concat([[p.d, p.d + ' 分']]).sort((a, b) => a[0] - b[0])).map(x => '<button type="button" class="' + (p.d === x[0] ? 'on' : '') + '" data-act="plan-dur" data-k="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
    '<label>誰</label><div class="seg" id="pw" data-v="' + p.who + '">' + [[ME, '我'], [other(ME), NAME[other(ME)]], ['us', '一起']].map(w => '<button type="button" class="' + (p.who === w[0] ? 'on' : '') + '" data-act="plan-who" data-k="' + w[0] + '">' + esc(w[1]) + '</button>').join('') + '</div>' +
    folds('[[F:pd:哪一天]]' + calGrid('pd', p.day < T0() ? T0() : p.day) + '[[/F]][[F:prp:重複]]<div class="seg" id="prp" data-v="' + (p.rp || '') + '">' + Object.keys(RP).map(k => '<button type="button" class="' + ((p.rp || '') === k ? 'on' : '') + '" data-act="plan-rp" data-k="' + k + '">' + RP[k] + '</button>').join('') + '</div>[[/F]][[F:prm:提醒]]<div class="seg" id="prm" data-v="' + (p.rm === undefined ? 10 : p.rm) + '">' + [[0, '不提醒'], [10, '10 分鐘前'], [30, '30 分鐘前']].map(k => '<button type="button" class="' + ((p.rm === undefined ? 10 : +p.rm) === k[0] ? 'on' : '') + '" data-act="plan-rm" data-k="' + k[0] + '">' + k[1] + '</button>').join('') + '</div><p class="hint" style="text-align:left">時間快到時，兩個人的手機都會收到通知</p>[[/F]][[F:pmore:類型、地點、備註]]<label>類型</label><div class="seg" id="pty" data-v="' + p.type + '">' + Object.keys(PT).map(k => '<button type="button" class="' + (p.type === k ? 'on' : '') + '" data-act="plan-ty" data-k="' + k + '">' + PT[k][2] + '</button>').join('') + '</div><label for="ploc">地點（選填）</label><div class="inline ploc"><input type="text" id="ploc" maxlength="40" value="' + esc(p.loc || '') + '" placeholder="例如：一蘭拉麵 信義店">' + (p.loc ? '<a class="btn sm soft" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.loc) + '">' + svg('pin') + '地圖</a>' : '') + '</div><label for="pbuy">要買的東西（選填）</label><input type="text" id="pbuy" maxlength="120" value="' + esc(p.buy || '') + '" placeholder="例如：貓砂、洗碗精"><label for="pm">備註（選填）</label><input type="text" id="pm" maxlength="60" value="' + esc(p.memo || '') + '" placeholder="例如：訂位 12:30、記得帶環保袋">[[/F]]') +
    (!isNew && p.ref && one(p.ref) && !p.ok ? '<div class="btns"><button class="btn soft" style="flex:1" data-act="plan-done" data-id="' + p.id + '" data-day="' + (occ || '') + '">' + svg('check') + '這件家事做完了</button></div>' : '') +
    (isNew ? '' : p.rp && occ ? '<button class="link delink" data-act="plan-del" data-id="' + p.id + '" data-day="' + occ + '">' + svg('trash') + '只刪 ' + md(occ) + ' 這一次</button><button class="link delink" data-act="plan-del" data-id="' + p.id + '">' + svg('trash') + '刪除整個重複行程</button>' : '<button class="link delink" data-act="plan-del" data-id="' + p.id + '">' + svg('trash') + '刪除這一項</button>') +
    '<div class="btns stick"><button class="btn" style="flex:1" data-act="plan-save" data-id="' + (isNew ? '' : p.id) + '">' + (isNew ? '排進去' : '儲存') + '</button></div>');
  syncFolds();
}
const planEnd = () => { const v = ($('ps').value || '09:00').split(':'), s = +v[0] * 60 + +v[1], d = +$('pdur').dataset.v || 60; $('pe').textContent = '到 ' + hm(s + d); };
document.addEventListener('input', e => { if (e.target && e.target.id === 'ps') planEnd(); });
const segPick = (e, id) => { const g = $(id); g.dataset.v = e.dataset.k; g.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e)); haptic(); };
Object.assign(A, {
  'go-plan'() { tab = 'plan'; PL.view = 'cal'; PL.day = T0(); PL.ym = null; close(); render(); },
  'plan-add'() { tab = 'plan'; PL.day = T0(); PL.ym = null; render(); A['plan-new'](); },
  'plan-tray'() { const ch = planChores(addD(PL.day, PL.n - 1)), wl = all('wish'); sheet('<h3>排進 ' + md(PL.day) + '</h3><p class="sub" style="margin-top:-6px">點一下就排進空檔，之後可以再拖到想要的時間。</p>' + (wl.length ? '<div class="tglabel">待排清單</div><div class="tgs">' + wl.map(w => '<button class="tg" data-act="wish-use" data-id="' + w.id + '">' + svg((PT[w.type] || PT.other)[0]) + '<span>' + esc(w.t) + '</span></button>').join('') + '</div>' : '') + '<div class="tglabel">家事</div><div class="tgs">' + (ch.map(c => '<button class="tg" data-act="plan-chore" data-id="' + c.id + '">' + svg(look(c.t, 'house', '')[0]) + '<span>' + esc(c.t) + '</span></button>').join('') || '<span class="sub">都排好了</span>') + '</div><div class="btns stick"><button class="btn" style="flex:1" data-act="close">好了</button></div>'); },
  'plan-view'(e) { PL.view = e.dataset.k; PL.ym = null; planSave(); render(); if (PL.view === 'tl') planScroll(); else scrollTo(0, 0); },
  'plan-n'(e) { PL.n = +e.dataset.k; planSave(); render(); },
  'plan-shift'(e) { PL.day = addD(PL.day, +e.dataset.k * PL.n); render(); },
  'plan-today'() { PL.day = T0(); PL.ym = null; render(); },
  'plan-pick'(e) { PL.day = e.dataset.k; if (PL.n !== 1) { PL.n = 1; planSave(); } render(); },
  'plan-day'(e) { PL.day = e.dataset.k; haptic(); render(); },
  'plan-ym'(e) { const b = PL.ym ? parse(PL.ym + '-01') : parse(PL.day.slice(0, 7) + '-01'); b.setMonth(b.getMonth() + +e.dataset.k); PL.ym = b.getFullYear() + '-' + pad(b.getMonth() + 1); render(); },
  'plan-new'() { planForm({ t: '', type: 'meal', day: PL.day, s: planFree(PL.day), d: 60, who: 'us' }, true); },
  'plan-edit'(e) { if (Date.now() - PLJ < 350) return; const p = one(e.dataset.id); if (p) planForm(p, false, e.dataset.day || ''); },
  'plan-rp'(e) { segPick(e, 'prp'); },
  'plan-rm'(e) { segPick(e, 'prm'); },
  'wish-new'() { wishForm(null); },
  'wish-edit'(e) { wishForm(one(e.dataset.id)); },
  'wish-ty'(e) { segPick(e, 'wty'); },
  'wish-who'(e) { segPick(e, 'wwho'); },
  'wish-when'(e) { segPick(e, 'wwhen'); },
  'wish-dur'(e) { segPick(e, 'wdur'); },
  async 'wish-save'(e) {
    const t = $('wt').value.trim(); if (!t) { bad('wt', '先寫想做什麼'); return; }
    const w = (e.dataset.id ? one(e.dataset.id) : null) || { by: ME };
    Object.assign(w, { t, type: $('wty').dataset.v, who: $('wwho').dataset.v, when: $('wwhen').dataset.v, d: +$('wdur').dataset.v || 60, loc: $('wloc').value.trim(), bud: Math.max(0, Math.round(+$('wbud').value || 0)), memo: $('wm').value.trim() });
    close(); await put('wish', w); render(); toast(e.dataset.id ? '已儲存' : '加進待排清單了');
  },
  'wish-use'(e) { const w = one(e.dataset.id); if (!w) return; planForm({ t: w.t, type: w.type || 'other', loc: w.loc || '', memo: [w.memo, w.bud ? '預算 $' + Number(w.bud).toLocaleString() : ''].filter(Boolean).join(' · '), day: PL.day, s: planFree(PL.day), d: w.d || (w.type === 'out' ? 120 : 60), who: w.who || 'us' }, true, '', w.id); },
  'plan-tpl'() { const a = plans(PL.day), tp = all('ptpl'); sheet('<h3>假日範本</h3><p class="sub" style="margin-top:-6px">把排好的一天存起來，下次一鍵套用到 ' + md(PL.day) + '。</p>' + (tp.length ? '<div class="menu">' + tp.map(t => '<button data-act="tpl-use" data-id="' + t.id + '" data-lp="ptpl:' + t.id + '">' + svg('spark') + '<span>' + esc(t.t) + '<small> · ' + t.items.length + ' 項</small></span></button>').join('') + '</div><p class="hint">長按範本可以刪除</p>' : '<div class="empty sm">' + empty('spark', CAT.plan) + '還沒有範本</div>') + (a.length ? '<label for="tn">把 ' + md(PL.day) + ' 的 ' + a.length + ' 項存成範本</label><div class="inline"><input type="text" id="tn" maxlength="16" placeholder="例如：宅在家的週六"><button class="btn sm" data-act="tpl-save">存起來</button></div>' : '<p class="hint">先在這天排幾個行程，就可以存成範本</p>')); },
  async 'tpl-save'() { const t = $('tn').value.trim(); if (!t) { bad('tn', '先幫範本取個名字'); return; } const items = plans(PL.day).map(p => ({ t: p.t, type: p.type, s: p.s, d: p.d, who: p.who, memo: p.memo || '', loc: p.loc || '' })); close(); await put('ptpl', { t, items, by: ME }); toast('存成範本：' + t); },
  async 'tpl-use'(e) { const t = one(e.dataset.id); if (!t) return; close(); const ids = []; for (const it of t.items) { const r = await put('plan', Object.assign({}, it, { day: PL.day, by: ME })); ids.push(r && r.id ? r.id : r); } render(); toast('套用了「' + t.t + '」' + t.items.length + ' 項', () => { ids.forEach(id => id && del(id)); setTimeout(render, 50); }); },
  'shop-add'(e) { const it = one(e.dataset.id); close(); if (it) shopAdd([it.t]); },
  'shop-low'() { shopAdd(all('supply').filter(x => supLeft(x) <= 3).map(x => x.t)); },
  'plan-q'(e) { const c = e.dataset.id && one(e.dataset.id), q = c ? [c.t, 'chore', chDur(c)] : PQ[+e.dataset.k]; $('pt').value = q[0]; $('pref').value = c ? c.id : ''; const ty = $('pty'); ty.dataset.v = q[1]; ty.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === q[1])); const du = $('pdur'); du.dataset.v = q[2]; du.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.k === q[2])); if (c) { const w = c.owner === 'us' || !c.owner ? (c.owner || ME) : c.owner, pw = $('pw'); pw.dataset.v = w; pw.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === w)); } e.parentElement.parentElement.querySelectorAll('.pq button').forEach(b => b.classList.toggle('on', b === e)); if (!c && q[0] === '採買') { const bx = document.querySelector('#sheet .calbox[data-for=pd]'); if (bx) bx.outerHTML = calGrid('pd', nextSun()); const w = $('pw'); w.dataset.v = 'us'; } planEnd(); haptic(); },
  'plan-ty'(e) { segPick(e, 'pty'); },
  'plan-who'(e) { segPick(e, 'pw'); },
  'plan-dur'(e) { segPick(e, 'pdur'); planEnd(); },
  async 'plan-save'(e) {
    const t = $('pt').value.trim(); if (!t) { bad('pt', '先寫要做什麼'); return; }
    const v = ($('ps').value || '09:00').split(':'), old = e.dataset.id ? one(e.dataset.id) : null, wish = $('pwish').value;
    const day = old && $('pd').value === $('pd0').value ? old.day : $('pd').value;
    const o = Object.assign({}, old || { by: ME }, { t, type: $('pty').dataset.v, day, s: clamp(Math.round((+v[0] * 60 + +v[1]) / 5) * 5, 0, 24 * 60 - 15), d: +$('pdur').dataset.v || 60, who: $('pw').dataset.v, memo: $('pm').value.trim(), loc: $('ploc').value.trim(), buy: $('pbuy').value.trim(), rp: $('prp').dataset.v || '', rm: +$('prm').dataset.v || 0, ref: $('pref').value || undefined });
    if (!o.ref) delete o.ref; if (!o.rp) { delete o.rp; delete o.ex; delete o.oks; } if (/採買/.test(t) || o.buy) o.shop = true;
    close(); if (!(old && old.rp)) { PL.day = o.day; PL.ym = null; } await put('plan', o); if (wish) del(wish); render();
    const c = clash(o, o.day); toast(c ? '排好了，但和「' + c.t + '」時間重疊' : old ? '改好了' : '排進去了：' + hm(o.s) + ' ' + t);
  },
  async 'plan-del'(e) { const id = e.dataset.id, p = one(id), day = e.dataset.day; close(); if (p && p.rp && day) { const s0 = snap(id); await put('plan', Object.assign(p, { ex: [...(p.ex || []), day] })); render(); toast('刪掉 ' + md(day) + ' 這一次', () => { unsnap(s0); setTimeout(render, 50); }); return; } del(id); render(); toast('已刪除', () => undel(id)); },
  async 'plan-ok'(e) { const p = one(e.dataset.id); if (!p) return; if (e.dataset.menu) close(); haptic(); const day = e.dataset.day; if (p.rp && day) { const k = p.oks || []; await put('plan', Object.assign(p, { oks: k.includes(day) ? k.filter(x => x !== day) : [...k, day] })); } else await put('plan', Object.assign(p, { ok: !p.ok })); render(); },
  async 'plan-done'(e) { const p = one(e.dataset.id); if (!p) return; close(); const day = e.dataset.day; await put('plan', p.rp && day ? Object.assign({}, p, { oks: [...(p.oks || []), day] }) : Object.assign({}, p, { ok: true })); if (p.ref && one(p.ref)) completeChore(p.ref); else render(); },
  async 'plan-chore'(e) { const c = one(e.dataset.id); if (!c) return; const d = chDur(c), s = planFree(PL.day); haptic(); await put('plan', { t: c.t, type: 'chore', day: PL.day, s, d, who: c.owner || ME, ref: c.id, by: ME }); render(); toast('排進 ' + hm(s) + '：' + c.t); if ($('sheet').classList.contains('on')) A['plan-tray'](); }
});

/* timeline gestures: tap empty space to add, long-press and drag to move, pull the bottom handle to resize */
let PLD = null, PLJ = 0, PLRAF = 0;
const pldApply = () => {
  const d = PLD; if (!d || !d.on) return;
  const dy = d.cy - d.y + (d.wrap.scrollTop - d.sy), dm = Math.round(dy / HH * 60 / SNAP) * SNAP;
  if (d.rs === 'b') d.d = clamp(d.d0 + dm, SNAP, H1 * 60 - d.s0);
  else if (d.rs === 't') { d.s = clamp(d.s0 + dm, H0 * 60, d.s0 + d.d0 - SNAP); d.d = d.d0 - (d.s - d.s0); }
  else {
    d.s = clamp(d.s0 + dm, H0 * 60, H1 * 60 - d.d0);
    const col = document.elementsFromPoint(d.cx, clamp(d.cy, 0, innerHeight - 1)).find(x => x.classList && x.classList.contains('pcol')); if (col) { d.day = col.dataset.day; d.dx = col.getBoundingClientRect().left - d.cl; }
    d.el.style.transform = 'translate(' + d.dx + 'px,' + (d.s - d.s0) / 60 * HH + 'px) scale(1.03)';
  }
  if (d.rs) { d.el.style.top = (d.s - H0 * 60) / 60 * HH + 'px'; d.el.style.height = Math.max(d.d / 60 * HH, 28) + 'px'; d.el.classList.toggle('sm', d.d / 60 * HH < 46); }
  const lab = hm(d.s) + ' – ' + hm(d.s + d.d); if (lab !== d.lab) { if (d.lab) haptic(); d.lab = lab; d.el.querySelector('.pev-t').textContent = lab; }
};
const pldLoop = () => { const d = PLD; if (!d || !d.on) return; const r = d.wrap.getBoundingClientRect(), edge = d.cy > r.bottom - 56 ? 1 : d.cy < r.top + 56 ? -1 : 0; if (edge) { d.wrap.scrollTop += edge * 8; pldApply(); } PLRAF = requestAnimationFrame(pldLoop); };
const pldStart = () => { const d = PLD; if (!d || d.on) return; d.on = true; d.el.classList.add(d.rs ? 'rsz' : 'drag'); document.documentElement.classList.add('pdrag'); haptic(); PLRAF = requestAnimationFrame(pldLoop); };
const pldEnd = async save => {
  const d = PLD; if (!d) return; clearTimeout(d.tm); cancelAnimationFrame(PLRAF); PLD = null; document.documentElement.classList.remove('pdrag');
  if (!d.on) return; PLJ = Date.now(); d.el.classList.remove('drag', 'rsz');
  const p = one(d.id); if (save && p && (d.s !== d.s0 || d.d !== d.d0 || d.day !== d.day0)) { await put('plan', Object.assign(p, d.rp ? { s: d.s, d: d.d } : { s: d.s, d: d.d, day: d.day })); haptic(); if (d.rp && d.day !== d.day0) toast('重複行程的日期請到編輯裡改'); }
  render();
};
main.addEventListener('pointerdown', e => {
  if (tab !== 'plan' || PLD || (e.pointerType === 'mouse' && e.button)) return;
  const el = e.target.closest('.pev'); if (!el) return; const p = one(el.dataset.id); if (!p) return;
  const hd = e.target.closest('.pev-h'), rs = hd ? (hd.classList.contains('top') ? 't' : 'b') : '', touch = e.pointerType !== 'mouse', wrap = $('pwrap');
  PLD = { id: p.id, el, rs, touch, pid: e.pointerId, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, wrap, sy: wrap.scrollTop, cl: el.closest('.pcol').getBoundingClientRect().left, dx: 0, s0: p.s, d0: p.d, day0: el.dataset.day || p.day, s: p.s, d: p.d, day: el.dataset.day || p.day, rp: !!p.rp, on: false, lab: '' };
  if (rs) { e.preventDefault(); pldStart(); } else if (touch) PLD.tm = setTimeout(pldStart, 230);
});
addEventListener('pointermove', e => {
  const d = PLD; if (!d || e.pointerId !== d.pid) return; d.cx = e.clientX; d.cy = e.clientY;
  if (!d.on) { const far = Math.hypot(e.clientX - d.x, e.clientY - d.y); if (d.touch) { if (far > 9) pldEnd(false); return; } if (far < 4) return; pldStart(); }
  pldApply();
});
addEventListener('pointerup', e => { if (PLD && e.pointerId === PLD.pid) pldEnd(true); });
addEventListener('pointercancel', e => { if (PLD && e.pointerId === PLD.pid) pldEnd(false); });
document.addEventListener('touchmove', e => { if (PLD && PLD.on) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', e => { if (tab === 'plan' && e.target.closest && e.target.closest('.pev')) e.preventDefault(); });
main.addEventListener('click', e => {
  if (tab !== 'plan') return;
  const ev = e.target.closest('.pev'); if (ev) { if (Date.now() - PLJ > 350) A['plan-edit'](ev); return; }
  const col = e.target.closest('.pcol'); if (!col || Date.now() - PLJ < 350) return;
  const m = clamp(Math.floor(((e.clientY - col.getBoundingClientRect().top) / HH * 60 + H0 * 60) / 30) * 30, H0 * 60, H1 * 60 - 30);
  PL.day = col.dataset.day; planForm({ t: '', type: 'meal', day: col.dataset.day, s: m, d: 60, who: 'us' }, true);
});

/* ---------- boot ---------- */
async function boot() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  (LS.get('ents', []) || []).forEach(r => ENTS.set(r.id, r));
  if (!ONLINE) {
    const h = LS.get('home', null); if (h) { HOME = h; Object.assign(NAME, LS.get('names', {})); NAME.b = NAME.b || settings().partnerName || '另一半'; render(); } else { OB.step = 0; ob(); }
    return;
  }
  const cached = LS.get('home', null);
  if (cached && ENTS.size) { HOME = cached; ME = LS.get('me', 'd'); const s = settings(); NAME.b = s.partnerName || NAME.b; render(); }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { HOME = null; ENTS.clear(); OB.step = 0; ob(); return; }
  const { data: m } = await sb.from('members').select('home_id,slot').eq('user_id', session.user.id).maybeSingle();
  if (!m) { HOME = null; OB.step = 3; ob(); return; }
  await enterHome(m);
}
introSound();
/* scroll position shown as a thin coloured line at the top (page) or under the sheet title (sheets), instead of the native scrollbar */
(() => {
  const bar = document.createElement('div'); bar.id = 'scrollp'; bar.setAttribute('aria-hidden', 'true'); bar.innerHTML = '<i></i>'; document.body.appendChild(bar);
  let raf = 0; const page = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const m = document.documentElement.scrollHeight - innerHeight; bar.style.setProperty('--p', m > 40 ? Math.min(1, Math.max(0, scrollY / m)).toFixed(4) : 0); }); };
  const sh = el => { const t = el.closest('#sheet') && el.closest('#sheet').querySelector('.shp'); if (!t) return; const m = el.scrollHeight - el.clientHeight; t.style.setProperty('--p', m > 20 ? Math.min(1, el.scrollTop / m).toFixed(4) : 0); };
  addEventListener('scroll', e => { if (e.target === document || e.target === document.documentElement) page(); else if (e.target.id === 'shb') sh(e.target); }, { capture: true, passive: true });
  addEventListener('resize', page); new MutationObserver(() => requestAnimationFrame(page)).observe(document.getElementById('main') || document.body, { childList: true });
})();
/* iPhone only lets a page make sound after it has been touched. So:
   - opened cold: if the opening sound was blocked, the first touch in the first few seconds plays the "two circles meet" chord;
   - coming back to the app after a few minutes: the logo animation plays again with its sound, which works because the page was already touched. */
(() => {
  const t0 = Date.now();
  const first = () => { removeEventListener('pointerdown', first, true); if (!INTRO_OK && Date.now() - t0 < 6000 && soundOn()) { const a = ac(); if (a) { const t = a.currentTime + 0.03, V = 0.6; tone(a, 392, t, 0.9, 'sine', 0.05 * V); tone(a, 587, t + 0.03, 0.8, 'sine', 0.035 * V); [1568, 2093].forEach((f, i) => tone(a, f, t + 0.22 + i * 0.08, 0.45, 'sine', 0.022 * V)); INTRO_OK = true; } } };
  addEventListener('pointerdown', first, true);
  let hidAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hidAt = Date.now(); return; }
    if (!hidAt || Date.now() - hidAt < 3 * 60 * 1000 || document.getElementById('intro') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const d = document.createElement('div'); d.id = 'intro'; d.setAttribute('aria-hidden', 'true'); d.innerHTML = '<div class="ib"><i class="c1"></i><i class="c2"></i></div>'; document.body.prepend(d);
    introSound(performance.now() / 1000); setTimeout(() => d.remove(), 2000);
  });
})();
boot();
setInterval(() => { if (HOME) soon(); }, 60000);
setInterval(() => { if (ONLINE && HOME && document.visibilityState === 'visible') syncEnts(); }, 15000);
addEventListener('online', () => { if (ONLINE && HOME) { syncEnts(); subscribe(); } });
setInterval(async () => { if (ONLINE && HOME && !JOINED && document.visibilityState === 'visible') { await loadMembers(); if (JOINED) { await loadEnts(); soon(); toast(NAME.b + ' 加入了'); } } }, 8000);
})();
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.id === 'obadd' && !e.isComposing) { e.preventDefault(); const b = document.querySelector('[data-act=ob-add]'); if (b) b.click(); } });
