import { getMusicClient } from '@/playback/youtube/innertube';
import { mapSearch } from './mappers';
import type { MusicItem, Shelf, Track } from './types';
import type { Paged } from './api';

/**
 * Khmer-only discovery.
 *
 * Every shelf is backed by a real YouTube Music search (through the same
 * extension bridge the rest of the app uses), so each song, video and artist
 * is genuine, playable YouTube content with its real Khmer title, artist name
 * and cover art. Nothing here is fabricated — the queries are Khmer, and a
 * light Khmer filter keeps each row focused on Cambodian music.
 */

interface KhmerCategory {
  /** Shelf title, in Khmer. */
  title: string;
  /** A real YouTube Music search query that returns Khmer music. */
  query: string;
  type: 'song' | 'video' | 'artist';
  layout: Shelf['layout'];
}

/** Home: the curated mix the user asked for, in order. */
const HOME: KhmerCategory[] = [
  { title: 'បទចម្រៀងណែនាំសម្រាប់អ្នក', query: 'បទចម្រៀងខ្មែរពេញនិយម', type: 'song', layout: 'square' },
  { title: 'វីដេអូចម្រៀងខមែរ', query: 'វីដេអូចម្រៀងខមែរ MV', type: 'video', layout: 'video' },
  { title: 'ចម្រៀងខ្មែរកំពុងពេញនិយម', query: 'បទចម្រៀងខ្មែរថ្មីពេញនិយម', type: 'song', layout: 'square' },
  { title: 'បទចម្រៀងខមែរចេញថ្មី', query: 'បទចម្រៀងខ្មែរថ្មី', type: 'song', layout: 'square' },
  { title: 'សិល្បករខ្មែរពេញនិយម', query: 'សិល្បករខ្មែរ', type: 'artist', layout: 'circle' },
  { title: 'បទចម្រៀងខមែរពីដើម', query: 'បទចម្រៀងខមែរចាស់', type: 'song', layout: 'square' },
  { title: 'ចម្រៀងមនោសញ្ចេតនា', query: 'បទចម្រៀងស្នេហាខ្មែរ', type: 'song', layout: 'square' },
  { title: 'ចម្រៀងមនោសញ្ចេតនាសោកសៅ', query: 'បទចម្រៀងសោកសៅខ្មែរ', type: 'song', layout: 'square' },
  { title: 'ចម្រៀងរ៉េបខ្មែរ', query: 'រ៉េបខ្មែរ', type: 'song', layout: 'square' },
  { title: 'ចម្រៀងប្រពៃណីខ្មែរ', query: 'ចម្រៀងប្រពៃណីខ្មែរ', type: 'song', layout: 'square' },
  { title: 'ចម្រៀង Remix ខ្មែរ', query: 'បទចម្រៀងខ្មែរ remix', type: 'song', layout: 'square' },
];

/** Explore / New: the genre browse, all Khmer. */
const EXPLORE: KhmerCategory[] = [
  { title: 'បទចម្រៀងខមែរចេញថ្មី', query: 'បទចម្រៀងខ្មែរថ្មី', type: 'song', layout: 'square' },
  { title: 'ចម្រៀងខ្មែរកំពុងពេញនិយម', query: 'បទចម្រៀងខ្មែរថ្មីពេញនិយម', type: 'song', layout: 'square' },
  { title: 'វីដេអូចម្រៀងខ្មែរ', query: 'វីដេអូចម្រៀងខ្មែរ MV', type: 'video', layout: 'video' },
  { title: 'សិល្បករខ្មែរពេញនិយម', query: 'សិល្បករខ្មែរ', type: 'artist', layout: 'circle' },
  { title: 'បទចម្រៀងខមែរពីដើម', query: 'បទចម្រៀងខមែរចាស់', type: 'song', layout: 'square' },
  { title: 'ចម្រៀងមនោសញ្ចេតនា', query: 'បទចម្រៀងសនេហាខ្ែរ', type: 'song', layout: 'square' },
  { title: 'ចម្រៀងមនោសញ្ចេតនាសោកសៅ', query: 'បទចម្រៀងសោកសៅខ្មែរ', type: 'song', layout: 'square' },
  { title: 'ចម្រៀងរ៉េបខ្មែរ', query: 'រ៉េបខ្មែរ', type: 'song', layout: 'square' },
  { title: 'ចម្រៀងប្រពៃណីខ្មែរ', query: 'ចម្រៀងប្រពៃណីខ្មែរ', type: 'song', layout: 'square' },
  { title: 'ចម្រៀង Remix ខ្មែរ', query: 'បទចម្រៀងខ្មែរ remix', type: 'song', layout: 'square' },
];

