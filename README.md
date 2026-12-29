# Mr. Mehta

An audio-first money assistant for Indians. Say what happened to your money in your own language. It is
recorded, shown on fixed Expense, Income, Invested, Family and Tax pages, and explained back to you. You can
also add a statement or photo, or retell a sales call and get the questions to ask before saying yes.

**Read this in:** [தமிழ்](#தமிழ்), [తెలుగు](#తెలుగు), [हिन्दी](#हिन्दी), [मराठी](#मराठी)

**Try it:** https://mr-mehta.vercel.app (open a guest book with made-up data, no sign-up needed)

Built for the Sarvam Year-End Hackathon, track "Save More Money".

## Launch video

Fifty seconds, in five languages. The English voice is Bulbul v4 Flash. Sarvam Content Studio dubbed it into the
other four, and the words on screen are translated too. Pick a picture to play the video.

| English | தமிழ் | తెలుగు | हिन्दी | मराठी |
|---|---|---|---|---|
| [![Watch in English](public/launch/english.jpg)](https://mr-mehta.vercel.app/launch/english.mp4) | [![தமிழில் பார்க்க](public/launch/tamil.jpg)](https://mr-mehta.vercel.app/launch/tamil.mp4) | [![తెలుగులో చూడండి](public/launch/telugu.jpg)](https://mr-mehta.vercel.app/launch/telugu.mp4) | [![हिन्दी में देखें](public/launch/hindi.jpg)](https://mr-mehta.vercel.app/launch/hindi.mp4) | [![मराठीत पाहा](public/launch/marathi.jpg)](https://mr-mehta.vercel.app/launch/marathi.mp4) |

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
| Content Studio | Dubs the launch video into Tamil, Telugu, Hindi and Marathi, keeping the same voice | `public/launch` |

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

## தமிழ்

Mr. Mehta உங்கள் பணத்தைப் பற்றி உங்கள் மொழியிலேயே பேசக்கூடிய உதவியாளர். அவர் எதையும் விற்பதில்லை, கமிஷன்
வாங்குவதில்லை.

**முயற்சி செய்ய:** https://mr-mehta.vercel.app (பதிவு செய்யத் தேவையில்லை, மாதிரிக் கணக்குடன் உடனே பார்க்கலாம்)

- **சொன்னால் போதும்:** “சாப்பாட்டுக்கு 450 UPI-ல கட்டினேன்” என்று சொன்னால் செலவு கணக்கில் பதிவாகும்.
- **கேளுங்கள்:** “இந்த மாதம் பணம் எங்கே போனது?” என்று கேட்டால், உங்கள் பதிவுகளிலிருந்தே வரைபடம் வரும்.
- **ஸ்டேட்மென்ட் சேர்க்கலாம்:** PDF அல்லது படத்தைக் கொடுத்தால் அவர் படித்துத் தருவார். நீங்கள் சரிபார்த்த பிறகே சேமிக்கப்படும்.
- **வரி:** புதிய முறை, பழைய முறை இரண்டையும் உங்கள் எண்களை வைத்து ஒப்பிடுவார்.
- **விற்பனை அழைப்பு வந்தால்:** அவர்கள் சொன்னதைச் சொல்லுங்கள். என்ன கேட்க வேண்டும் என்று அவர் சொல்வார்.

**வீடியோ:** [தமிழில் பாருங்கள்](https://mr-mehta.vercel.app/launch/tamil.mp4). Sarvam Content Studio மூலம் தமிழுக்கு மாற்றப்பட்டது.

இது ஒரு முன்மாதிரி. தகவல் மட்டுமே தருகிறது. இது தொழில்முறை ஆலோசனை அல்ல, பதிவு பெற்ற ஆலோசகரும் அல்ல.

## తెలుగు

Mr. Mehta మీ డబ్బు గురించి మీ భాషలోనే మాట్లాడగలిగే సహాయకుడు. ఆయన ఏమీ అమ్మరు, కమిషన్ తీసుకోరు.

**ప్రయత్నించండి:** https://mr-mehta.vercel.app (సైన్ అప్ అవసరం లేదు, నమూనా లెక్కలతో వెంటనే చూడవచ్చు)

- **చెప్తే చాలు:** “భోజనానికి 450 UPIలో కట్టాను” అంటే ఖర్చు లెక్కలో నమోదవుతుంది.
- **అడగండి:** “ఈ నెల డబ్బు ఎక్కడికి వెళ్లింది?” అంటే, మీ లెక్కల నుంచే చార్ట్ వస్తుంది.
- **స్టేట్‌మెంట్ జోడించండి:** PDF లేదా ఫోటో ఇస్తే ఆయన చదువుతారు. మీరు సరిచూసిన తర్వాతే సేవ్ అవుతుంది.
- **పన్ను:** కొత్త విధానం, పాత విధానం రెండింటినీ మీ లెక్కలతో పోల్చి చూపిస్తారు.
- **ఏదైనా అమ్మడానికి కాల్ వస్తే:** వాళ్లు ఏం చెప్పారో చెప్పండి. ఏం అడగాలో ఆయన చెప్తారు.

**వీడియో:** [తెలుగులో చూడండి](https://mr-mehta.vercel.app/launch/telugu.mp4). Sarvam Content Studio తో తెలుగులోకి డబ్ చేశాం.

ఇది ఒక నమూనా మాత్రమే. ఇది సమాచారం ఇస్తుంది, వృత్తిపరమైన సలహా కాదు. ఇది నమోదైన సలహాదారు కాదు.

## हिन्दी

Mr. Mehta से आप अपने पैसों के बारे में अपनी भाषा में बात कर सकते हैं। वे कुछ नहीं बेचते और कोई कमीशन नहीं लेते।

**आज़माइए:** https://mr-mehta.vercel.app (साइन अप की ज़रूरत नहीं, नमूने के हिसाब के साथ तुरंत देखिए)

- **बस बोलिए:** “लंच के 450 UPI से दिए” कहिए, और ख़र्च दर्ज हो जाएगा।
- **पूछिए:** “इस महीने पैसा कहाँ गया?” पूछिए, और आपके अपने हिसाब से चार्ट बन जाएगा।
- **स्टेटमेंट जोड़िए:** PDF या फ़ोटो दीजिए, वे उसे पढ़ लेंगे। आपके जाँचने के बाद ही कुछ सेव होता है।
- **टैक्स:** वे आपके आँकड़ों पर नई और पुरानी, दोनों व्यवस्थाओं की तुलना करते हैं।
- **कुछ बेचने का फ़ोन आए, तो:** उन्होंने जो कहा वह बताइए। क्या पूछना है, यह Mr. Mehta बताएँगे।

**वीडियो:** [हिन्दी में देखिए](https://mr-mehta.vercel.app/launch/hindi.mp4)। इसे Sarvam Content Studio से हिन्दी में डब किया गया है।

यह एक प्रोटोटाइप है। यह जानकारी देता है, पेशेवर सलाह नहीं, और यह पंजीकृत सलाहकार नहीं है।

## मराठी

Mr. Mehta यांच्याशी तुम्ही तुमच्या पैशांबद्दल तुमच्याच भाषेत बोलू शकता. ते काही विकत नाहीत आणि कमिशन घेत नाहीत.

**वापरून पाहा:** https://mr-mehta.vercel.app (साइन अप करायची गरज नाही, नमुन्याच्या हिशेबासह लगेच पाहा)

- **फक्त बोला:** “जेवणाचे 450 UPI ने दिले” असं म्हणा, आणि खर्चाची नोंद होते.
- **विचारा:** “या महिन्यात पैसे कुठे गेले?” असं विचारा, आणि तुमच्याच नोंदींवरून चार्ट तयार होतो.
- **स्टेटमेंट जोडा:** PDF किंवा फोटो द्या, ते वाचून देतात. तुम्ही तपासल्यानंतरच माहिती सेव्ह होते.
- **टॅक्स:** तुमच्या आकड्यांवर नवी आणि जुनी, दोन्ही पद्धतींची तुलना करतात.
- **काही विकण्यासाठी कॉल आला, तर:** ते काय म्हणाले ते सांगा. काय विचारायचं ते Mr. Mehta सांगतात.

**व्हिडिओ:** [मराठीत पाहा](https://mr-mehta.vercel.app/launch/marathi.mp4). तो Sarvam Content Studio ने मराठीत डब केला आहे.

हा एक प्रोटोटाइप आहे. तो माहिती देतो, व्यावसायिक सल्ला नाही, आणि तो नोंदणीकृत सल्लागार नाही.
