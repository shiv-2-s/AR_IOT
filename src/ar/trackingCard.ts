import * as THREE from 'three';

/**
 * Self-contained 6x6 asymmetric fiducial Tracking Card generator, detector,
 * and 6-DoF planar Homography pose estimator.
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
  /** 3D position of card center in Three.js camera space */
  positionInCamera?: THREE.Vector3;
  /** 3D orientation of card (board sits flat in X-Z with +Y normal out of card) in Three.js camera space */
  quaternionInCamera?: THREE.Quaternion;
  /** 4 ordered corners (canonical TL, TR, BR, BL) in normalized [0..1] canvas coordinates */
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

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 6;
  ctx.strokeRect(20, 20, w - 40, h - 40);

  ctx.fillStyle = '#06b6d4';
  const corners = [
    [20, 20],
    [w - 44, 20],
    [20, h - 44],
    [w - 44, h - 44],
  ];
  corners.forEach(([cx, cy]) => ctx.fillRect(cx, cy, 24, 24));

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CIRCUITSPACE AR • TRACKING CARD', w / 2, 74);

  ctx.fillStyle = '#475569';
  ctx.font = '18px sans-serif';
  ctx.fillText('Place flat on your desk — 3D IoT board anchors in world space', w / 2, 108);

  const markerSize = 360;
  const cell = markerSize / 6;
  const ox = (w - markerSize) / 2;
  const oy = 148;

  ctx.fillStyle = '#000000';
  ctx.fillRect(ox, oy, markerSize, markerSize);

  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (INNER_PATTERN[r][c] === 1) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(ox + (c + 1) * cell, oy + (r + 1) * cell, cell, cell);
      }
    }
  }

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 18px monospace';
  ctx.fillText('▲ FRONT / TOP OF CARD • KEEP FLAT & WELL LIT ▲', w / 2, 562);
  ctx.fillStyle = '#64748b';
  ctx.font = '15px sans-serif';
  ctx.fillText('Display on another screen or print on paper — move camera around it freely', w / 2, 594);

  return canvas.toDataURL('image/png');
}

/**
 * Solves an 8x8 linear system A * x = b via Gaussian elimination with partial pivoting.
 */
function solveLinear8x8(A: number[][], b: number[]): number[] | null {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-9) return null;

    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let j = col; j <= n; j++) {
      M[col][j] /= pivot;
    }

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (Math.abs(factor) < 1e-12) continue;
      for (let j = col; j <= n; j++) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Estimates 6-DoF rigid-body pose (position + orientation) of the card in Three.js camera space
 * from 4 ordered canonical corners (TL, TR, BR, BL in normalized [0..1] image coordinates).
 */
export function estimatePoseFromHomography(
  orderedCornersNorm: Array<{ x: number; y: number }>,
  aspect: number,
  fovDeg = 42,
  cardHalfSizeUnits = 3.2,
): { position: THREE.Vector3; quaternion: THREE.Quaternion } | null {
  const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));

  // Canonical card-plane corners in card coordinates (X right, Y up, Z=0)
  const objPts: Array<[number, number]> = [
    [-1, 1], // TL
    [1, 1], // TR
    [1, -1], // BR
    [-1, -1], // BL
  ];

  // Normalized camera plane coordinates at z = -1 (X right, Y up)
  const imgPts: Array<[number, number]> = orderedCornersNorm.map((p) => [
    (p.x * 2 - 1) * aspect * tanHalfFov,
    (1 - p.y * 2) * tanHalfFov,
  ]);

  // Build 8x8 DLT system for Homography H with h33 = 1
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [X, Y] = objPts[i];
    const [u, v] = imgPts[i];
    A.push([X, Y, 1, 0, 0, 0, -u * X, -u * Y]);
    b.push(u);
    A.push([0, 0, 0, X, Y, 1, -v * X, -v * Y]);
    b.push(v);
  }

  const h = solveLinear8x8(A, b);
  if (!h) return null;

  const [h11, h12, h13, h21, h22, h23, h31, h32] = h;
  const h33 = 1;

  // Map to Three.js camera space (z_cam = -depth)
  const c1 = new THREE.Vector3(h11, h21, -h31);
  const c2 = new THREE.Vector3(h12, h22, -h32);
  const tRaw = new THREE.Vector3(h13, h23, -h33);

  const n1 = c1.length();
  const n2 = c2.length();
  if (n1 < 1e-6 || n2 < 1e-6) return null;

  const lambda = 2 / (n1 + n2);
  const r1 = c1.multiplyScalar(lambda).normalize();
  const r2 = c2.multiplyScalar(lambda).addScaledVector(r1, -c2.dot(r1)).normalize();
  const r3 = new THREE.Vector3().crossVectors(r1, r2).normalize();
  r2.crossVectors(r3, r1).normalize();

  const position = tRaw.multiplyScalar(lambda * cardHalfSizeUnits);
  if (!Number.isFinite(position.z) || position.z > -1.2 || position.z < -40) {
    return null;
  }

  // Card basis: X_card = r1, Y_card = r2, Z_out = r3.
  // Board geometry sits in X-Z plane with +Y up.
  const boardBasis = new THREE.Matrix4().makeBasis(r1, r3, r2.clone().negate());
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(boardBasis);

  return { position, quaternion };
}

