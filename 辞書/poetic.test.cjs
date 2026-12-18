'use strict';
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const P = require('./poetic.js'),
  S = require('./search.js'),
  Terms = require('./terms.js');

// 画面と同じデータで確かめる（生成した辞書のページに埋め込まれたもの）。語源欄や備考は画面のデータにない。
const data = JSON.parse(fs.readFileSync('../dictionary.json', 'utf8'));
const entries = JSON.parse(
  fs.readFileSync('ラフカ語辞書.html', 'utf8').match(/const DATA = (.*?);<\/script>/s)[1],
).entries;
assert.ok(!('etymology' in entries[0]) && !('note' in entries[0]));
const byHead = Object.fromEntries(entries.map((e) => [e.head, e]));
const byId = new Map(entries.map((e) => [e.id, e]));
const related = (id) => byId.get(id);
const forms = (head) => P.forms(byHead[head], related);
const values = (head, kind) =>
  forms(head)
    .filter((f) => !kind || f.kind === kind)
    .map((f) => f.value);
const has = (head, value, kind) => assert.ok(values(head, kind).includes(value), head + ' → ' + value);
const lacks = (head, value) => assert.ok(!values(head).includes(value), head + ' に ' + value + ' はない');

// 2.2 母音の省略。同じ語の別の語形と同じになるもの（gessi → gess'）は作らない。
has('bonna', "bonn'", '母音の省略');
has('ma', "m'", '母音の省略');
lacks('gassen', "gess'");
lacks('rossa', "ross'");
assert.deepEqual(values('si'), [], '代名詞の母音は落とさない');
// 2.3 語頭音消失、3 語末音消失。
assert.deepEqual(values('as', '語頭音消失'), ["'s", "'n", "'t", "'r"]);
for (const [from, to] of [['gunta', 'gunt'], ['guva', 'guv'], ['una', 'un']]) has(from, to, '語末音消失');
assert.deepEqual(values('enžar', '語末音消失'), []);
// 4 語中音消失と 6.3 語幹の母音を保つ形。語尾のない形だけを元にする。
has('gohel', "gohl'", '語中音消失');
has('gohel', 'gohelen', '語幹の母音を保つ形');
has('gohel', 'göheler', '語幹の母音を保つ形');
has('pipren', "pipr'", '語中音消失');
has('pipren', 'piperas', '語幹の母音を保つ形');
has('žiber', 'žiberes', '語幹の母音を保つ形');
lacks('ihen', 'ihasi');
// 5 合音と 6.1 分音。強勢は元の母音にとどまる。
has('ihen', 'djiht', '合音');
has('šiješen', 'šješas', '合音');
has('šwet', 'šuwet', '分音');
has('šwet', 'šuwäter', '分音');
assert.deepEqual(forms('šwet').find((f) => f.value === 'šuwet').levels, [0, 2]);
assert.ok(!values('foswašagidal').some((v) => v.includes('suwa')), '複合語の境目では分けない');
// 6.2 緩衝母音を挟む形。音節が増えないもの（pipren）は作らない。
for (const [head, value] of [
  ['žifen', 'dižifet'],
  ['bannen', 'dibennet'],
  ['hlenden', 'dihlindet'],
  ['žoden', 'dižudet'],
  ['ihen', 'dijihet'],
  ['žifen', 'žifesi'],
  ['hlenden', 'hlindesi'],
  ['gassen', 'gessesi'],
  ['jürta', 'jürdeta'],
  ['jürta', 'jürdetan'],
  ['ganta', 'ganeta'],
])
  has(head, value, '緩衝母音を挟む形');
lacks('pipren', 'dipipret');
lacks('pipren', 'pipresi');
// 接尾辞 -ta：e の前では元の語の語幹に戻る（jod-、brüg-、ross-）。どの格の形にも e が入る。
for (const [head, value] of [
  ['jotta', 'jodeta'],
  ['brücta', 'brügeta'],
  ['brücta', 'brügetan'],
  ['rosta', 'rosseta'],
  ['luqta', 'luqeta'],
  ['hlohta', 'hloheta'],
  ['ganta', 'ganetar'],
])
  has(head, value, '緩衝母音を挟む形');
// 元の語が母音で終わるもの、接尾辞 -ta によらないものには作らない。
for (const head of ['pesclota', 'šwešäta', 'erta', 'fatta', 'hranta', 'geta'])
  assert.deepEqual(values(head, '緩衝母音を挟む形'), [], head);
// 関連語を引けないと元の語が分からないので、この詩形は作らない。
assert.ok(!P.forms(byHead['jürta']).some((f) => f.value === 'jürdeta'));
// 語源欄が「…＋ -ta」の名詞には、接辞 -ta との関連（派生）が登録されている。
const suffix = data.entries.find((e) => e.head === '-ta');
for (const e of data.entries)
  if (e.pos === '名詞' && /[+＋]\s*-ta(?![\p{L}])/u.test(data.metadata?.[e.id]?.etymology || ''))
    assert.ok(
      e.relations.some((r) => r.title === '派生' && r.id === suffix.id),
      e.head + ' に接辞 -ta との関連がない',
    );
