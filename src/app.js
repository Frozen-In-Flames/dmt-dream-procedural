'use strict';
const { generateScene, linkThrough, DiaryGraph, stepPlayer, collide, entityPositionsAt, scanTarget } = window.DMTDream;
const Q = window.QualityBaselines;
const Perc = window.Perception;
const House = window.DreamHouse;
// Perception progression + accessibility. Settings persist; the OS
// reduced-motion preference is the default, never overridden silently.
let percState = Perc.createState();
// Parameter sheet for proof and sharing: ?perc=deep starts the dream
// at transformed perception (the state a player earns at score 14),
// ?perc=mid at relational perception. Normal play earns it by
// noticing and linking; nothing is gated behind this parameter.
{
  const percParam = new URLSearchParams(location.search).get('perc');
  if (percParam === 'deep' || percParam === 'mid') {
    const events = percParam === 'deep'
      ? ['notice','notice','notice','notice','notice','notice','link','link','link','link','wake']
      : ['notice','notice','notice','link','link','link'];
    for (const e of events) percState = Perc.record(percState, e);
  }
}
let access = { calm: false, reduceEffects: 0, reduceFlashing: false,
  reduceMotion: !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) };
try { const saved = JSON.parse(localStorage.getItem('dmt-access') || 'null'); if (saved) access = { ...access, ...saved }; } catch (e) {}
let perc = null, ghostForms = [], notePulse = { alpha: 0, hue: 280 };
// The house: dread-beauty interior layer over the dream-link engine.
// Behind-you mutations are seeded ops in house.opLog, replayable
// exactly from the initial house (seed + parameter sheet + op log).
let house = null, inHouse = false, houseFrame = null, mutationTimer = 0, houseNotice = '';
// Legibility state: the most recent behind-you change stays marked
// (edge marker + shimmering frame) until the player finds it or it
// fades; the HUD direction text expires instead of going stale.
let recentChange = null, houseNoticeAge = 0;
function refreshHouseFrame() {
  houseFrame = house ? House.houseFrameParams(house, perc, { ...access, notices: percState.notices }) : null;
}
function refreshPerception() { perc = Perc.frameParams(percState, scene, access, t); }
function saveAccess() { try { localStorage.setItem('dmt-access', JSON.stringify(access)); } catch (e) {} }
const params = new URLSearchParams(location.search);
const debugMode = params.has('debug') || params.has('bench');
// Shareable parameter sheet: ?seed=, ?valence=, ?lucidity= pin the
// dream axes so the same house can be shared as dread or as wonder.
const axesOverride = (params.has('valence') || params.has('lucidity')) ? {
  valence: Math.max(-1, Math.min(1, Number(params.get('valence')) || 0)),
  lucidity: Math.max(-1, Math.min(1, Number(params.get('lucidity')) || 0)),
} : null;
if (params.get('seed')) document.getElementById('seed').value = params.get('seed');
let quality = Q.detectTier(Q.probeSignals(params.get('quality') || undefined));
let governor = new Q.ScaleGovernor(quality.tier);
let drawCount = 0, benchFrames = 0, benchMs = 0;
const benchMode = params.has('bench');
function setQuality(override) {
  quality = Q.detectTier(Q.probeSignals(override));
  governor = new Q.ScaleGovernor(quality.tier);
  fit();
}
const cv = document.getElementById('dream'), ctx = cv.getContext('2d');
const graphCv = document.getElementById('graph'), gtx = graphCv.getContext('2d');
let scene, graph, player, keys = {}, t = 0, flash = 0, dreamLeft = 600, awake = false;
let linkCooldown = 0, lastTs = 0, fps = 60, audio = null, soundOn = false, noteTimer = 0, noteIdx = 0;
const joy = { active: false, x: 0, y: 0, id: null };
const look = { active: false, lx: 0, ly: 0, id: null };

function enterScene(nextScene, isStart = false) {
  scene = nextScene;
  if (axesOverride) scene = { ...scene, axes: { ...axesOverride } };
  refreshPerception();
  inHouse = House.shouldEnterHouse(scene, isStart);
  house = inHouse ? House.generateHouse(scene.seed, scene.day, scene.linkIndex, scene) : null;
  mutationTimer = 1.6; houseNotice = ''; recentChange = null;
  refreshHouseFrame();
}
function start(seed, day = 1, keepGraph = false) {
  if (day > 1) recordPerc('nextDay');
  enterScene(generateScene(seed, day, 0), true);
  if (!keepGraph) graph = new DiaryGraph();
  graph.record(scene);
  player = { x: 0, z: 14, yaw: 0, pitch: 0.07 };
  dreamLeft = scene.dreamSeconds; awake = false; flash = 0.35; linkCooldown = 0.6; noteIdx = 0;
  document.getElementById('wake').textContent = 'Wake';
  renderPanel();
  if (scene.interlude) showBanner(scene.interlude.lines.join(' · '), 6000);
  // Afterglow, named out loud: the warmth overlay is already on the
  // woodwork, the banner tells the player why the return feels warm.
  if (perc && perc.afterglow > 0.03) {
    showBanner('Afterglow — the house returns warmer than you left it.', 5600);
  }
}
// One banner over the dream for everything the player must not miss:
// notice results, chapter crossings, waking, the warm return. (The
// element this replaced never existed in the page, so Notice threw
// and said nothing; the banner is real DOM now.)
let bannerTimer = null, chapterBannerUntil = 0;
function showBanner(text, ms = 5200, cls = '') {
  const el = document.getElementById('banner');
  if (!el) return;
  const wait = cls === 'chapter' ? 0 : Math.max(0, chapterBannerUntil - performance.now());
  const show = () => {
    el.textContent = text; el.className = cls; el.hidden = false;
    if (cls === 'chapter') chapterBannerUntil = performance.now() + ms;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { el.hidden = true; }, ms);
  };
  if (wait > 0) setTimeout(show, wait); else show();
}
// Soft directional cue, only when the player turned sound on: a low
// slide panned toward the change, a rising pair for a chapter.
function cueSound(kind, pan = 0) {
  if (!soundOn || !audio) return;
  const t0 = audio.currentTime;
  const out = audio.createGain(); out.gain.value = 0.055;
  let dest = audio.destination;
  if (audio.createStereoPanner) {
    const panner = audio.createStereoPanner();
    panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
    panner.connect(dest); dest = panner;
  }
  out.connect(dest);
  const tone = (f0, f1, at, dur) => {
    const osc = audio.createOscillator(), g = audio.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, t0 + at);
    osc.frequency.exponentialRampToValueAtTime(f1, t0 + at + dur);
    g.gain.setValueAtTime(0.0001, t0 + at);
    g.gain.exponentialRampToValueAtTime(1, t0 + at + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
    osc.connect(g).connect(out); osc.start(t0 + at); osc.stop(t0 + at + dur + 0.05);
  };
  if (kind === 'chapter') { tone(392, 392, 0, 0.5); tone(587, 587, 0.16, 0.7); }
  else tone(196, 147, 0, 0.65);
}
// Every progression verb goes through here so crossing into a new
// chapter is a moment in play, not a silent badge text change.
function recordPerc(event) {
  const before = percState;
  percState = Perc.record(percState, event);
  refreshPerception();
  const ch = Perc.chapterTransition(before, percState);
  if (ch) {
    showBanner(`Chapter ${ch.id} · ${ch.name} — ${ch.theme}`, 5200, 'chapter');
    cueSound('chapter');
    flash = Math.max(flash, 0.3);
  }
  return ch;
}
function doLink(hit) {
  const label = hit.label || hit.kind;
  ghostForms = inHouse && house ? house.props.slice(0, 14) : scene.forms.slice(0, 14);
  recordPerc(hit.kind === 'entity' ? 'entity' : 'link');
  // House targets carry their own link seed; open-dream targets link
  // through the engine. Either way the next scene is deterministic.
  const next = hit.kind === 'boundary'
    ? generateScene(scene.seed + '~edge~' + scene.linkIndex, scene.day, scene.linkIndex + 1)
    : hit.linkSeed
      ? generateScene(hit.linkSeed, scene.day, scene.linkIndex + 1)
      : linkThrough(scene, hit.id);
  enterScene(next);
  graph.record(scene, label);
  player = { x: 0, z: 14, yaw: inHouse ? 0 : player.yaw, pitch: inHouse ? 0.07 : 0 };
  flash = 0.55; linkCooldown = 0.8; noteIdx = 0; renderPanel();
}
function wake(reason) {
  if (!awake) recordPerc('wake');
  awake = true;
  document.getElementById('wake').textContent = 'Dream again';
  document.getElementById('hud').textContent = `You wake (${reason}). Day ${scene.day} recorded in the diary graph. Dream again to return warmer.`;
  showBanner(`You wake — ${reason}. Dream again when ready; the return is warmer.`, 6400);
}
function renderPanel() {
  const place = inHouse && house
    ? `${House.roomAt(house, player ? player.z : 14).name} · ${scene.biome}`
    : scene.biome;
  document.getElementById('sceneName').textContent = `Day ${scene.day} · Link ${scene.linkIndex} · ${place}`;
  document.getElementById('diaryNow').textContent = inHouse && house
    ? `${scene.diary} Inside, the paintings are patient. ${house.mood.question}`
    : scene.diary;
  const ol = document.getElementById('diary'); ol.innerHTML = '';
  for (const n of graph.nodes.slice(-14)) { const li = document.createElement('li'); li.textContent = (n.via ? `via ${n.via}: ` : '') + n.diary; ol.appendChild(li); }
  const s = graph.stats();
  document.getElementById('stats').textContent = `${s.scenes} scenes · ${s.links} links · ${s.biomesVisited} places · ${scene.quadrant} · mutation ${Math.round(scene.mutation * 100)}%`
    + (inHouse && house ? ` · house mood ${house.mood.name} · ${house.opLog.length} behind-you changes` : '');
  drawGraph();
  renderPerception();
}
function renderPerception() {
  if (!perc) refreshPerception();
  const ch = Perc.CHAPTERS[perc.chapter - 1], lv = Perc.LEVELS[perc.level];
  document.getElementById('chapterBadge').textContent =
    `Ch. ${ch.id} ${ch.name} · ${lv.name}`;
  const nextInfo = Perc.nextLevelInfo(percState);
  const selvesLine = perc.identityFragments > 0
    ? ' Other selves disagree: “stay” / “touch the painting” / “we were never here.”' : '';
  document.getElementById('perceptionNow').textContent =
    `Chapter ${ch.id}: ${ch.name} — ${ch.theme}. ${ch.goal}. ` +
    `Perception: ${lv.name} (${lv.reveals.toLowerCase()}). ` +
    `Emotion: ${perc.emotion.name} (${perc.emotion.response.toLowerCase()}). ` +
    `Discoveries ${perc.score}` +
    (nextInfo.nextAt != null
      ? `; ${nextInfo.remaining} more to ${Perc.LEVELS[perc.level + 1].name} (notice +1, link +2).`
      : '; every framework revealed.') + selvesLine;
  const grid = document.getElementById('effectsGrid');
  grid.innerHTML = '';
  for (const e of Perc.EFFECTS) {
    const v = perc.intensities[e.id];
    const div = document.createElement('div');
    div.className = 'effect' + (perc.level < e.level ? ' locked' : '');
    const h = document.createElement('h4'); h.textContent = e.name;
    const sys = document.createElement('div'); sys.className = 'sys';
    sys.textContent = `${Perc.SYSTEMS[e.system]} · Ch. ${e.chapter}` +
      (perc.level < e.level ? ` · reveals at ${Perc.LEVELS[e.level].name}` : ` · ${Math.round(v * 100)}%`);
    const mech = document.createElement('p'); mech.textContent = e.mechanic;
    const trig = document.createElement('p'); trig.className = 'trigger';
    trig.textContent = 'See it: ' + e.trigger;
    const bar = document.createElement('div'); bar.className = 'bar';
    const fill = document.createElement('i'); fill.style.width = Math.round(v * 100) + '%';
    bar.appendChild(fill);
    div.append(h, sys, mech, trig, bar);
    grid.appendChild(div);
  }
}
function drawGraph() {
  const W = graphCv.width, H = graphCv.height, mid = W / 2;
  gtx.clearRect(0, 0, W, H);
  gtx.fillStyle = 'rgba(183,156,255,.08)'; gtx.fillRect(mid, 0, mid, mid); gtx.fillRect(0, mid, mid, mid);
  gtx.strokeStyle = '#46307e'; gtx.beginPath();
  gtx.moveTo(mid, 0); gtx.lineTo(mid, H); gtx.moveTo(0, mid); gtx.lineTo(W, mid); gtx.stroke();
  gtx.fillStyle = '#b79cff'; gtx.font = '11px Georgia';
  gtx.fillText('bright-vivid', mid + 8, 16); gtx.fillText('heavy-vivid', 8, 16);
  gtx.fillText('bright-still', mid + 8, H - 8); gtx.fillText('heavy-still', 8, H - 8);
  gtx.strokeStyle = '#b79cff'; gtx.beginPath();
  graph.nodes.forEach((n, i) => {
    const x = mid + n.axes.valence * (mid - 14), y = mid - n.axes.lucidity * (mid - 14);
    i ? gtx.lineTo(x, y) : gtx.moveTo(x, y);
  }); gtx.stroke();
  graph.nodes.forEach((n, i) => {
    const x = mid + n.axes.valence * (mid - 14), y = mid - n.axes.lucidity * (mid - 14);
    gtx.fillStyle = i === graph.nodes.length - 1 ? '#ffd166' : '#8be9fd';
    gtx.beginPath(); gtx.arc(x, y, i === graph.nodes.length - 1 ? 6 : 4, 0, 7); gtx.fill();
  });
}

