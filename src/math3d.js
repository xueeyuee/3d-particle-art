// ========== 3D 数学、图形采样、粒子管理 ==========
import { FOV, drawingDistance, shapeNames } from './config.js';
import {
  sin, cos, sqrt, abs, atan2,
  cfg, cam, camTarget, camDist, W, H, canvas,
  PARTS_STRIDE, partsCount, partsFA, setPartsCount, setPartsFA,
  drawShapes, selectedShapes, tempDrawPoints, setTempDrawPoints, setCurrentMouse3D,
  drawTool, drawColor, drawDensity, drawSize, drawSpeed, drawPattern,
  nextShapeId, setNextShapeId, setDragShape, setDragOffX, setDragOffY,
  setSelectedDrawShape, setSelectedLayer
} from './state.js';

// ---- 摄像机 ----
export function updateCamFromOrbit() {
  cam.rx = Math.max(-1.48, Math.min(1.48, cam.rx));
  const crx = cos(cam.rx), srx = sin(cam.rx);
  const cry = cos(cam.ry), sry = sin(cam.ry);
  // 与 updatePhysics 保持一致：cam.x = target.x + dist * sin(ry) * cos(rx)
  cam.x = camTarget.x - sry * crx * camDist;
  cam.y = camTarget.y + srx * camDist;
  cam.z = camTarget.z - cry * crx * camDist;
}

// ---- 3D 投影 ----
export function proj(x, y, z) {
  const s = FOV / (z > 1 ? z : 1);
  return { x: W / 2 + x * s, y: H / 2 + y * s, s, z };
}

/**
 * 每帧渲染开始时调用一次，计算相机的三角函数常量及视口半宽半高
 * 返回的 ctx 对象在整个帧渲染期间保持不变，避免重复计算三角函数
 */
export function getCameraRenderContext(camObj, fov, w, h) {
  const rx = camObj.rx;
  const ry = camObj.ry;
  return {
    camX: camObj.x,
    camY: camObj.y,
    camZ: camObj.z,
    cosRX: Math.cos(-rx),
    sinRX: Math.sin(-rx),
    cosRY: Math.cos(-ry),
    sinRY: Math.sin(-ry),
    FOV: fov,
    halfW: w / 2,
    halfH: h / 2
  };
}

/**
 * 纯投影函数：将 3D 世界坐标转换为 2D 屏幕坐标
 * @param {number} wx - 世界 X
 * @param {number} wy - 世界 Y
 * @param {number} wz - 世界 Z
 * @param {Object} c  - getCameraRenderContext 返回的常量对象
 * @returns {{ x: number, y: number, depth: number, visible: boolean }}
 */
export function worldToScreen(wx, wy, wz, c) {
  const px = wx - c.camX;
  const py = wy - c.camY;
  const pz = wz - c.camZ;

  // 绕 Y 轴旋转
  const x1 = px * c.cosRY + pz * c.sinRY;
  const z1 = -px * c.sinRY + pz * c.cosRY;

  // 绕 X 轴旋转
  const y1 = py * c.cosRX - z1 * c.sinRX;
  const z2 = py * c.sinRX + z1 * c.cosRX;

  if (z2 <= 1) return { x: 0, y: 0, depth: z2, visible: false };

  const sc = c.FOV / z2;
  return { x: c.halfW + x1 * sc, y: c.halfH + y1 * sc, depth: z2, visible: true };
}

/**
 * 3D 吸附：检测鼠标是否靠近已有 3D 点，若有则返回吸附后的坐标
 * @param {number} mx - 鼠标屏幕 X
 * @param {number} my - 鼠标屏幕 Y
 * @param {Array} shapes - 已完成的图形列表
 * @param {Array} tempPoints - 当前正在绘制的临时点
 * @returns {{ coords: {x,y,z}, isSnapped: boolean }}
 */
