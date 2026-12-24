# 108

Do'stlar bilan telefonda o'ynaladigan 108: 2–6 kishi, 3D stol, ovozli aloqa.

## Ishga tushirish

Node.js 20 yoki yangiroq kerak.

```bash
npm install
npm run build
npm start          # http://localhost:3000
```

## Do'stlar bilan hoziroq o'ynash

Server kompyuteringizda ishlab turganda ikkinchi terminalda:

```bash
npx cloudflared tunnel --url http://localhost:3000
```

Chiqqan `https://….trycloudflare.com` manzilini telefonda oching, xona yarating va havolani do'stlarga yuboring. Mikrofon faqat HTTPS (yoki localhost) da ishlaydi, shuning uchun `http://192.168…` manzilida ovoz bo'lmaydi.

## Doimiy joylash

`Dockerfile` tayyor, har qanday VPS yoki konteyner hostingda ishlaydi. Render uchun `render.yaml` bor: repo'ni GitHub'ga qo'ying, Render'da New → Blueprint tanlang.

**Bitta nusxada ishlating.** Xonalar server xotirasida turadi: server qayta ishga tushsa o'yinlar yo'qoladi, bir nechta nusxa bo'lsa do'stlar turli nusxaga tushib qoladi.

| O'zgaruvchi | Nima uchun |
|---|---|
| `PORT` | standart 3000 |
| `TURN_URL`, `TURN_USER`, `TURN_PASS` | ixtiyoriy, o'z TURN serveringiz |

## Tuzilishi

```
server/games/108.js   qoidalar: sof funksiyalar, tarmoqsiz
server/room.js        xona, navbat vaqti, botlar, qayta ulanish
server/index.js       HTTP + WebSocket
client/src/stage.ts      kamera, stol, karta animatsiyalari
client/src/character.ts  odamlar: animatsiya, qo'l IK, lab harakati
client/src/interior.ts   xona, stol, choynak
client/src/voice.ts      ovoz: WebRTC, ulanmasa server orqali
client/src/hand.ts       qo'ldagi kartalar, barmoq harakatlari
client/src/chat.ts       yozma chat, har raundda tozalanadi
client/src/main.ts       ekranlar
test/                 qoida va tarmoq testlari (npm test)
```

Barcha qarorlarni server qiladi. Har o'yinchiga faqat o'z kartalari yuboriladi.

## Yangi o'yin (UNO) qo'shish

`server/games/uno.js` da 108 bilan bir xil funksiyalarni yozing (`meta`, `defaultOptions`, `cleanOptions`, `createGame`, `startRound`, `act`, `autoMove`, `view`, `addPlayer`, `current`) va `server/room.js` dagi `GAMES` ga qo'shing. Xona, ovoz, personajlar va kamera o'zgarmaydi. Klientda karta rasmlari (`stage.ts`, `dom.ts`), rang tanlash oynasi va lobbida o'yin tanlash kerak bo'ladi.
