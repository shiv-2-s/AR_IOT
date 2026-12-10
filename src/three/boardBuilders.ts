import * as THREE from 'three';
import { BoardId, DemoAnimation } from '@shared/types';
import { HARDWARE_BOARDS } from '../data/boards';

export interface BuiltBoardScene {
  group: THREE.Group;
  componentMeshes: Map<string, THREE.Mesh[]>;
  allMeshes: THREE.Mesh[];
  interactiveMeshes: THREE.Mesh[];
  powerFlowNodes: THREE.Mesh[];
  ledNodes: THREE.Mesh[];
  pinScanNodes: THREE.Mesh[];
  dispose: () => void;
}

interface MaterialOriginal {
  color: THREE.Color;
  emissive: THREE.Color;
  emissiveIntensity: number;
  opacity: number;
  transparent: boolean;
}

function makeMaterial(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    roughness: 0.45,
    metalness: 0.2,
    ...params,
  });
  const orig: MaterialOriginal = {
    color: mat.color.clone(),
    emissive: mat.emissive.clone(),
    emissiveIntensity: mat.emissiveIntensity,
    opacity: mat.opacity,
    transparent: mat.transparent,
  };
  mat.userData.original = orig;
  return mat;
}

function registerComponentMesh(
  map: Map<string, THREE.Mesh[]>,
  all: THREE.Mesh[],
  interactive: THREE.Mesh[],
  componentId: string | null,
  mesh: THREE.Mesh,
): void {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  all.push(mesh);
  if (componentId) {
    mesh.userData.componentId = componentId;
    interactive.push(mesh);
    const list = map.get(componentId) || [];
    list.push(mesh);
    map.set(componentId, list);
  }
}

function createCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createPcbSlab(
  width: number,
  thickness: number,
  depth: number,
  topTex: THREE.CanvasTexture,
  bottomTex: THREE.CanvasTexture,
  edgeColor: number,
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(width, thickness, depth);
  const edgeMat = makeMaterial({ color: edgeColor, roughness: 0.65, metalness: 0.1 });
  const topMat = makeMaterial({ map: topTex, roughness: 0.55, metalness: 0.12 });
  const botMat = makeMaterial({ map: bottomTex, roughness: 0.6, metalness: 0.15 });
  // BoxGeometry face order: +x, -x, +y (top), -y (bottom), +z, -z
  return new THREE.Mesh(geo, [edgeMat, edgeMat, topMat, botMat, edgeMat, edgeMat]);
}

function createMetalShield(w: number, h: number, d: number, color = 0xcbd5e1): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    makeMaterial({ color, metalness: 0.88, roughness: 0.22 }),
  );
}

function createBlackIc(w: number, h: number, d: number): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    makeMaterial({ color: 0x161b22, metalness: 0.15, roughness: 0.4 }),
  );
}

function createGoldPin(radius = 0.032, height = 0.28): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.BoxGeometry(radius * 2, height, radius * 2),
    makeMaterial({ color: 0xf5b942, metalness: 0.9, roughness: 0.25 }),
  );
}

function createTactileButton(
  componentId: string,
  map: Map<string, THREE.Mesh[]>,
  all: THREE.Mesh[],
  interactive: THREE.Mesh[],
  x: number,
  y: number,
  z: number,
  capColor = 0xe2e8f0,
): void {
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.14, 0.34),
    makeMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.35 }),
  );
  base.position.set(x, y + 0.07, z);
  registerComponentMesh(map, all, interactive, componentId, base);

  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.12, 16),
    makeMaterial({ color: capColor, roughness: 0.4, metalness: 0.1 }),
  );
  cap.position.set(x, y + 0.18, z);
  registerComponentMesh(map, all, interactive, componentId, cap);
}

function createPowerFlowNode(x: number, y: number, z: number, color = 0x22d3ee): THREE.Mesh {
  const node = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 14, 14),
    makeMaterial({
      color,
      emissive: color,
      emissiveIntensity: 1.4,
      transparent: true,
      opacity: 0,
    }),
  );
  node.position.set(x, y, z);
  node.visible = false;
  return node;
}

