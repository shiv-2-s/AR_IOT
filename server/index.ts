import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import { Server } from 'socket.io';
import { BoardId, DemoState, InteractionMode, ViewerMode } from '../shared/types.js';
import { SessionManager } from './sessionManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3001);
const app = express();
app.use(cors());
app.use(express.json());

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

const sessions = new SessionManager();

// Periodically prune stale disconnected student records
setInterval(() => sessions.pruneStaleDisconnected(), 30_000);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, ...sessions.getStats() });
});

app.get('/api/sessions/:code', (req, res) => {
  const summary = sessions.getSessionSummary(req.params.code);
  if (!summary) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }
  res.json(summary);
});

io.on('connection', (socket) => {
  socket.on(
    'session:create',
    (
      payload: { teacherName: string; boardId: BoardId; lessonTitle?: string },
      callback?: (res: unknown) => void,
    ) => {
      const result = sessions.createSession(
        socket.id,
        payload.teacherName,
        payload.boardId,
        payload.lessonTitle,
      );
      socket.join(result.sessionCode);
      callback?.({ ok: true, ...result });
    },
  );

  socket.on(
    'session:reconnect-teacher',
    (
      payload: { sessionCode: string; teacherToken: string },
      callback?: (res: unknown) => void,
    ) => {
      const state = sessions.reconnectTeacher(socket.id, payload.sessionCode, payload.teacherToken);
      if (!state) {
        callback?.({ ok: false, error: 'Unable to restore teacher session.' });
        return;
      }
      socket.join(state.sessionCode);
      callback?.({ ok: true, state });
    },
  );

  socket.on(
    'session:join',
    (
      payload: { sessionCode: string; studentId: string; name: string },
      callback?: (res: unknown) => void,
    ) => {
      const result = sessions.joinStudent(
        socket.id,
        payload.sessionCode,
        payload.studentId,
        payload.name,
      );
      if (!result.ok) {
        callback?.(result);
        return;
      }
      socket.join(result.state.sessionCode);
      io.to(result.state.sessionCode).emit('students:updated', result.state.students);
      callback?.(result);
    },
  );

  socket.on(
    'teacher:update-demo',
    (payload: { sessionCode: string; teacherToken: string; patch: Partial<DemoState> }) => {
      const updated = sessions.updateDemoState(payload.sessionCode, payload.teacherToken, payload.patch);
      if (!updated) return;
      socket.to(payload.sessionCode.toUpperCase()).emit('demo:state-updated', updated);
    },
  );

  socket.on(
    'teacher:change-board',
    (
      payload: { sessionCode: string; teacherToken: string; boardId: BoardId; lessonTitle?: string },
      callback?: (res: unknown) => void,
    ) => {
      const updated = sessions.changeBoard(
        payload.sessionCode,
        payload.teacherToken,
        payload.boardId,
        payload.lessonTitle,
      );
      if (!updated) {
        callback?.({ ok: false });
        return;
      }
      io.to(payload.sessionCode.toUpperCase()).emit('demo:state-updated', updated);
      callback?.({ ok: true, demoState: updated });
    },
  );

  socket.on(
    'teacher:announce',
    (
      payload: { sessionCode: string; teacherToken: string; text: string },
      callback?: (res: unknown) => void,
    ) => {
      const announcement = sessions.addAnnouncement(
        payload.sessionCode,
        payload.teacherToken,
        payload.text,
      );
      if (!announcement) {
        callback?.({ ok: false });
        return;
      }
      io.to(payload.sessionCode.toUpperCase()).emit('announcement:new', announcement);
      callback?.({ ok: true, announcement });
    },
  );

  socket.on(
    'teacher:launch-quiz',
    (
      payload: {
        sessionCode: string;
        teacherToken: string;
        question: string;
        options: string[];
        correctIndex: number;
        explanation: string;
      },
      callback?: (res: unknown) => void,
    ) => {
      const quiz = sessions.launchQuiz(payload.sessionCode, payload.teacherToken, payload);
      if (!quiz) {
        callback?.({ ok: false });
        return;
      }
      io.to(payload.sessionCode.toUpperCase()).emit('quiz:updated', quiz);
      callback?.({ ok: true, quiz });
    },
  );

  socket.on(
    'teacher:reveal-quiz',
    (payload: { sessionCode: string; teacherToken: string }) => {
      const quiz = sessions.revealQuiz(payload.sessionCode, payload.teacherToken);
      if (!quiz) return;
      io.to(payload.sessionCode.toUpperCase()).emit('quiz:updated', quiz);
    },
  );

  socket.on(
    'teacher:close-quiz',
    (payload: { sessionCode: string; teacherToken: string }) => {
      const closed = sessions.closeQuiz(payload.sessionCode, payload.teacherToken);
      if (!closed) return;
      io.to(payload.sessionCode.toUpperCase()).emit('quiz:updated', null);
    },
  );

  socket.on(
    'teacher:end-session',
    (
      payload: { sessionCode: string; teacherToken: string },
      callback?: (res: unknown) => void,
    ) => {
      const ended = sessions.endSession(payload.sessionCode, payload.teacherToken);
      if (!ended) {
        callback?.({ ok: false });
        return;
      }
      io.to(payload.sessionCode.toUpperCase()).emit('session:ended', {
        sessionCode: payload.sessionCode.toUpperCase(),
        endedAt: Date.now(),
      });
      callback?.({ ok: true });
    },
  );

  socket.on(
    'student:set-mode',
    (
      payload: { sessionCode: string; studentId: string; mode: InteractionMode },
      callback?: (res: unknown) => void,
    ) => {
      const result = sessions.setStudentMode(payload.sessionCode, payload.studentId, payload.mode);
      if (!result) {
        callback?.({ ok: false });
        return;
      }
      io.to(payload.sessionCode.toUpperCase()).emit('students:updated', result.students);
      callback?.({ ok: true, demoState: result.demoState });
    },
  );

  socket.on(
    'student:set-viewer-mode',
    (payload: { sessionCode: string; studentId: string; viewerMode: ViewerMode }) => {
      const students = sessions.setStudentViewerMode(
        payload.sessionCode,
        payload.studentId,
        payload.viewerMode,
      );
      if (!students) return;
      io.to(payload.sessionCode.toUpperCase()).emit('students:updated', students);
    },
  );

  socket.on(
    'student:answer-quiz',
    (
      payload: { sessionCode: string; studentId: string; optionIndex: number },
      callback?: (res: unknown) => void,
    ) => {
      const quiz = sessions.submitQuizAnswer(
        payload.sessionCode,
        payload.studentId,
        payload.optionIndex,
      );
      if (!quiz) {
        callback?.({ ok: false });
        return;
      }
      io.to(payload.sessionCode.toUpperCase()).emit('quiz:updated', quiz);
      callback?.({ ok: true, quiz });
    },
  );

  socket.on('disconnect', () => {
    const res = sessions.handleDisconnect(socket.id);
    if (res) {
      io.to(res.sessionCode).emit('students:updated', res.students);
    }
  });
});

// Serve built static client in production if dist/ exists
const distDir = path.resolve(__dirname, '../dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`CircuitSpace AR server listening on http://0.0.0.0:${PORT}`);
});
