'use strict';

const { readFileSync, writeFileSync, renameSync, mkdirSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { dirname } = require('node:path');
const { games, keyboard, menu, respond } = require('./games');

// Keep the numeric user ID out of this public repository. Telegram authenticates
// the sender. The digest is only a representation of the one allowed ID.
const ADMIN_DIGEST = '465c1dce47ca85e68076e463c7b9c256fe1dcaff9912a1a71b9d0bf285fc993e';
const labels = { games: 'משחקים', welcome: 'הודעת הפתיחה' };
const controls = {
  inline_keyboard: [
    [{ text: 'חזרה למשחקים', callback_data: 'mode:games' }],
    [{ text: 'מעבר להודעת הפתיחה', callback_data: 'mode:welcome' }],
  ],
};

function loadMode(file) {
  if (!file) return 'welcome';
  try {
    const value = readFileSync(file, 'utf8').trim();
    if (!Object.hasOwn(labels, value)) throw new Error('Invalid mode file.');
    return value;
  } catch (error) {
    if (error.code === 'ENOENT') return 'welcome';
    throw error;
  }
}

function saveMode(file, mode) {
  if (!file) return;
  mkdirSync(dirname(file), { recursive: true });
  const temp = file + '.' + process.pid + '.tmp';
  writeFileSync(temp, mode + '\n', { mode: 0o600 });
  renameSync(temp, file);
}

function isAdmin(from, chat, adminDigest) {
  return chat?.type === 'private' && Number.isSafeInteger(from?.id) && from.id > 0 &&
    !from.is_bot && from.id === chat.id && createHash('sha256').update(String(from.id)).digest('hex') === adminDigest;
}

function createHandler({ adminDigest = ADMIN_DIGEST, modeFile, welcome, now = Date.now }) {
  let mode = loadMode(modeFile);
  const sessions = new Map();
  const lifetime = 30 * 60 * 1000;
  let nextCleanup = 0;

  function panel() {
    return {
      text: 'ניהול הבוט\n\nמסך הפתיחה הנוכחי: ' + labels[mode] +
        '.\nהבחירה תחול על כולם בפעם הבאה שילחצו על התחלה.\n\nבחרו מסך פתיחה:',
      reply_markup: controls,
    };
  }

  async function switchMode(query, api) {
    const chat = query.message?.chat;
    const answer = (text, show_alert = false) => api('answerCallbackQuery', {
      callback_query_id: query.id, text, show_alert,
    });
    if (!isAdmin(query.from, chat, adminDigest)) return answer('הפעולה מותרת למנהל בלבד.', true);
    const selected = { 'mode:games': 'games', 'mode:welcome': 'welcome' };
    if (!Object.hasOwn(selected, query.data)) return answer('הבחירה אינה תקינה.', true);
    const choice = selected[query.data];
    if (choice !== mode) {
      try {
        saveMode(modeFile, choice);
      } catch {
        console.error('Could not write MODE_FILE.');
        return answer('שמירת השינוי נכשלה. המצב הקודם נשאר פעיל.', true);
      }
      mode = choice;
    }
    // The choice is already saved. A stale panel must not block later updates.
    await answer('מסך הפתיחה: ' + labels[mode]).catch(() => {});
    try {
      await api('editMessageText', { chat_id: chat.id, message_id: query.message.message_id, ...panel() });
    } catch (error) {
      if (error.code !== 400) console.warn('Panel refresh failed.', error.code);
    }
  }

  return async function handle(update, api, photo) {
    const timestamp = now();
    if (timestamp >= nextCleanup) {
      for (const [id, entry] of sessions) if (entry.expires <= timestamp) sessions.delete(id);
      nextCleanup = timestamp + 60000;
    }
    if (update.callback_query) return switchMode(update.callback_query, api);
    const message = update.message;
    if (message?.chat?.type !== 'private' || message.from?.is_bot) return;
    const chat_id = message.chat.id;
    const text = message.text?.trim() || '';
    const [first, param] = text.toLowerCase().split(/\s+/, 2);
    const command = first.replace(/@\w+$/, '');
    const send = fields => api('sendMessage', { chat_id, ...fields });
    if (command === '/admin' || text === 'ניהול') {
      if (isAdmin(message.from, message.chat, adminDigest)) return send(panel());
      return;
    }
    const start = command === '/start' || text === 'התחלה';
    const gameLink = start && Object.hasOwn(games, param);
    const gameMenu = command === '/games' || text === 'משחקים';
    const showWelcome = command === '/welcome' || text === 'פתיחה';
    // Send controls separately so they coexist with either the game keyboard
    // or the photo's contact link. Never attach controls to a public message.
    async function showAdminPanel() {
      if (!isAdmin(message.from, message.chat, adminDigest)) return;
      try {
        await send({ ...panel(), disable_notification: true });
      } catch (error) {
        // The main screen has already been delivered. Avoid replaying it.
        console.warn('Could not send admin panel. Use /admin to reopen it.', error.code);
      }
    }
    const session = sessions.get(chat_id);
    const state = session?.expires > timestamp ? session.state : undefined;
    if (showWelcome || (start && !gameLink && mode === 'welcome')) {
      sessions.delete(chat_id);
      await welcome(message, api, photo);
      return showAdminPanel();
    }
    const gameInput = gameLink ? '/' + param : text;
    const known = Object.entries(games).some(([key, name]) => command === '/' + key || text === name)
      || ['/help', '/privacy', '/stop', 'עזרה', 'פרטיות', 'עצירה'].includes(command);
    if (mode === 'welcome' && !state && !start && !gameMenu && !known) return;
    const result = gameMenu || (start && !gameLink) ? { text: menu } : respond(state, gameInput);
    await send({ text: result.text, reply_markup: keyboard });
    if (result.state) sessions.set(chat_id, { state: result.state, expires: timestamp + lifetime });
    else sessions.delete(chat_id);
    if (start || gameMenu) await showAdminPanel();
  };
}

module.exports = { createHandler };