function buildArduinoUno(
  map: Map<string, THREE.Mesh[]>,
  all: THREE.Mesh[],
  interactive: THREE.Mesh[],
  powerFlowNodes: THREE.Mesh[],
  ledNodes: THREE.Mesh[],
  pinScanNodes: THREE.Mesh[],
): THREE.Group {
  const root = new THREE.Group();
  const pcbW = 6.86;
  const pcbT = 0.16;
  const pcbD = 5.34;

  const topTex = createCanvasTexture(1024, 800, (ctx, w, h) => {
    ctx.fillStyle = '#065f66';
    ctx.fillRect(0, 0, w, h);

    // Subtle copper trace pattern
    ctx.strokeStyle = 'rgba(20, 184, 166, 0.25)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.moveTo(220 + i * 32, 120);
      ctx.lineTo(280 + i * 28, 340);
      ctx.lineTo(480 + i * 16, 460);
      ctx.stroke();
    }

    // White silkscreen frame
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    // Branding
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText('UNO R3', 280, 295);
    ctx.font = 'bold 20px monospace';
    ctx.fillStyle = '#a5f3fc';
    ctx.fillText('ARDUINO COMPATIBLE • ATmega328P', 280, 330);

    // Header labels
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('DIGITAL (PWM~)', 460, 72);
    ctx.fillText('POWER', 410, 745);
    ctx.fillText('ANALOG IN', 705, 745);
    ctx.fillText('TX', 340, 220);
    ctx.fillText('RX', 340, 255);
    ctx.fillText('L', 340, 175);
    ctx.fillText('ON', 775, 225);

    // Pin numbers along top edge
    const digitalLabels = ['AREF', 'GND', '13', '12', '~11', '~10', '~9', '8', '7', '~6', '~5', '4', '~3', '2', 'TX1', 'RX0'];
    ctx.font = 'bold 16px monospace';
    digitalLabels.forEach((lbl, idx) => {
      ctx.fillText(lbl, 315 + idx * 38, 108);
    });
  });

  const botTex = createCanvasTexture(1024, 800, (ctx, w, h) => {
    ctx.fillStyle = '#054a50';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.25)';
    ctx.lineWidth = 5;
    for (let i = 0; i < 12; i++) {
      ctx.beginPath();
      ctx.moveTo(140, 160 + i * 44);
      ctx.lineTo(860, 160 + i * 44);
      ctx.stroke();
    }
    // DIP solder pad rows on rear
    ctx.fillStyle = '#e2e8f0';
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.arc(410 + i * 26, 420, 7, 0, Math.PI * 2);
      ctx.arc(410 + i * 26, 510, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('REAR PCB LAYER • SOLDER SIDE', 250, 250);
    ctx.font = '22px monospace';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('OPEN-SOURCE HARDWARE • 5V LOGIC', 280, 295);
  });

  const pcb = createPcbSlab(pcbW, pcbT, pcbD, topTex, botTex, 0x064e54);
  registerComponentMesh(map, all, interactive, 'uno-rear-solder', pcb);
  root.add(pcb);

  // Corner mounting holes (metallic rings)
  const holeCoords: [number, number][] = [
    [-2.05, -2.28],
    [3.05, -2.28],
    [3.05, 2.28],
    [-2.05, 2.28],
  ];
  holeCoords.forEach(([hx, hz]) => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.14, 0.04, 8, 18),
      makeMaterial({ color: 0xf5b942, metalness: 0.9, roughness: 0.25 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(hx, 0.085, hz);
    registerComponentMesh(map, all, interactive, null, ring);
    root.add(ring);
  });

  // USB-B Port (left-top)
  const usbBody = createMetalShield(1.55, 0.95, 1.18, 0xdbe4ee);
  usbBody.position.set(-2.85, 0.56, -0.95);
  registerComponentMesh(map, all, interactive, 'uno-usb', usbBody);
  root.add(usbBody);

  const usbInner = createBlackIc(0.2, 0.55, 0.78);
  usbInner.position.set(-3.58, 0.56, -0.95);
  registerComponentMesh(map, all, interactive, 'uno-usb', usbInner);
  root.add(usbInner);

  // ATmega16U2 USB Bridge square IC
  const bridgeIc = createBlackIc(0.55, 0.12, 0.55);
  bridgeIc.position.set(-1.7, 0.14, -0.95);
  registerComponentMesh(map, all, interactive, 'uno-usb', bridgeIc);
  root.add(bridgeIc);

  // DC Barrel Jack (left-bottom)
  const barrel = createBlackIc(1.42, 0.92, 0.92);
  barrel.position.set(-2.92, 0.54, 1.55);
  registerComponentMesh(map, all, interactive, 'uno-barrel', barrel);
  root.add(barrel);

  const barrelPin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.12, 0.35, 12),
    makeMaterial({ color: 0xf5b942, metalness: 0.9, roughness: 0.25 }),
  );
  barrelPin.rotation.z = Math.PI / 2;
  barrelPin.position.set(-3.55, 0.54, 1.55);
  registerComponentMesh(map, all, interactive, 'uno-barrel', barrelPin);
  root.add(barrelPin);

  // 5V Linear Voltage Regulator (SOT-223 package)
  const vregBody = createBlackIc(0.62, 0.18, 0.42);
  vregBody.position.set(-1.75, 0.17, 1.55);
  registerComponentMesh(map, all, interactive, 'uno-vreg', vregBody);
  root.add(vregBody);

  const vregTab = createMetalShield(0.32, 0.12, 0.52, 0xcbd5e1);
  vregTab.position.set(-1.75, 0.15, 1.72);
  registerComponentMesh(map, all, interactive, 'uno-vreg', vregTab);
  root.add(vregTab);

  // Decoupling capacitors beside regulator
  [-1.15, -0.75].forEach((cx) => {
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.19, 0.45, 16),
      makeMaterial({ color: 0xcbd5e1, metalness: 0.8, roughness: 0.25 }),
    );
    cap.position.set(cx, 0.3, 1.45);
    registerComponentMesh(map, all, interactive, 'uno-vreg', cap);
    root.add(cap);
  });

  // ATmega328P 28-pin DIP Microcontroller
  const mcuSocket = new THREE.Mesh(
    new THREE.BoxGeometry(3.48, 0.22, 0.88),
    makeMaterial({ color: 0x1e293b, roughness: 0.6 }),
  );
  mcuSocket.position.set(0.65, 0.19, 0.55);
  registerComponentMesh(map, all, interactive, 'uno-mcu', mcuSocket);
  root.add(mcuSocket);

  const mcuChip = createBlackIc(3.26, 0.22, 0.72);
  mcuChip.position.set(0.65, 0.36, 0.55);
  registerComponentMesh(map, all, interactive, 'uno-mcu', mcuChip);
  root.add(mcuChip);

  // DIP leads along both sides of ATmega328P
  for (let i = 0; i < 14; i++) {
    const px = -0.96 + i * 0.248;
    [-0.4, 0.4].forEach((dz) => {
      const leg = createMetalShield(0.07, 0.24, 0.08, 0xd1d5db);
      leg.position.set(px, 0.24, 0.55 + dz);
      registerComponentMesh(map, all, interactive, 'uno-mcu', leg);
      root.add(leg);
    });
  }

  // 16 MHz Crystal Oscillator
  const crystal = createMetalShield(0.75, 0.22, 0.32, 0xe2e8f0);
  crystal.position.set(-1.15, 0.19, -0.35);
  registerComponentMesh(map, all, interactive, 'uno-crystal', crystal);
  root.add(crystal);

  // Reset Button (top-left)
  createTactileButton('uno-reset-btn', map, all, interactive, -2.85, 0.08, -2.0, 0xf87171);

  // Built-in L LED (D13)
  const ledL = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.12, 0.14),
    makeMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
      roughness: 0.2,
    }),
  );
  ledL.position.set(-1.1, 0.14, -1.25);
  registerComponentMesh(map, all, interactive, 'uno-led-l', ledL);
  ledNodes.push(ledL);
  root.add(ledL);

  // ON Power Green LED
  const ledOn = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.12, 0.14),
    makeMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 0.8,
      roughness: 0.2,
    }),
  );
  ledOn.position.set(2.15, 0.14, -0.8);
  registerComponentMesh(map, all, interactive, null, ledOn);
  root.add(ledOn);

  // ICSP 6-pin Header (right edge)
  const icspBase = createBlackIc(0.45, 0.14, 0.72);
  icspBase.position.set(2.85, 0.15, 0.0);
  registerComponentMesh(map, all, interactive, 'uno-icsp', icspBase);
  root.add(icspBase);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      const pin = createGoldPin(0.03, 0.28);
      pin.position.set(2.74 + r * 0.22, 0.28, -0.22 + c * 0.22);
      registerComponentMesh(map, all, interactive, 'uno-icsp', pin);
      root.add(pin);
    }
  }

  // Female pin header plastic rails (Top digital & Bottom power/analog)
  const railSpecs = [
    { x: 1.78, z: -2.28, w: 2.08 }, // D0..D7
    { x: -0.45, z: -2.28, w: 2.2 }, // D8..SCL
    { x: 0.35, z: 2.28, w: 2.05 }, // Power header
    { x: 2.1, z: 2.28, w: 1.6 }, // Analog header
  ];
  railSpecs.forEach((rail) => {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(rail.w, 0.42, 0.28),
      makeMaterial({ color: 0x111827, roughness: 0.65 }),
    );
    body.position.set(rail.x, 0.29, rail.z);
    registerComponentMesh(map, all, interactive, null, body);
    root.add(body);
  });

  // Individual selectable header pin sockets along the rails
  const unoSpec = HARDWARE_BOARDS['arduino-uno'];
  unoSpec.components.forEach((comp) => {
    if (
      comp.category === 'digital-pin' ||
      comp.category === 'analog-pin' ||
      comp.category === 'power-pin'
    ) {
      const [ax, , az] = comp.anchor;
      const socketCollar = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.46, 0.24),
        makeMaterial({ color: 0x1e293b, roughness: 0.5 }),
      );
      socketCollar.position.set(ax, 0.3, az);
      registerComponentMesh(map, all, interactive, comp.id, socketCollar);
      root.add(socketCollar);

      const goldContact = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.08, 0.09),
        makeMaterial({ color: 0xf5b942, metalness: 0.9, roughness: 0.2 }),
      );
      goldContact.position.set(ax, 0.52, az);
      registerComponentMesh(map, all, interactive, comp.id, goldContact);
      pinScanNodes.push(goldContact);
      root.add(goldContact);
    }
  });

  // Power flow animation path: Barrel/USB -> VReg -> 5V -> ATmega328P
  const flowCoords: [number, number, number][] = [
    [-2.9, 0.65, 1.55],
    [-2.2, 0.45, 1.55],
    [-1.75, 0.4, 1.55],
    [-0.7, 0.35, 1.55],
    [0.1, 0.45, 1.2],
    [0.65, 0.55, 0.55],
  ];
  flowCoords.forEach(([fx, fy, fz]) => {
    const node = createPowerFlowNode(fx, fy, fz, 0x22d3ee);
    powerFlowNodes.push(node);
    root.add(node);
  });

  return root;
}

