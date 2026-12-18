'use strict';
const assert = require('node:assert/strict'),
  path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.LAFCA_PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.LAFCA_CHROME_PATH ? { executablePath: process.env.LAFCA_CHROME_PATH } : {}),
  });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 1000 } })).newPage(),
      errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(pathToFileURL(path.join(__dirname, 'ラフカ語辞書.html')).href);
    const heads = () => page.locator('.entry h2').allTextContents();
    const card = (head) =>
      page.locator('.entry', { has: page.locator('h2', { hasText: new RegExp('^' + head + '$') }) });

    // 見出し語の横に、置ける強弱の形を示す。
    await page.check('input[name=mode][value=exact]');
    await page.fill('#query', 'haršen');
    assert.equal(await card('haršen').locator('.entry-head .shape').textContent(), '強弱 -^');
    await page.fill('#query', 'aralun');
    assert.equal(await card('aralun').locator('.shape').textContent(), '強弱 -^-／-^^');
    // 語形表の下に詩形の表を示す。
    await page.fill('#query', 'haršen');
    await card('haršen').locator('.conjbtn').click();
    const poetic = card('haršen').locator('table.poetic');
    assert.ok(await poetic.isVisible());
    const row = poetic.locator('tr', { hasText: 'herševi' });
    assert.match(await row.textContent(), /現在1複数/);
    assert.match(await row.textContent(), /← heršev/);
    assert.match(await row.textContent(), /\^-\^/);
    assert.match(await row.textContent(), /短縮する前の語尾（6\.4）/);
    assert.match(await row.textContent(), /行末にも置ける/);
    // 語形表のない前置詞は、「詩形」のボタンで詩形だけを示す。
    await page.fill('#query', 'gunta');
    assert.equal(await card('gunta').locator('.conjbtn').textContent(), '詩形');
    await card('gunta').locator('.conjbtn').click();
    assert.match(await card('gunta').locator('table.poetic').textContent(), /gunt.*語末音消失/);
    // 詩形でも引ける（変化形も探す）。
    await page.fill('#query', 'gesse');
    assert.deepEqual(await heads(), ['gassen']);
    await page.uncheck('#useinfl');
    assert.deepEqual(await heads(), []);
    await page.check('#useinfl');
    // 接尾辞 -ta の詩形（jürd ＋ -ta → jürdeta）も、画面のデータだけで引ける。
    await page.fill('#query', 'jürdetan');
    assert.deepEqual(await heads(), ['jürta']);
    await card('jürta').locator('.conjbtn').click();
    assert.match(
      await card('jürta').locator('table.poetic tr', { hasText: '単数属格' }).textContent(),
      /単数属格.*← jürtan.*\^-\^.*緩衝母音を挟む形（6\.2）/,
    );
    await page.check('input[name=mode][value=partial]');
    await page.fill('#query', 'jürd');
    assert.deepEqual((await heads()).sort(), ['jürd', 'jürta']);
    await page.check('input[name=mode][value=exact]');
    // 韻律の用語は、結果の上に解説を出す。
    await page.check('input[name=mode][value=partial]');
    await page.fill('#query', '弱強弱四歩格');
    assert.equal(await page.locator('.term h3').first().textContent(), '弱強弱四歩格amphibrachic tetrameter');
    assert.equal(await page.locator('.empty').count(), 0, '用語があれば「該当なし」を出さない');
    await page.fill('#query', 'diaeresis');
    assert.match(await page.locator('.term').first().textContent(), /分音.*šwet → šuwet/);
    // 韻と強弱の形の方式では用語を出さない。
    await page.check('input[name=mode][value=rhyme]');
    assert.equal(await page.locator('.term').count(), 0);
    assert.deepEqual(errors, []);
    console.log('poetic UI tests passed');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
