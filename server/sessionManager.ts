import crypto from 'node:crypto';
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
} from '../shared/types.js';

interface InternalStudent extends StudentParticipant {
  socketId: string;
  disconnectedAt?: number;
}

interface InternalSession {
  sessionCode: string;
  teacherName: string;
  teacherToken: string;
  teacherSocketId: string;
  status: 'active' | 'ended';
  demoState: DemoState;
  students: Map<string, InternalStudent>;
  announcements: Announcement[];
  activeQuiz: KnowledgeCheck | null;
  createdAt: number;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class SessionManager {
  private sessions = new Map<string, InternalSession>();
  private socketIndex = new Map<string, { sessionCode: string; role: 'teacher' | 'student'; studentId?: string }>();

  private generateSessionCode(): string {
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
      }
      if (!this.sessions.has(code)) {
        return code;
      }
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase();
  }

  public createSession(
    socketId: string,
    teacherName: string,
    boardId: BoardId,
    lessonTitle?: string,
  ): { sessionCode: string; teacherToken: string; state: ClassroomSessionState } {
    const sessionCode = this.generateSessionCode();
    const teacherToken = crypto.randomUUID();

    const session: InternalSession = {
      sessionCode,
      teacherName: teacherName.trim() || 'Instructor',
      teacherToken,
      teacherSocketId: socketId,
      status: 'active',
      demoState: createInitialDemoState(boardId, lessonTitle),
      students: new Map(),
      announcements: [
        {
          id: crypto.randomUUID(),
          text: `Welcome to the live session! Explore the board in Guided Mode or toggle Exploration Mode anytime.`,
          timestamp: Date.now(),
          author: teacherName.trim() || 'Instructor',
        },
      ],
      activeQuiz: null,
      createdAt: Date.now(),
    };

    this.sessions.set(sessionCode, session);
    this.socketIndex.set(socketId, { sessionCode, role: 'teacher' });

    return {
      sessionCode,
      teacherToken,
      state: this.toPublicState(session),
    };
  }

  public reconnectTeacher(
    socketId: string,
    sessionCode: string,
    teacherToken: string,
  ): ClassroomSessionState | null {
    const normalized = sessionCode.trim().toUpperCase();
    const session = this.sessions.get(normalized);
    if (!session || session.teacherToken !== teacherToken) {
      return null;
    }
    session.teacherSocketId = socketId;
    this.socketIndex.set(socketId, { sessionCode: normalized, role: 'teacher' });
    return this.toPublicState(session);
  }

  public getSessionSummary(sessionCode: string) {
    const session = this.sessions.get(sessionCode.trim().toUpperCase());
    if (!session) return null;
    const connectedStudents = Array.from(session.students.values()).filter((s) => s.connected).length;
    return {
      sessionCode: session.sessionCode,
      teacherName: session.teacherName,
      boardId: session.demoState.boardId,
      lessonTitle: session.demoState.lessonTitle,
      status: session.status,
      studentCount: connectedStudents,
      createdAt: session.createdAt,
    };
  }

  public getPublicState(sessionCode: string): ClassroomSessionState | null {
    const session = this.sessions.get(sessionCode.trim().toUpperCase());
    if (!session) return null;
    return this.toPublicState(session);
  }

  public joinStudent(
    socketId: string,
    sessionCode: string,
    studentId: string,
    name: string,
  ): { ok: true; state: ClassroomSessionState; student: StudentParticipant } | { ok: false; error: string } {
    const normalized = sessionCode.trim().toUpperCase();
    const session = this.sessions.get(normalized);
    if (!session) {
      return { ok: false, error: `Classroom "${normalized}" was not found. Check the code and try again.` };
    }
    if (session.status === 'ended') {
      return { ok: false, error: `Classroom "${normalized}" has already ended.` };
    }

    const existing = session.students.get(studentId);
    const student: InternalStudent = {
      studentId,
      name: name.trim() || existing?.name || 'Student',
      mode: existing?.mode ?? 'guided',
      viewerMode: existing?.viewerMode ?? '3d',
      connected: true,
      joinedAt: existing?.joinedAt ?? Date.now(),
      socketId,
    };

    session.students.set(studentId, student);
    this.socketIndex.set(socketId, { sessionCode: normalized, role: 'student', studentId });

    return {
      ok: true,
      state: this.toPublicState(session),
      student: this.toPublicStudent(student),
    };
  }

  public updateDemoState(
    sessionCode: string,
    teacherToken: string,
    patch: Partial<DemoState>,
  ): DemoState | null {
    const session = this.sessions.get(sessionCode.trim().toUpperCase());
    if (!session || session.teacherToken !== teacherToken || session.status === 'ended') {
      return null;
    }

    session.demoState = {
      ...session.demoState,
      ...patch,
      rotation: patch.rotation ? { ...patch.rotation } : session.demoState.rotation,
      updatedAt: Date.now(),
    };
    return session.demoState;
  }

  public changeBoard(
    sessionCode: string,
    teacherToken: string,
    boardId: BoardId,
    lessonTitle?: string,
  ): DemoState | null {
    const session = this.sessions.get(sessionCode.trim().toUpperCase());
    if (!session || session.teacherToken !== teacherToken || session.status === 'ended') {
      return null;
    }
    session.demoState = createInitialDemoState(boardId, lessonTitle);
    return session.demoState;
  }

  public setStudentMode(
    sessionCode: string,
    studentId: string,
    mode: InteractionMode,
  ): { students: StudentParticipant[]; demoState: DemoState } | null {
    const session = this.sessions.get(sessionCode.trim().toUpperCase());
    if (!session) return null;
    const student = session.students.get(studentId);
    if (!student) return null;

    student.mode = mode;
    return {
      students: this.getPublicStudents(session),
      demoState: session.demoState,
    };
  }

