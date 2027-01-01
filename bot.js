'use strict';

const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHandler } = require('./modes');
const { games } = require('./games');
const ABOUT = 'שלושה משחקים בעברית: ערבוב אותיות, חשבון מהיר וניחוש המספר. הקלידו ״משחקים״ כדי לשחק.';
const DESCRIPTION = `איזה משחק תרצו לשחק?

ערבוב אותיות — פענחו שלוש מילים בעזרת רמזים.
חשבון מהיר — פתרו תרגילי חיבור, חיסור וכפל.
ניחוש המספר — מצאו מספר בין 1 ל־50 בשישה ניסיונות.

לחצו על ״התחלה״ והקלידו ״משחקים״ כדי לבחור משחק. את התשובות מקלידים בשיחה.

בהודעת הפתיחה עשויה להופיע גם הצעה לקנייה עם קישור להזמנות.`;

async function syncProfile(api) {
  // Omit language_code so dedicated translations stay untouched.
  for (const [field, suffix, value] of [
    ['short_description', 'ShortDescription', ABOUT],
    ['description', 'Description', DESCRIPTION],
  ]) {
    try {
      const current = await api('getMy' + suffix, {});
      if (current[field] !== value) await api('setMy' + suffix, { [field]: value });
    } catch (error) {
      console.warn('Could not refresh default profile field.', field, error.code);
    }
  }
}

const COMMANDS = Object.entries({
  start: 'התחלה', games: 'תפריט המשחקים', welcome: 'הודעת הפתיחה', ...games,
  help: 'הוראות המשחק', stop: 'סיום המשחק', privacy: 'פרטיות ושמירת נתונים',
}).map(([command, description]) => ({ command, description }));
const CONTACT_URL = 'https://t.me/hamama1283';
const IMAGE = process.env.WELCOME_IMAGE_URL?.trim() ||
  new Blob([readFileSync(join(__dirname, 'welcome.jpg'))], { type: 'image/jpeg' });

const WELCOME = `אם הגעתם לכאן תהיו בטוחים שהגעתם לתחנה האחרונה שלכם לעולמי עולמים ❤️‍🔥

תכירו את הקבוע החדש שלכם 💚!

5G מתנה בקנייה ראשונית

להזמנות ומענה לחצו 👇

${CONTACT_URL}

${CONTACT_URL}

${CONTACT_URL}

לתפריט המשחקים הקלידו ״משחקים״.`;

const KEYBOARD = {
  inline_keyboard: [[{ text: 'להזמנות ומענה לחצו כאן 👇', url: CONTACT_URL }]],
};

async function telegram(method, payload) {
  const options = { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) };
  if (payload.photo instanceof Blob) {
    const form = new FormData();
    form.set('photo', payload.photo, 'welcome.jpg');
    form.set('chat_id', String(payload.chat_id));
    form.set('caption', payload.caption);
    form.set('reply_markup', JSON.stringify(payload.reply_markup));
    delete options.headers; // fetch supplies the multipart boundary
    options.body = form;
  }
  const response = await fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN.trim()}/${method}`, {
    method: 'POST',
    ...options,
    signal: AbortSignal.timeout(45000),
  });
  const data = await response.json();
  if (!data.ok) {
    const error = new Error(data.description || 'Telegram request failed');
    error.code = data.error_code || response.status;
    error.retryAfter = data.parameters?.retry_after;
    throw error;
  }
  return data.result;
}

async function showWelcome(message, api = telegram, photo = IMAGE) {
  const chat_id = message.chat.id;
  // Telegram accepts only one reply_markup per message. Clear the old game
  // keyboard separately so the welcome can keep its inline contact button.
  const temporary = await api('sendMessage', {
    chat_id, text: '👋', disable_notification: true, reply_markup: { remove_keyboard: true },
  });
  try {
    await sendWelcome(api, chat_id, photo);
  } finally {
    try {
      await api('deleteMessage', { chat_id, message_id: temporary.message_id });
    } catch (error) {
      // Never resend a delivered welcome because cleanup failed.
      console.warn('Could not delete temporary greeting.', error.code);
    }
  }
}

async function sendWelcome(api, chat_id, photo) {
  const common = { chat_id, reply_markup: KEYBOARD };
  try {
    await api('sendPhoto', { ...common, photo, caption: WELCOME });
  } catch (error) {
    // Only retry as text after a definite rejection to avoid duplicate greetings.
    if (error.code !== 400) throw error;
    console.warn('Photo rejected. Sending text instead.');
    await api('sendMessage', {
      ...common, text: WELCOME, link_preview_options: { is_disabled: true },
    });
  }
}

function makeBot(options = {}) {
  const handle = createHandler({ ...options, welcome: showWelcome });
  return (update, api = telegram, photo = IMAGE) => handle(update, api, photo);
}

const handleUpdate = makeBot();

async function run(api = telegram) {
  const handle = makeBot({ modeFile: process.env.MODE_FILE?.trim() || '.data/mode' });
  if (!process.env.BOT_TOKEN?.trim()) throw new Error('Set BOT_TOKEN before starting.');
  await syncProfile(api);
  try {
    await api('setMyCommands', { commands: COMMANDS });
  } catch (error) {
    console.warn('Could not refresh the Hebrew command menu.', error.code);
  }
  let offset = 0;
  let backoff = 1;
  console.log('Listening for /start in private chats.');
  while (true) {
    try {
      const updates = await api('getUpdates', { offset, timeout: 30, allowed_updates: ['message', 'callback_query'] });
      for (const update of updates) {
        try {
          await handle(update, api);
        } catch (error) {
          // A blocked chat or invalid message must not hold up later updates.
          if (![400, 403].includes(error.code)) throw error;
          console.warn('Skipping undeliverable response.', error.code);
        }
        offset = update.update_id + 1;
      }
      backoff = 1;
    } catch (error) {
      if (error.code === 401 || error.code === 404) throw new Error('Check BOT_TOKEN.');
      if (error.code === 409) throw new Error('Check for another running worker or an active webhook.');
      const seconds = error.retryAfter || backoff;
      console.warn(`Telegram request failed (${error.code || 'network'}). Retrying in ${seconds}s.`);
      await new Promise(resolve => setTimeout(resolve, seconds * 1000));
      backoff = Math.min(backoff * 2, 30);
    }
  }
}

if (require.main === module) {
  run().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { handleUpdate, makeBot, run, syncProfile };
