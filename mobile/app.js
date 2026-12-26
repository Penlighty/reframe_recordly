// Recordly Mobile — Client-side video framing, zoom, caption & export editor

const WALLPAPERS = [
	{ id: "sequoia-blue-orange", name: "Sequoia Sunset", src: "./assets/wallpapers/sequoia-blue-orange.jpg" },
	{ id: "sequoia-blue", name: "Sequoia Blue", src: "./assets/wallpapers/sequoia-blue.jpg" },
	{ id: "sonoma-horizon", name: "Sonoma Horizon", src: "./assets/wallpapers/sonoma-horizon.jpg" },
	{ id: "sonoma-dark", name: "Sonoma Dark", src: "./assets/wallpapers/sonoma-dark.jpg" },
	{ id: "tahoe-dark", name: "Tahoe Dark", src: "./assets/wallpapers/tahoe-dark.jpg" },
	{ id: "tahoe-light", name: "Tahoe Light", src: "./assets/wallpapers/tahoe-light.jpg" },
	{ id: "ipad-17-dark", name: "Dark Wave", src: "./assets/wallpapers/ipad-17-dark.jpg" },
	{ id: "energy-17", name: "Energy Coral", src: "./assets/wallpapers/energy-17.jpg" },
	{ id: "energy-19", name: "Energy Violet", src: "./assets/wallpapers/energy-19.jpg" },
	{ id: "glassmorphism-4", name: "Glass Aurora", src: "./assets/wallpapers/glassmorphism-4.jpg" },
];

const GRADIENTS = [
	{ id: "g-ocean", css: "linear-gradient(135deg, #0ea5e9 0%, #2563eb 50%, #4f46e5 100%)", stops: ["#0ea5e9", "#2563eb", "#4f46e5"] },
	{ id: "g-sunset", css: "linear-gradient(135deg, #fb7185 0%, #f97316 55%, #facc15 100%)", stops: ["#fb7185", "#f97316", "#facc15"] },
	{ id: "g-emerald", css: "linear-gradient(135deg, #064e3b 0%, #059669 55%, #34d399 100%)", stops: ["#064e3b", "#059669", "#34d399"] },
	{ id: "g-midnight", css: "linear-gradient(135deg, #09090b 0%, #1e1b4b 55%, #312e81 100%)", stops: ["#09090b", "#1e1b4b", "#312e81"] },
	{ id: "g-berry", css: "linear-gradient(135deg, #4c1d95 0%, #9333ea 50%, #ec4899 100%)", stops: ["#4c1d95", "#9333ea", "#ec4899"] },
	{ id: "g-peach", css: "linear-gradient(135deg, #f5f3ff 0%, #fce7f3 50%, #ffedd5 100%)", stops: ["#f5f3ff", "#fce7f3", "#ffedd5"] },
];

const SOLIDS = ["#09090b", "#18181b", "#334155", "#1d4ed8", "#f8fafc", "#e2e8f0"];

const ASPECTS = [
	{ id: "16:9", label: "16:9", sub: "YouTube", ratio: 16 / 9 },
	{ id: "9:16", label: "9:16", sub: "Reels / TikTok", ratio: 9 / 16 },
	{ id: "1:1", label: "1:1", sub: "Square", ratio: 1 },
	{ id: "4:5", label: "4:5", sub: "Portrait", ratio: 4 / 5 },
	{ id: "4:3", label: "4:3", sub: "Classic", ratio: 4 / 3 },
	{ id: "auto", label: "Auto", sub: "Match clip", ratio: null },
];

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

const PRESETS = {
	clean: { padding: 8, radius: 20, shadow: 65, border: 1 },
	minimal: { padding: 5, radius: 12, shadow: 35, border: 1 },
	bold: { padding: 13, radius: 28, shadow: 85, border: 2 },
	full: { padding: 0, radius: 0, shadow: 0, border: 0 },
};

const defaultState = () => ({
	bgType: "wallpaper", // wallpaper | gradient | color
	bgValue: WALLPAPERS[0].id,
	bgBlur: 0,
	padding: 8,
	radius: 20,
	shadow: 65,
	border: 1,
	aspect: "16:9",
	quality: "1080",
	playbackRate: 1,
	muted: false,
	trimStart: 0,
	trimEnd: 1, // normalized 0..1 when duration unknown, or seconds when loaded
	zooms: [],
	captions: [],
});

let state = defaultState();
let history = [];
let future = [];

let mediaMode = "none"; // none | video | demo
let duration = 0;
let currentTime = 0;
let isPlaying = false;
let lastFrameTs = 0;
let pickingZoomId = null;
let exportBlob = null;
let exportMime = "video/webm";
let exportExt = "webm";

// Camera recording state
let cameraStream = null;
let cameraRecorder = null;
let cameraChunks = [];
let cameraFacing = "environment";
let recordTimerId = null;
let recordStartTs = 0;

// Cached wallpaper images
const imageCache = new Map();

// DOM references
const $ = (id) => document.getElementById(id);
const canvas = $("previewCanvas");
const ctx = canvas.getContext("2d");
const video = $("sourceVideo");
const sourceOverlay = $("sourceOverlay");
const focusHint = $("focusHint");
const recorderOverlay = $("recorderOverlay");
const cameraPreview = $("cameraPreview");
const timelineTrack = $("timelineTrack");
const timelinePlayhead = $("timelinePlayhead");
const trimMaskLeft = $("trimMaskLeft");
const trimMaskRight = $("trimMaskRight");
const handleTrimStart = $("handleTrimStart");
const handleTrimEnd = $("handleTrimEnd");
const timelineZoomLayer = $("timelineZoomLayer");
const timelineCaptionLayer = $("timelineCaptionLayer");
const trimSummary = $("trimSummary");
const timeCurrent = $("timeCurrent");
const timeTotal = $("timeTotal");
const projectTitle = $("projectTitle");
const exportDialog = $("exportDialog");

function formatTime(sec) {
	if (!Number.isFinite(sec) || sec < 0) sec = 0;
	const m = Math.floor(sec / 60);
	const s = Math.floor(sec % 60);
	return `${m}:${String(s).padStart(2, "0")}`;
}

function clamp(n, min, max) {
	return Math.max(min, Math.min(max, n));
}

