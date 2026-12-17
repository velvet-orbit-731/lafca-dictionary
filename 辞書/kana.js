/* カタカナの読み。規則は ../ラフカ語カタカナ転写規則.md。DOMや編集状態には依存しない。 */
(function (root) {
  'use strict';
  const VOWELS = 'aäeioöuü';
  const OBSTRUENTS = ['p', 'b', 't', 'd', 'c', 'g', 'f', 'v', 's', 'z', 'š', 'h', 'q', 'ž', 'č', 'pf'];
  // 無強勢の語（ラフカ語文法 1.3）。前置詞は品詞で判定する。
  const UNSTRESSED = { 小辞: ['le', 'he', 'ša', 'nö'], 接続詞: ['ma'] };
  // 列は a・i・u・e（ä・ö を含む）・o・ü の順。
  const COLUMN = { a: 0, i: 1, u: 2, e: 3, ä: 3, ö: 3, o: 4, ü: 5 };
  const ROWS = {
    '': ['ア', 'イ', 'ウ', 'エ', 'オ', 'ユ'],
    p: ['パ', 'ピ', 'プ', 'ペ', 'ポ', 'ピュ'],
    b: ['バ', 'ビ', 'ブ', 'ベ', 'ボ', 'ビュ'],
    t: ['タ', 'ティ', 'トゥ', 'テ', 'ト', 'テュ'],
    d: ['ダ', 'ディ', 'ドゥ', 'デ', 'ド', 'デュ'],
    c: ['カ', 'キ', 'ク', 'ケ', 'コ', 'キュ'],
    g: ['ガ', 'ギ', 'グ', 'ゲ', 'ゴ', 'ギュ'],
    q: ['ガ', 'ギ', 'グ', 'ゲ', 'ゴ', 'ギュ'],
    m: ['マ', 'ミ', 'ム', 'メ', 'モ', 'ミュ'],
    n: ['ナ', 'ニ', 'ヌ', 'ネ', 'ノ', 'ニュ'],
    f: ['ファ', 'フィ', 'フ', 'フェ', 'フォ', 'フュ'],
    v: ['ヴァ', 'ヴィ', 'ヴ', 'ヴェ', 'ヴォ', 'ヴュ'],
    s: ['サ', 'シ', 'ス', 'セ', 'ソ', 'スュ'],
    z: ['ザ', 'ジ', 'ズ', 'ゼ', 'ゾ', 'ズュ'],
    š: ['シャ', 'シ', 'シュ', 'シェ', 'ショ', 'シュ'],
    h: ['ハ', 'ヒ', 'フ', 'ヘ', 'ホ', 'ヒュ'],
    ž: ['ツァ', 'ツィ', 'ツ', 'ツェ', 'ツォ', 'ツュ'],
    č: ['チャ', 'チ', 'チュ', 'チェ', 'チョ', 'チュ'],
    pf: ['プファ', 'プフィ', 'プフ', 'プフェ', 'プフォ', 'プフュ'],
    w: ['ワ', 'ウィ', 'ウ', 'ウェ', 'ウォ', 'ウュ'],
    l: ['ラ', 'リ', 'ル', 'レ', 'ロ', 'リュ'],
    r: ['ラ', 'リ', 'ル', 'レ', 'ロ', 'リュ'],
    j: ['ヤ', 'イ', 'ユ', 'イェ', 'ヨ', 'ユ'],
  };
  // 母音を伴わない子音。
  const BARE = {
    p: 'プ',
    b: 'ブ',
    t: 'ト',
    d: 'ド',
    c: 'ク',
    g: 'グ',
    q: 'グ',
    m: 'ム',
    n: 'ン',
    f: 'フ',
    v: 'ヴ',
    s: 'ス',
    z: 'ズ',
    š: 'シュ',
    h: 'フ',
    ž: 'ツ',
    č: 'チ',
    pf: 'プフ',
    w: 'ウ',
    l: 'ル',
    r: 'ル',
    j: 'イ',
  };
  // 母音の直後で音節を閉じる h は、前の母音に合わせる。
  const AFTER_VOWEL_H = ['ハ', 'ヒ', 'フ', 'ヒ', 'ホ', 'ヒ'];
  const isVowel = (t) => VOWELS.includes(t);
  const clean = (word) => word.normalize('NFC').toLowerCase().replace(/^-|-$/g, '');

  // pf は一つの破擦音、k は c と同じ音として扱う。
  function tokens(word) {
    const result = [];
    for (let i = 0; i < word.length; i++) {
      if (word[i] === 'p' && word[i + 1] === 'f') {
        result.push('pf');
        i++;
      } else result.push(word[i] === 'k' ? 'c' : word[i]);
    }
    if (result.some((t) => !isVowel(t) && !Object.hasOwn(BARE, t)))
      throw new Error('カタカナにできない文字があります：' + word);
    return result;
  }

  // 音節の初めに立てる子音の並び（ラフカ語カタカナ転写規則 1.2）。
  function onset(cluster) {
    if (cluster.length < 2) return true;
    const liquid = (t) => t === 'l' || t === 'r';
    const glide = (t) => t === 'w' || t === 'j';
    if (cluster.length === 2 && OBSTRUENTS.includes(cluster[0]))
      if (liquid(cluster[1]) || glide(cluster[1])) return true;
    if (cluster[0] !== 's' && cluster[0] !== 'š') return false;
    const rest = cluster.slice(1);
    if (rest.length === 1) return ['p', 't', 'c', 'č', 'ž', 'm', 'n'].includes(rest[0]);
    return rest.length === 2 && ['p', 't', 'c', 'č', 'ž'].includes(rest[0]) && liquid(rest[1]);
  }

  // elements は複合語の構成要素。keepBoundary が真なら、子音どうしが接する要素の境界で音節を切る。
  function syllables(head, { elements, keepBoundary = false } = {}) {
    const parts = (elements?.length ? elements : [head]).map((e) => tokens(clean(e)));
    const all = parts.flat();
    if (elements?.length && all.join('') !== tokens(clean(head)).join(''))
      if (all.join('') !== clean(head).replace(/k/g, 'c'))
        throw new Error('構成要素が見出しと一致しません：' + head);
    const starts = new Set();
    let offset = 0;
    for (const part of parts.slice(0, -1)) starts.add((offset += part.length));
    const vowels = all.map((t, i) => (isVowel(t) ? i : -1)).filter((i) => i >= 0);
    if (!vowels.length) return { tokens: all, syllables: [] };
    const begin = [0];
    for (let k = 1; k < vowels.length; k++) {
      const from = vowels[k - 1] + 1,
        to = vowels[k];
      let split = to;
      for (let i = from; i < to; i++)
        if (onset(all.slice(i, to))) {
          split = i;
          break;
        }
      if (keepBoundary)
        for (const b of starts) if (b > from && b < to && split < b) split = b;
      begin.push(split);
    }
    return {
      tokens: all,
      syllables: vowels.map((v, k) => ({
        onset: all.slice(begin[k], v),
        vowel: all[v],
        coda: all.slice(v + 1, k + 1 < vowels.length ? begin[k + 1] : all.length),
      })),
    };
  }

  function stressed(count, stress) {
    if (stress === 'none' || !count) return [];
    if (stress && typeof stress === 'object')
      return [stress.main, stress.secondary].filter((i) => Number.isInteger(i) && i >= 0 && i < count);
    return [Math.max(0, count - 2)];
  }

  function word(head, options = {}) {
    const { tokens: all, syllables: list } = syllables(head, options);
    if (!list.length) return all.map((t) => BARE[t]).join('');
    const long = stressed(list.length, options.stress);
    let out = '';
    list.forEach((s, k) => {
      const column = COLUMN[s.vowel];
      s.onset.slice(0, -1).forEach((t) => (out += BARE[t]));
      out += ROWS[s.onset.at(-1) || ''][column];
      if (long.includes(k) && !s.coda.length) out += 'ー';
      const next = list[k + 1];
      s.coda.forEach((t, j) => {
        const inCoda = s.coda[j + 1],
          following = inCoda || next?.onset[0] || '';
        if (following === t) {
          // 重子音。阻害音は促音、鼻音・流音は一つにまとめる。
          if (OBSTRUENTS.includes(t)) out += 'ッ';
          else if (!inCoda) out += t === 'm' ? 'ン' : BARE[t];
        } else if (t === 'm') out += ['p', 'b', 'pf'].includes(following) ? 'ン' : 'ム';
        else if (t === 'h') out += j === 0 ? AFTER_VOWEL_H[column] : BARE.h;
        else if (!next && s.coda.length === 1 && ['p', 't', 'c'].includes(t)) out += 'ッ' + BARE[t];
        else out += BARE[t];
      });
    });
    return out;
  }

  // 見出しの読み。空白で区切られた語は一語ずつ写し、「・」でつなぐ。
  function reading(head, options = {}) {
    const words = head.trim().split(/\s+/);
    if (words.length === 1) return word(words[0], options);
    return words
      .map((w, i) => word(w, { stress: Array.isArray(options.stress) ? options.stress[i] : undefined }))
      .join('・');
  }

  function unstressed(entry) {
    return (
      entry.kind === '接辞' ||
      entry.pos === '前置詞' ||
      (UNSTRESSED[entry.pos] || []).includes(clean(entry.head))
    );
  }

  const vowelCount = (text) => syllables(text).syllables.length;

  // 項目の任意フィールド stress（強勢の型）から、読みの生成の設定を作る。
  function stressOptions(entry) {
    const stress = entry.stress;
    if (stress?.type === '古い複合語') return { stress: { main: 0 } };
    if (stress?.type === '接頭辞') {
      const [prefix, rest] = stress.elements;
      return { stress: { main: vowelCount(prefix) + Math.max(0, vowelCount(rest) - 2) } };
    }
    if (stress?.type === '新しい複合語') {
      const elements = stress.elements,
        before = elements.slice(0, -1).reduce((n, e) => n + vowelCount(e), 0);
      return {
        elements,
        keepBoundary: true,
        stress: {
          main: Math.max(0, vowelCount(elements[0]) - 2),
          secondary: before + Math.max(0, vowelCount(elements.at(-1)) - 2),
        },
      };
    }
    return undefined;
  }

  // 規則どおりの読み。強勢の型（stress）があればそれに従う。ない語で強勢が規則と異なるものは、編集画面で読みを直す。
  function suggest(entry, entries = []) {
    const words = entry.head.trim().split(/\s+/);
    const special = words.length === 1 && stressOptions(entry);
    if (special) return word(words[0], special);
    if (words.length === 1) return word(words[0], { stress: unstressed(entry) ? 'none' : undefined });
    return reading(entry.head, {
      stress: words.map((w) => {
        const same = entries.filter((e) => e.head === w);
        return same.length && same.every(unstressed) ? 'none' : undefined;
      }),
    });
  }

  const valid = (value) => typeof value === 'string' && /^[ァ-ヴー]+(?:・[ァ-ヴー]+)*$/.test(value);

  const api = { reading, suggest, syllables, valid };
  if (typeof module !== 'undefined') module.exports = api;
  else root.LafcaKana = api;
})(globalThis);
