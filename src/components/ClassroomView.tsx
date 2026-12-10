import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Compass,
  Copy,
  Cpu,
  Eye,
  HelpCircle,
  Lock,
  LogOut,
  Megaphone,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Power,
  QrCode,
  Radio,
  RotateCcw,
  Send,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import {
  Announcement,
  BoardId,
  ClassroomSessionState,
  createInitialDemoState,
  DEFAULT_VIEW_ROTATIONS,
  DemoAnimation,
  DemoState,
  InteractionMode,
  KnowledgeCheck,
  UserRole,
  ViewerMode,
} from '@shared/types';
import { BOARD_LIST, HARDWARE_BOARDS, PRESET_QUIZZES } from '../data/boards';
import { HardwareViewport } from './HardwareViewport';
import { ComponentInspectorPanel } from './ComponentInspectorPanel';
import { TeacherShareModal } from './TeacherShareModal';

interface ClassroomViewProps {
  role: UserRole;
  connectionStatus: 'connected' | 'reconnecting' | 'disconnected' | 'standalone';
  sessionState: ClassroomSessionState | null;
  studentId?: string;
  studentName?: string;
  studentMode: InteractionMode;
  localDemoState: DemoState;
  viewerMode: ViewerMode;
  onViewerModeChange: (mode: ViewerMode) => void;
  onTeacherUpdateDemo: (patch: Partial<DemoState>) => void;
  onTeacherChangeBoard: (boardId: BoardId) => void;
  onTeacherAnnounce: (text: string) => void;
  onTeacherLaunchQuiz: (quiz: {
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }) => void;
  onTeacherRevealQuiz: () => void;
  onTeacherCloseQuiz: () => void;
  onTeacherEndSession: () => void;
  onStudentToggleMode: (mode: InteractionMode) => void;
  onStudentAnswerQuiz: (optionIndex: number) => void;
  onSelfLearnUpdate: (patch: Partial<DemoState>) => void;
  onSelfLearnChangeBoard: (boardId: BoardId) => void;
  onLeave: () => void;
}

type SideTab = 'inspector' | 'classroom';

