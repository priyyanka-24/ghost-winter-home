const { chromium } = require("playwright-core");
(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    let p = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    let errors = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    p.on("pageerror", (e) => console.log(String(e)));
    p.on("dialog", (d) => {
      console.log(d.message());
      d.dismiss();
    });
    p.on("requestfailed", (r) => console.log(r.failure()));
    p.on("console", (m) => console.log(m.text()));
    p.setDefaultTimeout(2200);
    await p.goto("http://127.0.0.1:8814/");
    let click = async (name) =>
      p.getByRole("button", { name, exact: true }).first().click();
    await click("Try Demo →");
    await p.waitForSelector("#view svg");
    await p.fill("#query", "warm bathroom to 24 degrees");
    await click("Send ↗");
    await p.waitForFunction(() =>
      document.querySelector("#answer").textContent.includes("warming"),
    );
    await click("+ 5 min");
    await p.waitForFunction(
      () => parseFloat(document.querySelector(".temp").textContent) > 16,
    );
    await p.evaluate(() => scrollTo(0, 0));
    await p.screenshot({ path: "dist/preview.png" });
    await click("Stop");
    await p.waitForFunction(() =>
      document.querySelector("#answer").textContent.includes("cancelled"),
    );
    await click("Experience GHOST");
    await click("Internet outage");
    await p.waitForSelector("#alert:not(:empty)");
    await click("Missed morning");
    await p.waitForFunction(() =>
      document.querySelector("#alert").textContent.includes("remaining"),
    );
    await click("Advance 5 min");
    await p.waitForFunction(() =>
      document.querySelector("#alert").textContent.includes("notified"),
    );
    await click("Care");
    await click("Acknowledge as demo caregiver");
    await p.waitForFunction(() =>
      document.querySelector("#alert").textContent.includes("acknowledged"),
    );
    await click("I'm okay");
    await p.waitForFunction(
      () => !document.querySelector("#alert").textContent,
    );
    await p.setViewportSize({ width: 390, height: 844 });
    for (let name of [
      "Home",
      "Intelligence",
      "Care",
      "Experience GHOST",
      "⚙ Settings",
      "Energy comparison",
      "⚙ Settings",
      "Under the Hood",
    ]) {
      await click(name);
      const width = await p.evaluate(() => document.body.scrollWidth);
      console.log(name, width);
      if (width > 390) throw Error(name + " overflows at mobile width");
    }
    console.log(errors);
    if (errors.length) throw Error("Browser errors");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