export function getSnappedMouse3D(mx, my, shapes, tempPoints) {
  const rawMouse3D = screenToWorld(mx, my);
  const c = getCameraRenderContext(cam, FOV, W, H);
  let snappedPt = null;
  let minDist2D = 15;

  // 1. 优先吸附到当前正在绘制的临时点
  if (tempPoints && tempPoints.length > 0) {
    for (const pt of tempPoints) {
      const sPos = worldToScreen(pt.x, pt.y, pt.z || 0, c);
      if (!sPos.visible) continue;
      const dist = Math.hypot(sPos.x - mx, sPos.y - my);
      if (dist < minDist2D) {
        minDist2D = dist;
        snappedPt = { x: pt.x, y: pt.y, z: pt.z || 0 };
      }
    }
  }

  // 2. 其次吸附到已绘制完成图形的中心点
  if (!snappedPt && shapes && shapes.length > 0) {
    for (const s of shapes) {
      const sPos = worldToScreen(s.cx, s.cy, s.cz, c);
      if (!sPos.visible) continue;
      const dist = Math.hypot(sPos.x - mx, sPos.y - my);
      if (dist < minDist2D) {
        minDist2D = dist;
        snappedPt = { x: s.cx, y: s.cy, z: s.cz };
      }
    }
  }

  return snappedPt
    ? { coords: snappedPt, isSnapped: true }
    : { coords: rawMouse3D, isSnapped: false };
}

export function getCanvasMousePos(e) {
  const rect = canvas.getBoundingClientRect();
  const cssX = e.clientX - rect.left;
  const cssY = e.clientY - rect.top;
  return { x: (cssX / rect.width) * W, y: (cssY / rect.height) * H };
}

export function screenToWorld(mx, my) {
  const rx = cam.rx, ry = cam.ry;
  const cosRX = cos(rx), sinRX = sin(rx);
  const cosRY = cos(ry), sinRY = sin(ry);
  const z2 = drawingDistance;
  const x1 = (mx - W / 2) * z2 / FOV;
  const y1 = (my - H / 2) * z2 / FOV;
  const wy = y1 * cosRX - z2 * sinRX;
  const z1 = y1 * sinRX + z2 * cosRX;
  const wx = x1 * cosRY + z1 * sinRY;
  const wz = -x1 * sinRY + z1 * cosRY;
  return { x: cam.x + wx, y: cam.y + wy, z: cam.z + wz };
}

export function dist3D(a, b) {
  return sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + ((a.z || 0) - (b.z || 0)) ** 2);
}

export function isTwoPointTool(tool) {
  return ["line", "circle", "rect", "ellipse", "star"].includes(tool);
}

export function findShapeAtScreen(mx, my) {
  const ctx = getCameraRenderContext(cam, FOV, W, H);
  for (let i = drawShapes.length - 1; i >= 0; i--) {
    const s = drawShapes[i];
    const p = worldToScreen(s.cx, s.cy, s.cz, ctx);
    if (!p.visible) continue;
    const sc = FOV / p.depth;
    if (abs(mx - p.x) < 80 * sc && abs(my - p.y) < 80 * sc) return s;
  }
  return null;
}

// ---- 3D 采样 ----
export function sampleLine3D(p1, p2, n) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push({
      x: p1.x + (p2.x - p1.x) * t,
      y: p1.y + (p2.y - p1.y) * t,
      z: (p1.z || 0) + ((p2.z || 0) - (p1.z || 0)) * t
    });
  }
  return pts;
}

export function sampleCircle3D(center3D, radius, n) {
  const pts = [];
  const cosRX = cos(cam.rx), sinRX = sin(cam.rx);
  const cosRY = cos(cam.ry), sinRY = sin(cam.ry);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 6.283;
    const lx = cos(a) * radius, ly = sin(a) * radius;
    const wx = lx * cosRY + (ly * sinRX) * sinRY;
    const wy = ly * cosRX;
    const wz = -lx * sinRY + (ly * sinRX) * cosRY;
    pts.push({ x: center3D.x + wx, y: center3D.y + wy, z: center3D.z + wz });
  }
  return pts;
}