export const ClassroomView: React.FC<ClassroomViewProps> = ({
  role,
  connectionStatus,
  sessionState,
  studentId,
  studentName,
  studentMode,
  localDemoState,
  viewerMode,
  onViewerModeChange,
  onTeacherUpdateDemo,
  onTeacherChangeBoard,
  onTeacherAnnounce,
  onTeacherLaunchQuiz,
  onTeacherRevealQuiz,
  onTeacherCloseQuiz,
  onTeacherEndSession,
  onStudentToggleMode,
  onStudentAnswerQuiz,
  onSelfLearnUpdate,
  onSelfLearnChangeBoard,
  onLeave,
}) => {
  const [sideTab, setSideTab] = useState<SideTab>('inspector');
  const [panelOpen, setPanelOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  );
  const [showShareModal, setShowShareModal] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [announceDraft, setAnnounceDraft] = useState('');
  const [dismissedAnnouncementId, setDismissedAnnouncementId] = useState<string | null>(null);

  // Custom quiz builder state (Teacher)
  const [showCustomQuiz, setShowCustomQuiz] = useState(false);
  const [customQ, setCustomQ] = useState('');
  const [customOpts, setCustomOpts] = useState(['', '', '', '']);
  const [customCorrect, setCustomCorrect] = useState(0);
  const [customExpl, setCustomExpl] = useState('');

  // Self-learn local quiz practice state
  const [selfQuizIndex, setSelfQuizIndex] = useState(0);
  const [selfQuizAnswer, setSelfQuizAnswer] = useState<number | null>(null);

  // Active DemoState displayed in viewport
  const activeDemoState: DemoState = useMemo(() => {
    if (role === 'teacher' && sessionState) return sessionState.demoState;
    if (role === 'student' && sessionState) {
      return studentMode === 'guided' ? sessionState.demoState : localDemoState;
    }
    return localDemoState;
  }, [role, sessionState, studentMode, localDemoState]);

  const isInteractive = role === 'teacher' || role === 'self-learn' || studentMode === 'exploration';
  const isGuidedLocked = role === 'student' && studentMode === 'guided';
  const activeBoardSpec = HARDWARE_BOARDS[activeDemoState.boardId];

  const guidedCount = useMemo(
    () => (sessionState ? sessionState.students.filter((s) => s.mode === 'guided').length : 0),
    [sessionState],
  );
  const exploreCount = useMemo(
    () => (sessionState ? sessionState.students.filter((s) => s.mode === 'exploration').length : 0),
    [sessionState],
  );

  const latestAnnouncement: Announcement | null = sessionState?.announcements[0] || null;
  const activeQuiz: KnowledgeCheck | null = sessionState?.activeQuiz || null;
  const myQuizAnswer =
    activeQuiz && studentId && activeQuiz.responses[studentId] !== undefined
      ? activeQuiz.responses[studentId]
      : null;

  const boardQuizzes = useMemo(
    () => PRESET_QUIZZES.filter((q) => q.boardId === activeDemoState.boardId),
    [activeDemoState.boardId],
  );

  const handleViewportChange = (patch: Partial<DemoState>) => {
    if (role === 'teacher') {
      onTeacherUpdateDemo(patch);
    } else if (role === 'student' && studentMode === 'exploration') {
      onSelfLearnUpdate(patch);
    } else if (role === 'self-learn') {
      onSelfLearnUpdate(patch);
    }
  };

  const handleSelectComponent = (componentId: string | null) => {
    if (!isInteractive) return;
    handleViewportChange({ selectedComponentId: componentId });
  };

  const handleResetView = () => {
    if (!isInteractive) return;
    const base = createInitialDemoState(activeDemoState.boardId, activeDemoState.lessonTitle);
    handleViewportChange({
      rotation: { ...DEFAULT_VIEW_ROTATIONS.perspective },
      zoom: 1,
      viewPreset: 'perspective',
      selectedComponentId: null,
      spotlightEnabled: false,
      activeAnimation: base.activeAnimation,
    });
  };

  const handleCopyCode = async () => {
    if (!sessionState) return;
    try {
      await navigator.clipboard.writeText(sessionState.sessionCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSendAnnouncement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!announceDraft.trim()) return;
    onTeacherAnnounce(announceDraft.trim());
    setAnnounceDraft('');
  };

  const handleLaunchCustomQuiz = (e: React.FormEvent) => {
    e.preventDefault();
    const validOpts = customOpts.map((o) => o.trim()).filter(Boolean);
    if (!customQ.trim() || validOpts.length < 2) return;
    onTeacherLaunchQuiz({
      question: customQ.trim(),
      options: validOpts,
      correctIndex: Math.min(customCorrect, validOpts.length - 1),
      explanation: customExpl.trim() || 'Reviewed live with your instructor.',
    });
    setShowCustomQuiz(false);
    setCustomQ('');
    setCustomOpts(['', '', '', '']);
    setCustomExpl('');
  };

  const sessionEnded = sessionState?.status === 'ended';

  return (
    <div className="flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#070b14] text-slate-100">
      {/* Top Classroom Header */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-950/90 px-2.5 py-2 sm:px-5 sm:py-2.5">
        {/* Left: Identity & Active Lesson */}
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-emerald-500 text-slate-950">
            <Cpu className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-white truncate">{activeBoardSpec.name}</span>
              {role === 'teacher' && (
                <span className="rounded-md bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                  Teacher Host
                </span>
              )}
              {role === 'student' && (
                <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  Student • {studentName}
                </span>
              )}
              {role === 'self-learn' && (
                <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  Self-Learning Lab
                </span>
              )}
              {/* Connection Status */}
              {role !== 'self-learn' && (
                <span
                  className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    connectionStatus === 'connected'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  <Radio className="h-2.5 w-2.5" />
                  {connectionStatus === 'connected' ? 'Live Sync' : 'Reconnecting...'}
                </span>
              )}
            </div>
            <div className="truncate text-[11px] text-slate-400">{activeDemoState.lessonTitle}</div>
          </div>
        </div>

        {/* Center/Right: Role-Specific Primary Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* STUDENT DUAL INTERACTION MODE TOGGLE */}
          {role === 'student' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-xl border border-slate-700 bg-slate-900 p-1">
                <button
                  type="button"
                  onClick={() => onStudentToggleMode('guided')}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    studentMode === 'guided'
                      ? 'bg-cyan-500 text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  Guided Mode
                </button>
                <button
                  type="button"
                  onClick={() => onStudentToggleMode('exploration')}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    studentMode === 'exploration'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Compass className="h-3.5 w-3.5" />
                  Exploration Mode
                </button>
              </div>

              {studentMode === 'exploration' && (
                <button
                  type="button"
                  onClick={() => onStudentToggleMode('guided')}
                  className="flex items-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Return to Teacher Demo
                </button>
              )}
            </div>
          )}

          {/* TEACHER SESSION SHARE & TELEMETRY */}
          {role === 'teacher' && sessionState && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="hidden items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs sm:flex">
                <span className="flex items-center gap-1 text-slate-200 font-semibold">
                  <Users className="h-3.5 w-3.5 text-cyan-400" />
                  {sessionState.students.length}
                </span>
                <span className="text-cyan-300">{guidedCount} Guided</span>
                <span className="text-amber-300">{exploreCount} Exploring</span>
              </div>

              <button
                type="button"
                onClick={handleCopyCode}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs font-bold text-cyan-300 hover:border-cyan-500"
              >
                {sessionState.sessionCode}
                <Copy className="h-3.5 w-3.5 text-slate-400" />
                {copiedCode && <span className="font-sans text-[10px] text-emerald-400">Copied!</span>}
              </button>

              <button
                type="button"
                onClick={() => setShowShareModal(true)}
                className="flex items-center gap-1.5 rounded-xl bg-cyan-500/15 border border-cyan-500/40 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25"
              >
                <QrCode className="h-3.5 w-3.5" />
                QR Share
              </button>

              <button
                type="button"
                onClick={onTeacherEndSession}
                className="flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
              >
                <Power className="h-3.5 w-3.5" />
                End Session
              </button>
            </div>
          )}

          {/* SELF-LEARN BOARD SWITCHER */}
          {role === 'self-learn' && (
            <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
              {BOARD_LIST.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    onSelfLearnChangeBoard(b.id);
                    setSelfQuizIndex(0);
                    setSelfQuizAnswer(null);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    activeDemoState.boardId === b.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {b.id === 'arduino-uno' ? 'Arduino Uno' : b.id === 'esp32' ? 'ESP32' : 'Raspberry Pi 4'}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            title={panelOpen ? 'Minimize side panel' : 'Open side panel'}
            className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
          >
            {panelOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
            <span className="hidden md:inline">{panelOpen ? 'Minimize' : 'Panel'}</span>
          </button>

          {role !== 'teacher' && (
            <button
              type="button"
              onClick={onLeave}
              className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              Exit
            </button>
          )}
        </div>
      </header>

      {/* Session Ended Banner */}
      {sessionEnded && (
        <div className="flex items-center justify-between bg-rose-950/90 px-4 py-2.5 text-xs text-rose-100 border-b border-rose-500/40">
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle className="h-4 w-4 text-rose-400" />
            This classroom session has ended by the instructor. You can return to the lobby or continue in Self-Learning Lab.
          </div>
          <button
            type="button"
            onClick={onLeave}
            className="rounded-lg bg-rose-500 px-3 py-1 font-semibold text-white hover:bg-rose-400"
          >
            Back to Lobby
          </button>
        </div>
      )}

      {/* Main Content Grid */}
      <div className="relative flex min-h-0 flex-1 flex-col gap-2 p-2 md:flex-row md:gap-3 md:p-3">
        {/* Center 3D / AR Hardware Stage */}
        <div className="relative min-h-0 min-w-0 flex-1">
          <HardwareViewport
            demoState={activeDemoState}
            viewerMode={viewerMode}
            onViewerModeChange={onViewerModeChange}
            interactive={isInteractive && !sessionEnded}
            isGuidedLocked={isGuidedLocked}
            onDemoStateChange={handleViewportChange}
            onSelectComponent={handleSelectComponent}
            onResetView={handleResetView}
            onSwitchToExplore={
              role === 'student' ? () => onStudentToggleMode('exploration') : undefined
            }
          />

          {/* Live Teacher Announcement Toast for Students (visible in both Guided & Exploration!) */}
          {role === 'student' &&
            latestAnnouncement &&
            latestAnnouncement.id !== dismissedAnnouncementId && (
              <div className="pointer-events-auto absolute bottom-16 left-3 right-3 z-20 mx-auto max-w-xl rounded-2xl border border-cyan-500/50 bg-slate-950/90 px-4 py-2.5 shadow-2xl backdrop-blur-md">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                    <div className="text-xs">
                      <span className="font-bold text-cyan-300">{latestAnnouncement.author}: </span>
                      <span className="text-slate-100">{latestAnnouncement.text}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDismissedAnnouncementId(latestAnnouncement.id)}
                    className="text-[11px] text-slate-400 hover:text-white"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

          {/* Active Quick Knowledge Check Floating Banner for Students */}
          {role === 'student' && activeQuiz && sideTab !== 'classroom' && (
            <button
              type="button"
              onClick={() => {
                setPanelOpen(true);
                setSideTab('classroom');
              }}
              className="pointer-events-auto absolute right-3 bottom-16 z-20 flex items-center gap-2 rounded-xl border border-amber-400/70 bg-amber-500/20 px-3.5 py-2 text-xs font-bold text-amber-200 shadow-lg backdrop-blur-md hover:bg-amber-500/30"
            >
              <HelpCircle className="h-4 w-4 text-amber-300 animate-pulse" />
              Live Knowledge Check — Tap to Answer
            </button>
          )}
        </div>

        {/* Minimized Floating Pill (especially handy on mobile!) */}
        {!panelOpen && (
          <div className="pointer-events-auto flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/95 px-3 py-2 shadow-xl backdrop-blur-md md:hidden">
            <div className="min-w-0 truncate text-xs text-slate-300">
              {activeDemoState.selectedComponentId
                ? activeBoardSpec.components.find((c) => c.id === activeDemoState.selectedComponentId)
                    ?.shortLabel || 'Component Selected'
                : 'Tap any pin or open Inspector & Class'}
            </div>
            <button
              type="button"
              onClick={() => setPanelOpen(true)}
              className="shrink-0 rounded-xl bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400"
            >
              Open Panel
            </button>
          </div>
        )}

        {/* Right Side Panel (Desktop) / Compact Bottom Drawer (Mobile) */}
        {panelOpen && (
          <aside className="flex h-[46dvh] w-full shrink-0 flex-col gap-2.5 overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/95 p-2.5 shadow-2xl backdrop-blur-md md:h-auto md:w-[360px] md:max-w-[370px] md:border-0 md:bg-transparent md:p-0 md:shadow-none">
            {/* Panel Tab Switcher + Explicit Minimize Button */}
            <div className="flex shrink-0 items-center gap-1.5 rounded-2xl border border-slate-800 bg-slate-900/90 p-1">
              <button
                type="button"
                onClick={() => setSideTab('inspector')}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                  sideTab === 'inspector'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Cpu className="h-3.5 w-3.5" />
                Inspector & Pins
              </button>
              <button
                type="button"
                onClick={() => setSideTab('classroom')}
                className={`relative flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                  sideTab === 'classroom'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {role === 'teacher' ? (
                  <>
                    <Users className="h-3.5 w-3.5" />
                    Class Controls
                  </>
                ) : role === 'student' ? (
                  <>
                    <Bell className="h-3.5 w-3.5" />
                    Class & Quiz
                    {activeQuiz && (
                      <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping" />
                    )}
                  </>
                ) : (
                  <>
                    <BookOpen className="h-3.5 w-3.5" />
                    Lab & Practice
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                title="Minimize panel"
                className="flex items-center justify-center rounded-xl bg-slate-800/90 p-2 text-slate-300 hover:bg-slate-700 hover:text-white"
              >
                <ChevronDown className="h-4 w-4 md:hidden" />
                <Minimize2 className="hidden h-4 w-4 md:block" />
              </button>
            </div>

            {/* Tab Content */}
            <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
              {sideTab === 'inspector' ? (
                <ComponentInspectorPanel
                  boardId={activeDemoState.boardId}
                  selectedComponentId={activeDemoState.selectedComponentId}
                  interactive={isInteractive && !sessionEnded}
                  onSelectComponent={handleSelectComponent}
                />
              ) : (
                <div className="space-y-3 pb-2">
                  {/* TEACHER CONTROLS */}
                  {role === 'teacher' && sessionState && (
                    <>
                      {/* Board Switcher */}
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
                        <div className="mb-2 text-xs font-semibold text-slate-200">
                          Active Hardware Model
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {BOARD_LIST.map((b) => (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() => onTeacherChangeBoard(b.id)}
                              className={`rounded-xl border px-2 py-2 text-[11px] font-semibold transition ${
                                activeDemoState.boardId === b.id
                                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                                  : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:text-white'
                              }`}
                            >
                              {b.id === 'arduino-uno' ? 'Uno R3' : b.id === 'esp32' ? 'ESP32' : 'Pi 4B'}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Spotlight & Animations */}
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Sparkles className="h-4 w-4 text-cyan-400" />
                            <div>
                              <div className="text-xs font-semibold text-white">Teacher Spotlight</div>
                              <div className="text-[10px] text-slate-400">
                                Dim other parts when a pin/IC is selected
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onTeacherUpdateDemo({
                                spotlightEnabled: !activeDemoState.spotlightEnabled,
                              })
                            }
                            className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                              activeDemoState.spotlightEnabled
                                ? 'bg-cyan-500 text-slate-950'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {activeDemoState.spotlightEnabled ? 'ON' : 'OFF'}
                          </button>
                        </div>

                        <div>
                          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                            <Activity className="h-3.5 w-3.5 text-emerald-400" />
                            Synchronized Demo Animations
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {(
                              [
                                ['none', 'Idle'],
                                ['power-flow', 'Power Flow'],
                                ['gpio-blink', 'LED Blink'],
                                ['pin-scan', 'Pin Scan'],
                              ] as Array<[DemoAnimation, string]>
                            ).map(([anim, label]) => (
                              <button
                                key={anim}
                                type="button"
                                onClick={() => onTeacherUpdateDemo({ activeAnimation: anim })}
                                className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition ${
                                  activeDemoState.activeAnimation === anim
                                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                    : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                                }`}
                              >
                                <Play className="h-3 w-3" />
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Connected Students Roster */}
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-200">
                            Connected Students ({sessionState.students.length})
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {guidedCount} Guided • {exploreCount} Explore
                          </span>
                        </div>
                        {sessionState.students.length === 0 ? (
                          <p className="rounded-xl bg-slate-950/60 p-3 text-center text-xs text-slate-500">
                            No students joined yet. Share code <strong className="font-mono text-cyan-300">{sessionState.sessionCode}</strong> or QR!
                          </p>
                        ) : (
                          <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                            {sessionState.students.map((st) => (
                              <div
                                key={st.studentId}
                                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
                              >
                                <span className="font-medium text-slate-200 truncate">{st.name}</span>
                                <div className="flex items-center gap-1.5">
                                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 uppercase">
                                    {st.viewerMode}
                                  </span>
                                  <span
                                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                                      st.mode === 'guided'
                                        ? 'bg-cyan-500/20 text-cyan-300'
                                        : 'bg-amber-500/20 text-amber-300'
                                    }`}
                                  >
                                    {st.mode === 'guided' ? 'Guided' : 'Exploring'}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Broadcast Announcement */}
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
                        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                          <Megaphone className="h-3.5 w-3.5 text-cyan-400" />
                          Class Announcement
                        </div>
                        <form onSubmit={handleSendAnnouncement} className="flex gap-2">
                          <input
                            type="text"
                            value={announceDraft}
                            onChange={(e) => setAnnounceDraft(e.target.value)}
                            placeholder="Send instruction to all students..."
                            className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="rounded-xl bg-cyan-500 px-3 py-2 text-slate-950 hover:bg-cyan-400"
                          >
                            <Send className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      </div>

                      {/* Quick Knowledge Check */}
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
                        <div className="mb-2 flex items-center justify-between">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                            <HelpCircle className="h-3.5 w-3.5 text-amber-400" />
                            Quick Knowledge Check
                          </div>
                          {!activeQuiz && (
                            <button
                              type="button"
                              onClick={() => setShowCustomQuiz((v) => !v)}
                              className="text-[11px] font-medium text-cyan-300 hover:underline"
                            >
                              {showCustomQuiz ? 'Use Presets' : '+ Custom'}
                            </button>
                          )}
                        </div>

                        {activeQuiz ? (
                          <div className="space-y-2.5 text-xs">
                            <div className="font-medium text-white">{activeQuiz.question}</div>
                            <div className="space-y-1">
                              {activeQuiz.options.map((opt, idx) => {
                                const count = Object.values(activeQuiz.responses).filter(
                                  (r) => r === idx,
                                ).length;
                                const total = Object.keys(activeQuiz.responses).length;
                                const isCorrect = activeQuiz.revealed && idx === activeQuiz.correctIndex;
                                return (
                                  <div
                                    key={idx}
                                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 ${
                                      isCorrect
                                        ? 'border-emerald-500 bg-emerald-500/20 text-emerald-200'
                                        : 'border-slate-800 bg-slate-950/70 text-slate-300'
                                    }`}
                                  >
                                    <span className="truncate pr-2">{opt}</span>
                                    <span className="font-mono text-[11px] text-cyan-300">
                                      {count}/{total}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                            <div className="flex gap-2">
                              {!activeQuiz.revealed && (
                                <button
                                  type="button"
                                  onClick={onTeacherRevealQuiz}
                                  className="flex-1 rounded-xl bg-emerald-500 py-2 font-bold text-slate-950 hover:bg-emerald-400"
                                >
                                  Reveal Answer
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={onTeacherCloseQuiz}
                                className="flex-1 rounded-xl border border-slate-700 bg-slate-800 py-2 font-semibold text-slate-200 hover:bg-slate-700"
                              >
                                Close Quiz
                              </button>
                            </div>
                          </div>
                        ) : showCustomQuiz ? (
                          <form onSubmit={handleLaunchCustomQuiz} className="space-y-2 text-xs">
                            <input
                              type="text"
                              required
                              value={customQ}
                              onChange={(e) => setCustomQ(e.target.value)}
                              placeholder="Enter question..."
                              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
                            />
                            {customOpts.map((opt, i) => (
                              <div key={i} className="flex items-center gap-1.5">
                                <input
                                  type="radio"
                                  name="correct"
                                  checked={customCorrect === i}
                                  onChange={() => setCustomCorrect(i)}
                                />
                                <input
                                  type="text"
                                  value={opt}
                                  onChange={(e) => {
                                    const copy = [...customOpts];
                                    copy[i] = e.target.value;
                                    setCustomOpts(copy);
                                  }}
                                  placeholder={`Option ${i + 1}`}
                                  className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-white"
                                />
                              </div>
                            ))}
                            <input
                              type="text"
                              value={customExpl}
                              onChange={(e) => setCustomExpl(e.target.value)}
                              placeholder="Explanation (shown after reveal)"
                              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
                            />
                            <button
                              type="submit"
                              className="w-full rounded-xl bg-amber-500 py-2 font-bold text-slate-950 hover:bg-amber-400"
                            >
                              Send Quiz to Class
                            </button>
                          </form>
                        ) : (
                          <div className="space-y-1.5">
                            {boardQuizzes.map((q) => (
                              <button
                                key={q.id}
                                type="button"
                                onClick={() =>
                                  onTeacherLaunchQuiz({
                                    question: q.question,
                                    options: q.options,
                                    correctIndex: q.correctIndex,
                                    explanation: q.explanation,
                                  })
                                }
                                className="w-full rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-left text-xs text-slate-200 hover:border-amber-400/50 hover:bg-slate-900"
                              >
                                <div className="font-medium line-clamp-2">{q.question}</div>
                                <div className="mt-1 text-[10px] font-semibold text-amber-400">
                                  Launch Knowledge Check →
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {/* STUDENT CLASSROOM FEED & QUIZ */}
                  {role === 'student' && sessionState && (
                    <>
                      {/* Current Demo State Card */}
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-white">Classroom Status</span>
                          <span className="font-mono text-cyan-300">{sessionState.sessionCode}</span>
                        </div>
                        <div className="mt-1.5 text-slate-400">
                          Instructor: <span className="text-slate-200">{sessionState.teacherName}</span>
                        </div>
                        <div className="mt-1 text-slate-400">
                          Your Mode:{' '}
                          <span
                            className={
                              studentMode === 'guided'
                                ? 'font-semibold text-cyan-300'
                                : 'font-semibold text-amber-300'
                            }
                          >
                            {studentMode === 'guided' ? 'Guided (Synchronized)' : 'Exploration (Local)'}
                          </span>
                        </div>
                        {studentMode === 'exploration' && (
                          <button
                            type="button"
                            onClick={() => onStudentToggleMode('guided')}
                            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-cyan-500 py-2 font-bold text-slate-950 hover:bg-cyan-400"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Return to Teacher Demo
                          </button>
                        )}
                      </div>

                      {/* Live Knowledge Check */}
                      {activeQuiz && (
                        <div className="rounded-2xl border border-amber-500/50 bg-amber-950/20 p-3.5 text-xs">
                          <div className="mb-1.5 flex items-center gap-1.5 font-bold text-amber-300">
                            <HelpCircle className="h-4 w-4" />
                            Live Knowledge Check
                          </div>
                          <p className="mb-2.5 font-medium text-white">{activeQuiz.question}</p>
                          <div className="space-y-1.5">
                            {activeQuiz.options.map((opt, idx) => {
                              const picked = myQuizAnswer === idx;
                              const isCorrect = activeQuiz.revealed && idx === activeQuiz.correctIndex;
                              const isWrongPicked =
                                activeQuiz.revealed && picked && idx !== activeQuiz.correctIndex;
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  disabled={activeQuiz.revealed}
                                  onClick={() => onStudentAnswerQuiz(idx)}
                                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
                                    isCorrect
                                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                                      : isWrongPicked
                                        ? 'border-rose-400 bg-rose-500/20 text-rose-100'
                                        : picked
                                          ? 'border-cyan-400 bg-cyan-500/20 text-white'
                                          : 'border-slate-700 bg-slate-950/70 text-slate-200 hover:border-slate-500'
                                  }`}
                                >
                                  <span>{opt}</span>
                                  {picked && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-cyan-300" />}
                                </button>
                              );
                            })}
                          </div>
                          {activeQuiz.revealed && (
                            <div className="mt-2.5 rounded-xl border border-emerald-500/40 bg-emerald-950/40 p-2.5 text-[11px] text-emerald-200">
                              <strong>Explanation:</strong> {activeQuiz.explanation}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Announcements Feed */}
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
                        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                          <Megaphone className="h-3.5 w-3.5 text-cyan-400" />
                          Teacher Announcements
                        </div>
                        <div className="space-y-2">
                          {sessionState.announcements.map((a) => (
                            <div
                              key={a.id}
                              className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-xs"
                            >
                              <div className="flex items-center justify-between text-[10px] text-slate-400">
                                <span className="font-semibold text-cyan-300">{a.author}</span>
                                <span>{new Date(a.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                              </div>
                              <p className="mt-1 text-slate-200">{a.text}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {/* SELF-LEARNING LAB CONTROLS */}
                  {role === 'self-learn' && (
                    <>
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Eye className="h-4 w-4 text-amber-400" />
                            <div>
                              <div className="text-xs font-semibold text-white">Focus Spotlight</div>
                              <div className="text-[10px] text-slate-400">
                                Dim surrounding board when inspecting a part
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onSelfLearnUpdate({
                                spotlightEnabled: !activeDemoState.spotlightEnabled,
                              })
                            }
                            className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                              activeDemoState.spotlightEnabled
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {activeDemoState.spotlightEnabled ? 'ON' : 'OFF'}
                          </button>
                        </div>

                        <div>
                          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                            <Zap className="h-3.5 w-3.5 text-emerald-400" />
                            Interactive Board Simulations
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {(
                              [
                                ['none', 'Idle'],
                                ['power-flow', 'Power Flow'],
                                ['gpio-blink', 'LED Blink'],
                                ['pin-scan', 'Pin Scan'],
                              ] as Array<[DemoAnimation, string]>
                            ).map(([anim, label]) => (
                              <button
                                key={anim}
                                type="button"
                                onClick={() => onSelfLearnUpdate({ activeAnimation: anim })}
                                className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium ${
                                  activeDemoState.activeAnimation === anim
                                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                                    : 'border-slate-800 bg-slate-950/60 text-slate-300'
                                }`}
                              >
                                <Play className="h-3 w-3" />
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Self-Check Practice Quiz */}
                      {boardQuizzes.length > 0 && (
                        <div className="rounded-2xl border border-amber-500/40 bg-amber-950/15 p-3.5 text-xs">
                          <div className="mb-2 flex items-center justify-between">
                            <span className="font-bold text-amber-300">Self-Check Quiz</span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelfQuizIndex((i) => (i + 1) % boardQuizzes.length);
                                setSelfQuizAnswer(null);
                              }}
                              className="text-[11px] text-cyan-300 hover:underline"
                            >
                              Next Question →
                            </button>
                          </div>
                          {(() => {
                            const q = boardQuizzes[selfQuizIndex % boardQuizzes.length];
                            return (
                              <>
                                <p className="mb-2 font-medium text-white">{q.question}</p>
                                <div className="space-y-1.5">
                                  {q.options.map((opt, idx) => {
                                    const picked = selfQuizAnswer === idx;
                                    const revealed = selfQuizAnswer !== null;
                                    const correct = idx === q.correctIndex;
                                    return (
                                      <button
                                        key={idx}
                                        type="button"
                                        onClick={() => setSelfQuizAnswer(idx)}
                                        className={`w-full rounded-xl border px-3 py-2 text-left transition ${
                                          revealed && correct
                                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                                            : revealed && picked && !correct
                                              ? 'border-rose-400 bg-rose-500/20 text-rose-100'
                                              : 'border-slate-800 bg-slate-950/70 text-slate-200 hover:border-slate-600'
                                        }`}
                                      >
                                        {opt}
                                      </button>
                                    );
                                  })}
                                </div>
                                {selfQuizAnswer !== null && (
                                  <div className="mt-2 rounded-xl border border-emerald-500/30 bg-emerald-950/40 p-2 text-[11px] text-emerald-200">
                                    {q.explanation}
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {showShareModal && sessionState && (
        <TeacherShareModal
          sessionCode={sessionState.sessionCode}
          boardName={activeBoardSpec.name}
          onClose={() => setShowShareModal(false)}
        />
      )}
    </div>
  );
};
