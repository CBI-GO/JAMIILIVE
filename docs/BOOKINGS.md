# Bookings

`/bookings`: one place for everything that can be booked. Server: `convex/jamii/book`. Screens: `src/pages/bookings`.

| Address | What |
| --- | --- |
| `/bookings` | Search, categories, slides, open now, short videos, a row for each category, everything |
| `/bookings/c/:cat` | A category with its own search, tabs (For you, New, Popular, Near me, Offers, Saved) and filters |
| `/bookings/i/:id`, `/bookings/by/:id` | One place with its rooms, days and rates; the business behind it |
| `/bookings/search`, `/saved`, `/mine` | Search in bookings only; hearts; bookings with their codes |
| `/merchant/bookings` | The desk of a business: days, check-in by code, what it offers, reviews |
| `/admin/bookings` | Problems, the fees and hours, the deposit range, the terms, what is listed |

**Categories** are in `cats.ts`. Travel, events, professionals and health show what GetGo, Jamii Events and Professionals already hold; the other eleven are `ttBookItems`.

**Money.** The client pays from the Jamii Wallet with a PIN. Jamii holds it and pays the business, less Jamii's share, after the service. Homes and land take no payment: only the viewing is booked. A new product takes a deposit; the rest is paid when it is ready.

**Cancelling.** Free for the first hours after booking, then a small fee, then a bigger one in the last hours. Not coming counts as the last hours. If the business cancels, or closes nothing within 7 days, everything goes back. Admin sets every number; a booking keeps the rules it was made with.

**No double selling.** Free places are counted inside the same transaction that saves the booking.

**Terms.** A booking or a meeting needs `agree: true` and the version of the terms the client saw; older terms are refused. Every other payment passes the tick in `src/lib/agreed.js`, kept on the phone until the terms change. Registration needs the tick too.

**Examples.** `demo.ts` makes at least 30 in every category while demo data is on. They are marked "Example", can be tried, and move no money. Turning demo data off removes them.
