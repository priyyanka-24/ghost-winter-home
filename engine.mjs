export const names = [
  "Bedroom",
  "Bathroom",
  "Living room",
  "Kitchen",
  "Entrance",
  "Hallway",
];
export const scenes = [
  "Winter morning",
  "Sunday lie-in",
  "Cold night",
  "Leave home",
  "Unexpected return",
  "Guest arrives",
  "Sensor failure",
  "Internet outage",
  "Heater failure",
  "Possible fall",
  "Missed morning",
  "Second occupant",
  "Request help",
  "Caregiver acknowledgement",
  "Power outage",
  "Vacation",
  "Tracking lost",
];
export function learn(profile = 0, weekend = false) {
  let seed = 83 + profile,
    rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let days = Array.from({ length: 30 }, (_, i) => {
    let off = i % 7 >= 5,
      w =
        [420, 390, 450, 840][profile] +
        (off ? 50 : 0) +
        Math.round(42 * rand() - 21);
    return {
      off,
      w,
      events: [
        [w, 0, "Lamp"],
        [w + 10 + Math.floor(rand() * 10), 1, "Geyser"],
        [w + 35 + Math.floor(rand() * 15), 3, "Kettle"],
        [w + 55, 2, "TV"],
        [w + 90, rand() < 0.65 ? 4 : 3, "Motion"],
        [w + 370, 3, "Fridge"],
        [w + 525, 2, "TV"],
        [w + 860 + Math.floor(rand() * 35), 0, "Lights out"],
      ],
    };
  });
  let sample = days.filter((d) => d.off === weekend),
    mean = (a) => Math.round(a.reduce((x, y) => x + y, 0) / a.length);
  let trace = sample[0].events.map(([, room, label], i) => {
    let a = sample.map((d) => d.events[i][0]);
    return [
      mean(a),
      i === 4 &&
      sample.filter((d) => d.events[i][1] === 4).length < sample.length / 2
        ? 3
        : room,
      label,
      Math.max(...a),
      Math.min(...a),
    ];
  });
  return {
    days,
    trace,
    wake: trace[0][0],
    sleep: trace.at(-1)[0],
    gap: mean(sample.map((d) => (d.events.at(-1)[0] - d.w) / 7)),
  };
}
export function fresh(profile = 0, weekend = false) {
  let model = learn(profile, weekend),
    t = model.wake - 25;
  return {
    profile,
    weekend,
    model,
    t,
    out: 9,
    tariff: 8,
    speed: 0,
    limit: 5,
    away: 0,
    guest: false,
    delay: 0,
    eco: false,
    auto: true,
    log: [],
    chat: [],
    phase: "Normal",
    tracks: [0],
    last: t,
    seen: [],
    rooms: names.map((name, i) => ({
      name,
      temp: [21, 16, 19, 18, 15, 17][i],
      target: i === 1 ? 24 : 22,
      p: 1.8 + i * 0.08,
      k: 0.021 + i * 0.002,
      c: 0.075 + i * 0.01,
      beat: t,
      on: false,
      run: 0,
      energy: 0,
    })),
  };
}
export const clock = (t) =>
  new Date(Math.round(t) * 60000).toISOString().slice(11, 16);
