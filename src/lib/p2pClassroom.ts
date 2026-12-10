import Peer, { DataConnection } from 'peerjs';
import {
  Announcement,
  BoardId,
  ClassroomSessionState,
  createInitialDemoState,
  DemoState,
  InteractionMode,
  KnowledgeCheck,
  StudentParticipant,
  ViewerMode,
} from '@shared/types';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PEER_PREFIX = 'csar-';

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function generateCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

type P2PMessage =
  | { type: 'student:hello'; studentId: string; name: string }
  | { type: 'student:set-mode'; studentId: string; mode: InteractionMode }
  | { type: 'student:set-viewer-mode'; studentId: string; viewerMode: ViewerMode }
  | { type: 'student:answer-quiz'; studentId: string; optionIndex: number }
  | { type: 'session:welcome'; state: ClassroomSessionState }
  | { type: 'demo:state-updated'; demoState: DemoState }
  | { type: 'students:updated'; students: StudentParticipant[] }
  | { type: 'announcement:new'; announcement: Announcement }
  | { type: 'quiz:updated'; quiz: KnowledgeCheck | null }
  | { type: 'session:ended' };

export interface TeacherHostCallbacks {
  onStateChange: (state: ClassroomSessionState) => void;
  onError?: (err: string) => void;
}

export class P2PTeacherHost {
  public readonly sessionCode: string;
  private peer: Peer;
  private state: ClassroomSessionState;
  private connections = new Map<string, DataConnection>(); // studentId -> conn
  private callbacks: TeacherHostCallbacks;

  private constructor(
    sessionCode: string,
    peer: Peer,
    state: ClassroomSessionState,
    callbacks: TeacherHostCallbacks,
  ) {
    this.sessionCode = sessionCode;
    this.peer = peer;
    this.state = state;
    this.callbacks = callbacks;
    this.bindPeerEvents();
  }

  public static create(
    teacherName: string,
    boardId: BoardId,
    lessonTitle: string | undefined,
    callbacks: TeacherHostCallbacks,
  ): Promise<P2PTeacherHost> {
    return new Promise((resolve, reject) => {
      const code = generateCode();
      const peer = new Peer(`${PEER_PREFIX}${code}`, {
        debug: 0,
        config: ICE_CONFIG,
      });

      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          peer.destroy();
          reject(new Error('Timed out connecting to P2P signaling server.'));
        }
      }, 9000);

      peer.on('open', () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);

        const cleanTeacher = teacherName.trim() || 'Instructor';
        const initialState: ClassroomSessionState = {
          sessionCode: code,
          teacherName: cleanTeacher,
          status: 'active',
          demoState: createInitialDemoState(boardId, lessonTitle),
          students: [],
          announcements: [
            {
              id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
              text: 'Welcome to the live session! Explore the board in Guided Mode or toggle Exploration Mode anytime.',
              timestamp: Date.now(),
              author: cleanTeacher,
            },
          ],
          activeQuiz: null,
          createdAt: Date.now(),
        };

