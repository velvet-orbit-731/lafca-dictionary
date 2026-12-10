/* 任意の Playwright 環境で実行する、完成 HTML のブラウザー検証。 */
'use strict';
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.LAFCA_PLAYWRIGHT_MODULE || 'playwright');
const url = pathToFileURL(path.join(__dirname, '..', 'grammar', 'index.html')).href;

(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.LAFCA_CHROME_PATH ? { executablePath: process.env.LAFCA_CHROME_PATH } : {}),
  });
  try {
    const errors = [],
      network = [];
    const open = async (width, height) => {
      const page = await browser.newPage({ viewport: { width, height } });
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      page.on('request', (r) => {
        if (/^https?:/.test(r.url())) network.push(r.url());
      });
      await page.goto(url);
      return page;
    };
    const overflow = (page) =>
      page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

    // 広い画面：横の目次が現在の節を示し、その章だけを開く。
    const wide = await open(1280, 900);
    assert.equal(await wide.title(), 'ラフカ語文法書');
    assert.equal(await overflow(wide), 0);
    await wide.locator('.contents summary a', { hasText: '5. 動詞' }).click();
    await wide.waitForFunction(() => document.querySelector('.contents a.current')?.textContent === '5. 動詞');
    assert.equal(await wide.locator('.contents details[open]').count(), 1);
    await wide.locator('.contents a', { hasText: '5.11 目的語の格' }).click();
    await wide.waitForFunction(
      () => document.querySelector('.contents a.current')?.textContent === '5.11 目的語の格',
    );
    const top = await wide.evaluate(() => document.getElementById('511-目的語の格').getBoundingClientRect().top);
    assert.ok(top >= 40 && top < 120, `見出しが帯の下に見える位置に来る（${top}）`);

    // 本文の節番号から、その節へ移動できる。
    const target = await wide.locator('.book a.xref').first().getAttribute('href');
    await wide.locator('.book a.xref').first().click();
    assert.equal(decodeURIComponent(new URL(wide.url()).hash), decodeURIComponent(target));

    // 例文のラフカ文字表示。文字の表は、切り替えなくてもラフカ文字で出る。
    const family = (page, selector) =>
      page.locator(selector).first().evaluate((e) => getComputedStyle(e).fontFamily);
    await wide.evaluate(() => document.fonts.ready);
    assert.ok(await wide.evaluate(() => document.fonts.check("20px 'Lafca Geometric'", 'aŽä')));
    assert.match(await family(wide, '.glyph'), /Lafca Geometric/);
    assert.doesNotMatch(await family(wide, '.ex .lf'), /Lafca Geometric/);
    await wide.check('#lafca-script');
    assert.match(await family(wide, '.ex .lf'), /Lafca Geometric/);
    // 例文は太字のままで、太字の字形を使う。文字の表は標準の太さで出す。
    const weight = (selector) => wide.locator(selector).first().evaluate((e) => getComputedStyle(e).fontWeight);
    assert.equal(await weight('.ex .lf'), '700');
    assert.equal(await weight('.glyph'), '400');
    await wide.evaluate(() => document.fonts.ready);
    assert.deepEqual(
      await wide.evaluate(() => [...document.fonts].map((f) => [f.weight, f.status])),
      [
        ['400', 'loaded'],
        ['700', 'loaded'],
      ],
    );
    assert.doesNotMatch(await family(wide, '.ex-j'), /Lafca Geometric/);
    await wide.uncheck('#lafca-script');
    assert.doesNotMatch(await family(wide, '.ex .lf'), /Lafca Geometric/);

    // 狭い画面：横にはみ出さず、目次はボタンで開閉する。
    for (const width of [320, 390]) {
      const narrow = await open(width, 740);
      assert.equal(await overflow(narrow), 0, `幅${width}pxで横にはみ出さない`);
      assert.ok(!(await narrow.locator('#contents').isVisible()));
      await narrow.click('#contents-toggle');
      assert.ok(await narrow.locator('#contents').isVisible());
      assert.equal(await narrow.getAttribute('#contents-toggle', 'aria-expanded'), 'true');
      // 章を一度押すと章の中の目次が開き、節を押すと移動して目次を閉じる。
      await narrow.locator('.contents summary a', { hasText: '3. 名詞' }).click();
      assert.ok(await narrow.locator('#contents').isVisible());
      assert.equal(await narrow.locator('.contents details[open]').count(), 1);
      await narrow.locator('.contents a', { hasText: '3.3 格' }).click();
      assert.ok(!(await narrow.locator('#contents').isVisible()));
      assert.equal(decodeURIComponent(new URL(narrow.url()).hash), '#33-格');
      assert.equal(await overflow(narrow), 0);
      await narrow.close();
    }

    assert.deepEqual(errors, []);
    assert.deepEqual(network, [], '読み込み時に外部と通信しない');
    console.log('文法書の画面検査 完了');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
