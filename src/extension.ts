import * as vscode from "vscode";
import { basename, dirname } from "node:path";
import { Activity, DiscordIpc } from "./discord/ipc";
import { readSettings, update } from "./config";
import { DecoyRotator } from "./decoy";
import { build, EditorState } from "./presence";
import { isSensitiveFile } from "./privacy";
import { PrivacyMode, Settings } from "./settings";

const MIN_GAP = 5_000; // Discord allows about 5 updates per 20s
const PREVIEW_URI = vscode.Uri.parse("codeveil-preview:/Discord%20card.md");

class Codeveil implements vscode.Disposable {
  private ipc?: DiscordIpc;
  private settings: Settings = readSettings();
  private bar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, -10);
  private log = vscode.window.createOutputChannel("Codeveil", { log: true });
  private decoy = new DecoyRotator();
  private subs: vscode.Disposable[] = [];
  private previewEmitter = new vscode.EventEmitter<vscode.Uri>();

  private lastActive = Date.now();
  private wasIdle = false;
  private wasPaused = false;
  private started = { session: Date.now(), workspace: Date.now(), file: Date.now() };
  private lastFile?: string;
  private debugging = 0;

  private lastSent = "";
  private lastSentAt = 0;
  private pending?: NodeJS.Timeout;
  private ticker?: NodeJS.Timeout;
  private retry?: NodeJS.Timeout;
  private retryDelay = 5_000;
  private connecting = false;
  private lastActivity: Activity | null = null;
  private lastWhy = "";
  private lastMode: PrivacyMode = "open";
  private warnedNoId = false;

  private wsFiles: string[] = [];
  private gitApi: any;

  constructor(private ctx: vscode.ExtensionContext) {
    this.bar.command = "codeveil.menu";
    this.bar.show();

    const touch = () => this.touch();
    this.subs.push(
      this.bar,
      this.log,
      vscode.window.onDidChangeActiveTextEditor(() => this.onEditorChange()),
      vscode.window.onDidChangeTextEditorSelection(touch),
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.document === vscode.window.activeTextEditor?.document) touch();
      }),
      vscode.window.onDidChangeWindowState((w) => {
        if (w.focused) touch();
      }),
      vscode.languages.onDidChangeDiagnostics(() => this.schedule()),
      vscode.debug.onDidStartDebugSession(() => {
        this.debugging++;
        this.touch();
      }),
      vscode.debug.onDidTerminateDebugSession(() => {
        this.debugging = Math.max(0, this.debugging - 1);
        this.schedule();
      }),
      vscode.workspace.onDidChangeWorkspaceFolders(() => {
        this.started.workspace = Date.now();
        this.wsFiles = [];
        this.schedule();
      }),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (!e.affectsConfiguration("codeveil")) return;
        const oldId = this.settings.clientId;
        this.settings = readSettings();
        if (e.affectsConfiguration("codeveil.decoy")) this.decoy.reset();
        if (oldId !== this.settings.clientId) this.reconnect();
        this.refreshBar();
        this.schedule(true);
      }),
      vscode.workspace.registerTextDocumentContentProvider("codeveil-preview", {
        onDidChange: this.previewEmitter.event,
        provideTextDocumentContent: () => this.previewText(),
      }),
      this.previewEmitter,
    );

    this.lastFile = vscode.window.activeTextEditor?.document.uri.toString();
    this.ticker = setInterval(() => this.tick(), 5_000);
    this.refreshBar();
    if (this.isOn()) this.connect();
  }

  // ---- on / off / pause ----

  isOn(): boolean {
    const global = this.ctx.globalState.get<boolean>("on", true);
    const ws = vscode.workspace.getConfiguration("codeveil").get<boolean>("enabled", true);
    return global && ws && !this.isPaused();
  }

  pausedUntil(): number {
    return this.ctx.globalState.get<number>("pausedUntil", 0);
  }

  isPaused(): boolean {
    return this.pausedUntil() > Date.now();
  }

  async setOn(on: boolean) {
    await this.ctx.globalState.update("on", on);
    if (on) await this.ctx.globalState.update("pausedUntil", 0);
    this.applyOnOff();
  }

  async pause(minutes: number) {
    await this.ctx.globalState.update("pausedUntil", Date.now() + minutes * 60_000);
    this.applyOnOff();
  }

  private applyOnOff() {
    if (this.isOn()) {
      this.connect();
      this.schedule(true);
    } else {
      this.clearPresence();
    }
    this.refreshBar();
  }

  private clearPresence() {
    this.ipc?.setActivity(null);
    this.lastSent = "";
    this.lastActivity = null;
    this.previewEmitter.fire(PREVIEW_URI);
  }

  // ---- discord connection ----

  private async connect() {
    if (this.connecting || this.ipc?.connected) return;
    const id = this.settings.clientId;
    if (!/^\d{15,22}$/.test(id)) {
      if (!this.warnedNoId) {
        this.warnedNoId = true;
        const pick = await vscode.window.showWarningMessage(
          "Codeveil needs a Discord application ID before it can show your presence.",
          "Set ID",
        );
        if (pick) vscode.commands.executeCommand("codeveil.setClientId");
      }
      this.refreshBar();
      return;
    }
    this.connecting = true;
    clearTimeout(this.retry);
    const ipc = new DiscordIpc(id);
    ipc.on("disconnected", (why: string) => {
      this.log.info(`Disconnected: ${why}`);
      if (this.ipc === ipc) this.ipc = undefined;
      this.refreshBar();
      this.scheduleRetry();
    });
    ipc.on("warn", (msg: string) => this.log.warn(`Discord: ${msg}`));
    try {
      await ipc.connect();
      this.ipc = ipc;
      this.retryDelay = 5_000;
      this.lastSent = "";
      this.log.info(`Connected to Discord as ${ipc.user?.username ?? "unknown"}`);
      this.schedule(true);
    } catch (err) {
      this.log.debug(`Connect failed: ${String(err)}`);
      ipc.removeAllListeners();
      this.scheduleRetry();
    } finally {
      this.connecting = false;
      this.refreshBar();
    }
  }

  private scheduleRetry() {
    if (!this.isOn()) return;
    clearTimeout(this.retry);
    this.retry = setTimeout(() => this.connect(), this.retryDelay);
    this.retryDelay = Math.min(60_000, this.retryDelay * 2);
  }

  reconnect() {
    this.ipc?.close();
    this.ipc = undefined;
    this.retryDelay = 5_000;
    this.warnedNoId = false;
    if (this.isOn()) this.connect();
  }

  // ---- activity tracking ----

  private touch() {
    this.lastActive = Date.now();
    if (this.wasIdle) {
      this.wasIdle = false;
      if (this.settings.resetTimerOnIdle) {
        this.started.session = this.started.workspace = this.started.file = Date.now();
      }
    }
    this.schedule();
  }

  private onEditorChange() {
    const uri = vscode.window.activeTextEditor?.document.uri.toString();
    if (uri && uri !== this.lastFile) {
      this.lastFile = uri;
      this.started.file = Date.now();
    }
    this.touch();
  }

  private idle(): boolean {
    const t = this.settings.idle.timeout;
    return t > 0 && Date.now() - this.lastActive > t * 1000;
  }

  private tick() {
    const paused = this.isPaused();
    if (this.wasPaused && !paused) {
      // pause just ran out
      this.ctx.globalState.update("pausedUntil", 0);
      this.applyOnOff();
    }
    this.wasPaused = paused;
    const idle = this.idle();
    if (idle && !this.wasIdle) {
      this.wasIdle = true;
      this.log.debug("Went idle");
    }
    this.refreshBar();
    this.schedule();
  }

  private repoInfo(uri?: vscode.Uri): { branch?: string; remote?: string } {
    const p = this.settings.privacy;
    if (!p.showBranch && !p.showRepoButton) return {};
    try {
      if (!this.gitApi) {
        const ext = vscode.extensions.getExtension<any>("vscode.git");
        if (!ext?.isActive) return {};
        this.gitApi = ext.exports.getAPI(1);
      }
      const repo = uri ? this.gitApi.getRepository(uri) : this.gitApi.repositories[0];
      if (!repo) return {};
      const remote = repo.state.remotes.find((r: any) => r.name === "origin") ?? repo.state.remotes[0];
      return { branch: repo.state.HEAD?.name, remote: remote?.fetchUrl ?? remote?.pushUrl };
    } catch {
      return {};
    }
  }

  private async loadWorkspaceFiles() {
    if (this.wsFiles.length || !vscode.workspace.workspaceFolders?.length) return;
    const found = await vscode.workspace.findFiles(
      "**/*.{ts,tsx,js,jsx,py,rs,go,java,kt,c,cpp,cs,php,rb,swift,dart,lua,html,css,scss,vue,svelte,json,md,yml,toml,sh,sql}",
      "**/{node_modules,.git,dist,out,build,target,.venv,venv,__pycache__}/**",
      400,
    );
    this.wsFiles = found
      .map((u) => vscode.workspace.asRelativePath(u, false))
      .filter((rel) => !isSensitiveFile(rel, this.settings));
  }

  private snapshot(): EditorState {
    const ed = vscode.window.activeTextEditor;
    const folder = ed ? vscode.workspace.getWorkspaceFolder(ed.document.uri) : vscode.workspace.workspaceFolders?.[0];
    const ws = vscode.workspace.name?.replace(/\s*\(Workspace\)$/, "") ?? folder?.name;
    let errors = 0;
    let warnings = 0;
    if (this.settings.privacy.showProblems) {
      for (const [, diags] of vscode.languages.getDiagnostics()) {
        for (const d of diags) {
          if (d.severity === vscode.DiagnosticSeverity.Error) errors++;
          else if (d.severity === vscode.DiagnosticSeverity.Warning) warnings++;
        }
      }
    }
    const state: EditorState = {
      workspace: ws,
      workspacePath: folder?.uri.fsPath,
      errors,
      warnings,
      debugging: this.debugging > 0,
      idle: this.idle(),
      started: this.started,
    };
    if (ed && ["file", "untitled", "vscode-remote", "vscode-vfs"].includes(ed.document.uri.scheme)) {
      const doc = ed.document;
      const rel = vscode.workspace.asRelativePath(doc.uri, false);
      state.file = {
        name: basename(doc.fileName),
        relPath: rel,
        folder: basename(dirname(rel)) === "." ? "" : basename(dirname(rel)),
        languageId: doc.languageId,
        line: ed.selection.active.line + 1,
        col: ed.selection.active.character + 1,
        lines: doc.lineCount,
      };
    }
    const git = this.repoInfo(ed?.document.uri);
    state.branch = git.branch;
    state.remoteUrl = git.remote;
    return state;
  }

  // ---- sending ----

  schedule(force = false) {
    if (force) this.lastSent = "";
    if (this.pending) return;
    const wait = Math.max(0, MIN_GAP - (Date.now() - this.lastSentAt));
    this.pending = setTimeout(() => {
      this.pending = undefined;
      this.push();
    }, force ? Math.min(wait, 1000) : wait);
  }

  private compute(): { activity: Activity | null; why: string; mode: PrivacyMode } {
    const st = this.snapshot();
    const d = this.settings.decoy;
    let fake;
    if (d.enabled && (!st.idle || d.whileIdle)) {
      if (d.source === "workspace") this.loadWorkspaceFiles();
      fake = this.decoy.next(Date.now(), this.settings, st.file?.languageId, this.wsFiles);
    }
    return build(this.settings, st, fake);
  }

  private push() {
    if (!this.isOn()) return;
    const { activity, why, mode } = this.compute();
    this.lastActivity = activity;
    this.lastWhy = why;
    this.lastMode = mode;
    this.previewEmitter.fire(PREVIEW_URI);
    if (!this.ipc?.connected) return;
    const key = JSON.stringify(activity);
    if (key === this.lastSent) return;
    this.lastSent = key;
    this.lastSentAt = Date.now();
    this.ipc.setActivity(activity);
    this.log.trace(`Sent (${why}): ${key}`);
  }

  shuffleDecoy() {
    this.decoy.reset();
    this.schedule(true);
  }

  // ---- ui ----

  refreshBar() {
    const s = this.settings;
    const globalOn = this.ctx.globalState.get<boolean>("on", true);
    if (!globalOn) {
      this.bar.text = "$(eye-closed) Codeveil off";
      this.bar.tooltip = "Discord presence is off. Click for options.";
      this.bar.backgroundColor = undefined;
      return;
    }
    if (this.isPaused()) {
      const mins = Math.ceil((this.pausedUntil() - Date.now()) / 60_000);
      this.bar.text = `$(debug-pause) Paused ${mins}m`;
      this.bar.tooltip = "Discord presence is paused. Click for options.";
      return;
    }
    if (!vscode.workspace.getConfiguration("codeveil").get<boolean>("enabled", true)) {
      this.bar.text = "$(eye-closed) Off here";
      this.bar.tooltip = "Codeveil is turned off for this workspace.";
      return;
    }
    const icon = { open: "$(eye)", focus: "$(shield)", ghost: "$(ghost)" }[this.lastMode ?? s.privacy.mode];
    const decoy = s.decoy.enabled ? " $(shuffle)" : "";
    const conn = this.ipc?.connected ? "" : " $(debug-disconnect)";
    this.bar.text = `${icon} Codeveil${decoy}${conn}`;
    const modeName = { open: "Open", focus: "Focus", ghost: "Ghost" }[this.lastMode ?? s.privacy.mode];
    this.bar.tooltip = new vscode.MarkdownString(
      [
        `**Codeveil**: ${this.ipc?.connected ? "connected to Discord" : "waiting for Discord"}`,
        `Privacy: ${modeName}${s.decoy.enabled ? " · decoy files on" : ""}`,
        this.lastActivity?.details ? `Showing: ${this.lastActivity.details}` : "",
        "",
        "Click for options",
      ]
        .filter((l) => l !== undefined)
        .join("\n\n"),
    );
  }

  private previewText(): string {
    const a = this.lastActivity;
    const out = ["# What Discord sees right now", ""];
    if (!this.isOn()) out.push("Nothing, Codeveil is off or paused.");
    else if (!a) out.push(`Nothing, presence is hidden (${this.lastWhy || "not sent yet"}).`);
    else {
      out.push(`- Details: ${a.details ?? "(empty)"}`);
      out.push(`- State: ${a.state ?? "(empty)"}`);
      out.push(`- Large image: ${a.assets?.large_image?.split("/").pop() ?? "none"} (${a.assets?.large_text ?? ""})`);
      out.push(`- Small image: ${a.assets?.small_image?.split("/").pop() ?? "none"} (${a.assets?.small_text ?? ""})`);
      out.push(`- Timer: ${a.timestamps?.start ? "elapsed since " + new Date(a.timestamps.start).toLocaleTimeString() : "off"}`);
      out.push(`- Buttons: ${a.buttons?.map((b) => `${b.label} → ${b.url}`).join(", ") || "none"}`);
      out.push("");
      out.push(`Privacy mode: ${this.lastMode} · state: ${this.lastWhy}`);
      out.push(`Discord: ${this.ipc?.connected ? "connected" : "not connected"}`);
    }
    return out.join("\n");
  }

  async openPreview() {
    this.push();
    const doc = await vscode.workspace.openTextDocument(PREVIEW_URI);
    await vscode.window.showTextDocument(doc, { preview: true, viewColumn: vscode.ViewColumn.Beside });
  }

  dispose() {
    clearInterval(this.ticker);
    clearTimeout(this.pending);
    clearTimeout(this.retry);
    this.ipc?.close();
    this.subs.forEach((d) => d.dispose());
  }
}

