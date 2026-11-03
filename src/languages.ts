export interface Lang {
  name: string;
  icon: string;
  ext: string;
  color: string;
  short: string;
}

// languageId -> display info. icon is the png name under assets/icons
export const LANGS: Record<string, Lang> = {
  typescript: { name: "TypeScript", icon: "ts", ext: "ts", color: "#3178c6", short: "TS" },
  typescriptreact: { name: "TypeScript React", icon: "tsx", ext: "tsx", color: "#3178c6", short: "TSX" },
  javascript: { name: "JavaScript", icon: "js", ext: "js", color: "#f1e05a", short: "JS" },
  javascriptreact: { name: "JavaScript React", icon: "jsx", ext: "jsx", color: "#f1e05a", short: "JSX" },
  python: { name: "Python", icon: "py", ext: "py", color: "#3572a5", short: "PY" },
  rust: { name: "Rust", icon: "rs", ext: "rs", color: "#dea584", short: "RS" },
  go: { name: "Go", icon: "go", ext: "go", color: "#00add8", short: "GO" },
  java: { name: "Java", icon: "java", ext: "java", color: "#b07219", short: "JAVA" },
  kotlin: { name: "Kotlin", icon: "kt", ext: "kt", color: "#a97bff", short: "KT" },
  c: { name: "C", icon: "c", ext: "c", color: "#555555", short: "C" },
  cpp: { name: "C++", icon: "cpp", ext: "cpp", color: "#f34b7d", short: "C++" },
  csharp: { name: "C#", icon: "cs", ext: "cs", color: "#178600", short: "C#" },
  php: { name: "PHP", icon: "php", ext: "php", color: "#4f5d95", short: "PHP" },
  ruby: { name: "Ruby", icon: "rb", ext: "rb", color: "#cc342d", short: "RB" },
  swift: { name: "Swift", icon: "swift", ext: "swift", color: "#f05138", short: "SWIFT" },
  dart: { name: "Dart", icon: "dart", ext: "dart", color: "#00b4ab", short: "DART" },
  lua: { name: "Lua", icon: "lua", ext: "lua", color: "#000080", short: "LUA" },
  html: { name: "HTML", icon: "html", ext: "html", color: "#e34c26", short: "HTML" },
  css: { name: "CSS", icon: "css", ext: "css", color: "#663399", short: "CSS" },
  scss: { name: "SCSS", icon: "scss", ext: "scss", color: "#c6538c", short: "SCSS" },
  vue: { name: "Vue", icon: "vue", ext: "vue", color: "#41b883", short: "VUE" },
  svelte: { name: "Svelte", icon: "svelte", ext: "svelte", color: "#ff3e00", short: "SV" },
  json: { name: "JSON", icon: "json", ext: "json", color: "#cbcb41", short: "{ }" },
  jsonc: { name: "JSON", icon: "json", ext: "json", color: "#cbcb41", short: "{ }" },
  yaml: { name: "YAML", icon: "yaml", ext: "yml", color: "#cb171e", short: "YML" },
  toml: { name: "TOML", icon: "toml", ext: "toml", color: "#9c4221", short: "TOML" },
  markdown: { name: "Markdown", icon: "md", ext: "md", color: "#4a90d9", short: "MD" },
  shellscript: { name: "Shell", icon: "sh", ext: "sh", color: "#89e051", short: "SH" },
  powershell: { name: "PowerShell", icon: "ps1", ext: "ps1", color: "#012456", short: "PS" },
  sql: { name: "SQL", icon: "sql", ext: "sql", color: "#e38c00", short: "SQL" },
  dockerfile: { name: "Dockerfile", icon: "docker", ext: "Dockerfile", color: "#384d54", short: "DKR" },
  r: { name: "R", icon: "r", ext: "r", color: "#198ce7", short: "R" },
  haskell: { name: "Haskell", icon: "hs", ext: "hs", color: "#5e5086", short: "HS" },
  elixir: { name: "Elixir", icon: "ex", ext: "ex", color: "#6e4a7e", short: "EX" },
  zig: { name: "Zig", icon: "zig", ext: "zig", color: "#ec915c", short: "ZIG" },
  xml: { name: "XML", icon: "xml", ext: "xml", color: "#0060ac", short: "XML" },
  plaintext: { name: "Plain Text", icon: "txt", ext: "txt", color: "#8a8a8a", short: "TXT" },
};

export const FALLBACK: Lang = { name: "Code", icon: "file", ext: "txt", color: "#8a8a8a", short: "</>" };

export function langFor(id: string | undefined): Lang {
  if (!id) return FALLBACK;
  return LANGS[id] ?? { ...FALLBACK, name: id.charAt(0).toUpperCase() + id.slice(1) };
}

// reverse lookup for decoy files
export function langForExt(file: string): Lang {
  const lower = file.toLowerCase();
  if (lower.endsWith("dockerfile")) return LANGS.dockerfile;
  const ext = lower.split(".").pop() ?? "";
  for (const l of Object.values(LANGS)) if (l.ext.toLowerCase() === ext) return l;
  return FALLBACK;
}
