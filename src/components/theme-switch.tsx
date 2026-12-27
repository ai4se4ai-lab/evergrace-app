"use client";

import { flushSync } from "react-dom";

import { AutoThemeIcon, MoonIcon, SunIcon } from "@/components/icons";
import { usePreferences } from "@/components/preferences-provider";
import { revealTheme } from "@/lib/theme-reveal";
import { cn } from "@/lib/utils";
import type { Preferences } from "@/lib/validation";

const OPTIONS: { value: Preferences["theme"]; label: string; Icon: typeof SunIcon }[] = [
  { value: "light", label: "Light", Icon: SunIcon },
  { value: "dark", label: "Dark", Icon: MoonIcon },
  { value: "auto", label: "Auto (match system)", Icon: AutoThemeIcon },
];

export function ThemeSwitch() {
  const { preferences, update } = usePreferences();

  function choose(value: Preferences["theme"], button: Element) {
    const dark = value === "auto" ? window.matchMedia("(prefers-color-scheme: dark)").matches : value === "dark";
    const looksTheSame =
      preferences.highContrast || document.documentElement.dataset.theme === (dark ? "dark" : "light");
    if (looksTheSame) update({ theme: value });
    // At once, so the browser's picture of the new page has the new colors.
    else revealTheme(button, () => flushSync(() => update({ theme: value })));
  }

  return (
    <div
      role="radiogroup"
      aria-label="Colour theme"
      className="flex gap-1 rounded-xl bg-accent-soft p-1"
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const active = preferences.theme === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            title={label}
            aria-label={label}
            onClick={(event) => choose(value, event.currentTarget)}
            className={cn(
              "flex h-10 w-11 items-center justify-center rounded-[9px]",
              active ? "bg-surface text-accent-dark shadow-card" : "text-muted",
            )}
          >
            <Icon />
          </button>
        );
      })}
    </div>
  );
}
