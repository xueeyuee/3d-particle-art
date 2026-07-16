// ========== Canvas 渲染 ==========
import { FOV } from './config.js';
import {
  sin, cos, sqrt, abs, atan2,
  $, ctx, W, H,
  cfg, cam, appMode, drawVisible,
  PARTS_STRIDE, partsCount, partsFA, edgeLayers,
  drawShapes, selectedShapes, selectedDrawShape, selectedLayer,
  tempDrawPoints, currentMouse3D, drawEnabled, drawTool,
  currentFps, firstFrame, setFirstFrame, logicalTime, AppState,
  spriteSheets
} from './state.js';
import { getCameraRenderContext, worldToScreen, sampleCircle3D, sampleEllipse3D, sampleStar3D, sampleLine3D, sampleCurve3D, sampleRect3D, dist3D } from './math3d.js';

// ---- Canvas 尺寸 ----
export function resize() {
  // W/H are set via state.resize() in initCanvas
}

export function sobelEdge(imgData) {
  const w = imgData.width, h = imgData.height, src = imgData.data;
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) gray[i] = 0.299 * src[i * 4] + 0.587 * src[i * 4 + 1] + 0.114 * src[i * 4 + 2];
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      let sx = 0, sy = 0;
      for (let ky = -1; ky <= 1; ky++)
        for (let kx = -1; kx <= 1; kx++) {
          const v = gray[(y + ky) * w + (x + kx)];
          sx += v * [-1, 0, 1, -2, 0, 2, -1, 0, 1][(ky + 1) * 3 + (kx + 1)];
          sy += v * [-1, -2, -1, 0, 0, 0, 1, 2, 1][(ky + 1) * 3 + (kx + 1)];
        }
      const mag = Math.min(255, sqrt(sx * sx + sy * sy));
      const idx = (y * w + x) * 4;
      const c = mag > 50 ? 255 : 0;
      out[idx] = out[idx + 1] = out[idx + 2] = c; out[idx + 3] = 255;
    }
  }
  return new ImageData(out, w, h);
}

export function extractWhite(cvs) {
  const data = cvs.getContext("2d").getImageData(0, 0, cvs.width, cvs.height).data;
  const pts = [];
  for (let y = 0; y < cvs.height; y += 2)
    for (let x = 0; x < cvs.width; x += 2) {
      const i = (y * cvs.width + x) * 4;
      if (data[i] > 200 && data[i + 1] > 200 && data[i + 2] > 200) pts.push({ x, y });
    }
  return pts;
}

