/* 検索の索引と絞り込み。DOMや編集状態には依存しない。 */
(function (root) {
  'use strict';
  const T = root.LafcaTaxonomy || require('./taxonomy.js');
  const R = root.LafcaRhyme || require('./rhyme.js');
  const P = root.LafcaPoetic || require('./poetic.js');
  const M = root.LafcaMeter || require('./meter.js');
  // 韻で探す方式。完全韻（rhyme）と不完全韻（nearRhyme）。
  const RHYME_MODES = { rhyme: 'full', nearRhyme: 'near' };
  const isRhymeMode = (mode) => Object.hasOwn(RHYME_MODES, mode);
  // 強弱の形で探す方式（meter）。「-^」のように強位置と弱位置を並べて入れる。
  const isMeterMode = (mode) => mode === 'meter';
  const normalize = (text) => text.normalize('NFC').toLowerCase();
  const meaningSenses = T.lines;
  const formatMeaning = (value) => meaningSenses(value).join('\n');
  const meaningTerms = (value) =>
    value
      .split(/[,、]/)
      .map((term) => term.trim())
      .filter(Boolean);
  const fields = (values) =>
    values
      .filter(Boolean)
      .flatMap((value) => [value, ...value.split(/[、,;；\n／/]+/).map((term) => term.trim())]);

  function meaningFields(value) {
    const terms = meaningSenses(value).flatMap((sense) => [sense, ...meaningTerms(sense)]);
    return [...terms, ...fields([formatMeaning(value)])].flatMap((term) => {
      const plain = term.replace(/（[^（）]*）|\([^()]*\)/g, '').trim();
      return [term, plain, plain.replace(/^[〜～]+|[〜～]+$/g, '').trim()].filter(Boolean);
    });
  }

  function kindMatches(entry, kind) {
    return (
      !kind ||
      entry.kind === kind ||
      (['接頭辞', '接尾辞'].includes(kind) && T.tags(entry).includes(kind))
    );
  }

  function createIndex(entries) {
    const weak = M.weakWords(entries);
    const byId = new Map(entries.map((entry) => [entry.id, entry]));
    return entries.map((entry) => {
      const tags = T.all(entry);
      // 詩形（正本には保存しない）。音の調整を含めて語形の検索と強弱の形に、行末に置ける語形だけを韻に使う。
      const poetic = P.forms(entry, (id) => byId.get(id)).map((f) => ({ ...f, text: f.value, label: P.describe(f) }));
      const values = {
        head: [entry.head],
        kana: entry.kana ? [entry.kana] : [],
        trans: meaningFields(entry.meaning),
        forms: fields(
          entry.tables.flatMap((table) =>
            table.rows.flatMap((row) => row.cells.map((cell) => cell.value)),
          ),
        ),
        // 詩形は、落とした母音の印「'」を付けても付けなくても引ける。
        poetic: poetic.flatMap((f) => [f.value, f.value.replace(/'/g, '')]),
        full: fields([...entry.protoForms, ...tags]),
      };
      const search = Object.fromEntries(
        Object.entries(values).map(([key, terms]) => [key, terms.map(normalize)]),
      );
      return {
        entry,
        tags,
        search,
        poetic,
        rhymes: {
          head: R.keys(entry, false),
          forms: R.keys(
            entry,
            true,
            poetic.filter((f) => f.lineFinal),
          ),
        },
        meter: { head: M.keys(entry, false, weak), forms: M.keys(entry, true, weak, poetic) },
      };
    });
  }

  // 検索語の韻の部分。辞書にある語形なら、その項目の強勢の型に従う。
  function rhymeQuery(index, query) {
    return R.queryKeys(
      query,
      index.map((item) => item.rhymes.forms),
    );
  }

  // 項目の語形のうち、検索語と韻を踏むもの（表示用）。queryKeys は rhymeQuery の結果。
  function rhymingForms(item, queryKeys, mode, includeInflections = true) {
    if (!isRhymeMode(mode) || !queryKeys?.length) return [];
    return R.matches(
      queryKeys,
      includeInflections ? item.rhymes.forms : item.rhymes.head,
      RHYME_MODES[mode],
    );
  }

  // 項目の語形のうち、強弱の形に置けるもの（表示用）。
  function meterForms(item, query, includeInflections = true) {
    const pattern = M.parse(query || '');
    if (!pattern) return [];
    return M.matches(pattern, includeInflections ? item.meter.forms : item.meter.head);
  }

  function select(index, options = {}) {
    const {
      scope = 'both',
      mode = 'partial',
      includeInflections = true,
      id = '',
      kind = '',
      pos = '',
      numeral = '',
      gender = '',
      className = '',
      tag = '',
    } = options;
    const query = normalize((options.query || '').trim());
    const tokens = query.split(/\s+/).filter(Boolean);
    const rhyme =
      isRhymeMode(mode) && query ? options.rhymeKeys || rhymeQuery(index, query) : null;
    const meter = isMeterMode(mode) ? M.parse(query) : null;
    return index
      .filter(({ entry, tags, search, rhymes, meter: shapes }) => {
        if (
          (id && entry.id !== id) ||
          !kindMatches(entry, kind) ||
          (pos && entry.pos !== pos) ||
          (gender && entry.gender !== gender) ||
          (className && T.label(entry.class) !== className) ||
          (tag && !tags.includes(tag)) ||
          (numeral && !tags.includes(numeral === 'all' ? '数詞' : numeral))
        )
          return false;
        // 韻の方式は、見出し語と語形だけを対象にする（対象の選択は使わない）。
        if (rhyme)
          return (
            R.matches(rhyme, includeInflections ? rhymes.forms : rhymes.head, RHYME_MODES[mode])
              .length > 0
          );
        if (isRhymeMode(mode) && !query) return true;
        // 強弱の形の方式も、見出し語と語形だけを対象にする。形でない入力には何も出さない。
        if (isMeterMode(mode))
          return (
            !query ||
            (meter !== null &&
              M.matches(meter, includeInflections ? shapes.forms : shapes.head).length > 0)
          );
        let values =
          scope === 'head'
            ? [...search.head, ...search.kana]
            : scope === 'trans'
              ? search.trans
              : [...search.head, ...search.kana, ...search.trans];
        if (scope === 'full') values = [...values, ...search.full];
        if (scope !== 'trans' && includeInflections)
          values = [...values, ...search.forms, ...search.poetic];
        return (
          (mode === 'exact' && values.includes(query)) ||
          tokens.every((token) =>
            values.some((value) =>
              mode === 'exact'
                ? value === token
                : mode === 'prefix'
                  ? value.startsWith(token)
                  : mode === 'suffix'
                    ? value.endsWith(token)
                    : value.includes(token),
            ),
          )
        );
      })
      .map((item) => item.entry);
  }

  // ラフカ文字表示用。見出し語と登録済みの語形を語ごとに集める（慣用句は空白で分ける）。
  const scriptWords = (index) =>
    new Set(
      index
        .flatMap(({ search }) => [...search.head, ...search.forms])
        .flatMap((value) => value.split(/\s+/)),
    );
  const JAPANESE = /^[\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Han}]/u;
  // URL・祖語形（*）・No.・アルディア語（Ald. から日本語か括弧まで）は読み飛ばす。
  // 最後の選択肢だけが語の候補で、ラテン文字が続くかぎり1語として取る（数字・斜線・語中のピリオドも含める）。
  const SCRIPT_TOKEN =
    /https?:\/\/\S+|\*\S+|No\.|Ald\.[^\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Han}（）()]*|([\p{sc=Latin}\p{M}\d/-]+(?:\.[\p{sc=Latin}\p{M}\d/-]+)*)([.!?,]*)/gu;
  const SCRIPT_WORD = /^-?[\p{sc=Latin}\p{M}]+(?:-[\p{sc=Latin}\p{M}]+)*-?$/u;

  // 語義の1行を、ラフカ語の部分（lafca: true）とそれ以外に分ける。つなげば元の文字列に戻る。
  // 行頭の半角括弧の構文では、ラテン文字の語と直後の句読点をすべてラフカ語とみなす。
  // それ以外では、words にある語と、構文に出た項の記号（P・B・M・F・V）が日本語の直前に単独であるものだけ。
  function scriptParts(meaning, words) {
    const parts = [];
    const push = (text, lafca) => text && parts.push({ text, lafca });
    const construct = (meaning.match(/^\([^()]*\)/) || [''])[0];
    const symbols = new Set(
      (construct.match(/[\p{sc=Latin}\p{M}]+/gu) || [])
        .map((word) => word[0])
        .filter((letter) => 'PBMFV'.includes(letter)),
    );
    let last = 0;
    for (const match of meaning.matchAll(SCRIPT_TOKEN)) {
      const [, word, marks] = match;
      if (!word || !SCRIPT_WORD.test(word)) continue;
      // 略語（2文字以上がすべて大文字）はラテン文字のまま。
      const plain = word.normalize('NFC');
      if (plain.length > 1 && plain === plain.toUpperCase()) continue;
      const inConstruct = match.index < construct.length;
      const end = match.index + word.length;
      if (
        !inConstruct &&
        !words.has(normalize(word)) &&
        !(symbols.has(word) && JAPANESE.test(meaning.slice(end)))
      )
        continue;
      const stop = inConstruct ? end + marks.length : end;
      push(meaning.slice(last, match.index), false);
      push(meaning.slice(match.index, stop), true);
      last = stop;
    }
    push(meaning.slice(last), false);
    return parts;
  }

  const api = {
    normalize,
    meaningSenses,
    formatMeaning,
    kindMatches,
    createIndex,
    isRhymeMode,
    rhymeQuery,
    rhymingForms,
    isMeterMode,
    isMeterQuery: M.isQuery,
    meterPattern: M.parse,
    meterForms,
    select,
    scriptWords,
    scriptParts,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.LafcaSearch = api;
})(globalThis);
