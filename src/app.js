'use strict';
const { generateScene, linkThrough, DiaryGraph } = window.DMTDream;
const cv = document.getElementById('dream'), ctx = cv.getContext('2d');
const graphCv = document.getElementById('graph'), gtx = graphCv.getContext('2d');
let scene, graph, player, keys = {}, t = 0, flash = 0;

function start(seed, day = 1) {
  scene = generateScene(seed, day, 0);
  graph = new DiaryGraph(); graph.record(scene);
  player = { x: 0, z: 0 }; flash = 1; renderPanel();
}
function link(entity) {
  scene = linkThrough(scene, entity.id);
  graph.record(scene, `${entity.name} the ${entity.kind}`);
  player = { x: 0, z: 0 }; flash = 1; renderPanel();
}
function renderPanel() {
  document.getElementById('sceneName').textContent = `Day ${scene.day} · Link ${scene.linkIndex} · ${scene.biome}`;
  document.getElementById('diaryNow').textContent = scene.diary;
  document.getElementById('hud').textContent = `${scene.biome} · gravity ${scene.gravity} · tempo ${scene.tempo}`;
  const ol = document.getElementById('diary'); ol.innerHTML = '';
  for (const n of graph.nodes) { const li = document.createElement('li'); li.textContent = (n.via ? `via ${n.via}: ` : '') + n.diary; ol.appendChild(li); }
  const s = graph.stats();
  document.getElementById('stats').textContent = `${s.scenes} scenes · ${s.links} links · ${s.biomesVisited} biomes · mean lucidity ${s.meanLucidity} · mean valence ${s.meanValence}`;
  drawGraph();
}
function drawGraph() {
  const W = graphCv.width, H = graphCv.height, mid = W / 2;
  gtx.clearRect(0, 0, W, H); gtx.strokeStyle = '#46307e';
  gtx.beginPath(); gtx.moveTo(mid, 0); gtx.lineTo(mid, H); gtx.moveTo(0, mid); gtx.lineTo(W, mid); gtx.stroke();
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
function project(x, z, y = 0) {
  const dz = Math.max(2, -(z - player.z));
  const scale = 340 / dz;
  return { sx: cv.width / 2 + (x - player.x) * scale, sy: cv.height * 0.62 - y * scale, scale, dz };
}
function drawForm(f) {
  const bob = Math.sin(t * scene.tempo + f.phase) * 0.6;
  const p = project(f.x, f.z, f.scale / 2 + bob);
  if (p.sx < -160 || p.sx > cv.width + 160) return;
  const s = f.scale * p.scale * 0.55;
  ctx.save(); ctx.translate(p.sx, p.sy); ctx.rotate(f.rotation + t * 0.05 * scene.tempo);
  ctx.fillStyle = `hsla(${f.hue},85%,${62 - Math.min(30, p.dz / 4)}%,0.88)`;
  ctx.strokeStyle = `hsla(${(f.hue + 180) % 360},90%,80%,0.9)`;
  ctx.beginPath();
  if (f.type === 'orb' || f.type === 'petal') ctx.ellipse(0, 0, s * 0.6, s, 0, 0, 7);
  else if (f.type === 'ring' || f.type === 'gear') { ctx.arc(0, 0, s * 0.7, 0, 7); ctx.arc(0, 0, s * 0.38, 0, 7, true); }
  else if (f.type === 'stair') { for (let i = 0; i < 4; i++) ctx.rect(-s / 2 + i * s / 4, s / 2 - (i + 1) * s / 4, s / 4, s / 4); }
  else if (f.type === 'arch' || f.type === 'door') { ctx.rect(-s / 2, -s, s, s * 1.6); ctx.rect(-s / 4, -s * 0.6, s / 2, s * 1.2); }
  else { ctx.moveTo(0, -s); ctx.lineTo(s / 2, s / 2); ctx.lineTo(-s / 2, s / 2); ctx.closePath(); }
  ctx.fill(); ctx.stroke(); ctx.restore();
}
function drawEntity(e) {
  const p = project(e.x, e.z, e.scale + Math.sin(t * 2 + e.x) * 0.35);
  const s = e.scale * p.scale * 0.5;
  ctx.save(); ctx.translate(p.sx, p.sy);
  const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, s);
  grad.addColorStop(0, '#fff'); grad.addColorStop(0.4, `hsl(${e.hue},95%,70%)`); grad.addColorStop(1, 'transparent');
  ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(0, 0, s, 0, 7); ctx.fill();
  ctx.fillStyle = '#120826'; ctx.beginPath();
  ctx.arc(-s * 0.22, -s * 0.1, s * 0.09, 0, 7); ctx.arc(s * 0.22, -s * 0.1, s * 0.09, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = `${Math.max(11, s * 0.32)}px Georgia`; ctx.textAlign = 'center';
  ctx.fillText(`${e.name} · ${e.kind}`, 0, s + 18); ctx.restore();
  e._sx = p.sx; e._sy = p.sy; e._r = Math.max(26, s);
}
function frame() {
  t += 0.016;
  const speed = 0.35;
  if (keys.w || keys.arrowup) player.z -= speed;
  if (keys.s || keys.arrowdown) player.z += speed;
  if (keys.a || keys.arrowleft) player.x -= speed;
  if (keys.d || keys.arrowright) player.x += speed;
  player.x = Math.max(-40, Math.min(40, player.x)); player.z = Math.max(-70, Math.min(6, player.z));
  for (const e of scene.entities) {
    if (Math.abs(e.x - player.x) < 2.4 && Math.abs(e.z - player.z) < 2.4) { link(e); break; }
  }
  const sky = ctx.createLinearGradient(0, 0, 0, cv.height);
  sky.addColorStop(0, `hsl(${scene.skyHue},80%,${14 + scene.axes.valence * 8}%)`);
  sky.addColorStop(0.62, `hsl(${(scene.skyHue + 70) % 360},75%,30%)`);
  sky.addColorStop(1, `hsl(${(scene.skyHue + 160) % 360},70%,16%)`);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, cv.width, cv.height);
  // fractal ground lattice
  ctx.strokeStyle = `hsla(${(scene.skyHue + 200) % 360},90%,75%,0.35)`;
  for (let i = -12; i <= 12; i++) {
    const a = project(i * 6, player.z - 4), b = project(i * 6, player.z - 110);
    ctx.beginPath(); ctx.moveTo(a.sx, cv.height); ctx.lineTo(b.sx, cv.height * 0.62); ctx.stroke();
  }
  [...scene.forms].sort((a, b) => a.z - b.z).forEach(drawForm);
  [...scene.entities].sort((a, b) => a.z - b.z).forEach(drawEntity);
  if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash * 0.75})`; ctx.fillRect(0, 0, cv.width, cv.height); flash -= 0.03; }
  requestAnimationFrame(frame);
}
addEventListener('keydown', (e) => { keys[e.key.toLowerCase()] = true; });
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
cv.addEventListener('pointerdown', (e) => {
  const r = cv.getBoundingClientRect();
  const x = (e.clientX - r.left) * cv.width / r.width, y = (e.clientY - r.top) * cv.height / r.height;
  const hit = scene.entities.find((en) => Math.hypot(en._sx - x, en._sy - y) < en._r + 14);
  if (hit) link(hit);
});
document.getElementById('wake').onclick = () => start(document.getElementById('seed').value || 'dream');
document.getElementById('nextDay').onclick = () => start(document.getElementById('seed').value || 'dream', scene.day + 1);
start(document.getElementById('seed').value);
frame();
