// ========== 事件监听：只修改状态，不直接操作 DOM ==========
import { FOV, CAM_SPD } from './config.js';
import {
  $, sin, cos, sqrt, abs,
  cfg, cam, camTarget, camDist, setCamDist, keys,
  W, H, canvas, drawCanvas,
  appMode, setAppMode, drawVisible, setDrawVisible,
  orbitDrag, setOrbitDrag, drag, setDrag, mx0, my0, setMx0, setMy0,
  edgeLayers, edgeCfg, edgeUploadImg, setEdgeUploadImg,
  dragLayer, setDragLayer, selectedLayer, setSelectedLayer,
  selectedDrawShape, setSelectedDrawShape,
  drawShapes, selectedShapes,
  drawTool, setDrawTool, drawColor, setDrawColor,
  drawDensity, setDrawDensity, drawSpeed, setDrawSpeed,
  drawPattern, setDrawPattern, drawSize, setDrawSize,
  emitCount, setEmitCount, emitSpeed, setEmitSpeed,
  tempDrawPoints, setTempDrawPoints, currentMouse3D, setCurrentMouse3D,
  dragShape, setDragShape, dragOffX, setDragOffX, dragOffY, setDragOffY,
  dragStartX, setDragStartX, dragStartY, setDragStartY,
  dragStartCX, setDragStartCX, dragStartCY, setDragStartCY, dragStartCZ, setDragStartCZ,
  dragStartDepth, setDragStartDepth,
  drawEnabled, setDrawEnabled,
  mediaRecorder, setMediaRecorder, recordedChunks, setRecordedChunks,
  openPanel, setOpenPanel, updateColor, resize, resizeDraw,
  emit, AppState
} from './state.js';
import {
  getCanvasMousePos, screenToWorld, dist3D,
  isTwoPointTool, findShapeAtScreen, commitCurrentShape, initP,
  getCameraRenderContext, worldToScreen, getSnappedMouse3D
} from './math3d.js';
import { sobelEdge, extractWhite } from './renderer.js';

let _nextShapeId = 1;
const S = AppState.state;

