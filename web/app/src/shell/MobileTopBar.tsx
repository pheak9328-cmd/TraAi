import { Menu } from 'lucide-react';
import { useUi } from '@/state/ui';
import { UpdateTrigger } from '@/updates/UpdateTrigger';
import { LayoutToggle } from './LayoutToggle';

/** In the Phone frame the sidebar folds into this bar and a drawer (report §11). */
export function MobileTopBar() {
  const setDrawerOpen = useUi((s) => s.setDrawerOpen);
  return (
    <header className="hidden phone:absolute phone:inset-x-0 phone:top-0 phone:z-[calc(var(--z-web-chrome)-2)] phone:grid phone:h-(--mobile-top-bar-height) phone:grid-cols-[44px_1fr_44px] phone:items-center phone:px-3.5 phone:glass-material">
      <button className="grid size-11 place-items-center rounded-full" aria-label="Open menu" onClick={() => setDrawerOpen(true)}>
        <Menu size={22} strokeWidth={2} />
      </button>
      <LayoutToggle className="justify-self-center" />
      <div className="flex w-11 justify-end">
        <UpdateTrigger variant="topbar" />
      </div>
    </header>
  );
}
