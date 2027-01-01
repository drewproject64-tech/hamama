const test = require('node:test');
const assert = require('node:assert/strict');
const { handleUpdate, run, syncProfile } = require('./bot');

const start = { update_id: 100, message: { chat: { type: 'private', id: 42 }, text: '/start' } };
const url = 'https://t.me/hamama1283';

test('sends one picture with the Hebrew caption and one button for all three links', async () => {
  const calls = [];
  await handleUpdate(start, (...args) => {
    calls.push(args);
    return { message_id: 321 };
  }, 'https://example.org/photo.png');
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[0], ['sendMessage', {
    chat_id: 42, text: '👋', disable_notification: true, reply_markup: { remove_keyboard: true },
  }]);
  assert.deepEqual(calls[2], ['deleteMessage', { chat_id: 42, message_id: 321 }]);
  const [method, body] = calls[1];
  assert.equal(method, 'sendPhoto');
  assert.equal(body.chat_id, 42);
  assert.equal(body.photo, 'https://example.org/photo.png');
  assert.ok(body.caption.startsWith('אם הגעתם לכאן'));
  assert.ok(body.caption.includes('5G מתנה בקנייה ראשונית'));
  assert.ok(body.caption.includes([url, url, url].join('\n\n')));
  assert.equal(body.reply_markup.inline_keyboard.flat().length, 1);
  assert.equal(body.reply_markup.inline_keyboard[0][0].url, url);
});

test('an unavailable image leaves the caption and button intact', async () => {
  const calls = [];
  await handleUpdate({ message: { ...start.message, text: '/start promo' } }, async (method, body) => {
    calls.push([method, body]);
    if (method === 'sendPhoto') throw Object.assign(new Error(), { code: 400 });
    return { message_id: 44 };
  });
  assert.deepEqual(calls.map(([method]) => method), ['sendMessage', 'sendPhoto', 'sendMessage', 'deleteMessage']);
  assert.equal(calls[1][1].caption, calls[2][1].text);
  assert.deepEqual(calls[1][1].reply_markup, calls[2][1].reply_markup);
  assert.equal(calls[2][1].link_preview_options.is_disabled, true);
});

test('ignores group chats, unrelated commands and non-message updates', async () => {
  for (const update of [{}, { message: { ...start.message, text: '/starter' } },
    { message: { ...start.message, chat: { type: 'group' } } }]) {
    await handleUpdate(update, () => assert.fail('unexpected reply'));
  }
});

test('default Hebrew game profile is updated once without touching localized fields or the name', async () => {
  const profile = { short_description: '', description: '' };
  const calls = [];
  async function api(method, body) {
    calls.push([method, body]);
    if (method.startsWith('get')) return { ...profile };
    Object.assign(profile, body);
    return true;
  }
  await syncProfile(api);
  await syncProfile(api);
  assert.deepEqual(calls.filter(([method]) => method.startsWith('set')), [
    ['setMyShortDescription', { short_description: profile.short_description }],
    ['setMyDescription', { description: profile.description }],
  ]);
  assert.ok(calls.every(([, body]) => !('language_code' in body)));
  assert.ok(profile.short_description.length <= 120 && profile.description.length <= 512);
  for (const field of Object.values(profile)) {
    for (const game of Object.values(require('./games').games)) assert.ok(field.includes(game));
    assert.ok(field.includes('״משחקים״'));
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
    if (method === 'getMyShortDescription' || method === 'getMyDescription') {
      calls.push([method]);
      throw Object.assign(new Error(), { code: 429 });
    }
    if (method === 'setMyCommands') {
      calls.push([method, body.commands.every(item => /^[א-ת ]+$/.test(item.description) && item.command !== 'admin')]);
      return true;
    }
    if (method === 'getUpdates' && !body.allowed_updates.includes('callback_query')) {
      throw Object.assign(new Error(), { code: 409 });
    }
    calls.push([method, body.offset ?? body.chat_id]);
    if (method === 'getUpdates') {
      if (body.offset) throw Object.assign(new Error(), { code: 409 });
      return [start, { update_id: 101, message: { ...start.message, chat: { type: 'private', id: 43 } } }];
    }
    if (body.chat_id === 42) throw Object.assign(new Error(), { code: 403 });
    return { message_id: 1000 };
  }), /another running worker/);
  assert.deepEqual(calls, [['getMyShortDescription'], ['getMyDescription'], ['setMyCommands', true], ['getUpdates', 0], ['sendMessage', 42], ['sendMessage', 43], ['sendPhoto', 43], ['deleteMessage', 43], ['getUpdates', 102]]);
});

test('uploads the bundled JPEG with caption and contact button in the same request', async t => {
  const oldToken = process.env.BOT_TOKEN;
  process.env.BOT_TOKEN = 'dummy';
  t.after(() => {
    if (oldToken === undefined) delete process.env.BOT_TOKEN;
    else process.env.BOT_TOKEN = oldToken;
  });
  const calls = [];
  t.mock.method(global, 'fetch', async (endpoint, options) => {
    calls.push([endpoint.split('/').pop(), options.body]);
    return Response.json({ ok: true, result: { message_id: calls.length } });
  });
  const bytes = require('node:fs').readFileSync(require('node:path').join(__dirname, 'welcome.jpg'));
  await handleUpdate(start, undefined, new Blob([bytes], { type: 'image/jpeg' }));
  assert.deepEqual(calls.map(([name]) => name), ['sendMessage', 'sendPhoto', 'deleteMessage']);
  const form = calls[1][1];
  assert.equal(form.get('chat_id'), '42');
  assert.equal(form.get('photo').type, 'image/jpeg');
  assert.deepEqual(Buffer.from(await form.get('photo').arrayBuffer()), bytes);
  assert.ok(form.get('caption').startsWith('אם הגעתם לכאן'));
  assert.equal(JSON.parse(form.get('reply_markup')).inline_keyboard[0][0].url, url);
  assert.equal(JSON.parse(calls[2][1]).message_id, 1);
});

test('cleanup failure does not send a second welcome', async () => {
  const calls = [];
  await handleUpdate(start, async method => {
    calls.push(method);
    if (method === 'deleteMessage') throw new Error('cleanup failed');
    return { message_id: 7 };
  });
  assert.deepEqual(calls, ['sendMessage', 'sendPhoto', 'deleteMessage']);
});
