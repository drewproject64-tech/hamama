'use strict';

const { randomInt } = require('node:crypto');

const games = { words: 'ערבוב אותיות', math: 'חשבון מהיר', guess: 'ניחוש המספר' };
const keyboard = {
  keyboard: Object.values(games).map(text => [{ text }]),
  resize_keyboard: true,
  is_persistent: true,
  input_field_placeholder: 'בחרו משחק או הקלידו תשובה',
};
const menu = `ברוכים הבאים לחממה 1283!

ערבוב אותיות — פענחו שלוש מילים בעזרת רמזים.
חשבון מהיר — פתרו שלושה תרגילים.
ניחוש המספר — גלו את המספר בשישה ניסיונות.

בחרו משחק למטה והקלידו את התשובות שלכם.

להודעת הפתיחה הקלידו ״פתיחה״.`;

const puzzles = [
  ['פסנתר', 'כלי נגינה עם קלידים ומיתרים.'],
  ['ענן', 'שט בשמיים ולפעמים מוריד גשם.'],
  ['לימון', 'פרי הדר צהוב וחמוץ.'],
  ['שעון', 'יש לו מחוגים והוא מראה את השעה.'],
  ['דבש', 'מאכל מתוק שמייצרות דבורים.'],
  ['לחם', 'פורסים אותו כדי להכין כריך.'],
  ['זברה', 'חיה עם פסים שחורים ולבנים.'],
  ['מטרייה', 'פותחים אותה מעל הראש בגשם.'],
  ['כריש', 'דג טורף בעל שיניים חדות.'],
  ['גשר', 'מבנה שמאפשר לחצות נהר.'],
  ['עיפרון', 'כלי כתיבה שאפשר לחדד.'],
  ['גיטרה', 'כלי נגינה עם שישה מיתרים.'],
  ['כדור', 'בועטים בו לשער.'],
  ['תוכי', 'ציפור שיכולה לחקות דיבור.'],
  ['מפתח', 'מסובבים אותו במנעול.'],
  ['חלון', 'דרכו רואים מה יש מחוץ לבית.'],
  ['סולם', 'מטפסים עליו שלב אחר שלב.'],
  ['פרפר', 'מתחיל את חייו כזחל ואז מצמיח כנפיים.'],
  ['מראה', 'אפשר לראות בה את ההשתקפות שלנו.'],
  ['ארנב', 'חיה עם אוזניים ארוכות שאוהבת לקפץ.'],
  ['מצפן', 'המחט שלו מצביעה צפונה.'],
  ['בלון', 'מנפחים אותו לקראת מסיבה.'],
  ['פינגווין', 'עוף ששוחה היטב אך אינו עף וחי בחצי הכדור הדרומי.'],
  ['שמיכה', 'מתכסים בה בלילה.'],
  ['ספרייה', 'מקום שבו אפשר לשאול ספרים.'],
  ['מקרר', 'מכשיר במטבח ששומר על האוכל קר.'],
  ['חמנייה', 'פרח צהוב גדול שמגרעיניו מפיקים שמן.'],
  ['משקפיים', 'מרכיבים אותם על האף כדי לראות טוב יותר.'],
  ['אבטיח', 'פרי קיץ ירוק מבחוץ ואדום מבפנים.'],
  ['טלפון', 'מכשיר שמאפשר לדבר עם מישהו רחוק.'],
];

function scramble(word) {
  const letters = [...word];
  for (let i = letters.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [letters[i], letters[j]] = [letters[j], letters[i]];
  }
  const mixed = letters.join('');
  return mixed === word ? word.slice(1) + word[0] : mixed;
}

// Isolate arithmetic and scores so RTL clients preserve the order of operands.
const numeric = value => '\u2066' + value + '\u2069';
function question(kind, round) {
  if (kind === 'words') {
    const [answer, clue] = puzzles[10 * round + randomInt(10)];
    return { answer, prompt: scramble(answer), clue, tries: 2 };
  }
  const a = randomInt(11, 40);
  const b = randomInt(2, 11);
  if (round === 0) return { answer: a + b, prompt: a + ' + ' + b };
  if (round === 1) return { answer: a - b, prompt: a + ' − ' + b };
  const c = randomInt(3, 13);
  return { answer: c * b, prompt: c + ' × ' + b };
}

function show(s) {
  const heading = games[s.kind] + ' · ' + numeric((s.round + 1) + '/3') + '\n\n';
  if (s.kind === 'words') {
    return heading + s.prompt + '\nרמז: ' + s.clue + '\n\nסדרו את האותיות למילה. יש לכם שני ניסיונות.';
  }
  return heading + numeric(s.prompt + ' = ?') + '\n\nהקלידו את התשובה.';
}

