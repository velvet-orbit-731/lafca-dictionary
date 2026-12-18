'use strict';
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const M = require('./meter.js'),
  S = require('./search.js');

const newCompound = (head, elements) => ({ head, stress: { type: '新しい複合語', elements } });
const old = { stress: { type: '古い複合語' } };
// 語形を置ける強弱の形を、同じ音節数の全部の組み合わせから集める。
function shapes(form, entry = {}, label = '') {
  const list = M.segments(form, entry, label),
    n = list.reduce((sum, s) => sum + s.levels.length, 0),
    result = [];
  for (let bits = 0; bits < 1 << n; bits++) {
    let pattern = '';
    for (let i = n - 1; i >= 0; i--) pattern += (bits >> i) & 1 ? '-' : '^';
    if (M.fits(list, pattern)) result.push(pattern);
  }
  return result.sort();
}

// 音節の強さ（2 主強勢、1 副強勢、0 無強勢）。
assert.deepEqual(M.levels('gessas'), [2, 0]);
assert.deepEqual(M.levels('zizinev'), [0, 2, 0]);
assert.deepEqual(M.levels('firr'), [2]);
assert.deepEqual(M.levels('aralonen', newCompound('aralun', ['ara', 'lun'])), [2, 0, 1, 0]);
assert.deepEqual(
  M.levels('foswašagidal', newCompound('foswašagidal', ['fos', 'waša', 'gidal'])),
  [2, 0, 0, 1, 0],
);
assert.deepEqual(M.levels('clohažcun', old), [2, 0, 0]);
// 接頭辞 di-・uc- は数えない（韻律規則 4節 第8項）。
assert.deepEqual(M.levels('digesset', {}, '過去分詞'), [0, 2, 0]);
assert.deepEqual(M.levels('ucross', {}, '最上級'), [0, 2]);
assert.deepEqual(
  M.levels('dišelft', { stress: { type: '接頭辞', elements: ['di', 'šelft'] } }),
  [0, 2],
);
assert.deepEqual(M.levels('distan'), [2, 0], '接頭辞でない di は数える');
assert.deepEqual(M.levels('st'), [], '母音のない語は音節に数えない');

// 韻律規則 4.1 の表：複合語を置ける形。
for (const [form, entry, expected] of [
  ['giltžih', old, ['-^']],
  ['clohažcun', old, ['-^-', '-^^']],
  ['wulžaf', newCompound('wulžaf', ['wul', 'žaf']), ['--', '-^']],
  ['wulžafen', newCompound('wulžaf', ['wul', 'žaf']), ['--^', '-^^']],
  ['snettgidal', newCompound('snettgidal', ['snett', 'gidal']), ['--^', '-^^']],
  ['aralun', newCompound('aralun', ['ara', 'lun']), ['-^-', '-^^']],
  ['fettavena', newCompound('fettavena', ['fett', 'avena']), ['-^-^', '-^^^']],
  ['emlašeliva', newCompound('emlašeliva', ['emla', 'šeliva']), ['-^^-^', '-^^^^']],
])
  assert.deepEqual(shapes(form, entry), expected, form);
// 「主・副・無」は強弱格の行に置けず、「主・無・副・無」は弱強弱格の行に置けない。
assert.ok(!M.fits(M.segments('wulžafen', newCompound('wulžaf', ['wul', 'žaf'])), '-^-'));
for (const pattern of ['-^^-', '^^-^', '^-^^'])
  assert.ok(!M.fits(M.segments('fettavena', newCompound('fettavena', ['fett', 'avena'])), pattern));
assert.ok(
  !M.fits(M.segments('emlašeliva', newCompound('emlašeliva', ['emla', 'šeliva'])), '-^-^-'),
);

// 複合語でない語。主強勢は強位置、その隣の無強勢の音節は弱位置。
assert.deepEqual(shapes('gessas'), ['-^']);
assert.deepEqual(shapes('zizinev'), ['^-^']);
assert.deepEqual(shapes('cwisprägelel'), ['-^-^', '^^-^']);
assert.deepEqual(shapes('digesset', {}, '過去分詞'), ['^-^']);
assert.deepEqual(shapes('ucross', {}, '最上級'), ['^-']);
assert.deepEqual(shapes('rössist', {}, '文語最上級'), ['-^']);
// 弱位置に置く語（第6項・第7項）と、一音節の内容語（第5項）。
assert.deepEqual(shapes('gunta', { pos: '前置詞', head: 'gunta' }), ['^^']);
assert.deepEqual(shapes('u', { pos: '前置詞', head: 'u' }), ['^']);
assert.deepEqual(shapes('as', { pos: '代名詞', head: 'as' }), ['^']);
assert.deepEqual(shapes('asel', { pos: '代名詞', head: 'as' }), ['-^']);
assert.deepEqual(shapes('le', { pos: '動詞', head: 'len' }), ['^']);
assert.deepEqual(shapes('las', { pos: '動詞', head: 'len' }), ['-']);
assert.deepEqual(shapes('wan', { pos: '接続詞', head: 'wan' }), ['^']);
assert.deepEqual(shapes('wan', { pos: '副詞', head: 'wan' }), ['-']);
assert.deepEqual(shapes('firr', { pos: '形容詞', head: 'firr' }), ['-']);

