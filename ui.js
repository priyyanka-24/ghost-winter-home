const $ = (id) => document.getElementById(id),
  pages = [
    "Home",
    "Intelligence",
    "Energy",
    "Care",
    "Demo Lab",
    "Settings",
    "Under the Hood",
  ];
let s,
  page = 0,
  room = 1,
  heat = false,
  spoken = false,
  rec,
  busy = false,
  metric = "kwh",
  lang = "en-IN",
  queue = Promise.resolve();
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const clock = (t) => new Date(t * 60000).toISOString().slice(11, 16);
const btn = (label, js, c = "") =>
  `<button class="${c}" onclick="${js}">${label}</button>`;
const action = (label, op, i = 0, v = 0) =>
  btn(label, `send('${op}',${i},${v})`);
const card = (title, x) => "<article><h2>" + title + "</h2>" + x + "</article>";
const lines = (a) =>
  a.map((x) => "<div class=line>" + esc(x) + "</div>").join("") ||
  "No events yet";
function join() {
  return send("join");
}
function mode(x) {
  $("state").textContent = "GHOST · " + x;
  $("orb").className = busy ? "busy" : x === "Idle" ? "" : "warn";
}
function send(...args) {
  queue = queue.then(async () => {
    let epoch = voiceEpoch,
      op = args[0],
      quiet = ["poll", "join"].includes(op);
    if (!s && op !== "join") {
      if (op === "help") {
        await startHelp();
      } else return;
    }
    if (!quiet) {
      busy = true;
      mode(op === "ask" ? "Thinking…" : "Acting");
    }
    try {
      let r = await fetch("/demo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            args,
            voice: spoken,
            id: crypto.randomUUID(),
          }),
        }),
        data = await r.json();
      if (op === "poll" && data.version === s.version) return;
      if (!r.ok) throw Error(data.error);
      s = data;
      $("intro").hidden = true;
      $("app").hidden = false;
      if (op === "join" && s.chat.length)
        document.getElementById("answer").textContent = s.chat[0][2];
      if (op === "tick" && s.focus != null) {
        let r = s.rooms[s.focus];
        $("answer").textContent =
          s.down || r.off
            ? "I can’t read that room right now."
            : r.name +
              " is now at " +
              r.temp.toFixed(1) +
              "°C." +
              (r.on ? " Still warming to " + r.target + "°C." : "");
      }
      if (!quiet && op !== "tick") {
        $("answer").textContent = s.reply || "Updated";
        if (["ask", "routine"].includes(op) && s.focus != null) room = s.focus;
      }
      busy = false;
      render();
      if (!quiet && spoken && s.reply && epoch === voiceEpoch) {
        interrupt();
        if (s.audio) {
          player = new Audio("data:audio/mpeg;base64," + s.audio);
          player.onended = () => {
            busy = false;
            statusMode();
          };
          try {
            await player.play();
            busy = true;
            mode("Speaking");
            return;
          } catch {}
        }
        if (!window.speechSynthesis) {
          micText("Playback unavailable in this browser.");
          return;
        }
        let u = new SpeechSynthesisUtterance(s.reply);
        u.lang = "en-IN";
        u.onstart = () => {
          busy = true;
          mode("Speaking");
        };
        u.onend = () => {
          busy = false;
          statusMode();
        };
        u.onerror = u.onend;
        speechSynthesis.speak(u);
      }
    } catch (e) {
      busy = false;
      mode("Unavailable");
      $("answer").textContent = e.message;
      if ($("app").hidden) alert(e.message);
    }
  });
  return queue;
}
async function startHelp() {
  let r = await fetch("/demo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ args: ["join"], id: crypto.randomUUID() }),
  });
  if (!r.ok) throw Error("Demo unavailable");
}
let player;
function quick(q) {
  $("query").value = q;
  ask();
}
let currentMic = null,
  voiceEpoch = 0;
