import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Camera,
  CameraOff,
  Crosshair,
  Eye,
  Hand,
  Layers,
  Lock,
  Move,
  QrCode,
  RotateCcw,
  ScanLine,
  Sparkles,
  Video,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BoardId,
  DEFAULT_VIEW_ROTATIONS,
  DemoAnimation,
  DemoState,
  HardwareComponentSpec,
  ViewerMode,
  ViewPreset,
} from '@shared/types';
import { HARDWARE_BOARDS } from '../data/boards';
import {
  applyHighlightAndSpotlight,
  buildHardwareBoardScene,
  BuiltBoardScene,
  updateBoardAnimation,
} from '../three/boardBuilders';
import {
  CardDetectionResult,
  detectTrackingCard,
  generateTrackingCardDataUrl,
} from '../ar/trackingCard';

interface HardwareViewportProps {
  demoState: DemoState;
  viewerMode: ViewerMode;
  onViewerModeChange: (mode: ViewerMode) => void;
  interactive: boolean;
  isGuidedLocked?: boolean;
  onDemoStateChange: (patch: Partial<DemoState>) => void;
  onSelectComponent: (componentId: string | null) => void;
  onResetView: () => void;
  onSwitchToExplore?: () => void;
}

type ArStatus = 'inactive' | 'requesting' | 'scanning' | 'card-locked' | 'manual-placed' | 'error';

interface LocalArPlacement {
  x: number;
  y: number;
  z: number;
  roll: number;
  tiltX: number;
  tiltY: number;
  scaleMult: number;
}

const DEFAULT_AR_PLACEMENT: LocalArPlacement = {
  x: 0,
  y: -0.25,
  z: 0,
  roll: 0,
  tiltX: 0,
  tiltY: 0,
  scaleMult: 0.72,
};

