import { LANGS, langFor, langForExt, Lang } from "./languages";
import { Settings } from "./settings";

export interface DecoyFile {
  name: string;
  folder: string;
  lang: Lang;
  line: number;
  lines: number;
}

type Style = "camel" | "pascal" | "snake" | "kebab";

const STYLE: Record<string, Style> = {
  ts: "camel", js: "camel", go: "snake", py: "snake", rs: "snake", rb: "snake",
  ex: "snake", lua: "snake", sql: "snake", sh: "kebab", c: "snake", cpp: "snake",
  tsx: "pascal", jsx: "pascal", java: "pascal", kt: "pascal", cs: "pascal",
  swift: "pascal", dart: "snake", vue: "pascal", svelte: "pascal",
  css: "kebab", scss: "kebab", html: "kebab", md: "kebab", yml: "kebab", json: "kebab",
};

const WORDS: string[][] = [
  ["index"], ["main"], ["utils"], ["helpers"], ["config"], ["api", "client"], ["server"],
  ["router"], ["routes"], ["store"], ["types"], ["constants"], ["auth"], ["session"],
  ["cache"], ["logger"], ["parser"], ["validator"], ["middleware"], ["handlers"],
  ["models"], ["schema"], ["user", "service"], ["worker"], ["queue"], ["events"],
  ["settings"], ["app"], ["core"], ["db"], ["format", "date"], ["search"], ["upload"],
  ["notifications"], ["rate", "limit"], ["retry"], ["payment", "service"], ["error", "handler"],
  ["file", "watcher"], ["theme"], ["layout"], ["profile"], ["feed"], ["sync"],
];

const COMPONENT_WORDS: string[][] = [
  ["navbar"], ["sidebar"], ["dashboard"], ["modal"], ["button"], ["user", "card"],
  ["login", "form"], ["settings", "page"], ["data", "table"], ["toast"], ["footer"],
  ["search", "bar"], ["dropdown"], ["avatar"], ["tabs"],
];

const FOLDERS: Record<string, string[]> = {
  tsx: ["components", "pages", "views", "ui"],
  jsx: ["components", "pages", "views"],
  vue: ["components", "views"],
  svelte: ["components", "routes", "lib"],
  py: ["app", "core", "services", "tests", "api"],
  rs: ["src", "src/commands", "src/net"],
  go: ["internal", "cmd", "pkg"],
  css: ["styles"], scss: ["styles"],
  md: ["docs"],
  default: ["src", "lib", "utils", "api", "services", "core"],
};

const POPULAR = ["typescript", "typescriptreact", "javascript", "python", "rust", "go", "css", "json", "markdown"];

function styled(words: string[], style: Style): string {
  switch (style) {
    case "pascal":
      return words.map((w) => w[0].toUpperCase() + w.slice(1)).join("");
    case "camel":
      return words.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w)).join("");
    case "kebab":
      return words.join("-");
    default:
      return words.join("_");
  }
}

export type Rng = () => number;

function pick<T>(arr: T[], rng: Rng): T {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

export function generateName(lang: Lang, rng: Rng): { name: string; folder: string } {
  if (lang.ext === "Dockerfile") return { name: "Dockerfile", folder: "" };
  const style = STYLE[lang.ext] ?? "camel";
  const pool = style === "pascal" && ["tsx", "jsx", "vue", "svelte"].includes(lang.ext) ? COMPONENT_WORDS : WORDS;
  const words = pick(pool, rng);
  const folder = pick(FOLDERS[lang.ext] ?? FOLDERS.default, rng);
  return { name: `${styled(words, style)}.${lang.ext}`, folder };
}

function fakeLines(rng: Rng): { line: number; lines: number } {
  const lines = 40 + Math.floor(rng() * 560);
  return { line: 1 + Math.floor(rng() * lines), lines };
}

export class DecoyRotator {
  private current?: DecoyFile;
  private nextAt = 0;

  constructor(private rng: Rng = Math.random) {}

  reset(): void {
    this.current = undefined;
    this.nextAt = 0;
  }

  // how long until the next swap, in ms, randomised by jitter
  private delay(s: Settings): number {
    const base = Math.max(1, s.decoy.interval) * 60_000;
    const j = Math.min(100, Math.max(0, s.decoy.jitter)) / 100;
    const factor = 1 + (this.rng() * 2 - 1) * j;
    return Math.max(30_000, Math.round(base * factor));
  }

  private build(s: Settings, realLang: string | undefined, workspaceFiles: string[]): DecoyFile {
    const { line, lines } = fakeLines(this.rng);
    if (s.decoy.source === "custom" && s.decoy.files.length) {
      const entry = pick(s.decoy.files, this.rng).replace(/\\/g, "/");
      const parts = entry.split("/");
      const name = parts.pop()!;
      return { name, folder: parts.join("/"), lang: langForExt(name), line, lines };
    }
    if (s.decoy.source === "workspace" && workspaceFiles.length) {
      const entry = pick(workspaceFiles, this.rng).replace(/\\/g, "/");
      const parts = entry.split("/");
      const name = parts.pop()!;
      return { name, folder: parts.pop() ?? "", lang: langForExt(name), line, lines };
    }
    const langId = s.decoy.language === "match" && realLang && LANGS[realLang] ? realLang : pick(POPULAR, this.rng);
    const lang = langFor(langId);
    const { name, folder } = generateName(lang, this.rng);
    return { name, folder, lang, line, lines };
  }

  next(now: number, s: Settings, realLang?: string, workspaceFiles: string[] = []): DecoyFile {
    if (!this.current || now >= this.nextAt) {
      let fresh = this.build(s, realLang, workspaceFiles);
      // try a couple of times to avoid showing the same file twice in a row
      for (let i = 0; i < 4 && this.current && fresh.name === this.current.name; i++) {
        fresh = this.build(s, realLang, workspaceFiles);
      }
      this.current = fresh;
      this.nextAt = now + this.delay(s);
    } else {
      // nudge the cursor a bit so it looks like typing
      const c = this.current;
      const step = Math.floor(this.rng() * 7) - 2;
      c.line = Math.min(c.lines, Math.max(1, c.line + step));
      if (c.line === c.lines) c.lines += 1;
    }
    return { ...this.current };
  }

  get dueAt(): number {
    return this.nextAt;
  }
}
