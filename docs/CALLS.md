# Ji Chat calls to and from normal phones

Looked into on 31 December 2026. Nothing is built yet. Prices come from search results, not from a signed offer: ask for a written price before deciding.

## What is built
- **Linked numbers.** A person's Jamii number, and up to 5 more SIM numbers proved with a WhatsApp code. One number rings one account. Anybody in Ji Chat who dials it calls free over the internet. Calls from normal phones still ring the SIM card.
- **Dial pad** (`/chat/calls?tab=keypad`; `/chat/dial` still opens it): somebody on Jamii is a free Ji Chat call; any other phone is paid by the second from the Jamii Wallet. The caller first allows a daily limit with the PIN. Money for the longest call is put aside, and what was not used goes straight back.
- **Free Jamii number** (`/chat/number`): a person types any SIM number of theirs, proves it with a WhatsApp code (the number they signed up with needs none), and chooses a free number from our own series that looks like it: 0712 345 678 becomes 0910 345 678. One for each account. It works in Ji Chat at once. A number that was given back rests 90 days. People can change it 3 times in 90 days.
- **The series is not ours yet.** The first digits (0910 to begin with) are only a choice on `/admin/calls`. The Communications Authority gives ranges to licensed companies, so the partner must confirm the range in writing before the numbers can ring on normal phones. If it is another range, change it there: everybody keeps the last 6 digits.
- **Call credit:** money put aside from the wallet with the PIN. What is left can go back to the wallet at any time.
- **Minutes:** packages the owner sets (price, minutes to the same network, or minutes to others, days). It is one pot: 20 minutes to the same network, or 10 to others, or a mix. A person can buy for somebody else. A call uses minutes first, then credit, then the wallet when a daily limit is allowed.
- **Nothing is sold while no phone company (or the practice line) is on.** People tap "Tell me", and the owner sees how many wait.
- **Owner page** (`/admin/calls`): prices by country, phone companies with their cost, the last 30 days, and a practice line that pretends calls with test money.
- **No phone company is connected**, so normal phones do not ring yet, and calls from them do not come in. There is no shared number, and nobody pays a monthly fee.

### To connect a phone company
1. Contract, licence question answered, price known. Add the company and its cost on `/admin/calls`.
2. Write its connector: start the call after `POST /phone/calls`, tell `phone/data.ts` when it is `answered` and when to `finish`, join the sound in `PhoneCall` (`src/pages/jamiichat/Phone.jsx`), and let its trunk be switched on in `allTrunks`. Its keys go in Convex, never in the page or the code.
3. Set `JAMII_MERCHANT_ID`, so the price of calls goes to Jamii's own wallet.
4. Calls from normal phones: ring the owner of the number (`ownerOf` in `phone/data.ts`). With a diverted SIM the company must send the number that was first called (Diversion header).
5. Ask whether people may show their own proved SIM number when they call out.

6. When it is on, write to the people who tapped "Tell me" (`want` in `ttPhonePrefs`).

## How it works

    Ji Chat (internet) <-> gateway <-> licensed phone company <-> any mobile or landline

- Ji Chat already makes internet calls. What is missing is the **gateway** and a **phone company** behind it.
- **Out:** the person types a number, the gateway calls it, and joins the two. The other side sees a number that we rent.
- **In:** somebody dials a number that we rent. The phone company tells our server, and the server rings the right person in Ji Chat.
- We cannot do it with software alone. Only a licensed company can put a call on the phone network. A box full of SIM cards (a "SIM box") is illegal in Kenya.

## The three ways

| | What | Good | Bad |
|---|---|---|---|
| **1. An API** (start here) | A supplier gives numbers, calls and a browser kit | Weeks, not months. Pay as you use | Price per minute is theirs |
| **2. Our own gateway** | FreeSWITCH or Asterisk on our server, with a line (SIP trunk) from Safaricom, Airtel or Telkom | Cheaper per minute with many calls | A server to run day and night, contracts, fraud |
| **3. Our own licence and numbers** | We are the phone company | Full control | Licence, interconnection, staff |

## Suppliers

| | Kenya out, per minute | In | Number | Browser calls |
|---|---|---|---|---|
| Africa's Talking | KES 2.50 on its price page (a competitor says 4.50 since July 2026) | KES 0.50 (or 1.00) | KES 5,000 once + 2,000 a month, plus VAT | Yes: `africastalking-client`, last updated September 2026 |
| Sautikit | KES 3.00 (another of its pages says 2.50) | free | KES 500 a month plus VAT (another page says 116) | Yes |
| Twilio | USD 0.39 to mobiles | USD 0.024 | USD 16 a month | Yes: `@twilio/voice-sdk` |
| DIDWW, Telnyx | ask | ask | from USD 12 a month | Telnyx: yes |

So: Kenyan numbers through a Kenyan supplier, other countries through Twilio or Telnyx. Our server picks the cheaper one for each number.