// 入力の読み取り。全角、長音記号、詩脚の境目、両端の中間休止を受け付ける。
assert.equal(M.parse('-^'), '-^');
assert.equal(M.parse('ー＾'), '-^');
assert.equal(M.parse(' ^-^／^-^ '), '^-^^-^');
assert.equal(M.parse('｜^-^｜'), '^-^');
assert.equal(M.parse('a-^'), null);
assert.equal(M.parse('／'), null);
assert.equal(M.parse(''), null);
// 中間休止は語の中に置けない。
assert.ok(!M.fits(M.segments('zizinev'), M.parse('^-｜^')));
assert.ok(M.isQuery('-^'));
assert.ok(M.isQuery('＾'));
assert.ok(!M.isQuery('--'), '「^」を含まない入力は接辞の検索と区別できない');
assert.ok(!M.isQuery('-a'));

// 辞書全体での検索。
const entries = JSON.parse(fs.readFileSync('../dictionary.json', 'utf8')).entries;
const index = S.createIndex(entries.map((e) => ({ tables: [], protoForms: [], ...e })));
const found = (query, includeInflections = true) =>
  S.select(index, { query, mode: 'meter', includeInflections }).map((e) => e.head);
for (const head of ['zizinen', 'naroven', 'hümiz', 'šiješ', 'o zopu'])
  assert.ok(found('^-^').includes(head), head);
assert.ok(!found('^-^', false).includes('šiješ'), '見出しの šiješ は「-^」');
assert.ok(found('^-^', false).includes('zizinen'));
assert.deepEqual(found('^^').sort(), ['enžar', 'firint', 'gunta', 'guva', 'una']);
for (const head of ['u', 'as', 'le', 'de']) assert.ok(found('^').includes(head), head);
for (const head of ['firr', 'tonn']) {
  assert.ok(found('-').includes(head), head);
  assert.ok(!found('^').includes(head), head);
}
assert.ok(!found('^').some((head) => entries.find((e) => e.head === head).kind === '接辞'));
assert.equal(found('').length, entries.length, '空の入力では絞り込まない');
assert.deepEqual(found('abc'), [], '強弱の形でない入力には何も出さない');
const item = (head) => index.find((i) => i.entry.head === head);
assert.deepEqual(
  S.meterForms(item('gassen'), '-^').map((k) => k.text),
  [
    'gassen',
    'gessas',
    'gessev',
    'gesseč',
    'gesseg',
    'gessi',
    'gasseg',
    'gesses',
    'gassan',
    'gessad',
    // 詩形（短縮する前の語尾、詩形 6.4）も比べる。
    'gesse',
  ],
);
assert.ok(
  S.meterForms(item('šiješ'), '^-^').some((k) => k.text === 'šiješer' && k.label === '単数与格'),
);
assert.deepEqual(S.meterForms(item('šiješ'), '^-^', false), []);

// 韻律規則 9節と 4.1 の作例は、各語の登録形をそのまま並べて行の形になる。
const known = new Map();
for (const i of index)
  for (const k of i.meter.forms) {
    const list = known.get(k.text.toLowerCase()) || [];
    known.set(k.text.toLowerCase(), [...list, k.segments]);
  }
function lineFits(line, pattern) {
  let at = 0;
  for (const word of line.toLowerCase().match(/[\p{L}]+/gu)) {
    const candidates = known.get(word);
    assert.ok(candidates, word);
    const n = candidates[0].reduce((sum, s) => sum + s.levels.length, 0),
      part = pattern.slice(at, (at += n));
    if (!candidates.some((segments) => M.fits(segments, part))) return false;
  }
  return at === pattern.length;
}
for (const [line, pattern] of [
  ['Žif, en ben; nö fin u snätter.', '-^-^-^-^'],
  ['Miser tiš, de bonna strum.', '-^-^-^-'],
  ['Fit le hud de pes u fätter;', '-^-^-^-^'],
  ['snett le buq, de tonn ša hum.', '-^-^-^-'],
  ['U miqar vis hridev o žerfo mut tages,', '^-^^-^^-^^-^'],
  ['u gälper vis wulev jon fobon pfor lum;', '^-^^-^^-^^-'],
  ['En žuser glod, de goft as gass;', '^-^-^-^-'],
  ['as gludas lun: en dreb ša gess.', '^-^-^-^-'],
  ['Aralun le fos u miqar.', '-^-^-^-^'],
  ['Fettavena sib u fätter.', '-^-^-^-^'],
  ['U snätter u fätter de snettgidal teq.', '^-^^-^^-^^-'],
])
  assert.ok(lineFits(line, pattern), line);
assert.ok(!lineFits('Miser tiš, de bonna strum.', '^-^-^-^'), '強位置で始まる行は弱強格にならない');
console.log('meter tests passed');
