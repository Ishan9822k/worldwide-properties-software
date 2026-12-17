"use client";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** `labelled` shows the words ("Light mode" / "Dark mode") next to the icon; otherwise a compact icon button. */
export function ThemeToggle({ labelled = false, className = "" }: { labelled?: boolean; className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  // false on the server / first render, true after hydration — avoids hydration mismatch without an effect.
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const dark = mounted && resolvedTheme === "dark";
  const label = dark ? "Light mode" : "Dark mode";
  return (
    <button
      type="button"
      aria-label={dark ? "Switch to light (white) mode" : "Switch to dark mode"}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className={`inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-border bg-surface text-sm font-medium hover:bg-surface-2 ${labelled ? "px-3" : "w-9"} ${className}`}
    >
      {dark ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
      {labelled && <span>{label}</span>}
    </button>
  );
}
