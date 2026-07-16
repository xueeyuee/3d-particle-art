// ========== 全局可变状态 ==========
import { FOV } from './config.js';

// ---- DOM 辅助 ----
export const $ = id => document.getElementById(id);
export const sin = Math.sin, cos = Math.cos, sqrt = Math.sqrt,
             abs = Math.abs, PI = Math.PI, atan2 = Math.atan2;

// ---- Canvas ----
export let canvas, ctx, W, H;
export function initCanvas() {
  canvas = document.getElementById("mainCanvas");
  ctx = canvas.getContext("2d");
  resize();
}
export function resize() {
  W = canvas.width = window.innerWidth || 1280;
  H = canvas.height = window.innerHeight || 800;
}

// ---- 粒子配置 ----
export const cfg = {
  count: 800, speed: 0.8, size: 1.2,
  color: "#ffffff", r: 255, g: 255, b: 255,
  bgColor: "#000000", range: 600,
  worldSize: 5000,
  bgP: true, direction: "random", glow: true, trail: 0,
  showBgImg: true,
  turbulence: 0,            // 3D 湍流噪声强度 0.0 ~ 5.0
  additiveBlending: false,  // Lighter 加色混合
  particleStyle: "dot"      // "dot" | "smoke" | "fire"
};

export function updateColor(hex) {
  cfg.color = hex;
  cfg.r = parseInt(hex.slice(1, 3), 16);
  cfg.g = parseInt(hex.slice(3, 5), 16);
  cfg.b = parseInt(hex.slice(5, 7), 16);
}

// ---- 模式 ----
export let appMode = "demo";
export let drawVisible = true;
export let edgeLayerFrozenTime = 0;
export function setAppMode(v) { appMode = v; }
export function setDrawVisible(v) { drawVisible = v; }
export function setEdgeLayerFrozenTime(v) { edgeLayerFrozenTime = v; }

// ---- 摄像机 ----
export const cam = { x: 0, y: 0, z: -500, rx: 0, ry: 0 };
export const camTarget = { x: 0, y: 0, z: 0 };
export let camDist = 500;
export function setCamDist(v) { camDist = v; }

// ---- 输入状态 ----
export const keys = {};
export let orbitDrag = false, drag = false, mx0 = 0, my0 = 0;
export function setOrbitDrag(v) { orbitDrag = v; }
export function setDrag(v) { drag = v; }
export function setMx0(v) { mx0 = v; }
export function setMy0(v) { my0 = v; }

// ---- 星空粒子（Float32Array 高性能存储） ----
// 每粒子 8 个 float: x, y, z, vx, vy, vz, a, sz
export const PARTS_STRIDE = 8;
export let partsCount = 800;
export let partsFA = new Float32Array(partsCount * PARTS_STRIDE);
export function setPartsCount(v) { partsCount = v; }
export function setPartsFA(v) { partsFA = v; }

// ---- FPS ----
export let frameCount = 0, lastFpsTime = performance.now(), currentFps = 0;
export let firstFrame = true;
export let lastTimestamp = 0;
export function setFrameCount(v) { frameCount = v; }
export function setLastFpsTime(v) { lastFpsTime = v; }
export function setCurrentFps(v) { currentFps = v; }
export function setFirstFrame(v) { firstFrame = v; }
export function setLastTimestamp(v) { lastTimestamp = v; }

// ---- 逻辑时钟（替代 performance.now，由 updatePhysics 驱动） ----
export let logicalTime = 0;
export function setLogicalTime(v) { logicalTime = v; }

// ---- 描边图层 ----
export let edgeLayers = [];
export const edgeCfg = { mode: "multi", speed: 0.8, density: 30, scale: 1.2, pattern: "wave", color: "#4caf50", r: 76, g: 175, b: 80 };
export let edgeUploadImg = null;
export function setEdgeUploadImg(v) { edgeUploadImg = v; }

// ---- 拖拽/选中 ----
export let dragLayer = null, selectedLayer = null, selectedDrawShape = null;
export function setDragLayer(v) { dragLayer = v; }
export function setSelectedLayer(v) { selectedLayer = v; }
export function setSelectedDrawShape(v) { selectedDrawShape = v; }

// ---- 绘制系统 ----
export let drawCanvas, drawCtx, drawW, drawH;
export function initDrawCanvas() {
  drawCanvas = document.getElementById("drawCanvas");
  drawCtx = drawCanvas.getContext("2d");
  resizeDraw();
}
export function resizeDraw() {
  drawW = drawCanvas.width = window.innerWidth;
  drawH = drawCanvas.height = window.innerHeight - 52;
}

export const drawShapes = [];
export let drawTool = "freehand";
export let drawColor = "#ff9800";
export let drawDensity = 50;
export let drawSpeed = 1;
export let drawPattern = "flow";
export let drawSize = 1;
export let emitCount = 10;
export let emitSpeed = 1;
export const selectedShapes = new Set();
export let tempDrawPoints = [];
export let currentMouse3D = null;
export let dragShape = null, dragOffX = 0, dragOffY = 0;
export let dragStartX = 0, dragStartY = 0;
export let dragStartCX = 0, dragStartCY = 0, dragStartCZ = 0;
export let dragStartDepth = 500;
export let nextShapeId = 1;
export function setNextShapeId(v) { nextShapeId = v; }
export let drawEnabled = false;

