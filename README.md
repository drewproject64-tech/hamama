# Hamama

In a private chat, send `/start` to receive a photo with a Hebrew caption and one contact button. All three links and the button open [@hamama1283](https://t.me/hamama1283). The bot leaves the Telegram profile unchanged.

## Keyboard and photo

On each private `/start`, a silent 👋 clears any previous game keyboard. The bot then sends the welcome with its inline button and deletes the temporary greeting. If the old keyboard is still visible after updating, send `/start` once in that chat.

The bot uploads the bundled [welcome.jpg](./welcome.jpg) directly to Telegram. To change it, replace that file and restart the worker. An existing `WELCOME_IMAGE_URL` setting takes precedence. Leave it unset to use the bundled image. If Telegram rejects the photo, the text and button still appear.

## Run

Use Node.js 22 or newer. No external packages are required.

- Set `BOT_TOKEN` as a private environment variable on the host using the token from [BotFather](https://t.me/BotFather). Keep it out of GitHub and logs.
- Start one worker with `npm start`. The bot uses long polling, so disable any existing webhook or competing worker for this token first.
- On Render, use a Node background worker with build command `npm install` and start command `npm start`.
- Run `npm test` for offline tests. These use a simulated Telegram API.