function cloneState() {
	return JSON.parse(JSON.stringify(state));
}

function commitState(mutator) {
	history.push(cloneState());
	if (history.length > 40) history.shift();
	future = [];
	mutator(state);
	syncHistoryButtons();
	syncAllUI();
}

function syncHistoryButtons() {
	$("btnUndo").disabled = history.length === 0;
	$("btnRedo").disabled = future.length === 0;
}

function undo() {
	if (!history.length) return;
	future.push(cloneState());
	state = history.pop();
	syncHistoryButtons();
	syncAllUI();
}

function redo() {
	if (!future.length) return;
	history.push(cloneState());
	state = future.pop();
	syncHistoryButtons();
	syncAllUI();
}

// Wallpaper loader
function loadWallpaper(id) {
	const wp = WALLPAPERS.find((w) => w.id === id);
	if (!wp) return null;
	if (imageCache.has(id)) return imageCache.get(id);
	const img = new Image();
	img.crossOrigin = "anonymous";
	img.src = wp.src;
	imageCache.set(id, img);
	return img;
}

// Preload default wallpaper
loadWallpaper(WALLPAPERS[0].id);

// Theme
function applyTheme(theme) {
	document.documentElement.dataset.theme = theme;
	localStorage.setItem("recordly.mobile.theme", theme);
	const meta = document.querySelector('meta[name="theme-color"]');
	if (meta) meta.setAttribute("content", theme === "dark" ? "#0c0c0e" : "#f3f4f6");
}

