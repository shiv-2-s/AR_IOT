import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Announcement,
  BoardId,
  ClassroomSessionState,
  createInitialDemoState,
  DemoState,
  InteractionMode,
  KnowledgeCheck,
  StudentParticipant,
  UserRole,
  ViewerMode,
} from '@shared/types';
import { getSocket } from './lib/socket';
import { LandingPortal } from './components/LandingPortal';
import { ClassroomView } from './components/ClassroomView';

function getOrCreateTabStudentId(): string {
  const key = 'circuitspace_tab_student_id';
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = `stu_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(key, id);
  }
  return id;
}

export const App: React.FC = () => {
  const socket = useMemo(() => getSocket(), []);
  const studentId = useMemo(() => getOrCreateTabStudentId(), []);

  const initialJoinCode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('join') || '').trim().toUpperCase();
  }, []);

  const [role, setRole] = useState<UserRole | null>(null);
  const [sessionState, setSessionState] = useState<ClassroomSessionState | null>(null);
  const [teacherToken, setTeacherToken] = useState<string | null>(null);
  const [studentName, setStudentName] = useState<string>('Student');
  const [studentMode, setStudentMode] = useState<InteractionMode>('guided');
  const [viewerMode, setViewerMode] = useState<ViewerMode>('3d');
  const [localDemoState, setLocalDemoState] = useState<DemoState>(() =>
    createInitialDemoState('arduino-uno'),
  );
  const [connectionStatus, setConnectionStatus] = useState<
    'connected' | 'reconnecting' | 'disconnected' | 'standalone'
  >(() => (socket.connected ? 'connected' : 'reconnecting'));
  const [serverConnected, setServerConnected] = useState<boolean>(socket.connected);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const roleRef = useRef<UserRole | null>(role);
  roleRef.current = role;
  const sessionCodeRef = useRef<string | null>(sessionState?.sessionCode || null);
  sessionCodeRef.current = sessionState?.sessionCode || null;
  const teacherTokenRef = useRef<string | null>(teacherToken);
  teacherTokenRef.current = teacherToken;
  const studentNameRef = useRef<string>(studentName);
  studentNameRef.current = studentName;

  // Attempt session restore if user refreshed mid-session
  useEffect(() => {
    if (initialJoinCode) return;
    const saved = sessionStorage.getItem('circuitspace_active_session');
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved) as {
        role: UserRole;
        sessionCode?: string;
        teacherToken?: string;
        studentName?: string;
        boardId?: BoardId;
      };
      if (parsed.role === 'teacher' && parsed.sessionCode && parsed.teacherToken) {
        socket.emit(
          'session:reconnect-teacher',
          { sessionCode: parsed.sessionCode, teacherToken: parsed.teacherToken },
          (res: { ok: boolean; state?: ClassroomSessionState }) => {
            if (res?.ok && res.state) {
              setRole('teacher');
              setTeacherToken(parsed.teacherToken!);
              setSessionState(res.state);
              setLocalDemoState(res.state.demoState);
            } else {
              sessionStorage.removeItem('circuitspace_active_session');
            }
          },
        );
      } else if (parsed.role === 'student' && parsed.sessionCode) {
        socket.emit(
          'session:join',
          {
            sessionCode: parsed.sessionCode,
            studentId,
            name: parsed.studentName || 'Student',
          },
          (res: { ok: boolean; state?: ClassroomSessionState; student?: StudentParticipant }) => {
            if (res?.ok && res.state) {
              setRole('student');
              setStudentName(parsed.studentName || 'Student');
              setSessionState(res.state);
              setStudentMode(res.student?.mode || 'guided');
              setLocalDemoState(res.state.demoState);
            } else {
              sessionStorage.removeItem('circuitspace_active_session');
            }
          },
        );
      }
    } catch {
      sessionStorage.removeItem('circuitspace_active_session');
    }
  }, [initialJoinCode, socket, studentId]);

  // Socket event listeners
  useEffect(() => {
    setServerConnected(socket.connected);
    const onConnect = () => {
      setServerConnected(true);
      setConnectionStatus('connected');
      // Re-attach room membership if socket reconnected after brief drop
      const code = sessionCodeRef.current;
      if (!code) return;
      if (roleRef.current === 'teacher' && teacherTokenRef.current) {
        socket.emit(
          'session:reconnect-teacher',
          { sessionCode: code, teacherToken: teacherTokenRef.current },
          (res: { ok: boolean; state?: ClassroomSessionState }) => {
            if (res?.ok && res.state) setSessionState(res.state);
          },
        );
      } else if (roleRef.current === 'student') {
        socket.emit(
          'session:join',
          { sessionCode: code, studentId, name: studentNameRef.current },
          (res: { ok: boolean; state?: ClassroomSessionState }) => {
            if (res?.ok && res.state) setSessionState(res.state);
          },
        );
      }
    };

    const onDisconnect = () => {
      setServerConnected(false);
      setConnectionStatus('reconnecting');
    };

    const onConnectError = () => {
      setServerConnected(false);
    };

    const onDemoUpdated = (nextDemo: DemoState) => {
      setSessionState((prev) => (prev ? { ...prev, demoState: nextDemo } : prev));
    };

    const onStudentsUpdated = (students: StudentParticipant[]) => {
      setSessionState((prev) => (prev ? { ...prev, students } : prev));
    };

    const onAnnouncementNew = (announcement: Announcement) => {
      setSessionState((prev) =>
        prev
          ? {
              ...prev,
              announcements: [announcement, ...prev.announcements.filter((a) => a.id !== announcement.id)],
            }
          : prev,
      );
    };

    const onQuizUpdated = (quiz: KnowledgeCheck | null) => {
      setSessionState((prev) => (prev ? { ...prev, activeQuiz: quiz } : prev));
    };

    const onSessionEnded = () => {
      setSessionState((prev) => (prev ? { ...prev, status: 'ended' } : prev));
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('demo:state-updated', onDemoUpdated);
    socket.on('students:updated', onStudentsUpdated);
    socket.on('announcement:new', onAnnouncementNew);
    socket.on('quiz:updated', onQuizUpdated);
    socket.on('session:ended', onSessionEnded);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('demo:state-updated', onDemoUpdated);
      socket.off('students:updated', onStudentsUpdated);
      socket.off('announcement:new', onAnnouncementNew);
      socket.off('quiz:updated', onQuizUpdated);
      socket.off('session:ended', onSessionEnded);
    };
  }, [socket, studentId]);

  const handleCreateSession = useCallback(
    (teacherName: string, boardId: BoardId, lessonTitle: string) => {
      if (!socket.connected) {
        setErrorMsg(
          'Cannot reach the classroom WebSocket server. If you deployed on Vercel (static frontend), deploy the backend on Render or Railway and set VITE_SOCKET_URL, or deploy the full app on Render/Railway.',
        );
        return;
      }
      setBusyAction('create');
      setErrorMsg(null);
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          setBusyAction(null);
          setErrorMsg('Session creation timed out — check that the backend Socket.IO server is running.');
        }
      }, 4500);

      socket.emit(
        'session:create',
        { teacherName, boardId, lessonTitle },
        (res: { ok: boolean; sessionCode: string; teacherToken: string; state: ClassroomSessionState }) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          setBusyAction(null);
          if (!res?.ok) {
            setErrorMsg('Failed to create classroom session.');
            return;
          }
          setRole('teacher');
          setTeacherToken(res.teacherToken);
          setSessionState(res.state);
          setLocalDemoState(res.state.demoState);
          setConnectionStatus(socket.connected ? 'connected' : 'reconnecting');
          sessionStorage.setItem(
            'circuitspace_active_session',
            JSON.stringify({
              role: 'teacher',
              sessionCode: res.sessionCode,
              teacherToken: res.teacherToken,
            }),
          );
        },
      );
    },
    [socket],
  );

  const handleJoinSession = useCallback(
    (name: string, sessionCode: string) => {
      if (!socket.connected) {
        setErrorMsg(
          'Cannot reach the classroom WebSocket server. If you deployed on Vercel (static frontend), ensure VITE_SOCKET_URL points to your Render/Railway backend.',
        );
        return;
      }
      setBusyAction('join');
      setErrorMsg(null);
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          setBusyAction(null);
          setErrorMsg('Joining session timed out — check that the backend Socket.IO server is running.');
        }
      }, 4500);

      socket.emit(
        'session:join',
        { sessionCode, studentId, name },
        (res: {
          ok: boolean;
          error?: string;
          state?: ClassroomSessionState;
          student?: StudentParticipant;
        }) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          setBusyAction(null);
          if (!res?.ok || !res.state) {
            setErrorMsg(res?.error || 'Could not join session.');
            return;
          }
          setRole('student');
          setStudentName(name);
          setStudentMode('guided');
          setSessionState(res.state);
          setLocalDemoState(res.state.demoState);
          setConnectionStatus(socket.connected ? 'connected' : 'reconnecting');
          sessionStorage.setItem(
            'circuitspace_active_session',
            JSON.stringify({
              role: 'student',
              sessionCode: res.state.sessionCode,
              studentName: name,
            }),
          );
        },
      );
    },
    [socket, studentId],
  );

  const handleStartSelfLearn = useCallback((boardId: BoardId) => {
    setErrorMsg(null);
    setRole('self-learn');
    setSessionState(null);
    setConnectionStatus('standalone');
    setLocalDemoState(createInitialDemoState(boardId));
  }, []);

  const handleTeacherUpdateDemo = useCallback(
    (patch: Partial<DemoState>) => {
      if (!sessionState || !teacherToken) return;
      setSessionState((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          demoState: {
            ...prev.demoState,
            ...patch,
            rotation: patch.rotation ? { ...patch.rotation } : prev.demoState.rotation,
            updatedAt: Date.now(),
          },
        };
      });
      socket.emit('teacher:update-demo', {
        sessionCode: sessionState.sessionCode,
        teacherToken,
        patch,
      });
    },
    [sessionState, socket, teacherToken],
  );

  const handleTeacherChangeBoard = useCallback(
    (boardId: BoardId) => {
      if (!sessionState || !teacherToken) return;
      socket.emit(
        'teacher:change-board',
        { sessionCode: sessionState.sessionCode, teacherToken, boardId },
        (res: { ok: boolean; demoState?: DemoState }) => {
          if (res?.ok && res.demoState) {
            setSessionState((prev) => (prev ? { ...prev, demoState: res.demoState! } : prev));
          }
        },
      );
    },
    [sessionState, socket, teacherToken],
  );

  const handleTeacherAnnounce = useCallback(
    (text: string) => {
      if (!sessionState || !teacherToken) return;
      socket.emit('teacher:announce', {
        sessionCode: sessionState.sessionCode,
        teacherToken,
        text,
      });
    },
    [sessionState, socket, teacherToken],
  );

  const handleTeacherLaunchQuiz = useCallback(
    (quiz: { question: string; options: string[]; correctIndex: number; explanation: string }) => {
      if (!sessionState || !teacherToken) return;
      socket.emit('teacher:launch-quiz', {
        sessionCode: sessionState.sessionCode,
        teacherToken,
        ...quiz,
      });
    },
    [sessionState, socket, teacherToken],
  );

  const handleTeacherRevealQuiz = useCallback(() => {
    if (!sessionState || !teacherToken) return;
    socket.emit('teacher:reveal-quiz', {
      sessionCode: sessionState.sessionCode,
      teacherToken,
    });
  }, [sessionState, socket, teacherToken]);

  const handleTeacherCloseQuiz = useCallback(() => {
    if (!sessionState || !teacherToken) return;
    socket.emit('teacher:close-quiz', {
      sessionCode: sessionState.sessionCode,
      teacherToken,
    });
  }, [sessionState, socket, teacherToken]);

  const handleTeacherEndSession = useCallback(() => {
    if (!sessionState || !teacherToken) return;
    socket.emit(
      'teacher:end-session',
      { sessionCode: sessionState.sessionCode, teacherToken },
      () => {
        sessionStorage.removeItem('circuitspace_active_session');
        setRole(null);
        setSessionState(null);
        setTeacherToken(null);
      },
    );
  }, [sessionState, socket, teacherToken]);

  const handleStudentToggleMode = useCallback(
    (nextMode: InteractionMode) => {
      if (!sessionState) return;

      if (nextMode === 'exploration') {
        // Clone current teacher state into local exploration state so student begins smoothly from where class is
        setLocalDemoState({
          ...sessionState.demoState,
          rotation: { ...sessionState.demoState.rotation },
        });
        setStudentMode('exploration');
      } else {
        // Returning to Guided Mode: discard local exploration changes & immediately adopt latest teacher state
        setLocalDemoState({
          ...sessionState.demoState,
          rotation: { ...sessionState.demoState.rotation },
        });
        setStudentMode('guided');
      }

      socket.emit(
        'student:set-mode',
        { sessionCode: sessionState.sessionCode, studentId, mode: nextMode },
        (res: { ok: boolean; demoState?: DemoState }) => {
          if (res?.ok && res.demoState && nextMode === 'guided') {
            setSessionState((prev) => (prev ? { ...prev, demoState: res.demoState! } : prev));
            setLocalDemoState({
              ...res.demoState,
              rotation: { ...res.demoState.rotation },
            });
          }
        },
      );
    },
    [sessionState, socket, studentId],
  );

  const handleViewerModeChange = useCallback(
    (mode: ViewerMode) => {
      setViewerMode(mode);
      if (role === 'student' && sessionState) {
        socket.emit('student:set-viewer-mode', {
          sessionCode: sessionState.sessionCode,
          studentId,
          viewerMode: mode,
        });
      }
    },
    [role, sessionState, socket, studentId],
  );

  const handleStudentAnswerQuiz = useCallback(
    (optionIndex: number) => {
      if (!sessionState) return;
      socket.emit('student:answer-quiz', {
        sessionCode: sessionState.sessionCode,
        studentId,
        optionIndex,
      });
    },
    [sessionState, socket, studentId],
  );

  const handleSelfLearnUpdate = useCallback((patch: Partial<DemoState>) => {
    setLocalDemoState((prev) => ({
      ...prev,
      ...patch,
      rotation: patch.rotation ? { ...patch.rotation } : prev.rotation,
      updatedAt: Date.now(),
    }));
  }, []);

  const handleSelfLearnChangeBoard = useCallback((boardId: BoardId) => {
    setLocalDemoState(createInitialDemoState(boardId));
  }, []);

  const handleLeave = useCallback(() => {
    sessionStorage.removeItem('circuitspace_active_session');
    setRole(null);
    setSessionState(null);
    setTeacherToken(null);
    setViewerMode('3d');
    setErrorMsg(null);
  }, []);

  if (!role) {
    return (
      <LandingPortal
        initialJoinCode={initialJoinCode}
        serverConnected={serverConnected}
        onCreateSession={handleCreateSession}
        onJoinSession={handleJoinSession}
        onStartSelfLearn={handleStartSelfLearn}
        busyAction={busyAction}
        errorMsg={errorMsg}
      />
    );
  }

  return (
    <ClassroomView
      role={role}
      connectionStatus={connectionStatus}
      sessionState={sessionState}
      studentId={studentId}
      studentName={studentName}
      studentMode={studentMode}
      localDemoState={localDemoState}
      viewerMode={viewerMode}
      onViewerModeChange={handleViewerModeChange}
      onTeacherUpdateDemo={handleTeacherUpdateDemo}
      onTeacherChangeBoard={handleTeacherChangeBoard}
      onTeacherAnnounce={handleTeacherAnnounce}
      onTeacherLaunchQuiz={handleTeacherLaunchQuiz}
      onTeacherRevealQuiz={handleTeacherRevealQuiz}
      onTeacherCloseQuiz={handleTeacherCloseQuiz}
      onTeacherEndSession={handleTeacherEndSession}
      onStudentToggleMode={handleStudentToggleMode}
      onStudentAnswerQuiz={handleStudentAnswerQuiz}
      onSelfLearnUpdate={handleSelfLearnUpdate}
      onSelfLearnChangeBoard={handleSelfLearnChangeBoard}
      onLeave={handleLeave}
    />
  );
};

export default App;
