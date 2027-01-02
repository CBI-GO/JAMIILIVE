/** Timed jobs. Times are UTC: 05:12 UTC is 08:12 in Nairobi. Each job is safe to run twice. */
import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.daily("old error reports", { hourUTC: 0, minuteUTC: 19 }, internal.jamii.care.errors.sweep, {});
crons.interval("expire payment links", { hours: 1 }, internal.jamii.business.data.expireLinks, {});
crons.interval("close temporary collections", { hours: 1 }, internal.jamii.business.collections.closeExpired, {});
crons.daily("repeat payments due today", { hourUTC: 5, minuteUTC: 12 }, internal.jamii.business.public.runMandates, {});
crons.daily("hide old patient names", { hourUTC: 23, minuteUTC: 17 }, internal.jamii.bills.data.anonymise, {});
crons.interval("clear bill screen updates", { minutes: 30 }, internal.jamii.bills.data.clearEvents, {});
crons.daily("remind people about bills", { hourUTC: 6, minuteUTC: 23 }, internal.jamii.admin.general.billReminders, {});
crons.interval("market auctions and orders", { minutes: 1 }, internal.jamii.market.data.tick, {});
crons.interval("drivers who went quiet", { minutes: 5 }, internal.jamii.travel.jobs.quiet, {});
crons.interval("live streams left open", { minutes: 30 }, internal.jamii.social.live.closeOld, {});
crons.interval("shared ticket income", { hours: 1 }, internal.jamii.business.tickets.payShares, {});
crons.daily("insurance and pension payments", { hourUTC: 4, minuteUTC: 10 }, internal.jamii.cover.daily.collect, {}); // 7:10 in Nairobi
crons.daily("demo data stays fresh", { hourUTC: 0, minuteUTC: 41 }, internal.jamii.more.data.demoFresh, {});
crons.interval("scheduled studio posts", { minutes: 10 }, internal.jamii.social.studio.publishDue, {});
crons.interval("push notifications to phones", { seconds: 20 }, internal.jamii.core.pushSend.run, {});
crons.interval("jamiichat scheduled and disappearing messages", { minutes: 1 }, internal.jamii.chat.data.tick, {});
crons.interval("jamiichat calls nobody answered", { seconds: 30 }, internal.jamii.chat.calls.tick, {});
crons.interval("programme reminders", { minutes: 5 }, internal.jamii.social.studio.sendProgrammeReminders, {});
crons.daily("leaders: badges for yesterday, last week, last month", { hourUTC: 21, minuteUTC: 10 }, internal.jamii.social.leaders.award, {}); // 00:10 in Nairobi
crons.daily("leaders: forget old once-a-day view marks", { hourUTC: 1, minuteUTC: 37 }, internal.jamii.social.stats.clean, {});
crons.interval("forget old saved answers (idempotency)", { hours: 1 }, internal.jamii.accounts.idemSweep, {});
crons.interval("hub reminders", { minutes: 5 }, internal.jamii.hub.sendHubReminders, {});
// Batches 5–16
crons.interval("jamiichat message reminders", { minutes: 5 }, internal.jamii.plus.chat.sendChatReminders, {});
crons.daily("job alerts", { hourUTC: 4, minuteUTC: 37 }, internal.jamii.plus.social.sendJobAlerts, {}); // 7:37 in Nairobi
crons.daily("daily automation rules", { hourUTC: 4, minuteUTC: 3 }, internal.jamii.plus.automation.runDaily, {}); // 7:03 in Nairobi
// money and messages
crons.interval("whatsapp messages that got stuck", { minutes: 1 }, internal.jamii.core.reawap.tidy, {});
crons.daily("does the Jamii Wallet book add up", { hourUTC: 22, minuteUTC: 23 }, internal.jamii.core.ledger.check, {}); // 01:23 in Nairobi
crons.interval("chat mail: fetch new mail, send what waits", { minutes: 1 }, internal.jamii.mail.data.tick, {});
crons.daily("chat mail: empty old spam and trash", { hourUTC: 0, minuteUTC: 53 }, internal.jamii.mail.data.sweep, {});
crons.interval("phone calls that were left open", { minutes: 1 }, internal.jamii.phone.data.tick, {});
crons.daily("permits and licences about to end", { hourUTC: 5, minuteUTC: 34 }, internal.jamii.business.data.remindPapers, {}); // 8:34 in Nairobi
crons.interval("bookings: hotels, tables, tours", { minutes: 5 }, internal.jamii.book.data.tick, {});
crons.daily("bookings: new products that arrive", { hourUTC: 6, minuteUTC: 17 }, internal.jamii.book.data.arrivals, {});
crons.interval("demo: new examples", { minutes: 5 }, internal.jamii.more.data.demoCatchUp, {});
crons.interval("bookings: reminders and paying what is done", { minutes: 5 }, internal.jamii.pros.data.tick, {});
crons.interval("adverts that ended, endorsements to pay", { hours: 1 }, internal.jamii.adverts.data.tick, {});
crons.interval("cbi: new clips from the open channels of stations", { minutes: 20 }, internal.jamii.cbi.wire.collect, {});
crons.daily("forget old call records and answered legal requests", { hourUTC: 1, minuteUTC: 7 }, internal.jamii.care.legal.sweep, {});
export default crons;
