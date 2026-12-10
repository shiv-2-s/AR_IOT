import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Camera,
  Cpu,
  GraduationCap,
  Presentation,
  QrCode,
  Radio,
  Sparkles,
  Users,
} from 'lucide-react';
import { BoardId } from '@shared/types';
import { BOARD_LIST, HARDWARE_BOARDS } from '../data/boards';
import { SOCKET_SERVER_URL } from '../lib/socket';
import { ThemeMode } from '../lib/theme';
import { QrScannerModal } from './QrScannerModal';
import { ThemeToggleButton } from './ThemeToggleButton';

interface LandingPortalProps {
  initialJoinCode?: string;
  serverConnected: boolean;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onCreateSession: (teacherName: string, boardId: BoardId, lessonTitle: string) => void;
  onJoinSession: (studentName: string, sessionCode: string) => void;
  onStartSelfLearn: (boardId: BoardId) => void;
  busyAction: string | null;
  errorMsg: string | null;
}

interface SessionPreview {
  sessionCode: string;
  teacherName: string;
  boardId: BoardId;
  lessonTitle: string;
  status: 'active' | 'ended';
  studentCount: number;
}

export const LandingPortal: React.FC<LandingPortalProps> = ({
  initialJoinCode = '',
  serverConnected,
  theme,
  onToggleTheme,
  onCreateSession,
  onJoinSession,
  onStartSelfLearn,
  busyAction,
  errorMsg,
}) => {
  const [teacherName, setTeacherName] = useState('Prof. Alex');
  const [teacherBoard, setTeacherBoard] = useState<BoardId>('arduino-uno');
  const [lessonTitle, setLessonTitle] = useState(HARDWARE_BOARDS['arduino-uno'].defaultLessonTitle);

  const [studentName, setStudentName] = useState('');
  const [joinCode, setJoinCode] = useState(initialJoinCode.toUpperCase());
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [sessionPreview, setSessionPreview] = useState<SessionPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [selfBoard, setSelfBoard] = useState<BoardId>('arduino-uno');

  useEffect(() => {
    setLessonTitle(HARDWARE_BOARDS[teacherBoard].defaultLessonTitle);
  }, [teacherBoard]);

  useEffect(() => {
    const clean = joinCode.trim().toUpperCase();
    if (!serverConnected || clean.length !== 6) {
      setSessionPreview(null);
      setPreviewError(null);
      return;
    }

    let cancelled = false;
    fetch(`${SOCKET_SERVER_URL}/api/sessions/${encodeURIComponent(clean)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Session not found');
        return (await res.json()) as SessionPreview;
      })
      .then((data) => {
        if (!cancelled) {
          setSessionPreview(data);
          setPreviewError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSessionPreview(null);
          setPreviewError('No active classroom found for this code yet.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [joinCode, serverConnected]);

  const handleTeacherSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateSession(teacherName.trim() || 'Instructor', teacherBoard, lessonTitle.trim());
  };

  const handleStudentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (joinCode.trim().length < 4) return;
    onJoinSession(studentName.trim() || 'Student', joinCode.trim().toUpperCase());
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-950 transition-colors dark:bg-black dark:text-neutral-100">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {/* Top Navigation Header */}
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-6 dark:border-neutral-800">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500 to-emerald-500 text-white shadow-sm">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-2xl">
                  CircuitSpace AR
                </h1>
                <span className="rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-[11px] font-medium text-zinc-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
                  Collaborative IoT Lab
                </span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-neutral-400 sm:text-sm">
                Real-time WebAR & 3D hardware classrooms for Arduino Uno, ESP32, and Raspberry Pi 4
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-medium ${
                serverConnected
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
              }`}
            >
              <Radio className="h-3.5 w-3.5" />
              {serverConnected ? 'Classroom Server Online' : 'WebRTC P2P Live Sync'}
            </span>
            <span className="hidden sm:flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 font-medium text-zinc-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
              <Camera className="h-3.5 w-3.5" />
              AR & 3D Studio
            </span>
            <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
          </div>
        </header>

        {errorMsg && (
          <div className="mb-6 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Primary 3-Column Role Cards */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* 1. TEACHER STUDIO */}
          <section className="flex flex-col justify-between rounded-3xl border border-zinc-200 bg-white p-6 shadow-xs transition dark:border-neutral-800 dark:bg-[#0d0d0d]">
            <div>
              <div className="mb-5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400">
                    <Presentation className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-zinc-950 dark:text-white">Teacher Studio</h2>
                    <p className="text-xs text-zinc-500 dark:text-neutral-400">Host & control live AR demo</p>
                  </div>
                </div>
                <span className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
                  Host
                </span>
              </div>

              <form onSubmit={handleTeacherSubmit} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-neutral-300">
                    Instructor Name
                  </label>
                  <input
                    type="text"
                    required
                    value={teacherName}
                    onChange={(e) => setTeacherName(e.target.value)}
                    placeholder="e.g., Prof. Sarah Chen"
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-cyan-500 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-white dark:placeholder:text-neutral-600 dark:focus:border-cyan-500"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-neutral-300">
                    Hardware Board
                  </label>
                  <div className="space-y-2">
                    {BOARD_LIST.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setTeacherBoard(b.id)}
                        className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                          teacherBoard === b.id
                            ? 'border-cyan-500 bg-cyan-500/15 text-cyan-950 dark:border-cyan-400 dark:bg-cyan-500/15 dark:text-white'
                            : 'border-zinc-200 bg-zinc-50/80 text-zinc-800 hover:border-zinc-300 hover:bg-zinc-100 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:border-neutral-700 dark:hover:bg-neutral-900'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-semibold">{b.name}</div>
                          <div
                            className={`text-[11px] ${
                              teacherBoard === b.id
                                ? 'text-cyan-700 dark:text-cyan-200/80'
                                : 'text-zinc-500 dark:text-neutral-400'
                            }`}
                          >
                            {b.subtitle}
                          </div>
                        </div>
                        <span
                          className={`font-mono text-[10px] ${
                            teacherBoard === b.id
                              ? 'font-semibold text-cyan-700 dark:text-cyan-300'
                              : 'text-zinc-500 dark:text-neutral-400'
                          }`}
                        >
                          {b.clockSpeed}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-neutral-300">
                    Lesson Title
                  </label>
                  <input
                    type="text"
                    value={lessonTitle}
                    onChange={(e) => setLessonTitle(e.target.value)}
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs text-zinc-950 focus:border-cyan-500 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-white dark:focus:border-cyan-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-cyan-500 disabled:opacity-50 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
                >
                  {busyAction === 'create' ? 'Launching Classroom...' : 'Create & Host Session'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </div>
          </section>

          {/* 2. STUDENT CLASSROOM */}
          <section className="flex flex-col justify-between rounded-3xl border border-zinc-200 bg-white p-6 shadow-xs transition dark:border-neutral-800 dark:bg-[#0d0d0d]">
            <div>
              <div className="mb-5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    <GraduationCap className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-zinc-950 dark:text-white">Student Classroom</h2>
                    <p className="text-xs text-zinc-500 dark:text-neutral-400">Join live Guided / Explore lab</p>
                  </div>
                </div>
                <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Join
                </span>
              </div>

              <form onSubmit={handleStudentSubmit} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-neutral-300">
                    Your Name
                  </label>
                  <input
                    type="text"
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="e.g., Maya Patel"
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-950 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-white dark:placeholder:text-neutral-600 dark:focus:border-neutral-500"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-medium text-zinc-700 dark:text-neutral-300">
                      Session Code
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowQrScanner(true)}
                      className="flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-500 dark:text-emerald-400"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      Scan QR Code
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    maxLength={8}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="e.g., AR4X9K"
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-center font-mono text-lg font-bold tracking-[0.25em] text-zinc-950 uppercase placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-zinc-400 focus:border-zinc-950 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-white dark:placeholder:text-neutral-600 dark:focus:border-neutral-500"
                  />
                </div>

                {sessionPreview && (
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                        {sessionPreview.status === 'active' ? 'Live Classroom Found' : 'Session Ended'}
                      </span>
                      <span className="flex items-center gap-1 text-zinc-600 dark:text-neutral-300">
                        <Users className="h-3.5 w-3.5 text-emerald-500" />
                        {sessionPreview.studentCount} online
                      </span>
                    </div>
                    <div className="mt-1.5 font-semibold text-zinc-950 dark:text-white">
                      {HARDWARE_BOARDS[sessionPreview.boardId].name}
                    </div>
                    <div className="mt-0.5 truncate text-zinc-600 dark:text-neutral-300">
                      {sessionPreview.lessonTitle}
                    </div>
                    <div className="mt-1 text-[11px] text-zinc-500 dark:text-neutral-400">
                      Instructor: {sessionPreview.teacherName}
                    </div>
                  </div>
                )}

                {previewError && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-200">
                    {previewError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busyAction !== null || joinCode.trim().length < 4 || sessionPreview?.status === 'ended'}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
                >
                  {busyAction === 'join' ? 'Joining Classroom...' : 'Join AR Learning Session'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </div>

            <div className="mt-5 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-[11px] text-zinc-600 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-400">
              Join in <strong className="text-zinc-900 dark:text-white">Guided Mode</strong> following your teacher, or toggle <strong className="text-zinc-900 dark:text-white">Exploration Mode</strong> anytime.
            </div>
          </section>

          {/* 3. SELF-LEARNING LAB */}
          <section className="flex flex-col justify-between rounded-3xl border border-zinc-200 bg-white p-6 shadow-xs transition dark:border-neutral-800 dark:bg-[#0d0d0d]">
            <div>
              <div className="mb-5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                    <BookOpen className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-zinc-950 dark:text-white">Self-Learning Lab</h2>
                    <p className="text-xs text-zinc-500 dark:text-neutral-400">Explore boards at your own pace</p>
                  </div>
                </div>
                <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                  Solo
                </span>
              </div>

              <p className="mb-4 text-xs leading-relaxed text-zinc-600 dark:text-neutral-400">
                Practice independently without joining a session. Inspect every pin, run power-flow & GPIO animations, switch between 3D and AR Camera, and test yourself.
              </p>

              <div className="space-y-2.5">
                {BOARD_LIST.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelfBoard(b.id)}
                    className={`flex w-full items-start justify-between rounded-xl border p-3 text-left transition ${
                      selfBoard === b.id
                        ? 'border-amber-500 bg-amber-500/15 text-amber-950 dark:border-amber-400 dark:bg-amber-500/15 dark:text-white'
                        : 'border-zinc-200 bg-zinc-50/80 text-zinc-800 hover:border-zinc-300 hover:bg-zinc-100 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:border-neutral-700 dark:hover:bg-neutral-900'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold">{b.name}</div>
                      <div
                        className={`mt-0.5 text-[11px] ${
                          selfBoard === b.id
                            ? 'text-amber-800 dark:text-amber-200/80'
                            : 'text-zinc-500 dark:text-neutral-400'
                        }`}
                      >
                        {b.components.length} interactive pins & components
                      </div>
                    </div>
                    <Sparkles
                      className={`h-4 w-4 shrink-0 ${
                        selfBoard === b.id ? 'text-amber-600 dark:text-amber-400' : 'text-zinc-400 dark:text-neutral-600'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onStartSelfLearn(selfBoard)}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-amber-400"
            >
              Launch Self-Learning Lab
              <ArrowRight className="h-4 w-4" />
            </button>
          </section>
        </div>
      </div>

      {showQrScanner && (
        <QrScannerModal
          onDetected={(code) => {
            setJoinCode(code);
            setShowQrScanner(false);
          }}
          onClose={() => setShowQrScanner(false)}
        />
      )}
    </div>
  );
};