let app: Codeveil | undefined;

export function activate(ctx: vscode.ExtensionContext) {
  app = new Codeveil(ctx);
  const a = app;
  const cmd = (id: string, fn: (...args: any[]) => unknown) =>
    ctx.subscriptions.push(vscode.commands.registerCommand(id, fn));

  cmd("codeveil.toggle", () => a.setOn(!ctx.globalState.get<boolean>("on", true) || a.isPaused()));
  cmd("codeveil.enable", () => a.setOn(true));
  cmd("codeveil.disable", () => a.setOn(false));
  cmd("codeveil.reconnect", () => a.reconnect());
  cmd("codeveil.preview", () => a.openPreview());
  cmd("codeveil.shuffleDecoy", () => a.shuffleDecoy());

  cmd("codeveil.pause", async () => {
    const pick = await vscode.window.showQuickPick(
      [
        { label: "15 minutes", m: 15 },
        { label: "30 minutes", m: 30 },
        { label: "1 hour", m: 60 },
        { label: "2 hours", m: 120 },
        { label: "4 hours", m: 240 },
      ],
      { title: "Hide your Discord presence for…" },
    );
    if (pick) a.pause(pick.m);
  });

  cmd("codeveil.setPrivacy", async (mode?: PrivacyMode) => {
    if (!mode) {
      const pick = await vscode.window.showQuickPick(
        [
          { label: "$(eye) Open", description: "File, project and language", mode: "open" as const },
          { label: "$(shield) Focus", description: "Shows you're working, hides file and project", mode: "focus" as const },
          { label: "$(ghost) Ghost", description: "Just says you're coding", mode: "ghost" as const },
        ],
        { title: "Privacy mode" },
      );
      mode = pick?.mode;
    }
    if (mode) await update("privacy.mode", mode);
  });

  cmd("codeveil.toggleDecoy", async () => {
    const on = !vscode.workspace.getConfiguration("codeveil").get<boolean>("decoy.enabled", false);
    await update("decoy.enabled", on);
    vscode.window.setStatusBarMessage(on ? "Codeveil: decoy files on" : "Codeveil: decoy files off", 3000);
  });

  cmd("codeveil.hideThisWorkspace", async () => {
    const name = vscode.workspace.name;
    if (!name) return vscode.window.showInformationMessage("Open a folder first.");
    const c = vscode.workspace.getConfiguration("codeveil");
    const list = c.get<string[]>("privacy.hiddenWorkspaces", []);
    if (list.includes(name)) {
      await update("privacy.hiddenWorkspaces", list.filter((n) => n !== name));
      vscode.window.showInformationMessage(`"${name}" is no longer hidden.`);
    } else {
      await update("privacy.hiddenWorkspaces", [...list, name]);
      vscode.window.showInformationMessage(`"${name}" will now use ${c.get("privacy.hiddenWorkspaceMode")} mode.`);
    }
  });

  cmd("codeveil.setClientId", async () => {
    const value = await vscode.window.showInputBox({
      title: "Discord application ID",
      prompt: "From discord.com/developers/applications (General Information → Application ID)",
      validateInput: (v) => (/^\d{15,22}$/.test(v.trim()) ? undefined : "That doesn't look like an application ID"),
    });
    if (value) await update("discord.clientId", value.trim());
  });

  cmd("codeveil.menu", async () => {
    const c = vscode.workspace.getConfiguration("codeveil");
    const on = ctx.globalState.get<boolean>("on", true) && !a.isPaused();
    const decoy = c.get<boolean>("decoy.enabled", false);
    const items = [
      { label: on ? "$(eye-closed) Turn off" : "$(eye) Turn on", id: "codeveil.toggle" },
      { label: "$(debug-pause) Pause for a while…", id: "codeveil.pause" },
      { label: "$(shield) Privacy mode…", description: c.get<string>("privacy.mode"), id: "codeveil.setPrivacy" },
      { label: decoy ? "$(shuffle) Turn decoy files off" : "$(shuffle) Turn decoy files on", id: "codeveil.toggleDecoy" },
      ...(decoy ? [{ label: "$(refresh) Show a new decoy file", id: "codeveil.shuffleDecoy" }] : []),
      { label: "$(lock) Hide / unhide this workspace", id: "codeveil.hideThisWorkspace" },
      { label: "$(preview) Preview what Discord sees", id: "codeveil.preview" },
      { label: "$(plug) Reconnect to Discord", id: "codeveil.reconnect" },
      { label: "$(gear) Settings", id: "settings" },
    ];
    const pick = await vscode.window.showQuickPick(items, { title: "Codeveil" });
    if (!pick) return;
    if (pick.id === "settings") vscode.commands.executeCommand("workbench.action.openSettings", "@ext:t4zc4t.codeveil");
    else vscode.commands.executeCommand(pick.id);
  });

  ctx.subscriptions.push(a);
}

export function deactivate() {
  app?.dispose();
  app = undefined;
}
