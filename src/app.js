// ========== 主入口 ==========
import { CAM_SPD } from './config.js';
import {
  cos, sin, atan2, sqrt, $,
  cam, camTarget, camDist, setCamDist, keys,
  appMode, cfg, W, H, PARTS_STRIDE, partsCount, partsFA,
  frameCount, lastFpsTime, currentFps, firstFrame,
  setFrameCount, setLastFpsTime, setCurrentFps, setFirstFrame,
  lastTimestamp, setLastTimestamp,
  logicalTime, setLogicalTime,
  initCanvas, initDrawCanvas, resize, resizeDraw, updateColor,
  edgeLayers, drawShapes, orbitDrag,
  AppState, emit
} from './state.js';
import { updateCamFromOrbit, initP, moveDir, recycleFA, noise3D, _tmpP } from './math3d.js';
import { render } from './renderer.js';
import { initInput } from './input.js';
import { initUI } from './ui.js';

// ---- 全局错误捕获 ----
window.onerror = function (msg, url, line, col, err) {
  document.title = "ERROR: " + msg + " (line " + line + ")";
  console.error(msg, url, line, col, err);
};
window.addEventListener("unhandledrejection", e => {
  document.title = "PROMISE ERROR: " + e.reason;
  console.error(e.reason);
});

// ---- 初始化 ----
initCanvas();
initDrawCanvas();
updateColor("#ffffff");

// 初始化 AppState 相机轨道参数
const S = AppState.state;
S.target.x = camTarget.x; S.target.y = camTarget.y; S.target.z = camTarget.z;
S.camDist = camDist; S.targetCamDist = camDist;
S.targetRx = cam.rx; S.targetRy = cam.ry;

updateCamFromOrbit();
initP();
initUI();
initInput();

// 触发初始 UI 状态
emit("shapeList");
emit("cameraInfo");
emit("appMode", "demo");
emit("drawVisibility", { appMode: "demo", drawEnabled: false });
emit("edgeLayerCount", 0);
emit("cfgCount", cfg.count);
emit("cfgSpeed", cfg.speed);
emit("cfgSize", cfg.size);
emit("cfgRange", cfg.range);
emit("cfgTrail", cfg.trail);
emit("drawDensity", 50);
emit("drawSpeed", 1);
emit("drawSize", 1);
emit("emitCount", 10);
emit("emitSpeed", 1);

