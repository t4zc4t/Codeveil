import { connect, Socket } from "node:net";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { join } from "node:path";

// Discord IPC opcodes
const OP_HANDSHAKE = 0;
const OP_FRAME = 1;
const OP_CLOSE = 2;
const OP_PING = 3;
const OP_PONG = 4;

export interface Activity {
  details?: string;
  state?: string;
  timestamps?: { start?: number; end?: number };
  assets?: {
    large_image?: string;
    large_text?: string;
    small_image?: string;
    small_text?: string;
  };
  buttons?: { label: string; url: string }[];
  status_display_type?: 0 | 1 | 2;
  instance?: boolean;
}

function socketPaths(): string[] {
  const out: string[] = [];
  if (process.platform === "win32") {
    for (let i = 0; i < 10; i++) out.push(`\\\\?\\pipe\\discord-ipc-${i}`);
    return out;
  }
  const env = process.env;
  const bases = [env.XDG_RUNTIME_DIR, env.TMPDIR, env.TMP, env.TEMP, "/tmp"].filter(
    (b): b is string => !!b,
  );
  // flatpak and snap builds put the socket in a subfolder
  const subs = ["", "app/com.discordapp.Discord", "app/dev.vencord.Vesktop", "snap.discord", "snap.discord-canary"];
  for (const base of new Set(bases)) {
    for (const sub of subs) {
      for (let i = 0; i < 10; i++) out.push(join(base, sub, `discord-ipc-${i}`));
    }
  }
  return out;
}

function encode(op: number, data: unknown): Buffer {
  const json = Buffer.from(JSON.stringify(data), "utf8");
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(json.length, 4);
  return Buffer.concat([head, json]);
}

function tryConnect(path: string, timeoutMs = 1500): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const sock = connect(path);
    const timer = setTimeout(() => {
      sock.destroy();
      reject(new Error("timeout"));
    }, timeoutMs);
    sock.once("connect", () => {
      clearTimeout(timer);
      resolve(sock);
    });
    sock.once("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

export class DiscordIpc extends EventEmitter {
  private sock?: Socket;
  private buf = Buffer.alloc(0);
  private ready = false;
  user?: { id: string; username: string; global_name?: string };

  constructor(private clientId: string) {
    super();
  }

  get connected(): boolean {
    return this.ready;
  }

  async connect(): Promise<void> {
    if (this.sock) return;
    let lastErr: unknown;
    for (const p of socketPaths()) {
      try {
        this.sock = await tryConnect(p);
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!this.sock) throw new Error(`Discord is not running (${String(lastErr)})`);

    const sock = this.sock;
    sock.on("data", (chunk) => this.onData(chunk));
    sock.on("close", () => this.teardown("closed"));
    sock.on("error", (err) => this.teardown(err.message));

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("handshake timeout")), 5000);
      this.once("ready", () => {
        clearTimeout(timer);
        resolve();
      });
      this.once("disconnected", (why: string) => {
        clearTimeout(timer);
        reject(new Error(why));
      });
      sock.write(encode(OP_HANDSHAKE, { v: 1, client_id: this.clientId }));
    });
  }

  private onData(chunk: Buffer) {
    this.buf = Buffer.concat([this.buf, chunk]);
    while (this.buf.length >= 8) {
      const op = this.buf.readInt32LE(0);
      const len = this.buf.readInt32LE(4);
      if (this.buf.length < 8 + len) return;
      const raw = this.buf.subarray(8, 8 + len).toString("utf8");
      this.buf = this.buf.subarray(8 + len);
      let msg: any;
      try {
        msg = JSON.parse(raw);
      } catch {
        continue;
      }
      this.handle(op, msg);
    }
  }

  private handle(op: number, msg: any) {
    if (op === OP_PING) {
      this.sock?.write(encode(OP_PONG, msg));
      return;
    }
    if (op === OP_CLOSE) {
      this.teardown(msg?.message ?? "closed by Discord");
      return;
    }
    if (op !== OP_FRAME) return;
    if (msg.cmd === "DISPATCH" && msg.evt === "READY") {
      this.ready = true;
      this.user = msg.data?.user;
      this.emit("ready");
    } else if (msg.evt === "ERROR") {
      this.emit("warn", msg.data?.message ?? "unknown Discord error");
    }
  }

  private teardown(why: string) {
    if (!this.sock) return;
    this.sock.removeAllListeners();
    this.sock.destroy();
    this.sock = undefined;
    this.buf = Buffer.alloc(0);
    this.ready = false;
    this.emit("disconnected", why);
  }

  setActivity(activity: Activity | null): void {
    if (!this.ready || !this.sock) return;
    this.sock.write(
      encode(OP_FRAME, {
        cmd: "SET_ACTIVITY",
        args: { pid: process.pid, activity },
        nonce: randomUUID(),
      }),
    );
  }

  close(): void {
    if (this.sock && this.ready) {
      try {
        this.setActivity(null);
        this.sock.write(encode(OP_CLOSE, {}));
      } catch {
        // socket already gone
      }
    }
    this.teardown("closed");
  }
}
