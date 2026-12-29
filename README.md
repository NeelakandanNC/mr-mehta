# Mr. Mehta

An audio-first money assistant for Indians. Say what happened to your money in your own language. It is
recorded, shown on fixed Expense, Income, Invested, Family and Tax pages, and explained back to you. You can
also add a statement or photo, or retell a sales call and get the questions to ask before saying yes.

**Try it:** https://mr-mehta.vercel.app (open a guest book with made-up data, no sign-up needed)

Built for the Sarvam Year-End Hackathon, track "Save More Money".

## What Sarvam does here

| Product | Used for | Code |
|---|---|---|
| Saaras v4 | Speech to text, with the language detected | `src/server/sarvam/transcribe.ts` |
| Sarvam 105B | Understands the message, picks a tool, explains the result | `src/server/sarvam/chat.ts` |
| Sarvam Prism | Names each line of a statement (spending, income, card bill, fixed deposit, mutual fund, shares and more) and spots warning signs in a sales call | `src/server/sarvam/decide.ts` |
| Document AI | Reads bank statements and other PDFs into rows | `src/server/sarvam/documents.ts` |
| Token Factory (`gemma4`) | Reads photos and payment screenshots | `src/server/sarvam/documents.ts` |
| Dictate | Tidies a long retelling of a sales call into clear text | `src/server/sarvam/dictate.ts` |
| Sarvam Translate | Puts the questions to ask the caller in your language | `src/server/sarvam/translate.ts` |
| Bulbul v4 Flash | Reads replies aloud in 11 languages | `src/server/sarvam/speak.ts` |
| Voice Agents | Makes the enquiry call to a bank, insurer or broker, and writes up what they said | `src/server/voice-agent.ts`, `src/components/use-call.ts` |

Nothing read from a file is saved until you have checked it. Files go to Sarvam, which may keep them for up
to 45 days. Mr. Mehta keeps only the rows you save.

The model never does arithmetic. Totals, interest and tax come from tested TypeScript in `src/lib/money`
and `src/tax`. Tax rules are for Tax Year 2026-27 and each figure links to its source. Some are not yet
verified, and the app says which.

## Charts made for the question

Ask "how has my food spending been over the last few months?" and the chat draws a chart for that question from
your own entries. The model only chooses what to show: spending, income or both, which categories, what period, and
whether it runs by month, week, day, weekday, place or way of paying. `src/server/chart.ts` reads your entries, works
out every figure and picks the form, so no number on a chart comes from the model.

## Calls

Say "Call my bank and ask what closing my FD early will cost". Mr. Mehta fills in a card with the questions, you
check it, and a Sarvam voice agent speaks. Phone lines are not switched on yet, so for now the call runs in the
browser and you, or someone beside you, answer for the bank. Afterwards you get notes of what was answered and
what was not.

## Other apps

On the Apps page you can connect any finance app that has a remote MCP server, such as Zerodha Kite, Upstox or
Dhan. There is a made-up sample broker to try it with. Some apps answer only servers in India, and the live site
runs in Ireland, so those connect only when you run it yourself.

- Tools the app marks as read-only run by themselves. Everything else is held on a card that shows exactly what
  will be sent, and runs once, only after you tap Approve.
- You sign in on the app's own page. Tokens are encrypted before they are stored.
- Only public https addresses are allowed, checked again at the moment of connecting.
- What an app returns is treated as data. It cannot add to or change your book.
- Mr. Mehta never suggests what to buy or sell.

This is a prototype. It gives information, not professional advice, and is not a registered adviser.

## Run it

You need Node 22+ and Docker.

```bash
npm install
npm run db:start      # local Supabase: Postgres and sign-in
cp .env.example .env.local
npm run db:migrate
npm run dev
```

`db:start` prints the local values for `.env.local`. Use `API_URL`, `PUBLISHABLE_KEY` and `DB_URL`.

No Sarvam key yet? `npm run dev:mock` runs the app with a small stand-in that matches a few fixed
phrases. It is not a language model.

## Check it

```bash
npm run typecheck
npm run lint
npm test              # needs the local database running
npm run eval:language # talks to the real Sarvam API and uses credits
```
