import { createSphere } from "./sphere.js";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  geoPath,
  geoEquirectangular,
  geoOrthographic,
  geoCentroid,
  geoDistance,
  geoGraticule10,
} from "d3-geo";
import { feature } from "topojson-client";

const canvas = document.querySelector("canvas"),
  ctx = canvas.getContext("2d");
const container = document.querySelector("#map");
const stretch = 1.18;
const crs = {
  ...L.CRS.EPSG4326,
  transformation: new L.Transformation(1 / 180, 1, -stretch / 180, 0.5),
};
const flatPath = geoPath(
  geoEquirectangular()
    .translate([0, 0])
    .scale(180 / Math.PI)
    .reflectY(true)
    .precision(0.005),
).digits(5);
const map = L.map(container, {
  crs,
  zoomSnap: 0,
  scrollWheelZoom: false,
  doubleClickZoom: false,
  zoomControl: false,
  attributionControl: false,
  zoomAnimation: false,
  maxZoom: 14,
  minZoom: -1,
  bounceAtZoomLimits: false,
});
const globe = geoOrthographic(),
  path = geoPath(globe),
  grid = geoGraticule10();
let round = false,
  w,
  h,
  base,
  radius,
  rotation,
  places = [],
  regions = [],
  layers = {},
  pins = [],
  hover,
  frame;
const land = "#faf9f4",
  water = "#cde6f2",
  country = "#93d9cc",
  state = "#41b1a3";
const anchors = {
  USA: [-104, 39],
  CAN: [-106, 57],
  RUS: [94, 60],
  AUS: [134, -24],
  CHN: [104, 36],
  FRA: [2, 46],
  NOR: [9, 62],
  GBR: [-2, 54],
  IDN: [117, -4],
  BRA: [-51, -10],
  MEX: [-103, 23],
  ARG: [-66, -39],
  CHL: [-71, -29],
  GRL: [-42, 73],
  NZL: [173, -41],
  JPN: [139, 36],
  ZAF: [24, -30],
  IND: [79, 22],
};
const seas = [
  ["North Pacific", -146, 10],
  ["North Atlantic", -39, 33],
  ["South Atlantic", -18, -24],
  ["South Pacific", -117, -23],
  ["Indian", 77, -23],
  ["Pacific", 161, 12],
];
const priority =
  "CAN RUS CHN BRA AUS IND MEX ARG GRL USA DZA SAU KAZ MNG IRN SDN COD ETH NAM PER BOL JPN ESP TUR SWE IDN ZAF EGY NGA PAK UKR FIN FRA".split(
    " ",
  );
const coords = (p) =>
  round
    ? geoDistance(globe.invert([w / 2, h / 2]), p) < Math.PI / 2
      ? globe(p)
      : null
    : map.latLngToContainerPoint([p[1], p[0]]);
function project(p) {
  const q = coords(p);
  return round ? q : [q.x, q.y];
}
export async function boundaries() {
  const sets = await Promise.all(
    ["countries", "states"].map(async (name) => {
      const t = await (await fetch("./" + name + ".json")).json();
      return feature(t, t.objects.regions).features;
    }),
  );
  for (const f of sets.flat()) {
    f.name = f.properties.name;
    f.center = anchors[f.id] || geoCentroid(f);
    f.flat = new Path2D(flatPath(f));
    f.bounds = flatPath.bounds(f);
    f.area = flatPath.area(f);
    f.rank = priority.includes(f.id)
      ? priority.indexOf(f.id)
      : 1000 - f.area / 100;
    regions.push(f);
  }
  regions.sort((a, b) => a.rank - b.rank);
  return sets;
}
const redraw = () => {
  if (!frame) frame = requestAnimationFrame(draw);
};
function resize() {
  w = container.clientWidth;
  h = container.clientHeight;
  const d = Math.min(devicePixelRatio, 2.5);
  canvas.width = w * d;
  canvas.height = h * d;
  ctx.setTransform(d, 0, 0, d, 0, 0);
  base = Math.log2((Math.max(w / 326, h / 190) * 180) / 256);
  map.invalidateSize();
  map.setMinZoom(base - 0.55);
  reset();
}
function reset() {
  radius = Math.min(w, h) * 0.465;
  rotation = [23, -24];
  map.setView([14, w < h ? -88 : 0], base, { animate: false });
  redraw();
}
let atlas,
  sphere,
  visited,
  moving = false,
  idleTimer;
