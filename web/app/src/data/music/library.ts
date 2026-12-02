/**
 * The library sections, signed in (prompt §5.3), in Apple's sidebar order
 * (report §1: Recently Added · Artists · Albums · Songs · Made for You). Each
 * is a YouTube Music library page; YouTube has no "recently added" view of its
 * own, so that slot is the listening history, which is what the clock means
 * there anyway.
 */
export const LIBRARY_SECTIONS = {
  recent: { title: 'បទដែលបានស្តាប់ថ្មី', browseId: 'FEmusic_history' },
  artists: { title: 'សិល្បករ', browseId: 'FEmusic_library_corpus_track_artists' },
  albums: { title: 'អាល់ប៊ុម', browseId: 'FEmusic_liked_albums' },
  songs: { title: 'បទចម្រៀង', browseId: 'FEmusic_liked_videos' },
  'made-for-you': { title: 'សម្រាប់អ្នក', browseId: 'FEmusic_mixed_for_you' },
  playlists: { title: 'បញ្ជីចាក់ទាំងអស់', browseId: 'FEmusic_liked_playlists' },
} as const;

export type LibrarySection = keyof typeof LIBRARY_SECTIONS;

export function isLibrarySection(value: string): value is LibrarySection {
  return Object.hasOwn(LIBRARY_SECTIONS, value);
}

/** YouTube's "Liked Music" auto-playlist. */
export const LIKED_MUSIC_PLAYLIST = 'LM';
