# Jamii Live: what is there, what is missing

How this was checked: every fixed page was opened on a phone screen as a member and as the owner, and the business pages as real test businesses; every link and every server call in the code was compared with the pages and server routes that exist; then each area was searched for the parts listed here. "Missing" means it was not found in the code.

![Home](screenshots/home-tv.png)
![Ji Chat, Make Home yours, Free TV stations](screenshots/ji-chat.png)

## 1. Before opening to the public

1. **Demo data off.** It is still on, and since the strip on top was removed, only Home says "Sample numbers".
2. **One real WhatsApp code** received on a phone.
3. **Olefi keys**, then one small real payment in and one out. Until then all money is test money.
4. **Licence** answer from Olefi or the Central Bank, and an advocate's check of Terms and Privacy.
5. **Own web address** (domain), then save it in Google sign-in, Reawap and Olefi.
6. **Database backups.** No backup is set up in the code; switch on Convex backups.
7. ~~Error alerts~~ **Done.** When a screen breaks or the server fails, the owner gets a notice and it is listed in Owner, Error alerts. Jobs that run on a timer are not covered yet.
8. **Kiswahili.** The common words are on every screen; long texts are still English. A native speaker has not checked it.
9. **Chat Mail** needs the domain and the mail host: [CHATMAIL.md](CHATMAIL.md).
10. **Android and iPhone apps.** Jamii is a website that can be installed. Calls cannot ring properly on a locked phone without real apps.

## 2. People (roles)

| Person | Today | Missing |
|---|---|---|
| Visitor | Home, TV, market, events | Pages made for Google search, and a picture when a link is shared |
| Member | Wallet, chat, Onea, market, travel, events, jobs | Taking money out to a bank; airtime as its own page |
| Child or student | Family pay, school portal, age limits on films | A kids mode for the whole app (chat, Onea, Live) |
| Parent | School view, fees, pick-ups | One page with all children in different schools |
| Seller | Shop, stock, orders, returns | Sales advice and advertising they manage themselves |
| Business owner and staff | Till, ERP, roles, payroll | Tax invoices sent straight to KRA eTIMS (needs KRA approval) |
| Driver and courier | Rides, parcels, history | Papers that remind before they expire |
| Truck owner | Nothing of their own | Loads board: post a load, get offers, track it |
| Agent | Register, swap cards, growth | Cash in and cash out (needs the licence) |
| Creator and presenter | Studio, sounds, leaders | Tips, subscriptions, an earnings page |
| Doctor and patient | Hospital bills, lab and pharmacy screens | Patient page: book a doctor, visits, results, prescriptions |
| Landlord and tenant | Nothing of their own | Houses, rent due, receipts, repairs, deposits |
| Fundi and home services | Listed in market and profiles | Ask for a price, book, pay when the work is done |
| Teacher | Timetable, marks, roll call, homework | Online lessons and tests for students |
| Chama, SACCO and church member | The leader's tools | The member's own page: what I paid, what I owe, loans, minutes |
| Farmer | Co-op deliveries and payments | Prices by town, farm inputs, vet visits |
| County officer | Permits, parking, enforcement | Citizen reports with a photo and an answer |
| Moderator | **Done.** Sees only reports. The owner adds them in Owner, Reports, Moderators | A daily summary, and answers ready to use |
| Insurer and lender | Partner list | Their own login: claims, policies, repayments |

## 3. Pages missing, area by area

1. **Ji Chat**: automatic backup of all chats (one chat can be exported today), and a PIN lock for one chat.
2. **Wallet**: bank withdrawal, airtime and data.
3. **Jamii Market**: group buying (many people, lower price).
4. **Jamii Live**: tips for people who are live, subtitles.
5. **Jamii Events**: a waiting list when tickets are sold out.
6. **GetGo**: report a stay, loads for trucks.
7. **Onea**: earnings for creators.
8. **Jobs**: a CV made from the profile, interview times.
9. **Netiplay**: kids profile, paying for a film.
10. **Health, Rent, Fundi, Loads**: four new areas (see roles above).
11. **Help**: written answers that can be searched, and a page showing whether Jamii, M-Pesa and WhatsApp work right now.

## 4. What every area should have

| | Chat | Onea | Market | Live | Events | GetGo | Jobs | Netiplay |
|---|---|---|---|---|---|---|---|---|
| Report button | yes | yes | yes | yes | yes | yes | yes | yes |
| Pay with JiPay | yes | n/a | yes | n/a | yes | yes | n/a | **no** |

