const test = require('node:test');
const assert = require('node:assert/strict');
const { handleUpdate, run } = require('./bot');

const start = { update_id: 100, message: { chat: { type: 'private', id: 42 }, text: '/start' } };
const url = 'https://t.me/hamama1283';

test('sends one picture with the Hebrew caption and one button for all three links', async () => {
  const calls = [];
  await handleUpdate(start, (...args) => calls.push(args), 'https://example.org/photo.png');
  assert.equal(calls.length, 1);
  const [[method, body]] = calls;
  assert.equal(method, 'sendPhoto');
  assert.equal(body.chat_id, 42);
  assert.equal(body.photo, 'https://example.org/photo.png');
  assert.ok(body.caption.startsWith('אם הגעתם לכאן'));
  assert.ok(body.caption.includes('5G מתנה בקנייה ראשונית'));
  assert.ok(body.caption.endsWith([url, url, url].join('\n\n')));
  assert.equal(body.reply_markup.inline_keyboard.flat().length, 1);
  assert.equal(body.reply_markup.inline_keyboard[0][0].url, url);
});

test('an unavailable image leaves the caption and button intact', async () => {
  const calls = [];
  await handleUpdate({ message: { ...start.message, text: '/start promo' } }, async (method, body) => {
    calls.push([method, body]);
    if (method === 'sendPhoto') throw Object.assign(new Error(), { code: 400 });
  });
  assert.deepEqual(calls.map(([method]) => method), ['sendPhoto', 'sendMessage']);
  assert.equal(calls[0][1].caption, calls[1][1].text);
  assert.deepEqual(calls[0][1].reply_markup, calls[1][1].reply_markup);
  assert.equal(calls[1][1].link_preview_options.is_disabled, true);
});

test('ignores group chats, unrelated commands and non-message updates', async () => {
  for (const update of [{}, { message: { ...start.message, text: '/starter' } },
    { message: { ...start.message, chat: { type: 'group' } } }]) {
    await handleUpdate(update, () => assert.fail('unexpected reply'));
  }
});

test('polling advances past a blocked user and delivers the next greeting', async t => {
  const oldToken = process.env.BOT_TOKEN;
  process.env.BOT_TOKEN = 'dummy';
  t.after(() => {
    if (oldToken === undefined) delete process.env.BOT_TOKEN;
    else process.env.BOT_TOKEN = oldToken;
  });
  const calls = [];
  await assert.rejects(run(async (method, body) => {
    calls.push([method, body.offset ?? body.chat_id]);
    if (method === 'getUpdates') {
      if (body.offset) throw Object.assign(new Error(), { code: 409 });
      return [start, { update_id: 101, message: { ...start.message, chat: { type: 'private', id: 43 } } }];
    }
    if (body.chat_id === 42) throw Object.assign(new Error(), { code: 403 });
  }), /another running worker/);
  assert.deepEqual(calls, [['getUpdates', 0], ['sendPhoto', 42], ['sendPhoto', 43], ['getUpdates', 102]]);
});