  public setStudentViewerMode(
    sessionCode: string,
    studentId: string,
    viewerMode: ViewerMode,
  ): StudentParticipant[] | null {
    const session = this.sessions.get(sessionCode.trim().toUpperCase());
    if (!session) return null;
    const student = session.students.get(studentId);
    if (!student) return null;

    student.viewerMode = viewerMode;
    return this.getPublicStudents(session);
  }

  public addAnnouncement(
    sessionCode: string,
    teacherToken: string,
    text: string,
  ): Announcement | null {
    const session = this.sessions.get(sessionCode.trim().toUpperCase());
    if (!session || session.teacherToken !== teacherToken || session.status === 'ended') {
      return null;
    }
    const clean = text.trim();
    if (!clean) return null;

    const announcement: Announcement = {
      id: crypto.randomUUID(),
      text: clean,
      timestamp: Date.now(),
      author: session.teacherName,
    };
    session.announcements.unshift(announcement);
    if (session.announcements.length > 30) {
      session.announcements.pop();
    }
    return announcement;
  }

  public launchQuiz(
    sessionCode: string,
    teacherToken: string,
    payload: { question: string; options: string[]; correctIndex: number; explanation: string },
  ): KnowledgeCheck | null {
    const session = this.sessions.get(sessionCode.trim().toUpperCase());
    if (!session || session.teacherToken !== teacherToken || session.status === 'ended') {
      return null;
    }
    const quiz: KnowledgeCheck = {
      id: crypto.randomUUID(),
      question: payload.question.trim(),
      options: payload.options.map((o) => o.trim()),
      correctIndex: payload.correctIndex,
      explanation: payload.explanation.trim(),
      revealed: false,
      createdAt: Date.now(),
      responses: {},
    };
    session.activeQuiz = quiz;
    return quiz;
  }

  public submitQuizAnswer(
    sessionCode: string,
    studentId: string,
    optionIndex: number,
  ): KnowledgeCheck | null {
    const session = this.sessions.get(sessionCode.trim().toUpperCase());
    if (!session || !session.activeQuiz || session.status === 'ended') return null;
    if (optionIndex < 0 || optionIndex >= session.activeQuiz.options.length) return null;
    session.activeQuiz.responses[studentId] = optionIndex;
    return session.activeQuiz;
  }

  public revealQuiz(sessionCode: string, teacherToken: string): KnowledgeCheck | null {
    const session = this.sessions.get(sessionCode.trim().toUpperCase());
    if (!session || !session.activeQuiz || session.teacherToken !== teacherToken) return null;
    session.activeQuiz.revealed = true;
    return session.activeQuiz;
  }

  public closeQuiz(sessionCode: string, teacherToken: string): boolean {
    const session = this.sessions.get(sessionCode.trim().toUpperCase());
    if (!session || session.teacherToken !== teacherToken) return false;
    session.activeQuiz = null;
    return true;
  }

  public endSession(sessionCode: string, teacherToken: string): boolean {
    const session = this.sessions.get(sessionCode.trim().toUpperCase());
    if (!session || session.teacherToken !== teacherToken) return false;
    session.status = 'ended';
    return true;
  }

  public handleDisconnect(socketId: string): { sessionCode: string; students: StudentParticipant[] } | null {
    const entry = this.socketIndex.get(socketId);
    this.socketIndex.delete(socketId);
    if (!entry) return null;

    const session = this.sessions.get(entry.sessionCode);
    if (!session) return null;

    if (entry.role === 'student' && entry.studentId) {
      const student = session.students.get(entry.studentId);
      if (student && student.socketId === socketId) {
        student.connected = false;
        student.disconnectedAt = Date.now();
        return {
          sessionCode: entry.sessionCode,
          students: this.getPublicStudents(session),
        };
      }
    }
    return null;
  }

  public pruneStaleDisconnected(maxDisconnectedMs = 120_000): void {
    const now = Date.now();
    for (const session of this.sessions.values()) {
      for (const [id, student] of session.students.entries()) {
        if (!student.connected && student.disconnectedAt && now - student.disconnectedAt > maxDisconnectedMs) {
          session.students.delete(id);
        }
      }
    }
  }

  public getStats() {
    let activeCount = 0;
    for (const s of this.sessions.values()) {
      if (s.status === 'active') activeCount++;
    }
    return { totalSessions: this.sessions.size, activeSessions: activeCount };
  }

  private toPublicStudent(s: InternalStudent): StudentParticipant {
    return {
      studentId: s.studentId,
      name: s.name,
      mode: s.mode,
      viewerMode: s.viewerMode,
      connected: s.connected,
      joinedAt: s.joinedAt,
    };
  }

  private getPublicStudents(session: InternalSession): StudentParticipant[] {
    return Array.from(session.students.values())
      .filter((s) => s.connected)
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((s) => this.toPublicStudent(s));
  }

  private toPublicState(session: InternalSession): ClassroomSessionState {
    return {
      sessionCode: session.sessionCode,
      teacherName: session.teacherName,
      status: session.status,
      demoState: { ...session.demoState, rotation: { ...session.demoState.rotation } },
      students: this.getPublicStudents(session),
      announcements: [...session.announcements],
      activeQuiz: session.activeQuiz
        ? { ...session.activeQuiz, responses: { ...session.activeQuiz.responses } }
        : null,
      createdAt: session.createdAt,
    };
  }
}
