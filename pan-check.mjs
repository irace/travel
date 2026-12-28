import { chromium, webkit } from "playwright";
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(
    engine === chromium ? { channel: "chrome" } : {},
  );
  try {
    const p = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    });
    await p.addInitScript(() => {
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (img, ...a) {
        if (img.src?.includes("/acadia.jpg")) window.acadia = a.slice(-4, -2);
        return draw.call(this, img, ...a);
      };
    });
    await p.goto(process.env.TEST_URL ?? "http://127.0.0.1:5173/");
    await p.waitForFunction(() => window.acadia);
    for (const zoom of ["base", "out"]) {
      if (zoom === "out") await p.click("#out");
      await p.waitForTimeout(450);
      console.log(
        engine.name(),
        zoom,
        await p.evaluate(async () => {
          const times = [],
            initial = window.acadia,
            pan = document.querySelector("#map");
          for (let i = 0; i < 42; i++) {
            pan.dispatchEvent(
              new WheelEvent("wheel", {
                deltaX: 3,
                deltaY: 2,
                cancelable: true,
              }),
            );
            await new Promise(requestAnimationFrame);
            times.push(performance.now());
          }
          const drag = window.acadia;
          await new Promise((r) => setTimeout(r, 450));
          return {
            initial,
            drag,
            end: window.acadia,
            ms: Math.round((times.at(-1) - times[0]) / 41),
          };
        }),
      );
    }
  } finally {
    await browser.close();
  }
}