export function sampleEllipse3D(center3D, rx, ry, n) {
  const pts = [];
  const cosRX = cos(cam.rx), sinRX = sin(cam.rx);
  const cosRY = cos(cam.ry), sinRY = sin(cam.ry);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 6.283;
    const lx = cos(a) * rx, ly = sin(a) * ry;
    const wx = lx * cosRY + (ly * sinRX) * sinRY;
    const wy = ly * cosRX;
    const wz = -lx * sinRY + (ly * sinRX) * cosRY;
    pts.push({ x: center3D.x + wx, y: center3D.y + wy, z: center3D.z + wz });
  }
  return pts;
}

export function sampleRect3D(center3D, hw, hh, n = 64) {
  const pts = [];
  const rx = cam.rx, ry = cam.ry;
  const cosRX = Math.cos(rx), sinRX = Math.sin(rx);
  const cosRY = Math.cos(ry), sinRY = Math.sin(ry);
  const segmentPoints = Math.floor(n / 4);

  function rotateToWorld(lx, ly) {
    const wx = lx * cosRY + (ly * sinRX) * sinRY;
    const wy = ly * cosRX;
    const wz = -lx * sinRY + (ly * sinRX) * cosRY;
    return { x: center3D.x + wx, y: center3D.y + wy, z: center3D.z + wz };
  }

  for (let i = 0; i < segmentPoints; i++) pts.push(rotateToWorld(-hw + 2 * hw * (i / segmentPoints), -hh));
  for (let i = 0; i < segmentPoints; i++) pts.push(rotateToWorld(hw, -hh + 2 * hh * (i / segmentPoints)));
  for (let i = 0; i < segmentPoints; i++) pts.push(rotateToWorld(hw - 2 * hw * (i / segmentPoints), hh));
  for (let i = 0; i <= segmentPoints; i++) pts.push(rotateToWorld(-hw, hh - 2 * hh * (i / segmentPoints)));
  return pts;
}

export function sampleStar3D(center3D, radius, n) {
  const spikes = 5, total = spikes * 2;
  const cosRX = cos(cam.rx), sinRX = sin(cam.rx);
  const cosRY = cos(cam.ry), sinRY = sin(cam.ry);
  const corners = [];
  for (let i = 0; i <= total; i++) {
    const a = (i / total) * 6.283 - 1.5708;
    const rad = i % 2 === 0 ? radius : radius * 0.4;
    const lx = cos(a) * rad, ly = sin(a) * rad;
    const wx = lx * cosRY + (ly * sinRX) * sinRY;
    const wy = ly * cosRX;
    const wz = -lx * sinRY + (ly * sinRX) * cosRY;
    corners.push({ x: center3D.x + wx, y: center3D.y + wy, z: center3D.z + wz });
  }
  return samplePolyline(corners, n);
}

export function sampleCurve3D(pts, n) {
  if (pts.length < 2) return pts.slice();
  if (pts.length < 3) return sampleLine3D(pts[0], pts[pts.length - 1], n);
  const result = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const idx = Math.floor(t * (pts.length - 1));
    const frac = t * (pts.length - 1) - idx;
    const p0 = pts[Math.max(0, idx - 1)], p1 = pts[idx];
    const p2 = pts[Math.min(pts.length - 1, idx + 1)], p3 = pts[Math.min(pts.length - 1, idx + 2)];
    const tt = frac, tt2 = tt * tt, tt3 = tt2 * tt;
    result.push({
      x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * tt + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * tt2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * tt3),
      y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * tt + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * tt2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * tt3),
      z: 0.5 * ((2 * (p1.z || 0)) + (-(p0.z || 0) + (p2.z || 0)) * tt + (2 * (p0.z || 0) - 5 * (p1.z || 0) + 4 * (p2.z || 0) - (p3.z || 0)) * tt2 + (-(p0.z || 0) + 3 * (p1.z || 0) - 3 * (p2.z || 0) + (p3.z || 0)) * tt3)
    });
  }
  return result;
}

