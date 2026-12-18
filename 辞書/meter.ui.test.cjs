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
    const page = await (
        await browser.newContext({ viewport: { width: 1280, height: 1000 } })
      ).newPage(),
      errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(pathToFileURL(path.join(__dirname, 'ラフカ語辞書.html')).href);
    const heads = () => page.locator('.entry h2').allTextContents();
    const note = (head) =>
      page
        .locator('.entry', { has: page.locator('h2', { hasText: new RegExp('^' + head + '$') }) })
        .locator('.meter-forms')
        .textContent();
    const scopeDisabled = () =>
      page.locator('input[name=scope]').evaluateAll((list) => list.every((i) => i.disabled));
    const mode = () => page.locator('input[name=mode]:checked').getAttribute('value');

    // 強弱の形：対象の選択は使わず、形に合う語形を示す。
    await page.check('input[name=scope][value=trans]');
    await page.check('input[name=mode][value=meter]');
    assert.ok(await scopeDisabled());
    assert.ok(!(await page.locator('#useinfl').isDisabled()));
    assert.equal(await page.getAttribute('#query', 'placeholder'), '強弱の形を入力（例：-^、^-^）');
    await page.fill('#query', '^-^');
    assert.ok((await heads()).includes('atruden'));
    assert.match(await note('avena'), /^強弱の形に合う語形：avena、ävinas（複数主格）/);
    // Ärik は語形（Äricen など）だけが形に合う。変化形を探さなければ出ない。
    assert.equal(
      await note('Ärik'),
      '強弱の形に合う語形：Äricen（単数属格）、Äricer（単数与格）、Äricu（単数奪格）、Äricel（単数再帰格）',
    );
    await page.uncheck('#useinfl');
    assert.ok(!(await heads()).includes('Ärik'));
    assert.equal(await note('avena'), '強弱の形に合う語形：avena');
    await page.check('#useinfl');
    // 弱位置だけの形には、前置詞などの無強勢の語が入る。
    await page.fill('#query', '^^');
    assert.deepEqual((await heads()).sort(), ['enžar', 'firint', 'gunta', 'guva', 'una']);
    // 全角の記号と長音記号も使える。
    await page.fill('#query', 'ー＾');
    assert.ok((await heads()).includes('ara'));
    // 形でない入力には、入れ方を示す。
    await page.fill('#query', 'abc');
    assert.equal(await page.locator('.entry').count(), 0);
    assert.match(await page.locator('.empty').textContent(), /「-」（強位置）と「\^」（弱位置）/);
    // ほかの方式に戻すと、対象の選択と入力欄の案内が戻る。
    await page.check('input[name=mode][value=partial]');
    await page.fill('#query', '');
    assert.ok(!(await scopeDisabled()));
    assert.equal(await page.getAttribute('#query', 'placeholder'), '単語・訳語を入力');
    assert.equal(await page.locator('.meter-forms').count(), 0);
    // 「^」を含む形を入れると、方式が「強弱の形」に切り替わる。「-」だけでは切り替えない。
    await page.fill('#query', '-');
    assert.equal(await mode(), 'partial');
    await page.fill('#query', '-^');
    assert.equal(await mode(), 'meter');
    assert.ok((await heads()).includes('ara'));
    assert.deepEqual(errors, []);
    console.log('meter UI tests passed');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