export function step(r, out, on) {
  return r.temp + ((on ? r.p : 0) - r.k * (r.temp - out)) / (60 * r.c);
}
export function eta(room, out) {
  let r = { ...room };
  if (!Number.isFinite(r.temp) || r.off || r.fault) return null;
  for (let i = 0; i <= 90; i++) {
    if (r.temp >= r.target) return i;
    r.temp = step(r, out, true);
  }
  return null;
}
function log(s, msg) {
  s.log.unshift(clock(s.t) + " · " + msg);
  s.log.length = Math.min(100, s.log.length);
}
function move(s, i, track = 0) {
  if (s.down || s.rooms[i].off) return;
  if (s.tracks[track] !== 5 && i !== 5 && s.tracks[track] !== i)
    log(s, "Hallway · motion");
  s.tracks[track] = i;
  s.last = s.t;
  s.seen.push(i);
  log(s, names[i] + " · anonymous motion " + (track + 1));
}
export function assess(s) {
  let missing = s.rooms.filter(
    (r) => s.down || r.off || s.t - r.beat > 2 || !Number.isFinite(r.temp),
  ).length;
  let due = s.model.trace
    .slice(0, 3)
    .filter(([, , , end]) => end + s.delay < s.t);
  let absent = due.filter(([, i]) => !s.seen.includes(i)).map((x) => x[2]);
  let score = Math.round((100 * absent.length) / 3);
  let unknown = !!(missing || s.down || s.lost);
  let reason = unknown
    ? "UNKNOWN · " +
      (s.down ||
        (s.lost ? "tracking confidence lost" : missing + " sensor offline"))
    : s.rooms.some((r) => r.fault)
      ? "Heater fault · heating stopped"
      : s.away
        ? "Away · routine paused"
        : s.stationary
          ? "Household activity continues, but the resident’s wellbeing has not been verified."
          : s.guest
            ? "Visitor expected"
            : absent.length
              ? "Missing usual signals · " + absent.join(", ")
              : "Within expected routine";
  return {
    missing,
    reason,
    score: unknown ? null : score,
    trigger:
      !unknown &&
      !s.away &&
      !s.confirmed &&
      (s.stationary || (!s.guest && score >= 66)),
  };
}
function care(s, event) {
  let a = assess(s),
    set = (p) => {
      s.phase = p;
      log(s, p);
    };
  if (event === "ok") {
    s.confirmed = s.t;
    s.stationary = false;
    s.deadline = null;
    set("Resident confirmed");
    return;
  }
  if (event === "ack") {
    if (s.phase !== "Demo caregiver notified")
      throw Error("No pending notification");
    set("Caregiver acknowledged");
    return;
  }
  if (["Demo caregiver notified", "Caregiver acknowledged"].includes(s.phase))
    return;
  if (event === "help" || (s.deadline && s.t >= s.deadline)) {
    s.deadline = null;
    set("Demo caregiver notified");
    return;
  }
  if (!s.deadline && (event === "fall" || a.trigger)) {
    s.deadline = s.t + s.limit;
    log(s, event === "fall" ? "Possible fall signal" : a.reason);
    set("Waiting for response");
  }
}
function stop(r) {
  r.on = false;
  r.ready = null;
  r.run = 0;
}
function minute(s) {
  s.t++;
  if (s.visit && s.t === s.visit) {
    s.guest = true;
    log(s, "Authorised visit window opened");
  }
  if (s.visit && s.t === s.visit + 60) {
    s.guest = false;
    s.visit = 0;
    log(s, "Visit window closed");
  }
  if (s.away && s.t >= s.away) {
    s.away = 0;
    move(s, 4);
  }
  for (let [time, i, label] of s.model.trace)
    if (
      !s.away &&
      !s.freeze &&
      s.t === time + s.delay &&
      !s.down &&
      !s.rooms[i].off
    ) {
      move(s, i);
      log(s, names[i] + " · " + label);
    }
  s.rooms.forEach((r, i) => {
    if (!r.off && !s.down) r.beat = s.t;
    if (r.off || s.down || s.away || !Number.isFinite(r.temp)) {
      stop(r);
      return;
    }
    if (r.ready && r.ready < s.t && !r.on) r.ready = null;
    let end =
      r.ready || (i === 1 && s.auto ? s.model.trace[1][0] + s.delay : 0);
    let n = eta(r, s.out);
    if (
      end &&
      end >= s.t &&
      n &&
      s.t + n >= end &&
      !r.on &&
      (!s.eco || r.ready || (n * r.p) / 60 <= 0.6)
    ) {
      r.on = true;
      log(
        s,
        r.name +
          " · preparing for " +
          clock(end) +
          " · " +
          n +
          " min to target",
      );
    }
    if (r.on) {
      r.run++;
      r.energy += r.p / 60;
      if (r.broken && r.run >= 3) {
        r.fault = true;
        stop(r);
        log(s, r.name + " · no heating response");
        if (i === 1) s.auto = false;
      }
    }
    r.temp = step(r, s.out, r.on && !r.broken);
    if (r.on && (r.temp >= r.target || r.run >= 90)) {
      log(s, r.name + (r.run >= 90 ? " · runtime limit" : " · ready"));
      stop(r);
      if (i === 1) s.auto = false;
    }
  });
  care(s);
}
function advance(s, n) {
  for (let i = 0; i < n; i++) minute(s);
}
function scenario(s, id) {
  Object.assign(
    s,
    Object.fromEntries(Object.keys(s).map((k) => [k, undefined])),
    fresh(s.profile, id === 1),
  );
  log(s, "Heartbeat · six devices");
  let b = s.rooms[1];
  switch (id) {
    case 0:
      s.speed = 60;
      break;
    case 1:
      s.delay = 60;
      advance(s, 50);
      break;
    case 2:
      s.t = 1300;
      s.out = -6;
      s.seen = [0, 1, 3];
      s.rooms.forEach((r) => (r.beat = s.t));
      break;
    case 3:
    case 15:
      move(s, 4);
      s.away = s.t + (id === 3 ? 180 : 10080);
      s.tracks = [];
      break;
    case 4:
      s.away = s.t + 2;
      s.tracks = [];
      advance(s, 2);
      break;
    case 5:
      s.guest = true;
      move(s, 4, 1);
      break;
    case 6:
      b.off = true;
      advance(s, 4);
      break;
    case 7:
    case 14:
      s.down = id === 7 ? "Network disconnected" : "Power lost";
      advance(s, 5);
      break;
    case 8:
      b.on = b.broken = true;
      advance(s, 4);
      break;
    case 9:
      log(s, "Hallway · impact");
      care(s, "fall");
      break;
    case 10:
      s.freeze = true;
      advance(s, s.model.trace[1][3] + 1 - s.t);
      break;
    case 11:
      move(s, 0);
      move(s, 4, 1);
      s.stationary = true;
      s.freeze = true;
      advance(s, 2);
      move(s, 2, 1);
      advance(s, s.limit);
      move(s, 3, 1);
      break;
    case 12:
    case 13:
      log(s, "Help pressed");
      care(s, "help");
      if (id === 13) care(s, "ack");
      break;
    case 16:
      s.lost = true;
  }
  log(s, assess(s).reason);
  care(s);
}
export function converse(s, text, choice) {
  let q = text
    .toLowerCase()
    .replace(/\bone\b/g, "1")
    .replace(/\btwo\b/g, "2")
    .replace(/\bthree\b/g, "3")
    .replace(/\bfifteen\b/g, "15")
    .replace(/^[\s,]*(?:hey |hi )?ghost[,\s]*/, "")
    .replace(/[?.!]+$/, "")
    .trim();
  let explicit = [
    /bed|बेड/,
    /bath|shower|naha|नहा|बाथ/,
    /living|lounge/,
    /kitchen/,
    /entrance|door/,
    /hall/,
  ].findIndex((x) => x.test(q));
  let i = explicit >= 0 ? explicit : (s.focus ?? 1),
    r = s.rooms[i],
    name = r.name.toLowerCase(),
    offline = s.down || r.off || s.t - r.beat > 2;
  let h = assess(s),
    n = offline ? null : eta(r, s.out),
    status = () =>
      offline
        ? "I can’t read the " +
          name +
          " sensor. Its last heartbeat was at " +
          clock(r.beat) +
          "."
        : "The " +
          name +
          " is at " +
          r.temp.toFixed(1) +
          "°C." +
          (r.on
            ? " I’m warming it to " + r.target + "°C."
            : r.ready
              ? " You scheduled it for " + clock(r.ready) + "."
              : " The heater is off.");
  const save = (msg, label = "conversation") => {
    s.chat.unshift([text, label, msg]);
    s.chat = s.chat.slice(0, 8);
    return msg;
  };
  const run = (args, msg) => {
    let a = act(s, args);
    return save(msg || a, args[0]);
  };
  if (
    /^(?:please )?(?:i need help|help(?: me)?|send help|sos|मदद|मुझे मदद चाहिए)$/.test(
      q,
    )
  )
    return run(
      ["help"],
      "I’ve opened a demo assistance alert. No external messages were sent.",
    );
  if (/^(?:i am|i’m|i'm|im) (?:okay|ok|safe|fine)$|^मैं ठीक हूँ$/.test(q))
    return run(
      ["ok"],
      "Thanks for checking in. I recorded your confirmation at " +
        clock(s.t) +
        ".",
    );
  if (s.pending) {
    let p = s.pending;
    delete s.pending;
    if (/^(yes|yes please|confirm|do it|go ahead)$/.test(q))
      return run(p.args, p.msg);
    if (/^(no|no thanks|cancel|cancel that|never mind)$/.test(q))
      return save("All right. I left everything as it was.");
  }
  if (/^(good night|bedtime|i.m going to bed)$/.test(q))
    return run(["routine", 0, "night"]);
  if (/^(start my morning|morning routine|start the day)$/.test(q))
    return run(["routine", 0, "morning"]);
  if (/^(i.m back|i am back|i am home)$/.test(q))
    return run(["away", 0, 0], "Welcome home. Away mode is off.");
  const homeWords =
    /\b(home|house|room|bedroom|bathroom|kitchen|hallway|entrance|living room|heater|heating|light|lights|sensor|sensors|device|devices|shower|check.in|mum|resident|guest|thermostat|geyser|flat|apartment)\b/;
  const general =
    /^(why|how|when|can|could|will|should|what|where|who|which|is|are|do|does|explain|tell|write|suggest|give|list|describe|teach|make|help with|recommend|translate|calculate)\b/.test(
      q,
    );
  const carry =
    /^(why( did you.*)?|why the bathroom|how long.*|how warm is it|what about .+|when.*ready|what.s next|how much (electricity|energy).*|what happened.*|how.s mum.*|how is mum.*|what.s my routine|what can you do|make it .+|what is happening at home)$/.test(
      q,
    );
  if (
    /^(write|tell me a |compose|translate|summarize|describe|draft|make a |explain (the |a |how )|teach|recommend|give me |suggest|tell a |imagine|let.s talk|chat|what if|tell me about)/.test(
      q,
    ) ||
    q.length > 180 ||
    (general &&
      !homeWords.test(q) &&
      !carry &&
      !/degrees? (warmer|cooler)|garam|nahana/.test(q))
  )
    return save("I can answer that with my online chat service.", "clarify");
  if (explicit >= 0) s.focus = i;
  if (/^(yes|sure|please do|yes please)$/.test(q))
    return save(
      "Which room and temperature would you like? For example, “Bedroom to 22 degrees”.",
    );
  if (
    /^(what about |how about )?(the )?(bedroom|bathroom|kitchen|living room|hallway|entrance)$/.test(
      q,
    ) &&
    s.chat[0]?.[1] === "warm"
  ) {
    let target = s.rooms[s.lastWarm ?? 1].target;
    s.pending = { args: ["warm", i, target] };
    return save(
      "Shall I also warm the " + name + " to " + target + "°C?",
      "confirm",
    );
  }
  if (
    /^(hi|hello|hey|namaste|नमस्ते|good morning|good evening|who are you|)$/.test(
      q,
    )
  )
    return save(
      "Hello, Meera. " +
        status() +
        " Would you like a temperature change or a rundown of the morning?",
    );
  if (/^(thanks|thank you|ok|okay|cool|great)$/.test(q))
    return save(
      "You’re welcome. I’ll keep the current settings." +
        (s.deadline ? " Please say “I am okay” to answer the check-in." : ""),
    );
  if (/^(what can you do|how can you help|can you help)$/.test(q))
    return save(
      "Try “I’m cold”, “What’s happening at home?” or “Prepare the bathroom by 8 am”. After choosing a room, you can say “two degrees warmer”.",
    );
  if (/don.t|do not|never |not now|no need/.test(q))
    return save("I haven’t changed anything.");
  if (/mum|mom|mother|resident|safe|wellbeing/.test(q))
    return save(
      "The last resident confirmation was " +
        (s.confirmed ? "at " + clock(s.confirmed) : "not recorded") +
        ". " +
        s.phase +
        ". Movement alone can’t tell me how someone is doing.",
    );
  if (/why|explain|predict|next|routine|usual/.test(q)) {
    let b = s.model.trace.find((x) => x[1] === i),
      a = s.log.find(
        (x) =>
          x.includes(r.name) && /preparing|warming|cancelled|ready/.test(x),
      );
    return save(
      (a ? a + ". " : "") +
        (b
          ? "Across 30 simulated days, the " +
            name +
            " visit averages " +
            clock(b[0] + s.delay) +
            " for this day type. "
          : "") +
        status() +
        (n == null
          ? " I can’t predict a safe start."
          : " At " +
            s.out +
            "°C outside, I estimate " +
            n +
            " minutes to " +
            r.target +
            "°C."),
      "explain",
    );
  }
  if (/how long|when.*ready|eta|how much time/.test(q))
    return save(
      status() +
        (n === null
          ? " I don’t have a reliable estimate."
          : " About " + n + " minutes of heat to reach " + r.target + "°C."),
    );
  if (/electric|energy|bill|cost|kwh/.test(q)) {
    let k = s.rooms.reduce((sum, x) => sum + x.energy, 0);
    return save(
      "Since the simulation started, heating used " +
        k.toFixed(2) +
        " kWh. At ₹" +
        s.tariff +
        " per unit that’s ₹" +
        (k * s.tariff).toFixed(2) +
        ".",
      "energy",
    );
  }
  if (
    /activity|while i was|what happened|what.s happened|unusual|summary|rundown/.test(
      q,
    )
  )
    return save(
      h.reason +
        ". " +
        (s.log.slice(0, 3).join(". ") || "No events recorded yet."),
      "history",
    );
  if (
    /status|home doing|what.s happening|devices|sensors|how are things/.test(q)
  )
    return save(
      h.reason +
        ". " +
        (6 - h.missing) +
        " of 6 sensors reporting. " +
        s.phase +
        ". " +
        status(),
      "status",
    );
  if (
    /how (cold|warm|hot)|what.*temp|temperature in|is .* (warm|cold|on)|^(and |what about )?(the )?(bathroom|bedroom|kitchen|living room|entrance|hallway)$/.test(
      q,
    )
  )
    return save(status(), "status");
  if (
    /^(please |can you )?(turn|switch|put|lights?|lamp)/.test(q) &&
    /light|lamp/.test(q) &&
    /\bon\b|\boff\b/.test(q)
  ) {
    let on = /\bon\b/.test(q);
    return !!r.light === on
      ? save("The " + name + " light is already " + (on ? "on." : "off."))
      : run(["light", i]);
  }
  if (/^(?:please )?(?:cancel|stop|turn off|switch off)\b/.test(q))
    return run(
      ["stop", i],
      "I stopped heating and cancelled preparation for the " + name + ".",
    );
  if (/back home|i.m home|returned/.test(q))
    return run(["away", 0, 0], "Welcome back. I’ve ended away mode.");
  if (
    /^(?:i|we|going|leaving|away).*(?:going out|leaving|out for|vacation|away for)/.test(
      q,
    )
  ) {
    let hours = Number(q.match(/\d+/)?.[0] || 3);
    if (hours < 1 || hours > 168) return save("Please choose 1 to 168 hours.");
    s.pending = {
      args: ["away", 0, hours * 60],
      msg: "Away mode is active for " + hours + " hours. Heating is off.",
    };
    return save(
      "Pause heating and routine checks for " +
        hours +
        " hours? Say “yes” or “no”.",
      "confirm",
    );
  }
  if (
    /^(?:i have|guests?|visitors?|my guests|my visitors|we have|enable guest|disable guest)/.test(
      q,
    )
  )
    return run(
      ["guest", 0, !/left|gone|off|disable/.test(q)],
      "Guest mode is " +
        (/left|gone|off|disable/.test(q)
          ? "off."
          : "on. I’ll keep resident check-ins separate."),
    );
  if (/^(?:i|we|sleep|lie).*(?:late|lie.in)/.test(q))
    return run(
      ["delay", 0, 60],
      "I shifted this simulated morning’s routine by one hour.",
    );
  if (
    /^(?:please )?(?:warm|heat|prepare|set|make|switch|turn|cool|stop|cancel|i.m cold|i am cold|i feel cold|i.m feeling cold|i am feeling cold|i want|i need|i.m going|i am going|i.ll|i will|i would|shower|bedroom|bathroom|kitchen|living room|hallway|entrance|in \d+|garam|\d+)|garam|naha|गरम|नहा|degrees? (warmer|cooler)|^(?:can|could|would) you (?:please )?(?:warm|heat|prepare|set|make)|^(?:warmer|cooler)$/.test(
      q,
    ) &&
    /prepare|cold|warmer|cooler|heat|warm|comfort|shower|naha|garam|गरम|नहा|degree|make it|set it|instead|^\d+$|in \d+ min/.test(
      q,
    )
  ) {
    if (offline || r.fault || s.away)
      return save(
        "I can’t start the " +
          name +
          " heater. " +
          (s.away
            ? "Away mode is on."
            : r.fault
              ? "The heater needs attention."
              : "The sensor isn’t reporting."),
      );
    let delta = /warmer|cooler/.test(q)
      ? (/cooler/.test(q) ? -1 : 1) *
        Number(q.match(/\d+/)?.[0] || (/two/.test(q) ? 2 : 1))
      : 0;
    let temp = q.match(
      /(?:^|to |it |at | )(−?-?\d+)(?:\s*(?:degrees?|°|c\b)|$| instead| by | in )/i,
    );
    let target = delta ? r.target + delta : Number(temp?.[1] || r.target);
    if (!Number.isInteger(target) || target < 18 || target > 24)
      return save(
        "The " + name + " accepts 18–24°C. What temperature would you like?",
      );
    let time = q.match(/(\d{1,2})(?::(\d\d))?\s*(am|pm)/),
      wait = Number(
        q.match(/(\d+)\s*min/)?.[1] || (/shower|naha|नहा/.test(q) ? 15 : 0),
      );
    if (time) {
      if (+time[1] > 12 || +time[1] < 1 || +time[2] > 59)
        return save("Please give me a time like 8:15 am.");
      wait =
        (((+time[1] % 12) + (time[3] === "pm" ? 12 : 0)) * 60 +
          Number(time[2] || 0) -
          (s.t % 1440) +
          1440) %
          1440 || 1440;
    }
    let minutes = eta({ ...r, target }, s.out);
    if (minutes === null || wait > 1440)
      return save(
        "I can’t safely schedule that. Try a lower target within the next day.",
      );
    s.lastWarm = i;
    act(s, wait ? ["schedule", i, target, wait] : ["warm", i, target]);
    let a = wait
      ? "I scheduled the " +
        name +
        " for " +
        clock(s.t + wait) +
        " at " +
        target +
        "°C"
      : minutes
        ? "I’m warming the " +
          name +
          " from " +
          r.temp.toFixed(1) +
          "°C to " +
          target +
          "°C. That should take about " +
          minutes +
          " minutes"
        : "The " +
          name +
          " is already at " +
          r.temp.toFixed(1) +
          "°C, so I left the heater off";
    return save(
      a +
        ". " +
        (wait && minutes > wait
          ? "That leaves us " +
            (minutes - wait) +
            " minutes short. I’ll start at the next simulation minute."
          : s.speed
            ? "I’ll show progress on the map."
            : "Press Play to advance the simulation."),
      wait ? "schedule" : "warm",
    );
  }
  if (choice) {
    if (choice.kind === "room") return save(status(), "status");
    if (choice.kind === "summary")
      return save(h.reason + ". " + s.phase + ". " + status(), "summary");
    if (choice.kind === "reply") return save(choice.text, "conversation");
  }
  return save(
    "I’m not sure which task you mean. I can check a room, change heating or explain the last event. Which would help?",
    "clarify",
  );
}

export function act(s, args) {
  if (!Array.isArray(args) || args.length > 4) throw Error("Invalid tool");
  let [op, i = 0, v, w] = args;
  const check = (x) => {
    if (!x) throw Error("Invalid parameters");
  };
  check(Number.isInteger(i) && i >= 0 && i < 6);
  let r = s.rooms[i],
    num = (a, b) => check(Number.isInteger(v) && v >= a && v <= b);
  let reply = op + " · updated";
  switch (op) {
    case "routine": {
      check(["morning", "night"].includes(v));
      const night = v === "night",
        idx = night ? 0 : 1;
      let result = act(s, ["warm", idx, s.rooms[idx].target]);
      for (const [k, device] of s.rooms.entries())
        if (!device.off) device.light = night ? false : k === 1 || device.light;
      log(
        s,
        night
          ? "Bedtime · connected lights off"
          : "Morning · bathroom light on",
      );
      return (
        (night
          ? "Good night. I switched off the connected lights. "
          : "Good morning. The bathroom light is on. ") + result
      );
    }
    case "ask":
      check(typeof v === "string" && v.length <= 800);
      return converse(s, v);
    case "scene":
      num(0, scenes.length - 1);
      scenario(s, v);
      return scenes[v];
    case "profile":
      num(0, 3);
      scenario(s, 0);
      Object.assign(s, fresh(v));
      return "Routine trained";
    case "tick":
      num(1, 1440);
      advance(s, v);
      return "";
    case "speed":
      check([0, 1, 10, 60, 600].includes(v));
      s.speed = v;
      break;
    case "warm":
    case "schedule":
    case "target":
      num(18, 24);
      check(!s.away && !s.down && !r.off && s.t - r.beat <= 2);
      let n = eta({ ...r, target: v }, s.out);
      if (n === null) throw Error("Unavailable or unreachable in 90 minutes");
      if (op === "schedule") check(Number.isInteger(w) && w > 0 && w <= 1440);
      r.target = v;
      s.focus = i;
      if (op !== "target") {
        stop(r);
        if (i === 1) s.auto = false;
        if (op === "schedule") r.ready = s.t + w;
        else r.on = n > 0;
      }
      reply =
        r.name +
        " · " +
        r.temp.toFixed(1) +
        "° → " +
        v +
        "° · " +
        n +
        " min estimated" +
        (r.ready
          ? " · scheduled for " + clock(r.ready)
          : r.on
            ? " · warming"
            : n
              ? " · target saved"
              : " · already comfortable");
      break;
    case "stop":
      stop(r);
      if (i === 1) s.auto = false;
      reply = r.name + " · cancelled";
      break;
    case "away":
      num(0, 10080);
      s.away = v ? s.t + v : 0;
      s.rooms.forEach(stop);
      s.tracks = v ? [] : [4];
      break;
    case "guest":
    case "auto":
    case "eco":
      check(typeof v === "boolean");
      s[op] = v;
      break;
    case "visit":
      num(0, 1440);
      s.visit = v ? s.t + v : 0;
      break;
    case "delay":
      num(0, 180);
      s.delay = v;
      if (s.auto) stop(s.rooms[1]);
      break;
    case "limit":
      num(1, 30);
      s.limit = v;
      break;
    case "tariff":
      num(1, 50);
      s.tariff = v;
      break;
    case "out":
      num(-10, 30);
      s.out = v;
      break;
    case "sensor":
      r.off = !r.off;
      if (r.off) stop(r);
      else r.beat = s.t;
      reply = r.name + (r.off ? " · offline" : " · connected");
      break;
    case "light":
      check(!r.off && !s.down);
      r.light = !r.light;
      reply = r.name + (r.light ? " · light on" : " · light off");
      break;
    case "move":
      check(!s.down && !r.off && !s.away);
      move(s, i);
      return "Motion recorded";
    case "help":
    case "ok":
    case "ack":
      delete s.pending;
      care(s, op);
      return s.phase;
    case "history":
      return s.log.slice(0, 4).join(" / ") || "No recent events";
    case "energy":
      return (
        s.rooms.reduce((a, b) => a + b.energy, 0).toFixed(2) +
        " kWh since reset"
      );
    case "status":
      return (
        assess(s).reason +
        " · " +
        s.phase +
        " · " +
        r.name +
        (r.off || s.down ? " unavailable" : " " + r.temp.toFixed(1) + "°")
      );
    case "why":
      return (
        s.log.find((x) => x.includes(r.name) && /preparing|warming/.test(x)) ||
        "No heating start recorded for " + r.name
      );
    default:
      throw Error("Unknown tool");
  }
  log(s, reply);
  return reply;
}
export function compare(s) {
  let events = s.model.trace.map(([time, i], k) => [
    time + [6, 12, -4, 8, 3, 2, 4, 0][k],
    i,
  ]);
  return ["Continuous", "Fixed", "Predictive"].map((label, j) => {
    let kwh = 0,
      run = 0,
      ready = 0,
      waste = 0,
      comfort = 0,
      miss = 0;
    for (let i of [0, 1, 2, 3]) {
      let r = { ...s.rooms[i], off: false, fault: false },
        arrival = events.find((x) => x[1] === i)[0],
        pred = s.model.trace.find((x) => x[1] === i)[0];
      let start = [420, 435, 475, 460][i];
      for (let t = 0; t < 1440; t++) {
        let occupied = t >= arrival && t < arrival + 30,
          good = r.temp >= r.target - 0.5;
        if (t === arrival && good) ready++;
        if (occupied) good ? comfort++ : miss++;
        let on =
          r.temp < r.target &&
          (!j ||
            (j === 1
              ? t >= start - 25 && t < start + 30
              : t + (eta(r, s.out) ?? 90) >= pred && t < pred + 30));
        if (on) {
          run++;
          kwh += r.p / 60;
          if (!occupied) waste++;
        }
        r.temp = step(r, s.out, on);
      }
    }
    return { label, kwh, run, ready, waste, comfort, miss };
  });
}