export function samplePolyline(rawPts, n) {
  if (rawPts.length < 2) return rawPts.slice();
  const segLens = [];
  let totalLen = 0;
  for (let i = 1; i < rawPts.length; i++) {
    const dx = rawPts[i].x - rawPts[i - 1].x;
    const dy = rawPts[i].y - rawPts[i - 1].y;
    const dz = (rawPts[i].z || 0) - (rawPts[i - 1].z || 0);
    const len = sqrt(dx * dx + dy * dy + dz * dz);
    segLens.push(len);
    totalLen += len;
  }
  if (totalLen === 0) return [rawPts[0]];
  const result = [];
  for (let i = 0; i <= n; i++) {
    let target = (i / n) * totalLen, acc = 0;
    for (let s = 0; s < segLens.length; s++) {
      if (acc + segLens[s] >= target) {
        const t = (target - acc) / segLens[s];
        result.push({
          x: rawPts[s].x + (rawPts[s + 1].x - rawPts[s].x) * t,
          y: rawPts[s].y + (rawPts[s + 1].y - rawPts[s].y) * t,
          z: (rawPts[s].z || 0) + ((rawPts[s + 1].z || 0) - (rawPts[s].z || 0)) * t
        });
        break;
      }
      acc += segLens[s];
    }
  }
  return result;
}

export function buildShapePath(shape) {
  const n = drawDensity;
  if (shape.type === "freehand" || shape.type === "curve") return sampleCurve3D(shape.rawPoints3D, n);
  if (shape.type === "line") return sampleLine3D(shape.rawPoints3D[0], shape.rawPoints3D[1], n);
  if (shape.type === "circle") return sampleCircle3D(shape.center3D, shape.radius3D, n);
  if (shape.type === "rect") return sampleRect3D(shape.rawPoints3D[0], shape.rawPoints3D[1], n);
  if (shape.type === "ellipse") return sampleEllipse3D(shape.center3D, shape.rx3D, shape.ry3D, n);
  if (shape.type === "star") return sampleStar3D(shape.center3D, shape.radius3D, n);
  if (shape.type === "polyline") return samplePolyline(shape.rawPoints3D, n);
  return [];
}

// ---- 形状提交 ----
export function commitCurrentShape(refreshShapeList) {
  if (tempDrawPoints.length < 2) { setTempDrawPoints([]); setCurrentMouse3D(null); return; }
  const type = drawTool;
  let rawPoints3D = [], center3D = null, radius3D = 0, rx3D = 0, ry3D = 0;

  if (type === "line") {
    rawPoints3D = [tempDrawPoints[0], tempDrawPoints[1]];
  } else if (type === "circle") {
    center3D = tempDrawPoints[0];
    radius3D = dist3D(center3D, tempDrawPoints[1]);
  } else if (type === "rect") {
    rawPoints3D = [tempDrawPoints[0], tempDrawPoints[1]];
  } else if (type === "ellipse") {
    center3D = tempDrawPoints[0];
    const edge = tempDrawPoints[1];
    const cosRX = cos(cam.rx), sinRX = sin(cam.rx);
    const cosRY = cos(cam.ry), sinRY = sin(cam.ry);
    const dx = edge.x - center3D.x, dy = edge.y - center3D.y, dz = (edge.z || 0) - (center3D.z || 0);
    const localX = dx * cosRY - dz * sinRY;
    const localY = dx * sinRX * sinRY + dy * cosRX + dz * sinRX * cosRY;
    rx3D = abs(localX); ry3D = abs(localY);
  } else if (type === "star") {
    center3D = tempDrawPoints[0];
    radius3D = dist3D(center3D, tempDrawPoints[1]);
  } else {
    rawPoints3D = tempDrawPoints.slice();
  }

  const shape = {
    id: nextShapeId, type, rawPoints3D, center3D, radius3D, rx3D, ry3D,
    path: [], cx: 0, cy: 0, cz: 0,
    rotX: cam.rx, rotY: cam.ry, scale: 1,
    color: drawColor, density: drawDensity, speed: drawSpeed, pattern: drawPattern,
    particles: [], groupId: null, emitters: []
  };
  // increment nextShapeId via direct mutation (imported binding)
  setNextShapeId(nextShapeId + 1);
  finalizeShape(shape, refreshShapeList);
  setTempDrawPoints([]);
  setCurrentMouse3D(null);
}