// ---- 主渲染 ----
export function render() {
  const trailBase = cfg.trail;
  const trailBoost = Math.min(0.6, cfg.speed * 0.04);
  const trail = Math.min(0.95, trailBase + trailBoost);

  if (trail > 0.01) {
    const bg = cfg.bgColor;
    const r = parseInt(bg.slice(1, 3), 16), g = parseInt(bg.slice(3, 5), 16), b = parseInt(bg.slice(5, 7), 16);
    ctx.fillStyle = `rgba(${r},${g},${b},${1 - trail})`;
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.fillStyle = cfg.bgColor;
    ctx.fillRect(0, 0, W, H);
  }

  if (firstFrame) {
    setFirstFrame(false);
    document.title = "3D粒子 [" + W + "x" + H + "]";
  }

  $("fps").textContent = currentFps + " FPS";

  // 每帧只计算一次相机上下文
  const c = getCameraRenderContext(cam, FOV, W, H);

  const cr = cfg.r, cg = cfg.g, cb = cfg.b;
  const range = cfg.range;
  const fadeStart = range * 0.2, fadeEnd = range;
  const glow = cfg.glow;

  // ---- 星空背景粒子（Float32Array + 加色混合） ----
  if (cfg.bgP) {
    const origGCO = ctx.globalCompositeOperation;
    if (cfg.additiveBlending) ctx.globalCompositeOperation = "lighter";

    const near = [], far = [];
    const rangeSq = range * range;
    const fa = partsFA;

    for (let i = 0; i < partsCount; i++) {
      const o = i * PARTS_STRIDE;
      const dx = fa[o] - c.camX, dy = fa[o+1] - c.camY, dz = fa[o+2] - c.camZ;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq > rangeSq) continue;
      const s = worldToScreen(fa[o], fa[o+1], fa[o+2], c);
      if (!s.visible) continue;
      if (s.x < -30 || s.x > W + 30 || s.y < -30 || s.y > H + 30) continue;
      const da = Math.max(0, Math.min(1, 1 - (s.depth - fadeStart) / (fadeEnd - fadeStart)));
      const sz = fa[o+7] * (FOV / s.depth) * 0.5;
      const alpha = fa[o+6] * da;
      if (sz < 0.2 || alpha < 0.01) continue;
      const item = { x: s.x | 0, y: s.y | 0, sz, a: alpha };
      if (s.depth < range) near.push(item); else far.push(item);
    }

    const drawList = far.concat(near);
    for (let i = 0; i < drawList.length; i++) {
      const v = drawList[i];
      if (glow) { ctx.globalAlpha = v.a * 0.12; ctx.fillStyle = `rgb(${cr},${cg},${cb})`; ctx.beginPath(); ctx.arc(v.x, v.y, v.sz * 2.5, 0, 6.283); ctx.fill(); }
      ctx.globalAlpha = v.a; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(v.x, v.y, v.sz, 0, 6.283); ctx.fill();
    }

    ctx.globalCompositeOperation = origGCO;
  }

  drawEdgeLayers(c);
  drawSelection(c);
  drawShapeParticles(c);
  if (tempDrawPoints.length > 0 && drawEnabled && appMode === "edit" && drawTool !== "select" && drawTool !== "emitter") {
    drawUnifiedPreview(c);
  }

  // 3D 全息虚拟光标（编辑模式 + 绘制开启 + 非选择/发射器工具）
  if (appMode === "edit" && drawEnabled && drawTool !== "select" && drawTool !== "emitter" && currentMouse3D) {
    draw3DVirtualCursor(c);
  }

  ctx.globalAlpha = 1;
}