function motion() {
  moving = true;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    moving = false;
    redraw();
  }, 140);
}
function paint(ctx, scale, spherical, cached = false) {
  // Draw the US base first, then shade only visited states unless the whole country was explicitly marked.
  const statesOnly =
    layers.states &&
    places.some((p) => p.state) &&
    !places.some((p) => p.country === "USA" && !p.state && !p.coordinates);
  const viewport = !cached && !spherical && map.getBounds();
  const fillUS = layers.countries && visited.has("USA") && !statesOnly;
  for (const isState of [false, true])
    for (const f of regions) {
      if ((f.id.length === 2) !== isState) continue;
      if (viewport) {
        const [[west, south], [east, north]] = f.bounds;
        if (
          east < viewport.getWest() ||
          west > viewport.getEast() ||
          north < viewport.getSouth() ||
          south > viewport.getNorth()
        )
          continue;
      }
      const shape = spherical ? new Path2D(path(f) || "") : f.flat;
      const active =
        visited.has(f.id) &&
        layers[isState ? "states" : "countries"] &&
        !(statesOnly && f.id === "USA");
      const fill = active
        ? isState
          ? state
          : country
        : isState && fillUS
          ? country
          : land;
      ctx.fillStyle = !cached && hover === f ? "#64c4b9" : fill;
      ctx.strokeStyle = fill !== land ? "#ffffff" : "#c5cfcb";
      ctx.lineWidth = (active ? 1 : 0.8) / (spherical ? 1 : scale);
      ctx.fill(shape);
      ctx.stroke(shape);
    }
}
// Cache a world texture for both spinning and fast flat-map gestures.
function texture() {
  if (atlas) return atlas;
  atlas = document.createElement("canvas");
  atlas.width = 4096;
  atlas.height = 2048;
  const c = atlas.getContext("2d");
  const scale = atlas.width / 360;
  // Keep the flat ocean transparent so the same CSS background shows through
  // both the cached gesture frames and the detailed resting frames.
  if (round) {
    c.fillStyle = water;
    c.fillRect(0, 0, atlas.width, atlas.height);
  }
  c.translate(2048, 1024);
  c.scale(scale, -scale);
  c.strokeStyle = "#6599af21";
  c.lineWidth = 0.15;
  c.beginPath();
  for (let i = -180; i <= 180; i += 15) {
    c.moveTo(i, -90);
    c.lineTo(i, 90);
  }
  for (let i = -90; i <= 90; i += 15) {
    c.moveTo(-180, i);
    c.lineTo(180, i);
  }
  c.stroke();
  paint(c, 5, false, true);
  return atlas;
}
const posters = new Map();
function posterFor(src) {
  if (!posters.has(src)) {
    const img = new Image();
    img.onload = redraw;
    img.src = src;
    posters.set(src, img);
  }
  return posters.get(src);
}

