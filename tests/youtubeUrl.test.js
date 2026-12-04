const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { isYouTubeVideoUrl } = require('../src/main/utils/youtubeUrl');

describe('YouTube playback URL validation', () => {
  it('accepts secure watch, short, and embed URLs', () => {
    assert.equal(isYouTubeVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), true);
    assert.equal(isYouTubeVideoUrl('https://youtu.be/dQw4w9WgXcQ'), true);
    assert.equal(isYouTubeVideoUrl('https://music.youtube.com/embed/dQw4w9WgXcQ'), true);
  });

  it('rejects non-YouTube, insecure, malformed, and oversized URLs', () => {
    assert.equal(isYouTubeVideoUrl('http://www.youtube.com/watch?v=dQw4w9WgXcQ'), false);
    assert.equal(isYouTubeVideoUrl('https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ'), false);
    assert.equal(isYouTubeVideoUrl('https://www.youtube.com/watch?v=short'), false);
    assert.equal(isYouTubeVideoUrl('javascript:alert(1)'), false);
    assert.equal(isYouTubeVideoUrl(`https://www.youtube.com/watch?v=dQw4w9WgXcQ&x=${'a'.repeat(2100)}`), false);
  });
});
