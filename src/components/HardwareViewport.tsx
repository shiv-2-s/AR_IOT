import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Eye,
  Hand,
  Layers,
  Lock,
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
import { ThemeMode } from '../lib/theme';

interface HardwareViewportProps {
  demoState: DemoState;
  viewerMode: ViewerMode;
  theme: ThemeMode;
  onViewerModeChange: (mode: ViewerMode) => void;
  interactive: boolean;
  isGuidedLocked?: boolean;
  onDemoStateChange: (patch: Partial<DemoState>) => void;
  onSelectComponent: (componentId: string | null) => void;
  onResetView: () => void;
  onSwitchToExplore?: () => void;
}

type ArStatus =
  | 'inactive'
  | 'requesting'
  | 'scanning'
  | 'card-locked'
  | 'world-held'
  | 'webxr-ready'
  | 'webxr-anchored'
  | 'error';

interface XRImageTrackingResultLike {
  index: number;
  trackingState: 'tracked' | 'emulated';
  measuredWidthInMeters: number;
  imageSpace: XRSpace;
}

interface XRFrameWithExtras extends XRFrame {
  getImageTrackingResults?: () => XRImageTrackingResultLike[];
}

const AR_CARD_WORLD_WIDTH_METERS = 0.14;
const AR_WEBXR_BOARD_SCALE = 0.028; // ~19cm wide board on desk

/**
 * Converts DeviceOrientationEvent (alpha, beta, gamma) + screen orientation into Three.js camera world quaternion.
 */
function applyDeviceOrientationToQuaternion(
  alphaDeg: number,
  betaDeg: number,
  gammaDeg: number,
  screenAngleDeg: number,
  targetQuat: THREE.Quaternion,
): void {
  const alpha = THREE.MathUtils.degToRad(alphaDeg);
  const beta = THREE.MathUtils.degToRad(betaDeg);
  const gamma = THREE.MathUtils.degToRad(gammaDeg);
  const orient = THREE.MathUtils.degToRad(screenAngleDeg);

  const euler = new THREE.Euler(beta, alpha, -gamma, 'YXZ');
  const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
  const q0 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -orient);

  targetQuat.setFromEuler(euler);
  targetQuat.multiply(q1);
  targetQuat.multiply(q0);
}