function buildEsp32(
  map: Map<string, THREE.Mesh[]>,
  all: THREE.Mesh[],
  interactive: THREE.Mesh[],
  powerFlowNodes: THREE.Mesh[],
  ledNodes: THREE.Mesh[],
  pinScanNodes: THREE.Mesh[],
): THREE.Group {
  const root = new THREE.Group();
  const pcbW = 5.5;
  const pcbT = 0.14;
  const pcbD = 2.8;

  const topTex = createCanvasTexture(1024, 520, (ctx, w, h) => {
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, w, h);

    // Gold plated antenna keepout zone on left
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(10, 40, 120, h - 80);
    // Meander antenna trace
    ctx.strokeStyle = '#f5b942';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(115, 250);
    ctx.lineTo(45, 250);
    ctx.lineTo(45, 120);
    ctx.lineTo(85, 120);
    ctx.lineTo(85, 200);
    ctx.lineTo(115, 200);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 3;
    ctx.strokeRect(12, 12, w - 24, h - 24);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('ESP32 DEVKIT V1', 420, 270);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('Wi-Fi + BLE 3.3V', 460, 300);
    ctx.fillStyle = '#ef4444';
    ctx.fillText('EN', 870, 95);
    ctx.fillStyle = '#a855f7';
    ctx.fillText('BOOT', 860, 440);
  });

  const botTex = createCanvasTexture(1024, 520, (ctx, w, h) => {
    ctx.fillStyle = '#0b101b';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(180, 140 + i * 32);
      ctx.lineTo(880, 140 + i * 32);
      ctx.stroke();
    }
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('ESP32 REAR PINOUT & GROUND PLANE', 230, 265);
  });

  const pcb = createPcbSlab(pcbW, pcbT, pcbD, topTex, botTex, 0x0f172a);
  registerComponentMesh(map, all, interactive, 'esp32-rear-traces', pcb);
  root.add(pcb);

  // ESP-WROOM-32 Daughter PCB & Metal Shield
  const moduleBase = createBlackIc(2.55, 0.08, 1.82);
  moduleBase.position.set(-1.35, 0.11, 0);
  registerComponentMesh(map, all, interactive, 'esp32-rf-shield', moduleBase);
  root.add(moduleBase);

  const rfShield = createMetalShield(1.82, 0.28, 1.62, 0xd1d5db);
  rfShield.position.set(-1.12, 0.27, 0);
  registerComponentMesh(map, all, interactive, 'esp32-rf-shield', rfShield);
  root.add(rfShield);

  // PCB Antenna zone hitbox
  const antennaPad = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.06, 1.5),
    makeMaterial({ color: 0xf5b942, metalness: 0.85, roughness: 0.25 }),
  );
  antennaPad.position.set(-2.35, 0.13, 0);
  registerComponentMesh(map, all, interactive, 'esp32-antenna', antennaPad);
  root.add(antennaPad);

  // Micro-USB Port (Right edge)
  const usbPort = createMetalShield(0.65, 0.28, 0.78, 0xdbe4ee);
  usbPort.position.set(2.48, 0.21, 0);
  registerComponentMesh(map, all, interactive, 'esp32-usb', usbPort);
  root.add(usbPort);

  // CP2102 UART Bridge IC
  const cp2102 = createBlackIc(0.5, 0.1, 0.5);
  cp2102.position.set(1.75, 0.12, 0);
  registerComponentMesh(map, all, interactive, 'esp32-usb', cp2102);
  root.add(cp2102);

  // AMS1117-3.3V Voltage Regulator
  const vreg = createBlackIc(0.52, 0.14, 0.36);
  vreg.position.set(1.35, 0.14, -0.45);
  registerComponentMesh(map, all, interactive, 'esp32-vreg', vreg);
  root.add(vreg);

  // EN & BOOT Buttons
  createTactileButton('esp32-en-btn', map, all, interactive, 2.1, 0.07, -0.68, 0xf87171);
  createTactileButton('esp32-boot-btn', map, all, interactive, 2.1, 0.07, 0.68, 0xc084fc);

  // Onboard Blue LED (GPIO 2)
  const blueLed = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.1, 0.12),
    makeMaterial({
      color: 0x3b82f6,
      emissive: 0x2563eb,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    }),
  );
  blueLed.position.set(1.7, 0.12, 0.45);
  registerComponentMesh(map, all, interactive, 'esp32-led', blueLed);
  ledNodes.push(blueLed);
  root.add(blueLed);

  // 30 Perimeter Pins (two rows of 15 pins)
  const espSpec = HARDWARE_BOARDS['esp32'];
  espSpec.components.forEach((comp) => {
    if (
      comp.category === 'gpio-pin' ||
      comp.category === 'analog-pin' ||
      comp.category === 'power-pin' ||
      comp.id === 'esp-g2'
    ) {
      const [ax, , az] = comp.anchor;
      const collar = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.14, 0.18),
        makeMaterial({ color: 0x1e293b, roughness: 0.6 }),
      );
      collar.position.set(ax, 0.04, az);
      registerComponentMesh(map, all, interactive, comp.id, collar);
      root.add(collar);

      const pin = createGoldPin(0.03, 0.48);
      pin.position.set(ax, -0.04, az);
      registerComponentMesh(map, all, interactive, comp.id, pin);
      pinScanNodes.push(pin);
      root.add(pin);
    }
  });

  // Power flow: USB -> Regulator -> ESP-WROOM-32
  [
    [2.45, 0.36, 0],
    [1.85, 0.3, -0.25],
    [1.35, 0.3, -0.45],
    [0.3, 0.32, -0.25],
    [-1.1, 0.45, 0],
  ].forEach(([fx, fy, fz]) => {
    const node = createPowerFlowNode(fx, fy, fz, 0x38bdf8);
    powerFlowNodes.push(node);
    root.add(node);
  });

  return root;
}

