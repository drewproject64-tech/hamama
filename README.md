# Hamama

In a private chat, send `/start` to receive a photo with a Hebrew caption and one contact button. All three links and the button open [@hamama1283](https://t.me/hamama1283). The bot leaves the Telegram profile unchanged.

## Add the photo

1. Save a JPEG as `welcome.jpg`.
2. [Upload it to the root of main](https://github.com/drewproject64-tech/hamama/upload/main) and commit it. This repository is public.
3. Open the [direct image link](https://raw.githubusercontent.com/drewproject64-tech/hamama/main/welcome.jpg) to check that the photo loads. Send `/start` again.

To use a different photo, set `WELCOME_IMAGE_URL` to a public HTTPS URL that opens the image itself. Restart the worker after changing this setting. If Telegram rejects the photo, the bot sends the same message and button as text.

## Run

Use Node.js 22 or newer. No external packages are required.

- Set `BOT_TOKEN` as a private environment variable on the host using the token from [BotFather](https://t.me/BotFather). Keep it out of GitHub and logs.
- Start one worker with `npm start`. The bot uses long polling, so disable any existing webhook or competing worker for this token first.
- On Render, use a Node background worker with build command `npm install` and start command `npm start`.
- Run `npm test` for offline tests. These use a simulated Telegram API.
