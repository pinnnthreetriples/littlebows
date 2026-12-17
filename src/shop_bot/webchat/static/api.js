// The server: the session in this browser, the API calls and the live socket.

const KEY = "lb.web.session";

export const session = {
  get: () => localStorage.getItem(KEY) || "",
  set: (token) => localStorage.setItem(KEY, token),
  drop: () => localStorage.removeItem(KEY),
};

// Answers {status, data}; status 0 means the server could not be reached. A guest's session
// after the guest went to Telegram is refused with "moved" (chat.js shows where it went).
export async function call(path, body) {
  const headers = { "Content-Type": "application/json" };
  const token = session.get();
  if (token) headers.Authorization = `wcs ${token}`;
  try {
    const response = await fetch(`/w/api/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    return { status: response.status, data };
  } catch {
    return { status: 0, data: {} };
  }
}

// The socket for what the bot sends on its own; it comes back after a drop.
export class Live {
  constructor({ onOp, onState, onRejected }) {
    this.onOp = onOp;
    this.onState = onState;
    this.onRejected = onRejected;
    this.delay = 1000;
    this.stopped = false;
    this.socket = null;
  }

  start() {
    this.stopped = false;
    this.open();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.socket?.close();
  }

  open() {
    const scheme = location.protocol === "https:" ? "wss" : "ws";
    const socket = new WebSocket(`${scheme}://${location.host}/w/ws`);
    this.socket = socket;
    socket.onopen = () => socket.send(JSON.stringify({ session: session.get() }));
    socket.onmessage = (event) => {
      const op = JSON.parse(event.data);
      if (op.op === "ready") {
        this.delay = 1000;
        this.onState(true);
      } else {
        this.onOp(op);
      }
    };
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      this.onState(false);
      // Signed out here already: the server closing the page's socket too is no news.
      if (this.stopped) return;
      if (event.code === 4401) {
        this.onRejected();
        return;
      }
      // A newer page of this account took its place (5 at most): it opens again when woken.
      if (event.code === 4409) return;
      this.timer = setTimeout(() => this.open(), this.delay);
      this.delay = Math.min(this.delay * 2, 15000);
    };
  }

  // After the tab sleeps, phones drop sockets quietly: check at once when it is back.
  wake() {
    if (this.stopped) return;
    if (!this.socket || this.socket.readyState > WebSocket.OPEN) {
      clearTimeout(this.timer);
      this.delay = 1000;
      this.open();
    }
  }
}
