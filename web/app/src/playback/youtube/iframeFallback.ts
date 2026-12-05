/**
 * Official YouTube IFrame Player bridge for extension-less web playback.
 *
 * When the Traspotify Chrome extension isn't installed (iPhone, Android browsers,
 * Safari, normal desktop browsers), YouTube's datacenter bot-check blocks
 * server-proxied `/youtubei/v1/player` audio streams. Running YouTube's official
 * IFrame Player API directly in the user's own browser executes on their own
 * residential IP with zero CORS or bot-check failures, while patching the deck's
 * `HTMLAudioElement` properties & DOM events so every part of Traspotify (seek
 * bar, play/pause, volume, synced lyrics, queue auto-advance, media session)
 * works seamlessly without changing any UI code.
 */

interface YtPlayerInstance {
  loadVideoById(opts: { videoId: string; startSeconds?: number }): void;
  cueVideoById(opts: { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  setVolume(vol: number): void;
  getVolume(): number;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getVideoData?(): { title?: string; author?: string; video_id?: string };
  destroy(): void;
}

interface YtNamespace {
  Player: new (
    el: HTMLElement | string,
    opts: {
      height?: string | number;
      width?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
        onError?: (e: { data: number }) => void;
      };
    },
  ) => YtPlayerInstance;
}

declare global {
  interface Window {
    YT?: YtNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YtNamespace> | null = null;

function loadIframeApi(): Promise<YtNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ??= new Promise<YtNamespace>((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error('YouTube IFrame API loaded without YT.Player'));
    };
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        apiPromise = null;
        reject(new Error('Failed to load YouTube IFrame API'));
      };
      document.head.appendChild(script);
    }
  });
  return apiPromise;
}

export interface IframeLoadedMeta {
  title: string;
  author: string;
  durationSec: number;
}

/**
 * Attaches an off-screen official YouTube IFrame Player to a deck's
 * `HTMLAudioElement`, proxying `play()`, `pause()`, `currentTime`, `duration`,
 * `paused`, `ended`, and `volume` while dispatching standard audio DOM events.
 */
export class IframeAudioController {
  private readonly audio: HTMLAudioElement;
  private player: YtPlayerInstance | null = null;
  private container: HTMLDivElement | null = null;
  private readyPromise: Promise<YtPlayerInstance> | null = null;
  private timer: number | null = null;
  private patched = false;

  private state = -1; // -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
  private volumeValue = 1;
  private cachedTime = 0;
  private cachedDuration = 0;
  private pendingResolve: ((meta: IframeLoadedMeta) => void) | null = null;
  private pendingReject: ((err: Error) => void) | null = null;
  private pendingTimer: number | null = null;

  constructor(audio: HTMLAudioElement) {
    this.audio = audio;
    this.volumeValue = audio.volume;
  }

  private patchAudioElement(): void {
    if (this.patched) return;
    this.patched = true;
    const ctrl = this;

    Object.defineProperties(this.audio, {
      currentTime: {
        configurable: true,
        get() {
          if (ctrl.player) {
            try {
              const t = ctrl.player.getCurrentTime();
              if (Number.isFinite(t)) ctrl.cachedTime = t;
            } catch {
              // ignore before ready
            }
          }
          return ctrl.cachedTime;
        },
        set(sec: number) {
          const clamped = Math.max(0, Number(sec) || 0);
          ctrl.cachedTime = clamped;
          ctrl.player?.seekTo(clamped, true);
          ctrl.audio.dispatchEvent(new Event('seeked'));
          ctrl.audio.dispatchEvent(new Event('timeupdate'));
        },
      },
      duration: {
        configurable: true,
        get() {
          if (ctrl.player) {
            try {
              const d = ctrl.player.getDuration();
              if (Number.isFinite(d) && d > 0) ctrl.cachedDuration = d;
            } catch {
              // ignore
            }
          }
          return ctrl.cachedDuration || Number.NaN;
        },
      },
      paused: {
        configurable: true,
        get() {
          return ctrl.state !== 1 && ctrl.state !== 3;
        },
      },
      ended: {
        configurable: true,
        get() {
          return ctrl.state === 0;
        },
      },
      volume: {
        configurable: true,
        get() {
          return ctrl.volumeValue;
        },
        set(v: number) {
          ctrl.volumeValue = Math.min(1, Math.max(0, Number(v) || 0));
          try {
            ctrl.player?.setVolume(Math.round(ctrl.volumeValue * 100));
          } catch {
            // ignore before ready
          }
        },
      },
      play: {
        configurable: true,
        value: async () => {
          const p = await ctrl.ensurePlayer();
          p.playVideo();
        },
      },
      pause: {
        configurable: true,
        value: () => {
          ctrl.player?.pauseVideo();
        },
      },
    });
  }

