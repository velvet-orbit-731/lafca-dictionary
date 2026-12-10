'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Search = require('./search.js');
const T = require('./taxonomy.js');
const data = JSON.parse(
  fs.readFileSync('ラフカ語辞書.html', 'utf8').match(/const DATA = (.*?);<\/script>/s)[1],
);
const entries = data.entries.map(T.normalize);
const index = Search.createIndex(entries);
const find = (query, options = {}) =>
  Search.select(index, {
    query,
    ...options,
  });
const heads = (results) => results.map((entry) => entry.head);

assert.ok(
  heads(
    find('荒野', {
      scope: 'trans',
      mode: 'exact',
    }),
  ).includes('amla'),
);
assert.ok(
  heads(
    find('曠野', {
      scope: 'trans',
      mode: 'exact',
    }),
  ).includes('amla'),
);
assert.deepEqual(
  heads(
    find('ähel', {
      scope: 'head',
      mode: 'exact',
    }),
  ),
  ['ähel'],
);
assert.deepEqual(find('a\u0308hel'), find('ähel'));
assert.ok(
  !heads(
    find('ahel', {
      scope: 'head',
      mode: 'exact',
    }),
  ).includes('ähel'),
);
assert.ok(
  heads(
    find('gessas', {
      scope: 'head',
      mode: 'exact',
    }),
  ).includes('gassen'),
);
assert.deepEqual(
  find('gessas', {
    scope: 'head',
    includeInflections: false,
    mode: 'exact',
  }),
  [],
);
assert.equal(
  find('', {
    numeral: 'all',
  }).length,
  62,
);
assert.equal(
  find('', {
    numeral: '基数',
    pos: '名詞',
    gender: 'N',
    className: '固定型',
  }).length,
  17,
);
assert.deepEqual(
  heads(
    find('', {
      numeral: '基数',
      pos: '名詞',
      gender: 'F',
    }),
  ),
  ['žamra'],
);
assert.deepEqual(
  heads(
    find('swocvener', {
      scope: 'head',
      mode: 'exact',
      numeral: '基数',
    }),
  ),
  ['swocven'],
);
assert.deepEqual(
  heads(
    find('swocvenet', {
      scope: 'head',
      mode: 'exact',
      numeral: '序数',
    }),
  ),
  ['swocvenet'],
);
assert.deepEqual(
  heads(
    find('div', {
      scope: 'head',
      mode: 'exact',
    }),
  ),
  ['div'],
);
assert.ok(
  heads(
    find('a/e交替', {
      scope: 'full',
    }),
  ).includes('gassen'),
);
assert.deepEqual(
  find('a/e交替', {
    scope: 'head',
    includeInflections: false,
  }),
  [],
);
assert.deepEqual(
  find('gassen 食べる'),
  find('gassen', {
    scope: 'head',
    mode: 'exact',
  }),
);
assert.deepEqual(find('存在しない文字列'), []);

// 注記を省いた人名検索、複数語見出し、検索順の保持を小さな語彙で確認する。
const samples = [
  {
    ...entries[0],
    id: 'a',
    head: 'sample one',
    meaning: 'テスト（男性人名）',
  },
  {
    ...entries[0],
    id: 'b',
    head: 'sample two',
    meaning: '〜試す, 検証する〜\n点検',
  },
];
const sampleIndex = Search.createIndex(samples);
const select = (options) => Search.select(sampleIndex, options).map((entry) => entry.id);
assert.deepEqual(
  select({
    query: 'テスト',
    scope: 'trans',
    mode: 'exact',
  }),
  ['a'],
);
assert.deepEqual(
  select({
    query: '検証する',
    scope: 'trans',
    mode: 'exact',
  }),
  ['b'],
);
assert.deepEqual(
  select({
    query: 'sample one',
    scope: 'head',
    mode: 'exact',
  }),
  ['a'],
);
assert.deepEqual(
  Search.select([...sampleIndex].reverse()).map((entry) => entry.id),
  ['b', 'a'],
);

// ラフカ文字表示：語義からラフカ語の部分だけを取り出す。
const words = Search.scriptWords(index);
const lafca = (text, known = words) =>
  Search.scriptParts(text, known)
    .filter((part) => part.lafca)
    .map((part) => part.text);
// 行頭の構文は語と直後の句読点をすべて、訳語の側は構文に出た項の記号だけ。
assert.deepEqual(lafca('(žallen Per solden) Pを持ち上げる, もちあげる'), [
  'žallen',
  'Per',
  'solden',
  'P',
]);
assert.deepEqual(lafca('(hümizu mut P) Pのように, Pと同じように'), ['hümizu', 'mut', 'P', 'P', 'P']);
assert.deepEqual(lafca('(Jod žih!) こんにちは'), ['Jod', 'žih!']);
assert.deepEqual(lafca('(tal ＋命令形) 〜してください'), ['tal']);
// 構文でない部分は、見出し語か登録済みの語形だけ。
assert.deepEqual(lafca('〜している（小辞 le / lit による進行）'), ['le', 'lit']);
assert.deepEqual(lafca('行為者を表す -el の女性形'), ['-el']);
// 今の辞書にない語でも決まりを確かめられるよう、小さな語彙を使う。
const known = new Set(['no', 'ok', 'en', 'le', 'žallen']);
assert.deepEqual(lafca('Žallen le. En, ok!', known), ['Žallen', 'le', 'En', 'ok']);
assert.deepEqual(lafca('(žallen le) Mサイズ', known), ['žallen', 'le']);
for (const text of [
  'Ald. žallen, en と同源',
  '(Ald. žallen) 行う',
  '祖語型：*žallen / *lé-en',
  'WOLD No. 12, NSM, CLICS, OK',
  '(WOLD 5.12) 食べる',
  'https://example.com/le を参照',
  'žallēn の短縮',
  'a/e交替, le2, 2025',
  'Mサイズ, Pを持つ',
])
  assert.deepEqual(lafca(text, known), [], text);
// 全項目の語義で、文字列を変えず、日本語を巻き込まない。
for (const entry of entries)
  for (const sense of Search.meaningSenses(entry.meaning)) {
    const parts = Search.scriptParts(sense, words);
    assert.equal(parts.map((part) => part.text).join(''), sense);
    assert.ok(!/[^\p{sc=Latin}\p{M}.!?,-]/u.test(lafca(sense).join('')), sense);
  }
console.log('検索: 語義・表記・語形・複合条件・順序・ラフカ語の部分を確認しました。');