function start(kind) {
  if (kind === 'guess') {
    return {
      state: { kind, answer: randomInt(1, 51), low: 1, high: 50, tries: 6 },
      text: 'ניחוש המספר\n\nבחרתי מספר בין 1 ל־50. יש לכם שישה ניסיונות. אחרי כל ניחוש אתן לכם רמז.\n\nמה הניחוש הראשון שלכם?',
    };
  }
  const state = { kind, round: 0, score: 0, ...question(kind, 0) };
  return { state, text: show(state) };
}

function finish(text) {
  return { text: text + '\n\nבחרו משחק נוסף למטה או הקלידו ״פתיחה״.' };
}

function range(low, high) {
  return low === high ? 'נשאר רק המספר ' + low + '.' : 'בחרו מספר בין ' + low + ' ל־' + high + '.';
}

function guess(s, number) {
  if (number < s.low || number > s.high) {
    return { state: s, text: range(s.low, s.high) + ' הניחוש הזה לא נספר.' };
  }
  if (number === s.answer) {
    const used = 7 - s.tries;
    return finish('כל הכבוד! מצאתם את המספר ' + number + (used === 1 ? ' בניסיון הראשון!' : ' אחרי ' + used + ' ניסיונות.'));
  }
  if (s.tries === 1) return finish('נגמרו הניסיונות. המספר שלי היה ' + s.answer + '.');
  const higher = number < s.answer;
  const low = higher ? number + 1 : s.low;
  const high = higher ? s.high : number - 1;
  const tries = s.tries - 1;
  return {
    state: { ...s, low, high, tries },
    text: (higher ? 'המספר שלי גדול יותר. ' : 'המספר שלי קטן יותר. ') + range(low, high) +
      '\n' + (tries === 1 ? 'נשאר ניסיון אחד.' : 'נשארו ' + tries + ' ניסיונות.'),
  };
}

function play(s, input) {
  const words = s.kind === 'words';
  const raw = input.normalize('NFC').replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u200e\u200f]/gu, '').trim();
  if (words && !/^[א-ת]+$/u.test(raw)) return { state: s, text: 'הקלידו מילה אחת בעברית בעזרת האותיות שהופיעו בחידה.' };
  if (!words && !/^-?\d{1,6}$/.test(raw)) return { state: s, text: 'הקלידו מספר שלם בספרות.' };
  if (s.kind === 'guess') return guess(s, Number(raw));
  const correct = words ? raw === s.answer : Number(raw) === s.answer;
  if (words && !correct && s.tries > 1) {
    return {
      state: { ...s, tries: 1 },
      text: 'נשאר ניסיון אחד. המילה מתחילה באות ' + s.answer[0] + '.\n\n' + s.prompt + '\nרמז: ' + s.clue,
    };
  }
  const score = s.score + Number(correct);
  const result = (correct ? 'נכון! ' : 'התשובה הנכונה היא ') + s.answer + '.';
  const round = s.round + 1;
  if (round === 3) return finish(result + '\n\nהניקוד שלכם במשחק ' + games[s.kind] + ' הוא ' + numeric(score + '/3') + '.');
  const state = { kind: s.kind, round, score, ...question(s.kind, round) };
  return { state, text: result + '\n\n' + show(state) };
}

function respond(state, input) {
  const text = input?.trim() || '';
  const cmd = text.toLowerCase().split('@')[0];
  const kind = Object.keys(games).find(key => text === games[key] || cmd === '/' + key);
  if (kind) return start(kind);
  if (cmd === '/stop' || text === 'עצירה') return { text: 'המשחק הסתיים. בחרו משחק חדש כשתרצו.' };
  if (cmd === '/privacy' || text === 'פרטיות') {
    return { state, text: 'מזהה השיחה וההתקדמות במשחק נשמרים בזיכרון זמני בלבד. הם נמחקים בסיום המשחק, בעצירה או אחרי 30 דקות ללא פעילות. היסטוריית השיחה נשמרת בטלגרם.' };
  }
  if (cmd === '/help' || text === 'עזרה') {
    return { state, text: menu + '\n\nלכל מילה שני ניסיונות ולכל תרגיל ניסיון אחד. בניחוש המספר בחרו מספר שלם בין 1 ל־50.\n\nלעצירת המשחק הקלידו ״עצירה״. לתפריט הקלידו ״משחקים״. למידע על שמירת נתונים הקלידו ״פרטיות״.' };
  }
  if (text.startsWith('/')) return { state, text: 'הקלידו ״עזרה״ להוראות או ״משחקים״ לתפריט.' };
  if (!state || text === 'משחקים') return { text: menu };
  return play(state, text);
}

module.exports = { menu, keyboard, games, respond };