export function finalizeShape(shape, refreshShapeList) {
  const path3D = buildShapePath(shape);
  let cx = 0, cy = 0, cz = 0;
  for (const pt of path3D) { cx += pt.x; cy += pt.y; cz += (pt.z || 0); }
  cx /= path3D.length; cy /= path3D.length; cz /= path3D.length;
  shape.cx = cx; shape.cy = cy; shape.cz = cz;

  const cosRX = cos(-cam.rx), sinRX = sin(-cam.rx);
  const cosRY = cos(-cam.ry), sinRY = sin(-cam.ry);
  shape.path = path3D.map(pt => {
    const dx = pt.x - cx, dy = pt.y - cy, dz = (pt.z || 0) - cz;
    const x1 = dx * cosRY + dz * sinRY;
    const z1 = -dx * sinRY + dz * cosRY;
    const y1 = dy * cosRX - z1 * sinRX;
    const z2 = dy * sinRX + z1 * cosRX;
    return { x: x1, y: y1, z: z2 };
  });

  const cnt = Math.max(8, Math.floor(shape.path.length / 3));
  for (let i = 0; i < cnt; i++) {
    shape.particles.push({
      progress: i / cnt,
      sz: (1.6 + Math.random() * 1.4) * drawSize,
      a: 0.8 + Math.random() * 0.2,
      phase: Math.random() * 6.283
    });
  }
  drawShapes.push(shape);
  if (refreshShapeList) refreshShapeList();
}

// ---- 粒子管理 ----
// ---- Float32Array 粒子操作 ----
export function initP() {
  const n = cfg.count;
  setPartsCount(n);
  const fa = new Float32Array(n * PARTS_STRIDE);
  const ws = cfg.worldSize;
  for (let i = 0; i < n; i++) {
    const o = i * PARTS_STRIDE;
    fa[o]     = (Math.random() - 0.5) * ws;  // x
    fa[o + 1] = (Math.random() - 0.5) * ws;  // y
    fa[o + 2] = Math.random() * ws;           // z
    fa[o + 3] = (Math.random() - 0.5) * 0.3; // vx
    fa[o + 4] = (Math.random() - 0.5) * 0.3; // vy
    fa[o + 5] = (Math.random() - 0.5) * 0.3; // vz
    fa[o + 6] = 0.3 + Math.random() * 0.7;   // a
    fa[o + 7] = 0.5 + Math.random() * cfg.size; // sz
  }
  setPartsFA(fa);
}

export function recycleFA(fa, i) {
  const o = i * PARTS_STRIDE;
  const r = cfg.range;
  const angle = Math.random() * 6.283;
  const elev = (Math.random() - 0.5) * 2;
  const dist = r * (0.5 + Math.random() * 0.5);
  fa[o]     = cam.x + cos(angle) * dist * cos(elev);
  fa[o + 1] = cam.y + sin(elev) * dist * 0.5;
  fa[o + 2] = cam.z + sin(angle) * dist * cos(elev);
  fa[o + 3] = (Math.random() - 0.5) * 0.3;
  fa[o + 4] = (Math.random() - 0.5) * 0.3;
  fa[o + 5] = (Math.random() - 0.5) * 0.3;
  fa[o + 6] = 0.3 + Math.random() * 0.7;
}

// 可复用的临时对象，避免 GC
export const _tmpP = { x:0, y:0, z:0, vx:0, vy:0, vz:0, a:0, sz:0 };