// ---- 描边图层渲染 ----
function drawEdgeLayers(c) {
  const t = logicalTime;
  const origGCO = ctx.globalCompositeOperation;
  if (cfg.additiveBlending) ctx.globalCompositeOperation = "lighter";

  for (const L of edgeLayers) {
    const spd = L.speed, total = L.particles.length, pat = L.pattern;
    const ecr2 = L.cr, ecg2 = L.cg, ecb2 = L.cb;
    const cosRX2 = cos(L.rotX), sinRX2 = sin(L.rotX);
    const cosRY2 = cos(L.rotY), sinRY2 = sin(L.rotY);

    // 原始图片 3D 广告牌
    if (L.img && cfg.showBgImg && appMode === "edit") {
      const s = worldToScreen(L.cx, L.cy, L.cz, c);
      if (s.visible) {
        const sc = c.FOV / s.depth;
        const sw = L.srcW * L.scale * sc, sh = L.srcH * L.scale * sc;
        ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(L.rotY - cam.ry);
        ctx.globalAlpha = 0.4; ctx.drawImage(L.img, -sw / 2, -sh / 2, sw, sh); ctx.restore();
      }
    }

    for (let i = 0; i < total; i++) {
      const p = L.particles[i];
      const norm = i / total;
      let glow = 0, szMul = 1;

      if (pat === "wave") { const wavePos = (t * spd * 0.3 % 1); const dist = Math.min(Math.abs(norm - wavePos), 1 - Math.abs(norm - wavePos)); glow = Math.max(0, 1 - dist / 0.15); szMul = 1 + glow * 0.6; }
      else if (pat === "flow") { const head = (t * spd * 0.5 % 1); let d; if (norm <= head) d = head - norm; else d = 1 - norm + head; glow = d < 0.25 ? (1 - d / 0.25) : 0; szMul = 1 + glow * 0.8; }
      else if (pat === "breathe") { const pulse = 0.5 + 0.5 * sin(t * spd * 1.5); glow = pulse * 0.6; szMul = 0.85 + pulse * 0.3; }
      else if (pat === "twinkle") { const flick = sin(t * spd * 3 + p.phase * 10) * 0.5 + 0.5; const threshold = 0.6; glow = flick > threshold ? (flick - threshold) / (1 - threshold) : 0; szMul = 1 + glow * 1.2; }
      else if (pat === "ripple") { const cx = L.srcW / 2, cy = L.srcH / 2; const dist = sqrt((p.ox - cx) ** 2 + (p.oy - cy) ** 2); const maxDist = sqrt(cx * cx + cy * cy); const normDist = dist / maxDist; const ripple = (t * spd * 0.8 % 1); const rd = Math.abs(normDist - ripple); glow = Math.max(0, 1 - rd / 0.15); szMul = 1 + glow * 0.5; }
      else if (pat === "spiral") { const cx = L.srcW / 2, cy = L.srcH / 2; const angle = atan2(p.oy - cy, p.ox - cx); const normAngle = (angle + 3.14159) / 6.283; const spiral = (t * spd * 0.4 + normAngle) % 1; const band = 0.2; let d2 = Math.abs(norm - spiral); d2 = Math.min(d2, 1 - d2); glow = d2 < band ? (1 - d2 / band) : 0; szMul = 1 + glow * 0.7; }
      else if (pat === "static") { glow = 0.5; szMul = 1; }

      // 本地 → 世界
      const lx = (p.ox + p.jx - L.srcW / 2) * L.scale;
      const ly = (p.oy + p.jy - L.srcH / 2) * L.scale;
      const rx1 = lx, ry1 = ly * cosRX2, rz1 = ly * sinRX2;
      const rx2 = rx1 * cosRY2 + rz1 * sinRY2, ry2 = ry1, rz2 = -rx1 * sinRY2 + rz1 * cosRY2;
      const wx = L.cx + rx2, wy = L.cy + ry2, wz = L.cz + rz2;

      // 世界 → 屏幕
      const s = worldToScreen(wx, wy, wz, c);
      if (!s.visible) continue;
      if (s.x < -20 || s.x > W + 20 || s.y < -20 || s.y > H + 20) continue;
      const sc = c.FOV / s.depth;
      const sz = p.sz * sc * 0.35;
      if (sz < 0.15) continue;
      const alpha = Math.min(1, p.a * 0.3 + glow * 0.7);
      const drawSz = sz * szMul;
      ctx.globalAlpha = alpha * (0.08 + glow * 0.15); ctx.fillStyle = `rgb(${ecr2},${ecg2},${ecb2})`; ctx.beginPath(); ctx.arc(s.x | 0, s.y | 0, drawSz * 3, 0, 6.283); ctx.fill();
      ctx.globalAlpha = alpha; ctx.fillStyle = glow > 0.3 ? `rgb(${ecr2},${ecg2},${ecb2})` : "#fff"; ctx.beginPath(); ctx.arc(s.x | 0, s.y | 0, drawSz, 0, 6.283); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = origGCO;
}

// ---- 选中图层边框 ----
function drawSelection(c) {
  if (!selectedLayer || appMode !== "edit") return;
  const L = selectedLayer;
  const hw = L.srcW * L.scale / 2, hh = L.srcH * L.scale / 2;
  const cosR = cos(L.rotY), sinR = sin(L.rotY);
  const cosRX2 = cos(L.rotX), sinRX2 = sin(L.rotX);
  const localCorners = [{ x: -hw, y: -hh }, { x: hw, y: -hh }, { x: hw, y: hh }, { x: -hw, y: hh }];
  const projected = localCorners.map(corner => {
    let ry = corner.y * cosRX2, rz = corner.y * sinRX2;
    let rx = corner.x * cosR + rz * sinR, rz2 = -corner.x * sinR + rz * cosR;
    let wx = L.cx + rx, wy = L.cy + ry, wz = L.cz + rz2;
    const s = worldToScreen(wx, wy, wz, c);
    return s.visible ? { x: s.x, y: s.y } : null;
  });
  if (projected.every(p => p !== null)) {
    ctx.strokeStyle = "rgba(76,255,80,0.3)"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(projected[0].x, projected[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(projected[i].x, projected[i].y); ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = "rgba(76,255,80,0.8)"; ctx.lineWidth = 2; ctx.setLineDash([8, 4]); ctx.beginPath(); ctx.moveTo(projected[0].x, projected[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(projected[i].x, projected[i].y); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
    const pad = 10; ctx.strokeStyle = "rgba(76,255,80,0.5)"; ctx.lineWidth = 1.5; ctx.setLineDash([6, 3]);
    const minX = Math.min(...projected.map(p => p.x)), minY = Math.min(...projected.map(p => p.y));
    const maxX = Math.max(...projected.map(p => p.x)), maxY = Math.max(...projected.map(p => p.y));
    ctx.strokeRect(minX - pad, minY - pad, maxX - minX + pad * 2, maxY - minY + pad * 2); ctx.setLineDash([]);
    ctx.fillStyle = "rgba(76,255,80,0.9)"; ctx.font = "bold 12px Microsoft YaHei"; ctx.textAlign = "center";
    ctx.fillText("已选中", (minX + maxX) / 2, minY - pad - 6); ctx.textAlign = "start";
  }
}

// ---- 形状粒子渲染 ----
function drawShapeParticles(c) {
  if (!drawVisible) return;
  const t = logicalTime;
  const origGCO = ctx.globalCompositeOperation;
  if (cfg.additiveBlending) ctx.globalCompositeOperation = "lighter";

  for (const shape of drawShapes) {
    const path = shape.path;
    if (!path || path.length < 2) continue;
    const spd = shape.speed, pat = shape.pattern;
    const cr = parseInt(shape.color.slice(1, 3), 16), cg = parseInt(shape.color.slice(3, 5), 16), cb = parseInt(shape.color.slice(5, 7), 16);
    const total = shape.particles.length;
    const cosRX2 = cos(shape.rotX), sinRX2 = sin(shape.rotX);
    const cosRY2 = cos(shape.rotY), sinRY2 = sin(shape.rotY);

    for (let i = 0; i < total; i++) {
      const p = shape.particles[i];
      const idx = Math.floor(p.progress * (path.length - 1));
      const pt = path[Math.min(idx, path.length - 1)];
      // 本地 → 世界
      const lx = pt.x * shape.scale, ly = pt.y * shape.scale, lz = (pt.z || 0) * shape.scale;
      // 逆旋转：先 X（正角），再 Y（正角）—— 反转 finalizeShape 的 Y→X 顺序
      const rx1 = lx, ry1 = ly * cosRX2 - lz * sinRX2, rz1 = ly * sinRX2 + lz * cosRX2;
      const rx2 = rx1 * cosRY2 + rz1 * sinRY2, ry2 = ry1, rz2 = -rx1 * sinRY2 + rz1 * cosRY2;
      const s = worldToScreen(shape.cx + rx2, shape.cy + ry2, shape.cz + rz2, c);
      if (!s.visible) continue;
      if (s.x < -20 || s.x > W + 20 || s.y < -20 || s.y > H + 20) continue;
      const sc = c.FOV / s.depth;
      const sz = p.sz * sc * 0.5;
      if (sz < 0.2) continue;
      const norm = i / total;
      let glow = 0.5;
      if (pat === "flow") { const head = (t * spd * 0.5 % 1); let d = norm <= head ? head - norm : 1 - norm + head; glow = d < 0.25 ? (1 - d / 0.25) : 0; }
      else if (pat === "wave") { const wavePos = (t * spd * 0.3 % 1); const dist2 = Math.min(Math.abs(norm - wavePos), 1 - Math.abs(norm - wavePos)); glow = Math.max(0, 1 - dist2 / 0.15); }
      const alpha = Math.min(1, p.a * 0.6 + glow * 0.4);

      if (cfg.particleStyle === "dot") {
        // 经典圆点（原版效果）
        ctx.globalAlpha = alpha * 0.35; ctx.fillStyle = `rgb(${cr},${cg},${cb})`; ctx.beginPath(); ctx.arc(s.x | 0, s.y | 0, sz * 3, 0, 6.283); ctx.fill();
        ctx.globalAlpha = alpha; ctx.fillStyle = glow > 0.3 ? `rgb(${cr},${cg},${cb})` : "#fff"; ctx.beginPath(); ctx.arc(s.x | 0, s.y | 0, sz, 0, 6.283); ctx.fill();
      } else {
        // 精灵图序列帧（smoke / fire）
        const sheet = spriteSheets[cfg.particleStyle];
        if (sheet) {
          const frameIdx = Math.floor((p.progress || 0) * 15.999) % 16;
          const frameSize = 64;
          const drawSz = sz * 3;
          ctx.globalAlpha = alpha;
          ctx.drawImage(sheet, frameIdx * frameSize, 0, frameSize, frameSize,
            s.x - drawSz, s.y - drawSz, drawSz * 2, drawSz * 2);
        }
      }
    }

    // 选中标识
    if (appMode === "edit" && (selectedShapes.has(shape.id) || selectedDrawShape === shape)) {
      const screenPts = [];
      let minSX = Infinity, minSY = Infinity, maxSX = -Infinity, maxSY = -Infinity;
      for (let i = 0; i < path.length; i += 2) {
        const pt = path[i];
        const lx = pt.x * shape.scale, ly = pt.y * shape.scale, lz = (pt.z || 0) * shape.scale;
        const rx1 = lx, ry1 = ly * cosRX2 - lz * sinRX2, rz1 = ly * sinRX2 + lz * cosRX2;
        const rx2 = rx1 * cosRY2 + rz1 * sinRY2, ry2 = ry1, rz2 = -rx1 * sinRY2 + rz1 * cosRY2;
        const s = worldToScreen(shape.cx + rx2, shape.cy + ry2, shape.cz + rz2, c);
        if (!s.visible) continue;
        screenPts.push({ x: s.x, y: s.y });
        if (s.x < minSX) minSX = s.x; if (s.y < minSY) minSY = s.y; if (s.x > maxSX) maxSX = s.x; if (s.y > maxSY) maxSY = s.y;
      }
      ctx.strokeStyle = "rgba(255,152,0,0.4)"; ctx.lineWidth = 4; ctx.beginPath();
      for (let i = 0; i < screenPts.length; i++) { if (i === 0) ctx.moveTo(screenPts[i].x, screenPts[i].y); else ctx.lineTo(screenPts[i].x, screenPts[i].y); } ctx.stroke();
      ctx.strokeStyle = "rgba(255,200,50,0.9)"; ctx.lineWidth = 2; ctx.setLineDash([8, 4]); ctx.beginPath();
      for (let i = 0; i < screenPts.length; i++) { if (i === 0) ctx.moveTo(screenPts[i].x, screenPts[i].y); else ctx.lineTo(screenPts[i].x, screenPts[i].y); } ctx.stroke(); ctx.setLineDash([]);
      if (minSX < maxSX && minSY < maxSY) {
        const pad = 10; ctx.strokeStyle = "rgba(255,200,50,0.7)"; ctx.lineWidth = 1.5; ctx.setLineDash([6, 3]);
        ctx.strokeRect(minSX - pad, minSY - pad, maxSX - minSX + pad * 2, maxSY - minSY + pad * 2); ctx.setLineDash([]);
        ctx.fillStyle = "rgba(255,152,0,0.9)"; ctx.font = "bold 12px Microsoft YaHei"; ctx.textAlign = "center";
        ctx.fillText("已选中", (minSX + maxSX) / 2, minSY - pad - 6); ctx.textAlign = "start";
      }
    }

    // 发射源（纯绘制，状态已在 updatePhysics 中更新）
    for (const em of shape.emitters) {
      for (let j = em.particles.length - 1; j >= 0; j--) {
        const ep = em.particles[j];
        const eidx = Math.floor(ep.progress * (path.length - 1));
        const ept = path[Math.min(eidx, path.length - 1)];
        const elx = ept.x * shape.scale, ely = ept.y * shape.scale, elz = (ept.z || 0) * shape.scale;
        const erx1 = elx, ery1 = ely * cosRX2 - elz * sinRX2, erz1 = ely * sinRX2 + elz * cosRX2;
        const erx2 = erx1 * cosRY2 + erz1 * sinRY2, ery2 = ery1, erz2 = -erx1 * sinRY2 + erz1 * cosRY2;
        const es = worldToScreen(shape.cx + erx2, shape.cy + ery2, shape.cz + erz2, c);
        if (!es.visible) continue;
        if (es.x < -20 || es.x > W + 20 || es.y < -20 || es.y > H + 20) continue;
        const esc = c.FOV / es.depth;
        const esz = ep.sz * esc * 0.5; if (esz < 0.2) continue;
        const ecr = parseInt(em.color.slice(1, 3), 16), ecg = parseInt(em.color.slice(3, 5), 16), ecb = parseInt(em.color.slice(5, 7), 16);
        ctx.globalAlpha = ep.life * 0.2; ctx.fillStyle = `rgb(${ecr},${ecg},${ecb})`; ctx.beginPath(); ctx.arc(es.x | 0, es.y | 0, esz * 3, 0, 6.283); ctx.fill();
        ctx.globalAlpha = ep.life * 0.8; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(es.x | 0, es.y | 0, esz, 0, 6.283); ctx.fill();
      }
      if (appMode === "edit") {
        const midx = Math.floor(em.progress * (path.length - 1));
        const mpt = path[Math.min(midx, path.length - 1)];
        const mlx = mpt.x * shape.scale, mly = mpt.y * shape.scale, mlz = (mpt.z || 0) * shape.scale;
        const mrx1 = mlx, mry1 = mly * cosRX2 - mlz * sinRX2, mrz1 = mly * sinRX2 + mlz * cosRX2;
        const mrx2 = mrx1 * cosRY2 + mrz1 * sinRY2, mry2 = mry1, mrz2 = -mrx1 * sinRY2 + mrz1 * cosRY2;
        const ms = worldToScreen(shape.cx + mrx2, shape.cy + mry2, shape.cz + mrz2, c);
        if (ms.visible) {
          ctx.globalAlpha = 0.9; ctx.fillStyle = em.color; ctx.beginPath(); ctx.arc(ms.x | 0, ms.y | 0, 8, 0, 6.283); ctx.fill();
          ctx.fillStyle = "#fff"; ctx.font = "10px sans-serif"; ctx.textAlign = "center"; ctx.fillText("⚡", ms.x, ms.y + 4); ctx.textAlign = "start";
        }
      }
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = origGCO;
}

// ---- 3D 全息线框预览 ----
function drawUnifiedPreview(c) {
  if (!currentMouse3D || tempDrawPoints.length === 0) return;
  const mouse3D = currentMouse3D;

  // 全息样式
  const GLOW_COLOR = "rgba(0, 191, 255, 0.35)";
  const LINE_COLOR = "rgba(0, 191, 255, 0.85)";
  const POINT_COLOR = "rgba(0, 255, 200, 0.9)";
  const DASH_PATTERN = [6, 4];

  // 投影辅助
  function project(pt) {
    return worldToScreen(pt.x, pt.y, pt.z || 0, c);
  }
  function projectAndDraw(pts3D, close) {
    let started = false;
    for (const pt of pts3D) {
      const s = project(pt);
      if (!s.visible) { started = false; continue; }
      if (!started) { ctx.moveTo(s.x, s.y); started = true; }
      else ctx.lineTo(s.x, s.y);
    }
    if (close) ctx.closePath();
  }

  // 绘制已确认的点
  ctx.globalAlpha = 1;
  for (const pt of tempDrawPoints) {
    const s = project(pt);
    if (!s.visible) continue;
    // 发光外圈
    ctx.fillStyle = GLOW_COLOR;
    ctx.beginPath(); ctx.arc(s.x, s.y, 8, 0, 6.283); ctx.fill();
    // 内核
    ctx.fillStyle = POINT_COLOR;
    ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, 6.283); ctx.fill();
  }

  // 设置全息线框样式
  ctx.save();
  ctx.setLineDash(DASH_PATTERN);
  ctx.lineWidth = 1.5;

  if (drawTool === "line") {
    // 直线：起点 → 鼠标
    const pts = sampleLine3D(tempDrawPoints[0], mouse3D, 2);
    // 发光层
    ctx.strokeStyle = GLOW_COLOR; ctx.lineWidth = 5; ctx.globalAlpha = 0.4;
    ctx.beginPath(); projectAndDraw(pts, false); ctx.stroke();
    // 主线
    ctx.strokeStyle = LINE_COLOR; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.85;
    ctx.beginPath(); projectAndDraw(pts, false); ctx.stroke();

  } else if (drawTool === "circle") {
    // 圆形：3D 空间采样
    const center = tempDrawPoints[0];
    const r3D = dist3D(center, mouse3D);
    const pts = sampleCircle3D(center, r3D, 64);
    // 发光层
    ctx.strokeStyle = GLOW_COLOR; ctx.lineWidth = 5; ctx.globalAlpha = 0.35;
    ctx.beginPath(); projectAndDraw(pts, true); ctx.stroke();
    // 主线
    ctx.strokeStyle = LINE_COLOR; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.85;
    ctx.beginPath(); projectAndDraw(pts, true); ctx.stroke();
    // 半径辅助线
    ctx.setLineDash([3, 6]); ctx.strokeStyle = "rgba(0,191,255,0.4)"; ctx.lineWidth = 1;
    ctx.beginPath();
    const cs = project(center), ms = project(mouse3D);
    if (cs.visible && ms.visible) { ctx.moveTo(cs.x, cs.y); ctx.lineTo(ms.x, ms.y); }
    ctx.stroke();

  } else if (drawTool === "ellipse") {
    // 椭圆：3D 空间采样
    const center = tempDrawPoints[0];
    const dx = mouse3D.x - center.x, dy = mouse3D.y - center.y, dz = (mouse3D.z || 0) - (center.z || 0);
    const cosRX = cos(cam.rx), sinRX = sin(cam.rx);
    const cosRY = cos(cam.ry), sinRY = sin(cam.ry);
    const localX = dx * cosRY - dz * sinRY;
    const localY = dx * sinRX * sinRY + dy * cosRX + dz * sinRX * cosRY;
    const rx3D = abs(localX), ry3D = abs(localY);
    const pts = sampleEllipse3D(center, rx3D, ry3D, 64);
    // 发光层
    ctx.strokeStyle = GLOW_COLOR; ctx.lineWidth = 5; ctx.globalAlpha = 0.35;
    ctx.beginPath(); projectAndDraw(pts, true); ctx.stroke();
    // 主线
    ctx.strokeStyle = LINE_COLOR; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.85;
    ctx.beginPath(); projectAndDraw(pts, true); ctx.stroke();

  } else if (drawTool === "rect") {
    // 矩形：3D 空间采样（中心 + 半宽半高）
    const p0 = tempDrawPoints[0], p1 = mouse3D;
    const cx = (p0.x + p1.x) / 2, cy = (p0.y + p1.y) / 2, cz = ((p0.z || 0) + (p1.z || 0)) / 2;
    const hw = abs(p1.x - p0.x) / 2, hh = abs(p1.y - p0.y) / 2;
    const pts = sampleRect3D({ x: cx, y: cy, z: cz }, hw, hh, 64);
    // 发光层
    ctx.strokeStyle = GLOW_COLOR; ctx.lineWidth = 5; ctx.globalAlpha = 0.35;
    ctx.beginPath(); projectAndDraw(pts, true); ctx.stroke();
    // 主线
    ctx.strokeStyle = LINE_COLOR; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.85;
    ctx.beginPath(); projectAndDraw(pts, true); ctx.stroke();

  } else if (drawTool === "star") {
    // 五角星：3D 空间采样
    const center = tempDrawPoints[0];
    const r3D = dist3D(center, mouse3D);
    const pts = sampleStar3D(center, r3D, 64);
    // 发光层
    ctx.strokeStyle = GLOW_COLOR; ctx.lineWidth = 5; ctx.globalAlpha = 0.35;
    ctx.beginPath(); projectAndDraw(pts, true); ctx.stroke();
    // 主线
    ctx.strokeStyle = LINE_COLOR; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.85;
    ctx.beginPath(); projectAndDraw(pts, true); ctx.stroke();

  } else {
    // polyline / curve / freehand：连接已有点 + 虚线到鼠标
    if (tempDrawPoints.length > 1) {
      const pts = sampleCurve3D(tempDrawPoints, Math.max(32, tempDrawPoints.length * 8));
      // 发光层
      ctx.strokeStyle = GLOW_COLOR; ctx.lineWidth = 5; ctx.globalAlpha = 0.35;
      ctx.beginPath(); projectAndDraw(pts, false); ctx.stroke();
      // 主线
      ctx.strokeStyle = LINE_COLOR; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.85;
      ctx.beginPath(); projectAndDraw(pts, false); ctx.stroke();
    }
    // 最后一点到鼠标的虚线
    const lastPt = tempDrawPoints[tempDrawPoints.length - 1];
    const lastS = project(lastPt), mouseS = project(mouse3D);
    if (lastS.visible && mouseS.visible) {
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = "rgba(255,100,100,0.6)"; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.8;
      ctx.beginPath(); ctx.moveTo(lastS.x, lastS.y); ctx.lineTo(mouseS.x, mouseS.y); ctx.stroke();
      // 鼠标位置标记
      ctx.fillStyle = "rgba(255,100,100,0.8)"; ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.arc(mouseS.x, mouseS.y, 4, 0, 6.283); ctx.fill();
    }
  }

  ctx.restore();
  ctx.globalAlpha = 1;
}

// ---- 3D 全息虚拟光标 ----
function draw3DVirtualCursor(c) {
  const m = currentMouse3D;
  const s = worldToScreen(m.x, m.y, m.z || 0, c);
  if (!s.visible) return;

  const sc = c.FOV / s.depth;
  const sx = s.x, sy = s.y;
  const baseRadius = 8 * sc;
  const isSnapped = AppState.state.isSnapped;
  const color = isSnapped ? "rgba(0, 255, 100, 0.9)" : "rgba(0, 229, 255, 0.85)";

  ctx.save();

  // 外围虚线圆环
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 2]);
  ctx.beginPath();
  ctx.arc(sx, sy, baseRadius, 0, 6.283);
  ctx.stroke();
  ctx.setLineDash([]);

  // 中心发光微粒
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(sx, sy, 2 * sc, 0, 6.283);
  ctx.fill();

  // 磁吸方框
  if (isSnapped) {
    ctx.strokeStyle = "rgba(0, 255, 100, 0.9)";
    ctx.lineWidth = 2;
    ctx.strokeRect(sx - 4, sy - 4, 8, 8);
  }

  // 十字准星刻度线
  const tickLen = 4 * sc;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(sx - baseRadius - tickLen, sy);
  ctx.lineTo(sx - baseRadius, sy);
  ctx.moveTo(sx + baseRadius, sy);
  ctx.lineTo(sx + baseRadius + tickLen, sy);
  ctx.moveTo(sx, sy - baseRadius - tickLen);
  ctx.lineTo(sx, sy - baseRadius);
  ctx.moveTo(sx, sy + baseRadius);
  ctx.lineTo(sx, sy + baseRadius + tickLen);
  ctx.stroke();

  // 深度垂线（指向虚拟地面 y=150）
  const groundY = 150;
  const gpx = m.x - c.camX;
  const gpz = (m.z || 0) - c.camZ;
  const gpy = groundY - c.camY;
  const gx1 = gpx * c.cosRY + gpz * c.sinRY;
  const gz1 = -gpx * c.sinRY + gpz * c.cosRY;
  const gy1 = gpy * c.cosRX - gz1 * c.sinRX;
  const gz2 = gpy * c.sinRX + gz1 * c.cosRX;
  if (gz2 > 1) {
    const gsc = c.FOV / gz2;
    const gsy = c.halfH + gy1 * gsc;
    ctx.strokeStyle = isSnapped ? "rgba(0, 255, 100, 0.25)" : "rgba(0, 229, 255, 0.25)";
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx, gsy);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
}