## How a person gets calls

A number costs money every month, so not everybody can have one for free.

1. **Free: a Jamii number and a code.** Everybody shares one Jamii number. The caller dials it, types the person's 6-digit code, and Ji Chat rings.
2. **Paid: an own number**, for example KES 700 to 3,000 a month, depending on the supplier.
3. **Business number:** a welcome menu, several staff ringing at once, opening hours, recordings with a warning, missed calls as chats.
4. **Keep the SIM number:** the person turns on call divert at their network to their Jamii number. The network charges them for the divert.

## One number for each person

![How calls work](screenshots/calls-flow.png)
![How Jamii gets numbers](screenshots/calls-numbers.png)

The Communications Authority gives numbers only to licensed operators. Everybody else gets them from such an operator ("secondary assignment").

- **Road A, start here:** a licensed supplier gives Jamii a batch, and allows in writing that we give each number to one user.
- **Road B, later:** an Application Service Provider licence, then an own VoIP block. The Authority's 2020 table: KES 2,500 to apply, then 4,100 a year for 1,000 numbers or 41,000 a year for 10,000 (the search text did not show the currency; confirm it). The numbers must be in use within six months. An operator must connect the block to the other networks. Calls from or to other countries may need a further licence (IGSS).
- **Each number has one owner:** one list, given in one database step, only to verified people (the rules ask for registration of who has a number), and 90 days of rest before it is given again.
- **Divert:** on the SIM, `**21*number#` for all calls, `**61*number#` for no answer, `**62*number#` when it is off, `##002#` to stop. With all calls diverted, a missed call must go to voicemail, never back to the SIM.

## Ringing when the app is closed

This is the hard part. Jamii is a website that can be installed. A website cannot ring like a phone on a locked iPhone, and not reliably on Android. For real ringing we need small Android and iPhone apps around Jamii. Until then: a notification, then voicemail, or pass the call on to the person's SIM (that costs one more call).

## Money

- Prepaid from the Jamii Wallet. The price per minute is shown before the call, and the call stops when the credit ends.
- Example: cost 2.50 + 0.25 for the browser side = KES 2.75. Sold at KES 4 this leaves KES 1.25 a minute, before tax.

## Fraud

Criminals use such services to call expensive numbers that pay them. From day one: verified people only, a daily limit, only countries that we switched on, expensive numbers blocked, one call at a time, and an automatic stop with a message to the owner.

## The law (ask an advocate)

- A guideline of the Communications Authority says a local company that offers calls from a smartphone or computer to phone networks needs an **Application Service Provider licence**.
- Its yearly fee is 0.4% of the income from it, at least KES 80,000. A private guide says KES 5,000 to apply and KES 100,000 for 15 years. Check this with the Authority.
- Ask whether we may start under the supplier's licence.
- The app cannot replace a phone for emergency calls (999, 112). It must say so.

## Order of work

1. Choose the supplier, get a written price and one test number.
2. Calls out to Kenya, paid from the wallet, for verified people. About all of it fits what Ji Chat has now.
3. The shared number with codes. Then own numbers for businesses, which will pay for them first.
4. Other countries.
5. Android and iPhone apps that ring.
6. Our own gateway, when the calls are many enough to pay for it.

## The calling page and Status

- `/chat/calls`: Recent (missed, video, cellular), Contacts, Keypad, Voicemail. The green button in Ji Chat opens it. With more than one number, the line to call from is chosen on top and remembered on that phone.
- Contacts are private (`ttChatContacts`, `convex/jamii/chat/contacts.ts`). They come from the phone's own chooser where the browser has one, from a `.vcf` file, or typed. No browser hands over the whole list by itself.
- SMS, WhatsApp and a normal call open the phone's own apps. Missed calls of the SIM card cannot be seen by a website.
- `/chat/status` (`convex/jamii/social/stories.ts`): mine, contacts (only when both saved each other), people followed, businesses and stations followed, then what CBI suggests. One advert after every five (place `status`). `ttChatPresence.statusTo` says who sees a person's own.

## Internet calls: hosts, recording, sound

- **Host:** the person who started the call, whoever they make a host, and a group's owner and admins when they join. If the last host leaves, the first person still in the call becomes one. A host can mute one or all, remove (no way back into that call), use a waiting room, lock, let only hosts speak or share a screen, and end the call for all. Checked on the server (`chat/calls.ts`); the phones of the others also silence a muted person.
- **Recording:** starts only when everybody in the call said yes. People who come later must agree first. One "No" at any time stops it. The file is made on the phone of the person who asked (`record.js`) and never sent to Jamii; the chat gets one line that says who recorded.
- **Loudspeaker:** shown only where the phone lets a website choose. iPhone does not.
- **Size:** up to 16 people, everybody connected to everybody. Each phone sends smaller video when there are more people. For big video meetings a video server (SFU) is needed.
