import { describe, expect, it } from "vitest";
import { createServer, Socket } from "node:net";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DiscordIpc } from "../src/discord/ipc";

function frame(op: number, data: unknown) {
  const body = Buffer.from(JSON.stringify(data));
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

describe.skipIf(process.platform === "win32")("discord ipc", () => {
  it("handshakes and sends activity", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cv-"));
    process.env.XDG_RUNTIME_DIR = dir;
    const got: any[] = [];
    const server = createServer((sock: Socket) => {
      sock.on("data", (buf) => {
        let b = buf;
        while (b.length >= 8) {
          const op = b.readInt32LE(0);
          const len = b.readInt32LE(4);
          const msg = JSON.parse(b.subarray(8, 8 + len).toString());
          b = b.subarray(8 + len);
          got.push({ op, msg });
          if (op === 0) sock.write(frame(1, { cmd: "DISPATCH", evt: "READY", data: { user: { id: "1", username: "tester" } } }));
        }
      });
    });
    await new Promise<void>((r) => server.listen(join(dir, "discord-ipc-0"), r));

    const ipc = new DiscordIpc("123456789012345678");
    await ipc.connect();
    expect(ipc.connected).toBe(true);
    expect(ipc.user?.username).toBe("tester");
    ipc.setActivity({ details: "Editing a file" });
    await new Promise((r) => setTimeout(r, 50));
    ipc.close();
    server.close();

    expect(got[0]).toEqual({ op: 0, msg: { v: 1, client_id: "123456789012345678" } });
    expect(got[1].msg.cmd).toBe("SET_ACTIVITY");
    expect(got[1].msg.args.activity.details).toBe("Editing a file");
  });
});