// ---- 物理与逻辑状态更新（与渲染完全解耦） ----
function updatePhysics(dt) {
  const isDemo = appMode === "demo";
  if (isDemo) {
    S.logicalTime += dt;
    setLogicalTime(S.logicalTime);
  }

  // 1. 相机阻尼跟随 + 球坐标还原
  cam.ry += (S.targetRy - cam.ry) * 0.15;
  cam.rx += (S.targetRx - cam.rx) * 0.15;
  S.camDist += (S.targetCamDist - S.camDist) * 0.15;
  cam.x = S.target.x - sin(cam.ry) * cos(cam.rx) * S.camDist;
  cam.y = S.target.y + S.camDist * sin(cam.rx);
  cam.z = S.target.z - cos(cam.ry) * cos(cam.rx) * S.camDist;

  // 同步全局变量，防止 updateCamFromOrbit 数据冲突
  setCamDist(S.camDist);
  camTarget.x = S.target.x;
  camTarget.y = S.target.y;
  camTarget.z = S.target.z;
  // 同步旧 camTarget/camDist（兼容其他模块）
  camTarget.x = S.target.x; camTarget.y = S.target.y; camTarget.z = S.target.z;

  // 2. WASD 移动（平移 target，乘以 dt）
  const cp = cos(cam.rx), sp = sin(cam.rx);
  const cy = cos(cam.ry), sy = sin(cam.ry);
  const fwd = { x: cp * sy, y: -sp, z: cp * cy };
  const rgt = { x: cy, y: 0, z: -sy };
  const up = { x: sp * sy, y: cp, z: sp * cy };
  const camSpd = CAM_SPD * dt * 60;
  let moved = false;

  // 只有在非中键旋转视角时，才允许键盘平移相机
  if (!orbitDrag) {
    if (keys["w"]) { S.target.x += fwd.x * camSpd; S.target.y += fwd.y * camSpd; S.target.z += fwd.z * camSpd; moved = true; }
    if (keys["s"]) { S.target.x -= fwd.x * camSpd; S.target.y -= fwd.y * camSpd; S.target.z -= fwd.z * camSpd; moved = true; }
    if (keys["a"]) { S.target.x -= rgt.x * camSpd; S.target.z -= rgt.z * camSpd; moved = true; }
    if (keys["d"]) { S.target.x += rgt.x * camSpd; S.target.z += rgt.z * camSpd; moved = true; }
    if (keys[" "]) { S.target.x -= up.x * camSpd; S.target.y -= up.y * camSpd; S.target.z -= up.z * camSpd; moved = true; }
    if (keys["shift"]) { S.target.x += up.x * camSpd; S.target.y += up.y * camSpd; S.target.z += up.z * camSpd; moved = true; }
  }
  if (moved) emit("cameraInfo");

  // 3. 星空背景粒子（Float32Array）
  if (cfg.bgP && isDemo) {
    const fa = partsFA;
    const spd = cfg.speed;
    const rangeSq4 = cfg.range * cfg.range * 4;
    for (let i = 0; i < partsCount; i++) {
      const o = i * PARTS_STRIDE;
      // 填充临时对象供 moveDir 使用
      _tmpP.x = fa[o]; _tmpP.y = fa[o+1]; _tmpP.z = fa[o+2];
      _tmpP.vx = fa[o+3]; _tmpP.vy = fa[o+4]; _tmpP.vz = fa[o+5];
      moveDir(_tmpP);
      // 湍流噪声
      if (cfg.turbulence > 0) {
        const nx = noise3D(fa[o] * 0.002, fa[o+1] * 0.002, logicalTime * 0.5);
        const ny = noise3D(fa[o+1] * 0.002, fa[o+2] * 0.002, logicalTime * 0.5);
        const nz = noise3D(fa[o+2] * 0.002, fa[o] * 0.002, logicalTime * 0.5);
        _tmpP.vx += nx * cfg.turbulence * 0.01;
        _tmpP.vy += ny * cfg.turbulence * 0.01;
        _tmpP.vz += nz * cfg.turbulence * 0.01;
      }
      fa[o]   += _tmpP.vx * spd * dt * 60;
      fa[o+1] += _tmpP.vy * spd * dt * 60;
      fa[o+2] += _tmpP.vz * spd * dt * 60;
      fa[o+3] = _tmpP.vx; fa[o+4] = _tmpP.vy; fa[o+5] = _tmpP.vz;
      // 回收
      const dx = fa[o] - cam.x, dy = fa[o+1] - cam.y, dz = fa[o+2] - cam.z;
      if (dx * dx + dy * dy + dz * dz > rangeSq4) recycleFA(fa, i);
    }
  }

  // 4. 描边图层抖动
  const t = S.logicalTime;
  for (const L of edgeLayers) {
    const spd = L.speed, pat = L.pattern;
    for (let i = 0; i < L.particles.length; i++) {
      const p = L.particles[i];
      p.jx = sin(t * p.spd * spd * 0.4 + p.phase);
      p.jy = cos(t * p.spd * spd * 0.3 + p.phase + 1.57);
      if (pat === "breathe") { p.jx *= 0.3; p.jy *= 0.3; }
      else if (pat === "static") { p.jx = 0; p.jy = 0; }
    }
  }

  // 5. 形状粒子进度 + 发射源 + 湍流
  if (isDemo) {
    for (const shape of drawShapes) {
      const path = shape.path;
      if (!path || path.length < 2) continue;
      const spd = shape.speed;
      for (let i = 0; i < shape.particles.length; i++) {
        const p = shape.particles[i];
        p.progress += (spd * dt * 20) / Math.max(1, path.length);
        if (p.progress > 1) p.progress -= 1;
        // 形状粒子湍流（作用于 path 偏移）
        if (cfg.turbulence > 0) {
          const pt = path[Math.floor(p.progress * (path.length - 1))];
          if (pt) {
            p.turbX = noise3D((shape.cx + pt.x) * 0.002, (shape.cy + pt.y) * 0.002, logicalTime * 0.5) * cfg.turbulence * 0.5;
            p.turbY = noise3D((shape.cy + pt.y) * 0.002, (shape.cz + (pt.z||0)) * 0.002, logicalTime * 0.5) * cfg.turbulence * 0.5;
          }
        } else {
          p.turbX = 0; p.turbY = 0;
        }
      }
      for (const em of shape.emitters) {
        while (em.particles.length < em.count) {
          em.particles.push({
            progress: em.progress,
            speed: em.speed * (0.8 + Math.random() * 0.4),
            sz: 0.6 + Math.random() * 0.8,
            a: 0.6 + Math.random() * 0.4,
            life: 1.0
          });
        }
        for (let j = em.particles.length - 1; j >= 0; j--) {
          const ep = em.particles[j];
          ep.progress += (ep.speed * dt * 30) / Math.max(1, path.length);
          if (ep.progress > 1) ep.progress -= 1;
          ep.life -= 0.15 * dt;
          if (ep.life <= 0) em.particles.splice(j, 1);
        }
      }
    }
  }

  // 6. FPS
  setFrameCount(frameCount + 1);
  const now = performance.now();
  if (now - lastFpsTime > 500) {
    setCurrentFps(Math.round(frameCount * 1000 / (now - lastFpsTime)));
    setFrameCount(0);
    setLastFpsTime(now);
  }
}

// ---- 主循环 ----
function animationLoop(timestamp) {
  if (!lastTimestamp) setLastTimestamp(timestamp);
  let dt = (timestamp - lastTimestamp) / 1000;
  dt = Math.min(0.1, dt);
  setLastTimestamp(timestamp);

  updatePhysics(dt);
  render();

  requestAnimationFrame(animationLoop);
}

requestAnimationFrame(animationLoop);
