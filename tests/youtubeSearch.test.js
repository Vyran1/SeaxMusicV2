const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { parseInnertubeVideos } = require('../src/main/services/youtubeSearch');

describe('YouTube search response parsing', () => {
  it('extracts a video and continuation token from Innertube results', () => {
    const result = parseInnertubeVideos({
      contents: { twoColumnSearchResultsRenderer: { primaryContents: { sectionListRenderer: { contents: [
        { itemSectionRenderer: { contents: [
          { videoRenderer: {
            videoId: 'dQw4w9WgXcQ',
            title: { runs: [{ text: 'Never Gonna Give You Up' }] },
            ownerText: { runs: [{ text: 'Rick Astley' }] },
            lengthText: { simpleText: '3:33' },
            thumbnail: { thumbnails: [{ url: '//i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' }] },
            ownerBadges: [{ metadataBadgeRenderer: { style: 'BADGE_STYLE_TYPE_VERIFIED_ARTIST' } }]
          } },
          { videoRenderer: { videoId: 'invalid', title: { simpleText: 'Bad result' } } }
        ] } },
        { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: 'next-page' } } } }
      ] } } } }
    });

    assert.equal(result.videos.length, 1);
    assert.equal(result.videos[0].title, 'Never Gonna Give You Up');
    assert.equal(result.videos[0].channel, 'Rick Astley');
    assert.equal(result.videos[0].thumbnail.startsWith('https://'), true);
    assert.equal(result.videos[0].isVerified, true);
    assert.equal(result.continuation, 'next-page');
  });

  it('returns an empty result for missing or unrelated response shapes', () => {
    assert.deepEqual(parseInnertubeVideos(null), { videos: [], continuation: null });
    assert.deepEqual(parseInnertubeVideos({ contents: {} }), { videos: [], continuation: null });
  });
});
