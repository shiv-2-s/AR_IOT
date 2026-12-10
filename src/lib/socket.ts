import { io, Socket } from 'socket.io-client';

export const SOCKET_SERVER_URL = (import.meta.env.VITE_SOCKET_URL as string | undefined)?.trim().replace(/\/$/, '') || '';

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io(SOCKET_SERVER_URL || undefined, {
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 600,
      reconnectionDelayMax: 4000,
      timeout: 5000,
    });
  }
  return socketInstance;
}