export function moveDir(p) {
  const s = cfg.speed, d = cfg.direction;
  if (d === "forward") { p.vz = -0.3 * s; p.vx *= 0.98; p.vy *= 0.98; }
  else if (d === "upward") { p.vy = -0.2 * s; p.vx *= 0.98; p.vz *= 0.98; }
  else if (d === "vortex") { const a = atan2(p.x, p.z) + 0.003 * s; const dist = sqrt(p.x * p.x + p.z * p.z); p.x = sin(a) * dist; p.z = cos(a) * dist; }
  else if (d === "orbit") { const a = atan2(p.x, p.z) + 0.005 * s; const dist = sqrt(p.x * p.x + p.z * p.z); p.x = sin(a) * dist; p.z = cos(a) * dist; p.vy += sin(a * 3) * 0.01 * s; }
  else if (d === "bounce") { const r = cfg.range; p.vx += (Math.random() - 0.5) * 0.02 * s; p.vy += (Math.random() - 0.5) * 0.02 * s; p.vz += (Math.random() - 0.5) * 0.02 * s; if (p.x < -r || p.x > r) { p.vx *= -0.8; p.x = Math.max(-r, Math.min(r, p.x)); } if (p.y < -r || p.y > r) { p.vy *= -0.8; p.y = Math.max(-r, Math.min(r, p.y)); } if (p.z < 1 || p.z > r * 2) { p.vz *= -0.8; p.z = Math.max(1, Math.min(r * 2, p.z)); } }
  else if (d === "attract") { const str = 0.0005 * s; p.vx -= p.x * str; p.vy -= p.y * str; p.vz -= p.z * str * 0.5; p.vx += (Math.random() - 0.5) * 0.01 * s; p.vy += (Math.random() - 0.5) * 0.01 * s; p.vz += (Math.random() - 0.5) * 0.01 * s; }
  else if (d === "scatter") { const str = 0.0003 * s; p.vx += p.x * str; p.vy += p.y * str; p.vz += p.z * str * 0.3; }
  else if (d === "wave") { const t = performance.now() * 0.001; p.vy += sin(p.x * 0.01 + t * s) * 0.005 * s; p.vx += (Math.random() - 0.5) * 0.008 * s; p.vz += (Math.random() - 0.5) * 0.008 * s; }
  else if (d === "gravity") { p.vy += 0.005 * s; p.vx += (Math.random() - 0.5) * 0.005 * s; p.vz += (Math.random() - 0.5) * 0.005 * s; }
  else { p.vx += (Math.random() - 0.5) * 0.015 * s; p.vy += (Math.random() - 0.5) * 0.015 * s; p.vz += (Math.random() - 0.5) * 0.015 * s; }
}

// ========== 轻量级 3D 噪声 ==========
// 基于哈希的梯度噪声，无外部依赖，无垃圾对象产生
const _perm = new Uint8Array(512);
(function initPerm() {
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    const t = p[i]; p[i] = p[j]; p[j] = t;
  }
  for (let i = 0; i < 512; i++) _perm[i] = p[i & 255];
})();

function _fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
function _lerp(a, b, t) { return a + t * (b - a); }
function _grad3(hash, x, y, z) {
  const h = hash & 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : (h === 12 || h === 14 ? x : z);
  return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
}

/**
 * 3D Perlin 噪声，返回 -1.0 ~ 1.0
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @returns {number}
 */
export function noise3D(x, y, z) {
  const X = Math.floor(x) & 255;
  const Y = Math.floor(y) & 255;
  const Z = Math.floor(z) & 255;
  x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
  const u = _fade(x), v = _fade(y), w = _fade(z);
  const p = _perm;
  const A = p[X] + Y, AA = p[A] + Z, AB = p[A + 1] + Z;
  const B = p[X + 1] + Y, BA = p[B] + Z, BB = p[B + 1] + Z;
  return _lerp(
    _lerp(
      _lerp(_grad3(p[AA], x, y, z), _grad3(p[BA], x - 1, y, z), u),
      _lerp(_grad3(p[AB], x, y - 1, z), _grad3(p[BB], x - 1, y - 1, z), u),
      v
    ),
    _lerp(
      _lerp(_grad3(p[AA + 1], x, y, z - 1), _grad3(p[BA + 1], x - 1, y, z - 1), u),
      _lerp(_grad3(p[AB + 1], x, y - 1, z - 1), _grad3(p[BB + 1], x - 1, y - 1, z - 1), u),
      v
    ),
    w
  ) * 1.414; // 归一化到约 -1~1
}
