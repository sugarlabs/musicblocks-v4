import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useThemeStore, type ThemePreference } from '../stores/theme';

interface ThemeToggleProps {
  className?: string;
}

const THEME_OPTIONS: readonly {
  value: ThemePreference;
  label: string;
  title: string;
  icon: LucideIcon;
}[] = [
  { value: 'light', label: 'Switch to light mode', title: 'Light Mode', icon: Sun },
  { value: 'dark', label: 'Switch to dark mode', title: 'Dark Mode', icon: Moon },
  { value: 'system', label: 'Switch to system mode', title: 'System Theme', icon: Monitor },
];
/** Three-way theme mode toggle (Light, Dark, System) for the playground top bar. */
export function ThemeToggle({ className }: ThemeToggleProps) {
  const preference = useThemeStore((state) => state.preference);
  const setPreference = useThemeStore((state) => state.setPreference);

  return (
    <div
      role="group"
      aria-label="Theme mode"
      className={cn(
        'inline-flex items-center gap-1 rounded-lg p-0.5 select-none',
        'border border-slate-200/80 bg-slate-100/80 dark:border-slate-800 dark:bg-slate-900/90',
        className,
      )}
    >
      {THEME_OPTIONS.map(({ value, label, title, icon: Icon }) => {
        const isActive = preference === value;
        return (
          <button
            key={value}
            type="button"
            aria-label={label}
            aria-pressed={isActive}
            title={title}
            onClick={() => setPreference(value)}
            className={cn(
              'flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-all',
              isActive
                ? 'bg-blue-100 text-blue-600 shadow-xs dark:bg-blue-600 dark:text-white'
                : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200',
            )}
          >
            <Icon className="h-4 w-4" />
          </button>
        );
      })}
    </div>
  );
}
