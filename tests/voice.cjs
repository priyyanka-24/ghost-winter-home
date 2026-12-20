const { chromium } = require("playwright-core");
(async () => {
  const browser = await chromium.launch({
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  });
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(5000);
    p.on("dialog", (d) => d.accept());
    p.on("pageerror", (e) => console.error(e));
    await p.addInitScript(() => {
      window.SpeechRecognition = class {
        start() {
          this.onresult({
            resultIndex: 0,
            results: [
              {
                isFinal: true,
                0: { transcript: "warm the bedroom to 23 degrees" },
              },
            ],
          });
        }
        stop() {}
        abort() {}
      };
    });
    await p.goto("http://127.0.0.1:8814/");
    const click = (n) =>
      p.getByRole("button", { name: n, exact: true }).first().click();
    await click("Try Demo →");
    await click("Tap to speak");
    await p.waitForFunction(() =>
      document.querySelector("#query").value.includes("23 degrees"),
    );
    await click("Send ↗");
    await p.waitForFunction(() =>
      document.querySelector("#answer").textContent.includes("23°C"),
    );
    console.log("Preview and send passed");
    await click("Record a clip");
    await p.waitForFunction(() =>
      document.querySelector("#micNote").textContent.includes("2 / 8"),
    );
    await click("Finish");
    await p.waitForFunction(() =>
      document.querySelector("#micNote").textContent.includes("deployed demo"),
    );
    console.log("Synthetic audio capture, stop and fallback passed");
    await click("☾ Good night");
    await p.waitForFunction(() => document.body.classList.contains("night"));
    await click("☀ Good morning");
    await p.waitForFunction(() => !document.body.classList.contains("night"));
    console.log("Routines passed");
  } finally {
    await browser.close();
  }
})();