function buildRaspberryPi4(
  map: Map<string, THREE.Mesh[]>,
  all: THREE.Mesh[],
  interactive: THREE.Mesh[],
  powerFlowNodes: THREE.Mesh[],
  ledNodes: THREE.Mesh[],
  pinScanNodes: THREE.Mesh[],
): THREE.Group {
  const root = new THREE.Group();
  const pcbW = 8.5;
  const pcbT = 0.16;
  const pcbD = 5.6;

  const topTex = createCanvasTexture(1024, 680, (ctx, w, h) => {
    ctx.fillStyle = '#146c3a';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(74, 222, 128, 0.22)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 16; i++) {
      ctx.beginPath();
      ctx.moveTo(150 + i * 42, 110);
      ctx.lineTo(220 + i * 38, 420);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('Raspberry Pi 4 Model B', 270, 480);
    ctx.font = 'bold 18px monospace';
    ctx.fillStyle = '#bbf7d0';
    ctx.fillText('GPIO 40-PIN HEADER (3.3V LOGIC)', 95, 42);
    ctx.fillText('DISPLAY', 45, 350);
    ctx.fillText('CAMERA', 525, 515);
  });

  const botTex = createCanvasTexture(1024, 680, (ctx, w, h) => {
    ctx.fillStyle = '#0f532c';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('REAR PCB • MICROSD BOOT SLOT & TEST PADS', 170, 340);
  });

  const pcb = createPcbSlab(pcbW, pcbT, pcbD, topTex, botTex, 0x0f532c);
  registerComponentMesh(map, all, interactive, null, pcb);
  root.add(pcb);

  // Broadcom BCM2711 SoC (Metal heatspreader lid)
  const soc = createMetalShield(1.42, 0.22, 1.42, 0xdbe4ee);
  soc.position.set(-1.15, 0.19, -0.2);
  registerComponentMesh(map, all, interactive, 'rpi-soc', soc);
  root.add(soc);

  // LPDDR4 SDRAM chip
  const ram = createBlackIc(1.05, 0.14, 1.4);
  ram.position.set(0.45, 0.15, -0.35);
  registerComponentMesh(map, all, interactive, 'rpi-ram', ram);
  root.add(ram);

  // Wi-Fi / BT 5.0 Metal RF Shield
  const wifi = createMetalShield(1.22, 0.18, 1.05, 0xcbd5e1);
  wifi.position.set(-3.15, 0.17, -1.05);
  registerComponentMesh(map, all, interactive, 'rpi-wifi', wifi);
  root.add(wifi);

  // USB-C Power Input (Bottom edge)
  const usbc = createMetalShield(0.9, 0.34, 0.72, 0xe2e8f0);
  usbc.position.set(-3.05, 0.25, 2.46);
  registerComponentMesh(map, all, interactive, 'rpi-usbc', usbc);
  root.add(usbc);

  // Dual Micro-HDMI ports
  const hdmi0 = createMetalShield(0.68, 0.3, 0.72, 0xd1d5db);
  hdmi0.position.set(-1.75, 0.23, 2.46);
  registerComponentMesh(map, all, interactive, 'rpi-hdmi0', hdmi0);
  root.add(hdmi0);

  const hdmi1 = createMetalShield(0.68, 0.3, 0.72, 0xd1d5db);
  hdmi1.position.set(-0.4, 0.23, 2.46);
  registerComponentMesh(map, all, interactive, 'rpi-hdmi1', hdmi1);
  root.add(hdmi1);

  // Gigabit Ethernet RJ45 (Right-top)
  const eth = createMetalShield(1.85, 1.25, 1.55, 0xdbe4ee);
  eth.position.set(3.4, 0.7, -1.55);
  registerComponentMesh(map, all, interactive, 'rpi-eth', eth);
  root.add(eth);

  // Dual USB 3.0 Stack (Blue core)
  const usb3Shell = createMetalShield(1.65, 1.38, 1.35, 0xdbe4ee);
  usb3Shell.position.set(3.45, 0.77, 0.25);
  registerComponentMesh(map, all, interactive, 'rpi-usb3', usb3Shell);
  root.add(usb3Shell);

  const usb3Blue = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 1.05, 1.1),
    makeMaterial({ color: 0x2563eb, roughness: 0.35 }),
  );
  usb3Blue.position.set(4.22, 0.77, 0.25);
  registerComponentMesh(map, all, interactive, 'rpi-usb3', usb3Blue);
  root.add(usb3Blue);

  // Dual USB 2.0 Stack
  const usb2Shell = createMetalShield(1.65, 1.38, 1.35, 0xdbe4ee);
  usb2Shell.position.set(3.45, 0.77, 1.75);
  registerComponentMesh(map, all, interactive, 'rpi-usb2', usb2Shell);
  root.add(usb2Shell);

  // CSI Camera Connector
  const csi = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.45, 1.85),
    makeMaterial({ color: 0xf1f5f9, roughness: 0.4 }),
  );
  csi.position.set(0.45, 0.3, 1.55);
  registerComponentMesh(map, all, interactive, 'rpi-csi', csi);
  root.add(csi);

  // DSI Display Connector
  const dsi = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.45, 1.85),
    makeMaterial({ color: 0xf1f5f9, roughness: 0.4 }),
  );
  dsi.position.set(-3.75, 0.3, 0.0);
  registerComponentMesh(map, all, interactive, 'rpi-dsi', dsi);
  root.add(dsi);

  // MicroSD Card Slot on the REAR (underside) of PCB!
  const sdSlot = createMetalShield(1.32, 0.18, 1.28, 0xe2e8f0);
  sdSlot.position.set(-3.75, -0.17, 0.0);
  registerComponentMesh(map, all, interactive, 'rpi-microsd', sdSlot);
  root.add(sdSlot);

  // Status ACT LED
  const actLed = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.1, 0.14),
    makeMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.8 }),
  );
  actLed.position.set(-3.8, 0.12, 1.65);
  registerComponentMesh(map, all, interactive, null, actLed);
  ledNodes.push(actLed);
  root.add(actLed);

  // 40-Pin GPIO Header Plastic Base
  const gpioBase = createBlackIc(5.12, 0.22, 0.56);
  gpioBase.position.set(-1.05, 0.19, -2.29);
  registerComponentMesh(map, all, interactive, null, gpioBase);
  root.add(gpioBase);

  // All 40 gold pins (2x20) + attach interactive specs to highlighted pins
  const rpiSpec = HARDWARE_BOARDS['raspberry-pi-4'];
  const pinSpecByPos = new Map<string, string>();
  rpiSpec.components.forEach((c) => {
    if (c.category === 'gpio-pin' || c.category === 'power-pin') {
      pinSpecByPos.set(`${c.anchor[0].toFixed(2)}_${c.anchor[2].toFixed(2)}`, c.id);
    }
  });

  for (let col = 0; col < 20; col++) {
    for (let row = 0; row < 2; row++) {
      const x = -3.45 + col * 0.254;
      const z = row === 1 ? -2.42 : -2.16;
      const compId = pinSpecByPos.get(`${x.toFixed(2)}_${z.toFixed(2)}`) || null;

      const pin = createGoldPin(0.032, 0.42);
      pin.position.set(x, 0.42, z);
      registerComponentMesh(map, all, interactive, compId, pin);
      pinScanNodes.push(pin);
      root.add(pin);

      if (compId) {
        // Color-coded collar ring for interactive key pins
        const comp = rpiSpec.components.find((c) => c.id === compId);
        const ring = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.08, 0.18),
          makeMaterial({ color: comp?.badgeColor || '#38bdf8', roughness: 0.35 }),
        );
        ring.position.set(x, 0.32, z);
        registerComponentMesh(map, all, interactive, compId, ring);
        root.add(ring);
      }
    }
  }

  // Power flow nodes: USB-C -> PMIC -> SoC -> GPIO 5V/3V3
  [
    [-3.05, 0.45, 2.4],
    [-2.4, 0.35, 1.4],
    [-1.6, 0.35, 0.5],
    [-1.15, 0.45, -0.2],
    [-2.5, 0.45, -1.6],
    [-3.3, 0.65, -2.2],
  ].forEach(([fx, fy, fz]) => {
    const node = createPowerFlowNode(fx, fy, fz, 0xf59e0b);
    powerFlowNodes.push(node);
    root.add(node);
  });

  return root;
}

