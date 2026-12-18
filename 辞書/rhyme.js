/* 脚韻の判定。規則は ../ラフカ定型詩_韻律規則.md 6節。DOMや編集状態には依存しない。 */
(function (root) {
  'use strict';
  const VOWELS = 'aäeioöuü';
  // 不完全韻で認める母音の組（母音階梯とウムラウトで実際に交替する六組）。
  const PAIRS = ['ae', 'ei', 'ou', 'aä', 'oö', 'uü'];
  // 無強勢の語（ラフカ語文法 1.3）は行の最後の強位置に立たないので、韻の相手にしない。
  const UNSTRESSED = { 小辞: ['le', 'he', 'ša', 'nö'], 接続詞: ['ma'] };
  // 接頭辞 di-・uc- を数えない語形。
  const PREFIXED = { 過去分詞: 'di', 最上級: 'uc' };
  const STRESS_TYPES = ['古い複合語', '新しい複合語', '接頭辞'];
  // k は c と同じ音として比べる。
  const normalize = (word) => word.normalize('NFC').toLowerCase().replace(/k/g, 'c');
  const vowelsOf = (word) => [...word].flatMap((c, i) => (VOWELS.includes(c) ? [i] : []));
  const count = (word) => vowelsOf(word).length;
  const lastWord = (text) => text.trim().split(/\s+/).at(-1) || '';

  // 語の最後の強勢（主強勢または副強勢）の母音の位置。強勢がなければ -1。
  function lastStress(form, entry = {}, label = '') {
    const word = normalize(form),
      vowels = vowelsOf(word);
    if (!vowels.length) return -1;
    const stress = entry.stress;
    const penult = (list) => (list.length > 1 ? list.at(-2) : list[0]);
    if (stress?.type === '古い複合語') return vowels[0];
    if (stress?.type === '新しい複合語') {
      const front = normalize(stress.elements.slice(0, -1).join(''));
      const rest = vowels.filter((i) => i >= front.length);
      if (word.startsWith(front) && rest.length) return penult(rest);
    }
    let prefix = '';
    if (stress?.type === '接頭辞') prefix = normalize(stress.elements[0]);
    else if (PREFIXED[label]) prefix = PREFIXED[label];
    const rest = prefix && word.startsWith(prefix) ? vowels.slice(count(prefix)) : vowels;
    return penult(rest.length ? rest : vowels);
  }

  // 鼻音・流音の重子音は、語末と子音の前では単子音と同じに比べる（韻律規則 6節 第3項）。
  const sound = (part) => part.replace(/([mnlr])\1(?![aäeioöuü])/g, '$1');

  // 韻の部分：最後の強勢の母音から語末まで。sound は比べるときの形。
  function key(form, entry, label) {
    const word = normalize(lastWord(form)),
      at = lastStress(word, entry, label);
    if (at < 0) return null;
    const part = word.slice(at);
    return { form: word, part, sound: sound(part), vowels: count(part) };
  }

  function unstressed(entry) {
    return (
      entry.kind === '接辞' ||
      entry.pos === '前置詞' ||
      (UNSTRESSED[entry.pos] || []).includes(normalize(entry.head))
    );
  }

  // 音節の強さを決めてある語形（詩形）の韻の部分。最後の主強勢・副強勢の母音から語末まで。
  function keyFromLevels(text, levels) {
    const word = normalize(text.replace(/'/g, '')),
      vowels = vowelsOf(word),
      last = levels.findLastIndex((level) => level > 0);
    if (last < 0 || vowels.length !== levels.length) return null;
    const part = word.slice(vowels[last]);
    return { form: word, part, sound: sound(part), vowels: count(part) };
  }

  // 項目の見出しと語形（任意）の韻の部分。extra は行末に置ける詩形（{text, label, levels}）。
  function keys(entry, includeForms = true, extra = []) {
    if (unstressed(entry)) return [];
    const items = [{ value: entry.head, label: '' }];
    if (includeForms)
      for (const table of entry.tables || [])
        for (const row of table.rows)
          for (const cell of row.cells)
            for (const value of cell.value.split(/[、,;；\n／/]+/))
              if (value.trim()) items.push({ value: value.trim(), label: cell.label });
    const seen = new Set();
    const list = items.flatMap(({ value, label }) => {
      const k = key(value, entry, label);
      if (!k || seen.has(k.form)) return [];
      seen.add(k.form);
      return [{ ...k, text: lastWord(value).normalize('NFC'), label }];
    });
    if (includeForms)
      for (const { text, label, levels } of extra) {
        const k = keyFromLevels(text, levels);
        if (k && !seen.has(k.form)) {
          seen.add(k.form);
          list.push({ ...k, text, label });
        }
      }
    return list;
  }

  // 一方が他方の前に音節を足した形（複合語とその後ろの要素、接頭辞の付いた形）。
  function contains(a, b) {
    return a.length > b.length && a.endsWith(b) && count(a.slice(0, -b.length)) > 0;
  }

  // 'full'＝完全韻、'near'＝不完全韻。
  function rhymes(a, b, kind) {
    if (a.form === b.form || contains(a.form, b.form) || contains(b.form, a.form)) return false;
    if (kind === 'full') return a.sound === b.sound;
    if (a.vowels !== 1 || b.vowels !== 1 || a.sound.slice(1) !== b.sound.slice(1)) return false;
    return PAIRS.includes(a.sound[0] + b.sound[0]) || PAIRS.includes(b.sound[0] + a.sound[0]);
  }

  // 検索語の韻の部分。辞書にある語形なら、その項目の強勢に従う。known は各項目の keys の結果。
  function queryKeys(query, known) {
    const word = normalize(lastWord(query));
    if (!word) return [];
    const found = known.flat().filter((k) => k.form === word);
    const list = found.length ? found : [key(word)].filter(Boolean);
    return list.filter((k, i) => list.findIndex((o) => o.sound === k.sound) === i);
  }

  // 項目の語形のうち、検索語と韻を踏むもの。
  function matches(query, entryKeys, kind) {
    return entryKeys.filter((k) => query.some((q) => rhymes(q, k, kind)));
  }

  function validStress(stress, head) {
    if (!stress || typeof stress !== 'object' || Array.isArray(stress)) return false;
    if (!STRESS_TYPES.includes(stress.type)) return false;
    if (stress.type === '古い複合語') return Object.keys(stress).length === 1;
    const elements = stress.elements;
    if (
      Object.keys(stress).length !== 2 ||
      !Array.isArray(elements) ||
      elements.length < 2 ||
      elements.some((e) => typeof e !== 'string' || !/^\p{L}+$/u.test(e) || !count(normalize(e)))
    )
      return false;
    if (stress.type === '接頭辞' && (elements.length !== 2 || !['di', 'uc'].includes(elements[0])))
      return false;
    return normalize(elements.join('')) === normalize(head);
  }

  const api = { key, keyFromLevels, keys, lastStress, matches, queryKeys, rhymes, unstressed, validStress };
  if (typeof module !== 'undefined') module.exports = api;
  else root.LafcaRhyme = api;
})(globalThis);
