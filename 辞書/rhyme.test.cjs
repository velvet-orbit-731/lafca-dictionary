'use strict';
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const R = require('./rhyme.js'),
  K = require('./kana.js'),
  E = require('./editor-core.js'),
  S = require('./search.js');

const part = (form, entry, label) => R.key(form, entry, label)?.part;
const newCompound = (head, elements) => ({ head, stress: { type: '新しい複合語', elements } });

// 韻の部分は、最後の強勢の母音から語末まで（韻律規則案 6節）。
assert.equal(part('fätter'), 'ätter');
assert.equal(part('tonn'), 'onn');
assert.equal(part('firr'), 'irr');
assert.equal(part('Kalk'), 'alc', 'k は c と同じに比べる');
// 新しい複合語は後ろの要素の副強勢、古い複合語と人名は最初の音節の主強勢。
assert.equal(part('aralun', newCompound('aralun', ['ara', 'lun'])), 'un');
assert.equal(part('aralonen', newCompound('aralun', ['ara', 'lun'])), 'onen');
assert.equal(part('wulžaf', newCompound('wulžaf', ['wul', 'žaf'])), 'af');
assert.equal(part('foswašagidal', newCompound('foswašagidal', ['fos', 'waša', 'gidal'])), 'idal');
assert.equal(part('clohažcun', { stress: { type: '古い複合語' } }), 'ohažcun');
assert.equal(part('Jurehor', { stress: { type: '古い複合語' } }), 'urehor');
// 接頭辞 di-・uc- は数えない。
assert.equal(part('dijiht', {}, '過去分詞'), 'iht');
assert.equal(part('ucross', {}, '最上級'), 'oss');
assert.equal(part('dišelft', { stress: { type: '接頭辞', elements: ['di', 'šelft'] } }), 'elft');
assert.equal(part('distan'), 'istan', '接頭辞でない di は数える');

const k = (form, entry = {}) => R.key(form, entry);
// 完全韻と不完全韻。
assert.ok(R.rhymes(k('tonn'), k('conn'), 'full'));
assert.ok(!R.rhymes(k('fett'), k('šwet'), 'full'), '重子音と単子音は踏まない');
// 鼻音・流音の重子音は、語末と子音の前では単子音と同じ。母音の前では区別する。
assert.ok(R.rhymes(k('firr'), k('čir'), 'full'));
assert.ok(R.rhymes(k('firr'), k('der'), 'near'));
assert.ok(R.rhymes(k('tonn'), k('ton'), 'full'));
assert.ok(R.rhymes(k('fimm'), k('rim'), 'full'));
assert.ok(R.rhymes(k('fallt'), k('galt'), 'full'), '子音の前');
assert.ok(!R.rhymes(k('bonna'), k('lona'), 'full'), '母音の前では区別する');
assert.ok(!R.rhymes(k('fett'), k('šwet'), 'full'), '阻害音は語末でも区別する');
assert.ok(R.rhymes(k('gass'), k('gess'), 'near'), '同じ語の別の語形は相手にできる');
assert.ok(R.rhymes(k('nuq'), k('toq'), 'near'));
assert.ok(!R.rhymes(k('nuq'), k('toq'), 'full'));
assert.ok(!R.rhymes(k('tonn'), k('conn'), 'near'), '不完全韻は母音の違う組だけ');
assert.ok(!R.rhymes(k('teq'), k('toq'), 'near'), 'e と o は交替の組でない');
assert.ok(!R.rhymes(k('fätter'), k('fetter'), 'near'), '不完全韻は男性韻に限る');
assert.ok(!R.rhymes(k('manžen'), k('lonen'), 'full'), '語尾だけの一致は韻にならない');
assert.ok(!R.rhymes(k('tonn'), k('tonn'), 'full'), '同じ語形は相手にしない');
const aralun = k('aralun', newCompound('aralun', ['ara', 'lun']));
assert.ok(!R.rhymes(aralun, k('lun'), 'full'), '複合語とその後ろの要素は相手にしない');
assert.ok(R.rhymes(aralun, k('cun'), 'full'));
assert.ok(!R.rhymes(k('ucfirr', {}), k('firr'), 'full'));

// 強勢の型の検証。
assert.ok(R.validStress({ type: '古い複合語' }, 'bengalt'));
assert.ok(R.validStress({ type: '新しい複合語', elements: ['ara', 'lun'] }, 'aralun'));
assert.ok(R.validStress({ type: '接頭辞', elements: ['di', 'šelft'] }, 'dišelft'));
for (const [stress, head] of [
  [{ type: '新しい複合語', elements: ['ara', 'lon'] }, 'aralun'],
  [{ type: '新しい複合語', elements: ['aralun'] }, 'aralun'],
  [{ type: '新しい複合語', elements: ['st', 'aralun'] }, 'staralun'],
  [{ type: '古い複合語', elements: ['ben', 'galt'] }, 'bengalt'],
  [{ type: '接頭辞', elements: ['ša', 'helft'] }, 'šahelft'],
  [{ type: '派生語' }, 'aralun'],
  ['古い複合語', 'aralun'],
])
  assert.ok(!R.validStress(stress, head), JSON.stringify(stress));

// 正本：強勢の型はすべて正しく、編集画面の検証を通り、登録済みの読みと一致する。
const entries = JSON.parse(fs.readFileSync('../dictionary.json', 'utf8')).entries;
E.validateEntries(entries);
const typed = entries.filter((e) => e.stress);
assert.ok(typed.length > 150);
for (const e of typed) {
  assert.ok(R.validStress(e.stress, e.head), e.head);
  assert.equal(K.suggest(e, entries), e.kana, e.head);
}
assert.throws(
  () => E.validate({ ...entries.find((e) => e.head === 'aralun'), stress: { type: '古い' } }),
  /強勢の型/,
);

// 辞書全体での検索。
const index = S.createIndex(entries.map((e) => ({ tables: [], protoForms: [], ...e })));
const found = (query, mode, includeInflections = true) =>
  S.select(index, { query, mode, includeInflections }).map((e) => e.head);
assert.ok(found('firr', 'rhyme').includes('čir'));
assert.ok(found('firr', 'nearRhyme').includes('der'));
assert.ok(!found('firr', 'rhyme').includes('firr'));
assert.ok(found('tonn', 'rhyme').includes('conn'));
assert.ok(!found('lun', 'rhyme').includes('aralun'));
assert.ok(found('aralun', 'rhyme').includes('cun'));
assert.ok(found('gass', 'nearRhyme').includes('gassen'), 'gass と gess');
assert.ok(found('herš', 'nearRhyme').includes('haršen'));
assert.ok(!found('tonn', 'nearRhyme').includes('conn'));
// 無強勢の語（前置詞など）は相手にならない。
for (const head of found('pa', 'rhyme'))
  assert.ok(!['前置詞'].includes(entries.find((e) => e.head === head).pos), head);
console.log('rhyme tests passed');
