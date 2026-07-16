// ========== UI 层：订阅状态事件，更新 DOM ==========
import { shapeNames } from './config.js';
import {
  $, subscribe,
  drawShapes, selectedShapes, edgeLayers,
  cfg, cam, camDist
} from './state.js';

/**
 * 初始化所有 UI 订阅
 * 在 app.js 中调用，此后所有 DOM 更新由状态事件驱动
 */
export function initUI() {

  // ---- 形状列表 ----
  subscribe("shapeList", () => {
    const list = $("shapeList");
    list.innerHTML = "";
    drawShapes.forEach(s => {
      const div = document.createElement("div");
      div.className = "shape-item" + (selectedShapes.has(s.id) ? " selected" : "");
      const label = s.groupId ? `[组${s.groupId}] ` : "";
      const emitInfo = s.emitters.length > 0 ? ` ⚡${s.emitters.length}` : "";
      div.innerHTML = `<span>${label}${shapeNames[s.type] || s.type} #${s.id}${emitInfo}</span><span class="del-btn" data-id="${s.id}">✕</span>`;
      div.addEventListener("click", e => {
        if (e.target.classList.contains("del-btn")) {
          const id = parseInt(e.target.dataset.id);
          const idx = drawShapes.findIndex(s => s.id === id);
          if (idx !== -1) drawShapes.splice(idx, 1);
          selectedShapes.delete(id);
        } else {
          if (selectedShapes.has(s.id)) selectedShapes.delete(s.id); else selectedShapes.add(s.id);
        }
        // 触发自身刷新
        import('./state.js').then(m => m.emit("shapeList"));
      });
      list.appendChild(div);
    });
  });

  // ---- 选中图层面板同步 ----
  subscribe("selectionLayer", (L) => {
    if (!L) return;
    $("ctrlEdgeMode").value = L.mode;
    $("ctrlEdgePattern").value = L.pattern;
    $("ctrlEdgeDensity").value = L.density;
    $("valEdgeDensity").textContent = L.density;
    $("ctrlEdgeSpeed").value = L.speed;
    $("valEdgeSpeed").textContent = L.speed;
    $("ctrlEdgeScale").value = L.scale;
    $("valEdgeScale").textContent = L.scale.toFixed(1);
    $("ctrlEdgeRotX").value = Math.round(L.rotX * 180 / Math.PI);
    $("valEdgeRotX").textContent = Math.round(L.rotX * 180 / Math.PI) + "°";
    $("ctrlEdgeRotY").value = Math.round(L.rotY * 180 / Math.PI);
    $("valEdgeRotY").textContent = Math.round(L.rotY * 180 / Math.PI) + "°";
    $("ctrlEdgeColor").value = "#" + [L.cr, L.cg, L.cb].map(v => v.toString(16).padStart(2, "0")).join("");
  });

  // ---- 选中绘制形状面板同步 ----
  subscribe("selectionShape", (s) => {
    if (!s) return;
    $("ctrlEdgeMode").value = "multi";
    $("ctrlEdgePattern").value = s.pattern;
    $("ctrlEdgeDensity").value = s.density;
    $("valEdgeDensity").textContent = s.density;
    $("ctrlEdgeSpeed").value = s.speed;
    $("valEdgeSpeed").textContent = s.speed;
    $("ctrlEdgeScale").value = s.scale;
    $("valEdgeScale").textContent = s.scale.toFixed(1);
    $("ctrlEdgeRotX").value = Math.round(s.rotX * 180 / Math.PI);
    $("valEdgeRotX").textContent = Math.round(s.rotX * 180 / Math.PI) + "°";
    $("ctrlEdgeRotY").value = Math.round(s.rotY * 180 / Math.PI);
    $("valEdgeRotY").textContent = Math.round(s.rotY * 180 / Math.PI) + "°";
    $("ctrlEdgeColor").value = s.color;
    if (s.particles && s.particles.length > 0) {
      const avgSz = s.particles.reduce((a, p) => a + p.sz, 0) / s.particles.length;
      $("ctrlDrawSize").value = avgSz.toFixed(1);
      $("valDrawSize").textContent = avgSz.toFixed(1);
    }
  });

  // ---- 图层数量 ----
  subscribe("edgeLayerCount", (count) => {
    $("edgeLayerCount").textContent = count;
  });

  // ---- 相机信息 ----
  subscribe("cameraInfo", () => {
    $("cameraInfo").textContent = `X:${cam.x | 0} Y:${cam.y | 0} Z:${cam.z | 0} D:${camDist | 0}`;
  });

  // ---- 模式切换 ----
  subscribe("appMode", (mode) => {
    const btnMode = $("btnMode");
    const drawToolbarEl = document.getElementById("drawToolbar");
    const drawCanvas = document.getElementById("drawCanvas");
    if (mode === "edit") {
      btnMode.innerHTML = "&#9998; 修改模式";
      btnMode.style.background = "rgba(255,152,0,0.25)";
      btnMode.style.color = "#ff9800";
      btnMode.style.borderColor = "rgba(255,152,0,0.4)";
    } else {
      btnMode.innerHTML = "&#9654; 演示模式";
      btnMode.style.background = "rgba(76,175,80,0.25)";
      btnMode.style.color = "#4caf50";
      btnMode.style.borderColor = "rgba(76,175,80,0.4)";
    }
    // 工具栏可见性由 drawEnabled 事件单独控制
  });

  // ---- 绘制工具栏可见性 ----
  subscribe("drawVisibility", ({ appMode: mode, drawEnabled: enabled }) => {
    const drawToolbarEl = document.getElementById("drawToolbar");
    const drawCanvas = document.getElementById("drawCanvas");
    if (mode === "edit" && enabled) {
      drawToolbarEl.classList.add("active");
      drawCanvas.classList.add("active");
    } else {
      drawToolbarEl.classList.remove("active");
      drawCanvas.classList.remove("active");
    }
  });

  // ---- 绘制工具高亮 ----
  subscribe("drawTool", (tool) => {
    document.querySelectorAll("#drawToolbar .tool-btn").forEach(b => b.classList.remove("active"));
    const btn = document.querySelector(`#drawToolbar .tool-btn[data-tool="${tool}"]`);
    if (btn) btn.classList.add("active");
  });

  // ---- 面板切换 ----
  subscribe("openPanel", (panel) => {
    const tbBtns = document.querySelectorAll(".tb-btn");
    const panels = document.querySelectorAll(".float-panel");
    if (panel) {
      panels.forEach(p => p.classList.remove("open"));
      tbBtns.forEach(b => b.classList.remove("active"));
      panel.classList.add("open");
      const btn = document.querySelector(`.tb-btn[data-panel="${panel.id}"]`);
      if (btn) btn.classList.add("active");
    } else {
      panels.forEach(p => p.classList.remove("open"));
      tbBtns.forEach(b => b.classList.remove("active"));
    }
  });

  // ---- 描边滑块标签 ----
  subscribe("edgeDensity", (v) => { $("valEdgeDensity").textContent = v; });
  subscribe("edgeSpeed", (v) => { $("valEdgeSpeed").textContent = v; });
  subscribe("edgeScale", (v) => { $("valEdgeScale").textContent = v.toFixed(1); });
  subscribe("edgeRotX", (deg) => { $("valEdgeRotX").textContent = deg + "°"; });
  subscribe("edgeRotY", (deg) => { $("valEdgeRotY").textContent = deg + "°"; });

  // ---- 绘制滑块标签 ----
  subscribe("drawDensity", (v) => { $("valDrawDensity").textContent = v; });
  subscribe("drawSpeed", (v) => { $("valDrawSpeed").textContent = v; });
  subscribe("drawSize", (v) => { $("valDrawSize").textContent = v; });
  subscribe("emitCount", (v) => { $("valEmitCount").textContent = v; });
  subscribe("emitSpeed", (v) => { $("valEmitSpeed").textContent = v; });

  // ---- 设置面板标签 ----
  subscribe("cfgCount", (v) => { $("valCount").textContent = v; });
  subscribe("cfgSpeed", (v) => { $("valSpeed").textContent = v; });
  subscribe("cfgSize", (v) => { $("valSize").textContent = v; });
  subscribe("cfgRange", (v) => { $("valRange").textContent = v; });
  subscribe("cfgTrail", (v) => { $("valTrail").textContent = v < 0.05 ? "关" : v.toFixed(2); });

  // ---- 描边模态框 ----
  subscribe("edgeModal", (action) => {
    $("edgeModal").style.display = action === "open" ? "flex" : "none";
  });

  // ---- 录制指示器 ----
  subscribe("recording", (active) => {
    $("recordIndicator").classList[active ? "add" : "remove"]("active");
  });
}