        resolve(new P2PTeacherHost(code, peer, initialState, callbacks));
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          peer.destroy();
          reject(new Error(err.message || 'Unable to start P2P classroom host.'));
        } else {
          callbacks.onError?.(err.message || 'P2P host error');
        }
      });
    });
  }

  public getState(): ClassroomSessionState {
    return this.state;
  }

  private emitLocal() {
    this.callbacks.onStateChange({
      ...this.state,
      demoState: { ...this.state.demoState, rotation: { ...this.state.demoState.rotation } },
      students: [...this.state.students],
      announcements: [...this.state.announcements],
      activeQuiz: this.state.activeQuiz
        ? { ...this.state.activeQuiz, responses: { ...this.state.activeQuiz.responses } }
        : null,
    });
  }

  private broadcast(msg: P2PMessage) {
    for (const conn of this.connections.values()) {
      if (conn.open) {
        conn.send(msg);
      }
    }
  }

  private bindPeerEvents() {
    this.peer.on('connection', (conn) => {
      let boundStudentId: string | null = null;

      conn.on('data', (raw) => {
        const msg = raw as P2PMessage;
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'student:hello') {
          boundStudentId = msg.studentId;
          this.connections.set(msg.studentId, conn);

          const existing = this.state.students.find((s) => s.studentId === msg.studentId);
          if (existing) {
            existing.name = msg.name.trim() || existing.name;
            existing.connected = true;
          } else {
            this.state.students.push({
              studentId: msg.studentId,
              name: msg.name.trim() || 'Student',
              mode: 'guided',
              viewerMode: '3d',
              connected: true,
              joinedAt: Date.now(),
            });
          }

          conn.send({ type: 'session:welcome', state: this.state } satisfies P2PMessage);
          this.broadcast({ type: 'students:updated', students: this.state.students });
          this.emitLocal();
        } else if (msg.type === 'student:set-mode') {
          const st = this.state.students.find((s) => s.studentId === msg.studentId);
          if (st) {
            st.mode = msg.mode;
            this.broadcast({ type: 'students:updated', students: this.state.students });
            if (msg.mode === 'guided' && conn.open) {
              conn.send({ type: 'demo:state-updated', demoState: this.state.demoState } satisfies P2PMessage);
            }
            this.emitLocal();
          }
        } else if (msg.type === 'student:set-viewer-mode') {
          const st = this.state.students.find((s) => s.studentId === msg.studentId);
          if (st) {
            st.viewerMode = msg.viewerMode;
            this.broadcast({ type: 'students:updated', students: this.state.students });
            this.emitLocal();
          }
        } else if (msg.type === 'student:answer-quiz') {
          if (this.state.activeQuiz) {
            this.state.activeQuiz.responses[msg.studentId] = msg.optionIndex;
            this.broadcast({ type: 'quiz:updated', quiz: this.state.activeQuiz });
            this.emitLocal();
          }
        }
      });

      const handleDisconnect = () => {
        if (!boundStudentId) return;
        this.connections.delete(boundStudentId);
        this.state.students = this.state.students.filter((s) => s.studentId !== boundStudentId);
        this.broadcast({ type: 'students:updated', students: this.state.students });
        this.emitLocal();
      };

      conn.on('close', handleDisconnect);
      conn.on('error', handleDisconnect);
    });
  }

  public updateDemo(patch: Partial<DemoState>) {
    this.state.demoState = {
      ...this.state.demoState,
      ...patch,
      rotation: patch.rotation ? { ...patch.rotation } : this.state.demoState.rotation,
      updatedAt: Date.now(),
    };
    this.broadcast({ type: 'demo:state-updated', demoState: this.state.demoState });
    this.emitLocal();
  }

  public changeBoard(boardId: BoardId, lessonTitle?: string) {
    this.state.demoState = createInitialDemoState(boardId, lessonTitle);
    this.broadcast({ type: 'demo:state-updated', demoState: this.state.demoState });
    this.emitLocal();
  }

  public announce(text: string) {
    const clean = text.trim();
    if (!clean) return;
    const announcement: Announcement = {
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
      text: clean,
      timestamp: Date.now(),
      author: this.state.teacherName,
    };
    this.state.announcements = [announcement, ...this.state.announcements].slice(0, 30);
    this.broadcast({ type: 'announcement:new', announcement });
    this.emitLocal();
  }

  public launchQuiz(payload: {
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }) {
    const quiz: KnowledgeCheck = {
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
      question: payload.question.trim(),
      options: payload.options.map((o) => o.trim()),
      correctIndex: payload.correctIndex,
      explanation: payload.explanation.trim(),
      revealed: false,
      createdAt: Date.now(),
      responses: {},
    };
    this.state.activeQuiz = quiz;
    this.broadcast({ type: 'quiz:updated', quiz });
    this.emitLocal();
  }

  public revealQuiz() {
    if (!this.state.activeQuiz) return;
    this.state.activeQuiz = { ...this.state.activeQuiz, revealed: true };
    this.broadcast({ type: 'quiz:updated', quiz: this.state.activeQuiz });
    this.emitLocal();
  }

  public closeQuiz() {
    this.state.activeQuiz = null;
    this.broadcast({ type: 'quiz:updated', quiz: null });
    this.emitLocal();
  }

  public endSession() {
    this.state.status = 'ended';
    this.broadcast({ type: 'session:ended' });
    this.emitLocal();
    window.setTimeout(() => this.destroy(), 250);
  }

  public destroy() {
    for (const conn of this.connections.values()) {
      try {
        conn.close();
      } catch {}
    }
    this.connections.clear();
    try {
      this.peer.destroy();
    } catch {}
  }
}

