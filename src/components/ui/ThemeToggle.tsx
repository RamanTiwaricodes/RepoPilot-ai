import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { ThemePreference, useTheme } from '../../lib/theme';
import { Dropdown } from './Primitives';

const OPTIONS: Array<{ value: ThemePreference; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

export function ThemeToggle() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const ActiveIcon = resolvedTheme === 'dark' ? Moon : Sun;

  return (
    <Dropdown
      align="right"
      trigger={
        <button
          type="button"
          aria-label={`Change theme (current: ${theme})`}
          title={`Theme: ${theme} (${resolvedTheme})`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line bg-card text-fg-muted hover:bg-subtle hover:text-fg transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <ActiveIcon className="h-4 w-4" />
        </button>
      }
    >
      {(close) => (
        <div className="space-y-0.5" role="menu" aria-label="Theme options">
          {OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const selected = theme === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => {
                  setTheme(opt.value);
                  close();
                }}
                className={`w-full flex items-center justify-between rounded-[6px] px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  selected
                    ? 'bg-accent-soft text-accent'
                    : 'text-fg-muted hover:bg-subtle hover:text-fg'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Icon className="h-3.5 w-3.5" />
                  {opt.label}
                </span>
                {selected && <Check className="h-3.5 w-3.5" />}
              </button>
            );
          })}
        </div>
      )}
    </Dropdown>
  );
}
