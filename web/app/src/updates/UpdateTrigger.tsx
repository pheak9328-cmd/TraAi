import { ArrowUpCircle } from 'lucide-react';
import { useState } from 'react';
import { UpdateModal } from './UpdateModal';
import { useAppUpdate } from './useAppUpdate';

interface UpdateTriggerProps {
  variant: 'sidebar' | 'topbar';
  onOpen?: () => void;
}

/**
 * Quiet, click-to-open Update button.
 * Renders NOTHING when Admin has not published an active update.
 * Never opens automatically — the user must click to view the update message and link.
 */
export function UpdateTrigger({ variant, onOpen }: UpdateTriggerProps) {
  const update = useAppUpdate();
  const [open, setOpen] = useState(false);

  if (!update) return null;

  const handleOpen = () => {
    onOpen?.();
    setOpen(true);
  };

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={handleOpen}
          className="group flex h-9 w-full items-center gap-2 rounded-nav p-1 text-left type-body-reduced text-primary hover:bg-quinary"
          title={update.title || 'Update'}
        >
          <span className="inline-grid size-6 flex-none place-items-center text-key">
            <ArrowUpCircle size={18} strokeWidth={2.1} />
          </span>
          <span className="min-w-0 truncate">មាន Update ថ្មី</span>
          <span className="ml-auto rounded-[10px] bg-key px-[7px] py-0.5 text-[11px] font-semibold text-white">
            {update.version || 'New'}
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleOpen}
          className="relative grid size-11 place-items-center rounded-full text-key hover:bg-quinary"
          aria-label={update.title || 'Open update'}
          title={update.title || 'Open update'}
        >
          <ArrowUpCircle size={21} strokeWidth={2.1} />
          <span className="absolute top-2.5 right-2.5 size-2 rounded-full bg-key ring-2 ring-black" />
        </button>
      )}
      {open && <UpdateModal update={update} onClose={() => setOpen(false)} />}
    </>
  );
}
