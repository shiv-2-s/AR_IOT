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
import { P2PStudentClient, P2PTeacherHost } from './lib/p2pClassroom';
import { useTheme } from './lib/theme';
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
  const { theme, toggleTheme } = useTheme();
  const socket = useMemo(() => getSocket(), []);
  const studentId = useMemo(() => getOrCreateTabStudentId(), []);

  const initialJoinCode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('join') || '').trim().toUpperCase();
  }, []);

  const [role, setRole] = useState<UserRole | null>(null);
  const [transportMode, setTransportMode] = useState<'socket' | 'p2p'>('socket');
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

  const p2pHostRef = useRef<P2PTeacherHost | null>(null);
  const p2pStudentRef = useRef<P2PStudentClient | null>(null);

  const roleRef = useRef<UserRole | null>(role);
  roleRef.current = role;
  const transportRef = useRef<'socket' | 'p2p'>(transportMode);
  transportRef.current = transportMode;
  const sessionCodeRef = useRef<string | null>(sessionState?.sessionCode || null);
  sessionCodeRef.current = sessionState?.sessionCode || null;
  const teacherTokenRef = useRef<string | null>(teacherToken);
  teacherTokenRef.current = teacherToken;
  const studentNameRef = useRef<string>(studentName);
  studentNameRef.current = studentName;

  // Attempt session restore if user refreshed mid-session (Socket.IO mode)
  useEffect(() => {
    if (initialJoinCode) return;
    const saved = sessionStorage.getItem('circuitspace_active_session');
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved) as {
        role: UserRole;
        transport?: 'socket' | 'p2p';
        sessionCode?: string;
        teacherToken?: string;
        studentName?: string;
      };
      if (parsed.transport === 'p2p') {
        sessionStorage.removeItem('circuitspace_active_session');
        return;
      }
      if (parsed.role === 'teacher' && parsed.sessionCode && parsed.teacherToken) {
        socket.emit(
          'session:reconnect-teacher',
          { sessionCode: parsed.sessionCode, teacherToken: parsed.teacherToken },
          (res: { ok: boolean; state?: ClassroomSessionState }) => {
            if (res?.ok && res.state) {
              setTransportMode('socket');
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
              setTransportMode('socket');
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
      if (transportRef.current === 'socket') {
        setConnectionStatus('connected');
      }
      const code = sessionCodeRef.current;
      if (!code || transportRef.current !== 'socket') return;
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
      if (transportRef.current === 'socket') {
        setConnectionStatus('reconnecting');
      }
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

  // Cleanup P2P peers on unmount
  useEffect(() => {
    return () => {
      p2pHostRef.current?.destroy();
      p2pStudentRef.current?.destroy();
    };
  }, []);

  const handleCreateSession = useCallback(
    async (teacherName: string, boardId: BoardId, lessonTitle: string) => {
      setBusyAction('create');
      setErrorMsg(null);

      // Primary: Socket.IO server (localhost / Render / Railway / HF Spaces)
      if (socket.connected) {
        let settled = false;
        const timer = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            setBusyAction(null);
            setErrorMsg('Session creation timed out on Socket.IO server.');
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
            setTransportMode('socket');
            setRole('teacher');
            setTeacherToken(res.teacherToken);
            setSessionState(res.state);
            setLocalDemoState(res.state.demoState);
            setConnectionStatus('connected');
            sessionStorage.setItem(
              'circuitspace_active_session',
              JSON.stringify({
                role: 'teacher',
                transport: 'socket',
                sessionCode: res.sessionCode,
                teacherToken: res.teacherToken,
              }),
            );
          },
        );
        return;
      }

      // Serverless Fallback (Vercel): Browser-hosted WebRTC P2P Teacher Classroom!
      try {
        p2pHostRef.current?.destroy();
        const host = await P2PTeacherHost.create(teacherName, boardId, lessonTitle, {
          onStateChange: (nextState) => {
            setSessionState(nextState);
          },
          onError: (msg) => {
            setErrorMsg(msg);
          },
        });
        p2pHostRef.current = host;
        const state = host.getState();
        setTransportMode('p2p');
        setRole('teacher');
        setTeacherToken('p2p-host');
        setSessionState(state);
        setLocalDemoState(state.demoState);
        setConnectionStatus('connected');
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to start classroom session. Check network/WebRTC connectivity.',
        );
      } finally {
        setBusyAction(null);
      }
    },
    [socket],
  );

  const handleJoinSession = useCallback(
    async (name: string, sessionCode: string) => {
      setBusyAction('join');
      setErrorMsg(null);

      if (socket.connected) {
        let settled = false;
        const timer = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            setBusyAction(null);
            setErrorMsg('Joining session timed out.');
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
            setTransportMode('socket');
            setRole('student');
            setStudentName(name);
            setStudentMode('guided');
            setSessionState(res.state);
            setLocalDemoState(res.state.demoState);
            setConnectionStatus('connected');
            sessionStorage.setItem(
              'circuitspace_active_session',
              JSON.stringify({
                role: 'student',
                transport: 'socket',
                sessionCode: res.state.sessionCode,
                studentName: name,
              }),
            );
          },
        );
        return;
      }

      // Serverless Fallback (Vercel): Connect directly to Teacher's WebRTC P2P Host
      try {
        p2pStudentRef.current?.destroy();
        const { client, state } = await P2PStudentClient.join(sessionCode, studentId, name, {
          onDemoUpdated: (nextDemo) => {
            setSessionState((prev) => (prev ? { ...prev, demoState: nextDemo } : prev));
          },
          onStudentsUpdated: (students) => {
            setSessionState((prev) => (prev ? { ...prev, students } : prev));
          },
          onAnnouncement: (announcement) => {
            setSessionState((prev) =>
              prev
                ? {
                    ...prev,
                    announcements: [
                      announcement,
                      ...prev.announcements.filter((a) => a.id !== announcement.id),
                    ],
                  }
                : prev,
            );
          },
          onQuizUpdated: (quiz) => {
            setSessionState((prev) => (prev ? { ...prev, activeQuiz: quiz } : prev));
          },
          onSessionEnded: () => {
            setSessionState((prev) => (prev ? { ...prev, status: 'ended' } : prev));
          },
          onDisconnect: () => {
            setConnectionStatus('disconnected');
          },
        });

        p2pStudentRef.current = client;
        setTransportMode('p2p');
        setRole('student');
        setStudentName(name);
        setStudentMode('guided');
        setSessionState(state);
        setLocalDemoState(state.demoState);
        setConnectionStatus('connected');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not join P2P session.');
      } finally {
        setBusyAction(null);
      }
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
      if (transportMode === 'p2p' && p2pHostRef.current) {
        p2pHostRef.current.updateDemo(patch);
        return;
      }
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
    [sessionState, socket, teacherToken, transportMode],
  );

  const handleTeacherChangeBoard = useCallback(
    (boardId: BoardId) => {
      if (!sessionState || !teacherToken) return;
      if (transportMode === 'p2p' && p2pHostRef.current) {
        p2pHostRef.current.changeBoard(boardId);
        return;
      }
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
    [sessionState, socket, teacherToken, transportMode],
  );

  const handleTeacherAnnounce = useCallback(
    (text: string) => {
      if (!sessionState || !teacherToken) return;
      if (transportMode === 'p2p' && p2pHostRef.current) {
        p2pHostRef.current.announce(text);
        return;
      }
      socket.emit('teacher:announce', {
        sessionCode: sessionState.sessionCode,
        teacherToken,
        text,
      });
    },
    [sessionState, socket, teacherToken, transportMode],
  );

  const handleTeacherLaunchQuiz = useCallback(
    (quiz: { question: string; options: string[]; correctIndex: number; explanation: string }) => {
      if (!sessionState || !teacherToken) return;
      if (transportMode === 'p2p' && p2pHostRef.current) {
        p2pHostRef.current.launchQuiz(quiz);
        return;
      }
      socket.emit('teacher:launch-quiz', {
        sessionCode: sessionState.sessionCode,
        teacherToken,
        ...quiz,
      });
    },
    [sessionState, socket, teacherToken, transportMode],
  );

  const handleTeacherRevealQuiz = useCallback(() => {
    if (!sessionState || !teacherToken) return;
    if (transportMode === 'p2p' && p2pHostRef.current) {
      p2pHostRef.current.revealQuiz();
      return;
    }
    socket.emit('teacher:reveal-quiz', {
      sessionCode: sessionState.sessionCode,
      teacherToken,
    });
  }, [sessionState, socket, teacherToken, transportMode]);

  const handleTeacherCloseQuiz = useCallback(() => {
    if (!sessionState || !teacherToken) return;
    if (transportMode === 'p2p' && p2pHostRef.current) {
      p2pHostRef.current.closeQuiz();
      return;
    }
    socket.emit('teacher:close-quiz', {
      sessionCode: sessionState.sessionCode,
      teacherToken,
    });
  }, [sessionState, socket, teacherToken, transportMode]);

  const handleTeacherEndSession = useCallback(() => {
    if (!sessionState || !teacherToken) return;
    if (transportMode === 'p2p' && p2pHostRef.current) {
      p2pHostRef.current.endSession();
      p2pHostRef.current = null;
      sessionStorage.removeItem('circuitspace_active_session');
      setRole(null);
      setSessionState(null);
      setTeacherToken(null);
      return;
    }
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
  }, [sessionState, socket, teacherToken, transportMode]);

  const handleStudentToggleMode = useCallback(
    (nextMode: InteractionMode) => {
      if (!sessionState) return;

      if (nextMode === 'exploration') {
        setLocalDemoState({
          ...sessionState.demoState,
          rotation: { ...sessionState.demoState.rotation },
        });
        setStudentMode('exploration');
      } else {
        setLocalDemoState({
          ...sessionState.demoState,
          rotation: { ...sessionState.demoState.rotation },
        });
        setStudentMode('guided');
      }

      if (transportMode === 'p2p' && p2pStudentRef.current) {
        p2pStudentRef.current.setMode(nextMode);
        return;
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
    [sessionState, socket, studentId, transportMode],
  );

  const handleViewerModeChange = useCallback(
    (mode: ViewerMode) => {
      setViewerMode(mode);
      if (role === 'student' && sessionState) {
        if (transportMode === 'p2p' && p2pStudentRef.current) {
          p2pStudentRef.current.setViewerMode(mode);
          return;
        }
        socket.emit('student:set-viewer-mode', {
          sessionCode: sessionState.sessionCode,
          studentId,
          viewerMode: mode,
        });
      }
    },
    [role, sessionState, socket, studentId, transportMode],
  );

  const handleStudentAnswerQuiz = useCallback(
    (optionIndex: number) => {
      if (!sessionState) return;
      if (transportMode === 'p2p' && p2pStudentRef.current) {
        p2pStudentRef.current.answerQuiz(optionIndex);
        return;
      }
      socket.emit('student:answer-quiz', {
        sessionCode: sessionState.sessionCode,
        studentId,
        optionIndex,
      });
    },
    [sessionState, socket, studentId, transportMode],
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
    p2pHostRef.current?.destroy();
    p2pHostRef.current = null;
    p2pStudentRef.current?.destroy();
    p2pStudentRef.current = null;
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
        theme={theme}
        onToggleTheme={toggleTheme}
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
      theme={theme}
      onToggleTheme={toggleTheme}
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
