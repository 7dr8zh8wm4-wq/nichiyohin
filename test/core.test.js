// 実行: node --test test/core.test.js
const { test } = require('node:test'), A = require('node:assert/strict'), fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const Core = new Function(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';return Core')();
const S = { autoDays: 5, urgentDays: 2 };
const mk = (o, ...h) => Core.makeItem({ name: 'x', days: 30, ...o, history: h.map(([date, qty = 1]) => ({ date, qty })) });

test('残り日数: 当日・経過・0日・超過', () => {
  const it = mk({}, ['2026-01-01']);
  A.equal(Core.remaining(it, '2026-01-01'), 30);
  A.equal(Core.remaining(it, '2026-01-11'), 20);
  A.equal(Core.remaining(it, '2026-01-31'), 0);
  A.equal(Core.remaining(it, '2026-02-03'), -3);
  A.equal(Core.remaining(mk({}), '2026-01-01'), null);
});
test('残り日数: 月末・うるう年・年またぎ', () => {
  A.equal(Core.remaining(mk({ days: 10 }, ['2028-02-25']), '2028-03-01'), 5);
  A.equal(Core.remaining(mk({ days: 10 }, ['2027-02-25']), '2027-03-01'), 6);
  A.equal(Core.remaining(mk({ days: 10 }, ['2026-12-28']), '2027-01-02'), 5);
});
test('いつもと違う数を買うと比例する', () => {
  A.equal(Core.remaining(mk({ qty: 1 }, ['2026-01-01', 2]), '2026-01-01'), 60);
  A.equal(Core.remaining(mk({ qty: 2 }, ['2026-01-01', 1]), '2026-01-01'), 15);
});
test('状態の境界', () => {
  const it = mk({ days: 10 }, ['2026-01-01']), at = d => Core.status(it, d, S);
  A.deepEqual(['2026-01-05', '2026-01-06', '2026-01-08', '2026-01-09', '2026-01-20'].map(at), ['ok', 'soon', 'soon', 'low', 'low']);
  A.equal(Core.status(mk({}), '2026-01-01', S), 'none');
});
test('自動更新: 2回では初期値、3回で平均間隔', () => {
  A.equal(Core.daysOf(mk({}, ['2026-01-01'], ['2026-01-21'])), 30);
  A.equal(Core.daysOf(mk({}, ['2026-01-01'], ['2026-01-21'], ['2026-02-14'])), 22); // (20+24)/2
});
test('自動更新: 購入数を考慮', () => {
  const it = mk({ qty: 1 }, ['2026-01-01', 2], ['2026-01-21', 1], ['2026-01-31', 3]); // 30日で3個
  A.equal(Core.daysOf(it), 10); A.equal(Core.remaining(it, '2026-01-31'), 30);
  it.qty = 2; A.equal(Core.daysOf(it), 20);
});
test('自動更新: 直近5間隔だけを使う', () => {
  const d = [0, 100, 110, 120, 130, 140, 150].map(n => [Core.addDays('2026-01-01', n)]);
  A.equal(Core.daysOf(mk({}, ...d)), 10);
});
test('固定すると自動更新しない', () => A.equal(Core.daysOf(mk({ fixed: true }, ['2026-01-01'], ['2026-01-11'], ['2026-01-21'])), 30));
test('「買った」で残り日数がリセットされリストから消える', () => {
  const it = mk({ days: 10 }, ['2026-01-01']);
  A.ok(Core.onList(it, '2026-01-06', S)); A.ok(!Core.onList(it, '2026-01-05', S));
  Core.buy(it, { date: '2026-01-08', qty: 1, price: 200 });
  A.equal(Core.remaining(it, '2026-01-08'), 10); A.ok(!Core.onList(it, '2026-01-08', S)); A.equal(it.price, 200);
  Core.buy(it, { date: '2026-01-08', qty: 1 });
  A.equal(it.history.length, 2); A.equal(Core.last(it).qty, 2); A.equal(it.price, 200);
});
test('リストから外すと次に買うまで自動追加しない', () => {
  const it = mk({ days: 10 }, ['2026-01-01']);
  Core.unlist(it, '2026-01-08', S); A.ok(!Core.onList(it, '2026-01-09', S));
  Core.buy(it, { date: '2026-01-10', qty: 1 }); A.ok(Core.onList(it, '2026-01-16', S));
  const b = mk({ days: 10 }, ['2026-01-01']); Core.want(b); Core.unlist(b, '2026-01-02', S);
  A.ok(Core.onList(b, '2026-01-06', S), '余裕があるときに外しても自動追加は生きている');
});
test('自動追加の日数を変えられる', () => A.ok(Core.onList(mk({ days: 10 }, ['2026-01-01']), '2026-01-01', { autoDays: 10, urgentDays: 2 })));
test('購入完了: チェックした品だけ反映', () => {
  const st = Core.emptyState(), t = '2026-01-10';
  const a = mk({ name: 'a', store: '店1', qty: 1, days: 10 }, ['2026-01-01']), b = mk({ name: 'b', store: '店2', days: 10 }, ['2026-01-01']);
  Object.assign(a, { checked: true, listQty: 3, listPrice: 500 });
  st.items = [a, b]; st.extras = [Core.makeExtra({ name: 'e1', checked: true }), Core.makeExtra({ name: 'e2' })];
  A.deepEqual(Core.shoppingList(st, t).map(g => [g.store, g.rows.length]), [['店1', 1], ['店2', 1], ['', 2]]);
  A.deepEqual(Core.complete(st, t), { items: 1, extras: 1 });
  A.equal(Core.last(a).date, t); A.equal(Core.last(a).qty, 3); A.equal(Core.last(a).price, 500); A.equal(Core.remaining(a, t), 30); A.equal(a.listQty, null);
  A.equal(Core.last(b).date, '2026-01-01'); A.deepEqual(st.extras.map(x => x.name), ['e2']); A.equal(st.items.length, 2);
  A.deepEqual(Core.shoppingList(st, t).flatMap(g => g.rows.map(r => r.name)), ['b', 'e2']);
});
test('並び順: 残り日数が少ない順、記録なしは最後', () => {
  const st = Core.emptyState(); st.items = [mk({ name: 'n' }), mk({ name: 'l', days: 50 }, ['2026-01-01']), mk({ name: 's', days: 3 }, ['2026-01-01'])];
  A.deepEqual(Core.sortedItems(st, '2026-01-02').map(i => i.name), ['s', 'l', 'n']);
});
test('書き出し→読み込みで元に戻る／不正データは拒否', () => {
  const st = Core.emptyState(); st.settings.autoDays = 7; st.items = [mk({ memo: '"<b>' }, ['2026-01-01', 2])]; st.extras = [Core.makeExtra({ name: 'e' })];
  A.deepEqual(Core.parse(Core.serialize(st)).state, st);
  for (const bad of ['', 'x', 'null', '{}', '[]']) A.throws(() => Core.parse(bad));
  const r = Core.parse('{"items":[{"name":"ok","qty":-5,"history":[{"date":"2026-02-30"},null]},{},null]}');
  A.equal(r.dropped, 2); A.equal(r.state.items[0].qty, 1); A.equal(r.state.items[0].history.length, 0);
});

