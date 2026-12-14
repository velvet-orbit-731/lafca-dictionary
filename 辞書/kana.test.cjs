'use strict';
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const K = require('./kana.js'),
  E = require('./editor-core.js');

const split = (head, options) =>
  K.syllables(head, options)
    .syllables.map((s) => s.onset.join('') + s.vowel + s.coda.join(''))
    .join('.');
const compound = (head, elements, main, secondary) =>
  K.reading(head, { elements, keepBoundary: true, stress: { main, secondary } });

// 作者が示した例（ラフカ語カタカナ転写規則 2節）。
assert.equal(K.reading('giltžih', { stress: { main: 0 } }), 'ギルトツィヒ');
assert.equal(compound('wulžaf', ['wul', 'žaf'], 0, 1), 'ウルツァフ');
assert.equal(compound('aralun', ['ara', 'lun'], 0, 2), 'アーラルン');
assert.equal(compound('fettavena', ['fett', 'avena'], 0, 2), 'フェッタヴェーナ');
assert.equal(compound('aralonen', ['ara', 'lonen'], 0, 2), 'アーラローネン');
assert.equal(compound('wulžafen', ['wul', 'žafen'], 0, 1), 'ウルツァーフェン');
assert.equal(compound('snettgidal', ['snett', 'gidal'], 0, 1), 'スネットギーダル');
assert.equal(compound('emlašeliva', ['emla', 'šeliva'], 0, 3), 'エムラシェリーヴァ');

// 音節の切り方。音節の初めに立てる並びは後ろの音節に入る。
assert.equal(split('bagra'), 'ba.gra');
assert.equal(split('emla'), 'em.la');
assert.equal(split('rosta'), 'ro.sta');
assert.equal(split('sprengen'), 'spren.gen');
assert.equal(split('swapfreq'), 'swa.pfreq');
assert.equal(split('fettavena'), 'fet.ta.ve.na');
assert.equal(split('Nahäm'), 'na.häm');
// 新しい複合語は、子音どうしが接する要素の境界で切る。pf も境界をまたがない。
assert.equal(split('foswašagidal', { elements: ['fos', 'waša', 'gidal'], keepBoundary: true }), 'fos.wa.ša.gi.dal');
assert.equal(split('foswašagidal'), 'fo.swa.ša.gi.dal');
assert.equal(split('japfož', { elements: ['jap', 'fož'], keepBoundary: true }), 'jap.fož');
assert.throws(() => K.syllables('aralun', { elements: ['ara', 'lon'] }), /構成要素/);

// 強勢のある開音節だけを長音にする。
assert.equal(K.reading('bagra'), 'バーグラ');
assert.equal(K.reading('emla'), 'エムラ');
assert.equal(K.reading('žusaren'), 'ツサーレン');
assert.equal(K.reading('pra'), 'プラー');
assert.equal(K.reading('fett'), 'フェット');
assert.equal(K.reading('Nahäm', { stress: { main: 0 } }), 'ナーヘム');
assert.equal(K.reading('Wolhor', { stress: { main: 0 } }), 'ウォルホル');
assert.equal(K.reading('le', { stress: 'none' }), 'レ');

// 音とカナの対応。
assert.equal(K.reading('tonn'), 'トン');
assert.equal(K.reading('Tonnarda', { stress: { main: 0 } }), 'トンナルダ');
assert.equal(K.reading('firr'), 'フィル');
assert.equal(K.reading('ross'), 'ロッス');
assert.equal(K.reading('penk'), 'ペンク');
assert.equal(K.reading('fit'), 'フィット');
assert.equal(K.reading('žih'), 'ツィヒ');
assert.equal(K.reading('sah'), 'サハ');
assert.equal(K.reading('hlen'), 'フレン');
assert.equal(K.reading('hämp'), 'ヘンプ');
assert.equal(K.reading('deqa'), 'デーガ');
assert.equal(K.reading('Jörgina'), 'イェルギーナ');
assert.equal(K.reading('šwet'), 'シュウェット');
assert.equal(K.reading('müq'), 'ミュグ');
assert.equal(K.reading('st'), 'スト');
assert.equal(K.reading('-ela', { stress: 'none' }), 'エラ');

// 規則どおりの読み。前置詞と、無強勢の小辞・接続詞は長音にしない。
const entry = (head, pos, kind = '単語') => ({ head, pos, kind });
assert.equal(K.suggest(entry('lona', '名詞')), 'ローナ');
assert.equal(K.suggest(entry('una', '前置詞')), 'ウナ');
assert.equal(K.suggest(entry('ša', '小辞')), 'シャ');
assert.equal(K.suggest(entry('he', '間投詞')), 'ヘー');
assert.equal(K.suggest(entry('ma', '接続詞')), 'マ');
assert.equal(K.suggest(entry('de', '接続詞')), 'デー');
assert.equal(K.suggest(entry('-ta', '', '接辞')), 'タ');
assert.equal(
  K.suggest(entry('o zopu', '副詞', '慣用句'), [entry('o', '前置詞'), entry('zopu', '名詞')]),
  'オ・ゾープ',
);
assert.throws(() => K.reading('x'), /カタカナにできない/);

assert.ok(K.valid('アーラルン') && K.valid('エルト・ユーギル'));
assert.ok(!K.valid('') && !K.valid('べギット') && !K.valid('アーラルン ') && !K.valid('・ア'));

// 正本の読みは形式が正しく、読みを持つ項目も編集画面の検証を通る。
const entries = JSON.parse(fs.readFileSync('../dictionary.json', 'utf8')).entries;
for (const e of entries) if (Object.hasOwn(e, 'kana')) assert.ok(K.valid(e.kana), e.head);
E.validateEntries(entries);
const bad = { ...entries.find((e) => e.head === 'aralun'), kana: 'ありゃ' };
assert.throws(() => E.validate(bad), /カタカナ/);
console.log('kana tests passed');
