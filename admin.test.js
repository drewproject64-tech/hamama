'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const { makeBot } = require('./bot');
const { keyboard, menu, respond } = require('./games');

const admin = 12345678901;
const adminDigest = createHash('sha256').update(String(admin)).digest('hex');
const msg = (id, text) => ({ message: { from: { id }, chat: { type: 'private', id }, text } });
const click = (id, data, chatId = id, type = 'private') => ({
  callback_query: { id: 'query', from: { id }, data, message: { message_id: 19, chat: { type, id: chatId } } },
});

function client(options) {
  const handle = makeBot({ adminDigest, ...options });
  return async update => {
    const calls = [];
    await handle(update, async (method, body) => {
      calls.push({ method, ...body });
      return { message_id: 19 };
    });
    return calls;
  };
}

test('only the configured private user can access the panel and choose the shared start screen', async () => {
  const send = client();
  assert.deepEqual(await send(msg(27, '/admin')), []);
  assert.deepEqual(await send(msg(27, 'ניהול')), []);
  assert.deepEqual(await send(msg(admin, 'ניהול')), await send(msg(admin, '/admin')));
  const [panel] = await send(msg(admin, '/admin'));
  const buttons = panel.reply_markup.inline_keyboard.flat();
  assert.deepEqual(buttons.map(b => b.text), ['חזרה למשחקים', 'מעבר להודעת הפתיחה']);
  for (const bad of [click(27, 'mode:games'), click(27, 'mode:games', admin),
    click(admin, 'mode:games', 27), click(admin, 'mode:games', admin, 'group'),
    click(admin, 'mode:other'), click(admin, '__proto__')]) {
    const replies = await send(bad);
    assert.equal(replies.length, 1);
    assert.equal(replies[0].show_alert, true);
  }
  assert.equal((await send(msg(27, '/start')))[1].method, 'sendPhoto');
  const result = await send(click(admin, buttons[0].callback_data));
  assert.equal(result[0].method, 'answerCallbackQuery');
  assert.match(result[1].text, /הנוכחי: משחקים/);
  for (const id of [27, 28, admin]) {
    const [reply] = await send(msg(id, 'התחלה'));
    assert.equal(reply.text, menu);
    assert.deepEqual(reply.reply_markup, keyboard);
  }
  await send(click(admin, buttons[1].callback_data));
  const welcome = await send(msg(28, '/start'));
  assert.equal(welcome[0].reply_markup.remove_keyboard, true);
  assert.equal(welcome[1].method, 'sendPhoto');
});

test('only the admin gets an automatic panel after either screen, never after game answers', async () => {
  const send = client();
  const panels = calls => calls.filter(call =>
    call.reply_markup?.inline_keyboard?.flat().some(button => button.callback_data));
  const [manual] = await send(msg(admin, '/admin'));
  for (const mode of ['welcome', 'games']) {
    await send(click(admin, 'mode:' + mode));
    for (const command of ['/start', 'התחלה', '/start promo', '/games', '/welcome', 'משחקים', 'פתיחה']) {
      const own = await send(msg(admin, command));
      const other = await send(msg(27, command));
      assert.equal(panels(own).length, 1);
      assert.deepEqual(own.at(-1).reply_markup, manual.reply_markup);
      assert.equal(own.at(-1).chat_id, admin);
      assert.equal(own.at(-1).disable_notification, true);
      assert.equal(panels(other).length, 0);
      assert.deepEqual(own.slice(0, -1).map(c => c.method), other.map(c => c.method));
    }
    assert.equal(panels(await send(msg(admin, 'חשבון מהיר'))).length, 0);
    assert.equal(panels(await send(msg(admin, '12'))).length, 0);
  }
  const group = msg(admin, '/start');
  group.message.chat.type = 'group';
  assert.deepEqual(await send(group), []);
  const mismatch = msg(admin, '/start');
  mismatch.message.chat.id = 27;
  assert.equal(panels(await send(mismatch)).length, 0);
});