/* ---------- 楽天セール ---------- */
// days日もつ品を date に買った状態を作る。在庫切れ = date + days、期限 = その3日前
const M = '2026-01-01', ev = (start, end, o = {}) => Core.makeEvent({ kind: 'marathon', start, end, confirmed: true, ...o });
const due = (deadline, events = [], o = {}) => { const st = Core.emptyState(); st.events = events; st.items = [mk({ name: 'd', ...o, days: 100, fixed: true }, [Core.addDays(deadline, -97)])]; return st; };
const J = (st, now) => Core.judge(st, st.items[0], now), T = d => d + 'T12:00';
const pick = (st, now) => { const j = J(st, now); return [j.type, j.best?.date ?? null]; };

test('日本時間: 端末の時間帯に関係なく15:00 UTCで日付が変わる', () => {
  A.equal(Core.toNow(new Date('2026-01-31T14:59:59Z')), '2026-01-31T23:59'); A.equal(Core.toNow(new Date('2026-01-31T15:00:00Z')), '2026-02-01T00:00');
  A.equal(Core.toDate(new Date('2026-12-31T15:00:00Z')), '2027-01-01');
  A.match(Core.serialize(Core.emptyState(), new Date('2026-01-31T15:00:00Z')), /2026-02-01T00:00\+09:00/);
});
test('5と0のつく日: 31日は含まず、2月は25日まで', () => {
  A.deepEqual(Core.fiveDays('2026-01-01', '2026-01-31').map(d => +d.slice(8)), [5, 10, 15, 20, 25, 30]);
  A.deepEqual(Core.fiveDays('2026-02-20', '2026-03-05'), ['2026-02-20', '2026-02-25', '2026-03-05']);
  A.deepEqual(Core.fiveDays('2028-02-26', '2028-03-04'), []);
});
test('購入期限は在庫切れ予測日の3日前（変更可、月またぎ）', () => {
  const st = Core.emptyState(), it = mk({ days: 30 }, ['2026-02-01']); // 3/3に切れる
  let j = Core.judge(st, it, T('2026-02-10')); A.equal(j.out, '2026-03-03'); A.equal(j.deadline, '2026-02-28');
  st.settings.leadDays = 0; A.equal(Core.judge(st, it, T('2026-02-10')).deadline, '2026-03-03');
});
test('月末: 期限内に5と0の日があるか', () => {
  A.deepEqual(pick(due('2026-01-31'), T('2026-01-29')), ['wait', '2026-01-30']);
  A.deepEqual(pick(due('2026-01-31'), T('2026-01-31')), ['now', null]);
  A.deepEqual(pick(due('2026-02-04'), T('2026-01-31')), ['now', null]);
  A.deepEqual(pick(due('2026-02-05'), T('2026-01-31')), ['wait', '2026-02-05']);
  A.deepEqual(pick(due('2026-03-04'), T('2026-02-26')), ['now', null]);
  A.deepEqual(pick(due('2028-03-05'), T('2028-02-29')), ['wait', '2028-03-05']);
  A.deepEqual(pick(due('2027-01-04'), T('2026-12-31')), ['now', null]);
  A.deepEqual(pick(due('2027-01-05'), T('2026-12-31')), ['wait', '2027-01-05']);
});
test('期限の当日・翌日', () => {
  A.deepEqual(pick(due('2026-01-10'), T('2026-01-09')), ['wait', '2026-01-10']);
  A.deepEqual(pick(due('2026-01-10'), '2026-01-10T23:59'), ['today', '2026-01-10']);
  A.deepEqual(pick(due('2026-01-09'), T('2026-01-10')), ['now', null]); A.equal(J(due('2026-01-09'), T('2026-01-10')).late, true);
  A.deepEqual(pick(due('2026-01-09'), T('2026-01-09')), ['now', null]);
  A.equal(Core.judge(Core.emptyState(), mk({}), T(M)).type, 'none');
});
test('セール開始の境界: 期限当日に始まれば待つ、翌日なら今買う', () => {
  const e = ev('2026-01-08T20:00', '2026-01-09T23:59');
  A.deepEqual(pick(due('2026-01-08', [e]), T('2026-01-07')), ['wait', '2026-01-08']);
  A.deepEqual(pick(due('2026-01-07', [e]), T('2026-01-06')), ['now', null]);
  A.equal(J(due('2026-01-08', [e]), '2026-01-08T19:59').type, 'wait'); A.equal(J(due('2026-01-08', [e]), '2026-01-08T20:00').type, 'today');
});
test('セール終了の境界: 終了時刻の分まで有効', () => {
  const e = ev('2026-01-06T20:00', '2026-01-09T01:59'), st = due('2026-01-09', [e]);
  A.deepEqual(pick(st, '2026-01-09T01:59'), ['today', '2026-01-09']); A.deepEqual(pick(st, '2026-01-09T02:00'), ['now', null]);
  A.ok(Core.isOpen(e, '2026-01-09T01:59')); A.ok(!Core.isOpen(e, '2026-01-09T02:00')); A.ok(!Core.isOpen(e, '2026-01-06T19:59'));
  const z = ev('2026-01-06T20:00', '2026-01-09T00:00'); A.equal(Core.slot(z, '2026-01-09'), null); A.ok(Core.slot(z, '2026-01-08'));
});
test('月末をまたぐセール', () => {
  const e = ev('2026-01-31T20:00', '2026-02-03T01:59');
  A.deepEqual(pick(due('2026-02-04', [e]), T('2026-01-31')), ['wait', '2026-02-02']); // 丸1日買える日のうち期限に近い日
  A.deepEqual(pick(due('2026-01-31', [e]), T('2026-01-31')), ['wait', '2026-01-31']);
});
test('優先順位: 重なる日 > マラソン > 5と0の日、同順位なら確定', () => {
  const st = due('2026-01-28', [ev('2026-01-09T20:00', '2026-01-12T01:59'), ev('2026-01-21T20:00', '2026-01-24T01:59')]);
  A.deepEqual(pick(st, T(M)), ['wait', '2026-01-10']);
  A.deepEqual(pick(st, T('2026-01-13')), ['wait', '2026-01-23']);
  A.deepEqual(pick(st, T('2026-01-24')), ['wait', '2026-01-25']);
  const c = due('2026-01-28', [ev('2026-01-10T00:00', '2026-01-10T23:59'), ev('2026-01-20T00:00', '2026-01-20T23:59', { confirmed: false })]);
  A.deepEqual(pick(c, T(M)), ['wait', '2026-01-10']);
});
test('予想しかない重なりは予想と分かり、確定の代わりの日も返す', () => {
  const j = J(due('2026-01-28', [ev('2026-01-19T20:00', '2026-01-21T01:59', { confirmed: false })]), T(M));
  A.equal(j.best.date, '2026-01-20'); A.equal(j.best.confirmed, false); A.equal(j.sure.date, '2026-01-25'); A.equal(j.sure.confirmed, true);
});
test('重なりは時刻も見る: 10日1:59までなら10日は1:59まで', () => {
  const j = J(due('2026-01-10', [ev('2026-01-08T20:00', '2026-01-10T01:59')]), '2026-01-10T02:00'); // 終了後は通常の10日
  A.equal(j.type, 'today'); A.equal(j.best.event, null);
});
test('実質単価: 送料を足しポイントを引いて数で割る', () => {
  const it = mk({ qty: 2 }); it.history = Core.tidy([{ date: '2026-01-01', qty: 1, price: 600, points: 50 }, { date: '2026-02-01', qty: 2, price: 1000 }]);
  Object.assign(it, { listPrice: 900, listShip: 200, listPoints: 140 });
  A.deepEqual(Core.compare(it), { now: 480, last: 500, avg: 525, min: 500 });
  Core.buyPlanned(it, '2026-03-01T10:00'); A.equal(Core.last(it).price, 1100); A.equal(Core.compare(it).last, 480); A.equal(it.listPrice, null);
});
test('買い回り: 1,000円の境界・送料除外・同じ店は合算・不要な品は含めない', () => {
  const e = ev('2026-01-07T20:00', '2026-01-09T01:59'), now = T('2026-01-08'), st = Core.emptyState(); st.events = [e];
  const add = (name, shop, listPrice, o = {}) => { const it = mk({ name, shop, listPrice, days: 10, fixed: true, ...o }, [o.date || '2026-01-01']); st.items.push(it); return it; }; // 期限1/8
  add('a', '店A', 1000); add('b', '店B', 999, { listShip: 500 }); add('c1', '店C', 600); add('c2', ' 店Ｃ', 400);
  add('余裕', '店D', 5000, { days: 300, date: '2026-01-06', fixed: true, rakuten: false }); add('未定', '', 3000); add('価格なし', '店E', null);
  let k = Core.kaimawari(st, e, now);
  A.equal(k.count, 2); A.deepEqual(k.shops.map(s => [s.shop, s.total, s.ok]), [['店A', 1000, true], ['店C', 1000, true], ['店B', 999, false], ['店E', 0, false]]);
  A.deepEqual(k.noShop.map(r => r.name), ['未定']);
  // 購入後も数えつづける。単発の品も同じ
  st.items[0].checked = true; st.extras = [Core.makeExtra({ name: '電池', rakuten: true, shop: '店F', listPrice: 1200, listShip: 300, checked: true })];
  Core.complete(st, now); k = Core.kaimawari(st, e, now); A.equal(k.count, 3); A.equal(k.done, 2); A.equal(k.shops.find(s => s.shop === '店F').bought, 1200);
  A.equal(Core.kaimawari(st, ev('2026-01-20T20:00', '2026-01-21T20:00'), now).done, 0);
});
test('買い回り: 期間外の購入と、ほかの日に買う品は数えない', () => {
  const e = ev('2026-01-07T20:00', '2026-01-09T01:59'), st = Core.emptyState(); st.events = [e];
  const it = mk({ shop: '店A' }); st.items = [it];
  for (const [at, n] of [['2026-01-07T19:59', 0], ['2026-01-07T20:00', 1], ['2026-01-09T01:59', 1], ['2026-01-09T02:00', 0]]) {
    it.history = Core.tidy([{ date: at.slice(0, 10), at, qty: 1, price: 1000, shop: '店A' }]); A.equal(Core.kaimawari(st, e, '2026-01-09T10:00').done, n, at);
  }
  const far = Core.emptyState(); far.events = [e]; far.items = [mk({ shop: '店B', listPrice: 2000, days: 8, fixed: true }, ['2026-01-02'])]; // 期限1/7だが開始前の今は「待つ」、期限切れなら対象外
  A.equal(Core.kaimawari(far, e, T('2026-01-06')).count, 1); far.items[0].days = 7; A.equal(Core.kaimawari(far, e, T('2026-01-06')).count, 0);
});
test('旧データの読み込みとURL・セールの検査', () => {
  const r = Core.parse('{"version":1,"settings":{"autoDays":7},"items":[{"name":"旧","history":[{"date":"2026-01-01","qty":1,"price":300}]}],"extras":[]}').state;
  A.equal(r.settings.leadDays, 3); A.equal(r.items[0].rakuten, true); A.deepEqual(r.events, []); A.equal(r.items[0].history[0].price, 300);
  for (const u of ['javascript:alert(1)', 'data:text/html,x', 'abc']) A.equal(Core.webUrl(u), '');
  A.equal(ev('2026-01-02T00:00', '2026-01-01T00:00'), null); A.equal(ev('2026-02-30T00:00', '2026-03-01T00:00'), null);
  const st = due('2026-01-08', [ev('2026-01-07T20:00', '2026-01-09T01:59', { memo: 'm', url: 'https://example.com/' })]); st.fives['2026-01-05'] = { entered: true };
  A.deepEqual(Core.parse(Core.serialize(st)).state, st);
  A.equal(Core.searchUrl('洗剤 50%/A'), 'https://search.rakuten.co.jp/search/mall/%E6%B4%97%E5%89%A4%2050%25%2FA/');
});