function micText(t) {
  $("micNote").textContent = t;
}
function micReset() {
  busy = false;
  $("talk").textContent = "Tap to speak";
  $("orb").classList.remove("listening");
  statusMode();
}
function cancelMic() {
  let old = currentMic;
  currentMic = null;
  old?.cancel();
  micReset();
}
function interrupt() {
  voiceEpoch++;
  player?.pause();
  window.speechSynthesis?.cancel();
  cancelMic();
  micText("");
}
function mute() {
  if (
    !spoken &&
    !confirm(
      "Allow spoken replies using Amazon Polly in the US, or browser speech if unavailable?",
    )
  )
    return;
  interrupt();
  spoken = !spoken;
  $("voice").textContent = spoken ? "Mute replies" : "Hear replies";
}
function voiceError(code) {
  const guide = {
    "not-allowed":
      "Allow microphone access for this site in your browser settings. If this is an embedded browser, open the link in Chrome or Safari.",
    "service-not-allowed":
      "Browser dictation is blocked. Try Record a clip instead.",
    "audio-capture": "No microphone detected. Check your input device.",
    network: "Browser speech could not connect. Try Record a clip instead.",
    "no-speech": "I didn’t hear speech. Tap to try again or record a clip.",
    "language-not-supported": "Try another language in Settings.",
  };
  micText(
    guide[code] ||
      "Dictation is unavailable here. Try Record a clip or use your keyboard microphone.",
  );
}
function gotSpeech(text) {
  currentMic = null;
  micReset();
  $("query").value = text.trim();
  micText("Heard “" + text.trim() + "”. Edit it or press Send.");
  $("query").focus();
}
function micStart() {
  busy = true;
  mode("Listening");
  $("talk").textContent = "Finish";
  $("orb").classList.add("listening");
  micText("Listening… Speak now.");
}
function listen() {
  if (currentMic) {
    currentMic.finish();
    return;
  }
  interrupt();
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!R) {
    voiceError();
    return;
  }
  let engine = new R(),
    timer,
    received = false;
  const task = {
    cancel() {
      clearTimeout(timer);
      engine.abort();
    },
    finish() {
      engine.stop();
    },
  };
  currentMic = task;
  engine.lang = lang;
  engine.interimResults = true;
  engine.continuous = false;
  micStart();
  engine.onresult = (e) => {
    if (currentMic !== task) return;
    let part = e.results[e.resultIndex][0].transcript;
    if (!e.results[e.resultIndex].isFinal) {
      micText(part);
      return;
    }
    received = true;
    clearTimeout(timer);
    gotSpeech(part);
    engine.stop();
  };
  engine.onerror = (e) => {
    if (currentMic !== task) return;
    currentMic = null;
    clearTimeout(timer);
    micReset();
    voiceError(e.error);
  };
  engine.onend = () => {
    if (currentMic !== task) return;
    clearTimeout(timer);
    currentMic = null;
    micReset();
    if (!received) voiceError("no-speech");
  };
  try {
    engine.start();
    timer = setTimeout(() => {
      if (currentMic === task) engine.stop();
    }, 12000);
  } catch {
    currentMic = null;
    micReset();
    voiceError();
  }
}
async function clip() {
  if (currentMic) {
    currentMic.finish();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) {
    voiceError("not-allowed");
    return;
  }
  if (
    !confirm(
      "Record up to 8 seconds and send this clip to Amazon Transcribe in the US? GHOST will show the transcript before you send it.",
    )
  )
    return;
  interrupt();
  let stream,
    ctx,
    source,
    node,
    timer,
    chunks = [],
    size = 0;
  function release() {
    clearTimeout(timer);
    stream?.getTracks().forEach((t) => t.stop());
    node?.disconnect();
    source?.disconnect();
    ctx?.close().catch(() => {});
  }
  let task = {
    cancel: release,
    finish: async () => {
      if (!node || currentMic !== task) return;
      currentMic = null;
      release();
      micReset();
      let epoch = voiceEpoch;
      if (size < ctx.sampleRate * 0.35) {
        voiceError("no-speech");
        return;
      }
      let input = new Float32Array(size),
        pos = 0;
      for (let chunk of chunks) {
        input.set(chunk, pos);
        pos += chunk.length;
      }
      let pcm = new Int16Array(
        Math.min(128000, Math.floor((size * 16000) / ctx.sampleRate)),
      );
      for (let j = 0; j < pcm.length; j++)
        pcm[j] =
          Math.max(
            -1,
            Math.min(1, input[Math.floor((j * ctx.sampleRate) / 16000)]),
          ) * 32767;
      let bytes = new Uint8Array(pcm.buffer),
        raw = "";
      for (let k = 0; k < bytes.length; k += 8192)
        raw += String.fromCharCode(...bytes.subarray(k, k + 8192));
      micText("Transcribing your clip…");
      try {
        const response = await fetch("/demo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: crypto.randomUUID(),
            args: ["clip", lang, btoa(raw)],
          }),
        });
        let data = await response.json();
        if (epoch !== voiceEpoch) return;
        if (!data.transcript) {
          micText(data.error || "No speech detected. Try again.");
          return;
        }
        gotSpeech(data.transcript);
      } catch {
        if (epoch === voiceEpoch)
          micText("Transcription failed. Use the microphone on your keyboard.");
      }
    },
  };
  currentMic = task;
  try {
    ctx = new AudioContext();
    await ctx.resume();
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (currentMic !== task) {
      release();
      return;
    }
    source = ctx.createMediaStreamSource(stream);
    node = ctx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = (e) => {
      if (currentMic !== task) return;
      let chunk = e.inputBuffer.getChannelData(0).slice();
      chunks.push(chunk);
      size += chunk.length;
      micText(
        "Recording · " +
          Math.min(8, Math.ceil(size / ctx.sampleRate)) +
          " / 8 seconds. Tap Finish when ready.",
      );
    };
    source.connect(node);
    node.connect(ctx.destination);
    micStart();
    timer = setTimeout(task.finish, 8000);
  } catch (e) {
    release();
    currentMic = null;
    micReset();
    voiceError(e.name === "NotAllowedError" ? "not-allowed" : "audio-capture");
  }
}
function ask() {
  let q = $("query").value.trim();
  if (!q) return;
  interrupt();
  $("query").value = "";
  send("ask", 0, q);
}

