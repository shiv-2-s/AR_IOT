/**
 * Self-contained 6x6 asymmetric fiducial Tracking Card generator and real-time detector.
 * Pattern: 1-cell solid black outer border around a 4x4 interior data matrix (1 = white, 0 = black).
 * Asymmetric pattern guarantees unique 0/90/180/270 orientation recovery.
 */

// 4x4 inner pattern (1 = white cell, 0 = black cell)
// Asymmetric across all 4 rotations:
const INNER_PATTERN: number[][] = [
  [1, 0, 1, 1],
  [0, 1, 0, 0],
  [1, 1, 0, 1],
  [0, 0, 1, 0],
];

function rotateMatrix90(mat: number[][]): number[][] {
  const n = mat.length;
  const out: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      out[c][n - 1 - r] = mat[r][c];
    }
  }
  return out;
}

const ROTATED_PATTERNS: number[][][] = (() => {
  const list: number[][][] = [INNER_PATTERN];
  for (let i = 1; i < 4; i++) {
    list.push(rotateMatrix90(list[i - 1]));
  }
  return list;
})();

export interface CardDetectionResult {
  detected: boolean;
  confidence: number;
  /** Normalized frame center [-1..1] */
  normX: number;
  normY: number;
  /** Apparent normalized width of marker [0..1] */
  normSize: number;
  /** Estimated in-plane roll angle in radians */
  rollRad: number;
  /** Estimated perspective tilt from aspect/skew */
  tiltX: number;
  tiltY: number;
  /** 4 corners in normalized [0..1] canvas coordinates */
  corners?: Array<{ x: number; y: number }>;
}

/**
 * Generates a high-contrast printable/displayable PNG Data URL for the CircuitSpace AR Tracking Card.
 */
export function generateTrackingCardDataUrl(): string {
  const w = 900;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Clean white card background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  // Outer technical border
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 6;
  ctx.strokeRect(20, 20, w - 40, h - 40);

  // Corner registration ticks
  ctx.fillStyle = '#06b6d4';
  const corners = [
    [20, 20],
    [w - 44, 20],
    [20, h - 44],
    [w - 44, h - 44],
  ];
  corners.forEach(([cx, cy]) => ctx.fillRect(cx, cy, 24, 24));

  // Header
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CIRCUITSPACE AR • TRACKING CARD', w / 2, 74);

  ctx.fillStyle = '#475569';
  ctx.font = '18px sans-serif';
  ctx.fillText('Point your camera at this card to anchor the 3D IoT board locally', w / 2, 108);

  // Draw 6x6 fiducial marker centered
  const markerSize = 360;
  const cell = markerSize / 6;
  const ox = (w - markerSize) / 2;
  const oy = 148;

  // Solid black border (6x6)
  ctx.fillStyle = '#000000';
  ctx.fillRect(ox, oy, markerSize, markerSize);

  // Inner 4x4 cells
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (INNER_PATTERN[r][c] === 1) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(ox + (c + 1) * cell, oy + (r + 1) * cell, cell, cell);
      }
    }
  }

  // Footer orientation arrow
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 18px monospace';
  ctx.fillText('▲ TOP ORIENTATION • KEEP FLAT & WELL LIT ▲', w / 2, 562);
  ctx.fillStyle = '#64748b';
  ctx.font = '15px sans-serif';
  ctx.fillText('Display on another screen or print on paper — independent local AR anchor', w / 2, 594);

  return canvas.toDataURL('image/png');
}

/**
 * Lightweight real-time fiducial marker detector using Otsu-adaptive thresholding,
 * dark region bounding-box / corner estimation, and 6x6 Hamming pattern verification.
 */
