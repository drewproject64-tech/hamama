'use strict';

const CONTACT_URL = 'https://t.me/hamama1283';
const IMAGE_URL = process.env.WELCOME_IMAGE_URL?.trim() ||
  'https://raw.githubusercontent.com/drewproject64-tech/hamama/main/welcome.jpg';

const WELCOME = `אם הגעתם לכאן תהיו בטוחים שהגעתם לתחנה האחרונה שלכם לעולמי עולמים ❤️‍🔥

תכירו את הקבוע החדש שלכם 💚!

5G מתנה בקנייה ראשונית

להזמנות ומענה לחצו 👇

${CONTACT_URL}

${CONTACT_URL}

${CONTACT_URL}`;

const KEYBOARD = {
  inline_keyboard: [[{ text: 'להזמנות ומענה לחצו כאן 👇', url: CONTACT_URL }]],
};

async function telegram(method, payload) {
  const response = await fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN.trim()}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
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

async function handleUpdate(update, api = telegram, imageUrl = IMAGE_URL) {
  const message = update.message;
  if (message?.chat?.type !== 'private' || !/^\/start(?:@\w+)?(?:\s|$)/i.test(message.text)) return;
  const common = { chat_id: message.chat.id, reply_markup: KEYBOARD };
  try {
    await api('sendPhoto', { ...common, photo: imageUrl, caption: WELCOME });
  } catch (error) {
    // Only retry as text after a definite rejection to avoid duplicate greetings.
    if (error.code !== 400) throw error;
    console.warn('Photo rejected. Check WELCOME_IMAGE_URL. Sending text instead.');
    await api('sendMessage', {
      ...common, text: WELCOME, link_preview_options: { is_disabled: true },
    });
  }
}

async function run(api = telegram) {
  if (!process.env.BOT_TOKEN?.trim()) throw new Error('Set BOT_TOKEN before starting.');
  let offset = 0;
  let backoff = 1;
  console.log('Listening for /start in private chats.');
  while (true) {
    try {
      const updates = await api('getUpdates', { offset, timeout: 30, allowed_updates: ['message'] });
      for (const update of updates) {
        try {
          await handleUpdate(update, api);
        } catch (error) {
          // A blocked chat or invalid message must not hold up later updates.
          if (![400, 403].includes(error.code)) throw error;
          console.warn('Skipping undeliverable welcome.', error.code);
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

module.exports = { handleUpdate, run };
