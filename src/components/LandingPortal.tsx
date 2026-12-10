import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Camera,
  Cpu,
  GraduationCap,
  Layers,
  Presentation,
  QrCode,
  Radio,
  Sparkles,
  Users,
} from 'lucide-react';
import { BoardId } from '@shared/types';
import { BOARD_LIST, HARDWARE_BOARDS } from '../data/boards';
import { SOCKET_SERVER_URL } from '../lib/socket';
import { QrScannerModal } from './QrScannerModal';

interface LandingPortalProps {
  initialJoinCode?: string;
  serverConnected: boolean;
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
  onCreateSession,
  onJoinSession,
  onStartSelfLearn,
  busyAction,
  errorMsg,
}) => {
  // Teacher form state
  const [teacherName, setTeacherName] = useState('Prof. Alex');
  const [teacherBoard, setTeacherBoard] = useState<BoardId>('arduino-uno');
  const [lessonTitle, setLessonTitle] = useState(HARDWARE_BOARDS['arduino-uno'].defaultLessonTitle);

  // Student form state
  const [studentName, setStudentName] = useState('');
  const [joinCode, setJoinCode] = useState(initialJoinCode.toUpperCase());
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [sessionPreview, setSessionPreview] = useState<SessionPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Self-Learn state
  const [selfBoard, setSelfBoard] = useState<BoardId>('arduino-uno');

  useEffect(() => {
    setLessonTitle(HARDWARE_BOARDS[teacherBoard].defaultLessonTitle);
  }, [teacherBoard]);

  // Live session lookup when 6-character code is entered
  useEffect(() => {
    const clean = joinCode.trim().toUpperCase();
    if (clean.length !== 6) {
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
  }, [joinCode]);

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
    <div className="min-h-screen bg-[#070b14] text-slate-100">
      {/* Subtle Ambient Hero Glow */}
      <div
        className="pointer-events-none fixed inset-0 opacity-60"
        style={{
          background:
            'radial-gradient(circle at 15% 15%, rgba(6, 182, 212, 0.14), transparent 42%), radial-gradient(circle at 85% 20%, rgba(16, 185, 129, 0.12), transparent 40%)',
        }}
      />

      <div className="relative mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-emerald-500 text-slate-950 shadow-lg shadow-cyan-500/20">
              <Cpu className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                  CircuitSpace AR
                </h1>
                <span className="rounded-full border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300">
                  Live Collaborative IoT Lab
                </span>
              </div>
              <p className="text-xs text-slate-400 sm:text-sm">
                Interactive WebAR & 3D hardware classrooms for Arduino Uno, ESP32, and Raspberry Pi 4
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 ${
                serverConnected
                  ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-950/30 text-amber-200'
              }`}
            >
              <Radio className={`h-3.5 w-3.5 ${serverConnected ? 'text-emerald-400' : 'text-amber-400'}`} />
              {serverConnected ? 'Classroom Server Online' : 'Server Offline (Self-Learn Ready)'}
            </span>
            <span className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-1.5">
              <Camera className="h-3.5 w-3.5 text-cyan-400" />
              AR & 3D Modes
            </span>
          </div>
        </header>

        {errorMsg && (
          <div className="mb-6 rounded-2xl border border-rose-500/50 bg-rose-950/50 px-4 py-3 text-sm text-rose-200">
            {errorMsg}
          </div>
        )}

        {!serverConnected && !errorMsg && (
          <div className="mb-6 rounded-2xl border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-xs leading-relaxed text-amber-200">
            <strong>Live Session Server Unavailable:</strong> Hosting only the static Vite frontend (e.g. on Vercel without a backend URL) cannot run the stateful Socket.IO classroom server (`server/index.ts`). Deploy the backend on Render or Railway (configs included in repo) and set <code className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-amber-100">VITE_SOCKET_URL</code>, or deploy the full stack directly to Render/Railway. <strong>Self-Learning Lab</strong> works right now without a server!
          </div>
        )}

        {/* Primary 3-Column Role Dashboards */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* 1. TEACHER DASHBOARD */}
          <section className="flex flex-col justify-between rounded-3xl border border-cyan-500/30 bg-slate-900/75 p-6 shadow-xl backdrop-blur-md">
            <div>
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
                    <Presentation className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-white">Teacher Studio</h2>
                    <p className="text-xs text-slate-400">Host & control live AR demo</p>
                  </div>
                </div>
                <span className="rounded-lg bg-cyan-500/15 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                  Authoritative
                </span>
              </div>

              <form onSubmit={handleTeacherSubmit} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Instructor Name
                  </label>
                  <input
                    type="text"
                    required
                    value={teacherName}
                    onChange={(e) => setTeacherName(e.target.value)}
                    placeholder="e.g., Prof. Sarah Chen"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Select Hardware Board
                  </label>
                  <div className="space-y-2">
                    {BOARD_LIST.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setTeacherBoard(b.id)}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                          teacherBoard === b.id
                            ? 'border-cyan-400 bg-cyan-500/15 text-white'
                            : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-semibold">{b.name}</div>
                          <div className="text-[11px] text-slate-400">{b.subtitle}</div>
                        </div>
                        <span className="font-mono text-[10px] text-cyan-300">{b.clockSpeed}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Lesson Title
                  </label>
                  <input
                    type="text"
                    value={lessonTitle}
                    onChange={(e) => setLessonTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
                >
                  {busyAction === 'create' ? 'Launching Classroom...' : 'Create & Host Session'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </div>
          </section>

          {/* 2. STUDENT DASHBOARD */}
          <section className="flex flex-col justify-between rounded-3xl border border-emerald-500/30 bg-slate-900/75 p-6 shadow-xl backdrop-blur-md">
            <div>
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                    <GraduationCap className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-white">Student Classroom</h2>
                    <p className="text-xs text-slate-400">Join live Guided / Explore lab</p>
                  </div>
                </div>
                <span className="rounded-lg bg-emerald-500/15 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                  Interactive
                </span>
              </div>

              <form onSubmit={handleStudentSubmit} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Your Name
                  </label>
                  <input
                    type="text"
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="e.g., Maya Patel"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-300">Session Code</label>
                    <button
                      type="button"
                      onClick={() => setShowQrScanner(true)}
                      className="flex items-center gap-1 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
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
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-center font-mono text-lg font-bold tracking-[0.25em] text-white uppercase placeholder:tracking-normal placeholder:font-sans placeholder:text-sm placeholder:font-normal focus:border-emerald-400 focus:outline-none"
                  />
                </div>

                {/* Live Classroom Preview */}
                {sessionPreview && (
                  <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/25 p-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-emerald-300">
                        {sessionPreview.status === 'active' ? 'Live Classroom Found' : 'Session Ended'}
                      </span>
                      <span className="flex items-center gap-1 text-slate-300">
                        <Users className="h-3.5 w-3.5 text-emerald-400" />
                        {sessionPreview.studentCount} online
                      </span>
                    </div>
                    <div className="mt-1.5 font-semibold text-white">
                      {HARDWARE_BOARDS[sessionPreview.boardId].name}
                    </div>
                    <div className="mt-0.5 text-slate-300 truncate">{sessionPreview.lessonTitle}</div>
                    <div className="mt-1 text-[11px] text-slate-400">
                      Instructor: {sessionPreview.teacherName}
                    </div>
                  </div>
                )}

                {previewError && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
                    {previewError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busyAction !== null || joinCode.trim().length < 4 || sessionPreview?.status === 'ended'}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                >
                  {busyAction === 'join' ? 'Joining Classroom...' : 'Join AR Learning Session'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </div>

            <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-[11px] text-slate-400">
              You’ll join in <strong className="text-cyan-300">Guided Mode</strong> following your teacher, and can toggle <strong className="text-amber-300">Exploration Mode</strong> anytime.
            </div>
          </section>

          {/* 3. SELF-LEARNING LAB (NO SESSION REQUIRED) */}
          <section className="flex flex-col justify-between rounded-3xl border border-amber-500/30 bg-slate-900/75 p-6 shadow-xl backdrop-blur-md">
            <div>
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                    <BookOpen className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-white">Self-Learning Lab</h2>
                    <p className="text-xs text-slate-400">Explore boards at your own pace</p>
                  </div>
                </div>
                <span className="rounded-lg bg-amber-500/15 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                  No Code Needed
                </span>
              </div>

              <p className="mb-4 text-xs leading-relaxed text-slate-300">
                Practice independently without joining a live class. Inspect every pin, run power-flow & GPIO animations, switch between 3D and AR Camera, and study electrical specs.
              </p>

              <div className="space-y-2.5">
                {BOARD_LIST.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelfBoard(b.id)}
                    className={`flex w-full items-start justify-between rounded-xl border p-3 text-left transition ${
                      selfBoard === b.id
                        ? 'border-amber-400 bg-amber-500/15 text-white'
                        : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold">{b.name}</div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {b.components.length} interactive pins & components
                      </div>
                    </div>
                    <Sparkles
                      className={`h-4 w-4 shrink-0 ${selfBoard === b.id ? 'text-amber-400' : 'text-slate-600'}`}
                    />
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onStartSelfLearn(selfBoard)}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-amber-400"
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