export function detectTrackingCard(
  video: HTMLVideoElement,
  workCanvas: HTMLCanvasElement,
): CardDetectionResult {
  if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return { detected: false, confidence: 0, normX: 0, normY: 0, normSize: 0.3, rollRad: 0, tiltX: 0, tiltY: 0 };
  }

  const targetW = 240;
  const aspect = video.videoHeight / video.videoWidth;
  const targetH = Math.max(120, Math.round(targetW * aspect));
  if (workCanvas.width !== targetW || workCanvas.height !== targetH) {
    workCanvas.width = targetW;
    workCanvas.height = targetH;
  }

  const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { detected: false, confidence: 0, normX: 0, normY: 0, normSize: 0.3, rollRad: 0, tiltX: 0, tiltY: 0 };
  }

  ctx.drawImage(video, 0, 0, targetW, targetH);
  const img = ctx.getImageData(0, 0, targetW, targetH);
  const data = img.data;
  const total = targetW * targetH;
  const gray = new Uint8Array(total);

  // Convert to grayscale & compute histogram for Otsu threshold
  const hist = new Int32Array(256);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const luma = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
    gray[i] = luma;
    hist[luma]++;
  }

  // Otsu threshold
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let maxVar = 0;
  let threshold = 115;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      threshold = t;
    }
  }
  // Bias slightly dark to isolate marker borders cleanly
  threshold = Math.min(155, Math.max(55, threshold - 6));

  // Binary map (1 = dark pixel, 0 = bright pixel)
  const dark = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    dark[i] = gray[i] < threshold ? 1 : 0;
  }

  // Connected component labeling (4-connected) for dark regions
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);

  let bestResult: CardDetectionResult | null = null;

  for (let y = 2; y < targetH - 2; y += 2) {
    for (let x = 2; x < targetW - 2; x += 2) {
      const startIdx = y * targetW + x;
      if (dark[startIdx] === 0 || visited[startIdx]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = startIdx;
      visited[startIdx] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let count = 0;
      let sumX = 0;
      let sumY = 0;

      // Track extreme points to recover rotated corners
      let tlSum = Infinity;
      let brSum = -Infinity;
      let trDiff = -Infinity;
      let blDiff = Infinity;
      let tlx = x, tly = y, brx = x, bry = y, trx = x, try_ = y, blx = x, bly = y;

      while (head < tail) {
        const idx = queue[head++];
        const cx = idx % targetW;
        const cy = (idx - cx) / targetW;
        count++;
        sumX += cx;
        sumY += cy;

        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const s = cx + cy;
        const d = cx - cy;
        if (s < tlSum) { tlSum = s; tlx = cx; tly = cy; }
        if (s > brSum) { brSum = s; brx = cx; bry = cy; }
        if (d > trDiff) { trDiff = d; trx = cx; try_ = cy; }
        if (d < blDiff) { blDiff = d; blx = cx; bly = cy; }

        if (cx > 1) {
          const n = idx - 1;
          if (dark[n] && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
        }
        if (cx < targetW - 2) {
          const n = idx + 1;
          if (dark[n] && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
        }
        if (cy > 1) {
          const n = idx - targetW;
          if (dark[n] && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
        }
        if (cy < targetH - 2) {
          const n = idx + targetW;
          if (dark[n] && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      if (bw < 24 || bh < 24 || bw > targetW * 0.92 || bh > targetH * 0.92) continue;
      const aspectRatio = bw / bh;
      if (aspectRatio < 0.55 || aspectRatio > 1.8) continue;

      const bboxArea = bw * bh;
      const fillRatio = count / bboxArea;
      // A 6x6 marker with 8 white inner cells out of 36 has ~55-82% dark fill
      if (fillRatio < 0.28 || fillRatio > 0.88) continue;

      // Sample 6x6 grid using bilinear quad interpolation from corners (tl, tr, br, bl)
      const sampleGrid = (u: number, v: number): number => {
        const topX = tlx + (trx - tlx) * u;
        const topY = tly + (try_ - tly) * u;
        const botX = blx + (brx - blx) * u;
        const botY = bly + (bry - bly) * u;
        const px = Math.round(topX + (botX - topX) * v);
        const py = Math.round(topY + (botY - topY) * v);
        if (px < 0 || px >= targetW || py < 0 || py >= targetH) return 0;
        return gray[py * targetW + px] > threshold ? 1 : 0; // 1 = white, 0 = black
      };

      // Verify solid black outer border on 6x6 cells (border cells should mostly be 0)
      let borderErrors = 0;
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 6; c++) {
          if (r === 0 || r === 5 || c === 0 || c === 5) {
            const val = sampleGrid((c + 0.5) / 6, (r + 0.5) / 6);
            if (val !== 0) borderErrors++;
          }
        }
      }
      if (borderErrors > 3) continue;

      // Sample 4x4 inner grid
      const sampled: number[][] = Array.from({ length: 4 }, (_, r) =>
        Array.from({ length: 4 }, (__, c) => sampleGrid((c + 1.5) / 6, (r + 1.5) / 6)),
      );

      // Check against all 4 rotations of INNER_PATTERN
      let matchedRot = -1;
      let bestScore = 0;
      for (let rot = 0; rot < 4; rot++) {
        let matches = 0;
        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 4; c++) {
            if (sampled[r][c] === ROTATED_PATTERNS[rot][r][c]) matches++;
          }
        }
        if (matches > bestScore) {
          bestScore = matches;
          matchedRot = rot;
        }
      }

      // Require >= 14/16 bit matches for confident lock
      if (bestScore >= 14 && matchedRot >= 0) {
        const cx = sumX / count;
        const cy = sumY / count;
        const topDx = trx - tlx;
        const topDy = try_ - tly;
        const baseRoll = Math.atan2(topDy, topDx);
        const rollRad = baseRoll - matchedRot * (Math.PI / 2);

        const topLen = Math.hypot(trx - tlx, try_ - tly);
        const botLen = Math.hypot(brx - blx, bry - bly);
        const leftLen = Math.hypot(blx - tlx, bly - tly);
        const rightLen = Math.hypot(brx - trx, bry - try_);
        const avgSize = (topLen + botLen + leftLen + rightLen) / 4;

        const tiltX = Math.max(-0.6, Math.min(0.6, (botLen - topLen) / Math.max(1, avgSize)));
        const tiltY = Math.max(-0.6, Math.min(0.6, (rightLen - leftLen) / Math.max(1, avgSize)));

        const confidence = bestScore / 16;
        if (!bestResult || confidence > bestResult.confidence) {
          bestResult = {
            detected: true,
            confidence,
            normX: (cx / targetW) * 2 - 1,
            normY: -((cy / targetH) * 2 - 1),
            normSize: avgSize / targetW,
            rollRad,
            tiltX,
            tiltY,
            corners: [
              { x: tlx / targetW, y: tly / targetH },
              { x: trx / targetW, y: try_ / targetH },
              { x: brx / targetW, y: bry / targetH },
              { x: blx / targetW, y: bly / targetH },
            ],
          };
        }
      }
    }
  }

  return (
    bestResult || {
      detected: false,
      confidence: 0,
      normX: 0,
      normY: 0,
      normSize: 0.3,
      rollRad: 0,
      tiltX: 0,
      tiltY: 0,
    }
  );
}
