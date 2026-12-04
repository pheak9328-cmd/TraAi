import { ArrowUpRight, Sparkles, X } from 'lucide-react';
import { useEffect } from 'react';
import type { AppUpdate } from './types';

interface UpdateModalProps {
  update: AppUpdate;
  onClose: () => void;
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

/**
 * Pure-black modal shown ONLY when the user explicitly clicks the Update button.
 * Displays the Admin's message and opens the Admin's update link.
 */
export function UpdateModal({ update, onClose }: UpdateModalProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const publishedAt = formatDate(update.created_at);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-fade"
      role="dialog"
      aria-modal="true"
      aria-labelledby="traspotify-update-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-white/12 bg-[#111111] p-5 text-white shadow-2xl animate-zoom"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-key/20 text-key">
              <Sparkles size={18} strokeWidth={2.2} />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="traspotify-update-title" className="type-title-3-emphasized text-white">
                  {update.title || 'មានកំណែថ្មី (New Update)'}
                </h2>
                {update.version && (
                  <span className="rounded-pill bg-key/20 px-2 py-0.5 text-xs font-semibold text-key">
                    {update.version}
                  </span>
                )}
              </div>
              {publishedAt && <p className="mt-0.5 text-xs text-white/55">{publishedAt}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-8 shrink-0 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
            aria-label="Close"
          >
            <X size={17} strokeWidth={2.2} />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.04] p-3.5 text-sm leading-relaxed whitespace-pre-wrap text-white/90">
          {update.message}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-pill bg-white/10 px-4 text-sm font-medium text-white/85 hover:bg-white/15"
          >
            បិទ (Close)
          </button>
          <a
            href={update.link}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="inline-flex h-10 items-center gap-1.5 rounded-pill bg-key px-5 text-sm font-semibold text-white hover:opacity-90"
          >
            <span>បើក Update (Open Link)</span>
            <ArrowUpRight size={16} strokeWidth={2.2} />
          </a>
        </div>
      </div>
    </div>
  );
}
