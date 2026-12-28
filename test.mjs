import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(
    engine === chromium ? { channel: "chrome" } : {},
  );
  try {
    for (const mobile of [false, true]) {
      const p = await browser.newPage({
        viewport: mobile
          ? { width: 390, height: 844 }
          : { width: 1440, height: 900 },
        isMobile: mobile,
        hasTouch: mobile,
      });
      p.setDefaultTimeout(5000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e));
      // Record where the canvas paints each poster so the test can tap its center.
      await p.addInitScript(() => {
        window.parkCenters = {};
        const proto = CanvasRenderingContext2D.prototype;
        const fillText = proto.fillText;
        proto.fillText = function (label, ...args) {
          if (typeof label === "number" && label > 1) {
            const { e, f } = this.getTransform();
            window.cluster = [
              e,
              f - 14 + this.canvas.getBoundingClientRect().top,
              label,
            ];
          }
          return fillText.call(this, label, ...args);
        };
        const drawImage = proto.drawImage;
        proto.drawImage = function (img, ...args) {
          if (img.src?.includes("/parks/")) {
            const [x, y, w, h] = args.slice(-4);
            window.parkCenters[img.src.split("/").pop()] = [
              x + w / 2,
              y + h / 2 + this.canvas.getBoundingClientRect().top,
            ];
          }
          return drawImage.call(this, img, ...args);
        };
      });
      await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
      await p.waitForSelector("#legend span");
      const click = (selector) =>
        mobile ? p.tap(selector) : p.click(selector);
      const stats = () => p.locator("#legend b").allTextContents();
      assert.deepEqual(await stats(), ["112", "7", "22", "32"]);
      await click("#parks");
      await p.waitForSelector("#gallery:not([hidden])");
      assert.equal(await p.innerText("#tally"), "7 of 63 visited");
      assert.equal(await p.locator(".parkCard").count(), 63);
      assert.equal(await p.locator(".parkCard.visited").count(), 7);
      await p.locator(".parkCard img").evaluateAll((imgs) =>
        Promise.all(
          imgs.map((img) => {
            img.loading = "eager";
            return img.decode();
          }),
        ),
      );
      if (process.env.SCREENSHOTS)
        await p.screenshot({ path: "/tmp/parks" + mobile + ".png" });
      await click("#scope button:last-child");
      assert.equal(await p.locator(".parkCard").count(), 7);
      assert.equal(await p.locator(".parkDate").count(), 7);
      assert.match(
        await p.innerText(".visited:first-child .parkDate"),
        /^Aug 2018$/,
      );
      const captions = await p
        .locator(".parkCard figcaption")
        .allTextContents();
      assert.ok(captions.includes("Acadia, ME"));
      assert.ok(captions.includes("Yellowstone, ID, MT, WY"));
      assert.equal(
        await p
          .locator(".parkCard")
          .filter({ hasText: "Joshua Tree" })
          .locator(".parkDate")
          .innerText(),
        "Feb–Mar 2019",
      );
      await click(".visited:first-child");
      assert.equal(await p.locator("dialog[open]").count(), 0);
      await click("#scope button:first-child");
      await p.fill("#parkSearch", "New River");
      await click(".parkCard");
      assert.equal(await p.locator("dialog[open]").count(), 0);
      await click("#flat");
      await p.waitForSelector("#mapView", { state: "visible" });
      await p.waitForTimeout(200);
      if (process.env.SCREENSHOTS)
        await p.screenshot({ path: "/tmp/travel" + mobile + ".png" });
      if (!mobile) {
        await p.mouse.move(685, 384);
        await p.waitForSelector("#tip");
        assert.match(await p.innerText("#tip"), /Marrakech/);
      }
      await p.waitForFunction(
        () => Object.keys(window.parkCenters).length === 7,
      );
      const [cx, cy, size] = await p.evaluate(() => window.cluster);
      if (mobile) await p.touchscreen.tap(cx, cy);
      else await p.mouse.click(cx, cy);
      await p.waitForSelector("dialog[open] article");
      assert.equal(await p.locator("dialog article").count(), size);
      assert.equal(await p.locator("dialog button").count(), 1);
      await click(".heading button");
      await click("#search");
      await p.fill("#search", "USA");
      await click("#results button:last-child");
      assert.equal(await p.locator("dialog[open]").count(), 0);
      for (const [region, expected] of [
        ["Pennsylvania", "October 2015"],
        ["Florida", "November 23, 2018"],
        ["Canada", "Çingleton"],
      ]) {
        await click("#search");
        await p.emulateMedia({
          colorScheme: region === "Pennsylvania" ? "dark" : "light",
        });
        await p.fill("#search", region);
        await click("#results button:last-child");
        await p.waitForSelector("dialog[open] article");
        assert.ok((await p.innerText("dialog")).includes(expected));
        assert.equal(await p.locator("dialog button").count(), 1);
        if (process.env.SCREENSHOTS)
          await p.screenshot({ path: "/tmp/" + region + mobile + ".png" });
        await click(".heading button");
      }
      await click("#reset");
      await p.waitForTimeout(350);
      const centers = await p.evaluate(() => window.parkCenters);
      async function toggle(layer) {
        await p.evaluate(() => (window.parkCenters = {}));
        await click('[data-layer="' + layer + '"]');
        await p.waitForTimeout(220);
        return p.evaluate(() => window.parkCenters);
      }
      assert.deepEqual(await toggle("pins"), centers);
      assert.deepEqual(await toggle("parks"), {});
      assert.deepEqual(await toggle("pins"), {});
      assert.deepEqual(await toggle("parks"), centers);
      for (const [file, [x, y]] of Object.entries(centers)) {
        if (mobile) await p.touchscreen.tap(x, y);
        else await p.mouse.click(x, y);
        await p.waitForSelector("dialog[open] .poster");
        assert.equal(await p.getAttribute(".poster", "src"), "parks/" + file);
        assert.match(await p.innerText("dialog"), /2018|2019|2024/);
        await click("dialog .poster");
        assert.equal(await p.locator("dialog[open]").count(), 1);
        if (mobile) await p.touchscreen.tap(10, 20);
        else await p.mouse.click(10, 20);
        await p.waitForSelector("dialog", { state: "hidden" });
      }
      await click("#search");
      await p.fill("#search", "National Park");
      assert.deepEqual(
        await p.locator("#results button span").allTextContents(),
        [
          "Acadia National ParkMaine, United States",
          "Biscayne National ParkFlorida, United States",
          "Everglades National ParkFlorida, United States",
          "Grand Canyon National ParkArizona, United States",
          "Grand Teton National ParkWyoming, United States",
          "Joshua Tree National ParkCalifornia, United States",
          "Yellowstone National ParkWyoming, United States",
        ],
      );
      await click("#results button:first-of-type");
      await p.waitForSelector("dialog[open] .poster");
      await click(".heading button");
      await p.waitForFunction(() => {
        const [x, y] = window.parkCenters["acadia.jpg"];
        const rect = document.querySelector("#map").getBoundingClientRect();
        return (
          Math.hypot(x - rect.width / 2, y - rect.top - rect.height / 2) < 2
        );
      });
      await click("#reset");
      await click("#sphere");
      await p.waitForTimeout(250);
      assert.equal(await p.getAttribute("#sphere", "aria-pressed"), "true");
      await click("#flat");
      await click("#people");
      assert.deepEqual(await p.locator("#menu button").allTextContents(), [
        "Me",
        "Me + Tracy",
      ]);
      await click('#menu button:has-text("Tracy")');
      assert.deepEqual(await stats(), ["23", "0", "9", "7"]);
      await click("#search");
      await p.fill("#search", "Paris");
      await click("#results button:first-child");
      assert.match(await p.innerText("dialog"), /June 2014/);
      assert.doesNotMatch(await p.innerText("dialog"), /Eddie/);
      await click(".heading button");
      await click("#reset");
      assert.equal(
        await p.locator("form,#add,#edit,input[type=file]").count(),
        0,
      );
      await click("#people");
      await click("#menu button:first-child");
      await p.waitForTimeout(400);
      const tap = (x, y) =>
        mobile ? p.touchscreen.tap(x, y) : p.mouse.click(x, y);
      const canvas = () =>
        p
          .locator("canvas")
          .last()
          .evaluate((el) => el.toDataURL());
      const initial = await canvas();
      const [x, y] = mobile ? [195, 370] : [685, 384];
      await tap(x, y);
      await tap(x, y);
      await p.waitForTimeout(500);
      assert.equal(await p.locator("dialog[open]").count(), 0);
      assert.ok(initial !== (await canvas()), "double tap should zoom");
      await click("#reset");
      await p.waitForTimeout(350);
      if (!mobile) {
        await tap(x, y);
        await p.waitForSelector("dialog[open]");
        assert.match(await p.innerText("dialog"), /Marrakech/);
        await click(".heading button");
        // Emulate a browser theme that overrides the CSS ocean color.
        await p.addStyleTag({
          content: "#map:not(.round){background:#064858}",
        });
        const oceanAlpha = () =>
          p
            .locator("canvas")
            .last()
            .evaluate(
              (el) => el.getContext("2d").getImageData(565, 420, 1, 1).data[3],
            );
        assert.equal(await oceanAlpha(), 0);
        await p.mouse.move(550, 500);
        await p.mouse.down();
        await p.mouse.move(565, 500, { steps: 4 });
        assert.equal(
          await oceanAlpha(),
          0,
          "panning should preserve the background",
        );
        await p.mouse.up();
        await click("#reset");
        await p.waitForTimeout(400);
        await p.mouse.move(565, 500);
        const vector = () =>
          p.evaluate(() => {
            const [a, b] = ["acadia.jpg", "everglades.jpg"].map(
              (k) => window.parkCenters[k],
            );
            return [a[0], a[1], Math.hypot(a[0] - b[0], a[1] - b[1])];
          });
        await click("#out");
        await p.waitForTimeout(250);
        await p.mouse.move(565, 500);
        const before = await vector();
        await p.mouse.wheel(35, 24);
        await p.waitForTimeout(65);
        assert.equal(
          await oceanAlpha(),
          0,
          "scrolling should preserve the background",
        );
        await p.waitForTimeout(350);
        const after = await vector();
        assert.ok(
          Math.abs(after[0] - before[0] + 35) < 2,
          JSON.stringify({ before, after }),
        );
        assert.ok(Math.abs(after[1] - before[1] + 24) < 2);
        assert.ok(Math.abs(after[2] - before[2]) < 2);
        await p.locator("#map").evaluate((map) =>
          map.dispatchEvent(
            new WheelEvent("wheel", {
              ctrlKey: true,
              deltaY: -30,
              clientX: 560,
              clientY: 490,
            }),
          ),
        );
        await p.waitForTimeout(300);
        assert.ok((await vector())[2] > after[2] * 1.2, "pinch should zoom");
      }
      await click("#sphere");
      await p.waitForTimeout(350);
      const globe = await canvas();
      await p.mouse.move(x, y);
      await p.mouse.down();
      await p.mouse.move(x + 130, y + 50, { steps: 8 });
      await p.mouse.up();
      await p.waitForTimeout(350);
      assert.ok(globe !== (await canvas()), "drag should rotate");
      assert.equal(await p.locator("dialog[open]").count(), 0);
      assert.deepEqual(errors, []);
      console.log(engine.name(), mobile ? "mobile" : "desktop", "passed");
      await p.close();
    }
  } finally {
    await browser.close();
  }
}