  private ensurePlayer(): Promise<YtPlayerInstance> {
    if (this.player) return Promise.resolve(this.player);
    this.readyPromise ??= (async () => {
      const YT = await loadIframeApi();
      const host = document.createElement('div');
      host.style.cssText =
        'position:fixed;left:-9999px;top:0;width:320px;height:180px;opacity:0.001;pointer-events:none;z-index:-1;';
      const target = document.createElement('div');
      host.appendChild(target);
      document.body.appendChild(host);
      this.container = host;

      return new Promise<YtPlayerInstance>((resolve) => {
        const instance = new YT.Player(target, {
          width: 320,
          height: 180,
          playerVars: {
            autoplay: 0,
            controls: 0,
            disablekb: 1,
            fs: 0,
            iv_load_policy: 3,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              this.player = instance;
              instance.setVolume(Math.round(this.volumeValue * 100));
              resolve(instance);
            },
            onStateChange: (e) => this.handleState(e.data),
            onError: (e) => this.handleError(e.data),
          },
        });
      });
    })();
    return this.readyPromise;
  }

  private startTicker(): void {
    if (this.timer !== null) return;
    this.timer = window.setInterval(() => {
      if (!this.player || this.state !== 1) return;
      try {
        const t = this.player.getCurrentTime();
        const d = this.player.getDuration();
        if (Number.isFinite(t)) this.cachedTime = t;
        if (Number.isFinite(d) && d > 0 && Math.abs(d - this.cachedDuration) > 0.5) {
          this.cachedDuration = d;
          this.audio.dispatchEvent(new Event('durationchange'));
        }
      } catch {
        // ignore
      }
      this.audio.dispatchEvent(new Event('timeupdate'));
    }, 250);
  }

  private stopTicker(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private settlePending(meta: IframeLoadedMeta): void {
    if (this.pendingTimer !== null) {
      clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
    const resolve = this.pendingResolve;
    this.pendingResolve = null;
    this.pendingReject = null;
    resolve?.(meta);
  }

  private failPending(err: Error): void {
    if (this.pendingTimer !== null) {
      clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
    const reject = this.pendingReject;
    this.pendingResolve = null;
    this.pendingReject = null;
    reject?.(err);
  }

  private readMeta(): IframeLoadedMeta {
    let title = '';
    let author = '';
    let durationSec = 0;
    try {
      const data = this.player?.getVideoData?.();
      title = data?.title ?? '';
      author = data?.author ?? '';
      const d = this.player?.getDuration() ?? 0;
      if (Number.isFinite(d) && d > 0) {
        durationSec = Math.round(d);
        this.cachedDuration = d;
      }
    } catch {
      // ignore
    }
    return { title, author, durationSec };
  }

  private handleState(next: number): void {
    this.state = next;
    if (next === 1) {
      this.startTicker();
      const meta = this.readMeta();
      this.audio.dispatchEvent(new Event('durationchange'));
      this.audio.dispatchEvent(new Event('play'));
      this.audio.dispatchEvent(new Event('playing'));
      this.settlePending(meta);
    } else if (next === 2) {
      this.stopTicker();
      this.audio.dispatchEvent(new Event('pause'));
    } else if (next === 3) {
      this.audio.dispatchEvent(new Event('waiting'));
    } else if (next === 5) {
      const meta = this.readMeta();
      this.audio.dispatchEvent(new Event('durationchange'));
      this.settlePending(meta);
    } else if (next === 0) {
      this.stopTicker();
      this.audio.dispatchEvent(new Event('ended'));
    }
  }

  private handleError(code: number): void {
    const messages: Record<number, string> = {
      2: 'Invalid YouTube track ID',
      5: 'Browser could not play this YouTube track',
      100: 'This track was removed or is private',
      101: 'This track cannot be embedded on web — use the Traspotify Android app',
      150: 'This track cannot be embedded on web — use the Traspotify Android app',
    };
    this.failPending(new Error(messages[code] ?? `YouTube player error (${code})`));
  }

  async load(videoId: string, startSec: number, autoplay: boolean): Promise<IframeLoadedMeta> {
    this.patchAudioElement();
    const player = await this.ensurePlayer();
    this.cachedTime = startSec;
    this.cachedDuration = 0;

    return new Promise<IframeLoadedMeta>((resolve, reject) => {
      this.failPending(new Error('Superseded'));
      this.pendingResolve = resolve;
      this.pendingReject = reject;
      this.pendingTimer = window.setTimeout(() => {
        // Resolve gracefully even if mobile autoplay awaits a user gesture.
        this.settlePending(this.readMeta());
      }, 6000);

      player.setVolume(Math.round(this.volumeValue * 100));
      if (autoplay) {
        player.loadVideoById({ videoId, startSeconds: startSec });
      } else {
        player.cueVideoById({ videoId, startSeconds: startSec });
      }
    });
  }

  stop(): void {
    this.stopTicker();
    this.failPending(new Error('Stopped'));
    try {
      this.player?.stopVideo();
    } catch {
      // ignore
    }
    this.state = -1;
  }
}
