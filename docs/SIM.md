# Jamii SIM (practice) and ID photos

**Practice only.** The owner and the people they choose (`/admin/sim`) can walk through joining with a Jamii SIM. Nobody else sees it. A practice number is kept in `ttSims`, not with the real free numbers, so nothing can call it.

Steps (`convex/jamii/phone/sim.ts`, the server decides which one is next): eSIM or SIM card, 18 or older → last 6 digits (5 tries a day, then one we offer) → card number (SIM card only; typed or scanned, check digit) → ID check with sample people (no camera, nothing saved) → second number with a WhatsApp code → username, wallet → QR code and PUK behind the PIN.

What a phone company would send us, and all we keep: first and last name, and the ID as `1*****78`.

**Customer care** (`/sim/care`, admins and moderators): the staff write the number and the reason; a code goes to the person's second number; with it the SIM is open to that member of staff for 15 minutes. They can block it, open it again or make new codes; they cannot change the second number. Every visit is in `ttSimLog`, and the person sees it and gets a notice. The person can block their own SIM at any time without a PIN.

**Real ID photos** (`POST /w/wallet/kyc`) are closed until the owner writes the data protection registration number in `/admin/sim`. When an admin answers, the photos of a person are deleted and the ID number is hidden. Papers of a business are kept.
