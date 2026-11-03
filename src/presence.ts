import { Activity } from "./discord/ipc";
import { DecoyFile } from "./decoy";
import { langFor, Lang, FALLBACK } from "./languages";
import { cleanRepoUrl, effectiveMode, isSensitiveFile, redact } from "./privacy";
import { Lines, PrivacyMode, Settings } from "./settings";

export interface FileState {
  name: string;
  relPath: string;
  folder: string;
  languageId: string;
  line: number;
  col: number;
  lines: number;
}

export interface EditorState {
  workspace?: string;
  workspacePath?: string;
  file?: FileState;
  errors: number;
  warnings: number;
  branch?: string;
  remoteUrl?: string;
  debugging: boolean;
  idle: boolean;
  started: { session: number; workspace: number; file: number };
}

export interface BuildResult {
  activity: Activity | null;
  mode: PrivacyMode;
  why: string;
}

const HIDDEN = "";

export function fill(template: string, vars: Record<string, string>): string {
  return template
    .replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? vars[k] : ""))
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.·|-])\s*$/, "")
    .replace(/^\s*[·|-]\s+/, "")
    .trim();
}

// Discord wants 2..128 chars or nothing at all
export function clamp(text: string | undefined): string | undefined {
  if (!text) return undefined;
  let t = text.trim();
  if (!t) return undefined;
  if (t.length === 1) t += " ";
  if (t.length > 128) t = t.slice(0, 127) + "…";
  return t;
}

function pickLines(s: Settings, mode: PrivacyMode, st: EditorState, fakeIdle: boolean, hasFile: boolean): Lines {
  if (st.idle && !fakeIdle && s.idle.action === "showIdle") return s.idle.text;
  if (mode === "ghost") return s.text.ghost;
  if (mode === "focus") return s.text.focus;
  if (st.debugging) return s.text.debugging;
  if (!hasFile) return s.text.browsing;
  return s.text.open;
}

export function build(s: Settings, st: EditorState, decoy?: DecoyFile): BuildResult {
  const mode = effectiveMode(st.workspace, st.workspacePath, s);
  const p = s.privacy;

  if (st.idle && s.idle.action === "hide") {
    return { activity: null, mode, why: "idle (hidden)" };
  }
  // "stayActive" pretends nothing happened
  const fakeIdle = st.idle && s.idle.action === "stayActive";

  const realLang: Lang = st.file ? langFor(st.file.languageId) : FALLBACK;
  const sensitive = !!st.file && isSensitiveFile(st.file.relPath, s);

  let fileName = st.file?.name ?? "";
  let folder = st.file?.folder ?? "";
  let lang = realLang;
  let line = st.file?.line ?? 0;
  let lines = st.file?.lines ?? 0;
  let col = st.file?.col ?? 0;

  if (decoy) {
    fileName = decoy.name;
    folder = decoy.folder;
    lang = decoy.lang;
    line = decoy.line;
    lines = decoy.lines;
    col = 1;
  } else if (sensitive) {
    fileName = p.maskedFileText;
    folder = HIDDEN;
  }

  const showFile = mode === "open" && p.showFileName;
  const showWs = mode === "open" && p.showWorkspaceName;
  const showLang = mode !== "ghost" && p.showLanguage;

  let wsName = st.workspace ? (p.workspaceAliases[st.workspace] ?? st.workspace) : "";
  if (!showWs) wsName = p.maskedWorkspaceText;
  if (!st.workspace && showWs) wsName = "no folder";

  const vars: Record<string, string> = {
    file: showFile ? fileName : "a file",
    folder: showFile ? folder : HIDDEN,
    workspace: wsName,
    language: showLang ? lang.name : "code",
    line: showFile && p.showCursor && line ? String(line) : HIDDEN,
    col: showFile && p.showCursor && col ? String(col) : HIDDEN,
    lines: showFile && lines ? String(lines) : HIDDEN,
    errors: p.showProblems ? String(st.errors) : HIDDEN,
    warnings: p.showProblems ? String(st.warnings) : HIDDEN,
    problems: p.showProblems ? `${st.errors} errors, ${st.warnings} warnings` : HIDDEN,
    branch: mode === "open" && p.showBranch && st.branch ? st.branch : HIDDEN,
  };

  const tpl = pickLines(s, mode, st, fakeIdle, !!st.file || !!decoy);
  const scrub = (t: string) => (p.redactSecrets ? redact(t) : t);
  let details = clamp(scrub(fill(tpl.details, vars)));
  let state = clamp(scrub(fill(tpl.state, vars)));

  const activity: Activity = {};
  if (details) activity.details = details;
  if (state) activity.state = state;

  if (s.timer !== "off") {
    const key = s.timer === "session" ? "session" : s.timer === "workspace" ? "workspace" : "file";
    activity.timestamps = { start: st.started[key] };
  }

  const assets: Activity["assets"] = {};
  const base = s.images.baseUrl.replace(/\/$/, "");
  if (showLang && s.images.languageIcon) {
    assets.large_image = `${base}/${lang.icon}.png`;
    assets.large_text = clamp(scrub(fill(s.images.largeText, vars)));
  } else {
    assets.large_image = `${base}/codeveil.png`;
    assets.large_text = "Codeveil";
  }
  if (s.images.smallImage === "logo") {
    assets.small_image = `${base}/codeveil.png`;
    assets.small_text = "Codeveil";
  } else if (s.images.smallImage === "status") {
    if (st.idle && !fakeIdle) {
      assets.small_image = `${base}/idle.png`;
      assets.small_text = "Idle";
    } else if (st.debugging && mode === "open" && !decoy) {
      assets.small_image = `${base}/debug.png`;
      assets.small_text = "Debugging";
    } else {
      assets.small_image = `${base}/editor.png`;
      assets.small_text = "Visual Studio Code";
    }
  }
  activity.assets = assets;

  const buttons: { label: string; url: string }[] = [];
  if (mode === "open" && p.showRepoButton) {
    const repo = cleanRepoUrl(st.remoteUrl);
    if (repo) buttons.push({ label: "View repository", url: repo });
  }
  for (const b of s.buttons) {
    if (buttons.length >= 2) break;
    if (!b?.label || !/^https:\/\//i.test(b.url ?? "")) continue;
    buttons.push({ label: b.label.slice(0, 32), url: b.url.slice(0, 512) });
  }
  if (buttons.length) activity.buttons = buttons;

  activity.status_display_type = s.statusDisplay === "details" ? 2 : s.statusDisplay === "state" ? 1 : 0;

  return { activity, mode, why: st.idle ? (fakeIdle ? "idle (looks active)" : "idle") : "active" };
}
