# Jamii Live: analysis and plan

## What changed from the uploaded app

| Before | Now |
|---|---|
| Hercules sign-in and hosting | Google sign-in, website on Google Cloud Run |
| Old Convex deployment, and an older Express/PostgreSQL server | One new Convex deployment for this repository |
| KSh 1 payment to check a phone number | WhatsApp code through Reawap |
| A separate SasaPay wallet for every person | Jamii Wallet: a ledger in Convex over one Olefi collection account |
| Tiptap, SasaMarket, Sasa Events, TipChat, Tap Store … | Jamii, Jamii Market, Jamii Events, Jamii Chat, Jamii Store … |

The screens, apps and features are the uploaded ones.

## Sign-in and PIN

1. **Google** says who the person is.
2. **WhatsApp code** (Reawap) proves the phone number. Once only. The Google account decides which account opens: one phone can have up to 10 accounts. The first has the phone number, the others the same number and two more digits (02 to 10). Messages and M-Pesa prompts go to the phone.
3. **PIN**, 4 to 6 digits. It opens the app after 5 minutes without use and approves payments.

*Change PIN* is in Me → Profile & sign-in. *Forgot PIN* needs Google and a new WhatsApp code.

![Sign-in](screenshots/1-sign-in.png)
![PIN](screenshots/2-pin.png)

## Money

- All customer money sits in the one Olefi account. Convex keeps a double-entry book of how much belongs to each person, shop and order.
- **Add money**: Olefi sends an M-Pesa prompt; the wallet grows only when Olefi confirms.
- **JiTap / JiPay between Jamii Wallets**: only the book moves, at once and free.
- **Take out**: the amount leaves the wallet first, then Olefi sends it. If Olefi says it failed, it goes back. If Olefi does not answer clearly, Jamii keeps asking and never refunds by guess.
- **Market orders, auctions and rides**: held in the book until the buyer confirms.
- Admin → Jamii Pay → *Wallets* shows how much must be in the Olefi account. Compare it with Olefi's own balance.
- Test, sandbox and live money are separate books and never mix.

![Jamii Wallet](screenshots/3-jamii-wallet.png)
![Admin](screenshots/5-admin.png)
![Apps](screenshots/4-apps.png)

## Not in this version

- Taking money out to a bank account, and looking up what is due on a KPLC or water bill (Olefi's interface here has neither).
- The KSh 1 name check. A name gets its tick when an admin approves the person's ID photos.

## Before real money

- **Licence.** Holding other people's money in one account may need a Central Bank of Kenya licence, or a written agreement with Olefi that covers it. Ask a lawyer and Olefi first.
- **Terms and Privacy** (`src/pages/Legal.jsx`) now describe the one Olefi account. A Kenyan advocate should check them.
- Try Olefi's sandbox, then one small real payment in and out, before opening it to everybody.
