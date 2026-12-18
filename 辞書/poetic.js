/* 詩形。規則は ../ラフカ定型詩_詩形.md。画面のデータ（登録済みの語形・強勢の型・祖語型・関連語）から求め、
   正本には保存しない。語源欄や備考のように、画面のデータにない欄は使わない。
   DOMや編集状態には依存しない。 */
(function (root) {
  'use strict';
  const M = root.LafcaMeter || require('./meter.js');
  const VOWELS = 'aäeioöuü',
    FRONT = 'eiäöü';
  const OBSTRUENT = '(?:pf|[pbtdcgfvszšhqžčk])';
  const isVowel = (c) => VOWELS.includes(c);
  const count = (word) => [...word].filter(isVowel).length;
  const nfc = (text) => text.normalize('NFC');
  // 語形の比較では、大文字とウムラウトの有無を区別しない（gohlen と göhler の語幹を同じに扱う）。
  // k と c は同じ音なので区別しない。
  const plain = (text) =>
    nfc(text).toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/k/g, 'c');

  // 詩形の種類（ラフカ定型詩_詩形.md）。adjust は音の調整で、強勢は元の母音にとどまり、行末に置かない。
  const KINDS = {
    elision: { name: '母音の省略', section: '2.2', context: '母音で始まる語の前', adjust: true },
    aphaeresis: { name: '語頭音消失', section: '2.3', context: '強勢のある母音の後', adjust: true },
    apocope: { name: '語末音消失', section: '3', context: '子音で始まる語の前', adjust: true },
    syncope: { name: '語中音消失', section: '4', context: '母音で始まる語の前', adjust: true },
    synaeresis: { name: '合音', section: '5', context: '', adjust: true },
    diaeresis: { name: '分音', section: '6.1', context: '', adjust: true },
    buffer: { name: '緩衝母音を挟む形', section: '6.2', context: '', adjust: false },
    stem: { name: '語幹の母音を保つ形', section: '6.3', context: '', adjust: false },
    old: { name: '短縮する前の語尾', section: '6.4', context: '', adjust: false },
    full: { name: '縮約していない語尾', section: '6.5', context: '', adjust: false },
  };

  // 母音の省略を受ける一音節の機能語（2.2）。
  const ELIDED = { 小辞: ['le', 'he', 'ša', 'nö'], 接続詞: ['ma', 'de', 'vi', 'se'], 前置詞: ['nä', 'wo', 'ša'] };
  // 縮約していない語尾を作らない母音幹動詞（6.5）。
  const NO_FULL = ['len', 'jen'];
  const VERB_ENDINGS = {
    現在1単数: 'as',
    現在2単数: 'eč',
    現在1複数: 'ev',
    現在2複数: 'eg',
    アオリスト: 'it',
    命令複数: 'eg',
    接続法: 'es',
    条件法: 'an',
    動名詞: 'ad',
    動名詞単数主格: 'ad',
  };
  const NOUN_ENDINGS = {
    複数主格: 'es',
    単数属格: 'en',
    複数属格: 'ens',
    単数与格: 'er',
    複数与格: 'ers',
    単数奪格: 'u',
    複数奪格: 'us',
    単数再帰格: 'el',
    複数再帰格: 'els',
  };

  // 見出しと語形表の一語の語形。
  function sources(entry) {
    const list = [{ value: nfc(entry.head), label: '' }];
    for (const table of entry.tables || [])
      for (const row of table.rows)
        for (const cell of row.cells)
          for (const value of cell.value.split(/[、,;；\n／/]+/))
            if (value.trim()) list.push({ value: nfc(value.trim()), label: cell.label });
    return list.filter((s) => !/\s/.test(s.value) && count(s.value) > 0);
  }

  const cell = (entry, label) => sources(entry).find((s) => s.label === label)?.value;
  const levelsOf = (value, entry, label) => M.levels(value, entry, label);
  // 語形の中で i 番目（文字位置）の母音が何番目の母音か。
  const vowelOrder = (word, at) => count(word.slice(0, at));

  // 子音幹の動詞の現在語幹（現在1単数から -as を除いた形）。
  function presentStem(entry) {
    const first = cell(entry, '現在1単数');
    if (!first || !first.endsWith('as')) return null;
    const stem = first.slice(0, -2);
    return stem && !isVowel(stem.at(-1)) ? stem : null;
  }

  // 6.2 接尾辞 -ta の詩形で、e の前に置く元の語の語幹。画面のデータに語源欄はないので、
  // 関連語から求める：「派生」に接辞 -ta と、子音で終わる元の語の両方が登録されている名詞。
  // related は項目の id から項目を返す関数。
  function suffixBase(entry, related) {
    if (entry.pos !== '名詞' || !entry.head.endsWith('ta') || !related) return '';
    const derived = (entry.relations || []).filter((r) => r.title === '派生');
    if (!derived.some((r) => r.head === '-ta')) return '';
    const upto = (word) => {
      const text = plain(word);
      return text.slice(0, [...text].findLastIndex(isVowel) + 1);
    };
    for (const relation of derived) {
      const base = related(relation.id);
      if (!base || base.kind === '接辞' || isVowel(base.head.at(-1))) continue;
      // 見出し語は「元の語 ＋ ta」：最後の母音までが元の語と同じ（jür-ta と jürd、brüc-ta と brüq）。
      if (upto(entry.head.slice(0, -2)) !== upto(base.head)) continue;
      // 母音の前の語幹（brüq → brüg-）は、元の語の属格（brügen）から取る。
      const genitive = cell(base, '男性単数属格') || cell(base, '単数属格') || '';
      const stem = genitive.endsWith('en') ? genitive.slice(0, -2) : '';
      return stem && upto(stem) === upto(base.head) ? stem : nfc(base.head);
    }
    return '';
  }

  function forms(entry, related) {
    if (!entry || entry.kind === '接辞' || /\s/.test(entry.head.trim())) return [];
    const all = sources(entry);
    const existing = new Set(all.map((s) => plain(s.value)));
    // 同じ語の別の語形と同じになる詩形は作らない（1節 第5項）。落とした母音の印は比べない。
    const taken = (value) => existing.has(plain(value.replace(/'/g, '')));
    const out = [];
    const add = (kind, from, value, label, levels) => {
      if (!value || taken(value) || out.some((o) => o.value === value && o.from === from)) return;
      const info = KINDS[kind];
      out.push({
        value,
        from,
        label,
        kind: info.name,
        section: info.section,
        context: info.context,
        lineFinal: !info.adjust,
        levels: levels || levelsOf(value, entry, label),
      });
    };
    // 音節を増やす語形は、元の語形より音節が多いときだけ使う。
    const addLonger = (kind, from, value, label) => {
      if (value && count(value) > count(from)) add(kind, from, value, label);
    };
    const pos = entry.pos,
      head = nfc(entry.head);

    // 2.2 母音の省略：無強勢の語末の母音を、母音で始まる語の前で落とす。
    if ((ELIDED[pos] || []).includes(head)) add('elision', head, head.slice(0, -1) + "'", '', []);
    else if (pos !== '代名詞')
      for (const s of all) {
        const levels = levelsOf(s.value, entry, s.label);
        if (levels.length >= 2 && isVowel(s.value.at(-1)) && levels.at(-1) === 0)
          add('elision', s.value, s.value.slice(0, -1) + "'", s.label, levels.slice(0, -1));
      }

    // 2.3 語頭音消失：一人称単数の as・en・et・er は、強勢のある母音の後で母音を落とす。
    if (pos === '代名詞' && head === 'as')
      for (const s of all)
        if (['単数主格', '単数属格', '単数対格', '単数与格'].includes(s.label) && count(s.value) === 1)
          add('aphaeresis', s.value, "'" + s.value.slice(1), s.label, []);

    // 3 語末音消失：母音で終わる二音節の前置詞は、子音で始まる語の前で語末の母音を落とす。
    if (pos === '前置詞' && count(head) === 2 && isVowel(head.at(-1)))
      add('apocope', head, head.slice(0, -1), '', [0]);

    // 4 語中音消失と 6.3 語幹の母音を保つ形：語尾のない形（名詞・形容詞の見出し、動詞の現在3単数と
    // 命令単数）にだけ現れ、母音で始まる語尾の前では現れない無強勢の母音。
    const bare =
      pos === '動詞' ? all.filter((s) => ['現在3単数', '命令単数'].includes(s.label)) : all.slice(0, 1);
    for (const base of bare) {
      const word = base.value,
        last = [...word].findLastIndex(isVowel);
      const before = word.slice(0, last),
        after = word.slice(last + 1);
      if (!before || !after || isVowel(before.at(-1)) || [...after].some(isVowel)) continue;
      const levels = levelsOf(word, entry, base.label);
      if (levels.at(-1) !== 0 || levels.length < 2) continue;
      const short = plain(before + after);
      const vowelForms = all.filter(
        (s) => plain(s.value).startsWith(short) && isVowel(s.value[short.length] || ''),
      );
      if (!vowelForms.length) continue;
      add('syncope', word, before + after + "'", base.label, levels.slice(0, -1));
      for (const s of vowelForms)
        add(
          'stem',
          s.value,
          s.value.slice(0, before.length) + word[last] + s.value.slice(before.length),
          s.label,
        );
    }

    // 5 合音：無強勢の i の後に j と母音が続くとき、i を落とす。
    for (const s of all) {
      const pattern = new RegExp('(^|[' + VOWELS + '])(' + OBSTRUENT + ')i(?=j[' + VOWELS + '])', 'g');
      for (const m of s.value.matchAll(pattern)) {
        const at = m.index + m[1].length + m[2].length,
          levels = levelsOf(s.value, entry, s.label),
          order = vowelOrder(s.value, at);
        if (levels[order] !== 0) continue;
        add(
          'synaeresis',
          s.value,
          s.value.slice(0, at) + s.value.slice(at + 1),
          s.label,
          levels.filter((_, i) => i !== order),
        );
      }
    }

    // 6.1 分音：阻害音と w で始まる音節の、阻害音と w の間に無強勢の u を入れる。
    // 新しい複合語では、要素の境目をまたぐ子音と w は同じ音節に入らないので分けない。
    const bounds = new Set();
    if (entry.stress?.type === '新しい複合語')
      entry.stress.elements.slice(0, -1).reduce((n, e) => (bounds.add(n + e.length), n + e.length), 0);
    for (const s of all) {
      const pattern = new RegExp('(' + OBSTRUENT + ')(?=w[' + VOWELS + '])', 'g');
      for (const m of s.value.matchAll(pattern)) {
        const at = m.index + m[1].length;
        if (bounds.has(at)) continue;
        const
          levels = levelsOf(s.value, entry, s.label),
          order = vowelOrder(s.value, at);
        add('diaeresis', s.value, s.value.slice(0, at) + 'u' + s.value.slice(at), s.label, [
          ...levels.slice(0, order),
          0,
          ...levels.slice(order),
        ]);
      }
    }

    // 子音幹の動詞（6.2・6.4）。
    const stem = pos === '動詞' && entry.class && entry.class !== '母音幹' ? presentStem(entry) : null;
    if (stem) {
      for (const s of all) {
        if (s.label === '過去分詞')
          addLonger('buffer', s.value, 'di' + (isVowel(stem[0]) ? 'j' : '') + stem + 'et', s.label);
        if (s.label === '現在3複数') addLonger('buffer', s.value, stem + 'esi', s.label);
        if (s.label === '現在2単数' && s.value.endsWith('eč')) add('old', s.value, s.value + 'e', s.label);
        if (s.label === '現在3単数') addLonger('old', s.value, stem + 'e', s.label);
        if (['現在1複数', '現在2複数'].includes(s.label) && /e[vg]$/.test(s.value))
          add('old', s.value, s.value + 'i', s.label);
        if (['動名詞', '動名詞単数主格'].includes(s.label) && s.value.endsWith('ad'))
          add('old', s.value, s.value + 'e', s.label);
      }
    }

    // 6.2 接尾辞 -ta の前に緩衝母音を挟む（jürd ＋ -ta → jürta、詩形 jürdeta）。
    const base = suffixBase(entry, related);
    if (base) {
      const front = head.slice(0, -1);
      for (const s of all)
        if (s.value.startsWith(front))
          add('buffer', s.value, base + 'et' + s.value.slice(front.length), s.label);
    }

    // 6.4 主格の -e：祖語型が短い *-e で終わる名詞。母音の前の語幹末の子音は、
    // 奪格と同じにする（soq・sogu → soge）。
    const proto = (entry.protoForms || [])[0];
    if (pos === '名詞' && proto && !isVowel(head.at(-1))) {
      const word = proto.replace(/^\*/, '').split(/[\s,（(]/)[0].normalize('NFD');
      const ablative = cell(entry, '単数奪格') || '',
        oblique = ablative.endsWith('u') ? ablative.slice(0, -1) : '';
      const stem =
        oblique.length === head.length && plain(oblique.slice(0, -1)) === plain(head.slice(0, -1))
          ? head.slice(0, -1) + oblique.at(-1)
          : head;
      if (/e\u0301?$/.test(word)) add('old', head, stem + 'e', '');
    }

    // 6.5 縮約していない語尾：短い語尾を取る母音幹の語に、緩衝子音を挟んで子音幹の語尾を付ける。
    const glide = (word) => (FRONT.includes(word.at(-1).toLowerCase()) ? 'j' : 'w');
    const third = cell(entry, '現在3単数');
    if (pos === '動詞' && entry.class === '母音幹' && !NO_FULL.includes(head) && third && isVowel(third.at(-1))) {
      // 母音幹の動詞の語幹は、語尾のない現在3単数（tä、napa、fe）。
      const base = third;
      for (const s of all)
        if (VERB_ENDINGS[s.label])
          addLonger('full', s.value, base + glide(base) + VERB_ENDINGS[s.label], s.label);
    }
    if (pos === '名詞' && isVowel(head.at(-1)) && !head.endsWith('a') && cell(entry, '単数属格') === head + 'n') {
      for (const s of all)
        if (NOUN_ENDINGS[s.label] && !(s.label === '複数主格' && entry.gender === 'N'))
          addLonger('full', s.value, head + glide(head) + NOUN_ENDINGS[s.label], s.label);
    }
    return out;
  }

  // 一覧や検索結果に示す名前。
  const describe = (form) =>
    (form.label ? form.label + 'の' : '') + '詩形（' + form.kind + '）';

  const api = { KINDS, describe, forms };
  if (typeof module !== 'undefined') module.exports = api;
  else root.LafcaPoetic = api;
})(globalThis);