function statusMode() {
  if (!busy)
    mode(
      s?.pending
        ? "Awaiting confirmation"
        : s?.deadline
          ? "Check-in required"
          : s?.phase.toLowerCase().includes("caregiver")
            ? "Assistance requested"
            : s?.health.score === null
              ? "Device unavailable"
              : "Idle",
    );
}
function go(i) {
  page = i;
  render();
}
function selectRoom(i) {
  room = i;
  page = 0;
  render();
}
let angle = 36,
  zoom = 1;
function twin() {
  let a = (angle * Math.PI) / 180,
    co = Math.cos(a),
    si = Math.sin(a),
    night = document.body.classList.contains("night");
  const pt = (x, y, z = 0) => [
    420 + 2.42 * ((x - 119) * co - (y - 104) * si),
    254 + 1.32 * ((x - 119) * si + (y - 104) * co) - 2 * z,
  ];
  let art = "",
    labels = "";
  function polygon(points, c, extra = "") {
    art +=
      '<polygon points="' +
      points
        .map((p) =>
          pt(...p)
            .map((n) => n.toFixed(1))
            .join(","),
        )
        .join(" ") +
      '" fill="' +
      c +
      '" ' +
      extra +
      "/>";
  }
  function plane(x, y, w, d, z, c) {
    polygon(
      [
        [x, y, z],
        [x + w, y, z],
        [x + w, y + d, z],
        [x, y + d, z],
      ],
      c,
    );
  }
  function box(x, y, w, d, h, c, b = 0) {
    let x2 = x + w,
      y2 = y + d,
      t = b + h;
    polygon(
      [
        [x, y2, b],
        [x2, y2, b],
        [x2, y2, t],
        [x, y2, t],
      ],
      c,
    );
    polygon(
      [
        [x2, y, b],
        [x2, y2, b],
        [x2, y2, t],
        [x2, y, t],
      ],
      c,
    );
    polygon(
      [
        [x2, y, b],
        [x2, y2, b],
        [x2, y2, t],
        [x2, y, t],
      ],
      "#201c253d",
    );
    plane(x, y, w, d, t, c);
    plane(x, y, w, d, t, "#fff9e540");
  }
  function disk(x, y, z, r, c, ry = r * 0.55) {
    let [u, v] = pt(x, y, z);
    art +=
      '<ellipse cx="' +
      u +
      '" cy="' +
      v +
      '" rx="' +
      r +
      '" ry="' +
      ry +
      '" fill="' +
      c +
      '"/>';
  }
  function plant(x, y, b = 0) {
    disk(x, y, b, 17, "#31241230");
    box(x - 4, y - 4, 8, 8, 10, "#b57452", b);
    for (let k = 0; k < 12; k++) {
      let [u, v] = pt(x, y, b + 10 + (k % 3) * 3);
      art +=
        '<ellipse cx="' +
        u +
        '" cy="' +
        (v - 12) +
        '" rx="5" ry="15" transform="rotate(' +
        (((k * 41) % 150) - 75) +
        " " +
        u +
        " " +
        v +
        ')" fill="' +
        ["#285344", "#45775b", "#849c59", "#366b4c"][k % 4] +
        '"/>';
    }
  }
  function windowPane(x, y, w) {
    box(x, y, w, 1, 31, night ? "#345064" : "#a6d9df", 12);
    for (let j = 0; j <= 4; j++)
      box(x + (w * j) / 4, y + 1, 1.4, 1, 32, "#fff7db", 12);
    box(x, y + 1, w, 1, 1, "#fff7dd", 30);
    box(x - 2, y + 1, w + 4, 3, 2, "#f6e4bd", 11);
    for (let side of [x - 4, x + w - 4])
      for (let j = 0; j < 4; j++)
        box(side + j * 2, y + 2, 2, 2, 42, j % 2 ? "#bb9874" : "#d2b18c", 4);
  }
  function shadow(x, y, w, d) {
    plane(x - 2, y - 2, w + 6, d + 6, 0.5, "#27191224");
    plane(x, y, w + 2, d + 2, 0.6, "#27191220");
  }
  function rug(x, y, w, d, c) {
    plane(x, y, w, d, 0.65, c);
    for (let j = 1; j < 5; j += 2) {
      plane(x, y + j, w, 0.65, 0.7, "#fff8");
      plane(x, y + d - j, w, 0.65, 0.7, "#fff8");
    }
  }
  function bulb(x, y, b) {
    box(x, y, 1, 1, 10, "#93593a", b);
    disk(x, y, b + 10, 10, "#ffe594", 10);
    disk(x, y, b + 10, 48, "url(#sun)", 48);
  }
  box(-4, -4, 246, 216, 10, "#604c3f", -12);
  box(-3, -3, 244, 214, 3, "#d1aa80", -3);
  for (let [i, x, y, w, d] of [
    [0, 0, 0, 130, 90],
    [1, 131, 0, 107, 90],
    [5, 0, 91, 162, 33],
    [4, 163, 91, 75, 33],
    [2, 0, 125, 130, 83],
    [3, 131, 125, 107, 83],
  ]) {
    let r = s.rooms[i],
      off = r.off || s.down,
      js = "selectRoom(" + i + ")";
    art +=
      '<g role="button" tabindex="0" aria-label="' +
      r.name +
      '" onclick="' +
      js +
      "\" onkeydown=\"if(event.key==='Enter')" +
      js +
      '">';
    plane(x, y, w, d, 0, i === 1 ? "#93beba" : "#c69362");
    for (let j = 0; j < d; j += 8) {
      plane(
        x,
        y + j,
        w,
        Math.min(7.6, d - j),
        0.1,
        i === 1
          ? ["#b1d4ce", "#c8dfd7"][(j / 8) % 2]
          : ["#e4bd8e", "#dcb384", "#ebc89a", "#edc392"][(j / 8) % 4],
      );
      for (let k = (j % 3) * 10; k < w; k += i === 1 ? 10 : 42)
        plane(x + k, y + j, 0.42, Math.min(8, d - j), 0.2, "#69493838");
    }
    if (i === 0 || i === 1) {
      box(x, 0, w, 4, 49, i ? "#85aaa8" : "#668474");
      box(x, 0, w, 4, 2, "#fcf1d7", 49);
      windowPane(x + 14, 4, w - 39);
      box(x, 0, 4, d - 8, 48, i ? "#c7ddd6" : "#e9dbbd");
      box(x, 0, 4, d - 8, 2, "#fff1db", 48);
      box(x + 4, 9, 1, 65, 3, "#ac8969");
    }
    if (i === 0) {
      shadow(18, 16, 69, 61);
      rug(11, 23, 89, 60, "#cc805d");
      box(13, 12, 80, 5, 24, "#9d623c");
      for (let j = 0; j < 11; j++) box(15 + j * 7, 17, 5, 1, 18, "#b67f52", 5);
      box(20, 18, 65, 56, 9, "#976243");
      box(20, 18, 65, 56, 7, "#fff6de", 9);
      for (let k of [23, 54]) {
        box(k, 20, 27, 12, 4, "#fffdf4", 16);
        box(k + 4, 28, 19, 8, 5, "#d9a368", 16);
      }
      box(19, 36, 67, 40, 6, "#5f877a", 14);
      box(19, 36, 67, 6, 2, "#9cbbae", 20);
      for (let j = 0; j < 5; j++) box(19, 62 + j * 2, 67, 1, 1, "#eddfc6", 20);
      box(94, 15, 18, 16, 16, "#b78152");
      bulb(103, 22, 16);
      plant(110, 66);
    }
    if (i === 1) {
      shadow(141, 16, 40, 60);
      box(141, 15, 37, 55, 17, "#f9f6ee");
      box(145, 19, 29, 47, 1, "#85c5c9", 17);
      for (let k = 0; k < 9; k++)
        disk(149 + k * 2.4, 27 + Math.sin(k) * 3, 18, 3, "#e2f8f5");
      box(156, 15, 3, 2, 8, "#b08c50", 17);
      box(156, 15, 3, 9, 1, "#ebcc92", 25);
      box(188, 11, 37, 18, 17, "#b5825d");
      box(187, 10, 39, 20, 3, "#fcf6e4", 17);
      disk(206, 20, 20, 15, "#bbdad9");
      rug(184, 40, 26, 28, "#e4ddbe");
      plant(223, 54);
    }
    if (i === 5) {
      rug(12, 95, 139, 24, "#a05337");
      for (let j = 0; j < 8; j++) plane(16 + j * 17, 99, 5, 16, 1, "#e0b17c");
      box(0, 91, 4, 33, 32, "#e8d6ae");
    }
    if (i === 4) {
      rug(188, 95, 30, 21, "#8b644a");
      box(232, 91, 5, 33, 41, "#754127");
      box(232, 93, 6, 29, 3, "#bc9163", 41);
      plant(175, 101);
    }
    if (i === 2) {
      box(0, 125, 4, 83, 46, "#d8c6a7");
      box(4, 134, 2, 37, 24, "#85513b", 14);
      box(6, 136, 1, 33, 20, "#f7dfac", 16);
      box(4, 125, 63, 3, 24, "#789487");
      shadow(12, 133, 80, 56);
      rug(22, 138, 90, 62, "#f4e2c2");
      box(11, 133, 74, 24, 10, "#365e50");
      box(11, 131, 74, 6, 22, "#406f60");
      for (let k = 0; k < 3; k++) {
        box(14 + k * 23, 138, 22, 19, 4, "#7da18e", 10);
        box(14 + k * 23, 136, 22, 5, 10, "#65907e", 14);
      }
      box(11, 138, 6, 44, 21, "#426f61");
      box(17, 157, 18, 25, 14, "#68937f");
      box(19, 140, 10, 9, 9, "#edac75", 14);
      for (let j = 0; j < 4; j++)
        disk(66, 177, 9 + j, 34, j === 3 ? "#d7a466" : "#8f5836");
      box(58, 172, 12, 9, 2, "#f9e6c4", 13);
      disk(73, 179, 15, 6, "#faffdc");
      box(112, 145, 11, 44, 12, "#af7448");
      box(116, 146, 3, 42, 23, "#263831", 12);
      plant(99, 139);
    }
    if (i === 3) {
      box(131, 125, 4, 49, 35, "#e2c695");
      box(134, 125, 75, 3, 35, "#98b5a2");
      for (let j = 0; j < 5; j++) {
        box(135 + 15 * j, 129, 14, 19, 20, "#4a7467");
        box(139 + 15 * j, 148, 7, 1, 1, "#f6d08b", 15);
      }
      box(134, 128, 76, 21, 2, "#fbf0d5", 20);
      box(143, 129, 35, 8, 10, "#a36d45", 34);
      for (let j = 0; j < 4; j++)
        disk(153 + (j % 2) * 9, 136 + Math.floor(j / 2) * 7, 22, 7, "#33413c");
      box(180, 132, 19, 12, 1, "#85aba5", 22);
      box(212, 127, 20, 25, 42, "#aec0b9");
      box(212, 152, 20, 1, 1, "#33483f", 30);
      shadow(150, 167, 56, 18);
      box(150, 167, 56, 18, 16, "#995e39");
      box(147, 165, 62, 22, 3, "#edd4ac", 16);
      for (let j = 0; j < 3; j++) {
        box(157 + j * 19, 193, 3, 3, 10, "#755435");
        disk(159 + j * 19, 194, 11, 14, "#ab623e");
        disk(178 + j * 4, 176, 22, 6, j === 1 ? "#de6c36" : "#97ac45", 6);
      }
      plant(223, 186);
    }
    if (i < 4)
      for (let k = 0; k < 7; k++)
        box(
          x + w - 25 + k * 2,
          y + d - 6,
          1.65,
          4,
          9,
          r.on ? "#f77d36" : "#faf2de",
        );
    let [u, v] = pt(x + w / 2, y + d * 0.7, 1);
    if (r.on)
      for (let j = 0; j < 3; j++)
        labels +=
          '<path class="steam" style="animation-delay:-' +
          j * 0.4 +
          's" d="M' +
          (u - 14 + j * 13) +
          " " +
          (v - 24) +
          ' q-10 -9 0 -18 t0 -18" fill="none" stroke="#fff4dd" stroke-linecap="round" stroke-width="4"/>';
    if (r.on || r.light)
      disk(x + w / 2, y + d * 0.55, 6, 134, "url(#sun)", 100);
    if (heat || off || i === room)
      plane(
        x,
        y,
        w,
        d,
        1,
        off
          ? "#666a7388"
          : heat
            ? "hsla(" + Math.max(0, 215 - (r.temp - 12) * 17) + ",90%,55%,.53)"
            : "#ffdc8a22",
      );
    if (i === room)
      polygon(
        [
          [x, y, 2],
          [x + w, y, 2],
          [x + w, y + d, 2],
          [x, y + d, 2],
        ],
        "none",
        'stroke="#fff7be" stroke-width="3"',
      );
    art += "</g>";
    labels +=
      '<g onclick="' +
      js +
      '" style="cursor:pointer" transform="translate(' +
      u +
      "," +
      v +
      ')"><rect x="-66" y="-15" width="132" height="30" rx="15" fill="' +
      (i === room ? "#163d34" : "#fffef5f5") +
      '"/><text y="5" text-anchor="middle" font-weight="600" font-size="14" fill="' +
      (i === room ? "white" : "#18392e") +
      '">' +
      r.name +
      " " +
      (off ? "offline" : r.temp.toFixed(1) + "°") +
      "</text></g>";
    s.tracks.forEach((p, k) => {
      if (p === i && !off && !s.lost)
        labels +=
          '<circle cx="' +
          (u + 20 * k) +
          '" cy="' +
          (v - 30) +
          '" r="9" stroke="white" stroke-width="3" fill="#db763d"/>';
    });
  }
  return (
    '<svg class="house" viewBox="0 -44 840 604"><defs><radialGradient id="sun"><stop stop-color="#fff2aa"/><stop offset="1" stop-color="#ffac3d" stop-opacity="0"/></radialGradient></defs><g transform="translate(420 255) scale(' +
    zoom +
    ') translate(-420 -255)"><g style="filter:drop-shadow(0px 18px 13px #3a261c42)">' +
    art +
    "</g>" +
    labels +
    '</g></svg><div class=camera><label>Rotate <input aria-label="Rotate house" type=range min=18 max=65 value="' +
    angle +
    "\" oninput=\"angle=+this.value;document.querySelector('.house').outerHTML=twin().split('<div class=camera')[0]\"></label>" +
    btn(zoom === 1 ? "Zoom in" : "Fit home", "zoom=zoom===1?1.18:1;render()") +
    "</div>"
  );
}

