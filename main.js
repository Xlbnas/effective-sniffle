// ===== 外观配置：改文字、颜色、字体时优先改这里 =====
const LOOK = {
  text: "TRAE",
  backgroundColor: "#42f58a",
  textColor: "#000000",
  fontFamily: 'Inter, "Arial Black", sans-serif',
  fontWeight: 900,
  textScale: 1.12,
  textPaddingX: 0.04,
  glitchShadowColor: "rgba(15, 143, 73, 0.55)",
};

// ===== 错位动效配置（按参考尺寸等比缩放，改手感优先调比例） =====
const EFFECT_SCALE = 2;

const GLITCH = {
  referenceWidth: 1200,
  referenceHeight: 160,
  referenceTextRatio: 0.78,
  textWidthInfluence: 0.35,
  sliceHeightRatio: 8 / 160,
  segmentWidthRatio: 32 / 1200,
  influenceRadiusXRatio: (44 / 1200) * EFFECT_SCALE,
  influenceRadiusYRatio: (24 / 160) * EFFECT_SCALE,
  maxOffsetXRatio: (120 / 1200) * EFFECT_SCALE,
  maxOffsetYRatio: (18 / 160) * EFFECT_SCALE,
  shadowOffsetThresholdRatio: (16 / 1200) * EFFECT_SCALE,
  motionGainX: 3.6 * EFFECT_SCALE,
  motionGainY: 1.1 * EFFECT_SCALE,
  decay: 0.82,
};

const banner = document.querySelector(".glitch-banner");
const canvas = document.querySelector(".glitch-banner__canvas");
const scrollTopButton = document.querySelector("[data-scroll-top]");

if (!banner || !canvas) {
  throw new Error("Glitch banner markup is missing.");
}

banner.style.backgroundColor = LOOK.backgroundColor;

const context = canvas.getContext("2d", { alpha: false });
const sourceCanvas = document.createElement("canvas");
const sourceContext = sourceCanvas.getContext("2d", { alpha: true });

const pointer = {
  x: -9999,
  y: -9999,
  prevX: -9999,
  prevY: -9999,
  active: false,
};

let deviceRatio = 1;
let sourceWidth = 0;
let sourceHeight = 0;
let segmentOffsets = [];
let animationFrame = 0;
let metrics = createMetrics(1200, 160, 160, 936);

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round(value) {
  return Math.round(value);
}

function createMetrics(width, height, fontSize, textWidth) {
  const widthScale = width / GLITCH.referenceWidth;
  const heightScale = height / GLITCH.referenceHeight;
  const fontScale = fontSize / (GLITCH.referenceHeight * LOOK.textScale);
  const textRatio = textWidth / width;
  const textRatioScale = clamp(
    textRatio / GLITCH.referenceTextRatio,
    0.75,
    1.35,
  );
  const horizontalScale =
    widthScale * (1 - GLITCH.textWidthInfluence) +
    widthScale * textRatioScale * GLITCH.textWidthInfluence;
  const motionScale = Math.sqrt(horizontalScale * fontScale);

  return {
    fontSize,
    textWidth,
    sliceHeight: Math.max(4, round(height * GLITCH.sliceHeightRatio)),
    segmentWidth: Math.max(12, round(width * GLITCH.segmentWidthRatio)),
    influenceRadiusX: width * GLITCH.influenceRadiusXRatio * horizontalScale,
    influenceRadiusY: fontSize * GLITCH.influenceRadiusYRatio * fontScale,
    maxOffsetX: width * GLITCH.maxOffsetXRatio * motionScale,
    maxOffsetY: fontSize * GLITCH.maxOffsetYRatio * fontScale,
    shadowOffsetThreshold: width * GLITCH.shadowOffsetThresholdRatio * motionScale,
  };
}

function getSliceCount() {
  return Math.ceil(sourceHeight / metrics.sliceHeight);
}

function getSegmentCount(width = banner.clientWidth) {
  return Math.ceil(width / metrics.segmentWidth);
}

function fitFontSize(width, height) {
  const maxWidth = width * (1 - LOOK.textPaddingX * 2);
  let size = Math.round(height * LOOK.textScale);

  while (size > 12) {
    sourceContext.font = `${LOOK.fontWeight} ${size}px ${LOOK.fontFamily}`;
    if (sourceContext.measureText(LOOK.text).width <= maxWidth) {
      return size;
    }
    size -= 2;
  }

  return size;
}

function resize() {
  const width = banner.clientWidth;
  const height = banner.clientHeight;
  deviceRatio = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = Math.floor(width * deviceRatio);
  canvas.height = Math.floor(height * deviceRatio);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  context.setTransform(deviceRatio, 0, 0, deviceRatio, 0, 0);
  context.imageSmoothingEnabled = false;

  sourceWidth = width;
  sourceHeight = height;
  sourceCanvas.width = Math.floor(sourceWidth * deviceRatio);
  sourceCanvas.height = Math.floor(sourceHeight * deviceRatio);
  sourceContext.setTransform(deviceRatio, 0, 0, deviceRatio, 0, 0);
  sourceContext.imageSmoothingEnabled = false;

  drawSource();
  segmentOffsets = Array.from({ length: getSegmentCount(width) * getSliceCount() }, () => ({
    x: 0,
    y: 0,
  }));
}

