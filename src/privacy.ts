import { PrivacyMode, Settings } from "./settings";

const globCache = new Map<string, RegExp>();

// small glob matcher: **, *, ? and {a,b}
export function globToRegex(glob: string): RegExp {
  const hit = globCache.get(glob);
  if (hit) return hit;
  let re = "";
  let i = 0;
  let inGroup = false;
  while (i < glob.length) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        // "**/" matches zero or more folders
        if (glob[i + 2] === "/") {
          re += "(?:.*/)?";
          i += 3;
        } else {
          re += ".*";
          i += 2;
        }
        continue;
      }
      re += "[^/]*";
    } else if (c === "?") {
      re += "[^/]";
    } else if (c === "{") {
      inGroup = true;
      re += "(?:";
    } else if (c === "}" && inGroup) {
      inGroup = false;
      re += ")";
    } else if (c === "," && inGroup) {
      re += "|";
    } else {
      re += c.replace(/[.+^$()|[\]\\]/g, "\\$&");
    }
    i++;
  }
  const out = new RegExp(`^${re}$`, "i");
  globCache.set(glob, out);
  return out;
}

export function matchesAny(path: string, globs: string[]): boolean {
  const p = path.replace(/\\/g, "/");
  const base = p.split("/").pop() ?? p;
  return globs.some((g) => {
    const rx = globToRegex(g.replace(/\\/g, "/"));
    // patterns without a slash also get tried on the bare file name
    return rx.test(p) || (!g.includes("/") && rx.test(base));
  });
}

export function isSensitiveFile(relPath: string, s: Settings): boolean {
  return matchesAny(relPath, s.privacy.sensitiveFiles);
}

export function isHiddenWorkspace(name: string | undefined, path: string | undefined, s: Settings): boolean {
  if (!s.privacy.hiddenWorkspaces.length) return false;
  if (name && matchesAny(name, s.privacy.hiddenWorkspaces)) return true;
  if (path && matchesAny(path, s.privacy.hiddenWorkspaces)) return true;
  return false;
}

export function effectiveMode(name: string | undefined, path: string | undefined, s: Settings): PrivacyMode {
  const base = s.privacy.mode;
  if (!isHiddenWorkspace(name, path, s)) return base;
  // a hidden workspace can only make things stricter
  const rank: Record<PrivacyMode, number> = { open: 0, focus: 1, ghost: 2 };
  return rank[s.privacy.hiddenWorkspaceMode] > rank[base] ? s.privacy.hiddenWorkspaceMode : base;
}

const SECRET_PATTERNS: RegExp[] = [
  /gh[pousr]_[A-Za-z0-9]{20,}/g,
  /github_pat_[A-Za-z0-9_]{20,}/g,
  /sk-[A-Za-z0-9_-]{16,}/g,
  /xox[abprs]-[A-Za-z0-9-]{10,}/g,
  /AKIA[0-9A-Z]{16}/g,
  /AIza[0-9A-Za-z_-]{30,}/g,
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g,
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  /\b[a-f0-9]{32,}\b/gi,
];

export function redact(text: string): string {
  let out = text;
  for (const rx of SECRET_PATTERNS) out = out.replace(rx, "•••");
  return out;
}

// turns a git remote into a clean public https link, or nothing
export function cleanRepoUrl(remote: string | undefined): string | undefined {
  if (!remote) return undefined;
  let url = remote.trim();
  const ssh = /^(?:ssh:\/\/)?git@([^:/]+)[:/](.+)$/.exec(url);
  if (ssh) url = `https://${ssh[1]}/${ssh[2]}`;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return undefined;
    u.username = "";
    u.password = "";
    u.search = "";
    u.hash = "";
    u.protocol = "https:";
    return u.toString().replace(/\.git$/, "");
  } catch {
    return undefined;
  }
}