export function buildHardwareBoardScene(boardId: BoardId): BuiltBoardScene {
  const componentMeshes = new Map<string, THREE.Mesh[]>();
  const allMeshes: THREE.Mesh[] = [];
  const interactiveMeshes: THREE.Mesh[] = [];
  const powerFlowNodes: THREE.Mesh[] = [];
  const ledNodes: THREE.Mesh[] = [];
  const pinScanNodes: THREE.Mesh[] = [];

  let group: THREE.Group;
  if (boardId === 'arduino-uno') {
    group = buildArduinoUno(componentMeshes, allMeshes, interactiveMeshes, powerFlowNodes, ledNodes, pinScanNodes);
  } else if (boardId === 'esp32') {
    group = buildEsp32(componentMeshes, allMeshes, interactiveMeshes, powerFlowNodes, ledNodes, pinScanNodes);
  } else {
    group = buildRaspberryPi4(componentMeshes, allMeshes, interactiveMeshes, powerFlowNodes, ledNodes, pinScanNodes);
  }

  const dispose = () => {
    allMeshes.forEach((mesh) => {
      mesh.geometry.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        if (m instanceof THREE.MeshStandardMaterial && m.map) {
          m.map.dispose();
        }
        m.dispose();
      });
    });
  };

  return {
    group,
    componentMeshes,
    allMeshes,
    interactiveMeshes,
    powerFlowNodes,
    ledNodes,
    pinScanNodes,
    dispose,
  };
}