export const HardwareViewport: React.FC<HardwareViewportProps> = ({
  demoState,
  viewerMode,
  onViewerModeChange,
  interactive,
  isGuidedLocked = false,
  onDemoStateChange,
  onSelectComponent,
  onResetView,
  onSwitchToExplore,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Refs synced to animation loop to avoid tearing down Three.js on state updates
  const demoStateRef = useRef<DemoState>(demoState);
  demoStateRef.current = demoState;
  const viewerModeRef = useRef<ViewerMode>(viewerMode);
  viewerModeRef.current = viewerMode;
  const interactiveRef = useRef<boolean>(interactive);
  interactiveRef.current = interactive;

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const hoveredIdRef = useRef<string | null>(null);
  hoveredIdRef.current = hoveredId;

  const [lockedNotice, setLockedNotice] = useState(false);
  const [arStatus, setArStatus] = useState<ArStatus>('inactive');
  const [arErrorMessage, setArErrorMessage] = useState<string | null>(null);
  const [arManualLock, setArManualLock] = useState(false);
  const arManualLockRef = useRef(false);
  arManualLockRef.current = arManualLock;

  const [showCardModal, setShowCardModal] = useState(false);
  const [cardDetectCorners, setCardDetectCorners] = useState<CardDetectionResult['corners']>();
  const [floatingLabelPos, setFloatingLabelPos] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });

  // Independent local AR placement (never overwritten by teacher sync or Guided/Explore toggle!)
  const localArRef = useRef<LocalArPlacement>({ ...DEFAULT_AR_PLACEMENT });
  const targetArRef = useRef<LocalArPlacement>({ ...DEFAULT_AR_PLACEMENT });
  const arStatusRef = useRef<ArStatus>('inactive');
  arStatusRef.current = arStatus;

  const cardDataUrl = useMemo(() => {
    if (typeof document === 'undefined') return '';
    return generateTrackingCardDataUrl();
  }, []);

  const boardSpec = HARDWARE_BOARDS[demoState.boardId];
  const selectedSpec: HardwareComponentSpec | null = useMemo(() => {
    if (!demoState.selectedComponentId) return null;
    return boardSpec.components.find((c) => c.id === demoState.selectedComponentId) || null;
  }, [boardSpec, demoState.selectedComponentId]);

  const hoveredSpec: HardwareComponentSpec | null = useMemo(() => {
    if (!hoveredId) return null;
    return boardSpec.components.find((c) => c.id === hoveredId) || null;
  }, [boardSpec, hoveredId]);

  // Camera stream lifecycle for AR Mode
  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;

    if (viewerMode !== 'ar') {
      setArStatus('inactive');
      setArErrorMessage(null);
      setCardDetectCorners(undefined);
      return;
    }

    async function startCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setArStatus('error');
        setArErrorMessage(
          'Browser camera API is unavailable in this context (requires HTTPS or localhost). Switch to Digital 3D Viewer.',
        );
        return;
      }

      setArStatus('requesting');
      setArErrorMessage(null);

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        setArStatus(arManualLockRef.current ? 'manual-placed' : 'scanning');
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : 'Camera permission denied or no camera found.';
        setArStatus('error');
        setArErrorMessage(
          `Camera unavailable (${msg}). You can grant camera permission or switch to Digital 3D Viewer Mode.`,
        );
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [viewerMode]);

  // Tracking Card scanner loop in AR Mode
  useEffect(() => {
    if (viewerMode !== 'ar') return;
    if (!workCanvasRef.current) {
      workCanvasRef.current = document.createElement('canvas');
    }

    let timer: number | undefined;
    let lostFrames = 0;

    const tick = () => {
      const video = videoRef.current;
      const workCanvas = workCanvasRef.current;
      if (video && workCanvas && video.readyState >= 2 && !arManualLockRef.current) {
        const res = detectTrackingCard(video, workCanvas);
        if (res.detected) {
          lostFrames = 0;
          setArStatus('card-locked');
          setCardDetectCorners(res.corners);
          // Map normalized frame center & card size to local AR anchor coordinates
          targetArRef.current = {
            x: res.normX * 3.8,
            y: res.normY * 2.4,
            z: Math.max(-4.5, Math.min(2.0, (res.normSize - 0.32) * 8.0)),
            roll: -res.rollRad * 0.45,
            tiltX: res.tiltX * 0.55,
            tiltY: res.tiltY * 0.55,
            scaleMult: Math.max(0.42, Math.min(1.35, res.normSize * 2.4)),
          };
        } else {
          lostFrames++;
          if (lostFrames > 18 && arStatusRef.current === 'card-locked') {
            setArStatus('scanning');
            setCardDetectCorners(undefined);
          }
        }
      }
      timer = window.setTimeout(tick, 75);
    };

    timer = window.setTimeout(tick, 200);
    return () => {
      if (timer) window.clearTimeout(timer);
    };
  }, [viewerMode]);

  // Main Three.js Scene & Board Lifecycle
  const sceneObjectsRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    arAnchorGroup: THREE.Group;
    boardPivot: THREE.Group;
    studioGrid: THREE.GridHelper;
    built: BuiltBoardScene | null;
    currentBoardId: BoardId | null;
    selectionRing: THREE.Mesh;
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      100,
    );
    camera.position.set(0, 0, 10.5);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    // Lighting rig
    const ambient = new THREE.AmbientLight(0xdbeafe, 0.9);
    scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x0f172a, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
    keyLight.position.set(5, 9, 7);
    keyLight.castShadow = true;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.75);
    rimLight.position.set(-6, -4, -5);
    scene.add(rimLight);

    const studioGrid = new THREE.GridHelper(18, 24, 0x1e3a5f, 0x0f1f38);
    studioGrid.position.y = -3.1;
    scene.add(studioGrid);

    const arAnchorGroup = new THREE.Group();
    scene.add(arAnchorGroup);

    const boardPivot = new THREE.Group();
    arAnchorGroup.add(boardPivot);

    // Selection highlight ring
    const ringGeo = new THREE.RingGeometry(0.18, 0.25, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    const selectionRing = new THREE.Mesh(ringGeo, ringMat);
    selectionRing.visible = false;
    boardPivot.add(selectionRing);

    sceneObjectsRef.current = {
      scene,
      camera,
      renderer,
      arAnchorGroup,
      boardPivot,
      studioGrid,
      built: null,
      currentBoardId: null,
      selectionRing,
    };

    // Pointer interaction state
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let isDragging = false;
    let isMovingAr = false;
    let dragDistance = 0;
    let lastX = 0;
    let lastY = 0;
    let lastSyncEmit = 0;

    // Smooth logical visual state (interpolates cleanly when following Teacher!)
    const currentRot = { ...demoStateRef.current.rotation };
    let currentZoom = demoStateRef.current.zoom;

    const getPointerCoords = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const pickComponentAt = (clientX: number, clientY: number): string | null => {
      const obj = sceneObjectsRef.current;
      if (!obj?.built) return null;
      getPointerCoords(clientX, clientY);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(obj.built.interactiveMeshes, false);
      if (hits.length > 0) {
        return (hits[0].object.userData.componentId as string) || null;
      }
      return null;
    };

    const showLockedFeedback = () => {
      setLockedNotice(true);
      window.setTimeout(() => setLockedNotice(false), 2000);
    };

    const onPointerDown = (e: PointerEvent) => {
      lastX = e.clientX;
      lastY = e.clientY;
      dragDistance = 0;

      // Shift+Drag or right-click drag in AR mode moves local AR placement even in Guided Mode!
      if (viewerModeRef.current === 'ar' && (e.shiftKey || e.button === 2)) {
        isMovingAr = true;
        setArManualLock(true);
        setArStatus('manual-placed');
        renderer.domElement.setPointerCapture(e.pointerId);
        return;
      }

      isDragging = true;
      renderer.domElement.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      if (isMovingAr) {
        dragDistance += Math.hypot(dx, dy);
        targetArRef.current.x = Math.max(-4, Math.min(4, targetArRef.current.x + dx * 0.012));
        targetArRef.current.y = Math.max(-2.8, Math.min(2.8, targetArRef.current.y - dy * 0.012));
        return;
      }

      if (isDragging) {
        dragDistance += Math.hypot(dx, dy);
        if (!interactiveRef.current) {
          if (dragDistance > 12) showLockedFeedback();
          return;
        }
        currentRot.y += dx * 0.0085;
        currentRot.x = Math.max(-Math.PI, Math.min(Math.PI, currentRot.x + dy * 0.0085));

        const now = performance.now();
        if (now - lastSyncEmit > 32) {
          lastSyncEmit = now;
          onDemoStateChange({
            rotation: { ...currentRot },
            viewPreset: 'perspective',
          });
        }
        return;
      }

      // Hover raycast
      const hitId = pickComponentAt(e.clientX, e.clientY);
      if (hitId !== hoveredIdRef.current) {
        setHoveredId(hitId);
      }
      renderer.domElement.style.cursor = hitId ? 'pointer' : interactiveRef.current ? 'grab' : 'default';
    };

    const onPointerUp = (e: PointerEvent) => {
      if (isMovingAr) {
        isMovingAr = false;
        try { renderer.domElement.releasePointerCapture(e.pointerId); } catch {}
        return;
      }

      if (isDragging) {
        isDragging = false;
        try { renderer.domElement.releasePointerCapture(e.pointerId); } catch {}

        if (dragDistance < 6) {
          // Click/tap selection
          if (!interactiveRef.current) {
            showLockedFeedback();
            return;
          }
          const hitId = pickComponentAt(e.clientX, e.clientY);
          onSelectComponent(hitId);
        } else if (interactiveRef.current) {
          onDemoStateChange({
            rotation: { ...currentRot },
          });
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!interactiveRef.current) {
        showLockedFeedback();
        return;
      }
      const nextZoom = Math.max(0.45, Math.min(2.4, currentZoom - e.deltaY * 0.001));
      currentZoom = nextZoom;
      onDemoStateChange({ zoom: Number(nextZoom.toFixed(3)) });
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let rafId = 0;
    const tempVec = new THREE.Vector3();

    const animate = (nowMs: number) => {
      rafId = requestAnimationFrame(animate);
      const timeSec = nowMs * 0.001;
      const state = demoStateRef.current;
      const obj = sceneObjectsRef.current;
      if (!obj) return;

      // Rebuild board geometry if boardId changed
      if (obj.currentBoardId !== state.boardId) {
        if (obj.built) {
          obj.boardPivot.remove(obj.built.group);
          obj.built.dispose();
        }
        const built = buildHardwareBoardScene(state.boardId);
        obj.boardPivot.add(built.group);
        obj.built = built;
        obj.currentBoardId = state.boardId;
      }

      // Toggle studio grid visibility (hidden in AR Camera Mode so real room shows through!)
      const isAr = viewerModeRef.current === 'ar';
      obj.studioGrid.visible = !isAr;

      // Smoothly interpolate AR local anchor vs centered 3D studio anchor
      if (isAr) {
        const l = localArRef.current;
        const t = targetArRef.current;
        l.x += (t.x - l.x) * 0.16;
        l.y += (t.y - l.y) * 0.16;
        l.z += (t.z - l.z) * 0.16;
        l.roll += (t.roll - l.roll) * 0.16;
        l.tiltX += (t.tiltX - l.tiltX) * 0.16;
        l.tiltY += (t.tiltY - l.tiltY) * 0.16;
        l.scaleMult += (t.scaleMult - l.scaleMult) * 0.16;

        obj.arAnchorGroup.position.set(l.x, l.y, l.z);
        obj.arAnchorGroup.rotation.set(l.tiltX, l.tiltY, l.roll);
        obj.arAnchorGroup.scale.setScalar(l.scaleMult);
      } else {
        obj.arAnchorGroup.position.lerp(new THREE.Vector3(0, 0, 0), 0.18);
        obj.arAnchorGroup.rotation.set(0, 0, 0);
        obj.arAnchorGroup.scale.setScalar(1);
      }

      // Smoothly track logical rotation & zoom
      if (!isDragging || !interactiveRef.current) {
        currentRot.x += (state.rotation.x - currentRot.x) * 0.18;
        currentRot.y += (state.rotation.y - currentRot.y) * 0.18;
        currentRot.z += (state.rotation.z - currentRot.z) * 0.18;
      }
      currentZoom += (state.zoom - currentZoom) * 0.18;

      obj.boardPivot.rotation.set(currentRot.x, currentRot.y, currentRot.z);
      obj.boardPivot.scale.setScalar(currentZoom);

      // Highlighting, Teacher Spotlight & Animations
      if (obj.built) {
        applyHighlightAndSpotlight(
          obj.built,
          state.selectedComponentId,
          hoveredIdRef.current,
          state.spotlightEnabled,
          timeSec,
        );
        updateBoardAnimation(obj.built, state.activeAnimation, timeSec);
      }

      // Position 3D selection ring & project floating label
      const spec = HARDWARE_BOARDS[state.boardId];
      const activeComp = state.selectedComponentId
        ? spec.components.find((c) => c.id === state.selectedComponentId)
        : null;

      if (activeComp) {
        obj.selectionRing.visible = true;
        obj.selectionRing.position.set(
          activeComp.anchor[0],
          activeComp.anchor[1] + 0.08,
          activeComp.anchor[2],
        );
        obj.selectionRing.lookAt(camera.position);
        const s = 0.85 + 0.15 * Math.sin(timeSec * 5);
        obj.selectionRing.scale.setScalar(s);

        tempVec.set(activeComp.anchor[0], activeComp.anchor[1] + 0.2, activeComp.anchor[2]);
        obj.boardPivot.localToWorld(tempVec);
        tempVec.project(camera);

        const cw = container.clientWidth;
        const ch = container.clientHeight;
        const sx = (tempVec.x * 0.5 + 0.5) * cw;
        const sy = (-tempVec.y * 0.5 + 0.5) * ch;
        const inFront = tempVec.z < 1 && sx > 20 && sx < cw - 20 && sy > 20 && sy < ch - 20;
        setFloatingLabelPos({ x: sx, y: sy, visible: inFront });
      } else {
        obj.selectionRing.visible = false;
        setFloatingLabelPos((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      sceneObjectsRef.current?.built?.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [onDemoStateChange, onSelectComponent]);

  const applyViewPreset = (preset: ViewPreset) => {
    if (!interactive) return;
    onDemoStateChange({
      viewPreset: preset,
      rotation: { ...DEFAULT_VIEW_ROTATIONS[preset] },
    });
  };

  const adjustZoom = (delta: number) => {
    if (!interactive) return;
    const next = Math.max(0.45, Math.min(2.4, Number((demoState.zoom + delta).toFixed(2))));
    onDemoStateChange({ zoom: next });
  };

  const handlePlaceInView = () => {
    setArManualLock(true);
    targetArRef.current = {
      x: 0,
      y: -0.15,
      z: 0,
      roll: 0,
      tiltX: 0,
      tiltY: 0,
      scaleMult: 0.78,
    };
    setArStatus('manual-placed');
    setCardDetectCorners(undefined);
  };

  const handleRescanCard = () => {
    setArManualLock(false);
    setArStatus('scanning');
  };

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl border border-slate-800/80 bg-[#050912]">
      {/* Studio Backdrop Gradient in 3D Mode */}
      {viewerMode === '3d' && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 42%, rgba(14, 165, 233, 0.14) 0%, rgba(15, 23, 42, 0.45) 48%, rgba(5, 9, 18, 0.96) 100%)',
          }}
        />
      )}

      {/* Live Webcam Feed in AR Mode */}
      <video
        ref={videoRef}
        playsInline
        muted
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
          viewerMode === 'ar' && arStatus !== 'error' ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      {/* Detected Tracking Card Bounding Polygon Overlay */}
      {viewerMode === 'ar' && cardDetectCorners && cardDetectCorners.length === 4 && (
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
          <polygon
            points={cardDetectCorners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ')}
            fill="rgba(34, 211, 238, 0.12)"
            stroke="#22d3ee"
            strokeWidth="0.45"
          />
        </svg>
      )}

      {/* Three.js Canvas Mount */}
      <div ref={containerRef} className="relative z-10 h-full w-full touch-none" />

      {/* Top-Left Viewer Mode Switcher (AR Mode <-> Digital 3D Viewer) & Board Badge */}
      <div className="pointer-events-auto absolute left-3 top-3 z-20 flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-xl border border-slate-700/80 bg-slate-900/85 p-1 backdrop-blur-md shadow-lg">
          <button
            type="button"
            onClick={() => onViewerModeChange('3d')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              viewerMode === '3d'
                ? 'bg-cyan-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            3D Viewer
          </button>
          <button
            type="button"
            onClick={() => onViewerModeChange('ar')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              viewerMode === 'ar'
                ? 'bg-emerald-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            AR Camera
          </button>
        </div>

        {/* Synchronized / Exploration Pill */}
        {isGuidedLocked ? (
          <div className="flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-950/75 px-3 py-1.5 text-xs font-medium text-cyan-200 backdrop-blur-md">
            <Lock className="h-3.5 w-3.5 text-cyan-400" />
            Following Teacher (Read-only)
          </div>
        ) : (
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-200 backdrop-blur-md">
            <Hand className="h-3.5 w-3.5 text-amber-400" />
            Interactive Controls Active
          </div>
        )}
      </div>

      {/* Top-Right View Presets (Front / Rear / Top / 3D) */}
      <div className="pointer-events-auto absolute right-3 top-3 z-20 flex flex-wrap items-center gap-1.5">
        {(['perspective', 'front', 'rear', 'top'] as ViewPreset[]).map((preset) => (
          <button
            key={preset}
            type="button"
            disabled={!interactive}
            onClick={() => applyViewPreset(preset)}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium capitalize transition backdrop-blur-md ${
              demoState.viewPreset === preset
                ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                : 'border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-slate-600 hover:text-white'
            } ${!interactive ? 'cursor-not-allowed opacity-50' : ''}`}
          >
            {preset === 'perspective' ? '3D Angle' : `${preset} View`}
          </button>
        ))}
      </div>

      {/* AR Mode Status & Local Placement Controls */}
      {viewerMode === 'ar' && (
        <div className="pointer-events-auto absolute left-3 top-14 z-20 mt-1 flex max-w-md flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-950/85 px-3 py-2 text-xs backdrop-blur-md">
            {arStatus === 'requesting' && (
              <span className="flex items-center gap-2 text-amber-300">
                <Video className="h-3.5 w-3.5 animate-pulse" />
                Requesting camera permission...
              </span>
            )}
            {arStatus === 'scanning' && (
              <span className="flex items-center gap-2 text-cyan-300">
                <ScanLine className="h-3.5 w-3.5 animate-pulse" />
                Scanning for AR Tracking Card... (or Place in View)
              </span>
            )}
            {arStatus === 'card-locked' && (
              <span className="flex items-center gap-2 text-emerald-300 font-medium">
                <Crosshair className="h-3.5 w-3.5" />
                Tracking Card Locked — Local AR Anchored
              </span>
            )}
            {arStatus === 'manual-placed' && (
              <span className="flex items-center gap-2 text-sky-300">
                <Move className="h-3.5 w-3.5" />
                Placed locally in AR (Shift+Drag to reposition)
              </span>
            )}
            {arStatus === 'error' && (
              <div className="flex flex-col gap-2 text-rose-300">
                <div className="flex items-center gap-2 font-medium">
                  <CameraOff className="h-4 w-4 shrink-0" />
                  <span>{arErrorMessage}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onViewerModeChange('3d')}
                  className="w-fit rounded-lg bg-cyan-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                >
                  Switch to 3D Viewer Mode
                </button>
              </div>
            )}

            {arStatus !== 'error' && arStatus !== 'requesting' && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={handlePlaceInView}
                  className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25"
                >
                  Place in View
                </button>
                <button
                  type="button"
                  onClick={handleRescanCard}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25"
                >
                  Re-scan Card
                </button>
                <button
                  type="button"
                  onClick={() => setShowCardModal(true)}
                  className="flex items-center gap-1 rounded-lg border border-slate-600 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                >
                  <QrCode className="h-3 w-3" />
                  Tracking Card
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Floating 3D-Projected Label for Selected Pin / Component */}
      {selectedSpec && floatingLabelPos.visible && (
        <div
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full pb-3 transition-transform duration-75"
          style={{ left: `${floatingLabelPos.x}px`, top: `${floatingLabelPos.y}px` }}
        >
          <div className="flex items-center gap-2 rounded-xl border border-cyan-400/70 bg-slate-950/90 px-3 py-1.5 shadow-[0_0_24px_rgba(34,211,238,0.35)] backdrop-blur-md">
            <span className="h-2.5 w-2.5 rounded-full bg-cyan-400 animate-pulse" />
            <div>
              <div className="text-xs font-bold text-white leading-tight">{selectedSpec.shortLabel}</div>
              <div className="text-[10px] text-cyan-300 leading-tight max-w-[190px] truncate">
                {selectedSpec.primaryFunction}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hover Tooltip */}
      {hoveredSpec && hoveredSpec.id !== demoState.selectedComponentId && (
        <div className="pointer-events-none absolute bottom-16 left-1/2 z-20 -translate-x-1/2 rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-1 text-xs text-slate-200 backdrop-blur-md">
          <span className="font-semibold text-cyan-300">{hoveredSpec.shortLabel}</span>
          <span className="mx-1.5 text-slate-500">•</span>
          <span>{hoveredSpec.name}</span>
        </div>
      )}

      {/* Guided Mode Lock Toast */}
      {lockedNotice && isGuidedLocked && (
        <div className="pointer-events-auto absolute left-1/2 top-16 z-30 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-amber-500/50 bg-slate-950/95 px-4 py-2.5 text-xs text-amber-200 shadow-2xl backdrop-blur-md">
          <Lock className="h-4 w-4 text-amber-400 shrink-0" />
          <span>Guided Mode follows the teacher.</span>
          {onSwitchToExplore && (
            <button
              type="button"
              onClick={onSwitchToExplore}
              className="rounded-lg bg-amber-500 px-2.5 py-1 font-semibold text-slate-950 hover:bg-amber-400"
            >
              Explore Independently
            </button>
          )}
        </div>
      )}

      {/* Bottom Controls Bar */}
      <div className="pointer-events-auto absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-1.5 text-[11px] text-slate-400 backdrop-blur-md">
          <Eye className="h-3.5 w-3.5 text-cyan-400" />
          <span>
            {interactive
              ? 'Drag to rotate • Scroll to zoom • Click any pin or IC'
              : 'Synced live to Teacher demonstration'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/85 p-1 backdrop-blur-md">
          <button
            type="button"
            disabled={!interactive}
            onClick={() => adjustZoom(-0.18)}
            title="Zoom Out"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="min-w-[44px] text-center font-mono text-xs text-slate-300">
            {Math.round(demoState.zoom * 100)}%
          </span>
          <button
            type="button"
            disabled={!interactive}
            onClick={() => adjustZoom(0.18)}
            title="Zoom In"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <div className="mx-0.5 h-4 w-px bg-slate-700" />
          <button
            type="button"
            disabled={!interactive}
            onClick={onResetView}
            title="Reset Model View"
            className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* Printable / Scannable AR Tracking Card Modal */}
      {showCardModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-emerald-400" />
                <h3 className="text-base font-bold text-white">AR Reference Tracking Card</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCardModal(false)}
                className="rounded-lg bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300 hover:bg-slate-700"
              >
                Close
              </button>
            </div>
            <p className="mb-3 text-xs text-slate-300">
              Show this card on another phone/screen or print it out. Point your camera at the card to anchor the 3D IoT board in your own physical space.
            </p>
            {cardDataUrl && (
              <div className="overflow-hidden rounded-xl border border-slate-700 bg-white p-2">
                <img src={cardDataUrl} alt="CircuitSpace AR Tracking Card" className="w-full h-auto rounded" />
              </div>
            )}
            <div className="mt-4 flex justify-end gap-2">
              {cardDataUrl && (
                <a
                  href={cardDataUrl}
                  download="CircuitSpace-AR-Tracking-Card.png"
                  className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  Download PNG Card
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
