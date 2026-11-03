export type PrivacyMode = "open" | "focus" | "ghost";
export type IdleAction = "showIdle" | "hide" | "stayActive";
export type TimerMode = "session" | "workspace" | "file" | "off";
export type DecoySource = "generated" | "custom" | "workspace";
export type SmallImage = "status" | "logo" | "none";
export type StatusDisplay = "name" | "state" | "details";

export interface Lines {
  details: string;
  state: string;
}

export interface Settings {
  clientId: string;
  privacy: {
    mode: PrivacyMode;
    showFileName: boolean;
    showWorkspaceName: boolean;
    showLanguage: boolean;
    showBranch: boolean;
    showProblems: boolean;
    showCursor: boolean;
    showRepoButton: boolean;
    hiddenWorkspaces: string[];
    hiddenWorkspaceMode: PrivacyMode;
    sensitiveFiles: string[];
    maskedFileText: string;
    maskedWorkspaceText: string;
    workspaceAliases: Record<string, string>;
    redactSecrets: boolean;
  };
  idle: {
    timeout: number;
    action: IdleAction;
    text: Lines;
  };
  decoy: {
    enabled: boolean;
    source: DecoySource;
    files: string[];
    language: "match" | "random";
    interval: number;
    jitter: number;
    whileIdle: boolean;
  };
  text: {
    open: Lines;
    focus: Lines;
    ghost: Lines;
    debugging: Lines;
    browsing: Lines;
  };
  timer: TimerMode;
  resetTimerOnIdle: boolean;
  images: {
    baseUrl: string;
    languageIcon: boolean;
    smallImage: SmallImage;
    largeText: string;
  };
  buttons: { label: string; url: string }[];
  statusDisplay: StatusDisplay;
}

export const ICON_BASE = "https://raw.githubusercontent.com/t4zc4t/Codeveil/main/assets/icons";

export const DEFAULTS: Settings = {
  clientId: "",
  privacy: {
    mode: "open",
    showFileName: true,
    showWorkspaceName: true,
    showLanguage: true,
    showBranch: false,
    showProblems: false,
    showCursor: false,
    showRepoButton: false,
    hiddenWorkspaces: [],
    hiddenWorkspaceMode: "focus",
    sensitiveFiles: [
      "**/.env*",
      "**/*secret*",
      "**/*credential*",
      "**/*password*",
      "**/*.pem",
      "**/*.key",
      "**/*.p12",
      "**/*.pfx",
      "**/id_rsa*",
      "**/id_ed25519*",
      "**/.npmrc",
      "**/.pypirc",
      "**/.netrc",
      "**/*.kdbx",
      "**/.git-credentials",
      "**/.ssh/**",
    ],
    maskedFileText: "a private file",
    maskedWorkspaceText: "a private project",
    workspaceAliases: {},
    redactSecrets: true,
  },
  idle: {
    timeout: 300,
    action: "showIdle",
    text: { details: "Idling", state: "Away from the keyboard" },
  },
  decoy: {
    enabled: false,
    source: "generated",
    files: [],
    language: "match",
    interval: 6,
    jitter: 50,
    whileIdle: true,
  },
  text: {
    open: { details: "Editing {file}", state: "In {workspace}" },
    focus: { details: "Working on a project", state: "Writing {language}" },
    ghost: { details: "Coding", state: "" },
    debugging: { details: "Debugging {file}", state: "In {workspace}" },
    browsing: { details: "Browsing files", state: "In {workspace}" },
  },
  timer: "session",
  resetTimerOnIdle: false,
  images: {
    baseUrl: ICON_BASE,
    languageIcon: true,
    smallImage: "status",
    largeText: "Writing {language}",
  },
  buttons: [],
  statusDisplay: "name",
};
