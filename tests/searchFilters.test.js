const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseDurationToSeconds,
  isMusicResult,
  filterSearchVideos,
  dedupeSearchVideos,
  mergeSearchVideos,
  buildSearchQueue,
  normalizeTrackTitle,
  isSameSongTitle
} = require('../src/renderer/js/utils/searchFilters');

const dieWithASmileVariants = [
  {
    videoId: 'official',
    title: 'Lady Gaga, Bruno Mars - Die With A Smile (Official Music Video)',
    channel: 'Lady Gaga',
    duration: '4:12',
    isVerified: true
  },
  {
    videoId: 'karaoke',
    title: 'Die With A Smile - Lady Gaga, Bruno Mars (Karaoke Songs With Lyrics - Original Key)',
    channel: 'Musisi Karaoke',
    duration: '4:12'
  },
  {
    videoId: 'salsa',
    title: 'Die With A Smile (Salsa Version) - Lady Gaga | NFL Super Bowl 2026',
    channel: 'Latino Dans Studyosu',
    duration: '4:10'
  }
];

const helloDifferentArtists = [
  { videoId: 'adele', title: 'Adele - Hello (Official Music Video)', channel: 'Adele', duration: '4:55', isVerified: true },
  { videoId: 'adele-lyrics', title: 'Adele - Hello (Lyrics)', channel: 'Rare Vibes', duration: '4:55' },
  { videoId: 'lionel', title: 'Lionel Richie - Hello (Official Music Video)', channel: 'lionelrichie', duration: '4:08', isVerified: true }
];

const queenSongs = [
  { videoId: 'rock', title: 'Queen - We Will Rock You (Official Video)', channel: 'Queen Official', duration: '2:02' },
  { videoId: 'dust', title: 'Queen - Another One Bites the Dust (Official Video Remastered)', channel: 'Queen Official', duration: '3:36' },
  { videoId: 'rhapsody', title: 'Queen – Bohemian Rhapsody (Official Video Remastered)', channel: 'Queen Official', duration: '5:55' }
];