const KHMER_SCRIPT = /[\u1780-\u17FF]/;
const KHMER_WORDS = /khmer|ខ្មែរ|cambodia|កម្ពុជា|kampuchea/i;
/** Well-known Cambodian artists, in Khmer and Latin spellings, for the filter. */
const KHMER_ARTISTS = [
  'វណ្ណដា', 'vanda', 'vannda', 'សិន សិសាមុត', 'sin sisamouth', 'sisamouth',
  'រស់ សេរីសុទ្ធា', 'ros sereysothea', 'sereysothea', 'ព្រាប សុវត្ថិ', 'preap sovath',
  'ខេមរៈ សិរីមន្ត', 'khemarak sereymun', 'sereymun', 'តន់ ចន្ទសីម៉ា', 'ton chanseyma',
  'ឱក សុគន្ធកញ្ញា', 'aok sokunkanha', 'sokunkanha', 'ណូយ វ៉ាន់ណេត', 'noy vannet',
  'ហ៊ឹម សុខា', 'him sokha', 'ម៉ៅ សារ៉េត', 'mao sareth', 'ចាន់ ចាន់ថា', 'chan chantha',
  'ពេជ្រ សោភា', 'pich sopha', 'អាន ចាន់ថា', 'an chantha', 'សុខ ពិសី', 'sok pisey',
  'ហង់ ហ្សា', 'hang za', 'ជុំ លីណា', 'jum lina', 'ម៉េង ហុង', 'meng hong',
  'ថេណា', 'tena', 'វីដា', 'vida', 'ជី ដេវិថ', 'g-devith', 'gdevith', 'devith',
  'ខ្លា ម៉ាហ្វីយ៉ា', 'kla mafia', 'ស្រី ពេជ្រ', 'srey pich', 'ណាំ ប៊ុន', 'nam bun',
  'ប៉ុល្លែក', 'pollek', 'ឯក សុខា', 'ek sokha', 'លោក តាប', 'lok tap', 'អូន ហ្គាហ្សា',
  'ម៉ាប់', 'map', 'ហ៊ុន ប៊ុនថៃ', 'សាយ សំអាល់', 'say samal', 'យូ ហុង', 'yu hong',
  'ឌី ជេ ណា', 'dj na', 'ខេម', 'khem', 'សុគន្ធ', 'sokun', 'ពិសី', 'pisey',
];

/** True when text is recognisably Cambodian: Khmer script, a Khmer word, or a known artist. */
export function isKhmerText(text: string): boolean {
  if (KHMER_SCRIPT.test(text) || KHMER_WORDS.test(text)) return true;
  const lower = text.toLowerCase();
  return KHMER_ARTISTS.some((name) => lower.includes(name));
}

/** A browse/search item (song, video, album, playlist, artist) that is Khmer. */
export function isKhmerItem(item: MusicItem): boolean {
  return isKhmerText(`${item.title} ${item.subtitle} ${item.artists.map((a) => a.name).join(' ')}`);
}

/** A playable track that is Khmer. */
export function isKhmerTrack(track: Track): boolean {
  return isKhmerText(`${track.title} ${track.album?.name ?? ''} ${track.artists.map((a) => a.name).join(' ')}`);
}

/** Keep only Khmer items. */
export function onlyKhmerItems(items: MusicItem[]): MusicItem[] {
  return items.filter(isKhmerItem);
}

/** Keep only Khmer rows in each shelf, dropping shelves left empty. */
export function onlyKhmerShelves(shelves: Shelf[]): Shelf[] {
  return shelves
    .map((shelf) => ({ ...shelf, items: shelf.items.filter(isKhmerItem) }))
    .filter((shelf) => shelf.items.length > 0);
}

const PER_SHELF = 18;

/** One Khmer shelf from a real YouTube Music search; null if it returns nothing usable. */
async function shelfFor(cat: KhmerCategory): Promise<Shelf | null> {
  try {
    const yt = await getMusicClient();
    const mapped = mapSearch(await yt.music.search(cat.query, { type: cat.type }));
    const pool = cat.type === 'video' ? mapped.videos : cat.type === 'artist' ? mapped.artists : mapped.songs;
    const khmer = pool.filter(isKhmerItem);
    // Prefer the Khmer-filtered rows; fall back to the raw results only if the
    // filter would leave the shelf nearly empty, so a row is never blank.
    const items = (khmer.length >= 5 ? khmer : pool).slice(0, PER_SHELF);
    if (items.length === 0) return null;
    return { title: cat.title, strapline: null, layout: cat.layout, items, seeAll: null };
  } catch {
    return null;
  }
}

/** Build shelves in order with a small concurrency pool (gentle on YouTube). */
async function buildShelves(cats: KhmerCategory[]): Promise<Shelf[]> {
  const out: (Shelf | null)[] = new Array(cats.length).fill(null);
  let cursor = 0;
  const worker = async () => {
    while (cursor < cats.length) {
      const idx = cursor++;
      const cat = cats[idx];
      if (cat) out[idx] = await shelfFor(cat);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return out.filter((s): s is Shelf => s !== null);
}

/** The Khmer home feed: every shelf at once, no further pages. */
export async function fetchKhmerHome(): Promise<Paged<Shelf[]>> {
  return { data: await buildShelves(HOME), next: null };
}

/** The Khmer Explore / New page. */
export async function fetchKhmerExplore(): Promise<Shelf[]> {
  return buildShelves(EXPLORE);
}
