import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

/** Runs public/sw.js with a pretend browser and taps a notice. Returns where it went. */
async function tap(link, windows) {
  const on = {}, went = [];
  const clients = { matchAll: async () => windows.map((url) => ({ url, focus: async () => ({ navigate: async (to) => went.push(["same", to]) }) })), openWindow: async (to) => went.push(["new", to]) };
  const self = { addEventListener: (k, f) => { on[k] = f; }, clients };
  new Function("self", "caches", "location", readFileSync("public/sw.js", "utf8"))(self, {}, { origin: "https://j.app" });
  let done; on.notificationclick({ notification: { close() {}, data: { link } }, waitUntil: (p) => { done = p; } }); await done;
  return went[0];
}
test("a notice opens inside the installed app, without the browser's bar", async () => {
  expect(await tap("/bookings/mine", [])).toEqual(["new", "/x/jamii/bookings/mine"]);
  expect(await tap("/chat/1", ["https://j.app/x/chat/chat"])).toEqual(["same", "/x/chat/chat/1"]);
  expect(await tap("/bookings", ["https://j.app/live", "https://j.app/x/jamii/"])).toEqual(["same", "/x/jamii/bookings"]);
  expect(await tap("/bookings", ["https://j.app/live"])).toEqual(["same", "/bookings"]);
  expect(await tap("/x/onea/onea", [])).toEqual(["new", "/x/onea/onea"]);
});