// --- First-person projection: world -> camera (yaw/pitch) -> screen ---
function toCam(x, y, z) {
  const dx = x - player.x, dz = z - player.z;
  const sin = Math.sin(-player.yaw), cos = Math.cos(-player.yaw);
  let cx = dx * cos - dz * sin;
  const cz = dx * sin + dz * cos; // negative ahead
  const depth = -cz;
  if (perc && perc.spatialWarp) cx *= 1 + perc.spatialWarp * Math.sin(depth * 0.06 + t * 0.7);
  const horizon = cv.height * 0.52 + player.pitch * cv.height * 0.7 + Math.sin(t * 1.7) * scene.mutation * 7;
  // Focal length: landscape keeps the original framing; portrait widens
  // the horizontal field instead of cropping the dream to a slit.
  const aspect = cv.width / Math.max(cv.height, 1);
  const f = cv.height * 0.95 * Math.min(1, Math.sqrt(aspect / 1.78));
  const detach = perc ? perc.cameraDetach : 0;
  // Eye height: y is height above the floor, the eye sits at 1.6, so
  // floors fall below the horizon and ceilings rise above it.
  const eye = 1.6 + detach * 0.8;
  return { depth, sx: cv.width / 2 + detach * cv.width * 0.08 + (cx / Math.max(depth, 0.1)) * f,
    sy: horizon + detach * cv.height * 0.05 - ((y - eye) / Math.max(depth, 0.1)) * f, f };
}
function drawGround() {
  const horizon = cv.height * 0.52 + player.pitch * cv.height * 0.7;
  const grad = ctx.createLinearGradient(0, horizon, 0, cv.height);
  grad.addColorStop(0, `hsl(${(scene.skyHue + 120) % 360},65%,20%)`);
  grad.addColorStop(1, `hsl(${(scene.skyHue + 200) % 360},70%,9%)`);
  ctx.fillStyle = grad; ctx.fillRect(0, horizon, cv.width, cv.height - horizon);
  ctx.strokeStyle = `hsla(${(scene.skyHue + 200) % 360},90%,75%,0.35)`;
  ctx.lineWidth = 1;
  // Camera-space perspective lattice, phase-shifted by player position.
  const eye = 1.6;
  for (let d = 3; d <= 72; d += quality.tier.latticeStep) {
    const y = horizon + (eye / d) * cv.height * 0.95;
    if (y > cv.height) continue;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cv.width, y); ctx.stroke();
  }
  const yawFrac = ((player.yaw / (Math.PI * 2)) % 1 + 1) % 1;
  for (let i = -14; i <= 14; i++) {
    const xBottom = cv.width / 2 + (i - yawFrac * 2) * cv.width * 0.16;
    ctx.beginPath(); ctx.moveTo(cv.width / 2 + (i - yawFrac * 2) * 6, horizon);
    ctx.lineTo(xBottom, cv.height); ctx.stroke();
  }
  for (const h of scene.hazards) {
    const p = toCam(h.x, 0, h.z); if (p.depth < 1) continue;
    const r = (h.radius / p.depth) * p.f;
    ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.beginPath(); ctx.ellipse(p.sx, p.sy, r, r * 0.32, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'hsla(0,90%,65%,0.8)'; ctx.stroke();
  }
}
function drawForm(f) {
  const bob = (f.type === 'orb' || f.type === 'petal' || f.type === 'ring') ? Math.sin(t * scene.tempo + f.phase) * 0.5 : 0;
  const base = toCam(f.x, bob, f.z); if (base.depth < 1.2 || base.depth > 130) return;
  const top = toCam(f.x, f.height + bob, f.z);
  const w = (f.radius * 2 / base.depth) * base.f;
  const light = Math.max(18, 62 - base.depth * 0.45);
  ctx.save(); ctx.translate(base.sx, base.sy);
  if (perc && perc.absurdity) ctx.rotate(Math.sin(t * 1.3 + f.phase) * 0.3 * perc.absurdity);
  const propSat = inHouse && houseFrame ? 30 + houseFrame.mood.wonder * 48 : 85;
  const propLight = inHouse && houseFrame ? light * (0.45 + houseFrame.mood.light * 0.75) : light;
  ctx.fillStyle = `hsla(${f.hue},${propSat}%,${propLight}%,0.92)`;
  ctx.strokeStyle = `hsla(${(f.hue + 180) % 360},${propSat}%,82%,0.9)`;
  const hgt = base.sy - top.sy;
  ctx.beginPath();
  if (f.type === 'orb' || f.type === 'petal') ctx.ellipse(0, -hgt / 2, w * 0.42, hgt / 2, 0, 0, 7);
  else if (f.type === 'ring' || f.type === 'gear') { ctx.arc(0, -hgt / 2, Math.min(w, hgt) * 0.5, 0, 7); ctx.arc(0, -hgt / 2, Math.min(w, hgt) * 0.28, 0, 7, true); }
  else if (f.type === 'arch' || f.type === 'door') { ctx.rect(-w / 2, -hgt, w, hgt); ctx.rect(-w / 4, -hgt * 0.72, w / 2, hgt * 0.72); }
  else if (f.type === 'house' || f.type === 'stall') {
    ctx.rect(-w / 2, -hgt * 0.72, w, hgt * 0.72);
    ctx.moveTo(-w * 0.62, -hgt * 0.72); ctx.lineTo(0, -hgt); ctx.lineTo(w * 0.62, -hgt * 0.72); ctx.closePath();
  } else if (f.type === 'stair') { for (let i = 0; i < 5; i++) ctx.rect(-w / 2 + i * w / 5, -(i + 1) * hgt / 5, w / 5, (i + 1) * hgt / 5); }
  else if (f.type === 'pillar' || f.type === 'prism') { ctx.rect(-w * 0.3, -hgt, w * 0.6, hgt); }
  else { ctx.moveTo(0, -hgt); ctx.lineTo(w / 2, 0); ctx.lineTo(-w / 2, 0); ctx.closePath(); }
  ctx.fill(); ctx.stroke(); ctx.restore();
}
function drawGate(g) {
  const base = toCam(g.x, 0, g.z); if (base.depth < 1.2 || base.depth > 130) return;
  const top = toCam(g.x, g.height, g.z);
  const w = (g.radius * 2 / base.depth) * base.f, hgt = base.sy - top.sy;
  ctx.save(); ctx.translate(base.sx, base.sy);
  ctx.strokeStyle = `hsla(${g.hue},95%,78%,0.95)`; ctx.lineWidth = Math.max(2, w * 0.06);
  ctx.strokeRect(-w / 2, -hgt, w, hgt);
  ctx.fillStyle = `hsla(${g.hue},95%,70%,${0.16 + 0.1 * Math.sin(t * 3)})`;
  ctx.fillRect(-w / 2, -hgt, w, hgt); ctx.restore();
}
function drawEntity(e, labelDist = 42) {
  const bob = Math.sin(t * 2 + e.x) * 0.35;
  const p = toCam(e.x, e.scale + bob, e.z); if (p.depth < 1 || p.depth > 130) return;
  const s = (e.scale / p.depth) * p.f;
  ctx.save(); ctx.translate(p.sx, p.sy);
  const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, s);
  grad.addColorStop(0, '#fff'); grad.addColorStop(0.4, `hsl(${e.hue},95%,70%)`); grad.addColorStop(1, 'transparent');
  ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(0, 0, s, 0, 7); ctx.fill();
  ctx.fillStyle = '#120826'; ctx.beginPath();
  ctx.arc(-s * 0.22, -s * 0.1, Math.max(1.5, s * 0.09), 0, 7); ctx.arc(s * 0.22, -s * 0.1, Math.max(1.5, s * 0.09), 0, 7); ctx.fill();
  if (perc && perc.entityAwareness > 0.05) {
    // They noticed you first: a watching halo and a glyph answer.
    ctx.strokeStyle = `hsla(${e.hue},95%,82%,${perc.entityAwareness * 0.9})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, s * (0.72 + 0.08 * Math.sin(t * 2.4 + e.x)), 0, 7); ctx.stroke();
    if (perc.glyphs > 0.15 && p.depth < 34) {
      ctx.fillStyle = `hsla(46,100%,84%,${0.5 + perc.glyphs * 0.5})`;
      ctx.font = `${Math.max(13, Math.min(24, s * 0.42))}px Georgia`; ctx.textAlign = 'center';
      ctx.fillText(Perc.glyphFor(e.name + e.kind), 0, -s - 12);
      ctx.textAlign = 'left';
    }
  }
  if (p.depth < labelDist) {
    ctx.fillStyle = '#fff'; ctx.font = `${Math.max(11, Math.min(20, s * 0.3))}px Georgia`; ctx.textAlign = 'center';
    ctx.fillText(`${e.name} · ${e.kind}`, 0, s + 18);
  }
  ctx.restore();
}

// --- Generative sound: short pattern pool, shifts with each scene ---
function ensureAudio() {
  if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
  if (audio.state === 'suspended') audio.resume();
}
function playNote(midi) {
  if (!audio || midi == null) return;
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.type = scene.sound.wave;
  osc.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
  gain.gain.setValueAtTime(0.0001, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.07, audio.currentTime + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.55);
  osc.connect(gain).connect(audio.destination); osc.start(); osc.stop(audio.currentTime + 0.6);
  if (perc && perc.synesthesia > 0) notePulse = { alpha: perc.synesthesia, hue: (midi * 30) % 360 };
}

function roamingEntities() {
  if (inHouse && house) {
    // Inhabitants drift the hall deterministically, clamped indoors.
    return house.entities.map((e) => {
      const w = e.wander || { speed: 0.7, turn: 0.5, phase: 0 };
      const a = w.phase + t * w.turn * 0.3;
      const d = Math.sin(t * w.speed * 0.2 + w.phase) * 2.2;
      return { ...e,
        x: Math.max(-5.4, Math.min(5.4, e.x + Math.cos(a) * d)),
        z: Math.max(house.bounds.minZ + 2.5, Math.min(10, e.z + Math.sin(a) * d)) };
    });
  }
  return entityPositionsAt(scene, t);
}
function awareEntities() {
  const ents = roamingEntities();
  if (!perc || !perc.entityAwareness) return ents;
  // Autonomous entities notice you first and drift closer to watch.
  return ents.map((e) => {
    const dx = player.x - e.x, dz = player.z - e.z, d = Math.hypot(dx, dz);
    if (d < 4 || d > 34) return e;
    const pull = perc.entityAwareness * 1.6 / d;
    return { ...e, x: e.x + dx * pull, z: e.z + dz * pull };
  });
}
// --- The house interior: painterly hall, dread and wonder in one
// architecture. Walls, floor, and ceiling are projected quads with
// seeded brush strokes; paintings distort and melt; doors glow at
// the seams. Mood (valence/lucidity) decides whether the same rooms
// read as dread, wonder, or the ambiguity between them. ---
function bendX(z) {
  if (!house || !houseFrame) return 0;
  const room = House.roomAt(house, z);
  const motion = houseFrame.motionScale;
  return room.bend * houseFrame.corridorWarp
    + Math.sin(z * 0.09 + t * 0.35 * motion) * houseFrame.wallBreath * 0.9;
}
function quad3(points, fill, stroke, lineWidth = 1) {
  const pts = points.map(([x, y, z]) => toCam(x, y, z));
  if (pts.some((p) => p.depth < 0.55)) return null;
  ctx.beginPath();
  pts.forEach((p, i) => { i ? ctx.lineTo(p.sx, p.sy) : ctx.moveTo(p.sx, p.sy); });
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
  drawCount++;
  return pts;
}
function brushStrokes(pts, seedInt, hue, sat, light, count) {
  if (!pts || pts.length < 4) return;
  let h = seedInt >>> 0;
  const rnd = () => { h = Math.imul(h ^ (h >>> 13), 16777619) >>> 0; return h / 4294967296; };
  ctx.save(); ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const a = rnd(), b = rnd();
    const x0 = pts[0].sx + (pts[3].sx - pts[0].sx) * a;
    const y0 = pts[0].sy + (pts[3].sy - pts[0].sy) * a;
    const x1 = pts[1].sx + (pts[2].sx - pts[1].sx) * b;
    const y1 = pts[1].sy + (pts[2].sy - pts[1].sy) * b;
    ctx.strokeStyle = `hsla(${(hue + rnd() * 60 - 30 + 360) % 360},${sat}%,${light + rnd() * 22}%,${0.05 + rnd() * 0.1})`;
    ctx.lineWidth = 2 + rnd() * 7;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    drawCount++;
  }
  ctx.restore();
}
// Fresh-change shimmer: the frame that changed while unobserved
// glows gold for a few seconds so turning around actually pays off.
// Reduce-flashing / calm makes it a steady outline, never a pulse.
function shimmerAlpha() {
  if (!recentChange) return 0;
  const fade = Math.max(0, 1 - recentChange.age / 9);
  const keep = 1 - (access.calm ? 0.5 : access.reduceEffects * 0.6);
  if (access.calm || access.reduceFlashing) return 0.55 * fade * keep;
  return (0.62 + 0.33 * Math.sin(t * 5)) * fade * keep;
}
function drawPainting(p) {
  const mood = houseFrame.mood;
  const cx = p.x + bendX(p.z);
  const tiltZ = p.tilt * p.height * (1 + houseFrame.absurdPoses * Math.sin(t * 1.2 + p.phase));
  const plane = (inset, yInset) => {
    if (p.wall === 'north' || p.wall === 'south') {
      const w = p.width / 2 - inset, y0 = p.y - p.height / 2 + yInset, y1 = p.y + p.height / 2 - yInset;
      return [[p.x - w, y0, p.z], [p.x + w, y0, p.z], [p.x + w + tiltZ * 0.2, y1, p.z], [p.x - w + tiltZ * 0.2, y1, p.z]];
    }
    const w = p.width / 2 - inset, y0 = p.y - p.height / 2 + yInset, y1 = p.y + p.height / 2 - yInset;
    const s = p.wall === 'west' ? 1 : -1;
    return [[cx, y0, p.z - w], [cx, y0, p.z + w], [cx, y1, p.z + w + tiltZ], [cx, y1, p.z - w + tiltZ]]
      .map((pt) => [pt[0] + s * inset * 0.12, pt[1], pt[2]]);
  };
  const center = toCam(p.wall === 'north' || p.wall === 'south' ? p.x : cx, p.y, p.z);
  if (center.depth < 0.8 || center.depth > 60) return;
  const frameHue = 42 - mood.dread * 18;
  quad3(plane(0, 0), `hsl(${frameHue},${34 + mood.wonder * 30}%,${16 + mood.light * 16}%)`,
    `hsla(${frameHue},70%,${38 + mood.wonder * 30}%,0.9)`, 2);
  if (recentChange && recentChange.targetId === p.id) {
    quad3(plane(-0.14, -0.14), null, `hsla(46,100%,72%,${shimmerAlpha()})`, 3.5);
  }
  const distort = Math.min(1, p.distortion + houseFrame.effects.geometry * 0.25);
  const inner = quad3(plane(0.22, 0.22),
    `hsl(${(p.hue + mood.hueShift + 360) % 360},${mood.saturation}%,${12 + mood.light * 20}%)`);
  if (!inner) return;
  const xs = inner.map((q) => q.sx), ys = inner.map((q) => q.sy);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const w = x1 - x0, hgt = y1 - y0, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  if (w < 4 || hgt < 4) return;
  ctx.save();
  ctx.beginPath();
  inner.forEach((q, i) => { i ? ctx.lineTo(q.sx, q.sy) : ctx.moveTo(q.sx, q.sy); });
  ctx.closePath(); ctx.clip();
  const ink = (off, l, a = 0.92) => `hsla(${(p.hue + off + mood.hueShift + 360) % 360},${Math.min(96, mood.saturation + 18)}%,${l}%,${a})`;
  ctx.lineWidth = Math.max(1.5, w * 0.03);
  if (p.motif === 'portrait') {
    ctx.fillStyle = ink(30, 24 + mood.light * 26);
    ctx.beginPath(); ctx.ellipse(mx, y1 + hgt * 0.08, w * 0.34, hgt * 0.34, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = ink(55, 52 + mood.wonder * 22);
    ctx.beginPath(); ctx.ellipse(mx, my - hgt * 0.08, w * 0.19, hgt * 0.24, distort * 0.24, 0, 7); ctx.fill();
    ctx.fillStyle = mood.dread > 0.55 ? 'hsla(0,90%,62%,0.95)' : '#18102c';
    const eyeY = my - hgt * 0.12, eyeDx = w * 0.075;
    ctx.beginPath(); ctx.arc(mx - eyeDx, eyeY, Math.max(1.4, w * 0.022), 0, 7);
    ctx.arc(mx + eyeDx, eyeY, Math.max(1.4, w * 0.022), 0, 7); ctx.fill();
    if (mood.wonder > 0.45) { // flower crown in the wonder reading
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = ink(i * 60, 72);
        ctx.beginPath(); ctx.arc(mx + (i - 2) * w * 0.09, my - hgt * 0.31, w * 0.045, 0, 7); ctx.fill();
      }
    }
    for (let i = 0; i < houseFrame.selves; i++) { // other selves beside the sitter
      ctx.fillStyle = ink(120 + i * 50, 62, 0.55);
      ctx.beginPath(); ctx.arc(x0 + w * (0.14 + i * 0.09), y0 + hgt * 0.2, w * 0.05, 0, 7); ctx.fill();
    }
  } else if (p.motif === 'eye') {
    ctx.strokeStyle = ink(40, 74); ctx.beginPath();
    ctx.ellipse(mx, my, w * 0.38, hgt * 0.2 * (1 - distort * 0.4), 0, 0, 7); ctx.stroke();
    ctx.fillStyle = ink(180, 55);
    ctx.beginPath(); ctx.arc(mx, my, Math.min(w, hgt) * 0.13, 0, 7); ctx.fill();
    ctx.fillStyle = '#0c0618';
    ctx.beginPath(); ctx.arc(mx, my, Math.min(w, hgt) * 0.06, 0, 7); ctx.fill();
  } else if (p.motif === 'landscape' || p.motif === 'sea') {
    ctx.fillStyle = ink(45, 66 + mood.wonder * 18);
    ctx.beginPath(); ctx.arc(mx + w * 0.18, y0 + hgt * 0.3, Math.min(w, hgt) * 0.14, 0, 7); ctx.fill();
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = ink(90 + i * 55, 34 + i * 12);
      ctx.beginPath();
      for (let k = 0; k <= 12; k++) {
        const x = x0 + (k / 12) * w;
        const y = y0 + hgt * (0.58 + i * 0.13) + Math.sin(k * 1.4 + p.phase + i) * hgt * 0.035 * (1 + distort);
        k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
  } else if (p.motif === 'garden') {
    for (let i = 0; i < 6; i++) {
      const x = x0 + w * (0.14 + i * 0.145);
      ctx.strokeStyle = ink(110, 42);
      ctx.beginPath(); ctx.moveTo(x, y1); ctx.quadraticCurveTo(x + w * 0.05, my, x, y0 + hgt * (0.24 + (i % 3) * 0.09)); ctx.stroke();
      ctx.fillStyle = ink(i * 58, 66);
      ctx.beginPath(); ctx.arc(x, y0 + hgt * (0.24 + (i % 3) * 0.09), w * 0.055, 0, 7); ctx.fill();
    }
  } else if (p.motif === 'stair') {
    ctx.strokeStyle = ink(30, 70);
    ctx.beginPath();
    for (let i = 0; i <= 6; i++) {
      const x = x0 + w * 0.12 + (i / 6) * w * 0.72, y = y1 - hgt * 0.1 - (i / 6) * hgt * 0.72;
      i ? ctx.lineTo(x, y + hgt * 0.12) : ctx.moveTo(x, y);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else if (p.motif === 'orbit') {
    for (let i = 1; i <= 3; i++) {
      ctx.strokeStyle = ink(i * 70, 62, 0.8);
      ctx.beginPath(); ctx.ellipse(mx, my, w * 0.13 * i, hgt * 0.1 * i, distort * 0.5, 0, 7); ctx.stroke();
    }
    ctx.fillStyle = ink(200, 72);
    ctx.beginPath(); ctx.arc(mx, my, Math.min(w, hgt) * 0.09, 0, 7); ctx.fill();
  } else { // a painting of a door
    ctx.strokeStyle = ink(35, 72); ctx.lineWidth = Math.max(2, w * 0.045);
    ctx.strokeRect(mx - w * 0.17, y0 + hgt * 0.14, w * 0.34, hgt * 0.78);
    ctx.fillStyle = ink(45, 78);
    ctx.beginPath(); ctx.arc(mx + w * 0.1, my + hgt * 0.05, Math.max(1.6, w * 0.025), 0, 7); ctx.fill();
  }
  // Fractal lattice across the canvas; recursive frames within frames.
  if (houseFrame.fractalLattice > 0.04) {
    ctx.strokeStyle = ink(160, 80, houseFrame.fractalLattice * 0.5);
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(x0 + (w / 4) * i, y0); ctx.lineTo(mx, my); ctx.lineTo(x0 + (w / 4) * i, y1); ctx.stroke();
    }
  }
  for (let i = 1; i <= houseFrame.recursiveFrames; i++) {
    ctx.strokeStyle = ink(i * 80, 76, 0.4);
    ctx.strokeRect(x0 + w * 0.07 * i, y0 + hgt * 0.07 * i, w * (1 - 0.14 * i), hgt * (1 - 0.14 * i));
  }
  // Melting: colour runs down out of the picture, more as it distorts.
  if (distort > 0.18) {
    for (let i = 0; i < 5; i++) {
      const x = x0 + w * (0.14 + i * 0.18);
      const len = hgt * distort * (0.24 + ((i * 37) % 10) / 22);
      const grad = ctx.createLinearGradient(0, y1 - len, 0, y1 + hgt * 0.22);
      grad.addColorStop(0, ink(i * 64, 58, 0.75)); grad.addColorStop(1, ink(i * 64, 58, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(x - Math.max(1.5, w * 0.018), y1 - len, Math.max(3, w * 0.036), len + hgt * 0.22);
    }
  }
  ctx.restore();
  drawCount += 4;
}
function drawHouseDoor(d) {
  const mood = houseFrame.mood;
  const cx = d.x + bendX(d.z);
  const plane = (inset) => {
    if (d.wall === 'north') {
      const w = d.width / 2 - inset;
      return [[d.x - w, 0, d.z], [d.x + w, 0, d.z], [d.x + w, d.height - inset, d.z], [d.x - w, d.height - inset, d.z]];
    }
    const w = d.width / 2 - inset;
    return [[cx, 0, d.z - w], [cx, 0, d.z + w], [cx, d.height - inset, d.z + w], [cx, d.height - inset, d.z - w]];
  };
  const center = toCam(d.wall === 'north' ? d.x : cx, d.height / 2, d.z);
  if (center.depth < 0.8 || center.depth > 60) return;
  quad3(plane(-0.16), `hsl(38,${30 + mood.wonder * 26}%,${13 + mood.light * 13}%)`,
    `hsla(42,72%,${40 + mood.wonder * 28}%,0.9)`, 2);
  if (recentChange && recentChange.targetId === d.id) {
    quad3(plane(-0.34), null, `hsla(46,100%,72%,${shimmerAlpha()})`, 3.5);
  }
  if (d.open) {
    const voidHue = (d.hue + mood.hueShift + 360) % 360;
    const inner = quad3(plane(0.05),
      `hsl(${voidHue},${mood.saturation}%,${5 + mood.wonder * 30 + houseFrame.transcendenceLight * 22}%)`);
    if (inner) {
      const xs = inner.map((q) => q.sx), ys = inner.map((q) => q.sy);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      ctx.save(); ctx.fillStyle = `hsla(${voidHue},95%,84%,${0.35 + mood.wonder * 0.5})`;
      const stars = quality.tier.id === 'ryzen-mini' ? 16 : 8;
      for (let i = 0; i < stars; i++) {
        ctx.fillRect(x0 + ((i * 67) % 100) / 100 * (x1 - x0), y0 + ((i * 41) % 100) / 100 * (y1 - y0), 2, 2);
      }
      if (houseFrame.glyphAnswers > 0.3) {
        ctx.font = `${Math.max(12, (x1 - x0) * 0.16)}px Georgia`; ctx.textAlign = 'center';
        ctx.fillText(Perc.glyphFor(d.id + house.seed), (x0 + x1) / 2, (y0 + y1) / 2);
        ctx.textAlign = 'left';
      }
      ctx.restore(); drawCount++;
    }
  } else {
    quad3(plane(0.05), `hsl(${(d.hue + mood.hueShift + 360) % 360},${mood.saturation * 0.7}%,${11 + mood.light * 15}%)`,
      `hsla(${(d.hue + 60) % 360},70%,52%,0.65)`, 1.5);
    quad3(plane(0.34), null, `hsla(${(d.hue + 60) % 360},70%,46%,0.5)`, 1.5);
  }
  // Light at the seam, and the knob.
  ctx.save();
  ctx.strokeStyle = `hsla(46,100%,${58 + mood.wonder * 26}%,${0.3 + mood.wonder * 0.45})`;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(center.sx, center.sy - (d.height / center.depth) * center.f * 0.42);
  ctx.lineTo(center.sx, center.sy + (d.height / center.depth) * center.f * 0.5); ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.arc(center.sx + Math.min(16, 40 / center.depth), center.sy, Math.max(2, 26 / center.depth), 0, 7); ctx.fill();
  ctx.restore(); drawCount++;
}
function drawHouse(ents) {
  const mood = houseFrame.mood;
  const B = house.bounds;
  const baseHue = (house.baseHue + mood.hueShift + 360) % 360;
  const sat = mood.saturation;
  const strokes = quality.tier.id === 'ryzen-mini' ? 4 : 2;
  // Ambient interior wash: dread darkens, wonder gilds, both at once
  // in the ambiguous middle.
  const amb = ctx.createLinearGradient(0, 0, 0, cv.height);
  amb.addColorStop(0, `hsl(${baseHue},${sat}%,${3 + mood.light * 8}%)`);
  amb.addColorStop(1, `hsl(${(baseHue + 50) % 360},${sat}%,${2 + mood.light * 5}%)`);
  ctx.fillStyle = amb; ctx.fillRect(0, 0, cv.width, cv.height);
  // Twin-house bleed on one wall when alternate reality is strong.
  // (The overlay pass adds the screen-space half of this effect.)
  const seg = 4.6;
  for (let zFar = B.minZ - 1; zFar < B.maxZ + 2; zFar += seg) {
    const zNear = zFar + seg;
    const room = House.roomAt(house, (zFar + zNear) / 2);
    const roomHue = (room.hue + mood.hueShift + 360) % 360;
    const bxF = bendX(zFar), bxN = bendX(zNear);
    const wallL = 11 + mood.light * 20, wallR = 8 + mood.light * 16;
    const west = quad3([[-B.wallX + bxN, 0, zNear], [-B.wallX + bxF, 0, zFar],
      [-B.wallX + bxF, B.height, zFar], [-B.wallX + bxN, B.height, zNear]],
      `hsl(${roomHue},${sat}%,${wallL}%)`);
    const eastHue = houseFrame.altBleed > 0.25 ? (roomHue + 180) % 360 : roomHue;
    const east = quad3([[B.wallX + bxF, 0, zFar], [B.wallX + bxN, 0, zNear],
      [B.wallX + bxN, B.height, zNear], [B.wallX + bxF, B.height, zFar]],
      `hsl(${eastHue},${sat}%,${wallR}%)`);
    brushStrokes(west, Math.floor(zFar * 10) + 11, roomHue, sat, wallL + 8, strokes);
    brushStrokes(east, Math.floor(zFar * 10) + 71, eastHue, sat, wallR + 8, strokes);
    // Wainscot and trim: the painterly domestic detail.
    quad3([[-B.wallX + 0.04 + bxN, 0, zNear], [-B.wallX + 0.04 + bxF, 0, zFar],
      [-B.wallX + 0.04 + bxF, 1.55, zFar], [-B.wallX + 0.04 + bxN, 1.55, zNear]],
      `hsl(${(roomHue + 24) % 360},${sat * 0.8}%,${6 + mood.light * 10}%)`,
      `hsla(42,70%,${34 + mood.wonder * 26}%,0.55)`, 1.5);
    quad3([[B.wallX - 0.04 + bxF, 0, zFar], [B.wallX - 0.04 + bxN, 0, zNear],
      [B.wallX - 0.04 + bxN, 1.55, zNear], [B.wallX - 0.04 + bxF, 1.55, zFar]],
      `hsl(${(eastHue + 24) % 360},${sat * 0.8}%,${5 + mood.light * 9}%)`,
      `hsla(42,70%,${30 + mood.wonder * 24}%,0.5)`, 1.5);
    // Fractal lattice crawling the walls.
    if (houseFrame.fractalLattice > 0.04) {
      ctx.save();
      ctx.strokeStyle = `hsla(${(roomHue + 150) % 360},92%,76%,${houseFrame.fractalLattice * 0.34})`;
      ctx.lineWidth = 1;
      for (const [wallPts, sign] of [[west, -1], [east, 1]]) {
        if (!wallPts) continue;
        ctx.beginPath();
        for (let k = 0; k <= 4; k++) {
          const a = k / 4;
          const x = wallPts[0].sx + (wallPts[1].sx - wallPts[0].sx) * a;
          const yTop = wallPts[3].sy + (wallPts[2].sy - wallPts[3].sy) * a;
          const yBot = wallPts[0].sy + (wallPts[1].sy - wallPts[0].sy) * a;
          ctx.moveTo(x, yBot); ctx.lineTo(x + sign * 6, (yTop + yBot) / 2); ctx.lineTo(x, yTop);
        }
        ctx.stroke();
      }
      ctx.restore(); drawCount++;
    }
    // Floor boards, rug, ceiling.
    quad3([[-B.wallX + bxF, 0, zFar], [B.wallX + bxF, 0, zFar],
      [B.wallX + bxN, 0, zNear], [-B.wallX + bxN, 0, zNear]],
      `hsl(${(baseHue + 30) % 360},${sat * 0.75}%,${5 + mood.light * 9}%)`);
    quad3([[-2.7 + bxF * 0.6, 0.02, zFar], [2.7 + bxF * 0.6, 0.02, zFar],
      [2.7 + bxN * 0.6, 0.02, zNear], [-2.7 + bxN * 0.6, 0.02, zNear]],
      `hsl(${(baseHue + 320) % 360},${Math.min(92, sat + 14)}%,${9 + mood.light * 13}%)`,
      `hsla(46,85%,${42 + mood.wonder * 26}%,0.5)`, 1.5);
    quad3([[-B.wallX + bxN, B.height, zNear], [B.wallX + bxN, B.height, zNear],
      [B.wallX + bxF, B.height, zFar], [-B.wallX + bxF, B.height, zFar]],
      `hsl(${baseHue},${sat * 0.7}%,${4 + mood.light * 8}%)`);
    // Ceiling beam and rug diamond per segment: structure in the
    // flat planes, so dread and wonder both have architecture.
    quad3([[-B.wallX + bxF, B.height - 0.32, zFar], [B.wallX + bxF, B.height - 0.32, zFar],
      [B.wallX + bxF, B.height, zFar + 0.4], [-B.wallX + bxF, B.height, zFar + 0.4]],
      `hsl(${(baseHue + 28) % 360},${sat * 0.8}%,${7 + mood.light * 11}%)`,
      `hsla(44,78%,${36 + mood.wonder * 28}%,0.55)`, 1.5);
    const rugPts = [[0, 0.04, zFar + 0.7], [1.7, 0.04, (zFar + zNear) / 2],
      [0, 0.04, zNear - 0.7], [-1.7, 0.04, (zFar + zNear) / 2]]
      .map(([x, y, z]) => toCam(x + bendX(z) * 0.6, y, z));
    if (rugPts.every((p) => p.depth > 0.55)) {
      ctx.save();
      ctx.strokeStyle = `hsla(46,88%,${44 + mood.wonder * 28}%,0.6)`;
      ctx.lineWidth = 1.6; ctx.beginPath();
      rugPts.forEach((p, i) => { i ? ctx.lineTo(p.sx, p.sy) : ctx.moveTo(p.sx, p.sy); });
      ctx.closePath(); ctx.stroke(); ctx.restore(); drawCount++;
    }
  }
  // Far wall, then everything standing in the hall, far to near.
  quad3([[-B.wallX, 0, B.minZ - 1.2], [B.wallX, 0, B.minZ - 1.2],
    [B.wallX, B.height, B.minZ - 1.2], [-B.wallX, B.height, B.minZ - 1.2]],
    `hsl(${baseHue},${sat}%,${8 + mood.light * 15}%)`);
  for (const hz of house.hazards) {
    const p = toCam(hz.x, 0, hz.z);
    if (p.depth > 1) {
      const r = (hz.radius / p.depth) * p.f;
      ctx.fillStyle = 'rgba(0,0,0,0.92)';
      ctx.beginPath(); ctx.ellipse(p.sx, p.sy, r, r * 0.34, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = `hsla(0,85%,${44 + mood.dread * 22}%,0.85)`; ctx.stroke();
      drawCount++;
    }
  }
  const items = [
    ...house.paintings.map((p) => ({ d: Math.hypot(p.x - player.x, p.z - player.z), fn: () => drawPainting(p) })),
    ...house.doors.map((d) => ({ d: Math.hypot(d.x - player.x, d.z - player.z), fn: () => drawHouseDoor(d) })),
    ...house.props.map((f) => ({ d: Math.hypot(f.x - player.x, f.z - player.z), fn: () => drawForm(f) })),
    ...ents.map((e) => ({ d: Math.hypot(e.x - player.x, e.z - player.z), fn: () => drawEntity(e, 19) })),
  ].sort((a, b) => b.d - a.d).slice(0, quality.tier.maxDrawCalls);
  for (const item of items) item.fn();
  // Chandeliers: transcendence gathers here first.
  for (const z of [-4, -15, -25]) {
    const p = toCam(bendX(z) * 0.5, B.height - 0.9, z);
    if (p.depth < 1.5) continue;
    const s = Math.max(8, 150 / p.depth) * (1 + houseFrame.transcendenceLight * 0.7);
    const grad = ctx.createRadialGradient(p.sx, p.sy, 1, p.sx, p.sy, s);
    grad.addColorStop(0, `hsla(46,100%,88%,${0.5 + mood.wonder * 0.4})`);
    grad.addColorStop(0.35, `hsla(${(baseHue + 120) % 360},90%,68%,0.32)`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(p.sx, p.sy, s, 0, 7); ctx.fill();
    ctx.strokeStyle = 'hsla(42,70%,60%,0.7)'; ctx.lineWidth = 2;
    const top = toCam(bendX(z) * 0.5, B.height, z);
    ctx.beginPath(); ctx.moveTo(top.sx, top.sy); ctx.lineTo(p.sx, p.sy); ctx.stroke();
    drawCount++;
  }
  // Afterglow warmth on the woodwork when you return to the house.
  if (houseFrame.afterglowWarmth > 0.03) {
    ctx.fillStyle = `hsla(38,95%,62%,${houseFrame.afterglowWarmth * 0.1})`;
    ctx.fillRect(0, 0, cv.width, cv.height);
  }
}
function drawPerceptionOverlays(ents) {
  const W = cv.width, H = cv.height;
  // Familiarity echo-ghosts of the previous scene's forms.
  if (perc.familiarity > 0.05) {
    ctx.save(); ctx.globalAlpha = perc.familiarity * 0.6;
    for (const f of ghostForms) drawForm({ ...f, hue: (f.hue + 180) % 360 });
    ctx.restore();
  }
  // Interconnectedness web: entities, gates, nearest forms.
  if (perc.network > 0.03) {
    const anchors = inHouse && house ? house.doors : scene.gates;
    const pts = [...ents, ...anchors].map((o) => toCam(o.x, 2, o.z)).filter((p) => p.depth > 1);
    ctx.save(); ctx.strokeStyle = `hsla(${(scene.skyHue + 160) % 360},95%,80%,${perc.network * 0.85})`;
    ctx.lineWidth = 2.2; ctx.beginPath();
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; if (q) { ctx.moveTo(p.sx, p.sy); ctx.lineTo(q.sx, q.sy); } });
    ctx.stroke();
    ctx.fillStyle = `hsla(46,100%,82%,${perc.network})`;
    for (const p of pts) { ctx.beginPath(); ctx.arc(p.sx, p.sy, 4.5, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  // Memory orbs: introspection made explorable.
  for (let i = 0; i < perc.memoryOrbs; i++) {
    const a = i * 2.39996, r = 12 + i * 7;
    const p = inHouse && house
      ? toCam(Math.sin(a) * 3.6, 2.4 + Math.sin(t + i) * 0.4, 6 - i * 5.5)
      : toCam(Math.cos(a) * r, 2.2 + Math.sin(t + i) * 0.4, Math.sin(a) * r);
    if (p.depth < 1) continue;
    const s = Math.max(5, 150 / p.depth) * (1 + 0.18 * Math.sin(t * 2 + i * 1.7));
    ctx.save();
    const orbGrad = ctx.createRadialGradient(p.sx, p.sy, 1, p.sx, p.sy, s * 2.1);
    orbGrad.addColorStop(0, 'hsla(48,100%,88%,0.95)');
    orbGrad.addColorStop(0.4, 'hsla(42,100%,70%,0.55)');
    orbGrad.addColorStop(1, 'hsla(42,100%,70%,0)');
    ctx.fillStyle = orbGrad;
    ctx.beginPath(); ctx.arc(p.sx, p.sy, s * 2.1, 0, 7); ctx.fill();
    ctx.strokeStyle = 'hsla(48,100%,86%,0.9)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(p.sx, p.sy, s, 0, 7); ctx.stroke();
    ctx.restore();
  }
  // Geometric hallucinations: fractal rings breathing with movement.
  if (perc.fractal > 0.03) {
    ctx.save();
    const rings = 3 + Math.round(perc.fractal * 5);
    for (let i = 0; i < rings; i++) {
      const r = (i + 1) * Math.min(W, H) * 0.11 * (1 + 0.05 * Math.sin(t * 0.8 + i) * perc.motionScale);
      ctx.strokeStyle = `hsla(${(scene.skyHue + i * 47) % 360},92%,80%,${perc.fractal * 0.36})`;
      ctx.lineWidth = 2.2; ctx.beginPath();
      for (let k = 0; k <= 6; k++) {
        const a = k * Math.PI / 3 + t * 0.05 * perc.motionScale * (i % 2 ? 1 : -1);
        const x = W / 2 + Math.cos(a) * r, y = H / 2 + Math.sin(a) * r;
        k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  // Time distortion: rings expand at the dream rate, not the clock
  // rate; their pace is the visible signature of timeScale.
  if (perc.intensities.time > 0.04) {
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const phase = ((t * 0.22 * perc.timeScale) + i / 3) % 1;
      ctx.strokeStyle = `hsla(${(scene.skyHue + 200) % 360},92%,80%,${perc.intensities.time * (1 - phase) * 0.75})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(W / 2, H / 2, 30 + phase * W * 0.46, 20 + phase * H * 0.4, 0, 0, 7);
      ctx.stroke();
    }
    ctx.restore();
  }
  // Emotional amplification: a colour wash at mood gain.
  if (perc.emotionGain > 0.04) {
    const washHue = scene.axes.valence >= 0 ? 42 : 222;
    ctx.fillStyle = `hsla(${washHue},95%,62%,${perc.emotionGain * 0.09})`;
    ctx.fillRect(0, 0, W, H);
  }
  // Disembodiment: your body stays behind as a small seated light
  // while the camera drifts off it.
  if (perc.cameraDetach > 0.04) {
    ctx.save();
    const bx = W / 2 - perc.cameraDetach * W * 0.08, by = H * 0.72;
    const bodyGrad = ctx.createRadialGradient(bx, by, 2, bx, by, 54);
    bodyGrad.addColorStop(0, `hsla(210,90%,86%,${perc.cameraDetach * 0.85})`);
    bodyGrad.addColorStop(1, 'hsla(210,90%,86%,0)');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath(); ctx.arc(bx, by, 54, 0, 7); ctx.fill();
    ctx.fillStyle = `rgba(10,6,24,${perc.cameraDetach * 0.8})`;
    ctx.beginPath(); ctx.arc(bx, by - 16, 11, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(bx, by + 16, 20, 24, 0, 0, 7); ctx.fill();
    ctx.restore();
  }
  // Synesthesia: the note you hear is the shape you see.
  if (notePulse.alpha > 0.02) {
    ctx.save(); ctx.strokeStyle = `hsla(${notePulse.hue},95%,75%,${notePulse.alpha * 0.8})`;
    ctx.lineWidth = 3; ctx.beginPath();
    ctx.arc(W / 2, H / 2, (1 - notePulse.alpha) * Math.min(W, H) * 0.42 + 20, 0, 7); ctx.stroke(); ctx.restore();
  }
  // Alternate reality bleed + afterglow warmth + transcendence light.
  if (perc.dualWorld > 0.03) {
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `hsla(${(scene.skyHue + 180) % 360},92%,62%,${perc.dualWorld * 0.32})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  if (perc.afterglow > 0.03) { ctx.fillStyle = `hsla(38,95%,65%,${perc.afterglow * 0.19})`; ctx.fillRect(0, 0, W, H); }
  if (perc.transcendence > 0.03) {
    const g = ctx.createRadialGradient(W / 2, H * 0.3, 10, W / 2, H * 0.3, Math.max(W, H) * 0.7);
    g.addColorStop(0, `hsla(48,100%,86%,${perc.transcendence * 0.48})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  // Infinite recursion frames.
  for (let i = 1; i <= perc.recursion; i++) {
    const m = i * Math.min(W, H) * 0.07;
    ctx.save(); ctx.strokeStyle = `hsla(${(scene.skyHue + i * 60) % 360},88%,78%,${0.62 - i * 0.13})`;
    ctx.lineWidth = 3; ctx.strokeRect(m, m * 0.7, W - 2 * m, H - 1.4 * m); ctx.restore();
  }
  // Cognitive overload signal density.
  if (perc.overload > 0.05) {
    ctx.save(); ctx.fillStyle = `rgba(255,255,255,${perc.overload * 0.5})`;
    const n = Math.round(perc.overload * quality.tier.starCount * 2.4);
    for (let i = 0; i < n; i++) ctx.fillRect((i * 271 + Math.floor(t * 30)) % W, (i * 149) % H, 2, 2);
    ctx.restore();
  }
  // Existential fear constriction (house dread adds its floor).
  const fear = Math.max(perc.fearVignette, inHouse && houseFrame ? houseFrame.fearVignette : 0);
  if (fear > 0.03) {
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * (0.55 - fear * 0.32), W / 2, H / 2, Math.max(W, H) * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${fear * 0.88})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
}
// Gold diamond at the screen edge pointing toward the fresh change
// while it is outside the view; once it is in view the shimmering
// frame itself takes over and the marker stands down.
function drawChangeMarker() {
  if (!recentChange || !inHouse) return;
  if (House.isObserved(player, recentChange, 0.55)) return;
  const cue = House.mutationCue(house,
    { kind: recentChange.kind, targetId: recentChange.targetId }, player);
  if (!cue) return;
  const W = cv.width, H = cv.height;
  // Keep the marker in the clear area: on phone the right column is
  // buttons and the bottom band is joystick/HUD/RUN, so a marker
  // clamped to the raw edge would hide behind the controls.
  const phone = cv.clientWidth && cv.clientWidth < 700;
  const xLo = phone ? W * 0.09 : 30, xHi = phone ? W * 0.68 : W - 30;
  const yLo = phone ? H * 0.16 : 30, yHi = phone ? H * 0.78 : H - 30;
  const mx = Math.max(xLo, Math.min(xHi, W / 2 + Math.sin(cue.bearing) * W * 0.44));
  const my = Math.max(yLo, Math.min(yHi, H / 2 - Math.cos(cue.bearing) * H * 0.4));
  const a = Math.max(0.55, shimmerAlpha());
  ctx.save();
  ctx.translate(mx, my); ctx.rotate(cue.bearing);
  ctx.fillStyle = `hsla(46,100%,72%,${a})`;
  ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(9, 0); ctx.lineTo(0, 15); ctx.lineTo(-9, 0);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = `hsla(46,100%,84%,${a * 0.8})`; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(0, 0, 22, 0, 7); ctx.stroke();
  ctx.restore();
  drawCount++;
}
function frame(ts) {
  const rawDt = lastTs ? (ts - lastTs) / 1000 : 0.016; const dt = Math.max(0, Math.min(0.05, rawDt)); lastTs = ts;
  fps = fps * 0.95 + (1 / Math.max(dt, 0.001)) * 0.05;
  if (lastTs && dt > 0) { const g = governor.update(dt * 1000); if (g.changed) fit(); }
  if (benchMode) { benchFrames++; benchMs += rawDt * 1000; if (benchFrames === 240) writeBench(); }
  refreshPerception();
  refreshHouseFrame();
  t += dt * (perc ? perc.timeScale : 1);
  notePulse.alpha = Math.max(0, notePulse.alpha - dt * 1.6);
  if (recentChange) { recentChange.age += dt; if (recentChange.age > 9) recentChange = null; }
  if (houseNotice) { houseNoticeAge += dt; if (houseNoticeAge > 7) houseNotice = ''; }
  if (!awake) {
    dreamLeft -= dt;
    if (dreamLeft <= 0) wake('the dream timed out');
    const turn = ((keys.arrowleft ? 1 : 0) - (keys.arrowright ? 1 : 0)) * 1.9 * dt;
    let forward = (keys.w || keys.arrowup ? 1 : 0) - (keys.s ? 1 : 0);
    let strafe = (keys.d ? 1 : 0) - (keys.a ? 1 : 0);
    if (joy.active) { forward += -joy.y; strafe += joy.x; }
    player = stepPlayer(player, { forward, strafe, turn, run: !!(keys.shift || keys.runbtn), dt }, scene);
    if (inHouse && house) {
      player = House.clampToHouse(house, player);
      // The house rearranges behind you: seeded ops, unobserved
      // targets only, recorded in the op log for exact replay.
      mutationTimer -= dt * (houseFrame ? houseFrame.timeRate : 1);
      if (mutationTimer <= 0) {
        mutationTimer = houseFrame ? houseFrame.mutationInterval : 4.2;
        const op = House.planMutation(house, player);
        if (op) {
          house = House.applyOp(house, op);
          graph.ops.push({ op: 'house-mutation', kind: op.kind, targetId: op.targetId, index: op.index });
          // Name the direction, mark the spot, pan the cue: a change
          // the player cannot locate is a change they never see.
          const cue = House.mutationCue(house, op, player);
          if (cue) {
            houseNotice = cue.text; houseNoticeAge = 0;
            recentChange = { ...cue, age: 0 };
            cueSound('mutation', Math.sin(cue.bearing));
            if (op.index === 0) {
              showBanner(`${cue.text} Follow the gold marker at the screen edge; the changed frame shimmers.`, 6400);
            }
          }
          refreshHouseFrame();
          renderPanel();
        }
      }
    }
    linkCooldown -= dt;
    if (linkCooldown <= 0) {
      const hit = inHouse && house
        ? House.collideHouse(house, player, awareEntities())
        : collide(scene, player, awareEntities());
      if (hit) {
        if (hit.kind === 'hazard') wake(inHouse ? 'you fell down the dark stairwell' : 'you fell through the dream');
        else doLink(hit);
      }
    }
    noteTimer -= dt;
    if (noteTimer <= 0) {
      const midi = scene.sound.pattern[noteIdx % scene.sound.pattern.length];
      if (soundOn && audio) playNote(midi);
      else if (midi != null && perc && perc.synesthesia > 0) {
        notePulse = { alpha: perc.synesthesia, hue: (midi * 30) % 360 };
      }
      noteIdx++;
      noteTimer = 0.42 / (scene.sound.tempo * (perc ? perc.timeScale : 1));
    }
  }
  const ents = awareEntities();
  drawCount = 0;
  if (inHouse && house) {
    drawHouse(ents);
  } else {
    const sky = ctx.createLinearGradient(0, 0, 0, cv.height);
    sky.addColorStop(0, `hsl(${scene.skyHue},80%,${13 + scene.axes.valence * 8}%)`);
    sky.addColorStop(0.55, `hsl(${(scene.skyHue + 70) % 360},75%,28%)`);
    sky.addColorStop(1, `hsl(${(scene.skyHue + 160) % 360},70%,15%)`);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, cv.width, cv.height);
    // stars / spores
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < quality.tier.starCount; i++) {
      const sx = ((i * 173 + scene.skyHue * 7) % cv.width), sy = ((i * 97) % (cv.height * 0.5));
      ctx.fillRect(sx, sy, 2, 2);
    }
    drawGround();
    const drawables = [
      ...scene.forms.map((f) => ({ d: Math.hypot(f.x - player.x, f.z - player.z), fn: () => drawForm(f) })),
      ...scene.gates.map((g) => ({ d: Math.hypot(g.x - player.x, g.z - player.z), fn: () => drawGate(g) })),
      ...ents.map((e) => ({ d: Math.hypot(e.x - player.x, e.z - player.z), fn: () => drawEntity(e) })),
    ].sort((a, b) => a.d - b.d).slice(0, quality.tier.maxDrawCalls).sort((a, b) => b.d - a.d);
    drawCount = drawables.length;
    for (const d of drawables) d.fn();
  }
  drawPerceptionOverlays(ents);
  drawChangeMarker();
  // crosshair + HUD
  ctx.strokeStyle = `rgba(255,255,255,${0.85 * (1 - (perc ? perc.egoDissolve : 0))})`; ctx.lineWidth = 1.5;
  if (perc) for (let i = 0; i < perc.identityFragments; i++) {
    const a = t * 0.9 + i * Math.PI / 2;
    ctx.save(); ctx.fillStyle = `hsla(${(scene.skyHue + i * 90) % 360},90%,80%,0.85)`;
    ctx.beginPath(); ctx.arc(cv.width / 2 + Math.cos(a) * 54, cv.height / 2 + Math.sin(a) * 54, 7, 0, 7); ctx.fill(); ctx.restore();
  }
  ctx.beginPath();
  ctx.moveTo(cv.width / 2 - 10, cv.height / 2); ctx.lineTo(cv.width / 2 + 10, cv.height / 2);
  ctx.moveTo(cv.width / 2, cv.height / 2 - 10); ctx.lineTo(cv.width / 2, cv.height / 2 + 10); ctx.stroke();
  const mm = String(Math.floor(Math.max(0, dreamLeft) / 60)), ss = String(Math.floor(Math.max(0, dreamLeft) % 60)).padStart(2, '0');
  const placeHud = inHouse && house
    ? `${House.roomAt(house, player.z).name} · mood ${house.mood.name} · stability ${Math.round(houseFrame.stability * 100)}%`
    : scene.biome;
  document.getElementById('hud').textContent = awake
    ? document.getElementById('hud').textContent
    : `Day ${scene.day} · Ch.${perc.chapter} · ${placeHud} · dream ${mm}:${ss}`
      + (houseNotice ? ` · ${houseNotice}` : '')
      + (debugMode ? ` · ${Math.round(fps)} fps · ${drawCount} draws · ${quality.tier.id}` : '');
  if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash * 0.7 * (perc ? perc.flashScale : 1)})`; ctx.fillRect(0, 0, cv.width, cv.height); flash -= dt * 1.8; }
  if (perc) {
    const hudAlpha = String(Math.max(0.12, 1 - perc.egoDissolve * 0.88));
    document.getElementById('chapterBadge').style.opacity = hudAlpha;
    document.querySelector('.game-hud').style.opacity = hudAlpha;
    document.querySelector('.game-title').style.opacity = hudAlpha;
  }
  if (debugMode) {
    const bannerEl = document.getElementById('banner');
    window.__dmtState = { inHouse, mood: house ? house.mood.name : null,
      room: house ? House.roomAt(house, player.z).name : null,
      ops: house ? house.opLog.length : 0, drawCount, fps: Math.round(fps),
      stability: houseFrame ? houseFrame.stability : null,
      chapter: perc ? perc.chapter : null, awake,
      banner: bannerEl && !bannerEl.hidden ? bannerEl.textContent : null,
      houseNotice: houseNotice || null,
      recentChange: recentChange ? recentChange.targetId : null };
  }
  if (!window.__dmtReady) {
    window.__dmtReady = true;
    clearTimeout(window.__dmtBootTimer);
    const boot = document.getElementById('boot'); if (boot) boot.hidden = true;
  }
  requestAnimationFrame(frame);
}

// --- Controls: keyboard, drag-look, mobile joystick ---
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase(); keys[k] = true;
  if (k === 'r') player.yaw += Math.PI; // look behind
  if (k === 'f') doScan();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
cv.addEventListener('pointerdown', (e) => { look.active = true; look.id = e.pointerId; look.lx = e.clientX; look.ly = e.clientY; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', (e) => {
  if (!look.active || e.pointerId !== look.id) return;
  player.yaw -= (e.clientX - look.lx) * 0.005;
  player.pitch = Math.max(-0.45, Math.min(0.45, player.pitch - (e.clientY - look.ly) * 0.003));
  look.lx = e.clientX; look.ly = e.clientY;
});
const endLook = (e) => { if (e.pointerId === look.id) look.active = false; };
cv.addEventListener('pointerup', endLook); cv.addEventListener('pointercancel', endLook);

const joyEl = document.getElementById('joystick'), knob = document.getElementById('knob');
function joyMove(e) {
  const r = joyEl.getBoundingClientRect();
  let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
  let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
  const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
  joy.x = dx; joy.y = dy;
  knob.style.transform = `translate(${dx * 34}px, ${dy * 34}px)`;
}
joyEl.addEventListener('pointerdown', (e) => { joy.active = true; joy.id = e.pointerId; joyEl.setPointerCapture(e.pointerId); joyMove(e); });
joyEl.addEventListener('pointermove', (e) => { if (joy.active && e.pointerId === joy.id) joyMove(e); });
const joyEnd = (e) => { if (e.pointerId === joy.id) { joy.active = false; joy.x = joy.y = 0; knob.style.transform = ''; } };
joyEl.addEventListener('pointerup', joyEnd); joyEl.addEventListener('pointercancel', joyEnd);
const runBtn = document.getElementById('runBtn');
runBtn.addEventListener('pointerdown', () => { keys.runbtn = true; });
runBtn.addEventListener('pointerup', () => { keys.runbtn = false; });
runBtn.addEventListener('pointercancel', () => { keys.runbtn = false; });

function doScan() {
  const hit = inHouse && house
    ? House.scanHouse(house, player, awareEntities())
    : scanTarget(scene, player, awareEntities());
  recordPerc('notice');
  refreshHouseFrame(); renderPerception();
  if (!hit) { showBanner('Nothing in focus. Turn toward a shape or a creature and notice it.'); return; }
  if (perc.glyphs > 0.15) {
    recordPerc('glyph');
    showBanner(`${hit.label} answers: ${Perc.glyphFor(hit.label + hit.detail)} (${hit.detail}, ${hit.distance}m). Touch it to link.`);
  } else {
    showBanner(`${hit.label} — ${hit.detail} (${hit.distance}m). Touch it to link.`);
  }
}
document.getElementById('scan').onclick = doScan;
document.getElementById('wake').onclick = () => {
  // Wake records the wake, then dreams again into the afterglow;
  // when already awake (hazard/timer) the button reads Dream again
  // and simply returns.
  if (!awake) recordPerc('wake');
  start(document.getElementById('seed').value || 'dream');
};
document.getElementById('nextDay').onclick = () => start(document.getElementById('seed').value || 'dream', scene.day + 1, true);
document.getElementById('sound').onclick = (e) => {
  soundOn = !soundOn; if (soundOn) ensureAudio();
  e.target.textContent = soundOn ? 'Sound: on' : 'Sound: off';
};
document.getElementById('flashback').onclick = () => {
  // Condensed replay of the recorded path: jump through diary nodes.
  const nodes = graph.nodes.slice(); let i = 0;
  const step = () => {
    if (i >= nodes.length) { renderPanel(); return; }
    enterScene(generateScene(nodes[i].seed, nodes[i].day, nodes[i].linkIndex), i === 0);
    player = { x: 0, z: 14, yaw: 0, pitch: 0 }; flash = 0.7; renderPanel(); i++;
    setTimeout(step, 650);
  };
  step();
};
// Responsive canvas, capped for performance. On a portrait phone the
// stage is tall (the dream is the first screen) and the internal render
// target is 720 wide before the tier cap: a 350px CSS box at scale 0.85
// used to render 173x97 and stretch it blurry across the phone.
function fit() {
  const stage = cv.parentElement;
  const cssW = Math.max(280, stage.clientWidth || innerWidth);
  const cssH = Math.max(280, stage.clientHeight || innerHeight);
  const renderW = cssW < 640 ? 720 : cssW;
  const renderH = renderW * (cssH / cssW);
  const r = Q.fitResolution(renderW, renderH, quality.tier, governor.scale, devicePixelRatio || 1);
  if (cv.width !== r.width || cv.height !== r.height) { cv.width = r.width; cv.height = r.height; }
  cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px';
}
function writeBench() {
  const avgMs = benchMs / benchFrames, avgFps = 1000 / avgMs;
  const budget = Q.evaluateBudget(quality.tier, { drawCalls: drawCount, fps: avgFps });
  const result = { tier: quality.tier.id, reason: quality.reason, frames: benchFrames,
    avgFps: +avgFps.toFixed(1), avgFrameMs: +avgMs.toFixed(2), internal: cv.width + 'x' + cv.height,
    scale: governor.scale, drawCalls: drawCount, budgetOk: budget.ok, violations: budget.violations,
    hardware: 'UNVERIFIED on RK3588/Ryzen hardware; measured in this browser only' };
  window.__qualityBench = result;
  const el = document.createElement('pre'); el.id = 'bench-result';
  el.textContent = JSON.stringify(result); document.body.appendChild(el);
}
const calmBtn = document.getElementById('calm');
const reduceEl = document.getElementById('reduceEffects');
const flashEl = document.getElementById('reduceFlashing');
const motionEl = document.getElementById('reduceMotion');
function syncAccessUI() {
  calmBtn.textContent = access.calm ? 'Calm mode: on' : 'Calm mode: off';
  calmBtn.setAttribute('aria-pressed', String(access.calm));
  reduceEl.value = Math.round(access.reduceEffects * 100);
  flashEl.checked = access.reduceFlashing;
  motionEl.checked = access.reduceMotion;
}
function applyAccess() { saveAccess(); syncAccessUI(); refreshPerception(); refreshHouseFrame(); renderPerception(); }
calmBtn.onclick = () => { access.calm = !access.calm; applyAccess(); };
reduceEl.oninput = () => { access.reduceEffects = Number(reduceEl.value) / 100; applyAccess(); };
flashEl.onchange = () => { access.reduceFlashing = flashEl.checked; applyAccess(); };
motionEl.onchange = () => { access.reduceMotion = motionEl.checked; applyAccess(); };
syncAccessUI();
const qualitySel = document.getElementById('quality');
if (params.get('quality')) qualitySel.value = params.get('quality');
qualitySel.onchange = () => setQuality(qualitySel.value === 'auto' ? undefined : qualitySel.value);

// --- AQL dream map: energy landscape, Bayesian search path, optimum
// flags, qubit chain. Classical quantum-inspired geometry from the IBM
// Quantum AQL visualization; no quantum speedup is claimed. ---
const AQL = window.AQLMap;
const aqlMapCv = document.getElementById('aqlMap'), amx = aqlMapCv.getContext('2d');
const aqlChainCv = document.getElementById('aqlChain'), acx = aqlChainCv.getContext('2d');
let aqlResult = null, aqlModel = null, aqlAnim = null;
const aqlXY = (u0, u1) => [u0 * aqlMapCv.width, (1 - u1) * aqlMapCv.height];
function drawAqlMap(uptoStep) {
  if (!aqlResult) return;
  const { map, flags, path } = aqlResult;
  const W = aqlMapCv.width, H = aqlMapCv.height;
  const cw = W / map.nx, ch = H / map.ny;
  for (let iy = 0; iy < map.ny; iy++) {
    for (let ix = 0; ix < map.nx; ix++) {
      const t = Math.pow((map.cells[iy][ix] - map.min) / Math.max(map.max - map.min, 1e-9), 0.38);
      amx.fillStyle = `hsl(${45 + 220 * t},85%,${62 - 40 * t}%)`;
      amx.fillRect(ix * cw, H - (iy + 1) * ch, cw + 1, ch + 1);
    }
  }
  // Flag bracket: the valley span on each axis.
  const [fx0, fyC] = aqlXY(flags.x.lo, flags.center.y);
  const [fx1] = aqlXY(flags.x.hi, flags.center.y);
  const [fxC, fy0] = aqlXY(flags.center.x, flags.y.lo);
  const [, fy1] = aqlXY(flags.center.x, flags.y.hi);
  amx.strokeStyle = 'rgba(255,255,255,0.55)'; amx.lineWidth = 1.5; amx.setLineDash([6, 5]);
  amx.strokeRect(fx0, fy1, fx1 - fx0, fy0 - fy1); amx.setLineDash([]);
  const flag = (x, y, dir) => {
    amx.strokeStyle = '#fff'; amx.lineWidth = 3;
    amx.beginPath(); amx.moveTo(x, y + 26); amx.lineTo(x, y - 26); amx.stroke();
    amx.fillStyle = '#ffd166'; amx.beginPath();
    amx.moveTo(x, y - 26); amx.lineTo(x + 24 * dir, y - 16); amx.lineTo(x, y - 6);
    amx.closePath(); amx.fill();
  };
  flag(fx0, fyC, 1); flag(fx1, fyC, -1);
  // Bayesian search path, revealed step by step. Seed-design points are
  // scattered probes (dots only); the connected walk is the Bayesian
  // phase, fading in as it converges on the valley.
  const shown = path.slice(0, uptoStep);
  const walk = shown.filter((p) => p.phase === 'bayesian');
  walk.forEach((p, i) => {
    if (!i) return;
    const [x0, y0] = aqlXY(walk[i - 1].u[0], walk[i - 1].u[1]);
    const [x1, y1] = aqlXY(p.u[0], p.u[1]);
    amx.strokeStyle = `rgba(255,255,255,${0.25 + 0.65 * i / Math.max(walk.length - 1, 1)})`;
    amx.lineWidth = 2.5; amx.beginPath(); amx.moveTo(x0, y0); amx.lineTo(x1, y1); amx.stroke();
  });
  shown.forEach((p, i) => {
    const [x, y] = aqlXY(p.u[0], p.u[1]);
    amx.fillStyle = p.phase === 'seed-design' ? '#8be9fd' : '#fff';
    amx.beginPath(); amx.arc(x, y, i === shown.length - 1 ? 7 : 4, 0, 7); amx.fill();
  });
  // Optimum star at the valley floor.
  const [ox, oy] = aqlXY(map.argmin.x, map.argmin.y);
  amx.fillStyle = '#fff'; amx.strokeStyle = '#7a4d00'; amx.lineWidth = 1.5;
  amx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 6 : 14, a = -Math.PI / 2 + i * Math.PI / 5;
    const x = ox + r * Math.cos(a), y = oy + r * Math.sin(a);
    i ? amx.lineTo(x, y) : amx.moveTo(x, y);
  }
  amx.closePath(); amx.fill(); amx.stroke();
  amx.fillStyle = 'rgba(255,255,255,0.92)'; amx.font = '15px Georgia';
  amx.fillText('heavy · still', 10, H - 10); amx.fillText('bright', W - 58, H - 10);
  amx.fillText('vivid', 10, 22);
}
function drawAqlChain() {
  if (!aqlResult) return;
  const { qubits, links } = aqlResult.chain;
  const W = aqlChainCv.width, H = aqlChainCv.height;
  acx.clearRect(0, 0, W, H);
  const cy = H * 0.42, R = Math.min(52, W / (qubits.length * 2.4));
  const xs = qubits.map((_, i) => W * (i + 0.5) / qubits.length);
  links.forEach((l, i) => {
    acx.strokeStyle = l.coupling >= 0 ? 'rgba(139,233,253,0.8)' : 'rgba(255,107,107,0.8)';
    acx.lineWidth = 1 + Math.abs(l.coupling) * 14;
    acx.beginPath(); acx.moveTo(xs[i], cy); acx.lineTo(xs[i + 1], cy); acx.stroke();
  });
  qubits.forEach((q, i) => {
    const x = xs[i];
    acx.fillStyle = '#1d1238'; acx.strokeStyle = '#b79cff'; acx.lineWidth = 2;
    acx.beginPath(); acx.arc(x, cy, R, 0, 7); acx.fill(); acx.stroke();
    // Excitation arc: how far the drawn angle tips toward |1>.
    acx.strokeStyle = '#ffd166'; acx.lineWidth = 4;
    acx.beginPath(); acx.arc(x, cy, R - 5, -Math.PI / 2, -Math.PI / 2 + q.excitation * Math.PI * 2); acx.stroke();
    // Bloch needle.
    acx.strokeStyle = '#fff'; acx.lineWidth = 2.5;
    acx.beginPath(); acx.moveTo(x, cy);
    acx.lineTo(x + q.bloch.x * (R - 8), cy - q.bloch.z * (R - 8)); acx.stroke();
    acx.fillStyle = '#fff'; acx.beginPath();
    acx.arc(x + q.bloch.x * (R - 8), cy - q.bloch.z * (R - 8), 4, 0, 7); acx.fill();
    acx.fillStyle = '#efe9ff'; acx.font = '15px Georgia'; acx.textAlign = 'center';
    acx.fillText('q' + i, x, cy - R - 8);
    acx.font = '14px Georgia';
    const short = { valence: 'val', lucidity: 'luc', mutation: 'mut', tempo: 'tempo', fog: 'fog', gravity: 'grav' };
    acx.fillText(short[q.param] || q.param, x, cy + R + 22);
    acx.fillStyle = '#ffd166';
    acx.fillText(String(q.value), x, cy + R + 42);
    acx.textAlign = 'left';
  });
}
function runAql() {
  const seed = document.getElementById('seed').value || 'dream';
  aqlModel = AQL.makeEnergyModel(seed);
  aqlResult = AQL.optimizeDreamSeed(seed, 40);
  drawAqlChain();
  const r = aqlResult;
  document.getElementById('aqlReadout').textContent =
    `Seed “${r.seed}”: ${r.evaluations} Bayesian evaluations walked the landscape from ` +
    `energy ${r.path[0].best} to ${r.searchBestEnergy}, polish closed to ${r.energy}. ` +
    `Flags bracket a valley ${Math.round(r.flags.x.span * 100)}% of the valence axis by ` +
    `${Math.round(r.flags.y.span * 100)}% of lucidity. Derived dream seed: ${r.derivedSeed}`;
  const ol = document.getElementById('aqlParams'); ol.innerHTML = '';
  for (const p of AQL.PARAMS) {
    const li = document.createElement('li');
    li.textContent = `${p.label}: ${r.params[p.key]}`;
    ol.appendChild(li);
  }
  document.getElementById('aqlDream').disabled = false;
  if (aqlAnim) cancelAnimationFrame(aqlAnim);
  const total = r.path.length, t0 = performance.now();
  const reveal = (now) => {
    const upto = Math.max(1, Math.min(total, Math.ceil((now - t0) / 1100 * total)));
    drawAqlMap(upto);
    if (upto < total) aqlAnim = requestAnimationFrame(reveal);
  };
  aqlAnim = requestAnimationFrame(reveal);
}
document.getElementById('aqlRun').onclick = runAql;
document.getElementById('aqlDream').onclick = () => {
  if (!aqlResult) return;
  document.getElementById('seed').value = aqlResult.derivedSeed;
  start(aqlResult.derivedSeed);
  document.querySelector('.stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
};
aqlMapCv.addEventListener('pointerdown', (e) => {
  if (!aqlResult || !aqlModel) return;
  const rect = aqlMapCv.getBoundingClientRect();
  const u0 = (e.clientX - rect.left) / rect.width;
  const u1 = 1 - (e.clientY - rect.top) / rect.height;
  const u = aqlResult.unit.slice(); u[0] = u0; u[1] = u1;
  const p = AQL.paramsFromUnit(u);
  document.getElementById('aqlReadout').textContent =
    `Map point: valence ${p.valence}, lucidity ${p.lucidity}, energy ${aqlModel.energyAt(u)} ` +
    `(valley floor ${aqlResult.map.min}). Run the search again for the full path readout.`;
});
const inspectBtn = document.getElementById('inspectBtn');
if (params.has('inspect')) {
  document.body.classList.add('inspect-open');
  inspectBtn.setAttribute('aria-expanded', 'true');
  inspectBtn.textContent = 'Close';
}
inspectBtn.onclick = () => {
  const open = document.body.classList.toggle('inspect-open');
  inspectBtn.setAttribute('aria-expanded', String(open));
  inspectBtn.textContent = open ? 'Close' : 'Inspect';
  fit();
  if (open) document.getElementById('inspect').scrollIntoView({ behavior: 'smooth' });
};
addEventListener('resize', fit); fit();
start(document.getElementById('seed').value);
runAql();
requestAnimationFrame(frame);