// Keep the overview spacing stable, then center posters as the parks separate.
function placePosters(parks, boxes, scale) {
  const offset = Math.max(0, Math.min(1, (52 - scale) / 44));
  const r = w < 600 ? 17 : 19;
  return parks.map(({ x: ax, y: ay, p }) => {
    const [dx, dy] = p.markerOffset ?? [0, -1.4];
    const x = ax + dx * r * offset,
      y = ay + dy * r * offset;
    boxes.push([x - r, y - r, x + r, y + r]);
    return { x, y, ax, ay, r, p, group: [p] };
  });
}
function drawPoster({ x, y, r, p }) {
  const image = posterFor(p.poster);
  const radius = r + (hover === p ? 2 : 0);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = "white";
  ctx.shadowColor = "#122d3b66";
  ctx.shadowOffsetY = 2;
  ctx.shadowBlur = 7;
  ctx.fill();
  ctx.shadowBlur = ctx.shadowOffsetY = 0;
  ctx.beginPath();
  ctx.arc(x, y, radius - 2.5, 0, Math.PI * 2);
  ctx.clip();
  if (image.naturalWidth) {
    const size = Math.min(image.naturalWidth, image.naturalHeight) * 0.94;
    ctx.drawImage(
      image,
      (image.naturalWidth - size) / 2,
      (image.naturalHeight - size) * 0.6,
      size,
      size,
      x - radius,
      y - radius,
      radius * 2,
      radius * 2,
    );
  } else {
    ctx.fillStyle = "#087e76";
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    ctx.fillStyle = "white";
    ctx.font = "bold 14px sans-serif";
    ctx.fillText(p.name[0], x, y);
  }
  ctx.restore();
}

