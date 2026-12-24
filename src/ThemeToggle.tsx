import type { Theme } from "./useTheme";

export function ThemeToggle({
  theme,
  onToggle,
}: {
  theme: Theme;
  onToggle: () => void;
}) {
  const dark = theme === "dark";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      className="theme-toggle"
      onClick={onToggle}
      title={dark ? "Naar lichte modus" : "Naar donkere modus"}
      aria-label="Donkere modus"
    >
      <span className="theme-toggle-knob" aria-hidden="true" />
      <i className="fa-solid fa-sun theme-toggle-sun" aria-hidden="true" />
      <i className="fa-solid fa-moon theme-toggle-moon" aria-hidden="true" />
    </button>
  );
}

export function SidebarThemeRow({
  theme,
  onToggle,
}: {
  theme: Theme;
  onToggle: () => void;
}) {
  const dark = theme === "dark";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      className="ge-side-theme"
      onClick={onToggle}
      aria-label="Donkere modus"
    >
      <span className="ge-side-theme-label">
        <i className="fa-solid fa-circle-half-stroke" aria-hidden="true" />
        Donkere modus
      </span>
      <span className="theme-switch-track" aria-hidden="true">
        <span className="theme-switch-knob">
          <i className={dark ? "fa-solid fa-moon" : "fa-solid fa-sun"} aria-hidden="true" />
        </span>
      </span>
    </button>
  );
}
