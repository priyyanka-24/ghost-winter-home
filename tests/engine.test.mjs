import { act, assess, eta, learn, fresh, compare, scenes } from "../engine.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { handler } from "../server.mjs";
const scene = (id) => {
  let s = fresh();
  act(s, ["scene", 0, id]);
  return s;
};
test("thermal forecast and stop", () => {
  let s = fresh(),
    b = s.rooms[1],
    n = eta(b, s.out);
  act(s, ["warm", 1, 24]);
  act(s, ["tick", 0, n - 1]);
  assert(b.temp < 24 && b.temp > 16);
  act(s, ["tick", 0, 1]);
  assert(!b.on && b.temp >= 24);
});
test("scheduled start", () => {
  let s = fresh();
  act(s, ["schedule", 1, 24, 40]);
  act(s, ["tick", 0, 2]);
  assert(!s.rooms[1].on);
  act(s, ["tick", 0, 38]);
  assert(s.rooms[1].temp >= 23.5);
});
test("90 min timeout", () => {
  let s = fresh(),
    r = s.rooms[0];
  r.on = true;
  r.run = 89;
  act(s, ["tick", 0, 1]);
  assert(!r.on);
});
test("sensor missing", () => {
  let s = fresh();
  s.rooms[0].temp = null;
  assert.throws(() => act(s, ["warm", 0, 21]));
  assert.equal(assess(s).score, null);
});
test("invalid tools and targets", () => {
  for (let a of [
    ["warm", 1, 30],
    ["warm", 1, "20"],
    ["warm", 9, 21],
    ["eval"],
    ["ask", 0, {}],
    ["tick", 0, -5],
  ])
    assert.throws(() => act(fresh(), a));
});
test("seeded baseline", () => {
  assert.deepEqual(learn(), learn());
  assert.equal(learn().days.length, 30);
});
test("weekend", () => assert(learn(0, true).wake > learn().wake));
test("away", () => assert(!assess(scene(3)).trigger));
test("guest", () => assert(scene(5).guest && scene(5).tracks.length === 2));
test("outages", () => {
  for (let i of [6, 7, 14, 16]) assert.equal(assess(scene(i)).score, null);
});
test("anonymous movement cannot resolve", () => {
  let s = scene(11);
  act(s, ["move", 3]);
  assert.equal(s.phase, "Demo caregiver notified");
});
test("caregiver acknowledgement separate", () => {
  let s = scene(13);
  assert(!s.confirmed);
  act(s, ["ok"]);
  assert(s.confirmed);
});
test("countdown", () => {
  let s = scene(10);
  assert(s.deadline);
  act(s, ["tick", 0, 5]);
  assert.equal(s.phase, "Demo caregiver notified");
});
test("deduplicate help", () => {
  let s = scene(12);
  act(s, ["help"]);
  assert.equal(s.log.filter((x) => x.includes("notified")).length, 1);
});
test("override", () => {
  let s = fresh();
  act(s, ["stop", 1]);
  act(s, ["tick", 0, 50]);
  assert.equal(s.rooms[1].energy, 0);
});
test("assistant", () => {
  let s = fresh();
  act(s, ["ask", 0, "bedroom garam kar do"]);
  assert(s.rooms[0].on);
  act(s, ["ask", 0, "cancel that"]);
  assert(!s.rooms[0].on);
});
test("simulation and fair experiment repeatability", () => {
  scenes.forEach((_, i) =>
    assert.deepEqual(compare(scene(i)), compare(scene(i))),
  );
});
async function post(args, cookie, id = randomUUID()) {
  return handler({
    requestContext: { http: { method: "POST" } },
    rawPath: "/demo",
    headers: { "content-type": "application/json" },
    cookies: [cookie],
    body: JSON.stringify({ id, args }),
  });
}
test("no unauthenticated edits", async () =>
  assert.equal((await post(["help"])).statusCode, 401));
test("duplicate request and isolated households", async () => {
  let c = (await post(["join"])).headers["set-cookie"],
    id = randomUUID();
  await post(["light", 1], c, id);
  assert(JSON.parse((await post(["light", 1], c, id)).body).rooms[1].light);
  assert(!JSON.parse((await post(["join"])).body).rooms[1].light);
});
test("concurrent room changes", async () => {
  let c = (await post(["join"])).headers["set-cookie"];
  await Promise.all([post(["warm", 0, 23], c), post(["warm", 1, 24], c)]);
  let s = JSON.parse((await post(["poll"], c)).body);
  assert(s.rooms[0].on && s.rooms[1].on);
});
const ask = (s, q) => act(s, ["ask", 0, q]);
test("follow up temperature", () => {
  let s = fresh();
  ask(s, "warm the bedroom to 21 degrees");
  ask(s, "two degrees warmer");
  assert.equal(s.rooms[0].target, 23);
});
test("carry over room only after confirmation", () => {
  let s = fresh();
  ask(s, "warm the bathroom to 23");
  ask(s, "what about bedroom?");
  assert(!s.rooms[0].on);
  ask(s, "yes");
  assert.equal(s.rooms[0].target, 23);
});
test("away needs consent", () => {
  let s = fresh();
  ask(s, "I am going out for two hours");
  assert(!s.away);
  ask(s, "yes");
  assert.equal(s.away, s.t + 120);
});
test("casual ok does not resolve an incident", () => {
  let s = scene(11);
  ask(s, "okay");
  assert(!s.confirmed);
  ask(s, "I am okay");
  assert(s.confirmed);
});
test("negation and bounds", () => {
  let s = fresh();
  ask(s, "don't heat the bedroom");
  ask(s, "heat bedroom to 29 degrees");
  assert(!s.rooms[0].on);
});
test("outage response", () => {
  let s = scene(7);
  assert.match(ask(s, "warm the bedroom"), /sensor/);
});
test("speech pattern", () => {
  let s = fresh();
  ask(s, "mujhe pandrah minute mein nahana hai");
  assert.equal(s.rooms[1].ready, s.t + 15);
});
test("no help false positive", () => {
  let s = fresh();
  ask(s, "can you help with the heating?");
  assert.equal(s.phase, "Normal");
});

test("open questions stay conversational", () => {
  for (let q of [
    "Why is snow white?",
    "Tell me a warm winter story",
    "Explain how a heater works",
    "How can I make soup?",
    "Write a poem about the bedroom",
    "Can you tell me about cold weather?",
  ]) {
    let s = fresh();
    ask(s, q);
    assert.equal(s.chat[0][1], "clarify");
    assert(!s.rooms.some((r) => r.on));
  }
});
test("morning and bedtime control virtual lighting", () => {
  let s = fresh();
  act(s, ["routine", 0, "morning"]);
  assert(s.rooms[1].light);
  act(s, ["routine", 0, "night"]);
  assert(s.rooms.every((r) => !r.light));
});