function plan() {
  let b = s.rooms[1],
    n = s.times[1],
    t = b.ready || s.model.trace[1][0] + s.delay;
  return card(
    "Bathroom · " + clock(t),
    (b.ready
      ? "Scheduled"
      : s.auto && !s.away && t >= s.t
        ? "Predictive preparation"
        : "Automatic preparation inactive") +
      "<p>" +
      (n == null
        ? "Reading or heater unavailable"
        : n +
          " min · " +
          ((n * b.p) / 60).toFixed(2) +
          " kWh · projected start " +
          clock(t - n)) +
      "</p>" +
      btn(
        "Why?",
        `alert('30 simulated days. Mean bathroom arrival ${clock(s.model.trace[1][0])}, delay ${s.delay} min. Manual schedules take priority. Estimate from ${b.temp.toFixed(1)}° to ${b.target}° with ${b.p.toFixed(2)} kW and ${s.out}° outdoors. Recomputed each minute.')`,
      ) +
      btn(
        "Change time",
        'selectRoom(1);$("extra").open=true;$("ready").focus()',
      ) +
      action("Cancel", "stop", 1),
  );
}
function schedule() {
  let [h, m] = $("ready").value.split(":").map(Number);
  send(
    "schedule",
    room,
    s.rooms[room].target,
    (h * 60 + m - (s.t % 1440) + 1440) % 1440 || 1440,
  );
}
function control() {
  let r = s.rooms[room],
    off = r.off || s.down;
  return card(
    r.name,
    "<div class=temp>" +
      (off ? "—" : r.temp.toFixed(1) + "°C") +
      "</div><p>" +
      (off
        ? "Unavailable · last " + clock(r.beat)
        : r.fault
          ? "Heater fault"
          : r.on
            ? "Warming"
            : r.ready
              ? "Ready by " + clock(r.ready)
              : "Connected") +
      " · " +
      (off || s.lost
        ? "Unknown"
        : s.tracks.includes(room)
          ? "Occupied"
          : "No track") +
      '</p>Target <select aria-label="Target" onchange="send(\'target\',room,+this.value)">' +
      Array.from(
        { length: 7 },
        (_, i) =>
          "<option " +
          (r.target === 18 + i ? "selected" : "") +
          ' value="' +
          (18 + i) +
          '">' +
          (18 + i) +
          "°C</option>",
      ).join("") +
      "</select>" +
      btn("Warm now", "send('warm',room,s.rooms[room].target)", "dark") +
      action("Stop", "stop", room) +
      action(r.light ? "Light off" : "Light on", "light", room) +
      '<details id=extra><summary>Schedule &amp; devices</summary><p>Ready by <input type=time id=ready value="07:30"></p>' +
      btn("Schedule", "schedule()") +
      action("Move here", "move", room) +
      action(off ? "Reconnect sensor" : "Disconnect sensor", "sensor", room) +
      lines(s.log.filter((x) => x.includes(r.name)).slice(0, 2)) +
      "</details>",
  );
}
function toggle(k, label) {
  return action(label + (s[k] ? " · on" : " · off"), k, 0, !s[k]);
}
function render() {
  $("greeting").textContent = page
    ? pages[page]
    : "Good " +
      (s.t % 1440 < 720
        ? "morning"
        : s.t % 1440 < 1080
          ? "afternoon"
          : "evening") +
      ", Meera.";
  $("time").textContent =
    "SIM　" +
    clock(s.t) +
    " · " +
    s.out +
    "° outside · " +
    (s.speed ? s.speed + "×" : "Paused");
  document.querySelector("nav").innerHTML = [0, 1, 3, 4, 5]
    .map((i) =>
      btn(
        i === 5 ? "⚙ Settings" : i === 4 ? "Experience GHOST" : pages[i],
        "go(" + i + ")",
        page === i ? "active" : "",
      ),
    )
    .join("");
  statusMode();
  $("source").textContent = [s.route, s.voiceSource]
    .filter(Boolean)
    .join(" · ");
  $("thread").innerHTML = s.pending
    ? btn("Yes, confirm", "quick('yes')") + btn("No, cancel", "quick('no')")
    : s.chat.length && s.action === "ask"
      ? "<small>YOU　" +
        esc(s.chat[0][0]) +
        "　 /　 " +
        esc(s.chat[0][1]) +
        "</small>"
      : "";
  $("chat").innerHTML = lines(s.chat.map((x) => x.join(" → ")));
  let health = s.health,
    reason = health.reason,
    care =
      s.phase +
      (s.deadline ? " · " + (s.deadline - s.t) + " min remaining" : "");
  $("alert").textContent =
    s.deadline ||
    s.phase.toLowerCase().includes("caregiver") ||
    health.score === null
      ? care + " — " + reason
      : "";
  let timeline = card("Recent activity", lines(s.log.slice(0, page ? 30 : 6)));
  let map =
    "<article class=map><div class=row><h2>My home</h2>" +
    btn(heat ? "Home view" : "Heatmap", "heat=!heat;render()") +
    btn("Day / night", "document.body.classList.toggle('night');render()") +
    "</div>" +
    twin() +
    "<small>● Anonymous tracks　 /　 " +
    (6 - health.missing) +
    " of 6 sensors available</small><p>" +
    reason +
    "</p>" +
    action(s.speed ? "Pause" : "Play 60×", "speed", 0, s.speed ? 0 : 60) +
    action("+ 5 min", "tick", 0, 5) +
    "</article>";
  let grid = (a, b) => "<div class=grid>" + a + b + "</div>",
    m = s.model;
  let range = (label, k, min, max) =>
    "<p>" +
    label +
    " " +
    s[k] +
    ' <input aria-label="' +
    label +
    '" type=range min=' +
    min +
    " max=" +
    max +
    " value=" +
    s[k] +
    " onchange=\"send('" +
    k +
    "',0,+this.value)\"></p>";
  let out = "";
  if (!page)
    out =
      "<div class=routines>" +
      btn("☀ Good morning", "send('routine',0,'morning')") +
      btn("☾ Good night", "send('routine',0,'night')") +
      btn(
        s.away ? "I’m back" : "I’m leaving",
        s.away ? "quick('I am home')" : "quick('I am going out for 3 hours')",
      ) +
      "</div>" +
      grid(
        map,
        "<aside>" +
          control() +
          "<details><summary>Next preparation</summary>" +
          plan() +
          "</details></aside>",
      ) +
      "<details><summary>Recent activity</summary>" +
      timeline +
      "</details>";
  if (page === 1)
    out =
      grid(
        card(
          "Learned routine · 30 days",
          (s.weekend ? "Weekend" : "Weekday") +
            " · Mean gap " +
            m.gap +
            " min" +
            lines(
              m.trace.map(
                ([t, i, l, end, start]) =>
                  clock(start) +
                  "–" +
                  clock(end) +
                  " · " +
                  s.rooms[i].name +
                  " · " +
                  l +
                  " · mean " +
                  clock(t),
              ),
            ),
        ),
        card(
          "Deviation " +
            (health.score ?? "Unknown") +
            (health.score == null ? "" : " / 100"),
          reason +
            "<p>One third per missing morning signal after its latest training time. This measures routine deviation only.</p>Last motion " +
            clock(s.last) +
            " · " +
            s.seen.length +
            " observations",
        ),
      ) +
      plan() +
      timeline;
  if (page === 2) {
    let a = s.comparison;
    out = card(
      "Simulated electricity for 24 hours",
      "<p>Virtual heating costs only. These amounts are not AWS charges.</p>" +
        range("₹ / kWh", "tariff", 1, 50) +
        ["kwh", "run", "ready", "waste", "comfort", "miss"]
          .map((k) =>
            btn(k, "metric='" + k + "';render()", metric === k ? "active" : ""),
          )
          .join("") +
        a
          .map(
            (d) =>
              "<h3>" +
              d.label +
              " · " +
              d[metric].toFixed(metric === "kwh" ? 2 : 0) +
              (metric === "kwh"
                ? " kWh"
                : metric === "ready"
                  ? " rooms"
                  : " min") +
              '</h3><div class=bar style="width:' +
              (100 * d[metric]) / Math.max(0.01, ...a.map((x) => x[metric])) +
              '%"></div><p>' +
              d.kwh.toFixed(2) +
              " kWh · ₹" +
              (s.tariff * d.kwh).toFixed(2) +
              " · " +
              (a[0].kwh
                ? ((d.kwh / a[0].kwh - 1) * 100).toFixed(1) + "% vs continuous"
                : "no baseline") +
              " · " +
              d.run +
              " min run · " +
              d.ready +
              "/4 ready · " +
              d.waste +
              " empty heating min · " +
              d.comfort +
              " comfortable / " +
              d.miss +
              " unmet min</p>",
          )
          .join("") +
        "<p>Same simulated arrivals, current temperatures and targets, constant outdoor conditions. Four rooms, 30 minutes each from first entry. Comfort starts 0.5°C below target. Fixed starts 25 min early. Predictive uses learned means. Healthy devices assumed.</p>" +
        lines(
          s.rooms
            .slice(0, 4)
            .map(
              (r) =>
                r.name +
                " " +
                r.temp.toFixed(1) +
                " → " +
                r.target +
                "° · " +
                r.p.toFixed(2) +
                " kW · " +
                r.k.toFixed(3) +
                " kW/K · " +
                r.c.toFixed(3) +
                " kWh/K",
            ),
        ),
    );
  }
  if (page === 3)
    out =
      grid(
        card(
          care,
          reason +
            "<p>Last resident confirmation · " +
            (s.confirmed ? clock(s.confirmed) : "None") +
            "</p>" +
            action("I'm okay", "ok") +
            (s.phase === "Demo caregiver notified"
              ? action("Acknowledge as demo caregiver", "ack")
              : "") +
            range("Countdown minutes", "limit", 1, 30),
        ),
        card(
          "Virtual devices",
          lines(
            s.rooms.map(
              (r) =>
                r.name +
                " · " +
                (r.off || s.down ? "offline" : r.on ? "warming" : "idle") +
                " · last " +
                clock(r.beat),
            ),
          ),
        ),
      ) + timeline;
  if (page === 4)
    out =
      card(
        "Experience GHOST",
        [0, 7, 9, 10, 11]
          .map((i) => action(s.scenes[i], "scene", 0, i))
          .join("") +
          "<details><summary>More scenarios</summary>" +
          s.scenes
            .map((x, i) =>
              [0, 7, 9, 10, 11].includes(i) ? "" : action(x, "scene", 0, i),
            )
            .join("") +
          "</details>" +
          "<p>Each scenario resets this demo household.</p>" +
          [0, 1, 10, 60, 600]
            .map((v) => action(v ? v + "×" : "Pause", "speed", 0, v))
            .join("") +
          action("Reset", "scene", 0, 0) +
          range("Outdoor °C", "out", -10, 30) +
          'Replay morning → midnight <input aria-label="Replay" type=range min="' +
          (m.wake - 25) +
          '" max=1439 value="' +
          s.t +
          '" onchange="replay(+this.value)">',
      ) +
      grid(
        map,
        card(
          "What GHOST observed",
          reason +
            "<h3>" +
            care +
            "</h3>" +
            (s.deadline
              ? "If unanswered, notify demo caregiver."
              : s.phase.toLowerCase().includes("caregiver")
                ? "Awaiting resident confirmation."
                : "Monitoring simulated signals.") +
            action("Advance 5 min", "tick", 0, 5) +
            btn("Care dashboard", "go(3)"),
        ),
      ) +
      timeline;
  if (page === 5)
    out = card(
      "Household preferences",
      btn("Senior mode", "document.body.classList.toggle('senior')") +
        btn(
          "Speech · " + lang,
          "lang=lang==='en-IN'?'hi-IN':'en-IN';render()",
        ) +
        toggle("auto", "Predictive") +
        toggle("eco", "Eco · 0.6 kWh cap per forecast") +
        toggle("guest", "Guest") +
        action(
          s.visit
            ? "Cancel visit " + clock(s.visit)
            : "Authorise 1h visit in 15 min",
          "visit",
          0,
          s.visit ? 0 : 15,
        ) +
        action(s.away ? "Return" : "Away 3h", "away", 0, s.away ? 0 : 180) +
        range("Morning delay", "delay", 0, 180) +
        "<h3>Reset with a profile</h3>" +
        ["Older adult", "Professional", "Retired couple", "Night shift"]
          .map((x, i) => action(x, "profile", 0, i))
          .join(""),
    );
  if (page === 5)
    out += card(
      "For judges",
      btn("Energy comparison", "go(2)") + btn("Under the Hood", "go(6)"),
    );
  if (page === 6)
    out =
      card(
        "Demo execution path",
        "<h3>Browser → " +
          s.backend +
          " → dashboard</h3>Last request · " +
          s.ms +
          " ms backend · revision " +
          s.version +
          " · Rules v1<p>Last operation · " +
          (s.action || "join") +
          " · " +
          esc(s.route || "Home rules") +
          " · last assistant tool · " +
          (s.chat[0]?.[1] || "none") +
          "</p>Session cookie → validated demo operation → household state<p>" +
          reason +
          " · " +
          care +
          "</p>All tracks, sensors and notifications are synthetic.",
      ) + timeline;
  let opened = $("extra")?.open,
    readyTime = $("ready")?.value;
  $("view").innerHTML = out;
  if (opened && $("extra")) {
    $("extra").open = true;
    $("ready").value = readyTime;
  }
  if (!page && s.action === "routine")
    document.body.classList.toggle("night", s.reply.startsWith("Good night"));
}
async function replay(t) {
  await send("profile", 0, s.profile);
  if (t > s.t) await send("tick", 0, t - s.t);
}
setInterval(() => {
  if (
    s &&
    s.speed &&
    !busy &&
    !["INPUT", "SELECT"].includes(document.activeElement.tagName)
  )
    send("poll");
}, 1000);

let demoPreview = {
  rooms: [
    "Bedroom",
    "Bathroom",
    "Living room",
    "Kitchen",
    "Entrance",
    "Hallway",
  ].map((name, i) => ({
    name,
    temp: [21, 16, 19, 18, 15, 17][i],
    light: i === 2,
  })),
  tracks: [0],
};
s = demoPreview;
$("preview").innerHTML = twin()
  .split("<div class=camera")[0]
  .replaceAll('tabindex="0"', 'tabindex="-1"');
s = null;