Rules for all of them, old and new:

1. **Report**: done, one button and one list. **Block** in the same place everywhere is next; today it is in Ji Chat.

   ![Reports](screenshots/reports.png)

2. **Chat button** (Ji Chat) to the seller, driver, organiser or employer.
3. **Share** with a picture and title that WhatsApp can show.
4. **Global Search** finds it.
5. **Follow or save**, and a notice when something changes.
6. **Receipt and refund** for everything paid.
7. **Verified tick** with the same meaning everywhere.
8. **Works on slow internet**: the last seen page opens offline.
9. **Kiswahili and English.**
10. **Empty page that helps**: what to do first, never a blank.
11. **Numbers for the owner**: used today, sold today, reports open.
12. **Off switch** in admin for every area. Today it covers only the newer parts.

## 5. Order of work

1. **Safe to open**: section 1. The report button everywhere, the moderator role and error alerts are done.
2. ~~Easy to find and share~~ **Done**: pictures on shared links, pages for Google, Kiswahili. Chat Mail is built and waits for its host.
3. **Daily money**: airtime, bank withdrawal, chama and SACCO member page, rent.
4. **New earners**: creator tips, fundi booking, loads for trucks.
5. **Health and learning**: patient page, online lessons.
6. **Calls to normal phones**: [CALLS.md](CALLS.md).

## 6. Ideas to beat the big apps

First the three things nobody else in Kenya can copy quickly, because they need everything in one app:

1. **Pay inside everything.** A price in a chat, an email, a video or a live show has a JiTap button, and the receipt lands in the same place.
2. **One trust score.** Paid orders, kept bookings and verified ID make one score that a landlord, an employer, a SACCO or a buyer can ask to see, only with the person's yes.
3. **Pay when it arrives, for everybody.** Market, jobs, fundis, rent and rides hold the money until both sides say it is done. This needs a licensed partner who holds it.

| Against | What they do well | What would beat them |
|---|---|---|
| WhatsApp, Telegram | Everybody is there, light | Bring chats in with one file, group kitty with a clear list of who paid, chat orders that become real orders, works on very slow internet, Kiswahili and Sheng voice notes turned into text |
| M-Pesa, Airtel Money, banks | Agents everywhere, trusted | Take back a wrong payment within a minute, show the full cost before paying, split a bill, automatic saving from each payment, one list of all subscriptions with a stop button, a warning before paying a reported number |
| TikTok, YouTube, Facebook | The feed, creators earn | Tips from the first follower, buy what is in the video, pay-per-lesson videos, data-saving mode that shows how much a video costs in bundles, free TV beside the feed |
| Jumia, Kilimall, Jiji | Range, delivery | Real nearby stock from the shops' own tills, compare price per kilo, neighbours buy together for a lower price, inspection by a rider before paying, video call with the seller |
| Uber, Bolt, inDrive, SafeBoda | Fast pick-up | Matatu and boda in one trip and one payment, women-only choice, share the trip with family by itself, lower commission shown openly to drivers, fuel and insurance paid by the day |
| Glovo, Uber Eats | Delivery in minutes | Table, kitchen and delivery from the same till, office lunch orders where each pays their part, kibandas included |
| Ticketsasa, Mookh | Ticket sales | Resale at the same price or less so that nobody cheats, pay in small parts before the day, transport to the event with the ticket |
| LinkedIn, BrighterMonday, Fuzu | Companies, CVs | Work for today near you, paid the same evening; CV from real work done in Jamii; fake jobs that ask for money are blocked |
| Netflix, Showmax, Citizen, DStv | Films, sport | Pay per match or per day, watch together with chat, local producers get their share the same week |
| Gmail, Outlook | Reliable, big storage | One name for mail, chat and money; the sender's ID is checked; pay an invoice in the mail; team mailbox without extra price |
| Booking.com, Airbnb | Trust, choice | Pay in parts, bus and room together, small lodges that are on no other app |
| QuickBooks, Odoo, Square | Books, till | Works without internet and catches up later, eTIMS receipts, tax and payroll in the price, stock ordered from the supplier with one tap |
| Schools and hospitals systems | Depth | The parent pays, reads the results and gets the bus time in the app they already use |

What decides it in the end is not the number of functions: opens in under three seconds on a cheap phone, never loses money, a person who answers when something goes wrong, and one town where everybody uses it before going to the next one.