function initTheme() {
	const saved = localStorage.getItem("recordly.mobile.theme");
	if (saved === "light" || saved === "dark") {
		applyTheme(saved);
	} else {
		applyTheme(window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
	}
}

// Canvas dimensions based on aspect ratio and quality
function getCanvasSize(forExport = false) {
	const aspectCfg = ASPECTS.find((a) => a.id === state.aspect) || ASPECTS[0];
	let ratio = aspectCfg.ratio;
	if (!ratio) {
		if (mediaMode === "video" && video.videoWidth > 0 && video.videoHeight > 0) {
			ratio = video.videoWidth / video.videoHeight;
		} else {
			ratio = 16 / 9;
		}
	}

	let maxLong = forExport
		? state.quality === "720"
			? 1280
			: state.quality === "source" && mediaMode === "video" && video.videoWidth
				? Math.max(video.videoWidth, video.videoHeight, 1280)
				: 1920
		: 960;

	let w;
	let h;
	if (ratio >= 1) {
		w = maxLong;
		h = Math.round(maxLong / ratio);
	} else {
		h = maxLong;
		w = Math.round(maxLong * ratio);
	}
	// Ensure even dimensions for video encoders
	return { w: w % 2 === 0 ? w : w + 1, h: h % 2 === 0 ? h : h + 1 };
}

function roundRectPath(targetCtx, x, y, w, h, r) {
	const radius = Math.min(r, w / 2, h / 2);
	targetCtx.beginPath();
	targetCtx.moveTo(x + radius, y);
	targetCtx.arcTo(x + w, y, x + w, y + h, radius);
	targetCtx.arcTo(x + w, y + h, x, y + h, radius);
	targetCtx.arcTo(x, y + h, x, y, radius);
	targetCtx.arcTo(x, y, x + w, y, radius);
	targetCtx.closePath();
}

function easeInOutCubic(t) {
	return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function getZoomState(t) {
	let scale = 1;
	let fx = 0.5;
	let fy = 0.5;
	const ramp = 0.45;
	for (const z of state.zooms) {
		if (t < z.start || t > z.end) continue;
		const len = Math.max(0.2, z.end - z.start);
		const r = Math.min(ramp, len * 0.35);
		let weight = 1;
		if (t - z.start < r) weight = easeInOutCubic((t - z.start) / r);
		else if (z.end - t < r) weight = easeInOutCubic((z.end - t) / r);
		const s = 1 + (z.scale - 1) * weight;
		if (s > scale) {
			scale = s;
			fx = z.fx;
			fy = z.fy;
		}
	}
	return { scale, fx, fy };
}

// Synthetic animated demo clip drawn to an offscreen canvas
const demoCanvas = document.createElement("canvas");
demoCanvas.width = 1280;
demoCanvas.height = 720;
const demoCtx = demoCanvas.getContext("2d");

function renderDemoFrame(t) {
	const w = demoCanvas.width;
	const h = demoCanvas.height;
	// macOS-like window desktop demo
	const bgGrad = demoCtx.createLinearGradient(0, 0, w, h);
	bgGrad.addColorStop(0, "#111827");
	bgGrad.addColorStop(1, "#0f172a");
	demoCtx.fillStyle = bgGrad;
	demoCtx.fillRect(0, 0, w, h);

	// Subtle grid
	demoCtx.strokeStyle = "rgba(148, 163, 184, 0.08)";
	demoCtx.lineWidth = 1;
	for (let x = 0; x < w; x += 64) {
		demoCtx.beginPath();
		demoCtx.moveTo(x, 0);
		demoCtx.lineTo(x, h);
		demoCtx.stroke();
	}
	for (let y = 0; y < h; y += 64) {
		demoCtx.beginPath();
		demoCtx.moveTo(0, y);
		demoCtx.lineTo(w, y);
		demoCtx.stroke();
	}

	// Mock App Window
	const wx = 120;
	const wy = 76;
	const ww = 1040;
	const wh = 568;
	roundRectPath(demoCtx, wx, wy, ww, wh, 20);
	demoCtx.fillStyle = "#18181b";
	demoCtx.fill();
	demoCtx.strokeStyle = "rgba(255,255,255,0.12)";
	demoCtx.lineWidth = 2;
	demoCtx.stroke();

	// Window titlebar
	demoCtx.fillStyle = "#222226";
	roundRectPath(demoCtx, wx, wy, ww, 48, 20);
	demoCtx.fill();
	demoCtx.fillRect(wx, wy + 28, ww, 20);
	["#ef4444", "#f59e0b", "#22c55e"].forEach((color, idx) => {
		demoCtx.beginPath();
		demoCtx.arc(wx + 28 + idx * 22, wy + 24, 7, 0, Math.PI * 2);
		demoCtx.fillStyle = color;
		demoCtx.fill();
	});

	demoCtx.fillStyle = "#a1a1aa";
	demoCtx.font = "600 18px -apple-system, sans-serif";
	demoCtx.textAlign = "center";
	demoCtx.fillText("Recordly Mobile Demo — Interactive Walkthrough", wx + ww / 2, wy + 30);

	// Animated KPI cards inside demo app
	const pulse = (Math.sin(t * 2.2) + 1) / 2;
	const cards = [
		{ label: "Active Users", value: Math.round(1240 + t * 28).toLocaleString(), accent: "#3b82f6" },
		{ label: "Render FPS", value: "60 fps", accent: "#10b981" },
		{ label: "Export Size", value: `${(4.2 + pulse * 0.6).toFixed(1)} MB`, accent: "#a855f7" },
	];
	cards.forEach((card, i) => {
		const cx = wx + 44 + i * 324;
		const cy = wy + 84;
		roundRectPath(demoCtx, cx, cy, 300, 128, 16);
		demoCtx.fillStyle = "#232329";
		demoCtx.fill();
		demoCtx.fillStyle = "#94a3b8";
		demoCtx.font = "500 17px -apple-system, sans-serif";
		demoCtx.textAlign = "left";
		demoCtx.fillText(card.label, cx + 22, cy + 40);
		demoCtx.fillStyle = "#f8fafc";
		demoCtx.font = "700 38px -apple-system, sans-serif";
		demoCtx.fillText(card.value, cx + 22, cy + 92);
		demoCtx.fillStyle = card.accent;
		demoCtx.fillRect(cx + 22, cy + 108, 64 + pulse * 30, 5);
	});

	// Animated chart
	const gx = wx + 44;
	const gy = wy + 244;
	const gw = ww - 88;
	const gh = 280;
	roundRectPath(demoCtx, gx, gy, gw, gh, 16);
	demoCtx.fillStyle = "#202026";
	demoCtx.fill();
	demoCtx.beginPath();
	for (let i = 0; i <= 40; i++) {
		const p = i / 40;
		const px = gx + 32 + p * (gw - 64);
		const py = gy + gh - 50 - (Math.sin(p * 5 + t * 1.6) * 0.5 + 0.5) * 145 - p * 35;
		if (i === 0) demoCtx.moveTo(px, py);
		else demoCtx.lineTo(px, py);
	}
	demoCtx.strokeStyle = "#3b82f6";
	demoCtx.lineWidth = 5;
	demoCtx.lineCap = "round";
	demoCtx.stroke();

	// Simulated smooth cursor moving between cards
	const cursorX = wx + 220 + Math.sin(t * 0.9) * 320 + Math.cos(t * 0.45) * 100;
	const cursorY = wy + 200 + Math.cos(t * 1.1) * 120;
	const clickRing = (t % 2.4) < 0.35 ? (t % 2.4) / 0.35 : 0;
	if (clickRing > 0) {
		demoCtx.beginPath();
		demoCtx.arc(cursorX, cursorY, 12 + clickRing * 34, 0, Math.PI * 2);
		demoCtx.strokeStyle = `rgba(59, 130, 246, ${1 - clickRing})`;
		demoCtx.lineWidth = 4;
		demoCtx.stroke();
	}
	demoCtx.save();
	demoCtx.translate(cursorX, cursorY);
	demoCtx.beginPath();
	demoCtx.moveTo(0, 0);
	demoCtx.lineTo(0, 32);
	demoCtx.lineTo(9, 25);
	demoCtx.lineTo(16, 36);
	demoCtx.lineTo(22, 33);
	demoCtx.lineTo(15, 22);
	demoCtx.lineTo(25, 21);
	demoCtx.closePath();
	demoCtx.fillStyle = "#ffffff";
	demoCtx.fill();
	demoCtx.strokeStyle = "#09090b";
	demoCtx.lineWidth = 2.5;
	demoCtx.stroke();
	demoCtx.restore();
}

function drawBackground(targetCtx, w, h) {
	targetCtx.save();
	if (state.bgBlur > 0) {
		targetCtx.filter = `blur(${state.bgBlur * (w / 600)}px)`;
	}
	const bleed = state.bgBlur > 0 ? state.bgBlur * 2.5 : 0;

	if (state.bgType === "wallpaper") {
		const img = loadWallpaper(state.bgValue);
		if (img && img.complete && img.naturalWidth > 0) {
			const imgRatio = img.naturalWidth / img.naturalHeight;
			const canvasRatio = w / h;
			let dw;
			let dh;
			if (imgRatio > canvasRatio) {
				dh = h + bleed * 2;
				dw = dh * imgRatio;
			} else {
				dw = w + bleed * 2;
				dh = dw / imgRatio;
			}
			targetCtx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
		} else {
			const grad = targetCtx.createLinearGradient(0, 0, w, h);
			grad.addColorStop(0, "#1e293b");
			grad.addColorStop(1, "#0f172a");
			targetCtx.fillStyle = grad;
			targetCtx.fillRect(-bleed, -bleed, w + bleed * 2, h + bleed * 2);
		}
	} else if (state.bgType === "gradient") {
		const g = GRADIENTS.find((item) => item.id === state.bgValue) || GRADIENTS[0];
		const grad = targetCtx.createLinearGradient(0, 0, w, h);
		g.stops.forEach((stop, i) => grad.addColorStop(i / (g.stops.length - 1), stop));
		targetCtx.fillStyle = grad;
		targetCtx.fillRect(-bleed, -bleed, w + bleed * 2, h + bleed * 2);
	} else {
		targetCtx.fillStyle = state.bgValue || "#09090b";
		targetCtx.fillRect(-bleed, -bleed, w + bleed * 2, h + bleed * 2);
	}
	targetCtx.restore();
}

function renderComposite(targetCtx, w, h, timeSec) {
	drawBackground(targetCtx, w, h);

	let src = null;
	let srcW = 16;
	let srcH = 9;
	if (mediaMode === "demo") {
		renderDemoFrame(timeSec);
		src = demoCanvas;
		srcW = demoCanvas.width;
		srcH = demoCanvas.height;
	} else if (mediaMode === "video" && video.readyState >= 2) {
		src = video;
		srcW = video.videoWidth || 16;
		srcH = video.videoHeight || 9;
	}

	if (src) {
		const pad = (state.padding / 100) * Math.min(w, h);
		const availW = Math.max(16, w - pad * 2);
		const availH = Math.max(16, h - pad * 2);
		const srcRatio = srcW / srcH;
		let dw;
		let dh;
		if (availW / availH > srcRatio) {
			dh = availH;
			dw = dh * srcRatio;
		} else {
			dw = availW;
			dh = dw / srcRatio;
		}
		const dx = (w - dw) / 2;
		const dy = (h - dh) / 2;
		const radius = state.radius * (w / 960);

		// Drop shadow
		if (state.shadow > 0) {
			targetCtx.save();
			roundRectPath(targetCtx, dx, dy, dw, dh, radius);
			targetCtx.shadowColor = `rgba(0, 0, 0, ${(state.shadow / 100) * 0.72})`;
			targetCtx.shadowBlur = (state.shadow / 100) * 64 * (w / 960);
			targetCtx.shadowOffsetY = (state.shadow / 100) * 20 * (w / 960);
			targetCtx.fillStyle = "#000";
			targetCtx.fill();
			targetCtx.restore();
		}

		// Video clipped to rounded frame with smooth zoom
		const zoom = getZoomState(timeSec);
		targetCtx.save();
		roundRectPath(targetCtx, dx, dy, dw, dh, radius);
		targetCtx.clip();

		const zW = dw * zoom.scale;
		const zH = dh * zoom.scale;
		const offsetX = dx - (zW - dw) * zoom.fx;
		const offsetY = dy - (zH - dh) * zoom.fy;
		targetCtx.drawImage(src, offsetX, offsetY, zW, zH);
		targetCtx.restore();

		// Inset subtle border
		if (state.border > 0) {
			targetCtx.save();
			roundRectPath(targetCtx, dx, dy, dw, dh, radius);
			targetCtx.lineWidth = state.border * (w / 960) * 1.4;
			targetCtx.strokeStyle = "rgba(255, 255, 255, 0.24)";
			targetCtx.stroke();
			targetCtx.restore();
		}
	}

	// Timed captions overlay
	const activeCaption = state.captions.find(
		(c) => c.text.trim() && timeSec >= c.start && timeSec <= c.end,
	);
	if (activeCaption) {
		const fontSize = Math.max(16, Math.round(h * 0.044));
		targetCtx.save();
		targetCtx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Inter", sans-serif`;
		const text = activeCaption.text.trim();
		const maxTextW = w * 0.84;
		const measuredW = Math.min(maxTextW, targetCtx.measureText(text).width);
		const px = fontSize * 0.72;
		const py = fontSize * 0.42;
		const bw = measuredW + px * 2;
		const bh = fontSize + py * 2;
		const bx = (w - bw) / 2;
		const by = h - bh - h * 0.065;

		roundRectPath(targetCtx, bx, by, bw, bh, fontSize * 0.55);
		targetCtx.fillStyle = "rgba(10, 10, 14, 0.82)";
		targetCtx.fill();
		targetCtx.strokeStyle = "rgba(255, 255, 255, 0.16)";
		targetCtx.lineWidth = 1.5;
		targetCtx.stroke();

		targetCtx.fillStyle = "#ffffff";
		targetCtx.textAlign = "center";
		targetCtx.textBaseline = "middle";
		targetCtx.fillText(text, w / 2, by + bh / 2 + 1, maxTextW);
		targetCtx.restore();
	}

	// Focus indicator when picking zoom focus
	if (pickingZoomId) {
		const z = state.zooms.find((item) => item.id === pickingZoomId);
		if (z) {
			const pad = (state.padding / 100) * Math.min(w, h);
			const availW = w - pad * 2;
			const availH = h - pad * 2;
			const rx = pad + z.fx * availW;
			const ry = pad + z.fy * availH;
			targetCtx.save();
			targetCtx.beginPath();
			targetCtx.arc(rx, ry, 22, 0, Math.PI * 2);
			targetCtx.strokeStyle = "#3b82f6";
			targetCtx.lineWidth = 4;
			targetCtx.stroke();
			targetCtx.beginPath();
			targetCtx.arc(rx, ry, 5, 0, Math.PI * 2);
			targetCtx.fillStyle = "#ffffff";
			targetCtx.fill();
			targetCtx.restore();
		}
	}
}

function getTrimBounds() {
	if (duration <= 0) return { start: 0, end: 0 };
	return {
		start: clamp(state.trimStart, 0, duration - 0.1),
		end: clamp(state.trimEnd, 0.1, duration),
	};
}

function renderLoop(ts) {
	if (!lastFrameTs) lastFrameTs = ts;
	const dt = (ts - lastFrameTs) / 1000;
	lastFrameTs = ts;

	const { w, h } = getCanvasSize(false);
	if (canvas.width !== w || canvas.height !== h) {
		canvas.width = w;
		canvas.height = h;
	}

	if (isPlaying && duration > 0) {
		const bounds = getTrimBounds();
		if (mediaMode === "demo") {
			currentTime += dt * state.playbackRate;
			if (currentTime >= bounds.end) currentTime = bounds.start;
		} else if (mediaMode === "video") {
			currentTime = video.currentTime;
			if (currentTime >= bounds.end) {
				video.currentTime = bounds.start;
				currentTime = bounds.start;
			}
		}
		updateTimeReadout();
	}

	renderComposite(ctx, w, h, currentTime);
	requestAnimationFrame(renderLoop);
}

function updateTimeReadout() {
	timeCurrent.textContent = formatTime(currentTime);
	timeTotal.textContent = formatTime(duration);
	const pct = duration > 0 ? clamp((currentTime / duration) * 100, 0, 100) : 0;
	timelinePlayhead.style.left = `${pct}%`;
}

function syncTimelineUI() {
	const bounds = getTrimBounds();
	const startPct = duration > 0 ? (bounds.start / duration) * 100 : 0;
	const endPct = duration > 0 ? (bounds.end / duration) * 100 : 100;

	trimMaskLeft.style.width = `${startPct}%`;
	trimMaskRight.style.width = `${100 - endPct}%`;
	handleTrimStart.style.left = `${startPct}%`;
	handleTrimEnd.style.left = `${endPct}%`;
	handleTrimStart.setAttribute("aria-valuenow", String(Math.round(startPct)));
	handleTrimEnd.setAttribute("aria-valuenow", String(Math.round(endPct)));

	const clipLen = Math.max(0, bounds.end - bounds.start);
	trimSummary.textContent =
		duration > 0
			? `${formatTime(bounds.start)} – ${formatTime(bounds.end)} (${clipLen.toFixed(1)}s)`
			: "Full clip";

	timelineZoomLayer.innerHTML = "";
	timelineCaptionLayer.innerHTML = "";
	if (duration > 0) {
		for (const z of state.zooms) {
			const pill = document.createElement("div");
			pill.className = "tl-zoom-pill";
			pill.style.left = `${clamp((z.start / duration) * 100, 0, 100)}%`;
			pill.style.width = `${Math.max(2, ((z.end - z.start) / duration) * 100)}%`;
			timelineZoomLayer.appendChild(pill);
		}
		for (const c of state.captions) {
			const pill = document.createElement("div");
			pill.className = "tl-caption-pill";
			pill.style.left = `${clamp((c.start / duration) * 100, 0, 100)}%`;
			pill.style.width = `${Math.max(2, ((c.end - c.start) / duration) * 100)}%`;
			timelineCaptionLayer.appendChild(pill);
		}
	}
	updateTimeReadout();
}

function setPlaying(playing) {
	if (duration <= 0) return;
	isPlaying = playing;
	const bounds = getTrimBounds();
	if (mediaMode === "video") {
		if (playing) {
			if (video.currentTime < bounds.start || video.currentTime >= bounds.end) {
				video.currentTime = bounds.start;
			}
			video.playbackRate = state.playbackRate;
			video.muted = state.muted;
			void video.play().catch(() => {
				isPlaying = false;
				syncPlayIcon();
			});
		} else {
			video.pause();
		}
	} else if (mediaMode === "demo" && playing) {
		if (currentTime < bounds.start || currentTime >= bounds.end) {
			currentTime = bounds.start;
		}
	}
	syncPlayIcon();
}

function syncPlayIcon() {
	$("playPauseIcon").innerHTML = isPlaying
		? '<path fill="currentColor" d="M6 5h4v14H6zm8 0h4v14h-4z"/>'
		: '<path fill="currentColor" d="M8 5v14l11-7z"/>';
}

function seekTo(sec) {
	if (duration <= 0) return;
	currentTime = clamp(sec, 0, duration);
	if (mediaMode === "video") {
		video.currentTime = currentTime;
	}
	updateTimeReadout();
}

// Media loading
function loadDemoClip() {
	stopCamera();
	setPlaying(false);
	mediaMode = "demo";
	duration = 12;
	currentTime = 0;
	state.trimStart = 0;
	state.trimEnd = 12;
	state.zooms = [{ id: "z-demo", start: 2.2, end: 5.8, scale: 1.65, fx: 0.35, fy: 0.38 }];
	state.captions = [
		{ id: "c-demo", start: 0.8, end: 4.5, text: "Smooth zooms & framing on mobile" },
		{ id: "c-demo2", start: 5.4, end: 9.8, text: "Tap Export to save & share" },
	];
	projectTitle.textContent = "Demo Walkthrough";
	sourceOverlay.hidden = true;
	syncAllUI();
	setPlaying(true);
}

function loadVideoFile(fileOrBlob, title) {
	stopCamera();
	setPlaying(false);
	const url = URL.createObjectURL(fileOrBlob);
	video.src = url;
	video.load();
	mediaMode = "video";
	projectTitle.textContent = title || "Untitled Clip";
	video.onloadedmetadata = () => {
		duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
		currentTime = 0;
		state.trimStart = 0;
		state.trimEnd = duration;
		state.zooms = [];
		state.captions = [];
		sourceOverlay.hidden = true;
		syncAllUI();
	};
}

// Camera recording
async function openCamera() {
	if (!navigator.mediaDevices?.getUserMedia) {
		alert("Camera recording is not supported on this browser.");
		return;
	}
	try {
		cameraStream = await navigator.mediaDevices.getUserMedia({
			video: { facingMode: cameraFacing },
			audio: true,
		});
		cameraPreview.srcObject = cameraStream;
		recorderOverlay.hidden = false;
	} catch (err) {
		alert(`Could not access camera: ${err.message}`);
	}
}

function stopCamera() {
	if (recordTimerId) {
		clearInterval(recordTimerId);
		recordTimerId = null;
	}
	if (cameraRecorder && cameraRecorder.state !== "inactive") {
		cameraRecorder.stop();
	}
	cameraRecorder = null;
	if (cameraStream) {
		cameraStream.getTracks().forEach((t) => t.stop());
		cameraStream = null;
	}
	cameraPreview.srcObject = null;
	recorderOverlay.hidden = true;
	$("btnToggleRecord").classList.remove("recording");
	$("recordTimer").textContent = "00:00";
}

function toggleCameraRecord() {
	if (cameraRecorder && cameraRecorder.state === "recording") {
		cameraRecorder.stop();
		return;
	}
	if (!cameraStream) return;
	cameraChunks = [];
	const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
		? "video/webm;codecs=vp9,opus"
		: MediaRecorder.isTypeSupported("video/mp4")
			? "video/mp4"
			: "video/webm";
	cameraRecorder = new MediaRecorder(cameraStream, { mimeType: mime });
	cameraRecorder.ondataavailable = (e) => {
		if (e.data && e.data.size > 0) cameraChunks.push(e.data);
	};
	cameraRecorder.onstop = () => {
		const blob = new Blob(cameraChunks, { type: mime });
		stopCamera();
		loadVideoFile(blob, "Camera Recording");
	};
	cameraRecorder.start();
	recordStartTs = Date.now();
	$("btnToggleRecord").classList.add("recording");
	recordTimerId = setInterval(() => {
		const s = Math.floor((Date.now() - recordStartTs) / 1000);
		$("recordTimer").textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
	}, 250);
}

// Render Inspector Controls
function renderStaticGrids() {
	const wpGrid = $("wallpaperGrid");
	wpGrid.innerHTML = "";
	for (const wp of WALLPAPERS) {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "wp-swatch";
		btn.title = wp.name;
		btn.setAttribute("aria-label", wp.name);
		btn.dataset.bgType = "wallpaper";
		btn.dataset.bgValue = wp.id;
		btn.style.backgroundImage = `url("${wp.src}")`;
		btn.addEventListener("click", () =>
			commitState((s) => {
				s.bgType = "wallpaper";
				s.bgValue = wp.id;
			}),
		);
		wpGrid.appendChild(btn);
	}

	const gGrid = $("gradientGrid");
	gGrid.innerHTML = "";
	for (const g of GRADIENTS) {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "color-swatch";
		btn.setAttribute("aria-label", `Gradient ${g.id}`);
		btn.dataset.bgType = "gradient";
		btn.dataset.bgValue = g.id;
		btn.style.background = g.css;
		btn.addEventListener("click", () =>
			commitState((s) => {
				s.bgType = "gradient";
				s.bgValue = g.id;
			}),
		);
		gGrid.appendChild(btn);
	}

	const cGrid = $("colorGrid");
	cGrid.innerHTML = "";
	for (const hex of SOLIDS) {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "color-swatch";
		btn.setAttribute("aria-label", `Color ${hex}`);
		btn.dataset.bgType = "color";
		btn.dataset.bgValue = hex;
		btn.style.background = hex;
		btn.addEventListener("click", () =>
			commitState((s) => {
				s.bgType = "color";
				s.bgValue = hex;
			}),
		);
		cGrid.appendChild(btn);
	}

	const aGrid = $("aspectGrid");
	aGrid.innerHTML = "";
	for (const a of ASPECTS) {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "aspect-btn";
		btn.dataset.aspect = a.id;
		btn.innerHTML = `<span>${a.label}</span><span class="sub">${a.sub}</span>`;
		btn.addEventListener("click", () =>
			commitState((s) => {
				s.aspect = a.id;
			}),
		);
		aGrid.appendChild(btn);
	}
}

function renderZoomList() {
	const list = $("zoomList");
	list.innerHTML = "";
	if (!state.zooms.length) {
		list.innerHTML =
			'<div class="empty-state">No zoom regions yet. Tap "+ Add at playhead" to create a smooth zoom-in.</div>';
		return;
	}
	state.zooms.forEach((z, idx) => {
		const card = document.createElement("div");
		card.className = "item-card";
		const picking = pickingZoomId === z.id;
		card.innerHTML = `
			<div class="item-card-head">
				<span>Zoom ${idx + 1} · ${formatTime(z.start)}–${formatTime(z.end)}</span>
				<div class="item-card-actions">
					<button type="button" class="mini-btn ${picking ? "mini-btn-accent" : ""}" data-act="focus">${picking ? "Done" : "Focus"}</button>
					<button type="button" class="mini-btn mini-btn-danger" data-act="del">Delete</button>
				</div>
			</div>
			<label class="slider-row">
				<span class="slider-head"><span>Strength</span><output>${z.scale.toFixed(2)}x</output></span>
				<input type="range" min="1.15" max="2.6" step="0.05" value="${z.scale}" data-act="scale" />
			</label>
		`;
		card.querySelector('[data-act="focus"]').addEventListener("click", () => {
			pickingZoomId = picking ? null : z.id;
			canvas.classList.toggle("picking-focus", Boolean(pickingZoomId));
			focusHint.hidden = !pickingZoomId;
			seekTo((z.start + z.end) / 2);
			renderZoomList();
		});
		card.querySelector('[data-act="del"]').addEventListener("click", () => {
			if (pickingZoomId === z.id) {
				pickingZoomId = null;
				canvas.classList.remove("picking-focus");
				focusHint.hidden = true;
			}
			commitState((s) => {
				s.zooms = s.zooms.filter((item) => item.id !== z.id);
			});
		});
		const scaleInput = card.querySelector('[data-act="scale"]');
		const scaleOut = card.querySelector("output");
		scaleInput.addEventListener("input", () => {
			z.scale = Number(scaleInput.value);
			scaleOut.textContent = `${z.scale.toFixed(2)}x`;
		});
		list.appendChild(card);
	});
}

function renderCaptionList() {
	const list = $("captionList");
	list.innerHTML = "";
	if (!state.captions.length) {
		list.innerHTML =
			'<div class="empty-state">No captions yet. Tap "+ Add caption" to place text over your video.</div>';
		return;
	}
	state.captions.forEach((c, idx) => {
		const card = document.createElement("div");
		card.className = "item-card";
		card.innerHTML = `
			<div class="item-card-head">
				<span>Caption ${idx + 1} · ${formatTime(c.start)}–${formatTime(c.end)}</span>
				<button type="button" class="mini-btn mini-btn-danger" data-act="del">Delete</button>
			</div>
			<input type="text" class="item-input" value="${c.text.replace(/"/g, "&quot;")}" placeholder="Caption text..." />
		`;
		card.querySelector('[data-act="del"]').addEventListener("click", () => {
			commitState((s) => {
				s.captions = s.captions.filter((item) => item.id !== c.id);
			});
		});
		card.querySelector("input").addEventListener("input", (e) => {
			c.text = e.target.value;
		});
		list.appendChild(card);
	});
}

function syncAllUI() {
	// Swatch active states
	document.querySelectorAll("[data-bg-type]").forEach((el) => {
		el.classList.toggle(
			"active",
			el.dataset.bgType === state.bgType && el.dataset.bgValue === state.bgValue,
		);
	});
	document.querySelectorAll("[data-aspect]").forEach((el) => {
		el.classList.toggle("active", el.dataset.aspect === state.aspect);
	});
	document.querySelectorAll("[data-quality]").forEach((el) => {
		el.classList.toggle("active", el.dataset.quality === state.quality);
	});

	// Sliders
	$("rangeBlur").value = String(state.bgBlur);
	$("valBlur").textContent = `${state.bgBlur}px`;
	$("rangePadding").value = String(state.padding);
	$("valPadding").textContent = `${state.padding}%`;
	$("rangeRadius").value = String(state.radius);
	$("valRadius").textContent = `${state.radius}px`;
	$("rangeShadow").value = String(state.shadow);
	$("valShadow").textContent = `${state.shadow}%`;
	$("rangeBorder").value = String(state.border);
	$("valBorder").textContent = `${state.border}px`;

	$("btnSpeed").textContent = `${state.playbackRate}x`;
	$("volumeIcon").innerHTML = state.muted
		? '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M11 5L6 9H2v6h4l5 4V5zM23 9l-6 6M17 9l6 6"/>'
		: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14"/>';

	renderZoomList();
	renderCaptionList();
	syncTimelineUI();
}

function addZoomAtPlayhead() {
	if (duration <= 0) return;
	const start = clamp(currentTime, 0, Math.max(0, duration - 1.5));
	const end = clamp(start + 3, start + 0.5, duration);
	commitState((s) => {
		s.zooms.push({
			id: `z-${Date.now()}`,
			start,
			end,
			scale: 1.6,
			fx: 0.5,
			fy: 0.5,
		});
	});
	switchTab("zoom");
}

function addCaptionAtPlayhead() {
	if (duration <= 0) return;
	const start = clamp(currentTime, 0, Math.max(0, duration - 1));
	const end = clamp(start + 3, start + 0.5, duration);
	commitState((s) => {
		s.captions.push({
			id: `c-${Date.now()}`,
			start,
			end,
			text: "New caption",
		});
	});
	switchTab("captions");
}

function switchTab(tabId) {
	document.querySelectorAll(".tab-btn").forEach((btn) => {
		const active = btn.dataset.tab === tabId;
		btn.classList.toggle("active", active);
		btn.setAttribute("aria-selected", String(active));
	});
	document.querySelectorAll(".tab-panel").forEach((panel) => {
		panel.hidden = panel.dataset.panel !== tabId;
	});
}

// On-device Export via MediaRecorder + Canvas captureStream
async function startExport() {
	if (duration <= 0) return;
	setPlaying(false);
	exportBlob = null;
	$("btnExportDownload").hidden = true;
	$("btnExportShare").hidden = true;
	$("btnExportStart").disabled = true;
	$("exportProgressTrack").hidden = false;
	$("exportProgressFill").style.width = "0%";

	const { w, h } = getCanvasSize(true);
	const exportCanvas = document.createElement("canvas");
	exportCanvas.width = w;
	exportCanvas.height = h;
	const exportCtx = exportCanvas.getContext("2d");

	const candidates = [
		{ mime: "video/mp4", ext: "mp4" },
		{ mime: "video/webm;codecs=vp9,opus", ext: "webm" },
		{ mime: "video/webm;codecs=vp8,opus", ext: "webm" },
		{ mime: "video/webm", ext: "webm" },
	];
	const chosen =
		candidates.find((c) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(c.mime)) ||
		{ mime: "video/webm", ext: "webm" };
	exportMime = chosen.mime;
	exportExt = chosen.ext;

	const stream = exportCanvas.captureStream(30);
	const recorder = new MediaRecorder(stream, {
		mimeType: exportMime,
		videoBitsPerSecond: 6_000_000,
	});
	const chunks = [];
	recorder.ondataavailable = (e) => {
		if (e.data && e.data.size > 0) chunks.push(e.data);
	};

	const bounds = getTrimBounds();
	const exportDur = Math.max(0.2, bounds.end - bounds.start);
	$("exportStatus").textContent = `Rendering ${w}×${h} (${exportDur.toFixed(1)}s)...`;

	recorder.start(120);
	const startReal = performance.now();

	if (mediaMode === "video") {
		video.currentTime = bounds.start;
		video.playbackRate = 1;
		video.muted = true;
		await video.play().catch(() => {});
	}

	await new Promise((resolve) => {
		function step(now) {
			const elapsed = (now - startReal) / 1000;
			const t = bounds.start + elapsed;
			renderComposite(exportCtx, w, h, Math.min(t, bounds.end));
			const pct = clamp((elapsed / exportDur) * 100, 0, 100);
			$("exportProgressFill").style.width = `${pct}%`;
			$("exportMeta").textContent = `${Math.round(pct)}% · ${w}×${h} · ${exportExt.toUpperCase()}`;

			if (elapsed >= exportDur) {
				resolve();
				return;
			}
			requestAnimationFrame(step);
		}
		requestAnimationFrame(step);
	});

	if (mediaMode === "video") {
		video.pause();
		video.muted = state.muted;
	}

	await new Promise((resolve) => {
		recorder.onstop = resolve;
		recorder.stop();
	});

	exportBlob = new Blob(chunks, { type: exportMime });
	const url = URL.createObjectURL(exportBlob);
	const dl = $("btnExportDownload");
	dl.href = url;
	dl.download = `recordly-mobile.${exportExt}`;
	dl.hidden = false;

	if (navigator.canShare && navigator.canShare({ files: [new File([exportBlob], `recordly-mobile.${exportExt}`, { type: exportMime })] })) {
		$("btnExportShare").hidden = false;
	}

	const mb = (exportBlob.size / (1024 * 1024)).toFixed(2);
	$("exportStatus").textContent = "Export complete! Save to your device or share directly.";
	$("exportMeta").textContent = `${w}×${h} · ${mb} MB · ${exportExt.toUpperCase()}`;
	$("btnExportStart").disabled = false;
}

// Event Wiring
function bindEvents() {
	initTheme();
	renderStaticGrids();
	syncAllUI();

	$("btnTheme").addEventListener("click", () => {
		const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
		applyTheme(next);
	});
	$("btnHome").addEventListener("click", () => {
		setPlaying(false);
		sourceOverlay.hidden = false;
	});
	$("btnUndo").addEventListener("click", undo);
	$("btnRedo").addEventListener("click", redo);
	$("btnLoadDemo").addEventListener("click", loadDemoClip);
	$("btnRecordCamera").addEventListener("click", openCamera);
	$("btnCancelRecord").addEventListener("click", stopCamera);
	$("btnToggleRecord").addEventListener("click", toggleCameraRecord);
	$("btnFlipCamera").addEventListener("click", () => {
		cameraFacing = cameraFacing === "environment" ? "user" : "environment";
		stopCamera();
		void openCamera();
	});

	$("fileInput").addEventListener("change", (e) => {
		const file = e.target.files?.[0];
		if (file) loadVideoFile(file, file.name.replace(/\.[^.]+$/, ""));
		e.target.value = "";
	});

	$("btnPlayPause").addEventListener("click", () => setPlaying(!isPlaying));
	$("btnSkipBack").addEventListener("click", () => seekTo(currentTime - 3));
	$("btnSkipForward").addEventListener("click", () => seekTo(currentTime + 3));
	$("btnSpeed").addEventListener("click", () => {
		const idx = SPEEDS.indexOf(state.playbackRate);
		state.playbackRate = SPEEDS[(idx + 1) % SPEEDS.length];
		if (mediaMode === "video") video.playbackRate = state.playbackRate;
		syncAllUI();
	});
	$("btnMute").addEventListener("click", () => {
		state.muted = !state.muted;
		if (mediaMode === "video") video.muted = state.muted;
		syncAllUI();
	});

	$("btnQuickZoom").addEventListener("click", addZoomAtPlayhead);
	$("btnAddZoom").addEventListener("click", addZoomAtPlayhead);
	$("btnQuickCaption").addEventListener("click", addCaptionAtPlayhead);
	$("btnAddCaption").addEventListener("click", addCaptionAtPlayhead);

	// Tabs
	document.querySelectorAll(".tab-btn").forEach((btn) => {
		btn.addEventListener("click", () => switchTab(btn.dataset.tab));
	});

	// Sliders
	const wireSlider = (id, outId, key, fmt) => {
		const input = $(id);
		input.addEventListener("input", () => {
			state[key] = Number(input.value);
			$(outId).textContent = fmt(state[key]);
		});
		input.addEventListener("change", () => {
			history.push(cloneState());
			syncHistoryButtons();
		});
	};
	wireSlider("rangeBlur", "valBlur", "bgBlur", (v) => `${v}px`);
	wireSlider("rangePadding", "valPadding", "padding", (v) => `${v}%`);
	wireSlider("rangeRadius", "valRadius", "radius", (v) => `${v}px`);
	wireSlider("rangeShadow", "valShadow", "shadow", (v) => `${v}%`);
	wireSlider("rangeBorder", "valBorder", "border", (v) => `${v}px`);

	// Presets & quality
	document.querySelectorAll("[data-preset]").forEach((btn) => {
		btn.addEventListener("click", () =>
			commitState((s) => Object.assign(s, PRESETS[btn.dataset.preset])),
		);
	});
	document.querySelectorAll("[data-quality]").forEach((btn) => {
		btn.addEventListener("click", () =>
			commitState((s) => {
				s.quality = btn.dataset.quality;
			}),
		);
	});

	// Preview focus picking
	canvas.addEventListener("pointerdown", (e) => {
		if (!pickingZoomId) return;
		const rect = canvas.getBoundingClientRect();
		const nx = clamp((e.clientX - rect.left) / rect.width, 0.1, 0.9);
		const ny = clamp((e.clientY - rect.top) / rect.height, 0.1, 0.9);
		const z = state.zooms.find((item) => item.id === pickingZoomId);
		if (z) {
			z.fx = nx;
			z.fy = ny;
		}
	});

	// Timeline scrubbing & trim handles
	let dragMode = null;
	const pointerToTime = (clientX) => {
		const rect = timelineTrack.getBoundingClientRect();
		return clamp((clientX - rect.left) / rect.width, 0, 1) * duration;
	};
	handleTrimStart.addEventListener("pointerdown", (e) => {
		e.stopPropagation();
		dragMode = "start";
		handleTrimStart.setPointerCapture(e.pointerId);
	});
	handleTrimEnd.addEventListener("pointerdown", (e) => {
		e.stopPropagation();
		dragMode = "end";
		handleTrimEnd.setPointerCapture(e.pointerId);
	});
	timelineTrack.addEventListener("pointerdown", (e) => {
		dragMode = "scrub";
		timelineTrack.setPointerCapture(e.pointerId);
		seekTo(pointerToTime(e.clientX));
	});
	const onPointerMove = (e) => {
		if (!dragMode || duration <= 0) return;
		const t = pointerToTime(e.clientX);
		if (dragMode === "start") {
			state.trimStart = clamp(t, 0, state.trimEnd - 0.5);
			syncTimelineUI();
		} else if (dragMode === "end") {
			state.trimEnd = clamp(t, state.trimStart + 0.5, duration);
			syncTimelineUI();
		} else {
			seekTo(t);
		}
	};
	const onPointerUp = () => {
		dragMode = null;
	};
	timelineTrack.addEventListener("pointermove", onPointerMove);
	handleTrimStart.addEventListener("pointermove", onPointerMove);
	handleTrimEnd.addEventListener("pointermove", onPointerMove);
	timelineTrack.addEventListener("pointerup", onPointerUp);
	handleTrimStart.addEventListener("pointerup", onPointerUp);
	handleTrimEnd.addEventListener("pointerup", onPointerUp);

	// Export dialog
	$("btnExport").addEventListener("click", () => {
		if (duration <= 0) {
			sourceOverlay.hidden = false;
			return;
		}
		exportDialog.showModal();
	});
	$("btnExportClose").addEventListener("click", () => exportDialog.close());
	$("btnExportStart").addEventListener("click", () => void startExport());
	$("btnExportDownload").addEventListener("click", async (e) => {
		if (!exportBlob || !window.RecordlyBridge?.saveVideo) return;
		e.preventDefault();
		const reader = new FileReader();
		reader.onloadend = () => {
			const result = String(reader.result || "");
			const comma = result.indexOf(",");
			const base64 = comma >= 0 ? result.slice(comma + 1) : result;
			const safeBase = (projectTitle.textContent || "recordly-mobile")
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, "-")
				.replace(/^-|-$/g, "");
			const fileName = `${safeBase || "recordly-mobile"}-${Date.now()}.${exportExt}`;
			window.RecordlyBridge.saveVideo(base64, fileName, exportMime);
		};
		reader.readAsDataURL(exportBlob);
	});
	$("btnExportShare").addEventListener("click", async () => {
		if (!exportBlob) return;
		const file = new File([exportBlob], `recordly-mobile.${exportExt}`, { type: exportMime });
		try {
			await navigator.share({ files: [file], title: projectTitle.textContent });
		} catch {
			// User canceled share sheet
		}
	});

	// Service worker (skip inside bundled Android APK wrapper)
	if ("serviceWorker" in navigator && !window.RecordlyBridge) {
		void navigator.serviceWorker.register("./sw.js").catch(() => undefined);
	}

	requestAnimationFrame(renderLoop);
}

bindEvents();
