import { Monitor, Smartphone } from 'lucide-react';
import { useUi, type LayoutMode } from '@/state/ui';

const OPTIONS: { mode: LayoutMode; label: string; Icon: typeof Smartphone }[] = [
  { mode: 'phone', label: 'Phone', Icon: Smartphone },
  { mode: 'desktop', label: 'Desktop', Icon: Monitor },
];

/**
 * The top-center frame switch. Two live buttons — Phone and Desktop — that
 * re-frame the whole app at once (no reload) and remember the choice. The
 * sliding thumb follows the active mode; the same control sits in the phone
 * top bar and floats over the desktop page.
 */
export function LayoutToggle({ className = '' }: { className?: string }) {
  const mode = useUi((s) => s.layoutMode);
  const setMode = useUi((s) => s.setLayoutMode);
  return (
    <div className={`layout-toggle ${className}`} data-mode={mode} role="group" aria-label="Layout mode">
      <span className="layout-toggle__thumb" aria-hidden="true" />
      {OPTIONS.map(({ mode: value, label, Icon }) => (
        <button
          key={value}
          type="button"
          className="layout-toggle__opt"
          aria-pressed={mode === value}
          onClick={() => setMode(value)}
        >
          <Icon aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
