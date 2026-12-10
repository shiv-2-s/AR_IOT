export type BoardId = 'arduino-uno' | 'esp32' | 'raspberry-pi-4';

export type InteractionMode = 'guided' | 'exploration';

export type ViewerMode = '3d' | 'ar';

export type ViewPreset = 'perspective' | 'front' | 'rear' | 'top';

export type DemoAnimation = 'none' | 'power-flow' | 'gpio-blink' | 'pin-scan';

export type UserRole = 'teacher' | 'student' | 'self-learn';

export interface EulerRotation {
  x: number;
  y: number;
  z: number;
}

export interface DemoState {
  boardId: BoardId;
  rotation: EulerRotation;
  zoom: number;
  viewPreset: ViewPreset;
  selectedComponentId: string | null;
  spotlightEnabled: boolean;
  activeAnimation: DemoAnimation;
  lessonTitle: string;
  updatedAt: number;
}

export interface StudentParticipant {
  studentId: string;
  name: string;
  mode: InteractionMode;
  viewerMode: ViewerMode;
  connected: boolean;
  joinedAt: number;
}

export interface Announcement {
  id: string;
  text: string;
  timestamp: number;
  author: string;
}

export interface KnowledgeCheck {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  revealed: boolean;
  createdAt: number;
  responses: Record<string, number>;
}

export interface ClassroomSessionState {
  sessionCode: string;
  teacherName: string;
  status: 'active' | 'ended';
  demoState: DemoState;
  students: StudentParticipant[];
  announcements: Announcement[];
  activeQuiz: KnowledgeCheck | null;
  createdAt: number;
}

export type ComponentCategory =
  | 'microcontroller'
  | 'digital-pin'
  | 'analog-pin'
  | 'power-pin'
  | 'gpio-pin'
  | 'connector'
  | 'power'
  | 'interface'
  | 'led'
  | 'button'
  | 'wireless';

export interface HardwareComponentSpec {
  id: string;
  boardId: BoardId;
  name: string;
  shortLabel: string;
  pinNumber?: string;
  category: ComponentCategory;
  side: 'front' | 'rear' | 'both';
  description: string;
  primaryFunction: string;
  voltageSpec: string;
  examples: string[];
  /** Local coordinates in board space (millimeters scaled to Three.js units) */
  anchor: [number, number, number];
  /** Optional accent color for pin headers / highlight badges */
  badgeColor?: string;
}

export interface HardwareBoardSpec {
  id: BoardId;
  name: string;
  subtitle: string;
  mcu: string;
  operatingVoltage: string;
  clockSpeed: string;
  dimensionsMm: [number, number];
  summary: string;
  accentColor: string;
  defaultLessonTitle: string;
  components: HardwareComponentSpec[];
}

export const DEFAULT_VIEW_ROTATIONS: Record<ViewPreset, EulerRotation> = {
  perspective: { x: 0.52, y: -0.45, z: 0 },
  front: { x: 1.48, y: 0, z: 0 },
  rear: { x: -1.48, y: Math.PI, z: 0 },
  top: { x: 1.5708, y: 0, z: 0 },
};

export function createInitialDemoState(boardId: BoardId, lessonTitle?: string): DemoState {
  const defaultTitles: Record<BoardId, string> = {
    'arduino-uno': 'Arduino Uno R3 — Architecture & Pinout',
    'esp32': 'ESP32 DevKit V1 — Wi-Fi & Dual-Core GPIO',
    'raspberry-pi-4': 'Raspberry Pi 4B — SoC, I/O & 40-Pin Header',
  };
  return {
    boardId,
    rotation: { ...DEFAULT_VIEW_ROTATIONS.perspective },
    zoom: 1,
    viewPreset: 'perspective',
    selectedComponentId: null,
    spotlightEnabled: false,
    activeAnimation: 'none',
    lessonTitle: lessonTitle || defaultTitles[boardId],
    updatedAt: Date.now(),
  };
}
