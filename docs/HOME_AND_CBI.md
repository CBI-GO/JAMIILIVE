# The guest page, Home styles and CBI

**CBI** (Central Business Intelligence) is what decides the order of things for each person. Today it is a set of clear rules, not a language model.

| What | Where |
|---|---|
| Order of the guest page | `PLAN` in `src/pages/Guest.jsx` |
| The blocks (stories, clips, auctions, posts …) | `src/home/blocks.jsx` |
| The 17 Home styles, their tools and blocks | `src/home/styles.js` (ids also in `STYLES`, `convex/jamii/cbi/rules.ts`) |
| Choosing interests and a style, "What CBI knows" | `src/pages/MyHome.jsx` (`/my-home`, `/cbi`) |
| Pages a visitor must join for | `JOIN_FIRST` in `src/App.jsx`. The first page of a visit stays open, so shared links and payment links work |
| Stations and shows | `SOURCES` in `convex/jamii/cbi/rules.ts` |

## Clips
Every 20 minutes `cbi/wire.ts` reads the public YouTube feed of each channel in `SOURCES` and keeps title, link, name and time. Nothing is copied: a clip plays in YouTube's own player with the station's name on it. News goes after 4 days, shows after 30. Take a channel out of `SOURCES` and it is gone at the next round.

## How CBI learns
What a person opens, watches, likes, hides and chooses becomes points per subject (`ttSocialInterests`). Points halve every 30 days. About one clip in eight is something new on purpose. Violent headlines stay off the first screen.
It does not guess health, religion or politics from anything else, and adverts do not use them. A person sees their points at `/cbi` and can start again. Deleting the account deletes them.

## Adverts
`convex/jamii/cbi/adverts.ts` ranks every advert in Jamii: fit, quality (how often it is opened), a little for the price, and a turn for those shown least. A person sees one advert at most 3 times a day (`/admin/cbi` changes it) and never again after "Hide this advert". Politics, religion and health cannot be chosen and are never used. The advertiser sees totals only.

## "Why am I seeing this?"
`GET /feed/why` gives only the reasons that were really used. In the feed every 8th card is something new for the person.

## The owner's page
`/admin/cbi`: what people like (only when 5 or more share it), advert results, the two rules, and a switch for each station. Off means its clips are gone at once.
