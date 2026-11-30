export const THEMES = ["lapis", "murex", "sepia"] as const;
export type ThemeId = (typeof THEMES)[number];

export const MODES = ["light", "dark", "system"] as const;
export type Mode = (typeof MODES)[number];

export type Appearance = "light" | "dark";

export interface Choice {
  readonly theme: ThemeId;
  readonly mode: Mode;
}

export interface Painted extends Choice {
  readonly appearance: Appearance;
}

export interface PaintConfig {
  readonly key: string;
  readonly themes: ReadonlyArray<ThemeId>;
  readonly modes: ReadonlyArray<Mode>;
  readonly fallback: Choice;
}

export const PAINT_CONFIG: PaintConfig = {
  key: "glose:appearance",
  themes: THEMES,
  modes: MODES,
  fallback: { theme: "lapis", mode: "system" },
};

export function paint(config: PaintConfig, choice?: Choice, systemDark?: boolean): Painted {
  let stored: unknown = choice ?? null;
  if (choice === undefined) {
    try {
      stored = JSON.parse(window.localStorage.getItem(config.key) ?? "null");
    } catch {
      stored = null;
    }
  }
  const field = <T extends string>(
    name: "theme" | "mode",
    allowed: ReadonlyArray<T>,
    fallback: T,
  ): T => {
    const value: unknown =
      typeof stored === "object" && stored !== null && name in stored
        ? Reflect.get(stored, name)
        : undefined;
    return allowed.find((option) => option === value) ?? fallback;
  };
  const theme = field("theme", config.themes, config.fallback.theme);
  const mode = field("mode", config.modes, config.fallback.mode);
  const systemAppearance = (): Appearance =>
    (systemDark ?? window.matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
  const appearance: Appearance = mode === "system" ? systemAppearance() : mode;
  const root = document.documentElement;
  root.dataset["theme"] = theme;
  root.dataset["appearance"] = appearance;
  return { theme, mode, appearance };
}

export const PAINT_SCRIPT = `(${paint.toString()})(${JSON.stringify(PAINT_CONFIG)});`;
