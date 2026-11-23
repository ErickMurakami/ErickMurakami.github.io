import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readingTime } from '../src/lib/reading-time.mjs';

test('reading time rounds up at 225 words per minute, with a one-minute minimum', () => {
  assert.deepEqual(readingTime(''), { words: 0, minutes: 1 });
  assert.equal(readingTime('word '.repeat(225)).minutes, 1);
  assert.equal(readingTime('word '.repeat(226)).minutes, 2);
  assert.equal(readingTime('word '.repeat(451)).minutes, 3);
});
test('counts prose while excluding metadata, HTML, image URLs and fenced code', () => {
  const content = `---\ntitle: Hidden frontmatter\n---\n# Real heading\n<p class="long attribute">Hello world</p>\n![Image description](/images/long-file-name.svg)\n<img src="/other/image.svg" alt="hidden attribute" />\n[Useful reference](https://example.com/a_(nested_path))\nhttps://example.com/ignore-me\n\n\`\`\`java\nthese code words are excluded\n\`\`\`\n~~~sql\nSELECT hidden code;\n~~~\n<!-- Hidden comment -->\n`;
  assert.deepEqual(readingTime(content), { words: 6, minutes: 1 });
});
test('handles Portuguese, CRLF, reference links and longer code fences independently', () => {
  assert.equal(readingTime('---\r\ntitle: Ignorar\r\n---\r\n[Decisão técnica][source]\r\n[source]: https://example.com\r\n````\r\n```\r\ncódigo oculto\r\n````\r\nMigração segura.').words, 4);
  assert.equal(readingTime('ação '.repeat(226)).minutes, 2);
  assert.equal(readingTime('choice '.repeat(225)).minutes, 1);
});