// 6.4 短縮する前の語尾。
for (const value of ['gesseče', 'gesse', 'gessevi', 'gessegi', 'gessade']) has('gassen', value, '短縮する前の語尾');
for (const [head, value] of [['hor', 'hore'], ['com', 'come'], ['conn', 'conne'], ['soq', 'soge'], ['vij', 'vije']])
  has(head, value, '短縮する前の語尾');
has('Wolhor', 'Wolhore', '短縮する前の語尾');
// 6.5 縮約していない語尾。len・jen と中性の複数主格には作らない。
for (const value of ['täjas', 'täječ', 'täjev', 'täjit']) has('tän', value, '縮約していない語尾');
has('napan', 'napawas', '縮約していない語尾');
has('fen', 'fejas', '縮約していない語尾');
has('bajen', 'bawas', '縮約していない語尾');
for (const value of ['jurejen', 'jureju', 'jurejes']) has('jure', value, '縮約していない語尾');
has('tino', 'tinowen', '縮約していない語尾');
has('cori', 'corijen', '縮約していない語尾');
assert.ok(!values('cori').includes('corijes'));
assert.deepEqual(values('len', '縮約していない語尾'), []);
assert.deepEqual(values('jen', '縮約していない語尾'), []);
assert.deepEqual(values('bonna', '縮約していない語尾'), []);
// 行末に置けるのは語形の詩形だけ。
for (const e of entries)
  for (const f of P.forms(e, related)) {
    assert.equal(f.lineFinal, !P.KINDS[Object.keys(P.KINDS).find((k) => P.KINDS[k].name === f.kind)].adjust);
    assert.equal(f.levels.length, [...f.value].filter((c) => 'aäeioöuü'.includes(c.toLowerCase())).length, f.value);
  }

// 検索：語形の検索（変化形も探す）、強弱の形、韻に詩形が入る。
const index = S.createIndex(entries);
const found = (query, options = {}) => S.select(index, { query, ...options }).map((e) => e.head);
assert.ok(found('gesse', { mode: 'exact' }).includes('gassen'));
assert.ok(!found('gesse', { mode: 'exact', includeInflections: false }).includes('gassen'));
assert.ok(found("bonn'", { mode: 'exact' }).includes('bonna'));
assert.ok(found('jürdeta', { mode: 'exact' }).includes('jürta'));
const item = (head) => index.find((i) => i.entry.head === head);
assert.ok(item('šwet').meter.forms.some((k) => k.text === 'šuwet'));
assert.ok(S.meterForms(item('šwet'), '^-').some((k) => k.text === 'šuwet'));
assert.ok(item('haršen').rhymes.forms.some((k) => k.text === 'herše'), '語形の詩形は韻に使う');
assert.ok(!item('šwet').rhymes.forms.some((k) => k.text === 'šuwet'), '音の調整は韻に使わない');

// 用語集：検索と、出典の節が規則の文書にあること。
assert.deepEqual(
  Terms.find('弱強弱四歩格').map((t) => t.term)[0],
  '弱強弱四歩格',
);
assert.equal(Terms.find('elision')[0].term, '母音の省略');
assert.equal(Terms.find('Synaloepha')[0].term, '母音の融合');
assert.deepEqual(Terms.find('aralun'), [], 'ラフカ語の語は用語に当てない');
const docs = {
  韻律規則: fs.readFileSync(path.join('..', 'ラフカ定型詩_韻律規則.md'), 'utf8'),
  詩形: fs.readFileSync(path.join('..', 'ラフカ定型詩_詩形.md'), 'utf8'),
};
const seen = new Set();
for (const t of Terms.terms) {
  assert.ok(!seen.has(t.term), '用語の重複：' + t.term);
  seen.add(t.term);
  const [doc, sections] = t.source.split(' ');
  assert.ok(docs[doc], t.term);
  for (const section of sections.split('・')) {
    const number = section.replace(/節$/, '');
    const heading = number.includes('.') ? '### ' + number + ' ' : '## ' + number + '. ';
    assert.ok(docs[doc].includes('\n' + heading), t.term + '：' + doc + ' ' + section);
  }
}
// 文法の二つの文書に韻文の章と節がある。
assert.ok(fs.readFileSync('../ラフカ語文法.md', 'utf8').includes('\n## 10. 韻文\n'));
assert.ok(fs.readFileSync('../文法書/ラフカ語文法書.md', 'utf8').includes('\n### 10.5 韻文\n'));
console.log('poetic tests passed');