/**
 * Detects the 6x6 asymmetric fiducial Tracking Card in a live video frame and computes
 * its 6-DoF pose in Three.js camera space.
 */
export function detectTrackingCard(
  video: HTMLVideoElement,
  workCanvas: HTMLCanvasElement,
  viewportAspect: number,
  fovDeg = 42,
): CardDetectionResult {
  if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return { detected: false, confidence: 0 };
  }

  const targetW = 256;
  const videoAspect = video.videoHeight / video.videoWidth;
  const targetH = Math.max(120, Math.round(targetW * videoAspect));
  if (workCanvas.width !== targetW || workCanvas.height !== targetH) {
    workCanvas.width = targetW;
    workCanvas.height = targetH;
  }

  const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { detected: false, confidence: 0 };

  ctx.drawImage(video, 0, 0, targetW, targetH);
  const img = ctx.getImageData(0, 0, targetW, targetH);
  const data = img.data;
  const total = targetW * targetH;
  const gray = new Uint8Array(total);

  const hist = new Int32Array(256);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const luma = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
    gray[i] = luma;
    hist[luma]++;
  }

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
  threshold = Math.min(155, Math.max(55, threshold - 6));

  const dark = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    dark[i] = gray[i] < threshold ? 1 : 0;
  }

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);

  let bestMatch: {
    confidence: number;
    corners: Array<{ x: number; y: number }>;
  } | null = null;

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
      if (bw < 22 || bh < 22 || bw > targetW * 0.92 || bh > targetH * 0.92) continue;
      const boxAspect = bw / bh;
      if (boxAspect < 0.35 || boxAspect > 2.8) continue;

      const fillRatio = count / (bw * bh);
      if (fillRatio < 0.25 || fillRatio > 0.9) continue;

      const sampleGrid = (u: number, v: number): number => {
        const topX = tlx + (trx - tlx) * u;
        const topY = tly + (try_ - tly) * u;
        const botX = blx + (brx - blx) * u;
        const botY = bly + (bry - bly) * u;
        const px = Math.round(topX + (botX - topX) * v);
        const py = Math.round(topY + (botY - topY) * v);
        if (px < 0 || px >= targetW || py < 0 || py >= targetH) return 0;
        return gray[py * targetW + px] > threshold ? 1 : 0;
      };

      let borderErrors = 0;
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 6; c++) {
          if (r === 0 || r === 5 || c === 0 || c === 5) {
            if (sampleGrid((c + 0.5) / 6, (r + 0.5) / 6) !== 0) borderErrors++;
          }
        }
      }
      if (borderErrors > 4) continue;

      const sampled: number[][] = Array.from({ length: 4 }, (_, r) =>
        Array.from({ length: 4 }, (__, c) => sampleGrid((c + 1.5) / 6, (r + 1.5) / 6)),
      );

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

      if (bestScore >= 14 && matchedRot >= 0) {
        const rawCorners = [
          { x: tlx / targetW, y: tly / targetH },
          { x: trx / targetW, y: try_ / targetH },
          { x: brx / targetW, y: bry / targetH },
          { x: blx / targetW, y: bly / targetH },
        ];

        const vidAspect = targetW / targetH;
        const mappedCorners = rawCorners.map((c) => {
          let vx = c.x;
          let vy = c.y;
          if (vidAspect > viewportAspect) {
            const scale = vidAspect / viewportAspect;
            vx = (vx - 0.5) * scale + 0.5;
          } else {
            const scale = viewportAspect / vidAspect;
            vy = (vy - 0.5) * scale + 0.5;
          }
          return { x: vx, y: vy };
        });

        const canonicalCorners: Array<{ x: number; y: number }> = [
          mappedCorners[(4 - matchedRot) % 4],
          mappedCorners[(5 - matchedRot) % 4],
          mappedCorners[(6 - matchedRot) % 4],
          mappedCorners[(7 - matchedRot) % 4],
        ];

        const confidence = bestScore / 16;
        if (!bestMatch || confidence > bestMatch.confidence) {
          bestMatch = { confidence, corners: canonicalCorners };
        }
      }
    }
  }

  if (!bestMatch) {
    return { detected: false, confidence: 0 };
  }

  const pose = estimatePoseFromHomography(bestMatch.corners, viewportAspect, fovDeg);
  if (!pose) {
    return { detected: false, confidence: 0 };
  }

  return {
    detected: true,
    confidence: bestMatch.confidence,
    positionInCamera: pose.position,
    quaternionInCamera: pose.quaternion,
    corners: bestMatch.corners,
  };
}
