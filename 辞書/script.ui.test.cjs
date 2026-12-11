'use strict';
const path = require('node:path');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.LAFCA_PLAYWRIGHT_MODULE || 'playwright');
const data = require('./data.json');
const KEY = 'lafca-dictionary:script:v1';
const url = pathToFileURL(path.join(__dirname, 'ラフカ語辞書.html')).href;
// 語形表・関連語・祖語型がそろった項目で、対象と対象外の両方を確かめる。
const entry = data.entries.find((e) => e.tables.length && e.relations.length && e.protoForms.length);
const adjective = data.entries.find((e) => e.pos === '形容詞' && e.tables.length >= 3);
// 語義に構文（行頭の半角括弧）がある項目。
const solden = data.entries.find((e) => e.head === 'solden');
const construct = solden.meaning.split('\n').find((line) => line.startsWith('('));
const LAFCA = /^["']?Lafca Geometric/;
(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.LAFCA_CHROME_PATH
      ? {
          executablePath: process.env.LAFCA_CHROME_PATH,
        }
      : {}),
  });
  try {
    const page = await browser.newPage({
        viewport: {
          width: 1440,
          height: 1050,
        },
      }),
      errors = [],
      network = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) network.push(r.url());
    });
    const toggle = page.getByLabel('ラフカ文字で表示', {
      exact: true,
    });
    const family = (selector) =>
      page.locator(selector).first().evaluate((el) => getComputedStyle(el).fontFamily);
    const isLafca = async (selector) => LAFCA.test(await family(selector));
    const enabled = () => page.evaluate(() => document.body.classList.contains('lafca-script'));
    const stored = () => page.evaluate((key) => localStorage.getItem(key), KEY);
    const box = (selector) =>
      page.locator(selector).first().evaluate((el) => {
        const r = el.getBoundingClientRect();
        return {
          width: r.width,
          height: r.height,
        };
      });
    const open = async (e) => {
      await page.goto(url + '#word=' + e.id);
      // 切り替えは、スクロールしても付いてくる検索パネルの中にある。検索フォームのリセットには含まれない。
      assert.equal(
        await toggle.evaluate((el) => Boolean(el.closest('.searchbar .panel')) && el.form?.id !== 'search-form'),
        true,
      );
      // 検索パネルが追従する幅（狭い画面では追従しない設計）では、いちばん下までスクロールしても見えている。
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      assert.equal(
        await toggle.evaluate((el) => {
          if (getComputedStyle(el.closest('.searchbar')).position !== 'sticky') return true;
          const r = el.getBoundingClientRect();
          return r.top >= 0 && r.bottom <= innerHeight;
        }),
        true,
      );
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.locator('#entry-' + e.id).waitFor();
    };
    const targets = ['.entry h2', '.cell-value', '.relation'];
    const others = ['.sense-meaning', '.etym', '.forms th', '.forms h3', '.tag', '#query', '#count'];

    // 既定はラテン文字。何も保存しない。
    await open(entry);
    assert.equal(await toggle.count(), 1);
    assert.equal(await toggle.getAttribute('id'), 'lafca-script');
    assert.ok(!(await toggle.isChecked()));
    assert.ok(!(await enabled()));
    for (const selector of targets) assert.ok(!(await isLafca(selector)), selector);
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    const headWeight = () => page.locator('.entry h2').first().evaluate((el) => getComputedStyle(el).fontWeight);
    assert.equal(await headWeight(), '700');
    const latin = {
      head: await box('.entry h2'),
      row: await box('.forms tbody tr'),
      card: await box('.entry'),
    };

    // チェックを入れると、語形だけがラフカ文字のフォントになる。
    await toggle.check();
    assert.ok(await enabled());
    assert.equal(await stored(), 'lafca');
    for (const selector of targets) assert.ok(await isLafca(selector), selector);
    for (const selector of others) assert.ok(!(await isLafca(selector)), selector);
    // font-family の指定だけでなく、埋め込んだフォントが実際に読み込まれて字形が替わる。
    await page.evaluate(() => document.fonts.ready);
    assert.deepEqual(
      await page.evaluate(() =>
        [...document.fonts].map((f) => [f.family.replace(/["']/g, ''), f.weight, f.status]),
      ),
      [['Lafca Geometric', '400', 'loaded']],
    );
    // ラフカ文字の見出し語は太字にしない。標準の字形を機械的に太らせることもしない。
    assert.equal(await headWeight(), '400');
    assert.notEqual((await box('.entry h2')).width, latin.head.width);
    // 行と項目の高さは変えない。
    assert.equal((await box('.entry h2')).height, latin.head.height);
    assert.equal((await box('.forms tbody tr')).height, latin.row.height);
    assert.equal((await box('.entry')).height, latin.card.height);
    assert.equal(await page.locator('.entry h2').textContent(), entry.head);

    // 外すと戻り、保存した値も消える。
    await toggle.uncheck();
    assert.ok(!(await enabled()));
    for (const selector of targets) assert.ok(!(await isLafca(selector)), selector);
    assert.deepEqual(await box('.entry h2'), latin.head);
    assert.equal(await page.evaluate(() => localStorage.length), 0);

    // 語義の構文では、ラフカ語の部分だけがラフカ文字になる。日本語と括弧はそのままで、文字列も変わらない。
    await open(solden);
    const sense = page.locator('.sense-meaning', {
      hasText: 'žallen',
    });
    const parts = sense.locator('.lafca');
    const partFamilies = () =>
      parts.evaluateAll((els) => els.map((el) => getComputedStyle(el).fontFamily));
    const senseFamily = () => sense.evaluate((el) => getComputedStyle(el).fontFamily);
    assert.equal(await sense.textContent(), construct);
    assert.deepEqual(await parts.allTextContents(), ['žallen', 'Per', 'solden', 'P']);
    assert.ok((await partFamilies()).every((name) => !LAFCA.test(name)));
    const latinSense = await senseFamily(),
      latinCard = await box('.entry'),
      latinText = await page.locator('.entry').textContent();
    await toggle.check();
    assert.ok((await partFamilies()).every((name) => LAFCA.test(name)));
    assert.equal(await senseFamily(), latinSense);
    assert.equal(await sense.textContent(), construct);
    assert.equal(await page.locator('.entry').textContent(), latinText);
    // 祖語型はラフカ文字にしない。
    assert.ok((await page.locator('.etym').textContent()).includes('*'));
    assert.equal(await page.locator('.etym .lafca').count(), 0);
    assert.ok(!(await isLafca('.etym')));
    assert.deepEqual(await box('.entry'), latinCard);
    await toggle.uncheck();
    assert.ok((await partFamilies()).every((name) => !LAFCA.test(name)));
    await open(entry);

    // 再読み込み・リセット・関連語への移動でも状態を保つ。検索条件と詳細表示は変えない。
    await toggle.check();
    assert.equal(await page.locator('.entry').count(), 1);
    assert.equal(await page.evaluate(() => location.hash), '#word=' + entry.id);
    await page.reload();
    await page.locator('#entry-' + entry.id).waitFor();
    assert.ok(await toggle.isChecked());
    assert.ok(await enabled());
    assert.ok(await isLafca('.entry h2'));
    await page.locator('.relation').first().click();
    assert.ok(await toggle.isChecked());
    assert.ok(await isLafca('.entry h2'));
    await page.click('#reset');
    assert.equal(await page.locator('.entry').count(), 24);
    assert.ok(await toggle.isChecked());
    assert.ok(await enabled());
    assert.ok(await isLafca('.entry h2'));
    // 入力欄はラテン文字のまま検索できる。
    await page.fill('#query', entry.head);
    assert.ok((await page.locator('.entry h2').allTextContents()).includes(entry.head));
    assert.ok(!(await isLafca('#query')));

    // 狭い画面でも語形表が横にはみ出さない。
    await page.click('#reset');
    for (const width of [390, 320]) {
      await page.setViewportSize({
        width,
        height: 844,
      });
      await open(adjective);
      assert.ok(await isLafca('.cell-value'));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width);
      assert.ok(
        await page.evaluate(() =>
          [...document.querySelectorAll('.table-wrap')].every((w) => w.scrollWidth <= w.clientWidth),
        ),
        width,
      );
    }
    await toggle.uncheck();
    assert.equal(await page.evaluate(() => localStorage.length), 0);

    // localStorage が使えない環境でも、表示の切り替えはできる。
    const blocked = await browser.newPage();
    blocked.on('pageerror', (e) => errors.push(e.message));
    await blocked.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('denied', 'SecurityError');
        },
      });
    });
    await blocked.goto(url);
    assert.ok(
      await blocked.evaluate(() => {
        try {
          localStorage.length;
          return false;
        } catch {
          return true;
        }
      }),
    );
    assert.equal(await blocked.locator('.entry').count(), 24);
    await blocked.check('#lafca-script');
    assert.ok(await blocked.evaluate(() => document.body.classList.contains('lafca-script')));
    await blocked.uncheck('#lafca-script');
    assert.ok(!(await blocked.evaluate(() => document.body.classList.contains('lafca-script'))));
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
    console.log('Script toggle UI checks passed');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