function draw() {
  frame = null;
  ctx.clearRect(0, 0, w, h);
  const scale = round
    ? (radius * Math.PI) / 180
    : map.options.crs.scale(map.getZoom()) / 180;
  const origin = project([0, 0]);
  ctx.save();
  if (round) {
    globe
      .translate([w / 2, h / 2])
      .scale(radius)
      .rotate(rotation);
  }
  if (round && sphere === undefined) sphere = createSphere(canvas);
  const accelerated =
    round &&
    sphere &&
    (radius < 1700 || moving) &&
    sphere.draw(texture(), w, h, radius, rotation);
  if (sphere) sphere.surface.hidden = !accelerated;
  if (!round && moving && scale < 20) {
    ctx.drawImage(
      texture(),
      origin[0] - 180 * scale,
      origin[1] - 90 * scale * stretch,
      scale * 360,
      scale * 180 * stretch,
    );
  } else if (!accelerated) {
    if (round) {
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, radius, 0, Math.PI * 2);
      ctx.fillStyle = water;
      ctx.shadowColor = "#21546b44";
      ctx.shadowBlur = 32;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.clip();
      ctx.strokeStyle = "#578eaa24";
      ctx.lineWidth = 0.65;
      ctx.stroke(new Path2D(path(grid)));
    } else {
      ctx.translate(...origin);
      ctx.scale(scale, -scale * stretch);
      ctx.strokeStyle = "#6599af21";
      ctx.lineWidth = 0.7 / scale;
      ctx.beginPath();
      for (let i = -180; i <= 180; i += 15) {
        ctx.moveTo(i, -90);
        ctx.lineTo(i, 90);
      }
      for (let i = -90; i <= 90; i += 15) {
        ctx.moveTo(-180, i);
        ctx.lineTo(180, i);
      }
      ctx.stroke();
    }
    paint(ctx, scale, round);
  }
  if (accelerated && hover?.flat) {
    ctx.fillStyle = "#64c4b9";
    ctx.fill(new Path2D(path(hover) || ""));
  }
  ctx.restore();
  pins = [];
  const parks = [],
    boxes = [];
  for (const p of places) {
    const park = p.category === "park";
    if (!p.coordinates || !(park ? layers.parks : layers.pins)) continue;
    const q = project(p.coordinates);
    if (!q) continue;
    const [x, y] = q;
    if (park) {
      parks.push({ x, y, p });
      continue;
    }
    const neighbor = pins.find((k) => Math.hypot(x - k.x, y - k.y) < 24);
    if (neighbor) neighbor.group.push(p);
    else pins.push({ x, y, p, group: [p] });
    boxes.push([x - 12, y - 26, x + 12, y + 2]);
  }
  const markers = placePosters(parks, boxes, scale);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  function label(x, y, name, font, color, pad = 6) {
    ctx.font = font;
    const width = ctx.measureText(name).width / 2 + pad;
    if (
      x < width ||
      x > w - width ||
      y < 10 ||
      y > h - 10 ||
      boxes.some(
        ([a, b, c, d]) =>
          x + width > a && x - width < c && y + 10 > b && y - 10 < d,
      )
    )
      return;
    boxes.push([x - width, y - 9, x + width, y + 9]);
    ctx.fillStyle = color;
    ctx.fillText(name, x, y);
  }
  if (!round)
    for (const [sea, x, y] of seas) {
      const [a, b] = project([x, y]);
      if (scale < 14) {
        const font = "italic 15px Georgia,serif";
        label(a, b, sea, font, "#58839b");
        label(a, b + 20, "Ocean", font, "#58839b");
      }
    }
  for (const f of regions) {
    const small = f.id.length === 2;
    if (
      (small && scale < 16) ||
      f.area * scale * scale < 1100 ||
      f.id === "ATA"
    )
      continue;
    if (round && geoDistance(globe.invert([w / 2, h / 2]), f.center) > 1.18)
      continue;
    const q = project(f.center);
    if (!q) continue;
    const big = f.area * scale * scale > 16500;
    const title = small && scale < 32 ? f.id : f.name;
    if (title.length * 5 > Math.sqrt(f.area) * scale * 1.65) continue;
    label(
      ...q,
      title
        .toUpperCase()
        .split("")
        .join(big ? "\u2009" : "\u200a"),
      (big ? "600 12" : "500 10") + 'px "Inter Variable",sans-serif',
      visited.has(f.id) ? "#29675f" : "#788384",
      10,
    );
  }
  for (const pin of pins.sort((a, b) => a.y - b.y || a.x - b.x)) {
    const { x, y, p, group } = pin;
    ctx.save();
    ctx.translate(x, y);
    const s = p === hover ? 1.3 : 1;
    ctx.scale(s, s);
    ctx.shadowColor = "#61291255";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    ctx.fillStyle = p === hover ? "#da3d21" : "#fa6044";
    ctx.strokeStyle = "white";
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-2, -3, -9, -9, -9, -15);
    ctx.arc(0, -15, 9, Math.PI, 2 * Math.PI);
    ctx.bezierCurveTo(9, -9, 2, -3, 0, 0);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.stroke();
    ctx.fillStyle = "white";
    if (group.length > 1) {
      ctx.font = 'bold 10px "Inter Variable",sans-serif';
      ctx.fillText(group.length, 0, -14.5);
    } else {
      ctx.beginPath();
      ctx.arc(0, -15, 3.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  for (const { x, y, ax, ay, r } of markers) {
    if (Math.hypot(x - ax, y - ay) <= r) continue;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(x, y);
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = "#ffffffcc";
    ctx.stroke();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "#245d58";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ax, ay, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = "#087e76";
    ctx.fill();
    ctx.strokeStyle = "white";
    ctx.stroke();
  }
  markers.forEach(drawPoster);
  pins.push(...markers);
}
function hit(x, y) {
  const marker = pins.find((k) => k.r && Math.hypot(k.x - x, k.y - y) <= k.r);
  if (marker) return { pin: marker.p, point: marker.p.coordinates, x, y };

  if (round && Math.hypot(x - w / 2, y - h / 2) > radius) return {};
  const pt = round ? globe.invert([x, y]) : map.containerPointToLatLng([x, y]);
  const point = round ? pt : [pt.lng, pt.lat];
  if (Math.abs(point[1]) > 90 || Math.abs(point[0]) > 180) return {};
  const pin = [...pins]
    .reverse()
    .find(
      (k) =>
        !k.r &&
        (Math.hypot(k.x - x, k.y - y - 13) < 12 ||
          Math.hypot(k.x - x, k.y - y) < 5),
    );
  ctx.save();
  ctx.resetTransform();
  const inside = (f) => {
    const [[west, south], [east, north]] = f.bounds;
    return (
      point[0] >= west &&
      point[0] <= east &&
      point[1] >= south &&
      point[1] <= north &&
      ctx.isPointInPath(f.flat, ...point)
    );
  };
  const region =
    regions.find((f) => f.id.length === 2 && inside(f)) ||
    regions.find((f) => f.id.length === 3 && f.id !== "USA" && inside(f));
  ctx.restore();
  return { point, region, pin: pin?.p, group: pin?.group, x, y };
}
export function start(onHover, onClick) {
  let pending, lastTap, pinch;
  function cancelTap() {
    clearTimeout(pending);
    lastTap = null;
  }
  // At wide zooms the viewport can exceed the entire projected world.
  // Keep its center on the map without Leaflet animating back after each pan.
  map.on("moveend", () => {
    const { lat, lng } = map.getCenter();
    const pixel = 180 / map.options.crs.scale(map.getZoom());
    if (Math.abs(lat) <= 90 + pixel && Math.abs(lng) <= 180 + pixel) return;
    map.setView(
      [Math.max(-90, Math.min(90, lat)), Math.max(-180, Math.min(180, lng))],
      map.getZoom(),
      { animate: false },
    );
  });
  map.on("move", () => {
    hover = null;
    cancelTap();
    motion();
    redraw();
    onHover({});
  });
  let drag;
  const local = (e) => [
    e.clientX,
    e.clientY - container.getBoundingClientRect().top,
  ];
  container.onpointerdown = (e) => {
    hover = null;
    redraw();
    if (!e.isPrimary) {
      cancelTap();
      drag = null;
      return;
    }
    if (round && e.isTrusted) container.setPointerCapture(e.pointerId);
    drag = { pos: local(e), rotation, moved: !e.isPrimary };
    onHover({});
  };
  container.onpointermove = (e) => {
    const [x, y] = local(e);
    if (drag) {
      const dx = x - drag.pos[0],
        dy = y - drag.pos[1];
      if (Math.hypot(dx, dy) > 4) {
        drag.moved = true;
        cancelTap();
      }
      if (!drag.moved) return;
      motion();
      if (round) {
        rotation = [
          drag.rotation[0] + (dx * 65) / radius,
          Math.max(-89, Math.min(89, drag.rotation[1] - (dy * 65) / radius)),
        ];
        redraw();
      }
    } else if (e.pointerType !== "touch") {
      const info = hit(x, y);
      const previous = hover;
      hover = onHover(info);
      container.style.cursor = hover ? "pointer" : "";
      if (previous !== hover) redraw();
    }
  };
  container.onpointerleave = () => {
    hover = null;
    onHover({});
    redraw();
  };
  window.addEventListener("pointerup", (e) => {
    const tap =
      drag && !drag.moved && e.target.closest("#map") && e.button === 0;
    drag = null;
    if (!tap) return;
    const [x, y] = local(e);
    const now = performance.now();
    if (
      lastTap &&
      now - lastTap.time < 330 &&
      Math.hypot(x - lastTap.x, y - lastTap.y) < 24
    ) {
      cancelTap();
      if (round) {
        const p = hit(x, y).point;
        if (p) rotation = [-p[0], -p[1]];
        zoom(1);
      } else
        map.setZoomAround(
          L.point(x, y),
          map.getZoom() + (e.shiftKey ? -1 : 1.25),
        );
      return;
    }
    cancelTap();
    lastTap = { x, y, time: now };
    const info = hit(x, y);
    if (info.pin || (info.region && visited.has(info.region.id)))
      pending = setTimeout(() => onClick(info), 330);
  });
  window.addEventListener("pointercancel", () => {
    drag = null;
    cancelTap();
  });
  document.addEventListener("pointerdown", (e) => {
    if (!container.contains(e.target)) cancelTap();
  });
  function rotateBy(dx, dy) {
    rotation = [
      rotation[0] + (dx * 65) / radius,
      Math.max(-89, Math.min(89, rotation[1] - (dy * 65) / radius)),
    ];
    hover = null;
    onHover({});
    motion();
    redraw();
  }
  // Leaflet handles the flat map. On the globe, use the midpoint for
  // rotation and only the change in finger separation for magnification.
  function touchPair([a, b]) {
    return {
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    };
  }
  container.addEventListener("touchstart", (e) => {
    if (round && e.touches.length === 2) pinch = touchPair(e.touches);
  });
  container.addEventListener("touchmove", (e) => {
    if (!round || !pinch || e.touches.length !== 2) return;
    const next = touchPair(e.touches);
    rotateBy(next.x - pinch.x, next.y - pinch.y);
    if (next.distance && pinch.distance && next.distance !== pinch.distance)
      zoom(Math.log2(next.distance / pinch.distance));
    pinch = next;
  });
  for (const event of ["touchend", "touchcancel"])
    container.addEventListener(event, () => (pinch = null));
  // Safari on macOS emits gesture events for trackpad pinches.
  let gestureScale;
  container.addEventListener("gesturestart", (e) => {
    if (navigator.maxTouchPoints) return;
    e.preventDefault();
    gestureScale = e.scale;
  });
  container.addEventListener("gesturechange", (e) => {
    if (!gestureScale || !e.scale) return;
    e.preventDefault();
    const step = Math.log2(e.scale / gestureScale);
    gestureScale = e.scale;
    if (round) zoom(step);
    else
      map.setZoomAround(L.point(...local(e)), map.getZoom() + step, {
        animate: false,
      });
  });
  container.addEventListener("gestureend", () => (gestureScale = null));
  let panX = 0,
    panY = 0,
    delta = 0,
    wheelFrame,
    anchor;
  function applyWheel() {
    wheelFrame = null;
    const x = Math.round(panX),
      y = Math.round(panY);
    panX -= x;
    panY -= y;
    if (x || y) {
      if (round) rotateBy(-x, -y);
      else map.panBy([x, y], { animate: false });
    }
    if (delta) {
      const step = Math.max(-1.5, Math.min(1.5, delta));
      delta = 0;
      if (round) zoom(step);
      else map.setZoomAround(anchor, map.getZoom() + step, { animate: false });
    }
    // Wheel input is already batched in requestAnimationFrame. Paint this
    // frame instead of waiting a second frame for the normal move handler.
    if (frame) {
      cancelAnimationFrame(frame);
      draw();
    }
  }
  container.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      cancelTap();
      if (gestureScale) return;
      const units = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1;
      // Chromium exposes a trackpad pinch as a Ctrl-modified wheel event.
      if (e.ctrlKey) {
        anchor = L.point(...local(e));
        delta -= (e.deltaY * units) / 55;
      } else {
        panX += e.deltaX * units;
        panY += e.deltaY * units;
      }
      if (!wheelFrame) wheelFrame = requestAnimationFrame(applyWheel);
    },
    { passive: false },
  );
  function zoom(n) {
    motion();
    hover = null;
    onHover({});
    if (round) {
      radius = Math.max(
        Math.min(w, h) * 0.27,
        Math.min(30000, radius * 2 ** n),
      );
      redraw();
    } else map.setZoom(map.getZoom() + n);
  }
  document.querySelector("#in").onclick = () => zoom(0.8);
  document.querySelector("#out").onclick = () => zoom(-0.8);
  document.querySelector("#reset").onclick = reset;
  for (const id of ["flat", "sphere"])
    document.querySelector("#" + id).onclick = () => {
      if (round !== (id === "sphere")) atlas = null;
      round = id === "sphere";
      container.classList.toggle("round", round);
      for (const handler of ["dragging", "touchZoom", "keyboard"])
        map[handler][round ? "disable" : "enable"]();
      for (const button of document.querySelectorAll("#mode button"))
        button.setAttribute("aria-pressed", button.id === id);
      reset();
    };
  new ResizeObserver(resize).observe(container);
  resize();
}
export function update(data, visible) {
  places = data;
  visited = new Set(places.flatMap((p) => [p.country, p.state]));
  atlas = null;
  layers = visible;
  hover = null;
  redraw();
}
export function focus([lon, lat], level) {
  if (round) {
    rotation = [-lon, -lat];
    radius = level * 160;
    redraw();
  } else map.setView([lat, lon], Math.log2((level * 180) / 256));
}
