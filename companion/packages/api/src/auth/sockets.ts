type SessionSocket = {
  on(event: string, handler: () => void): void;
  close(code: number, reason: string): void;
};

// Index live connections by session ID, never by the reusable bearer. The
// server already keeps call rooms and device-presence state in this process.
const connections = new Map<string, Set<SessionSocket>>();

export function bindSessionSocket(socket: SessionSocket, sessionId: string, expiresAt: number) {
  const members = connections.get(sessionId) ?? new Set();
  members.add(socket);
  connections.set(sessionId, members);
  const timer = setTimeout(() => closeSessionSockets(sessionId), Math.max(0, expiresAt - Date.now()));
  timer.unref();
  const cleanup = () => {
    clearTimeout(timer);
    members.delete(socket);
    if (!members.size) connections.delete(sessionId);
  };
  socket.on('close', cleanup);
  socket.on('error', cleanup);
}

export function closeSessionSockets(sessionId: string) {
  const members = connections.get(sessionId);
  connections.delete(sessionId);
  members?.forEach((socket) => socket.close(1008, 'Session ended'));
}
