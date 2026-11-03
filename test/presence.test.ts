import { describe, expect, it } from "vitest";
import { build, EditorState } from "../src/presence";
import { DEFAULTS, Settings } from "../src/settings";
import { cleanRepoUrl, matchesAny, redact } from "../src/privacy";
import { DecoyRotator } from "../src/decoy";

const clone = (): Settings => structuredClone(DEFAULTS);

function state(over: Partial<EditorState> = {}): EditorState {
  return {
    workspace: "jocasta",
    workspacePath: "/home/me/codes/jocasta",
    file: { name: "server.ts", relPath: "src/server.ts", folder: "src", languageId: "typescript", line: 12, col: 4, lines: 200 },
    errors: 2,
    warnings: 1,
    branch: "secret-feature",
    remoteUrl: "https://user:ghp_abcdefghijklmnopqrstuvwxyz0123@github.com/me/jocasta.git",
    debugging: false,
    idle: false,
    started: { session: 1, workspace: 2, file: 3 },
    ...over,
  };
}

describe("privacy modes", () => {
  it("open shows file and workspace", () => {
    const { activity } = build(clone(), state());
    expect(activity?.details).toBe("Editing server.ts");
    expect(activity?.state).toBe("In jocasta");
    expect(activity?.assets?.large_image).toMatch(/ts\.png$/);
  });

  it("focus never leaks the file or project", () => {
    const s = clone();
    s.privacy.mode = "focus";
    s.text.focus = { details: "{file} {workspace} {branch}", state: "{language}" };
    const { activity } = build(s, state());
    const json = JSON.stringify(activity);
    expect(json).not.toContain("server.ts");
    expect(json).not.toContain("jocasta");
    expect(json).not.toContain("secret-feature");
    expect(activity?.state).toBe("TypeScript");
  });

  it("ghost hides the language too", () => {
    const s = clone();
    s.privacy.mode = "ghost";
    const { activity } = build(s, state());
    expect(activity?.details).toBe("Coding");
    expect(activity?.state).toBeUndefined();
    expect(JSON.stringify(activity)).not.toContain("TypeScript");
  });

  it("hidden workspaces are forced stricter", () => {
    const s = clone();
    s.privacy.hiddenWorkspaces = ["**/codes/**"];
    const { activity, mode } = build(s, state());
    expect(mode).toBe("focus");
    expect(JSON.stringify(activity)).not.toContain("server.ts");
  });

  it("masks sensitive files", () => {
    const { activity } = build(clone(), state({ file: { name: ".env.local", relPath: ".env.local", folder: "", languageId: "dotenv", line: 1, col: 1, lines: 3 } }));
    expect(activity?.details).toBe("Editing a private file");
  });

  it("aliases workspaces", () => {
    const s = clone();
    s.privacy.workspaceAliases = { jocasta: "Side project" };
    expect(build(s, state()).activity?.state).toBe("In Side project");
  });

  it("no repo button or branch unless asked", () => {
    const s = clone();
    s.text.open.state = "on {branch}";
    const { activity } = build(s, state());
    expect(activity?.buttons).toBeUndefined();
    expect(activity?.state).toBe("on");
  });

  it("repo button strips credentials", () => {
    const s = clone();
    s.privacy.showRepoButton = true;
    const { activity } = build(s, state());
    expect(activity?.buttons?.[0].url).toBe("https://github.com/me/jocasta");
  });
});

describe("idle", () => {
  it("shows idle text", () => {
    expect(build(clone(), state({ idle: true })).activity?.details).toBe("Idling");
  });
  it("can hide the card", () => {
    const s = clone();
    s.idle.action = "hide";
    expect(build(s, state({ idle: true })).activity).toBeNull();
  });
  it("can pretend to be active", () => {
    const s = clone();
    s.idle.action = "stayActive";
    const { activity } = build(s, state({ idle: true }));
    expect(activity?.details).toBe("Editing server.ts");
    expect(activity?.assets?.small_image).toMatch(/editor\.png$/);
  });
});

describe("decoy files", () => {
  it("replaces the real file", () => {
    const s = clone();
    s.decoy.enabled = true;
    let seed = 0.3;
    const rot = new DecoyRotator(() => (seed = (seed * 9301 + 0.49297) % 1));
    const fake = rot.next(0, s, "typescript");
    const { activity } = build(s, state(), fake);
    expect(activity?.details).not.toContain("server.ts");
    expect(fake.name.endsWith(".ts")).toBe(true);
  });

  it("swaps only after the interval", () => {
    const s = clone();
    s.decoy.jitter = 0;
    s.decoy.interval = 5;
    const rot = new DecoyRotator();
    const a = rot.next(0, s, "python");
    expect(rot.next(60_000, s, "python").name).toBe(a.name);
    expect(rot.dueAt).toBe(300_000);
  });

  it("uses custom lists", () => {
    const s = clone();
    s.decoy.source = "custom";
    s.decoy.files = ["lib/thing.rs"];
    const f = new DecoyRotator().next(0, s);
    expect(f.name).toBe("thing.rs");
    expect(f.lang.name).toBe("Rust");
  });
});

describe("helpers", () => {
  it("globs", () => {
    expect(matchesAny("config/.env.production", ["**/.env*"])).toBe(true);
    expect(matchesAny("src/app.ts", ["**/.env*"])).toBe(false);
    expect(matchesAny("keys/server.pem", ["*.pem"])).toBe(true);
    expect(matchesAny("client-acme", ["client-*"])).toBe(true);
  });
  it("redacts tokens and emails", () => {
    expect(redact("fix ghp_abcdefghijklmnopqrstuvwxyz0123 for me@mail.com")).toBe("fix ••• for •••");
  });
  it("cleans ssh remotes", () => {
    expect(cleanRepoUrl("git@github.com:me/repo.git")).toBe("https://github.com/me/repo");
    expect(cleanRepoUrl("file:///tmp/x")).toBeUndefined();
  });
  it("keeps card lines in Discord limits", () => {
    const s = clone();
    s.text.open.details = "x".repeat(300);
    expect(build(s, state()).activity?.details?.length).toBe(128);
  });
});
