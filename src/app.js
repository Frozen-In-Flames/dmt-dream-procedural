'use strict';
const { generateScene, linkThrough, DiaryGraph, stepPlayer, collide, entityPositionsAt, scanTarget } = window.DMTDream;
const Q = window.QualityBaselines;
const params = new URLSearchParams(location.search);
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

function start(seed, day = 1, keepGraph = false) {
  scene = generateScene(seed, day, 0);
  if (!keepGraph) graph = new DiaryGraph();
  graph.record(scene);
  player = { x: 0, z: 14, yaw: 0, pitch: 0 };
  dreamLeft = scene.dreamSeconds; awake = false; flash = 1; linkCooldown = 0.6; noteIdx = 0;
  renderPanel();
  if (scene.interlude) showInterlude(scene.interlude.lines);
}
function showInterlude(lines) {
  const el = document.getElementById('interlude');
  el.textContent = lines.join(' · '); el.hidden = false;
  setTimeout(() => { el.hidden = true; }, 6000);
}
function doLink(hit) {
  const label = hit.label || hit.kind;
  scene = hit.kind === 'boundary'
    ? generateScene(scene.seed + '~edge~' + scene.linkIndex, scene.day, scene.linkIndex + 1)
    : linkThrough(scene, hit.id);
  graph.record(scene, label);
  player = { x: 0, z: 14, yaw: player.yaw, pitch: 0 };
  flash = 1; linkCooldown = 0.8; noteIdx = 0; renderPanel();
}
function wake(reason) {
  awake = true;
  document.getElementById('hud').textContent = `You wake (${reason}). Day ${scene.day} recorded in the diary graph. Next day to dream again.`;
}
function renderPanel() {
  document.getElementById('sceneName').textContent = `Day ${scene.day} · Link ${scene.linkIndex} · ${scene.biome}`;
  document.getElementById('diaryNow').textContent = scene.diary;
  const ol = document.getElementById('diary'); ol.innerHTML = '';
  for (const n of graph.nodes.slice(-14)) { const li = document.createElement('li'); li.textContent = (n.via ? `via ${n.via}: ` : '') + n.diary; ol.appendChild(li); }
  const s = graph.stats();
  document.getElementById('stats').textContent = `${s.scenes} scenes · ${s.links} links · ${s.biomesVisited} places · ${scene.quadrant} · mutation ${Math.round(scene.mutation * 100)}%`;
  drawGraph();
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
  const cx = dx * cos - dz * sin;
  const cz = dx * sin + dz * cos; // negative ahead
  const depth = -cz;
  const horizon = cv.height * 0.52 + player.pitch * cv.height * 0.7 + Math.sin(t * 1.7) * scene.mutation * 7;
  // Focal length: landscape keeps the original framing; portrait widens
  // the horizontal field instead of cropping the dream to a slit.
  const aspect = cv.width / Math.max(cv.height, 1);
  const f = cv.height * 0.95 * Math.min(1, Math.sqrt(aspect / 1.78));
  return { depth, sx: cv.width / 2 + (cx / Math.max(depth, 0.1)) * f, sy: horizon - (y / Math.max(depth, 0.1)) * f, f };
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
  ctx.fillStyle = `hsla(${f.hue},85%,${light}%,0.92)`;
  ctx.strokeStyle = `hsla(${(f.hue + 180) % 360},90%,82%,0.9)`;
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
function drawEntity(e) {
  const bob = Math.sin(t * 2 + e.x) * 0.35;
  const p = toCam(e.x, e.scale + bob, e.z); if (p.depth < 1 || p.depth > 130) return;
  const s = (e.scale / p.depth) * p.f;
  ctx.save(); ctx.translate(p.sx, p.sy);
  const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, s);
  grad.addColorStop(0, '#fff'); grad.addColorStop(0.4, `hsl(${e.hue},95%,70%)`); grad.addColorStop(1, 'transparent');
  ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(0, 0, s, 0, 7); ctx.fill();
  ctx.fillStyle = '#120826'; ctx.beginPath();
  ctx.arc(-s * 0.22, -s * 0.1, Math.max(1.5, s * 0.09), 0, 7); ctx.arc(s * 0.22, -s * 0.1, Math.max(1.5, s * 0.09), 0, 7); ctx.fill();
  if (p.depth < 42) {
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
}

function frame(ts) {
  const rawDt = lastTs ? (ts - lastTs) / 1000 : 0.016; const dt = Math.min(0.05, rawDt); lastTs = ts;
  fps = fps * 0.95 + (1 / Math.max(dt, 0.001)) * 0.05;
  if (lastTs && dt > 0) { const g = governor.update(dt * 1000); if (g.changed) fit(); }
  if (benchMode) { benchFrames++; benchMs += rawDt * 1000; if (benchFrames === 240) writeBench(); }
  t += dt;
  if (!awake) {
    dreamLeft -= dt;
    if (dreamLeft <= 0) wake('the dream timed out');
    const turn = ((keys.arrowleft ? 1 : 0) - (keys.arrowright ? 1 : 0)) * 1.9 * dt;
    let forward = (keys.w || keys.arrowup ? 1 : 0) - (keys.s ? 1 : 0);
    let strafe = (keys.d ? 1 : 0) - (keys.a ? 1 : 0);
    if (joy.active) { forward += -joy.y; strafe += joy.x; }
    player = stepPlayer(player, { forward, strafe, turn, run: !!(keys.shift || keys.runbtn), dt }, scene);
    linkCooldown -= dt;
    if (linkCooldown <= 0) {
      const hit = collide(scene, player, entityPositionsAt(scene, t));
      if (hit) { if (hit.kind === 'hazard') wake('you fell through the dream'); else doLink(hit); }
    }
    if (soundOn && audio) {
      noteTimer -= dt;
      if (noteTimer <= 0) {
        playNote(scene.sound.pattern[noteIdx % scene.sound.pattern.length]);
        noteIdx++; noteTimer = 0.42 / scene.sound.tempo;
      }
    }
  }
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
  const ents = entityPositionsAt(scene, t);
  const drawables = [
    ...scene.forms.map((f) => ({ d: Math.hypot(f.x - player.x, f.z - player.z), fn: () => drawForm(f) })),
    ...scene.gates.map((g) => ({ d: Math.hypot(g.x - player.x, g.z - player.z), fn: () => drawGate(g) })),
    ...ents.map((e) => ({ d: Math.hypot(e.x - player.x, e.z - player.z), fn: () => drawEntity(e) })),
  ].sort((a, b) => a.d - b.d).slice(0, quality.tier.maxDrawCalls).sort((a, b) => b.d - a.d);
  drawCount = drawables.length;
  for (const d of drawables) d.fn();
  // crosshair + HUD
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cv.width / 2 - 10, cv.height / 2); ctx.lineTo(cv.width / 2 + 10, cv.height / 2);
  ctx.moveTo(cv.width / 2, cv.height / 2 - 10); ctx.lineTo(cv.width / 2, cv.height / 2 + 10); ctx.stroke();
  const mm = String(Math.floor(Math.max(0, dreamLeft) / 60)), ss = String(Math.floor(Math.max(0, dreamLeft) % 60)).padStart(2, '0');
  document.getElementById('hud').textContent = awake
    ? document.getElementById('hud').textContent
    : `Day ${scene.day} · ${scene.biome} · dream ${mm}:${ss} · ${Math.round(fps)} fps · ${quality.tier.id} ${cv.width}x${cv.height} scale ${governor.scale} · draws ${drawCount}/${quality.tier.maxDrawCalls} · touch anything to link`;
  if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash * 0.7})`; ctx.fillRect(0, 0, cv.width, cv.height); flash -= dt * 1.8; }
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
  const hit = scanTarget(scene, player, entityPositionsAt(scene, t));
  showInterlude(hit ? [`${hit.label} — ${hit.detail} (${hit.distance}m). Touch it to link.`] : ['Nothing in focus. Turn toward a shape or a creature and notice it.']);
}
document.getElementById('scan').onclick = doScan;
document.getElementById('wake').onclick = () => start(document.getElementById('seed').value || 'dream');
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
    scene = generateScene(nodes[i].seed, nodes[i].day, nodes[i].linkIndex);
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
  const stageW = cv.parentElement.clientWidth || innerWidth;
  const cssW = Math.max(280, Math.min(stageW - 4, 1280));
  const portraitPhone = innerWidth < 700 && innerHeight > innerWidth;
  const cssH = portraitPhone
    ? Math.min(Math.round(innerHeight * 0.62), Math.round(cssW * 1.3))
    : Math.round(cssW * 0.5625);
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
addEventListener('resize', fit); fit();
start(document.getElementById('seed').value);
runAql();
requestAnimationFrame(frame);