function drawSource() {
  sourceContext.clearRect(0, 0, sourceWidth, sourceHeight);
  sourceContext.fillStyle = LOOK.backgroundColor;
  sourceContext.fillRect(0, 0, sourceWidth, sourceHeight);

  const fontSize = fitFontSize(sourceWidth, sourceHeight);
  sourceContext.fillStyle = LOOK.textColor;
  sourceContext.textBaseline = "middle";
  sourceContext.textAlign = "center";
  sourceContext.font = `${LOOK.fontWeight} ${fontSize}px ${LOOK.fontFamily}`;
  sourceContext.fillText(LOOK.text, sourceWidth * 0.5, sourceHeight * 0.5);

  const textWidth = sourceContext.measureText(LOOK.text).width;
  metrics = createMetrics(sourceWidth, sourceHeight, fontSize, textWidth);
}

function getInfluence(segmentCenterX, sliceCenterY) {
  if (!pointer.active) {
    return 0;
  }

  const distanceX = Math.abs(segmentCenterX - pointer.x);
  const distanceY = Math.abs(sliceCenterY - pointer.y);
  const influenceX = clamp(1 - distanceX / metrics.influenceRadiusX, 0, 1);
  const influenceY = clamp(1 - distanceY / metrics.influenceRadiusY, 0, 1);

  return influenceX * influenceY;
}

function updateSegments() {
  const width = banner.clientWidth;
  const segmentCount = getSegmentCount(width);
  const sliceCount = getSliceCount();
  const deltaX =
    pointer.active && pointer.prevX > -9000 ? pointer.x - pointer.prevX : 0;
  const deltaY =
    pointer.active && pointer.prevY > -9000 ? pointer.y - pointer.prevY : 0;

  for (let sliceIndex = 0; sliceIndex < sliceCount; sliceIndex += 1) {
    const sliceCenterY = sliceIndex * metrics.sliceHeight + metrics.sliceHeight * 0.5;

    for (let segmentIndex = 0; segmentIndex < segmentCount; segmentIndex += 1) {
      const segmentCenterX = segmentIndex * metrics.segmentWidth + metrics.segmentWidth * 0.5;
      const influence = getInfluence(segmentCenterX, sliceCenterY);
      const targetX =
        influence * clamp(deltaX * GLITCH.motionGainX, -metrics.maxOffsetX, metrics.maxOffsetX);
      const targetY =
        influence * clamp(deltaY * GLITCH.motionGainY, -metrics.maxOffsetY, metrics.maxOffsetY);
      const offsetIndex = sliceIndex * segmentCount + segmentIndex;
      const current = segmentOffsets[offsetIndex];

      current.x = current.x * GLITCH.decay + targetX * (1 - GLITCH.decay);
      current.y = current.y * GLITCH.decay + targetY * (1 - GLITCH.decay);
    }
  }

  if (pointer.active) {
    pointer.prevX = pointer.x;
    pointer.prevY = pointer.y;
  }
}

function drawSlice(sliceIndex, segmentCount) {
  const sourceY = sliceIndex * metrics.sliceHeight;
  const sliceHeight = Math.min(metrics.sliceHeight, sourceHeight - sourceY);

  for (let segmentIndex = 0; segmentIndex < segmentCount; segmentIndex += 1) {
    const segmentX = segmentIndex * metrics.segmentWidth;
    const segmentWidth = Math.min(metrics.segmentWidth, banner.clientWidth - segmentX);
    const offsetIndex = sliceIndex * segmentCount + segmentIndex;
    const { x: offsetX, y: offsetY } = segmentOffsets[offsetIndex];

    context.save();
    context.beginPath();
    context.rect(segmentX, sourceY, segmentWidth, sliceHeight);
    context.clip();

    context.drawImage(
      sourceCanvas,
      0,
      sourceY * deviceRatio,
      sourceCanvas.width,
      sliceHeight * deviceRatio,
      offsetX,
      sourceY + offsetY,
      sourceWidth,
      sliceHeight,
    );

    if (Math.abs(offsetX) > metrics.shadowOffsetThreshold) {
      context.fillStyle = LOOK.glitchShadowColor;
      context.fillRect(segmentX + offsetX * 0.35, sourceY, Math.abs(offsetX) * 0.45, sliceHeight);
    }

    context.restore();
  }
}

function render() {
  const width = banner.clientWidth;
  const segmentCount = getSegmentCount(width);

  updateSegments();

  context.fillStyle = LOOK.backgroundColor;
  context.fillRect(0, 0, width, banner.clientHeight);

  for (let sliceIndex = 0; sliceIndex < getSliceCount(); sliceIndex += 1) {
    drawSlice(sliceIndex, segmentCount);
  }

  animationFrame = window.requestAnimationFrame(render);
}

function setPointer(clientX, clientY) {
  const bounds = banner.getBoundingClientRect();
  const nextX = clientX - bounds.left;
  const nextY = clientY - bounds.top;

  if (!pointer.active) {
    pointer.prevX = nextX;
    pointer.prevY = nextY;
  }

  pointer.x = nextX;
  pointer.y = nextY;
  pointer.active = true;
}

banner.addEventListener("pointerenter", (event) => {
  banner.setPointerCapture(event.pointerId);
  setPointer(event.clientX, event.clientY);
});

banner.addEventListener("pointermove", (event) => {
  setPointer(event.clientX, event.clientY);
});

banner.addEventListener("pointerleave", () => {
  pointer.active = false;
  pointer.x = -9999;
  pointer.y = -9999;
  pointer.prevX = -9999;
  pointer.prevY = -9999;
});

window.addEventListener("resize", resize);

scrollTopButton?.addEventListener("click", () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
});

document.fonts.ready.then(() => {
  resize();
  window.cancelAnimationFrame(animationFrame);
  render();
});