test('saved screen survives restarting, storage errors keep the previous choice', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'hamama-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const modeFile = join(dir, 'mode');
  await client({ modeFile })(click(admin, 'mode:games'));
  assert.equal((await client({ modeFile })(msg(9, '/start')))[0].text, menu);
  const send = client({ modeFile });
  rmSync(dir, { recursive: true, force: true });
  writeFileSync(dir, 'block directory creation');
  const [error] = await send(click(admin, 'mode:welcome'));
  assert.equal(error.show_alert, true);
  assert.equal((await send(msg(9, '/start')))[0].text, menu);
});

test('Hebrew shortcuts open both screens without changing the shared setting', async () => {
  const send = client();
  assert.equal((await send(msg(1, 'משחקים')))[0].text, menu);
  assert.equal((await send(msg(1, '/start')))[1].method, 'sendPhoto');
  await send(click(admin, 'mode:games'));
  assert.equal((await send(msg(1, 'פתיחה')))[1].method, 'sendPhoto');
  assert.equal((await send(msg(1, '/start')))[0].text, menu);
});

test('three Hebrew keyboard buttons start playable games, with per-chat progress and expiry', async () => {
  let time = 0;
  const send = client({ now: () => time });
  await send(click(admin, 'mode:games'));
  const labels = keyboard.keyboard.flat().map(button => button.text);
  assert.deepEqual(labels, ['ערבוב אותיות', 'חשבון מהיר', 'ניחוש המספר']);
  for (const [i, text] of labels.entries()) {
    const [reply] = await send(msg(i + 1, text));
    assert.ok(reply.text.startsWith(text));
    assert.doesNotMatch(reply.text, /[a-z]/i);
  }
  assert.match((await send(msg(1, 'לאנכון')))[0].text, /נשאר ניסיון/);
  assert.match((await send(msg(2, '0')))[0].text, /2\/3/);
  assert.match((await send(msg(3, '51')))[0].text, /לא נספר/);
  time = 31 * 60 * 1000;
  assert.equal((await send(msg(1, 'א')))[0].text, menu);
});

test('word puzzles preserve letters, reject invalid input and accept vowel marks', () => {
  for (let i = 0; i < 40; i++) {
    let result = respond(undefined, 'ערבוב אותיות');
    for (let n = 0; n < 3; n++) {
      const s = result.state;
      assert.notEqual(s.answer, s.prompt);
      assert.deepEqual([...s.answer].sort(), [...s.prompt].sort());
      assert.equal(respond(s, 'apple').state, s);
      const retry = respond(s, 'שגיאה');
      assert.equal(retry.state.tries, 1);
      assert.ok(retry.text.includes(s.clue));
      result = respond(retry.state, n === 1 ? 'שגיאה' : s.answer + 'ַ');
    }
    assert.match(result.text, /2\/3/);
    assert.equal(result.state, undefined);
  }
});

test('arithmetic keeps operand order and scores three answers', () => {
  let result = respond(undefined, 'חשבון מהיר');
  for (const op of ['+', '−', '×']) {
    const [a, symbol, b] = result.state.prompt.split(' ');
    assert.equal(symbol, op);
    assert.ok(result.text.includes('\u2066' + result.state.prompt + ' = ?\u2069'));
    assert.equal(respond(result.state, '9.6').state, result.state);
    const answer = { '+': +a + +b, '−': a - b, '×': a * b }[op];
    result = respond(result.state, String(answer));
  }
  assert.ok(!result.state);
  assert.match(result.text, /3\/3/);
});

test('all 50 targets are reachable in six guesses and a sixth miss ends the round', () => {
  for (let answer = 1; answer <= 50; answer++) {
    let s = { ...respond(undefined, 'ניחוש המספר').state, answer };
    for (let n = 0; n < 6; n++) {
      const result = respond(s, String(Math.floor((s.low + s.high) / 2)));
      s = result.state;
      if (!s) {
        assert.match(result.text, /מצאתם/);
        break;
      }
      assert.ok(s.low <= answer && s.high >= answer);
    }
    assert.ok(!s);
  }
  let state = { ...respond(undefined, '/guess').state, answer: 50 };
  for (let i = 1; i <= 5; i++) state = respond(state, String(i)).state;
  assert.match(respond(state, '6').text, /היה 50/);
});
