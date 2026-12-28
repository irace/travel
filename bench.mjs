import { chromium, webkit } from "playwright";
for (const type of [chromium, webkit]) {
  const b = await type.launch(type === chromium ? { channel: "chrome" } : {});
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    p.on("pageerror", console.error);
    await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
    await p.waitForSelector("#legend span");
    await p.click("#sphere");
    await p.waitForTimeout(500);
    if (process.env.SCREENSHOTS)
      await p.screenshot({ path: "/tmp/sphere" + type.name() + ".png" });
    console.log(
      type.name(),
      await p.evaluate(async () => {
        const map = document.querySelector("#map");
        const fire = (type, x) =>
          map.dispatchEvent(
            new PointerEvent(type, {
              clientX: x,
              clientY: 400,
              isPrimary: true,
              buttons: 1,
              bubbles: true,
            }),
          );
        const idle = [];
        for (let i = 0; i < 16; i++)
          idle.push(await new Promise(requestAnimationFrame));
        fire("pointerdown", 530);
        const times = [],
          draws = [];
        const raf = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = (cb) =>
          raf((t) => {
            const start = performance.now();
            cb(t);
            if (cb.name === "draw") draws.push(performance.now() - start);
          });
        for (let i = 0; i < 35; i++) {
          fire("pointermove", 540 + i * 9);
          await new Promise(requestAnimationFrame);
          times.push(performance.now());
        }
        fire("pointerup", 850);
        const sorted = times
          .slice(1)
          .map((t, i) => t - times[i])
          .sort((a, b) => a - b);
        return {
          idleMedian: idle
            .slice(1)
            .map((t, i) => t - idle[i])
            .sort((a, b) => a - b)[7],
          frames: draws.length,
          drawMedian: draws.sort((a, b) => a - b)[17],
          webgl: !!document.createElement("canvas").getContext("webgl"),
          median: sorted[17],
          p90: sorted[30],
        };
      }),
    );
  } finally {
    await b.close();
  }
}