describe('SearchFilters helpers', () => {
  it('parses hh:mm:ss, mm:ss, numeric seconds, and rejects invalid durations', () => {
    assert.equal(parseDurationToSeconds('3:45'), 225);
    assert.equal(parseDurationToSeconds('1:02:03'), 3723);
    assert.equal(parseDurationToSeconds('42'), 42);
    assert.equal(parseDurationToSeconds(128.9), 128);
    assert.equal(parseDurationToSeconds(''), 0);
    assert.equal(parseDurationToSeconds('abc:10'), 0);
    assert.equal(parseDurationToSeconds(null), 0);
  });

  it('filters out podcasts/reviews/long unverified talks while keeping music tracks and sets', () => {
    assert.equal(isMusicResult({ title: 'Daft Punk - Instant Crush', duration: '5:37' }), true);
    assert.equal(isMusicResult({ title: 'Entrevista completa sobre IA', duration: '12:00' }), false);
    assert.equal(isMusicResult({ title: 'Mi Podcast Episodio 40', duration: '45:00' }), false);
    assert.equal(isMusicResult({ title: 'Charla larga sin filtro', duration: '35:00', isVerified: false }), false);
    assert.equal(isMusicResult({ title: 'Boiler Room DJ Set Live', duration: '58:00', isVerified: false }), true);
    assert.equal(isMusicResult({ title: 'Concierto Completo', duration: '45:00', isVerified: true }), true);
  });

  it('applies search filter pills accurately across all/music/short/long modes', () => {
    const sample = [
      { videoId: '1', title: 'Hit Pop (Official Audio)', duration: '3:15' },
      { videoId: '2', title: 'Unboxing Micrófono Pro', duration: '8:20' },
      { videoId: '3', title: 'Electro Mix Session 2026', duration: '42:00', isVerified: true },
      { videoId: '4', title: 'Short Riff', duration: '6:00' },
      { videoId: '5', title: 'En vivo streaming sin duracion', duration: '' }
    ];

    assert.equal(filterSearchVideos(null, 'all').length, 0);
    assert.equal(filterSearchVideos(sample, 'all').length, 5);
    assert.deepEqual(
      filterSearchVideos(sample, 'music').map(v => v.videoId),
      ['1', '3', '4', '5']
    );
    assert.deepEqual(
      filterSearchVideos(sample, 'short').map(v => v.videoId),
      ['1', '4']
    );
    assert.deepEqual(
      filterSearchVideos(sample, 'long').map(v => v.videoId),
      ['2', '3']
    );
  });

  it('deduplicates versions of the same searched song regardless of channel', () => {
    assert.deepEqual(
      dedupeSearchVideos(dieWithASmileVariants, 'die with a smile').map(v => v.videoId),
      ['official']
    );
  });

  it('deduplicates reordered and decorated titles of the same song', () => {
    const versions = [
      { videoId: 'official', title: 'Queen – Bohemian Rhapsody (Official Video Remastered)', channel: 'Queen Official', duration: '5:55' },
      { videoId: 'subtitled', title: 'Bohemian Rhapsody - Queen [Subtítulos Español][Traducido]', channel: 'Pablo Moscato', duration: '5:50' },
      { videoId: 'live', title: 'Bohemian Rhapsody (Live)', channel: 'Queen Official', duration: '5:55' }
    ];
    assert.deepEqual(
      dedupeSearchVideos(versions, 'bohemian rhapsody').map(v => v.videoId),
      ['official']
    );
  });

  it('keeps different songs that share a one-word title', () => {
    assert.deepEqual(
      dedupeSearchVideos(helloDifferentArtists, 'hello').map(v => v.videoId),
      ['adele', 'lionel']
    );
  });

  it('prefers the verified upload when a duplicate appears first', () => {
    const lyrics = { videoId: 'lyrics', title: 'Adele - Hello (Lyrics)', channel: 'Rare Vibes', duration: '4:55' };
    const official = { videoId: 'official', title: 'Adele - Hello (Official Music Video)', channel: 'Adele', duration: '4:55', isVerified: true };
    assert.deepEqual(
      dedupeSearchVideos([lyrics, official], 'hello').map(v => v.videoId),
      ['official']
    );
  });

  it('keeps distinct songs when searching by artist', () => {
    assert.deepEqual(
      dedupeSearchVideos(queenSongs, 'queen').map(v => v.videoId),
      ['rock', 'dust', 'rhapsody']
    );
  });

  it('does not collapse list or mix searches that share a common phrase', () => {
    const lists = [
      { videoId: 'pop', title: 'Top Songs 2026 - Pop Hits', channel: 'Pop Central', duration: '1:00:00' },
      { videoId: 'rock', title: 'Top Songs 2026 - Rock Hits', channel: 'Rock Central', duration: '1:00:00' },
      { videoId: 'latin', title: 'Top Songs 2026 - Latin Hits', channel: 'Latino Central', duration: '1:00:00' }
    ];
    assert.deepEqual(
      dedupeSearchVideos(lists, 'top songs 2026').map(v => v.videoId),
      ['pop', 'rock', 'latin']
    );
  });

  it('builds the queue with the selected song first and no variants of it', () => {
    const queue = buildSearchQueue(
      [...dieWithASmileVariants, queenSongs[0]],
      dieWithASmileVariants[2],
      'die with a smile'
    );
    assert.equal(queue[0].videoId, 'salsa');
    assert.equal(queue.filter(track => track.videoId === 'salsa').length, 1);
    assert.deepEqual(queue.map(track => track.videoId), ['salsa', 'rock']);
  });

  it('returns a one-track queue instead of inheriting the previous one', () => {
    const queue = buildSearchQueue(dieWithASmileVariants, dieWithASmileVariants[0], 'die with a smile');
    assert.deepEqual(queue.map(track => track.videoId), ['official']);
  });

  it('merges paginated results without reordering or duplicating what is already shown', () => {
    const firstPage = dedupeSearchVideos(dieWithASmileVariants, 'die with a smile');
    const merged = mergeSearchVideos(
      firstPage,
      [dieWithASmileVariants[1], queenSongs[0]],
      'die with a smile'
    );
    assert.deepEqual(merged.map(track => track.videoId), ['official', 'rock']);
  });

  it('normalizes decorated titles to compare the current song with DJ fallbacks', () => {
    assert.equal(
      normalizeTrackTitle('Queen – Bohemian Rhapsody (Official Video Remastered)'),
      'queen bohemian rhapsody'
    );
    assert.equal(
      isSameSongTitle(
        { title: 'Queen – Bohemian Rhapsody (Official Video Remastered)' },
        { title: 'Bohemian Rhapsody - Queen [Subtítulos Español]' }
      ),
      true
    );
    assert.equal(
      isSameSongTitle(
        { title: 'Lady Gaga, Bruno Mars - Die With A Smile (Official Music Video)' },
        { title: 'Die With A Smile (sub. español + lyrics)' }
      ),
      true
    );
    assert.equal(
      isSameSongTitle({ title: 'Adele - Hello' }, { title: 'Lionel Richie - Hello' }),
      false
    );
    assert.equal(
      isSameSongTitle({ title: 'Love' }, { title: 'Love Story' }),
      false
    );
  });
});