// ---- 注册所有事件监听 ----
export function initInput() {
  // ---- 描边图层事件 ----
  $("btnUploadEdge").addEventListener("click", () => $("edgeFileInput").click());
  $("edgeFileInput").addEventListener("change", e => {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        setEdgeUploadImg(img);
        const maxW = 350, sc = Math.min(1, maxW / img.width);
        const w = Math.round(img.width * sc), h = Math.round(img.height * sc);
        const edgePreview = $("edgePreview");
        edgePreview.width = w; edgePreview.height = h;
        const pctx = edgePreview.getContext("2d");
        pctx.drawImage(img, 0, 0, w, h);
        pctx.putImageData(sobelEdge(pctx.getImageData(0, 0, w, h)), 0, 0);
        emit("edgeModal", "open");
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file); e.target.value = "";
  });
  $("btnCloseEdge").addEventListener("click", () => emit("edgeModal", "close"));
  $("edgeModal").addEventListener("click", e => { if (e.target === $("edgeModal")) emit("edgeModal", "close"); });
  $("btnApplyEdge").addEventListener("click", () => {
    const edgePreview = $("edgePreview");
    const whitePts = extractWhite(edgePreview); if (whitePts.length === 0) return;
    const maxParticles = edgeCfg.density * 8;
    const step = Math.max(1, Math.floor(whitePts.length / maxParticles));
    const sampled = []; for (let i = 0; i < whitePts.length; i += step) sampled.push(whitePts[i]);
    const dist = 250, visW = dist * W / FOV, visH = dist * H / FOV;
    const fitScale = Math.min(visW / edgePreview.width, visH / edgePreview.height) * 0.7;
    const finalScale = Math.max(0.2, Math.min(5, fitScale));
    edgeCfg.scale = finalScale;
    emit("edgeScale", finalScale);
    const particles = sampled.map(pt => ({ ox: pt.x, oy: pt.y, jx: 0, jy: 0, phase: Math.random() * 6.283, sz: 0.8 + Math.random() * 1.2, a: 0.4 + Math.random() * 0.6, spd: 0.5 + Math.random() * 1.5 }));
    edgeLayers.push({
      id: Date.now(), whitePoints: whitePts, particles, img: edgeUploadImg,
      srcW: edgePreview.width, srcH: edgePreview.height,
      cx: screenToWorld(W / 2, H / 2).x, cy: screenToWorld(W / 2, H / 2).y, cz: screenToWorld(W / 2, H / 2).z,
      scale: finalScale, rotX: cam.rx, rotY: cam.ry,
      mode: edgeCfg.mode, pattern: edgeCfg.pattern, density: edgeCfg.density, speed: edgeCfg.speed,
      cr: edgeCfg.r, cg: edgeCfg.g, cb: edgeCfg.b
    });
    emit("edgeLayerCount", edgeLayers.length);
    emit("edgeModal", "close");
  });

  // ---- 描边控件 ----
  $("ctrlEdgeMode").addEventListener("change", e => { edgeCfg.mode = e.target.value; if (selectedLayer) selectedLayer.mode = e.target.value; });
  $("ctrlEdgePattern").addEventListener("change", e => { edgeCfg.pattern = e.target.value; if (selectedLayer) selectedLayer.pattern = e.target.value; if (selectedDrawShape) selectedDrawShape.pattern = e.target.value; });
  $("ctrlEdgeDensity").addEventListener("input", e => {
    const v = parseInt(e.target.value); edgeCfg.density = v;
    emit("edgeDensity", v);
    if (selectedLayer) { selectedLayer.density = v; const maxP = v * 8; const step = Math.max(1, Math.floor(selectedLayer.whitePoints.length / maxP)); const sampled = []; for (let i = 0; i < selectedLayer.whitePoints.length; i += step) sampled.push(selectedLayer.whitePoints[i]); selectedLayer.particles = sampled.map(pt => ({ ox: pt.x, oy: pt.y, jx: 0, jy: 0, phase: Math.random() * 6.283, sz: 0.8 + Math.random() * 1.2, a: 0.4 + Math.random() * 0.6, spd: 0.5 + Math.random() * 1.5 })); }
    if (selectedDrawShape) { selectedDrawShape.density = v; const cnt = Math.max(8, Math.floor(selectedDrawShape.path.length / 3)); selectedDrawShape.particles = []; for (let i = 0; i < cnt; i++) { selectedDrawShape.particles.push({ progress: i / cnt, sz: (0.8 + Math.random() * 1) * drawSize, a: 0.5 + Math.random() * 0.5, phase: Math.random() * 6.283 }); } }
  });
  $("ctrlEdgeSpeed").addEventListener("input", e => { const v = parseFloat(e.target.value); edgeCfg.speed = v; emit("edgeSpeed", v); if (selectedLayer) selectedLayer.speed = v; if (selectedDrawShape) selectedDrawShape.speed = v; });
  $("ctrlEdgeScale").addEventListener("input", e => { const v = parseFloat(e.target.value); edgeCfg.scale = v; emit("edgeScale", v); if (selectedLayer) selectedLayer.scale = v; if (selectedDrawShape) selectedDrawShape.scale = v; });
  $("ctrlEdgeColor").addEventListener("input", e => { edgeCfg.color = e.target.value; edgeCfg.r = parseInt(e.target.value.slice(1, 3), 16); edgeCfg.g = parseInt(e.target.value.slice(3, 5), 16); edgeCfg.b = parseInt(e.target.value.slice(5, 7), 16); if (selectedLayer) { selectedLayer.cr = edgeCfg.r; selectedLayer.cg = edgeCfg.g; selectedLayer.cb = edgeCfg.b; } if (selectedDrawShape) selectedDrawShape.color = e.target.value; });
  $("ctrlEdgeRotX").addEventListener("input", e => { const deg = parseInt(e.target.value); emit("edgeRotX", deg); if (selectedLayer) selectedLayer.rotX = deg * Math.PI / 180; if (selectedDrawShape) selectedDrawShape.rotX = deg * Math.PI / 180; });
  $("ctrlEdgeRotY").addEventListener("input", e => { const deg = parseInt(e.target.value); emit("edgeRotY", deg); if (selectedLayer) selectedLayer.rotY = deg * Math.PI / 180; if (selectedDrawShape) selectedDrawShape.rotY = deg * Math.PI / 180; });
  $("btnDeleteLayer").addEventListener("click", () => {
    if (selectedLayer) { const idx = edgeLayers.indexOf(selectedLayer); if (idx !== -1) edgeLayers.splice(idx, 1); setSelectedLayer(null); emit("edgeLayerCount", edgeLayers.length); }
    if (selectedDrawShape) { const idx = drawShapes.indexOf(selectedDrawShape); if (idx !== -1) drawShapes.splice(idx, 1); setSelectedDrawShape(null); emit("shapeList"); }
  });
  $("btnClearEdges").addEventListener("click", () => { edgeLayers.length = 0; setSelectedLayer(null); emit("edgeLayerCount", 0); });
  $("ctrlShowBgImg").addEventListener("change", e => { cfg.showBgImg = e.target.value === "on"; });

  // ---- 绘制工具栏 ----
  document.querySelectorAll("#drawToolbar .tool-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      setDrawTool(btn.dataset.tool);
      emit("drawTool", btn.dataset.tool);
      setTempDrawPoints([]); setCurrentMouse3D(null);
    });
  });

  // ---- 绘制控件 ----
  $("ctrlDrawDensity").addEventListener("input", e => { setDrawDensity(parseInt(e.target.value)); emit("drawDensity", drawDensity); });
  $("ctrlDrawSpeed").addEventListener("input", e => { setDrawSpeed(parseFloat(e.target.value)); emit("drawSpeed", drawSpeed); });
  $("ctrlDrawPattern").addEventListener("change", e => { setDrawPattern(e.target.value); });
  $("ctrlDrawColor").addEventListener("input", e => { setDrawColor(e.target.value); });
  $("ctrlDrawSize").addEventListener("input", e => { setDrawSize(parseFloat(e.target.value)); emit("drawSize", drawSize); });
  $("ctrlEmitCount").addEventListener("input", e => { setEmitCount(parseInt(e.target.value)); emit("emitCount", emitCount); });
  $("ctrlEmitSpeed").addEventListener("input", e => { setEmitSpeed(parseFloat(e.target.value)); emit("emitSpeed", emitSpeed); });
  $("btnCombine").addEventListener("click", () => { if (selectedShapes.size < 2) return; const gid = _nextShapeId++; selectedShapes.forEach(id => { const s = drawShapes.find(s => s.id === id); if (s) s.groupId = gid; }); emit("shapeList"); });
  $("btnSplit").addEventListener("click", () => { selectedShapes.forEach(id => { const s = drawShapes.find(s => s.id === id); if (s) s.groupId = null; }); emit("shapeList"); });
  $("btnClearDraw").addEventListener("click", () => { drawShapes.length = 0; selectedShapes.clear(); emit("shapeList"); });

  // ---- 鼠标事件 - 主画布 ----
  canvas.addEventListener("mousedown", e => {
    const mpos0 = getCanvasMousePos(e); setMx0(mpos0.x); setMy0(mpos0.y);
    if (e.button !== 0) return;
    const mx = mpos0.x, my = mpos0.y;
    if (appMode === "edit") {
      const camCtx = getCameraRenderContext(cam, FOV, W, H);
      let bestLayer = null, bestLayerArea = Infinity;
      for (let i = edgeLayers.length - 1; i >= 0; i--) {
        const L = edgeLayers[i];
        const cosR = cos(L.rotY), sinR = sin(L.rotY), cosRX2 = cos(L.rotX), sinRX2 = sin(L.rotX);
        const hw = L.srcW * L.scale / 2, hh = L.srcH * L.scale / 2;
        const corners = [{ x: -hw, y: -hh }, { x: hw, y: -hh }, { x: hw, y: hh }, { x: -hw, y: hh }];
        let minPX = Infinity, minPY = Infinity, maxPX = -Infinity, maxPY = -Infinity, anyValid = false;
        for (const corner of corners) {
          const ry = corner.y * cosRX2, rz = corner.y * sinRX2;
          const rx = corner.x * cosR + rz * sinR, rz2 = -corner.x * sinR + rz * cosR;
          const s = worldToScreen(L.cx + rx, L.cy + ry, L.cz + rz2, camCtx);
          if (!s.visible) continue;
          anyValid = true;
          if (s.x < minPX) minPX = s.x; if (s.y < minPY) minPY = s.y;
          if (s.x > maxPX) maxPX = s.x; if (s.y > maxPY) maxPY = s.y;
        }
        if (!anyValid) continue;
        const pad = 8; if (mx >= minPX - pad && mx <= maxPX + pad && my >= minPY - pad && my <= maxPY + pad) { const area = (maxPX - minPX) * (maxPY - minPY); if (area < bestLayerArea) { bestLayerArea = area; bestLayer = L; } }
      }
      if (bestLayer) {
        setDragLayer(bestLayer); setSelectedLayer(bestLayer); setSelectedDrawShape(null);
        emit("selectionLayer", bestLayer);
        setDragStartX(mx); setDragStartY(my);
        setDragStartCX(bestLayer.cx); setDragStartCY(bestLayer.cy); setDragStartCZ(bestLayer.cz);
        const depthS = worldToScreen(bestLayer.cx, bestLayer.cy, bestLayer.cz, camCtx);
        setDragStartDepth(Math.max(10, depthS.depth));
        return;
      }
      let bestShape = null, bestArea = Infinity;
      for (let i = drawShapes.length - 1; i >= 0; i--) {
        const s = drawShapes[i];
        const cosR = cos(s.rotY), sinR = sin(s.rotY), cosRX2 = cos(s.rotX), sinRX2 = sin(s.rotX);
        let minPX = Infinity, minPY = Infinity, maxPX = -Infinity, maxPY = -Infinity, anyValid = false;
        for (let k = 0; k < s.path.length; k += 3) {
          const pt = s.path[k];
          const lx = pt.x * s.scale, ly = pt.y * s.scale;
          const rx1 = lx, ry1 = ly * cosRX2, rz1 = ly * sinRX2;
          const rx2 = rx1 * cosR + rz1 * sinR, ry2 = ry1, rz2 = -rx1 * sinR + rz1 * cosR;
          const sp = worldToScreen(s.cx + rx2, s.cy + ry2, s.cz + rz2, camCtx);
          if (!sp.visible) continue;
          anyValid = true;
          if (sp.x < minPX) minPX = sp.x; if (sp.y < minPY) minPY = sp.y;
          if (sp.x > maxPX) maxPX = sp.x; if (sp.y > maxPY) maxPY = sp.y;
        }
        if (!anyValid) continue;
        const pad = 8; if (mx >= minPX - pad && mx <= maxPX + pad && my >= minPY - pad && my <= maxPY + pad) { const area = (maxPX - minPX) * (maxPY - minPY); if (area < bestArea) { bestArea = area; bestShape = s; } }
      }
      if (bestShape) {
        setSelectedDrawShape(bestShape); setSelectedLayer(null);
        emit("selectionShape", bestShape);
        setDragShape(bestShape);
        setDragStartX(mx); setDragStartY(my);
        setDragStartCX(bestShape.cx); setDragStartCY(bestShape.cy); setDragStartCZ(bestShape.cz);
        const depthS = worldToScreen(bestShape.cx, bestShape.cy, bestShape.cz, camCtx);
        setDragStartDepth(Math.max(10, depthS.depth));
        return;
      }
      setSelectedDrawShape(null);
    }
    setDrag(true);
  });

  // ---- 鼠标移动 - 主画布 ----
  document.addEventListener("mousemove", e => {
    const mpos = getCanvasMousePos(e);
    const dx = mpos.x - mx0, dy = mpos.y - my0;
    setMx0(mpos.x); setMy0(mpos.y);
    if (dragLayer) {
      const sdx = mpos.x - dragStartX, sdy = mpos.y - dragStartY;
      const scale = dragStartDepth / FOV;
      const dcx = sdx * scale, dcy = sdy * scale;
      const rx = cam.rx, ry = cam.ry;
      const cosRX = Math.cos(rx), sinRX = Math.sin(rx), cosRY = Math.cos(ry), sinRY = Math.sin(ry);
      const rx1 = dcx, ry1 = dcy * cosRX, rz1 = dcy * sinRX;
      dragLayer.cx = dragStartCX + rx1 * cosRY + rz1 * sinRY;
      dragLayer.cy = dragStartCY + ry1;
      dragLayer.cz = dragStartCZ + (-rx1 * sinRY + rz1 * cosRY);
      return;
    }
    if (!drag) {
      if (appMode === "edit") {
        const snapped = getSnappedMouse3D(mpos.x, mpos.y, drawShapes, tempDrawPoints);
        setCurrentMouse3D(snapped.coords);
        AppState.update("mouse3D", snapped.coords);
        AppState.update("isSnapped", snapped.isSnapped);
      }
      return;
    }
    S.targetRy += dx * 0.003;
    S.targetRx += dy * 0.003;
    S.targetRx = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, S.targetRx));
    emit("cameraInfo");
  });

  document.addEventListener("mouseup", e => { setDrag(false); setDragShape(null); setDragLayer(null); setOrbitDrag(false); });

  // ---- 中键 Orbit - 捕获阶段（Pointer Lock + 零突变中心点切换） ----
  document.addEventListener("mousedown", e => {
    if (e.button === 1) {
      e.preventDefault();
      // 演示模式下不允许旋转视角
      if (appMode === "demo") return;
      e.stopPropagation();

      // 1. 获取当前最新的 3D 鼠标坐标作为旋转中心 pivot
      const pivot = S.mouse3D;

      // 2. 计算当前相机到 pivot 的 3D 距离与角度
      const dx = cam.x - pivot.x;
      const dy = cam.y - pivot.y;
      const dz = cam.z - pivot.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const ry = Math.atan2(-dx, -dz);
      const rx = Math.atan2(dy, Math.sqrt(dx * dx + dz * dz));

      // 3. 双重同步：全局变量 + AppState
      S.target.x = pivot.x; S.target.y = pivot.y; S.target.z = pivot.z;
      camTarget.x = pivot.x; camTarget.y = pivot.y; camTarget.z = pivot.z;
      setCamDist(dist);
      S.camDist = dist; S.targetCamDist = dist;
      cam.rx = rx; cam.ry = ry;
      S.targetRx = rx; S.targetRy = ry;

      setOrbitDrag(true);

      // 4. 请求指针锁定（屏幕鼠标固定并隐藏，物理鼠标位移通过 movementX/Y 驱动）
      const lockTarget = document.getElementById("mainCanvas") || document.getElementById("drawCanvas");
      if (lockTarget && lockTarget.requestPointerLock) {
        lockTarget.requestPointerLock();
      }
    }
  }, true);

  document.addEventListener("mousemove", e => {
    if (orbitDrag) {
      // 安全兜底：检测中键是否依然按下
      const isMiddlePressed = (e.buttons & 4) !== 0;
      if (!isMiddlePressed) {
        setOrbitDrag(false);
        if (document.exitPointerLock) document.exitPointerLock();
        return;
      }
      // 使用物理鼠标相对位移驱动视角（Pointer Lock 下 movementX/Y 不受屏幕边界限制）
      const dx = e.movementX || 0;
      const dy = e.movementY || 0;
      S.targetRy += dx * 0.005;
      S.targetRx += dy * 0.005;
      S.targetRx = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, S.targetRx));
      return;
    }
  }, true);

  document.addEventListener("mouseup", e => {
    if (e.button === 1) {
      setOrbitDrag(false);
      if (document.exitPointerLock) document.exitPointerLock();
    }
  });
  document.addEventListener("mouseleave", () => {
    setOrbitDrag(false);
    if (document.exitPointerLock) document.exitPointerLock();
  });

  // ---- 滚轮缩放（平滑阻尼） ----
  canvas.addEventListener("wheel", e => {
    S.targetCamDist += e.deltaY * 0.4;
    S.targetCamDist = Math.max(50, Math.min(2000, S.targetCamDist));
    emit("cameraInfo");
    e.preventDefault();
  }, { passive: false });

  // ---- 键盘 ----
  document.addEventListener("keydown", e => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    keys[e.key.toLowerCase()] = true;
    if ("wasd ".includes(e.key.toLowerCase()) || e.key === "Shift") e.preventDefault();
  });
  document.addEventListener("keyup", e => { keys[e.key.toLowerCase()] = false; });
  document.addEventListener("keydown", e => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    if (e.key === "Enter" && tempDrawPoints.length > 0 && !isTwoPointTool(drawTool) && drawTool !== "select" && drawTool !== "emitter") {
      commitCurrentShape(() => emit("shapeList"));
    }
  });

  // ---- 绘制画布事件 ----
  drawCanvas.addEventListener("mousedown", e => {
    if (appMode !== "edit" || !drawEnabled) return;
    const mpos = getCanvasMousePos(e); const mx = mpos.x, my = mpos.y;
    if (drawTool === "select") {
      const hitShape = findShapeAtScreen(mx, my);
      if (hitShape) {
        setDragShape(hitShape); setSelectedDrawShape(hitShape); setSelectedLayer(null);
        emit("selectionShape", hitShape);
        setDragStartX(mx); setDragStartY(my);
        setDragStartCX(hitShape.cx); setDragStartCY(hitShape.cy); setDragStartCZ(hitShape.cz);
        const camCtx = getCameraRenderContext(cam, FOV, W, H);
        const depthS = worldToScreen(hitShape.cx, hitShape.cy, hitShape.cz, camCtx);
        setDragStartDepth(Math.max(10, depthS.depth));
        if (!selectedShapes.has(hitShape.id)) { selectedShapes.clear(); selectedShapes.add(hitShape.id); }
        emit("shapeList"); return;
      }
      selectedShapes.clear(); setSelectedDrawShape(null); emit("shapeList"); return;
    }
    if (drawTool === "emitter") {
      const hitShape = findShapeAtScreen(mx, my);
      if (hitShape) {
        const camCtx = getCameraRenderContext(cam, FOV, W, H);
        const centerScreen = worldToScreen(hitShape.cx, hitShape.cy, hitShape.cz, camCtx);
        const sc = FOV / centerScreen.depth;
        let minDist = Infinity, nearIdx = 0; const path = hitShape.path;
        for (let k = 0; k < path.length; k++) { const ptx = centerScreen.x + path[k].x * hitShape.scale * sc, pty = centerScreen.y + path[k].y * hitShape.scale * sc; const d = (mx - ptx) ** 2 + (my - pty) ** 2; if (d < minDist) { minDist = d; nearIdx = k; } }
        const progress = nearIdx / (path.length - 1);
        hitShape.emitters.push({ progress, count: emitCount, speed: emitSpeed, particles: [], color: drawColor });
        emit("shapeList");
      }
      return;
    }
    if (e.button === 0) { const snapped = getSnappedMouse3D(mx, my, drawShapes, tempDrawPoints); tempDrawPoints.push(snapped.coords); if (isTwoPointTool(drawTool) && tempDrawPoints.length === 2) { commitCurrentShape(() => emit("shapeList")); } }
    if (e.button === 2) { if (tempDrawPoints.length > 0) { tempDrawPoints.pop(); if (tempDrawPoints.length === 0) setCurrentMouse3D(null); } }
  });
  drawCanvas.addEventListener("mousemove", e => {
    const mpos = getCanvasMousePos(e); const mx = mpos.x, my = mpos.y;
    if (dragShape) {
      const sdx = mx - dragStartX, sdy = my - dragStartY;
      const scale = dragStartDepth / FOV;
      const dcx = sdx * scale, dcy = sdy * scale;
      const rx = cam.rx, ry = cam.ry;
      const cosRX = Math.cos(rx), sinRX = Math.sin(rx), cosRY = Math.cos(ry), sinRY = Math.sin(ry);
      const rx1 = dcx, ry1 = dcy * cosRX, rz1 = dcy * sinRX;
      dragShape.cx = dragStartCX + rx1 * cosRY + rz1 * sinRY;
      dragShape.cy = dragStartCY + ry1;
      dragShape.cz = dragStartCZ + (-rx1 * sinRY + rz1 * cosRY);
      return;
    }
    { const snapped = getSnappedMouse3D(mx, my, drawShapes, tempDrawPoints); setCurrentMouse3D(snapped.coords); AppState.update("mouse3D", snapped.coords); AppState.update("isSnapped", snapped.isSnapped); }
  });
  drawCanvas.addEventListener("mouseup", e => { if (dragShape) setDragShape(null); });
  drawCanvas.addEventListener("dblclick", e => { if (!isTwoPointTool(drawTool) && drawTool !== "select" && drawTool !== "emitter") { e.preventDefault(); commitCurrentShape(() => emit("shapeList")); } });
  drawCanvas.addEventListener("contextmenu", e => { if (drawEnabled && appMode === "edit" && drawTool !== "select" && drawTool !== "emitter") e.preventDefault(); });

  // ---- 面板切换 ----
  const tbBtns = document.querySelectorAll(".tb-btn");
  tbBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      const t = document.getElementById(btn.dataset.panel);
      if (openPanel === t) { setOpenPanel(null); emit("openPanel", null); return; }
      setOpenPanel(t); emit("openPanel", t);
    });
  });
  document.addEventListener("mousedown", e => {
    if (!openPanel) return;
    if (openPanel.contains(e.target) || e.target.closest("#taskbar")) return;
    setOpenPanel(null); emit("openPanel", null);
  });

  // ---- 设置控件 ----
  $("ctrlCount").addEventListener("input", e => { cfg.count = +e.target.value; emit("cfgCount", cfg.count); initP(); });
  $("ctrlSpeed").addEventListener("input", e => { cfg.speed = +e.target.value; emit("cfgSpeed", cfg.speed); });
  $("ctrlSize").addEventListener("input", e => { cfg.size = +e.target.value; emit("cfgSize", cfg.size); });
  $("ctrlColor").addEventListener("input", e => { updateColor(e.target.value); });
  $("ctrlBg").addEventListener("input", e => { cfg.bgColor = e.target.value; });
  $("ctrlRange").addEventListener("input", e => { cfg.range = +e.target.value; emit("cfgRange", cfg.range); initP(); });
  $("ctrlBgP").addEventListener("change", e => { cfg.bgP = e.target.value === "on"; });
  $("ctrlDir").addEventListener("change", e => { cfg.direction = e.target.value; });
  $("ctrlGlow").addEventListener("change", e => { cfg.glow = e.target.value === "on"; });
  $("ctrlTrail").addEventListener("input", e => { cfg.trail = parseFloat(e.target.value); emit("cfgTrail", cfg.trail); });
  $("ctrlTurbulence").addEventListener("input", e => { cfg.turbulence = parseFloat(e.target.value); $("valTurbulence").textContent = cfg.turbulence.toFixed(1); });
  $("ctrlAdditive").addEventListener("change", e => { cfg.additiveBlending = e.target.value === "on"; });
  $("ctrlParticleStyle").addEventListener("change", e => { cfg.particleStyle = e.target.value; });

  // ---- 模式切换 ----
  const btnMode = $("btnMode");
  btnMode.addEventListener("click", () => {
    if (appMode === "demo") {
      setAppMode("edit");
    } else {
      setAppMode("demo");
    }
    emit("appMode", appMode);
    emit("drawVisibility", { appMode, drawEnabled });
  });
  $("ctrlDrawEnabled").addEventListener("change", e => { setDrawEnabled(e.target.value === "on"); emit("drawVisibility", { appMode, drawEnabled }); });
  $("ctrlDrawVisible").addEventListener("change", e => { setDrawVisible(e.target.value === "on"); });

  // ---- 录制 ----
  $("btnRecStart").addEventListener("click", () => {
    if (appMode === "edit") return;
    if (mediaRecorder && mediaRecorder.state === "recording") return;
    setRecordedChunks([]);
    const stream = canvas.captureStream(30);
    let mr;
    try { mr = new MediaRecorder(stream, { mimeType: "video/webm" }); } catch (err) { console.warn("MimeType video/webm not supported, falling back:", err); mr = new MediaRecorder(stream); }
    setMediaRecorder(mr);
    mr.ondataavailable = e => { if (e.data.size > 0) recordedChunks.push(e.data); };
    mr.onstop = () => {
      if (recordedChunks.length > 0) { const url = URL.createObjectURL(new Blob(recordedChunks, { type: "video/webm" })); const a = document.createElement("a"); a.href = url; a.download = "3D粒子.webm"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
      setRecordedChunks([]); emit("recording", false);
    };
    mr.start(100); emit("recording", true);
  });
  $("btnRecStop").addEventListener("click", () => { if (mediaRecorder && mediaRecorder.state === "recording") mediaRecorder.stop(); });

  // ---- 窗口大小 ----
  window.addEventListener("resize", () => { resize(); resizeDraw(); });
  window.addEventListener("load", () => { resize(); resizeDraw(); });
}