export interface StudentClientCallbacks {
  onDemoUpdated: (demoState: DemoState) => void;
  onStudentsUpdated: (students: StudentParticipant[]) => void;
  onAnnouncement: (announcement: Announcement) => void;
  onQuizUpdated: (quiz: KnowledgeCheck | null) => void;
  onSessionEnded: () => void;
  onDisconnect: () => void;
}

export class P2PStudentClient {
  private peer: Peer;
  private conn: DataConnection;
  private studentId: string;

  private constructor(peer: Peer, conn: DataConnection, studentId: string) {
    this.peer = peer;
    this.conn = conn;
    this.studentId = studentId;
  }

  public static join(
    sessionCode: string,
    studentId: string,
    name: string,
    callbacks: StudentClientCallbacks,
  ): Promise<{ client: P2PStudentClient; state: ClassroomSessionState }> {
    return new Promise((resolve, reject) => {
      const cleanCode = sessionCode.trim().toUpperCase();
      const peer = new Peer({ debug: 0, config: ICE_CONFIG });
      let conn: DataConnection | null = null;
      let settled = false;

      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          peer.destroy();
          reject(
            new Error(
              `Could not reach classroom "${cleanCode}". Make sure the teacher session is active and open.`,
            ),
          );
        }
      }, 9000);

      peer.on('open', () => {
        conn = peer.connect(`${PEER_PREFIX}${cleanCode}`, { reliable: true });

        conn.on('open', () => {
          conn?.send({
            type: 'student:hello',
            studentId,
            name: name.trim() || 'Student',
          } satisfies P2PMessage);
        });

        conn.on('data', (raw) => {
          const msg = raw as P2PMessage;
          if (!msg || typeof msg !== 'object') return;

          if (msg.type === 'session:welcome' && !settled) {
            settled = true;
            window.clearTimeout(timer);
            resolve({
              client: new P2PStudentClient(peer, conn!, studentId),
              state: msg.state,
            });
          } else if (msg.type === 'demo:state-updated') {
            callbacks.onDemoUpdated(msg.demoState);
          } else if (msg.type === 'students:updated') {
            callbacks.onStudentsUpdated(msg.students);
          } else if (msg.type === 'announcement:new') {
            callbacks.onAnnouncement(msg.announcement);
          } else if (msg.type === 'quiz:updated') {
            callbacks.onQuizUpdated(msg.quiz);
          } else if (msg.type === 'session:ended') {
            callbacks.onSessionEnded();
          }
        });

        conn.on('close', () => {
          if (settled) {
            callbacks.onDisconnect();
          }
        });

        conn.on('error', () => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            peer.destroy();
            reject(new Error(`Unable to connect to classroom "${cleanCode}".`));
          }
        });
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          peer.destroy();
          reject(
            new Error(
              err.type === 'peer-unavailable'
                ? `Classroom "${cleanCode}" was not found. Check the code and ensure the teacher tab is open.`
                : err.message || 'P2P connection error.',
            ),
          );
        }
      });
    });
  }

  public setMode(mode: InteractionMode) {
    if (this.conn.open) {
      this.conn.send({
        type: 'student:set-mode',
        studentId: this.studentId,
        mode,
      } satisfies P2PMessage);
    }
  }

  public setViewerMode(viewerMode: ViewerMode) {
    if (this.conn.open) {
      this.conn.send({
        type: 'student:set-viewer-mode',
        studentId: this.studentId,
        viewerMode,
      } satisfies P2PMessage);
    }
  }

  public answerQuiz(optionIndex: number) {
    if (this.conn.open) {
      this.conn.send({
        type: 'student:answer-quiz',
        studentId: this.studentId,
        optionIndex,
      } satisfies P2PMessage);
    }
  }

  public destroy() {
    try {
      this.conn.close();
    } catch {}
    try {
      this.peer.destroy();
    } catch {}
  }
}