export const HardwareViewport: React.FC<HardwareViewportProps> = ({
  demoState,
  viewerMode,
  theme,
  onViewerModeChange,
  interactive,
  isGuidedLocked = false,
  onDemoStateChange,
  onSelectComponent,
  onResetView,
  onSwitchToExplore,
}) => {
  const rootOverlayRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const floatingLabelRef = useRef<HTMLDivElement>(null);

  // Refs synced to animation loop
  const demoStateRef = useRef<DemoState>(demoState);
  demoStateRef.current = demoState;
  const viewerModeRef = useRef<ViewerMode>(viewerMode);
  viewerModeRef.current = viewerMode;
  const interactiveRef = useRef<boolean>(interactive);
  interactiveRef.current = interactive;
  const onDemoStateChangeRef = useRef(onDemoStateChange);
  onDemoStateChangeRef.current = onDemoStateChange;
  const onSelectComponentRef = useRef(onSelectComponent);
  onSelectComponentRef.current = onSelectComponent;

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const hoveredIdRef = useRef<string | null>(null);
  hoveredIdRef.current = hoveredId;

  const [lockedNotice, setLockedNotice] = useState(false);
  const [arStatus, setArStatus] = useState<ArStatus>('inactive');
  const [arErrorMessage, setArErrorMessage] = useState<string | null>(null);
  const [arBarMinimized, setArBarMinimized] = useState(false);
  const [webXrSupported, setWebXrSupported] = useState(false);
  const [webXrActive, setWebXrActive] = useState(false);
  const [imuActive, setImuActive] = useState(false);

  const [showCardModal, setShowCardModal] = useState(false);
  const [cardDetectCorners, setCardDetectCorners] = useState<CardDetectionResult['corners']>();

  // World-space AR anchor state (strictly decoupled from camera transform!)
  const worldAnchorStateRef = useRef<{
    hasAnchor: boolean;
    targetPos: THREE.Vector3;
    targetQuat: THREE.Quaternion;
    manualMode: boolean;
    lastCardSeenAt: number;
  }>({
    hasAnchor: false,
    targetPos: new THREE.Vector3(0, -0.5, -8.5),
    targetQuat: new THREE.Quaternion(),
    manualMode: false,
    lastCardSeenAt: 0,
  });

  // IMU world camera orientation for non-WebXR fallback
  const imuQuatRef = useRef<THREE.Quaternion>(new THREE.Quaternion());
  const imuActiveRef = useRef<boolean>(false);
  imuActiveRef.current = imuActive;

  // WebXR session & hit-test refs
  const xrSessionRef = useRef<XRSession | null>(null);
  const xrHitTestSourceRef = useRef<XRHitTestSource | null>(null);
  const xrRefSpaceRef = useRef<XRReferenceSpace | null>(null);
  const xrLatestHitPoseRef = useRef<{ pos: THREE.Vector3; quat: THREE.Quaternion } | null>(null);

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

  // Detect WebXR immersive-ar availability on mount
  useEffect(() => {
    const xrNav = (navigator as Navigator & { xr?: XRSystem }).xr;
    if (!xrNav) {
      setWebXrSupported(false);
      return;
    }
    xrNav
      .isSessionSupported('immersive-ar')
      .then((supported) => setWebXrSupported(Boolean(supported)))
      .catch(() => setWebXrSupported(false));
  }, []);

  // DeviceOrientation IMU listener when in non-WebXR AR mode
  useEffect(() => {
    if (viewerMode !== 'ar' || webXrActive) {
      setImuActive(false);
      return;
    }

    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.alpha === null || e.beta === null || e.gamma === null) return;
      const screenAngle =
        typeof window.screen?.orientation?.angle === 'number'
          ? window.screen.orientation.angle
          : ((window as Window & { orientation?: number }).orientation ?? 0);

      applyDeviceOrientationToQuaternion(e.alpha, e.beta, e.gamma, screenAngle, imuQuatRef.current);
      if (!imuActiveRef.current) {
        setImuActive(true);
      }
    };

    window.addEventListener('deviceorientation', onOrientation, true);
    return () => {
      window.removeEventListener('deviceorientation', onOrientation, true);
    };
  }, [viewerMode, webXrActive]);

  const requestImuPermissionIfNeeded = useCallback(async () => {
    const DOE = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DOE?.requestPermission === 'function') {
      try {
        await DOE.requestPermission();
      } catch {
        // Ignore if declined
      }
    }
  }, []);

  // End WebXR session if switching back to 3D mode
  useEffect(() => {
    if (viewerMode !== 'ar' && xrSessionRef.current) {
      xrSessionRef.current.end().catch(() => {});
    }
  }, [viewerMode]);

  // Camera stream lifecycle for non-WebXR AR mode
  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;

    if (viewerMode !== 'ar' || webXrActive) {
      if (viewerMode !== 'ar') {
        setArStatus('inactive');
        setArErrorMessage(null);
        setCardDetectCorners(undefined);
        worldAnchorStateRef.current.hasAnchor = false;
        worldAnchorStateRef.current.manualMode = false;
      }
      return;
    }

    async function startCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setArStatus('error');
        setArErrorMessage(
          'Camera API unavailable (requires HTTPS or localhost). Switch to 3D Viewer Mode.',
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

        setArStatus(worldAnchorStateRef.current.hasAnchor ? 'world-held' : 'scanning');
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : 'Camera permission denied.';
        setArStatus('error');
        setArErrorMessage(
          `Camera unavailable (${msg}). Grant permission or switch to 3D Viewer.`,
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
  }, [viewerMode, webXrActive]);

  // Main Three.js Scene + WebXR + World-Space AR Loop
  const sceneObjectsRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    worldAnchorGroup: THREE.Group;
    boardPivot: THREE.Group;
    studioGrid: THREE.GridHelper;
    reticleMesh: THREE.Mesh;
    built: BuiltBoardScene | null;
    currentBoardId: BoardId | null;
    selectionRing: THREE.Mesh;
  } | null>(null);

  // Tracking Card 6-DoF Homography scanner loop (transforms marker pose into WORLD SPACE!)
  useEffect(() => {
    if (viewerMode !== 'ar' || webXrActive) return;
    if (!workCanvasRef.current) {
      workCanvasRef.current = document.createElement('canvas');
    }

    let timer: number | undefined;
    const tempMatrix = new THREE.Matrix4();

    const tick = () => {
      const video = videoRef.current;
      const workCanvas = workCanvasRef.current;
      const obj = sceneObjectsRef.current;
      const container = containerRef.current;

      if (
        video &&
        workCanvas &&
        obj &&
        container &&
        video.readyState >= 2 &&
        !worldAnchorStateRef.current.manualMode
      ) {
        const aspect = Math.max(0.4, container.clientWidth / Math.max(1, container.clientHeight));
        const res = detectTrackingCard(video, workCanvas, aspect, obj.camera.fov);

        if (res.detected && res.positionInCamera && res.quaternionInCamera) {
          setCardDetectCorners(res.corners);

          // Convert card pose from CAMERA space -> fixed WORLD space using camera.matrixWorld!
          obj.camera.updateMatrixWorld();
          tempMatrix.compose(
            res.positionInCamera,
            res.quaternionInCamera,
            new THREE.Vector3(1, 1, 1),
          );
          const worldMat = obj.camera.matrixWorld.clone().multiply(tempMatrix);
          const worldPos = new THREE.Vector3();
          const worldQuat = new THREE.Quaternion();
          const worldScale = new THREE.Vector3();
          worldMat.decompose(worldPos, worldQuat, worldScale);

          const anchor = worldAnchorStateRef.current;
          if (!anchor.hasAnchor) {
            // Initial instantiation: snap directly to world pose
            anchor.hasAnchor = true;
            anchor.targetPos.copy(worldPos);
            anchor.targetQuat.copy(worldQuat);
            obj.worldAnchorGroup.position.copy(worldPos);
            obj.worldAnchorGroup.quaternion.copy(worldQuat);
          } else {
            // Relocalize existing world anchor smoothly
            anchor.targetPos.copy(worldPos);
            anchor.targetQuat.copy(worldQuat);
          }
          anchor.lastCardSeenAt = performance.now();
          setArStatus('card-locked');
        } else {
          // Card left view: DO NOT move worldAnchorGroup — preserve last valid world pose!
          setCardDetectCorners(undefined);
          if (worldAnchorStateRef.current.hasAnchor) {
            if (performance.now() - worldAnchorStateRef.current.lastCardSeenAt > 450) {
              setArStatus('world-held');
            }
          } else {
            setArStatus('scanning');
          }
        }
      }

      timer = window.setTimeout(tick, 65);
    };

    timer = window.setTimeout(tick, 180);
    return () => {
      if (timer) window.clearTimeout(timer);
    };
  }, [viewerMode, webXrActive]);

  // Launch WebXR immersive-ar session (called on user gesture!)
  const startWebXrAr = useCallback(async () => {
    const obj = sceneObjectsRef.current;
    const xrNav = (navigator as Navigator & { xr?: XRSystem }).xr;
    if (!obj || !xrNav) return;

    try {
      setArStatus('requesting');
      setArErrorMessage(null);

      // Prepare optional Tracking Card ImageBitmap for WebXR tracked-images
      let trackedImagesOpt: Array<{ image: ImageBitmap; widthInMeters: number }> | undefined;
      if (cardDataUrl) {
        try {
          const resp = await fetch(cardDataUrl);
          const blob = await resp.blob();
          const bmp = await createImageBitmap(blob);
          trackedImagesOpt = [{ image: bmp, widthInMeters: AR_CARD_WORLD_WIDTH_METERS }];
        } catch {
          trackedImagesOpt = undefined;
        }
      }

      const sessionInit: XRSessionInit & { trackedImages?: unknown } = {
        optionalFeatures: ['local-floor', 'hit-test', 'dom-overlay', 'tracked-images'],
        domOverlay: rootOverlayRef.current ? { root: rootOverlayRef.current } : undefined,
        ...(trackedImagesOpt ? { trackedImages: trackedImagesOpt } : {}),
      };

      const session = await xrNav.requestSession('immersive-ar', sessionInit);
      xrSessionRef.current = session;
      setWebXrActive(true);
      onViewerModeChange('ar');

      obj.renderer.xr.enabled = true;
      obj.renderer.xr.setReferenceSpaceType('local');
      await obj.renderer.xr.setSession(session);

      const refSpace = await session.requestReferenceSpace('local');
      xrRefSpaceRef.current = refSpace;

      try {
        const viewerSpace = await session.requestReferenceSpace('viewer');
        if (session.requestHitTestSource) {
          xrHitTestSourceRef.current =
            (await session.requestHitTestSource({ space: viewerSpace })) || null;
        }
      } catch {
        xrHitTestSourceRef.current = null;
      }

      // Reset world anchor so user can place on desk or scan card cleanly
      worldAnchorStateRef.current.hasAnchor = false;
      worldAnchorStateRef.current.manualMode = false;
      setArStatus('webxr-ready');

      session.addEventListener('end', () => {
        xrSessionRef.current = null;
        xrHitTestSourceRef.current = null;
        xrRefSpaceRef.current = null;
        xrLatestHitPoseRef.current = null;
        obj.renderer.xr.enabled = false;
        setWebXrActive(false);
        setArStatus('scanning');
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'WebXR AR could not start.';
      setWebXrActive(false);
      onViewerModeChange('ar');
      setArErrorMessage(`World AR fallback active (${msg}). Point at Tracking Card or tap Place.`);
    }
  }, [cardDataUrl, onViewerModeChange]);

  const stopWebXrAr = useCallback(() => {
    if (xrSessionRef.current) {
      xrSessionRef.current.end().catch(() => {});
    }
  }, []);

  // Main Three.js Setup & Render Loop
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const initialW = Math.max(1, container.clientWidth);
    const initialH = Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(42, initialW / initialH, 0.02, 100);
    camera.position.set(0, 0, initialW < 640 ? 13.0 : 10.5);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initialW, initialH);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const ambient = new THREE.AmbientLight(0xdbeafe, 0.95);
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
    const gridMats = Array.isArray(studioGrid.material) ? studioGrid.material : [studioGrid.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.72;
    });
    scene.add(studioGrid);

    // WebXR Desk Surface Reticle
    const reticleGeo = new THREE.RingGeometry(0.055, 0.075, 32).rotateX(-Math.PI / 2);
    const reticleMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const reticleMesh = new THREE.Mesh(reticleGeo, reticleMat);
    reticleMesh.visible = false;
    scene.add(reticleMesh);

    // World-Space Anchor Group (NEVER parented to camera!)
    const worldAnchorGroup = new THREE.Group();
    scene.add(worldAnchorGroup);

    const boardPivot = new THREE.Group();
    boardPivot.rotation.order = 'YXZ';
    worldAnchorGroup.add(boardPivot);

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
      worldAnchorGroup,
      boardPivot,
      studioGrid,
      reticleMesh,
      built: null,
      currentBoardId: null,
      selectionRing,
    };

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const activePointers = new Map<number, { x: number; y: number }>();

    let isDragging = false;
    let dragDistance = 0;
    let lastX = 0;
    let lastY = 0;
    let lastPinchDist = 0;
    let lastSyncEmit = 0;
    let lastLocalControlAt = 0;
    let lastPropUpdatedAt = demoStateRef.current.updatedAt;

    const visualRot = { ...demoStateRef.current.rotation };
    const targetRot = { ...demoStateRef.current.rotation };
    let velX = 0;
    let velY = 0;
    let visualZoom = demoStateRef.current.zoom;
    let targetZoom = demoStateRef.current.zoom;

    const getPointerCoords = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const getActiveCamera = () => {
      if (renderer.xr.isPresenting) {
        const xrCam = renderer.xr.getCamera();
        return xrCam.cameras?.[0] ?? camera;
      }
      return camera;
    };

    const pickComponentAt = (clientX: number, clientY: number): string | null => {
      const obj = sceneObjectsRef.current;
      if (!obj?.built) return null;
      getPointerCoords(clientX, clientY);
      raycaster.setFromCamera(pointerNdc, getActiveCamera());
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

    const getTwoPointers = () => {
      const vals = Array.from(activePointers.values());
      if (vals.length < 2) return null;
      const [p1, p2] = vals;
      return {
        dist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
      };
    };

    const onPointerDown = (e: PointerEvent) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {}

      if (activePointers.size === 2) {
        isDragging = false;
        const pinch = getTwoPointers();
        if (pinch) lastPinchDist = pinch.dist;
        return;
      }

      lastX = e.clientX;
      lastY = e.clientY;
      dragDistance = 0;
      velX = 0;
      velY = 0;
      isDragging = true;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (activePointers.size === 2) {
        const pinch = getTwoPointers();
        if (pinch && lastPinchDist > 0) {
          const distDelta = pinch.dist - lastPinchDist;
          if (interactiveRef.current) {
            targetZoom = Math.max(0.45, Math.min(2.4, targetZoom + distDelta * 0.0045));
            lastLocalControlAt = performance.now();
            if (lastLocalControlAt - lastSyncEmit > 55) {
              lastSyncEmit = lastLocalControlAt;
              onDemoStateChangeRef.current({ zoom: Number(targetZoom.toFixed(3)) });
            }
          } else if (Math.abs(distDelta) > 6) {
            showLockedFeedback();
          }
          lastPinchDist = pinch.dist;
        }
        return;
      }

      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      if (isDragging) {
        dragDistance += Math.hypot(dx, dy);
        if (!interactiveRef.current) {
          if (dragDistance > 12) showLockedFeedback();
          return;
        }

        const stepY = dx * 0.0075;
        const stepX = dy * 0.0075;
        targetRot.y += stepY;
        targetRot.x = Math.max(-Math.PI, Math.min(Math.PI, targetRot.x + stepX));
        velY = velY * 0.45 + stepY * 0.55;
        velX = velX * 0.45 + stepX * 0.55;

        const now = performance.now();
        lastLocalControlAt = now;
        if (now - lastSyncEmit > 55) {
          lastSyncEmit = now;
          onDemoStateChangeRef.current({
            rotation: { ...targetRot },
            viewPreset: 'perspective',
          });
        }
        return;
      }

      if (e.pointerType === 'mouse') {
        const hitId = pickComponentAt(e.clientX, e.clientY);
        if (hitId !== hoveredIdRef.current) setHoveredId(hitId);
        renderer.domElement.style.cursor = hitId ? 'pointer' : interactiveRef.current ? 'grab' : 'default';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      try {
        renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {}

      if (isDragging) {
        isDragging = false;
        if (dragDistance < 7) {
          velX = 0;
          velY = 0;
          // In WebXR before first placement, tapping anywhere places board onto desk reticle!
          if (renderer.xr.isPresenting && !worldAnchorStateRef.current.hasAnchor && xrLatestHitPoseRef.current) {
            const anchor = worldAnchorStateRef.current;
            anchor.hasAnchor = true;
            anchor.manualMode = true;
            anchor.targetPos.copy(xrLatestHitPoseRef.current.pos);
            anchor.targetQuat.copy(xrLatestHitPoseRef.current.quat);
            sceneObjectsRef.current?.worldAnchorGroup.position.copy(anchor.targetPos);
            sceneObjectsRef.current?.worldAnchorGroup.quaternion.copy(anchor.targetQuat);
            setArStatus('webxr-anchored');
            return;
          }
          if (!interactiveRef.current) {
            showLockedFeedback();
            return;
          }
          const hitId = pickComponentAt(e.clientX, e.clientY);
          onSelectComponentRef.current(hitId);
        } else if (interactiveRef.current) {
          lastLocalControlAt = performance.now();
          onDemoStateChangeRef.current({
            rotation: { ...targetRot },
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
      targetZoom = Math.max(0.45, Math.min(2.4, targetZoom - e.deltaY * 0.001));
      lastLocalControlAt = performance.now();
      onDemoStateChangeRef.current({ zoom: Number(targetZoom.toFixed(3)) });
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

    const resizeObserver = new ResizeObserver(() => {
      if (!container || renderer.xr.isPresenting) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.position.z = w < 520 ? 13.0 : w < 768 ? 11.6 : 10.5;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let prevMs = performance.now();
    const tempVec = new THREE.Vector3();
    const zeroVec = new THREE.Vector3(0, 0, 0);
    const identityQuat = new THREE.Quaternion();

    // Use renderer.setAnimationLoop so both regular rendering AND WebXR frames run seamlessly!
    renderer.setAnimationLoop((nowMs, frame?: XRFrame) => {
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - prevMs) / 1000));
      prevMs = nowMs;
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

      // Logical Teacher / Exploration rotation & zoom state
      const hasExternalUpdate = state.updatedAt !== lastPropUpdatedAt;
      if (hasExternalUpdate) {
        lastPropUpdatedAt = state.updatedAt;
        if (!isDragging && nowMs - lastLocalControlAt > 180) {
          targetRot.x = state.rotation.x;
          targetRot.y = state.rotation.y;
          targetRot.z = state.rotation.z;
          targetZoom = state.zoom;
          velX = 0;
          velY = 0;
        }
      }

      if (!interactiveRef.current) {
        targetRot.x = state.rotation.x;
        targetRot.y = state.rotation.y;
        targetRot.z = state.rotation.z;
        targetZoom = state.zoom;
        velX = 0;
        velY = 0;
      } else if (!isDragging && (Math.abs(velX) > 0.0002 || Math.abs(velY) > 0.0002)) {
        const frameScale = dt * 60;
        targetRot.y += velY * frameScale;
        targetRot.x = Math.max(-Math.PI, Math.min(Math.PI, targetRot.x + velX * frameScale));
        const damping = Math.pow(0.89, frameScale);
        velX *= damping;
        velY *= damping;
        lastLocalControlAt = nowMs;

        if (Math.abs(velX) <= 0.0002 && Math.abs(velY) <= 0.0002) {
          velX = 0;
          velY = 0;
          onDemoStateChangeRef.current({ rotation: { ...targetRot } });
        } else if (nowMs - lastSyncEmit > 75) {
          lastSyncEmit = nowMs;
          onDemoStateChangeRef.current({ rotation: { ...targetRot } });
        }
      }

      const rotAlpha = isDragging ? 1 - Math.exp(-38 * dt) : 1 - Math.exp(-15 * dt);
      visualRot.x += (targetRot.x - visualRot.x) * rotAlpha;
      visualRot.y += (targetRot.y - visualRot.y) * rotAlpha;
      visualRot.z += (targetRot.z - visualRot.z) * rotAlpha;
      visualZoom += (targetZoom - visualZoom) * (1 - Math.exp(-16 * dt));

      const isAr = viewerModeRef.current === 'ar';
      const isXr = renderer.xr.isPresenting;
      obj.studioGrid.visible = !isAr;

      if (isXr && frame && xrRefSpaceRef.current) {
        // --- WEBXR WORLD-TRACKED AR MODE ---
        // 1. Check WebXR tracked-images if supported
        const xrExtra = frame as XRFrameWithExtras;
        if (xrExtra.getImageTrackingResults) {
          const results = xrExtra.getImageTrackingResults();
          for (const res of results) {
            const pose = frame.getPose(res.imageSpace, xrRefSpaceRef.current);
            if (pose && res.trackingState === 'tracked') {
              const p = pose.transform.position;
              const q = pose.transform.orientation;
              worldAnchorStateRef.current.hasAnchor = true;
              worldAnchorStateRef.current.targetPos.set(p.x, p.y, p.z);
              worldAnchorStateRef.current.targetQuat.set(q.x, q.y, q.z, q.w);
              setArStatus('webxr-anchored');
            }
          }
        }

        // 2. Check WebXR hit-test reticle on physical desk surfaces
        if (xrHitTestSourceRef.current) {
          const hits = frame.getHitTestResults(xrHitTestSourceRef.current);
          if (hits.length > 0) {
            const hitPose = hits[0].getPose(xrRefSpaceRef.current);
            if (hitPose) {
              const p = hitPose.transform.position;
              const q = hitPose.transform.orientation;
              xrLatestHitPoseRef.current = {
                pos: new THREE.Vector3(p.x, p.y, p.z),
                quat: new THREE.Quaternion(q.x, q.y, q.z, q.w),
              };
              obj.reticleMesh.visible = !worldAnchorStateRef.current.hasAnchor;
              obj.reticleMesh.position.set(p.x, p.y, p.z);
              obj.reticleMesh.quaternion.set(q.x, q.y, q.z, q.w);
            }
          } else {
            obj.reticleMesh.visible = false;
          }
        } else {
          obj.reticleMesh.visible = false;
        }

        // Show board once anchored in WebXR world space
        obj.worldAnchorGroup.visible = worldAnchorStateRef.current.hasAnchor;
        if (worldAnchorStateRef.current.hasAnchor) {
          obj.worldAnchorGroup.position.lerp(worldAnchorStateRef.current.targetPos, 0.25);
          obj.worldAnchorGroup.quaternion.slerp(worldAnchorStateRef.current.targetQuat, 0.25);
          obj.worldAnchorGroup.scale.setScalar(AR_WEBXR_BOARD_SCALE);
        }

        // Rest board flat on the physical desk/card in default view, while preserving teacher/student offsets!
        obj.boardPivot.rotation.set(
          visualRot.x - DEFAULT_VIEW_ROTATIONS.perspective.x,
          visualRot.y - DEFAULT_VIEW_ROTATIONS.perspective.y,
          visualRot.z,
          'YXZ',
        );
        obj.boardPivot.scale.setScalar(visualZoom);
      } else if (isAr) {
        // --- NON-WEBXR CAMERA + HOMOGRAPHY + IMU WORLD AR MODE ---
        obj.reticleMesh.visible = false;

        // Drive Three.js camera rotation from Device IMU Gyroscope so camera turns in world space!
        if (imuActiveRef.current) {
          camera.position.set(0, 0, 0);
          camera.quaternion.slerp(imuQuatRef.current, 1 - Math.exp(-18 * dt));
        } else {
          camera.position.set(0, 0, 0);
          camera.quaternion.identity();
        }

        const anchor = worldAnchorStateRef.current;
        obj.worldAnchorGroup.visible = anchor.hasAnchor;
        if (anchor.hasAnchor) {
          const arAlpha = 1 - Math.exp(-14 * dt);
          obj.worldAnchorGroup.position.lerp(anchor.targetPos, arAlpha);
          obj.worldAnchorGroup.quaternion.slerp(anchor.targetQuat, arAlpha);
          obj.worldAnchorGroup.scale.setScalar(0.85);
        }

        // Relative to card/desk plane (+Y up): flat at default perspective, rotatable via Teacher/Explore!
        obj.boardPivot.rotation.set(
          visualRot.x - DEFAULT_VIEW_ROTATIONS.perspective.x,
          visualRot.y - DEFAULT_VIEW_ROTATIONS.perspective.y,
          visualRot.z,
          'YXZ',
        );
        obj.boardPivot.scale.setScalar(visualZoom);
      } else {
        // --- DIGITAL 3D STUDIO VIEWER MODE ---
        obj.reticleMesh.visible = false;
        obj.worldAnchorGroup.visible = true;
        camera.position.set(0, 0, container.clientWidth < 520 ? 13.0 : container.clientWidth < 768 ? 11.6 : 10.5);
        camera.quaternion.copy(identityQuat);

        obj.worldAnchorGroup.position.lerp(zeroVec, 1 - Math.exp(-14 * dt));
        obj.worldAnchorGroup.quaternion.slerp(identityQuat, 1 - Math.exp(-14 * dt));
        obj.worldAnchorGroup.scale.setScalar(1);

        obj.boardPivot.rotation.set(visualRot.x, visualRot.y, visualRot.z, 'YXZ');
        obj.boardPivot.scale.setScalar(visualZoom);
      }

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

      // Selection ring + 3D-projected floating label
      const spec = HARDWARE_BOARDS[state.boardId];
      const activeComp = state.selectedComponentId
        ? spec.components.find((c) => c.id === state.selectedComponentId)
        : null;
      const activeCam = getActiveCamera();

      if (activeComp && obj.worldAnchorGroup.visible) {
        obj.selectionRing.visible = true;
        obj.selectionRing.position.set(
          activeComp.anchor[0],
          activeComp.anchor[1] + 0.08,
          activeComp.anchor[2],
        );
        activeCam.getWorldPosition(tempVec);
        obj.selectionRing.lookAt(tempVec);
        obj.selectionRing.scale.setScalar(0.85 + 0.15 * Math.sin(timeSec * 5));

        if (floatingLabelRef.current) {
          tempVec.set(activeComp.anchor[0], activeComp.anchor[1] + 0.2, activeComp.anchor[2]);
          obj.boardPivot.localToWorld(tempVec);
          tempVec.project(activeCam);

          const cw = container.clientWidth;
          const ch = container.clientHeight;
          const sx = (tempVec.x * 0.5 + 0.5) * cw;
          const sy = (-tempVec.y * 0.5 + 0.5) * ch;
          const inFront = tempVec.z < 1 && sx > 16 && sx < cw - 16 && sy > 16 && sy < ch - 16;

          if (inFront) {
            floatingLabelRef.current.style.opacity = '1';
            floatingLabelRef.current.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;
          } else {
            floatingLabelRef.current.style.opacity = '0';
          }
        }
      } else {
        obj.selectionRing.visible = false;
        if (floatingLabelRef.current) {
          floatingLabelRef.current.style.opacity = '0';
        }
      }

      renderer.render(scene, camera);
    });

    return () => {
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      sceneObjectsRef.current?.built?.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      reticleGeo.dispose();
      reticleMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const handleToggleArMode = async () => {
    await requestImuPermissionIfNeeded();
    if (webXrSupported && !webXrActive) {
      await startWebXrAr();
    } else {
      onViewerModeChange('ar');
    }
  };

  const handlePlaceInWorld = () => {
    const obj = sceneObjectsRef.current;
    const anchor = worldAnchorStateRef.current;
    if (!obj) return;

    if (webXrActive) {
      if (xrLatestHitPoseRef.current) {
        anchor.hasAnchor = true;
        anchor.manualMode = true;
        anchor.targetPos.copy(xrLatestHitPoseRef.current.pos);
        anchor.targetQuat.copy(xrLatestHitPoseRef.current.quat);
        obj.worldAnchorGroup.position.copy(anchor.targetPos);
        obj.worldAnchorGroup.quaternion.copy(anchor.targetQuat);
        setArStatus('webxr-anchored');
        return;
      }
      // Fallback in WebXR if hit-test surface hasn't locked yet: place 0.55m ahead in world space
      const xrCam = obj.renderer.xr.getCamera();
      const forward = new THREE.Vector3(0, 0, -0.55).applyQuaternion(xrCam.quaternion);
      const camPos = new THREE.Vector3().setFromMatrixPosition(xrCam.matrixWorld);
      const worldPos = camPos.add(forward);
      worldPos.y -= 0.15;
      anchor.hasAnchor = true;
      anchor.manualMode = true;
      anchor.targetPos.copy(worldPos);
      anchor.targetQuat.identity(); // Flat relative to floor (+Y up)
      obj.worldAnchorGroup.position.copy(worldPos);
      obj.worldAnchorGroup.quaternion.identity();
      setArStatus('webxr-anchored');
      return;
    }

    // Non-WebXR Camera + IMU fallback: instantiate fixed in world space 8.5 units ahead of current view, flat on horizontal desk plane!
    obj.camera.updateMatrixWorld();
    const forward = new THREE.Vector3(0, 0, -8.5).applyQuaternion(obj.camera.quaternion);
    const camPos = obj.camera.position.clone();
    const worldPos = camPos.add(forward);
    // Extract horizontal yaw so board rests flat and upright in world space
    const eulerYaw = new THREE.Euler().setFromQuaternion(obj.camera.quaternion, 'YXZ');
    const flatWorldQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, eulerYaw.y, 0, 'YXZ'));

    anchor.hasAnchor = true;
    anchor.manualMode = true;
    anchor.targetPos.copy(worldPos);
    anchor.targetQuat.copy(flatWorldQuat);
    obj.worldAnchorGroup.position.copy(worldPos);
    obj.worldAnchorGroup.quaternion.copy(flatWorldQuat);
    setArStatus('world-held');
    setCardDetectCorners(undefined);
  };

  const handleRescanCard = () => {
    worldAnchorStateRef.current.manualMode = false;
    worldAnchorStateRef.current.hasAnchor = false;
    setArStatus(webXrActive ? 'webxr-ready' : 'scanning');
  };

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

  // Sync studio grid depth contrast when switching between Light & Dark Mode
  useEffect(() => {
    const grid = sceneObjectsRef.current?.studioGrid;
    if (!grid) return;
    const mats = Array.isArray(grid.material) ? grid.material : [grid.material];
    mats.forEach((m, idx) => {
      if (m instanceof THREE.LineBasicMaterial) {
        if (theme === 'dark') {
          m.color.setHex(idx === 0 ? 0x1e3a5f : 0x0f1f38);
          m.opacity = 0.78;
        } else {
          m.color.setHex(idx === 0 ? 0x64748b : 0x94a3b8);
          m.opacity = 0.45;
        }
      }
    });
  }, [theme]);

  return (
    <div ref={rootOverlayRef} className="flex h-full w-full flex-col gap-1.5">
      {/* External Collapsible AR Bar OUTSIDE the Camera Viewport */}
      {viewerMode === 'ar' && (
        <div className="shrink-0 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs shadow-xs dark:border-neutral-800 dark:bg-[#111111]">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              {arStatus === 'requesting' && (
                <>
                  <Video className="h-3.5 w-3.5 shrink-0 text-amber-500 animate-pulse" />
                  <span className="truncate text-amber-700 dark:text-amber-200">Requesting AR camera...</span>
                </>
              )}
              {(arStatus === 'scanning' || arStatus === 'webxr-ready') && (
                <>
                  <ScanLine className="h-3.5 w-3.5 shrink-0 text-cyan-600 dark:text-cyan-300 animate-pulse" />
                  <span className="truncate text-zinc-700 dark:text-neutral-200">
                    {webXrActive
                      ? 'World AR active — point at desk or Tracking Card & tap Place'
                      : 'Point camera at Tracking Card on desk (or tap Place)'}
                  </span>
                </>
              )}
              {(arStatus === 'card-locked' || arStatus === 'webxr-anchored') && (
                <>
                  <Crosshair className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span className="truncate font-medium text-emerald-700 dark:text-emerald-300">
                    {webXrActive
                      ? 'Anchored in World Space — walk around board freely'
                      : 'Tracking Card Locked (6-DoF World Anchor)'}
                  </span>
                </>
              )}
              {arStatus === 'world-held' && (
                <>
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                  <span className="truncate text-amber-700 dark:text-amber-200">
                    Target out of view — holding world anchor{imuActive ? ' (IMU active)' : ''}
                  </span>
                </>
              )}
              {arStatus === 'error' && (
                <>
                  <CameraOff className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                  <span className="truncate text-rose-700 dark:text-rose-200">{arErrorMessage}</span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setArBarMinimized((v) => !v)}
              title={arBarMinimized ? 'Expand AR controls' : 'Minimize AR controls'}
              className="flex shrink-0 items-center gap-1 rounded-lg bg-zinc-100 px-2 py-1 text-[11px] text-zinc-700 hover:bg-zinc-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700 dark:hover:text-white"
            >
              {arBarMinimized ? (
                <>
                  <span>Controls</span>
                  <ChevronDown className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  <span>Hide</span>
                  <ChevronUp className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>

          {!arBarMinimized && arStatus !== 'requesting' && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 border-t border-zinc-200 pt-1.5 dark:border-neutral-800">
              {arStatus === 'error' ? (
                <button
                  type="button"
                  onClick={() => onViewerModeChange('3d')}
                  className="rounded-lg bg-cyan-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
                >
                  Switch to 3D Viewer
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handlePlaceInWorld}
                    className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-500/25 dark:text-sky-200"
                  >
                    {webXrActive ? 'Place on Desk' : 'Place in World'}
                  </button>
                  <button
                    type="button"
                    onClick={handleRescanCard}
                    className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-200"
                  >
                    Re-scan Card
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCardModal(true)}
                    className="flex items-center gap-1 rounded-lg border border-zinc-300 bg-zinc-100 px-2.5 py-1 text-[11px] font-medium text-zinc-800 hover:bg-zinc-200 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                  >
                    <QrCode className="h-3 w-3" />
                    Tracking Card
                  </button>
                  {webXrSupported && !webXrActive && (
                    <button
                      type="button"
                      onClick={startWebXrAr}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
                    >
                      Start World AR (WebXR)
                    </button>
                  )}
                  {webXrActive && (
                    <button
                      type="button"
                      onClick={stopWebXrAr}
                      className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-medium text-rose-700 dark:text-rose-200"
                    >
                      Exit WebXR
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Main 3D / Camera Viewport Container */}
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-zinc-200 bg-slate-200 dark:border-neutral-800 dark:bg-[#050912]">
        {viewerMode === '3d' && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                theme === 'dark'
                  ? 'radial-gradient(circle at 50% 42%, rgba(14, 165, 233, 0.14) 0%, rgba(15, 23, 42, 0.45) 48%, rgba(5, 9, 18, 0.96) 100%)'
                  : 'radial-gradient(circle at 50% 42%, #ffffff 0%, #e4e4e7 52%, #cbd5e1 100%)',
            }}
          />
        )}

        <video
          ref={videoRef}
          playsInline
          muted
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
            viewerMode === 'ar' && !webXrActive && arStatus !== 'error'
              ? 'opacity-100'
              : 'pointer-events-none opacity-0'
          }`}
        />

        {viewerMode === 'ar' && !webXrActive && cardDetectCorners && cardDetectCorners.length === 4 && (
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <polygon
              points={cardDetectCorners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ')}
              fill="rgba(34, 211, 238, 0.12)"
              stroke="#22d3ee"
              strokeWidth="0.45"
            />
          </svg>
        )}

        <div ref={containerRef} className="relative z-10 h-full w-full touch-none select-none" />

        {/* Clean Top Overlay Row */}
        <div className="pointer-events-none absolute inset-x-2.5 top-2.5 z-20 flex flex-wrap items-center justify-between gap-2 sm:inset-x-3 sm:top-3">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
            <div className="flex items-center rounded-xl border border-zinc-200 bg-white/90 p-0.5 sm:p-1 shadow-sm backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-950/85">
              <button
                type="button"
                onClick={() => {
                  stopWebXrAr();
                  onViewerModeChange('3d');
                }}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] sm:px-3 sm:py-1.5 sm:text-xs font-semibold transition ${
                  viewerMode === '3d'
                    ? 'bg-cyan-600 text-white shadow-xs dark:bg-cyan-500 dark:text-slate-950'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                3D
              </button>
              <button
                type="button"
                onClick={handleToggleArMode}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] sm:px-3 sm:py-1.5 sm:text-xs font-semibold transition ${
                  viewerMode === 'ar'
                    ? 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-black'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white'
                }`}
              >
                <Camera className="h-3.5 w-3.5" />
                AR
              </button>
            </div>

            {isGuidedLocked ? (
              <div className="flex items-center gap-1 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] sm:px-3 sm:py-1.5 sm:text-xs font-medium text-cyan-800 backdrop-blur-md dark:bg-cyan-950/75 dark:text-cyan-200">
                <Lock className="h-3 w-3 text-cyan-600 dark:text-cyan-400" />
                <span className="hidden sm:inline">Following Teacher (Read-only)</span>
                <span className="sm:hidden">Synced</span>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white/90 px-3 py-1.5 text-xs font-medium text-zinc-700 backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-950/85 dark:text-neutral-200">
                <Hand className="h-3.5 w-3.5 text-amber-500" />
                Interactive Controls Active
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex items-center gap-1">
            {(['perspective', 'front', 'rear', 'top'] as ViewPreset[]).map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={!interactive}
                onClick={() => applyViewPreset(preset)}
                className={`rounded-lg border px-2 py-1 text-[11px] sm:px-2.5 sm:py-1.5 sm:text-xs font-medium capitalize transition backdrop-blur-md ${
                  demoState.viewPreset === preset
                    ? 'border-cyan-500/70 bg-cyan-500/20 text-cyan-800 dark:border-cyan-400/70 dark:text-cyan-200'
                    : 'border-zinc-200 bg-white/90 text-zinc-700 hover:border-zinc-300 hover:text-zinc-950 dark:border-neutral-800 dark:bg-neutral-950/85 dark:text-neutral-300 dark:hover:border-neutral-700 dark:hover:text-white'
                } ${!interactive ? 'cursor-not-allowed opacity-50' : ''}`}
              >
                {preset === 'perspective' ? '3D' : preset}
              </button>
            ))}
          </div>
        </div>

        {/* Floating 3D-Projected Label */}
        <div
          ref={floatingLabelRef}
          className="pointer-events-none absolute left-0 top-0 z-20 pb-3 transition-opacity duration-150"
          style={{ opacity: 0 }}
        >
          {selectedSpec && (
            <div className="flex items-center gap-2 rounded-xl border border-zinc-300 bg-white/95 px-2.5 py-1.5 shadow-lg backdrop-blur-md dark:border-neutral-700 dark:bg-black/90">
              <span className="h-2.5 w-2.5 rounded-full bg-cyan-500 animate-pulse" />
              <div>
                <div className="text-xs font-bold leading-tight text-zinc-950 dark:text-white">
                  {selectedSpec.shortLabel}
                </div>
                <div className="max-w-[180px] truncate text-[10px] leading-tight text-zinc-600 dark:text-neutral-400">
                  {selectedSpec.primaryFunction}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Hover Tooltip */}
        {hoveredSpec && hoveredSpec.id !== demoState.selectedComponentId && (
          <div className="pointer-events-none absolute bottom-16 left-1/2 z-20 hidden -translate-x-1/2 rounded-lg border border-zinc-200 bg-white/95 px-3 py-1 text-xs text-zinc-800 shadow-md backdrop-blur-md dark:border-neutral-800 dark:bg-black/90 dark:text-neutral-200 sm:block">
            <span className="font-semibold text-zinc-950 dark:text-white">{hoveredSpec.shortLabel}</span>
            <span className="mx-1.5 text-zinc-400 dark:text-neutral-600">•</span>
            <span>{hoveredSpec.name}</span>
          </div>
        )}

        {/* Guided Mode Lock Toast */}
        {lockedNotice && isGuidedLocked && (
          <div className="pointer-events-auto absolute left-1/2 top-14 z-30 flex w-[92%] max-w-md -translate-x-1/2 items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-white/95 px-3.5 py-2 text-xs text-amber-800 shadow-2xl backdrop-blur-md dark:bg-neutral-950/95 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0 text-amber-500" />
              <span>Guided Mode follows the teacher.</span>
            </div>
            {onSwitchToExplore && (
              <button
                type="button"
                onClick={onSwitchToExplore}
                className="shrink-0 rounded-lg bg-amber-500 px-2.5 py-1 font-semibold text-black hover:bg-amber-400"
              >
                Explore
              </button>
            )}
          </div>
        )}

        {/* Bottom Controls Bar */}
        <div className="pointer-events-auto absolute bottom-2.5 left-2.5 right-2.5 z-20 flex flex-wrap items-center justify-between gap-2 sm:bottom-3 sm:left-3 sm:right-3">
          <div className="hidden items-center gap-2 rounded-xl border border-zinc-200 bg-white/90 px-3 py-1.5 text-[11px] text-zinc-600 backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-950/85 dark:text-neutral-400 sm:flex">
            <Eye className="h-3.5 w-3.5 text-zinc-800 dark:text-neutral-200" />
            <span>
              {interactive
                ? 'Drag to rotate • Scroll/pinch to zoom • Tap any pin or IC'
                : 'Synced live to Teacher demonstration'}
            </span>
          </div>

          <div className="ml-auto flex items-center gap-1 rounded-xl border border-zinc-200 bg-white/90 p-1 shadow-xs backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-950/90">
            <button
              type="button"
              disabled={!interactive}
              onClick={() => adjustZoom(-0.18)}
              title="Zoom Out"
              className="rounded-lg p-1.5 text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 disabled:opacity-40 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="min-w-[40px] text-center font-mono text-xs text-zinc-700 dark:text-neutral-300">
              {Math.round(demoState.zoom * 100)}%
            </span>
            <button
              type="button"
              disabled={!interactive}
              onClick={() => adjustZoom(0.18)}
              title="Zoom In"
              className="rounded-lg p-1.5 text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 disabled:opacity-40 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <div className="mx-0.5 h-4 w-px bg-zinc-200 dark:bg-neutral-800" />
            <button
              type="button"
              disabled={!interactive}
              onClick={onResetView}
              title="Reset Model View"
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-40 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          </div>
        </div>
      </div>

      {/* Printable / Scannable AR Tracking Card Modal */}
      {showCardModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-neutral-800 dark:bg-[#111111]">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-base font-bold text-zinc-950 dark:text-white">
                  AR Reference Tracking Card
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCardModal(false)}
                className="rounded-lg bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
              >
                Close
              </button>
            </div>
            <p className="mb-3 text-xs text-zinc-600 dark:text-neutral-300">
              Place this card flat on your desk (printed or on another screen). Scan it to anchor the 3D board in physical world space, then move your phone around to inspect every angle.
            </p>
            {cardDataUrl && (
              <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white p-2 dark:border-neutral-800">
                <img src={cardDataUrl} alt="CircuitSpace AR Tracking Card" className="h-auto w-full rounded" />
              </div>
            )}
            <div className="mt-4 flex justify-end gap-2">
              {cardDataUrl && (
                <a
                  href={cardDataUrl}
                  download="CircuitSpace-AR-Tracking-Card.png"
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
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
