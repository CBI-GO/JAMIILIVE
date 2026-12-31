# Bookings, adverts, news and numbers

What was added, where it lives, and what is still closed.

| Part | Pages | Server |
|---|---|---|
| Business papers and checks | `/business/apply`, `/merchant/papers`, `/merchant/fund` | `convex/jamii/business/` |
| Professionals and bookings | `/pros`, `/pros/:id`, `/pros/bookings`, `/merchant/practice`, `/admin/bookings` | `convex/jamii/pros/` |
| Adverts and endorsements | `/ads`, `/ads/new`, `/ads/endorse`, `/market/ads`, `/live/c/:id/adverts`, `/admin/adverts` | `convex/jamii/adverts/` |
| News, newsroom, day sheet, podcasts | `/news`, `/news/desk`, `/live/c/:id/air`, `/podcasts`, `/admin/press` | `convex/jamii/news/` |
| Numbers, voicemail, switchboard | `/chat/numbers`, `/chat/menu/:chatId`, `/chat/leave/:chatId` | `convex/jamii/voice/` |
| SMS and WhatsApp plans (opens soon) | `/merchant/messages` | `convex/jamii/voice/` |
| Search: spelling, suggestions, counties | `/search` | `convex/jamii/social/feed.ts`, `spell.ts` |
| Quick AI features | the squares button in Quick AI | `convex/jamii/ai/features.ts` |

## Money

Every booking, advert and endorsement is paid from a Jamii Wallet with the PIN and held until the work is done. What is not used goes back. Jamii keeps 5% of a booking, 20% of a station advert and 10% of an endorsement (`SHARE` in `convex/jamii/core/house.ts`). Prices for one day on Jamii are changed in `/admin/adverts`.

Jamii's share goes to the wallet of the business named by `JAMII_MERCHANT_ID`. Until that is set it waits in the suspense account, where the owner sees it.

## Rules worth knowing

- A new business opens at once but sells only after an admin has checked its papers.
- An advert waits for an admin; a station can also refuse it. The business gets that money back.
- A paid post always says "Paid partnership".
- A story that was corrected keeps the correction in view.
- A live report updates by itself every 15 seconds.
- Quick AI answers customers only from what the business wrote, and says so.

## Adding a feature to Quick AI

Add one line to `FEATURES` in `convex/jamii/ai/features.ts`. The panel and the assistant both read it.
