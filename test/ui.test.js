// 実行: node test/ui.test.js （Playwrightが必要）
const { chromium } = require('playwright'), A = require('node:assert/strict'), path = require('path'), fs = require('fs'), os = require('os');
const shots = process.env.SHOTS;
(async () => {
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 375, height: 740 }, deviceScaleFactor: 2, hasTouch: true, timezoneId: 'America/Los_Angeles', locale: 'ja-JP' });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  p.setDefaultTimeout(5000);
  const day = d => p.clock.setFixedTime(new Date(d + 'T08:00:00+09:00')); // 端末の時間帯（ロサンゼルス）では前日
  const go = t => p.tap('#tab-' + t), data = () => p.evaluate(() => JSON.parse(localStorage.getItem('nichiyohin:data')));
  const card = n => p.locator('.card', { hasText: n }), num = n => card(n).locator('.tile b').innerText();
  const row = n => p.locator('.row', { hasText: n }), shot = async n => shots && p.screenshot({ path: path.join(shots, n + '.png') });
  const ok = m => console.log('✔ ' + m), submit = () => p.tap('#sheet .foot .main');
  await day('2026-03-10'); await p.goto('file://' + path.join(__dirname, '../index.html'));
  await shot('0-empty');
  const add = async (n, store, qty, days, date) => { await p.tap('[data-act=new]'); await p.fill('#f-name', n); await p.fill('#f-store', store); await p.fill('#f-qty', '' + qty); await p.fill('#f-days', '' + days); if (date) await p.fill('#f-date', date); await submit(); };
  await add('洗剤', '薬局', 1, 30, '2026-02-13'); await add('米', 'スーパー', 1, 40, '2026-03-01'); await add('<img src=x onerror=alert(1)>', '薬局', 2, 20, '2026-02-10');
  A.equal(await num('洗剤'), '5'); A.match(await card('洗剤').innerText(), /そろそろ/); A.equal(await num('米'), '31'); A.match(await card('米').innerText(), /余裕あり/);
  A.match(await card('<img').innerText(), /予定より[\s\S]*8[\s\S]*日超過[\s\S]*切れそう/); A.match(await p.locator('.card').first().innerText(), /<img/);
  ok('登録・残り日数・並び順・状態表示（HTMLも文字として表示）');
  await card('米').locator('[data-act=want]').tap(); await go('list');
  A.deepEqual(await p.locator('#view h2').allInnerTexts().then(a => a.map(s => s.split('\n')[0])), ['スーパー', '薬局']); A.equal(await p.locator('.row').count(), 3);
  ok('自動追加と「なくなりそう」、店ごとの表示');
  await p.tap('[data-act=extra]'); await p.fill('#x-name', '電池'); await submit();
  await row('洗剤').locator('.qty').tap(); await p.tap('[data-for="l-qty"][data-d="1"]'); await p.fill('#l-price', '640'); await submit();
  for (const n of ['洗剤', '電池']) await row(n).locator('.chk').tap();
  await shot('1-list'); await p.tap('[data-act=complete]');
  A.equal(await row('洗剤').count(), 0); A.equal(await row('電池').count(), 0); A.equal(await p.locator('.row').count(), 2);
  await go('stock'); A.equal(await num('洗剤'), '60'); A.match(await card('洗剤').innerText(), /3月10日に2個・640円/); A.equal(await num('米'), '31');
  ok('購入完了が在庫に反映（2個・640円・残り60日）、単発は消え、未チェックは残る');
  await p.reload(); await p.tap('#undo'); A.equal(await num('洗剤'), '5'); await go('list'); A.equal(await p.locator('[aria-checked=true]').count(), 2); A.equal(await p.locator('.row').count(), 4);
  ok('再読み込み後でも購入完了を取り消せる（チェックも戻る）');
  await go('stock'); await card('洗剤').locator('[data-act=buy]').tap(); await p.tap('#toast [data-act=editlast]'); await p.fill('#b-qty', '1'); await submit();
  A.equal(await num('洗剤'), '30'); await card('洗剤').locator('[data-act=buy]').tap(); A.ok(await p.locator('#sheet').evaluate(d => d.open)); await p.tap('[data-act=close]');
  A.equal((await data()).items.find(i => i.name === '洗剤').history.length, 2);
  ok('「買った」でリセット、二度押しでは二重記録しない');
  await day('2026-03-31'); await p.reload(); await card('洗剤').locator('[data-act=buy]').tap();
  A.match(await card('洗剤').innerText(), /約23日（自動計算）/); A.equal(await num('洗剤'), '23'); // (25+21)/2
  await card('洗剤').locator('.top').tap(); A.ok(await p.isDisabled('#f-days')); A.equal(await p.inputValue('#f-days'), '23');
  await p.check('#f-fixed'); await p.fill('#f-days', '50'); await shot('2-edit'); await submit(); A.equal(await num('洗剤'), '50'); A.match(await card('洗剤').innerText(), /固定/);
  await card('洗剤').locator('.top').tap(); await p.uncheck('#f-fixed'); await submit(); A.equal(await num('洗剤'), '23');
  ok('3回目の記録で自動更新、固定と解除');
  await card('洗剤').locator('.top').tap(); await p.locator('.hist button').first().tap(); await submit(); A.match(await card('洗剤').innerText(), /3月10日に1個/); A.match(await card('洗剤').innerText(), /初期値/); await p.tap('#undo');
  ok('購入記録を1件消せる');
  await p.tap('#settings'); await p.fill('#s-auto', '25'); await submit(); A.match(await card('洗剤').innerText(), /そろそろ/); await p.tap('#undo'); A.match(await card('洗剤').innerText(), /余裕あり/);
  ok('自動追加の日数変更');
  await p.tap('#settings'); const [dl] = await Promise.all([p.waitForEvent('download'), p.tap('[data-act=export]')]); const f = path.join(os.tmpdir(), `nichi-${process.pid}.json`); await dl.saveAs(f); const before = await data();
  await p.tap('[data-act=close]'); await card('米').locator('.top').tap(); await p.tap('[data-act=delete]'); A.equal(await card('米').count(), 0);
  await p.tap('#settings'); await p.fill('#im-text', 'こわれたデータ'); await p.tap('[data-act=paste]'); A.match(await p.innerText('#err'), /JSON/);
  await p.setInputFiles('#im-file', f); await p.getByText('入れ替える', { exact: true }).tap(); await card('米').waitFor(); A.deepEqual(await data(), before); fs.unlinkSync(f);
  ok('JSONの書き出し・読み込み、不正データの拒否');
  // 楽天セール（2026-04-06。洗剤は在庫切れ4/13・期限4/10）
  const jc = n => p.locator('[data-judge]', { hasText: n }), ec = n => p.locator('[data-event]', { hasText: n });
  await p.evaluate(() => { localStorage.clear(); }); await p.clock.setFixedTime(new Date('2026-04-06T12:00:00+09:00')); await p.reload();
  await add('洗剤', '', 1, 30, '2026-03-14'); await add('米', '', 1, 10, '2026-04-01'); await go('sale');
  A.match(await jc('洗剤').innerText(), /4月10日まで待つ[\s\S]*確定[\s\S]*5と0のつく日/); A.match(await jc('米').innerText(), /今買う/);
  A.match(await jc('洗剤').locator('a').getAttribute('href'), /^https:\/\/search\.rakuten\.co\.jp\/search\/mall\/%E6%B4%97%E5%89%A4\/$/);
  await p.tap('[data-act=event]'); await p.fill('#e-start', '2026-04-09T20:00'); await p.fill('#e-end', '2026-04-09T10:00'); await submit(); A.match(await p.innerText('#err'), /終了/);
  await p.fill('#e-end', '2026-04-11T01:59'); await p.fill('#e-memo', '上限7000'); await p.fill('#e-url', 'javascript:alert(1)'); await submit(); A.match(await p.innerText('#err'), /https/);
  await p.fill('#e-url', 'https://event.rakuten.co.jp/x'); await submit(); A.match(await ec('マラソン').innerText(), /予想[\s\S]*4月9日\(木\) 20:00 〜 4月11日\(土\) 1:59[\s\S]*上限7000/); await shot('6-cal');
  await p.tap('#seg-judge'); A.match(await jc('洗剤').innerText(), /4月10日まで待つ（予想）[\s\S]*お買い物マラソン ＋ 5と0のつく日[\s\S]*確定しているのは 4月10日[\s\S]*未エントリー/);
  ok('買い時の判定、セール登録、「予想」の明示、検索リンク');
  await p.tap('#seg-cal'); await ec('マラソン').locator('[data-act=enter]').tap(); await ec('4月10日').locator('[data-act=enter]').tap(); await p.reload(); await go('sale'); A.equal(await p.locator('.warn').count(), 0);
  await jc('洗剤').locator('[data-act=listedit]').tap(); await p.fill('#l-shop', '楽天の店'); await p.fill('#l-price', '1000'); await p.fill('#l-ship', '200'); await p.fill('#l-points', '100');
  A.match(await p.innerText('#l-calc'), /実質 1,100円/); await shot('7-price'); await submit(); await shot('8-judge');
  await p.tap('#seg-shops'); A.match(await p.innerText('[data-kai]'), /1,000円以上のショップ 1件[\s\S]*楽天の店/); A.doesNotMatch(await p.innerText('[data-kai]'), /米/); await shot('9-shops');
  await go('list'); await p.tap('#actions [data-act=extra]'); await p.fill('#x-name', '電池'); await p.check('#x-rakuten'); await p.fill('#x-shop', '電池の店'); await p.fill('#x-qty', '2'); await p.fill('#l-price', '999');
  A.match(await p.innerText('#l-calc'), /実質 499.5円/); await submit(); await go('sale'); A.match(await p.innerText('[data-kai]'), /ショップ 1件[\s\S]*電池の店[\s\S]*1,000円未満/); await p.tap('#undo');
  await p.clock.setFixedTime(new Date('2026-04-10T09:00:00+09:00')); await p.reload(); await card('洗剤').locator('[data-act=buy]').tap(); await go('sale'); A.match(await p.innerText('#summary'), /開催中：お買い物マラソン（予想）/);
  await p.tap('#seg-shops'); A.match(await p.innerText('[data-kai]'), /1件[\s\S]*うち購入済み 1件/); await p.tap('#seg-judge'); await jc('洗剤').locator('[data-act=listedit]').tap(); await p.fill('#l-price', '900'); A.match(await p.innerText('#l-calc'), /200円安い・過去最安/); await p.tap('[data-act=close]');
  ok('エントリー済みの保存、実質単価の比較、買い回りの集計（購入後も維持）');
  // 空の状態からサンプルを入れ、狭い画面で横はみ出しとボタンの大きさを確認
  await p.evaluate(() => localStorage.clear()); await p.setViewportSize({ width: 320, height: 640 }); await p.reload(); await p.tap('[data-act=sample]');
  for (const t of ['list', 'sale', 'stock']) { await go(t); A.deepEqual(await p.evaluate(() => [document.documentElement.scrollWidth > innerWidth, document.getElementById('main').scrollWidth > innerWidth, [...document.querySelectorAll('button')].filter(b => b.offsetHeight && b.offsetHeight < 44 && !b.closest('#toast')).length]), [false, false, 0]); }
  await p.setViewportSize({ width: 375, height: 740 }); await shot('3-stock'); await p.emulateMedia({ colorScheme: 'dark' }); await shot('4-dark'); await go('list'); await shot('5-darklist');
  ok('320px幅で横はみ出しなし、ボタンは44px以上');
  A.deepEqual(errs, []); ok('ブラウザのエラーなし'); await br.close();
})().catch(e => { console.error(e); process.exit(1); });