export function setDrawTool(v) { drawTool = v; }
export function setDrawColor(v) { drawColor = v; }
export function setDrawDensity(v) { drawDensity = v; }
export function setDrawSpeed(v) { drawSpeed = v; }
export function setDrawPattern(v) { drawPattern = v; }
export function setDrawSize(v) { drawSize = v; }
export function setEmitCount(v) { emitCount = v; }
export function setEmitSpeed(v) { emitSpeed = v; }
export function setTempDrawPoints(v) { tempDrawPoints = v; }
export function setCurrentMouse3D(v) { currentMouse3D = v; }
export function setDragShape(v) { dragShape = v; }
export function setDragOffX(v) { dragOffX = v; }
export function setDragOffY(v) { dragOffY = v; }
export function setDragStartX(v) { dragStartX = v; }
export function setDragStartY(v) { dragStartY = v; }
export function setDragStartCX(v) { dragStartCX = v; }
export function setDragStartCY(v) { dragStartCY = v; }
export function setDragStartCZ(v) { dragStartCZ = v; }
export function setDragStartDepth(v) { dragStartDepth = v; }
export function setDrawEnabled(v) { drawEnabled = v; }

// ---- 录制 ----
export let mediaRecorder = null, recordedChunks = [];
export function setMediaRecorder(v) { mediaRecorder = v; }
export function setRecordedChunks(v) { recordedChunks = v; }

// ---- 面板 ----
export let openPanel = null;
export function setOpenPanel(v) { openPanel = v; }

// ========== Pub-Sub 状态管理器 ==========
const _listeners = {};

export function subscribe(event, callback) {
  if (!_listeners[event]) _listeners[event] = [];
  _listeners[event].push(callback);
}

export function emit(event, payload) {
  if (_listeners[event]) {
    for (const cb of _listeners[event]) cb(payload);
  }
}

// ========== 程序化精灵图 ==========
const SPRITE_FRAMES = 16;
const SPRITE_SIZE = 64;

function generateSpriteSheet(style) {
  const cvs = document.createElement("canvas");
  cvs.width = SPRITE_SIZE * SPRITE_FRAMES;
  cvs.height = SPRITE_SIZE;
  const c = cvs.getContext("2d");

  for (let i = 0; i < SPRITE_FRAMES; i++) {
    const t = i / (SPRITE_FRAMES - 1); // 0 → 1 生命周期进度
    const cx = i * SPRITE_SIZE + SPRITE_SIZE / 2;
    const cy = SPRITE_SIZE / 2;

    if (style === "smoke") {
      // 全息烟雾：凝聚 → 扩散 → 消散
      const radius = 8 + t * 24;
      const alpha = (1 - t) * 0.8;
      const grad = c.createRadialGradient(cx, cy, 0, cx, cy, radius);
      grad.addColorStop(0, `rgba(100, 200, 255, ${alpha})`);
      grad.addColorStop(0.4, `rgba(60, 140, 255, ${alpha * 0.5})`);
      grad.addColorStop(1, `rgba(30, 80, 200, 0)`);
      c.fillStyle = grad;
      c.fillRect(i * SPRITE_SIZE, 0, SPRITE_SIZE, SPRITE_SIZE);
    } else if (style === "fire") {
      // 火焰火星：中心亮白 → 外围红黄 → 消散
      const radius = 6 + t * 20;
      const alpha = (1 - t * t) * 0.9;
      const grad = c.createRadialGradient(cx, cy, 0, cx, cy, radius);
      grad.addColorStop(0, `rgba(255, 255, 220, ${alpha})`);
      grad.addColorStop(0.3, `rgba(255, 180, 50, ${alpha * 0.7})`);
      grad.addColorStop(0.7, `rgba(255, 80, 20, ${alpha * 0.3})`);
      grad.addColorStop(1, `rgba(200, 30, 10, 0)`);
      c.fillStyle = grad;
      c.fillRect(i * SPRITE_SIZE, 0, SPRITE_SIZE, SPRITE_SIZE);
    }
  }
  return cvs;
}

export const spriteSheets = {
  smoke: generateSpriteSheet("smoke"),
  fire: generateSpriteSheet("fire")
};

// ========== AppState 单一数据源 ==========
export const AppState = {
  state: {
    // 相机轨道控制
    target: { x: 0, y: 0, z: 0 },
    camDist: 500,
    targetCamDist: 500,
    targetRx: 0,
    targetRy: 0,
    // 鼠标 3D 状态
    mouse3D: { x: 0, y: 0, z: 0 },
    isSnapped: false,
    // 逻辑时钟
    logicalTime: 0,
  },
  listeners: {},
  subscribe(event, callback) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(callback);
  },
  update(event, payload) {
    if (event === "mouse3D") this.state.mouse3D = payload;
    else if (event === "isSnapped") this.state.isSnapped = payload;
    if (this.listeners[event]) {
      this.listeners[event].forEach(cb => cb(this.state));
    }
  }
};
