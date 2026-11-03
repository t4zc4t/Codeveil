import * as vscode from "vscode";
import { DEFAULTS, Lines, Settings } from "./settings";

function lines(c: vscode.WorkspaceConfiguration, key: string, def: Lines): Lines {
  return {
    details: c.get<string>(`${key}.details`, def.details),
    state: c.get<string>(`${key}.state`, def.state),
  };
}

export function readSettings(): Settings {
  const c = vscode.workspace.getConfiguration("codeveil");
  const d = DEFAULTS;
  return {
    clientId: c.get("discord.clientId", d.clientId).trim(),
    privacy: {
      mode: c.get("privacy.mode", d.privacy.mode),
      showFileName: c.get("privacy.showFileName", d.privacy.showFileName),
      showWorkspaceName: c.get("privacy.showWorkspaceName", d.privacy.showWorkspaceName),
      showLanguage: c.get("privacy.showLanguage", d.privacy.showLanguage),
      showBranch: c.get("privacy.showBranch", d.privacy.showBranch),
      showProblems: c.get("privacy.showProblems", d.privacy.showProblems),
      showCursor: c.get("privacy.showCursor", d.privacy.showCursor),
      showRepoButton: c.get("privacy.showRepoButton", d.privacy.showRepoButton),
      hiddenWorkspaces: c.get("privacy.hiddenWorkspaces", d.privacy.hiddenWorkspaces),
      hiddenWorkspaceMode: c.get("privacy.hiddenWorkspaceMode", d.privacy.hiddenWorkspaceMode),
      sensitiveFiles: c.get("privacy.sensitiveFiles", d.privacy.sensitiveFiles),
      maskedFileText: c.get("privacy.maskedFileText", d.privacy.maskedFileText),
      maskedWorkspaceText: c.get("privacy.maskedWorkspaceText", d.privacy.maskedWorkspaceText),
      workspaceAliases: c.get("privacy.workspaceAliases", d.privacy.workspaceAliases),
      redactSecrets: c.get("privacy.redactSecrets", d.privacy.redactSecrets),
    },
    idle: {
      timeout: c.get("idle.timeout", d.idle.timeout),
      action: c.get("idle.action", d.idle.action),
      text: lines(c, "idle.text", d.idle.text),
    },
    decoy: {
      enabled: c.get("decoy.enabled", d.decoy.enabled),
      source: c.get("decoy.source", d.decoy.source),
      files: c.get("decoy.files", d.decoy.files),
      language: c.get("decoy.language", d.decoy.language),
      interval: c.get("decoy.interval", d.decoy.interval),
      jitter: c.get("decoy.jitter", d.decoy.jitter),
      whileIdle: c.get("decoy.whileIdle", d.decoy.whileIdle),
    },
    text: {
      open: lines(c, "text.open", d.text.open),
      focus: lines(c, "text.focus", d.text.focus),
      ghost: lines(c, "text.ghost", d.text.ghost),
      debugging: lines(c, "text.debugging", d.text.debugging),
      browsing: lines(c, "text.browsing", d.text.browsing),
    },
    timer: c.get("timer", d.timer),
    resetTimerOnIdle: c.get("resetTimerOnIdle", d.resetTimerOnIdle),
    images: {
      baseUrl: c.get("images.baseUrl", d.images.baseUrl) || d.images.baseUrl,
      languageIcon: c.get("images.languageIcon", d.images.languageIcon),
      smallImage: c.get("images.smallImage", d.images.smallImage),
      largeText: c.get("images.largeText", d.images.largeText),
    },
    buttons: c.get("buttons", d.buttons),
    statusDisplay: c.get("statusDisplay", d.statusDisplay),
  };
}

export async function update(key: string, value: unknown): Promise<void> {
  await vscode.workspace.getConfiguration("codeveil").update(key, value, vscode.ConfigurationTarget.Global);
}