export function applyHighlightAndSpotlight(
  built: BuiltBoardScene,
  selectedId: string | null,
  hoveredId: string | null,
  spotlightEnabled: boolean,
  timeSec: number,
): void {
  const pulse = 0.65 + 0.35 * Math.sin(timeSec * 5.2);
  const selectedSet = new Set<THREE.Mesh>(selectedId ? built.componentMeshes.get(selectedId) || [] : []);
  const hoveredSet = new Set<THREE.Mesh>(hoveredId ? built.componentMeshes.get(hoveredId) || [] : []);

  for (const mesh of built.allMeshes) {
    const isSelected = selectedSet.has(mesh);
    const isHovered = hoveredSet.has(mesh);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

    for (const mat of mats) {
      if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
      const orig = mat.userData.original as MaterialOriginal | undefined;
      if (!orig) continue;

      if (isSelected) {
        mat.color.copy(orig.color);
        mat.emissive.setHex(0x22d3ee);
        mat.emissiveIntensity = 0.85 * pulse;
        mat.opacity = 1;
        mat.transparent = false;
      } else if (isHovered) {
        mat.color.copy(orig.color);
        mat.emissive.setHex(0x38bdf8);
        mat.emissiveIntensity = 0.45;
        mat.opacity = 1;
        mat.transparent = false;
      } else if (spotlightEnabled && selectedId) {
        // Teacher Spotlight: gently dim non-selected components
        mat.color.copy(orig.color).multiplyScalar(0.32);
        mat.emissive.copy(orig.emissive);
        mat.emissiveIntensity = orig.emissiveIntensity * 0.2;
        mat.transparent = true;
        mat.opacity = 0.52;
      } else {
        mat.color.copy(orig.color);
        mat.emissive.copy(orig.emissive);
        mat.emissiveIntensity = orig.emissiveIntensity;
        mat.transparent = orig.transparent;
        mat.opacity = orig.opacity;
      }
    }
  }
}

