// One card per registered theme, so a new theme appears here without further changes.
import { THEMES } from "./themes";
import type { ThemePreference } from "../../shared/settings";

function Preview({ id }: { id: string }) {
  return <span className="theme-preview" data-theme-scope={id}><span /></span>;
}

export default function ThemePicker({ value, onChange }: { value: ThemePreference; onChange: (theme: ThemePreference) => void }) {
  const options: { id: ThemePreference; label: string }[] = [...THEMES, { id: "system", label: "System" }];
  return (
    <fieldset className="theme-picker">
      <legend>Theme</legend>
      {options.map((option) => (
        <label key={option.id} className={value === option.id ? "theme-card selected" : "theme-card"}>
          <input type="radio" name="desktop-theme" value={option.id} checked={value === option.id} onChange={() => onChange(option.id)} />
          <span className="theme-previews" aria-hidden="true">
            {option.id === "system" ? <><Preview id="light" /><Preview id="dark" /></> : <Preview id={option.id} />}
          </span>
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}
