/* 強弱の形による検索。規則は ../ラフカ定型詩_韻律規則.md 4節。DOMや編集状態には依存しない。 */
(function (root) {
  'use strict';
  const VOWELS = 'aäeioöuü';
  // 弱位置に置く語（韻律規則 4節 第6項・第7項）。前置詞と一音節の代名詞は品詞で決める。
  const WEAK = { 小辞: ['le', 'he', 'ša', 'nö'], 接続詞: ['ma', 'de', 'vi', 'tin', 'se', 'wan'] };
  // 動詞 len の le・lit（同 第7項）。
  const COPULA = ['le', 'lit'];
  // 接頭辞 di-・uc- を数えない語形（同 第8項）。
  const PREFIXED = { 過去分詞: 'di', 最上級: 'uc' };
  // 入力の記号。「-」は強位置、「^」は弱位置。全角と、日本語入力で出る長音記号も受け付ける。
  const STRONG = '-－−‐ー',
    WEAK_MARKS = '^＾',
    FOOT = '／/',
    CAESURA = '|｜';
  const normalize = (word) => word.normalize('NFC').toLowerCase();
  const count = (word) => [...normalize(word)].filter((c) => VOWELS.includes(c)).length;
  const words = (text) => normalize(text).trim().split(/\s+/).filter(Boolean);

  // 音節ごとの強さ。2 は主強勢、1 は副強勢、0 は無強勢（韻律規則 4.1）。
  function levels(form, entry = {}, label = '') {
    const word = normalize(form),
      n = count(word),
      result = Array(n).fill(0);
    if (!n) return result;
    const stress = entry.stress;
    if (stress?.type === '古い複合語') {
      result[0] = 2;
      return result;
    }
    if (stress?.type === '新しい複合語') {
      // 前の要素の強勢位置に主強勢、後ろの要素の後ろから2番目の音節に副強勢。間の要素は無強勢。
      const front = stress.elements.slice(0, -1).reduce((sum, e) => sum + count(e), 0),
        rest = n - front;
      result[Math.max(0, count(stress.elements[0]) - 2)] = 2;
      if (rest > 0) result[front + Math.max(0, rest - 2)] = 1;
      return result;
    }
    let prefix = '';
    if (stress?.type === '接頭辞') prefix = normalize(stress.elements[0]);
    else if (PREFIXED[label]) prefix = PREFIXED[label];
    const skip = prefix && word.startsWith(prefix) && n > count(prefix) ? count(prefix) : 0;
    result[skip + Math.max(0, n - skip - 2)] = 2;
    return result;
  }

  // 項目の一語の語形を弱位置に置くか（韻律規則 4節 第6項・第7項）。
  function weakForm(form, entry) {
    const head = normalize(entry.head || ''),
      word = normalize(form);
    return (
      entry.pos === '前置詞' ||
      (WEAK[entry.pos] || []).includes(head) ||
      (entry.pos === '代名詞' && count(word) === 1) ||
      (entry.pos === '動詞' && head === 'len' && COPULA.includes(word))
    );
  }

  // 二語以上の語形（慣用句）の中で弱位置に置く語。全項目から集める。
  function weakWords(entries) {
    const set = new Set([...WEAK.小辞, ...WEAK.接続詞, ...COPULA]);
    for (const entry of entries) {
      if (entry.pos === '前置詞') set.add(normalize(entry.head));
      if (entry.pos === '代名詞')
        for (const table of entry.tables || [])
          for (const row of table.rows)
            for (const cell of row.cells)
              if (count(cell.value) === 1) set.add(normalize(cell.value));
    }
    return set;
  }

  // 語形を語ごとに分け、各語の音節の強さと、弱位置に置く語かどうかを返す。
  function segments(form, entry = {}, label = '', weak = new Set()) {
    const list = words(form);
    if (list.length === 1)
      return [{ levels: levels(list[0], entry, label), weak: weakForm(list[0], entry) }];
    return list.map((word) => ({ levels: levels(word), weak: weak.has(word) }));
  }

  // 入力を「-」と「^」の列にする。強弱の形でなければ null。
  // 詩脚の境目（／）と空白は読み飛ばす。中間休止（｜）は語の中に置けないので、前後の端だけ認める。
  function parse(query) {
    const text = query
      .normalize('NFC')
      .replace(/\s+/g, '')
      .replace(/^[|｜]+|[|｜]+$/g, '');
    let pattern = '';
    for (const c of text) {
      if (STRONG.includes(c)) pattern += '-';
      else if (WEAK_MARKS.includes(c)) pattern += '^';
      else if (CAESURA.includes(c)) pattern += '|';
      else if (!FOOT.includes(c)) return null;
    }
    return pattern.replace(/\|/g, '') ? pattern : null;
  }

  // 「^」は語彙に現れないので、「^」を含む強弱の形の入力は強弱の形の検索とみなす。
  const isQuery = (query) => /[\^＾]/.test(query) && parse(query) !== null;

  // 語形が強弱の形に置けるか（韻律規則 4節 第2項から第4項）。
  // 行の最後の強位置についての制限と、4.2の二つの例外は扱わない。
  function fits(list, pattern) {
    if (!pattern || pattern.includes('|')) return false;
    if (list.reduce((sum, s) => sum + s.levels.length, 0) !== pattern.length) return false;
    let at = 0;
    for (const { levels: word, weak } of list) {
      const part = pattern.slice(at, (at += word.length));
      if (weak) {
        if (part.includes('-')) return false;
        continue;
      }
      for (let k = 0; k < word.length; k++) {
        const strong = part[k] === '-';
        // 第2項：主強勢の音節は強位置に置く。
        if (word[k] === 2 && !strong) return false;
        // 第4項：無強勢の音節を強位置に置けるのは、同じ語の中の隣の音節がどれも無強勢のときだけ。
        if (word[k] === 0 && strong && (word[k - 1] > 0 || word[k + 1] > 0)) return false;
        // 第3項：弱位置の音節が、隣の強位置の音節より強くなってはならない。
        if (!strong)
          for (const j of [k - 1, k + 1]) if (part[j] === '-' && word[k] > word[j]) return false;
      }
    }
    return true;
  }

  // 項目の見出しと語形（任意）の強弱。接辞は語ではないので対象にしない。
  // extra は音節の強さを決めてある語形（詩形。{text, label, levels}）。
  function keys(entry, includeForms = true, weak = new Set(), extra = []) {
    if (entry.kind === '接辞') return [];
    const items = [{ value: entry.head, label: '' }];
    if (includeForms)
      for (const table of entry.tables || [])
        for (const row of table.rows)
          for (const cell of row.cells)
            for (const value of cell.value.split(/[、,;；\n／/]+/))
              if (value.trim()) items.push({ value: value.trim(), label: cell.label });
    const seen = new Set();
    const list = items.flatMap(({ value, label }) => {
      const text = value.normalize('NFC');
      if (seen.has(text)) return [];
      seen.add(text);
      return [{ text, label, segments: segments(text, entry, label, weak) }];
    });
    if (includeForms)
      for (const { text, label, levels } of extra)
        if (levels.length)
          list.push({ text, label, segments: [{ levels, weak: weakForm(text, entry) }] });
    return list;
  }

  // 語（または慣用句）を置ける強弱の形の一覧。強位置が並ぶ形と、弱位置が三つ並ぶ形は、
  // どの歩格にもないので除く。
  function shapes(list) {
    const n = list.reduce((sum, s) => sum + s.levels.length, 0);
    if (!n || n > 14) return [];
    const result = [];
    for (let bits = 0; bits < 1 << n; bits++) {
      let pattern = '';
      for (let k = n - 1; k >= 0; k--) pattern += bits & (1 << k) ? '-' : '^';
      if (!pattern.includes('--') && !pattern.includes('^^^') && fits(list, pattern)) result.push(pattern);
    }
    // 記号の順（- が先）に並べる。
    return result.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  }

  // 項目の語形のうち、強弱の形に置けるもの。
  const matches = (pattern, entryKeys) => entryKeys.filter((k) => fits(k.segments, pattern));

  const api = { fits, isQuery, keys, levels, matches, parse, segments, shapes, weakForm, weakWords };
  if (typeof module !== 'undefined') module.exports = api;
  else root.LafcaMeter = api;
})(globalThis);
