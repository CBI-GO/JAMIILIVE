# Accounts

- **Jamii Home** is the person's own account: phone number, username, likes, wallet, chats.
- **Each business is an account by its own.** It has its own wallet, name, staff, papers and email. All its QR codes, tills and links pay into its own wallet, never into the owner's. Approving a business does not touch the owner's email.
- `/accounts` lists them and starts a new one of nine types: creator, shop, hotel and food, transport, school, health, professional, media station, county/church/group. `convex/jamii/business/accounts.ts` says which kinds belong to each type.
- The person's own profile comes first (phone, username, likes). The server checks it.
- `/accounts/setup/:id`: four steps, saved after each one. Sending opens the business at once for preparing; it takes money only after an admin accepts its papers. At most three wait at a time.
- The round button at the top of every page switches between "me" and each business.
- `/admin/accounts`: how many of each type are open or waiting, and at which step people stop.
- Business papers are kept.
