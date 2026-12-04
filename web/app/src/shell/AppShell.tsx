import { lazy, Suspense, useEffect } from 'react';
import { resumeSession } from '@/party/listenTogether';
import { startPartySync } from '@/party/partySync';
import { useDiscordPresence } from '@/playback/discordPresence';
import { startHistoryReporting } from '@/playback/historyReporting';
import { startLivePresence } from '@/playback/livePresence';
import { Outlet } from 'react-router';
import { PrefetchLink } from '@/components/PrefetchLink';
import { LogoMark } from '@/components/icons/LogoMark';
import { config } from '@/config';
import { useExtension } from '@/extension/useExtension';
import { onIdle } from '@/lib/idle';
import { isMobileBrowser } from '@/lib/platform';
import { useUi } from '@/state/ui';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';
import { Banner, bannerButtonClass } from './Banner';
import { LayoutToggle } from './LayoutToggle';
import { MobileTopBar } from './MobileTopBar';
import { PlayerBar } from './PlayerBar';
import { SidePanel } from './SidePanel';
import { Sidebar } from './Sidebar';

const mobile = isMobileBrowser();

// It carries am-lyrics; loaded the first time it opens, as the side panel's lyrics are.
const FullScreenPlayer = lazy(() => import('./FullScreenPlayer').then((m) => ({ default: m.FullScreenPlayer })));

/**
 * The app frame (report §1): glass sidebar, the scrolling page, the floating
 * player pill, the side panel, and the bottom band when there is one.
 */
export function AppShell() {
  useKeyboardShortcuts();
  useDiscordPresence();
  // The three background services start once the first paint is idle, so
  // they never compete with the shell's own mount. Each effect still owns
  // its service's teardown, including a start that never fired.
  // Listen Together: pick a party back up after a reload, and keep the player in step with it.
  useEffect(() => {
    let stop: (() => void) | undefined;
    const cancel = onIdle(() => {
      resumeSession();
      stop = startPartySync();
    });
    return () => {
      cancel();
      stop?.();
    };
  }, []);
  // Plays into the account's YouTube Music history (Settings › Share Listening Activity).
  useEffect(() => {
    let stop: (() => void) | undefined;
    const cancel = onIdle(() => {
      stop = startHistoryReporting();
    });
    return () => {
      cancel();
      stop?.();
    };
  }, []);
  // Counts this tab in the "listening now" figure beside the phone and PC apps.
  useEffect(() => {
    let stop: (() => void) | undefined;
    const cancel = onIdle(() => {
      stop = startLivePresence();
    });
    return () => {
      cancel();
      stop?.();
    };
  }, []);
  const extension = useExtension();
  const bannerDismissed = useUi((s) => s.installBannerDismissed);
  const dismissBanner = useUi((s) => s.dismissInstallBanner);
  const fullScreen = useUi((s) => s.fullScreen);
  const layoutMode = useUi((s) => s.layoutMode);

  let banner = null;
  if (mobile) {
    banner = (
      <Banner
        title="Traspotify is better in the app."
        detail="Phone browsers can’t run the Traspotify extension. The Android app has everything."
        action={
          <a className={bannerButtonClass} href={config.androidAppUrl} target="_blank" rel="noreferrer">
            Get the App
          </a>
        }
      />
    );
  } else if (extension.state === 'missing' && !bannerDismissed) {
    banner = (
      <Banner
        title="Play YouTube Music with the Traspotify extension."
        detail="Playback, YouTube Music sign-in, Spotify and Discord need the extension. Addons and lyrics work without it."
        action={
          <PrefetchLink className={bannerButtonClass} to="/extension">
            Get the Extension
          </PrefetchLink>
        }
        onDismiss={dismissBanner}
      />
    );
  }

  return (
    <div className="grid h-full grid-rows-[minmax(0,1fr)_auto]">
      {/* The side panel slides in from beyond the right edge; never let it scroll the page. */}
      <div className="relative min-h-0 overflow-hidden">
        <Sidebar />
        <MobileTopBar />
        {/* Desktop wears the switch as a floating pill, top-center over the page. */}
        {layoutMode === 'desktop' && (
          <div className="pointer-events-none absolute top-3 right-0 left-(--web-navigation-width) z-(--z-web-chrome) flex justify-center px-4">
            <LayoutToggle className="pointer-events-auto" />
          </div>
        )}
        {/* The page scrolls under the fixed sidebar and the floating player.
            Promoted to its own compositor layer so scrolling stays at 60/120fps. */}
        <main
          id="scrollable-page"
          className="absolute inset-0 overflow-x-hidden overflow-y-auto overscroll-y-contain [-webkit-overflow-scrolling:touch] will-change-scroll [transform:translateZ(0)] pl-(--web-navigation-width) [scrollbar-gutter:stable] data-tint:bg-(--page-tint) data-tint:transition-[background-color] data-tint:duration-300 data-tint:ease-in desktop:pt-[60px] phone:pt-(--mobile-top-bar-height) phone:pl-0"
        >
          {/* Clears the floating pill: its height, its offset, and some air. */}
          <div className="min-h-full pb-[calc(var(--player-pill-height)+var(--player-bottom-offset)+40px)]">
            <Outlet />
          </div>
        </main>
        <PlayerBar />
        <SidePanel />
      </div>
      {banner}
      {fullScreen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 grid place-items-center bg-black">
              <LogoMark size={64} className="animate-pulse" />
            </div>
          }
        >
          <FullScreenPlayer />
        </Suspense>
      )}
    </div>
  );
}
