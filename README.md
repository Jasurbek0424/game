# 108, UNO va Durak

Do'stlar bilan telefonda o'ynaladigan 108, UNO (2–10 kishi) va Durak (2–6 kishi): 3D stol, ovozli aloqa.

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
| `ADMIN_KEY` | ixtiyoriy, uzun tasodifiy kalit. Berilsa `/admin` sahifasida ochiq xonalar va ulardagi odamlar ko'rinadi, xonani yopsa yoki odamni chiqarsa ham bo'ladi |
| `TURN_URL`, `TURN_USER`, `TURN_PASS` | ixtiyoriy, o'z TURN serveringiz |

## Tuzilishi

```
server/games/108.js   qoidalar: sof funksiyalar, tarmoqsiz
server/games/uno.js   UNO qoidalari, xuddi shu interfeys
server/games/durak.js Durak qoidalari
server/room.js        xona, navbat vaqti, botlar, qayta ulanish
server/index.js       HTTP + WebSocket
client/src/stage.ts      kamera, stol, karta animatsiyalari
client/src/character.ts  odamlar: animatsiya, qo'l IK, lab harakati
client/src/interior.ts   xona, stol, choynak
client/src/voice.ts      ovoz: WebRTC, ulanmasa server orqali
client/src/hand.ts       qo'ldagi kartalar, barmoq harakatlari
client/src/chat.ts       yozma chat, har raundda tozalanadi
client/src/main.ts       ekranlar
public/admin.html     admin sahifasi: ochiq xonalar ro'yxati
tools/uno-cards.html  public/uno.webp ni chizadigan sahifa
test/                 qoida va tarmoq testlari (npm test)
```

Barcha qarorlarni server qiladi. Har o'yinchiga faqat o'z kartalari yuboriladi.

O'yindan chiqqan odam o'rniga bot o'ynaydi, xona egasi uni (yoki istalgan o'yinchini) menyudagi «O'yinchilarni chiqarish» orqali o'yin paytida ham chiqara oladi. Vaqti tugagan onlayn odam uchun mast yoki rang tanlanmaydi. Xonada real odam qolmasa xona yopiladi: hamma o'zi chiqqan bo'lsa darrov, aloqa uzilgan bo'lsa o'yinda 1 daqiqa, lobbida 15 daqiqa kutib.

## UNO

O'yin kirish ekranida tanlanadi, xona egasi uni lobbida ham almashtira oladi, har birining sozlamasi alohida. Standart qoidalardan farqlari: raqami yoki belgisi bir xil kartalarni bitta navbatda ketma-ket tashlasa bo'ladi (+2, +4 va taqiqlar qo'shiladi; taqiq yoki yo'nalishdan keyin navbat o'ziga qaytgan odam ustini faqat bitta karta bilan yopadi), +2 va +4 ni ustiga tashlab o'tkazsa bo'ladi (sozlamada o'chiriladi), +4 ga e'tiroz bildirish yo'q (server noto'g'ri +4 ni o'zi qabul qilmaydi), birinchi ochilgan karta doim raqam.

## Durak

Qo'shiladigan (podkidnoy) Durak, 36 karta. «O'tkazish» (perevodnoy) lobbida yoqiladi. Navbat bitta odamda turadi, lekin stolda bor raqamni navbatsiz ham qo'shsa bo'ladi. Belgilangan marta durak bo'lgan odam o'yinni yutqazadi.

## Neon poyga

Karta o'yinlari bilan bir xil xona: kod, ovoz, chat. 6 kishigacha, bo'sh joylarni botlar to'ldiradi. Yettita yo'l (shahar, tog', sohil, cho'l, qorli o'rmon, vulqon, Samarqand), o'nta mashina, 1 dan 7 gacha aylana. Qutilardan nitro, qalqon, zarba va beshta o'q chiqadi: quvlovchi raketa, oldinga, orqaga, uchtalik va birinchini quvlaydigan katta shar. Bir vaqtda 3 ta kuch olib yurish mumkin, keragi bo'lmagani tashlab yuboriladi. Katta sharni orqaga otilgan o'q urib tushiradi.

- `server/race/sim.js`: sof hisob (yo'llar, harakat, botlar). Server ham, brauzer ham shu faylni ishlatadi, turlari `sim.d.ts` da. Yangi yo'l `TRACKS` ga nuqtalar bilan qo'shiladi, burilishi juda tik bo'lsa test aytadi.
- `server/games/race.js`: sanoq, qutilar, kuchlar, o'qlar (`SHOTS` da tezligi va kengligi, `LEAD`, `PACK`, `LAST` da qutidan chiqish ehtimoli), natija. O'q yo'l bo'ylab uchadi: joyi masofa va yonga siljish bilan saqlanadi. `meta.realtime` bo'lgani uchun xona navbat o'rniga soat bilan yuradi (sekundiga 20 marta).
- Har kim o'z mashinasini o'zida hisoblaydi va joyini yuboradi, shuning uchun aloqa sekin bo'lsa ham rul kechikmaydi. Botlar va kuchlar serverda. 2,5 soniya xabar kelmasa mashinani server haydab turadi.
- `client/src/race/`: `race.ts` ekranlar, `world.ts` sahna, `car.ts` mashina modeli, `power.ts` kuchlar ko'rinishi. Faqat poyga xonasida yuklanadi. Kuchsiz telefonlar uchun soya, bloom va blur ishlatilmaydi, kadr kechiksa tiniqlik va ko'rish masofasi o'zi kamayadi.

## Yangi o'yin qo'shish

`server/games/` da 108 bilan bir xil funksiyalarni yozing (`meta`, `defaultOptions`, `cleanOptions`, `createGame`, `startRound`, `act`, `autoMove`, `view`, `addPlayer`, `removePlayer`, `current`) va `server/room.js` dagi `GAMES` ga qo'shing. Klientda karta rasmining o'rni (`dom.ts` dagi `cell`), lobbi va qoidalar matni (`main.ts`) kerak bo'ladi.
