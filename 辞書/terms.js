/* 韻律の用語集（verse-terms.json）の検索。規則は ../ラフカ定型詩_韻律規則.md と ../ラフカ定型詩_詩形.md。 */
(function (root) {
  'use strict';
  const DATA = root.LafcaVerseTerms || require('./verse-terms.json');
  const normalize = (text) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const CJK = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]/u;
  const terms = DATA.terms.map((t) => ({ ...t, keys: [t.term, ...(t.aliases || [])].map(normalize) }));

  // 検索語に合う用語。用語名・別名の完全一致、前方一致、部分一致の順に並べる。
  // ラテン文字だけの短い検索語（ラフカ語の語や記号）は、完全一致だけを見る。
  function find(query, limit = 6) {
    const q = normalize(query || '');
    if (!q) return [];
    const loose = CJK.test(q) || q.length >= 4;
    const rank = (t) => {
      if (t.keys.includes(q)) return 0;
      if (!loose) return -1;
      if (t.keys.some((k) => k.startsWith(q))) return 1;
      if (t.keys.some((k) => k.includes(q))) return 2;
      return -1;
    };
    return terms
      .map((t) => ({ t, r: rank(t) }))
      .filter(({ r }) => r >= 0)
      .sort((a, b) => a.r - b.r)
      .slice(0, limit)
      .map(({ t }) => t);
  }

  const api = { find, terms };
  if (typeof module !== 'undefined') module.exports = api;
  else root.LafcaTerms = api;
})(globalThis);
