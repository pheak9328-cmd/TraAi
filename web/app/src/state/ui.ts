import { create } from 'zustand';
import { isMobileBrowser } from '@/lib/platform';

export type SidePanel = 'up-next' | 'lyrics' | null;

/** Which frame the app wears: the phone layout or the compact desktop layout. */
export type LayoutMode = 'phone' | 'desktop';

const LAYOUT_KEY = 'traspotify:layout-mode';

/**
 * The remembered mode, or the one that fits this screen the first time. A
 * phone opens in Phone, a computer in Desktop; after that the choice sticks
 * across pages and reloads until the listener flips the switch again.
 */
export function initialLayoutMode(): LayoutMode {
  try {
    const saved = localStorage.getItem(LAYOUT_KEY);
    if (saved === 'phone' || saved === 'desktop') return saved;
  } catch {
    /* private mode / blocked storage: fall through to the screen guess */
  }
  if (typeof window !== 'undefined' && window.matchMedia('(max-width: 483px)').matches) return 'phone';
  return isMobileBrowser() ? 'phone' : 'desktop';
}

interface UiState {
  /** The phone/desktop frame, chosen by the top-center switch and remembered. */
  layoutMode: LayoutMode;
  setLayoutMode: (mode: LayoutMode) => void;
  /** The right-hand glass panel (report §7); one of Up Next or Lyrics at a time. */
  sidePanel: SidePanel;
  toggleSidePanel: (panel: Exclude<SidePanel, null>) => void;
  closeSidePanel: () => void;
  /** The full-screen player: artwork, controls and lyrics over the artwork's mesh (report §7). */
  fullScreen: boolean;
  setFullScreen: (open: boolean) => void;
  /** The sidebar as a drawer, below 484px where it's otherwise hidden. */
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  /** The extension install banner, dismissed for this tab only. */
  installBannerDismissed: boolean;
  dismissInstallBanner: () => void;
}

const BANNER_KEY = 'traspotify:install-banner-dismissed';

export const useUi = create<UiState>()((set) => ({
  layoutMode: initialLayoutMode(),
  setLayoutMode: (layoutMode) => {
    try {
      localStorage.setItem(LAYOUT_KEY, layoutMode);
    } catch {
      /* storage blocked: the mode still holds for this session */
    }
    applyLayoutMode(layoutMode);
    set({ layoutMode, drawerOpen: false });
  },
  sidePanel: null,
  toggleSidePanel: (panel) => set((s) => ({ sidePanel: s.sidePanel === panel ? null : panel })),
  closeSidePanel: () => set({ sidePanel: null }),
  fullScreen: false,
  setFullScreen: (fullScreen) => set({ fullScreen }),
  drawerOpen: false,
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  installBannerDismissed: sessionStorage.getItem(BANNER_KEY) === '1',
  dismissInstallBanner: () => {
    sessionStorage.setItem(BANNER_KEY, '1');
    set({ installBannerDismissed: true });
  },
}));

/**
 * Put the mode on the document root, where the mode-aware `phone:`/`desktop:`
 * variants and the layout CSS read it. The app is always the pure-black dark
 * interface the design asks for, in either frame.
 */
export function applyLayoutMode(mode: LayoutMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.layout = mode;
  root.dataset.theme = 'dark';
}

// Paint the remembered frame before React mounts, so there is no flash of the
// other layout on the way in.
applyLayoutMode(useUi.getState().layoutMode);

// For browser-driven tests, next to __bcPlayer.
if (import.meta.env.DEV) Object.assign(window, { __bcUi: useUi });