export function updateBoardAnimation(
  built: BuiltBoardScene,
  animation: DemoAnimation,
  timeSec: number,
): void {
  // Power flow nodes
  built.powerFlowNodes.forEach((node, idx) => {
    if (animation === 'power-flow') {
      node.visible = true;
      const phase = (timeSec * 2.2 - idx * 0.25) % 1;
      const intensity = Math.max(0, Math.sin(phase * Math.PI));
      const mat = node.material as THREE.MeshStandardMaterial;
      mat.opacity = 0.25 + intensity * 0.75;
      mat.emissiveIntensity = 0.8 + intensity * 1.8;
      node.scale.setScalar(0.8 + intensity * 0.65);
    } else {
      node.visible = false;
    }
  });

  // LED blink animation
  if (animation === 'gpio-blink') {
    const on = Math.sin(timeSec * 6.0) > 0;
    built.ledNodes.forEach((led) => {
      const mat = led.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = on ? 2.4 : 0.1;
    });
  }

  // Pin scan sweep
  if (animation === 'pin-scan' && built.pinScanNodes.length > 0) {
    const activeIdx = Math.floor((timeSec * 8) % built.pinScanNodes.length);
    built.pinScanNodes.forEach((pin, idx) => {
      const mat = pin.material as THREE.MeshStandardMaterial;
      if (idx === activeIdx) {
        mat.emissive.setHex(0x22d3ee);
        mat.emissiveIntensity = 2.0;
      }
    });
  }
}
