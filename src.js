import "@fontsource-variable/inter/index.css";
import "./style.css";
import {
  createElement,
  Plus,
  Users,
  ChevronDown,
  Search,
  List,
  Map as MapIcon,
  Globe,
  Locate,
  Minus,
  MapPin,
  Trees,
  X,
  Check,
  CalendarDays,
  ChevronRight,
} from "lucide";
import catalog from "./parks.json";
import { boundaries, start, update, focus } from "./map.js";

const $ = (q) => document.querySelector(q);
const icon = (n) => createElement(n, { "aria-hidden": "true" }).outerHTML;
const icons = {
  trees: Trees,
  users: Users,
  "chevron-down": ChevronDown,
  search: Search,
  list: List,
  map: MapIcon,
  globe: Globe,
  locate: Locate,
  plus: Plus,
  minus: Minus,
};
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => (el.outerHTML = icon(icons[el.dataset.icon])));
const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const dialog = $("dialog"),
  menu = $("#menu"),
  tip = $("#tip"),
  search = $("#search"),
  results = $("#results");

const [[countries, states], data] = await Promise.all([
  boundaries(),
  fetch("./travel.json").then((r) => r.json()),
]);
const regions = [...countries, ...states].sort((a, b) =>
  a.name.localeCompare(b.name),
);
const byId = (id) => regions.find((r) => r.id === id);
const locationOf = (p) =>
  [byId(p.state)?.name, byId(p.country)?.name].filter(Boolean).join(", ");
const title = (p) => p.name || byId(p.state || p.country)?.name;
const layers = { pins: true, parks: true, countries: true, states: true };
let filter = "",
  visible = [];
const matches = (v) => !filter || v.with?.includes(filter);
const travelers = [
  ["", "Me"],
  ["Tracy", "Me + Tracy"],
];
function render() {
  visible = data.filter((p) => p.visits.some(matches));
  $("#people").classList.toggle("active", !!filter);
  $("#people span").textContent = travelers.find(
    ([value]) => value === filter,
  )[1];
  $("#people").setAttribute("aria-label", $("#people span").textContent);
  $("#empty").hidden = visible.length > 0 || !filter;
  const count = (k) => new Set(visible.map((p) => p[k]).filter(Boolean)).size;
  const entries = [
    [
      "pins",
      icon(MapPin),
      visible.filter((p) => p.coordinates && p.category !== "park").length,
      "Places",
    ],
    [
      "parks",
      icon(Trees),
      visible.filter((p) => p.category === "park").length,
      "Parks",
    ],
    ["countries", "<em></em>", count("country"), "Countries"],
    [
      "states",
      "<em></em>",
      count("state") - Number(visible.some((p) => p.state === "DC")),
      "US states",
    ],
  ];
  $("#legend").innerHTML = entries
    .map(
      ([key, symbol, total, label]) =>
        `<button aria-pressed="${layers[key]}" data-layer="${key}">${symbol}<span><b>${total}</b> ${label}</span></button>`,
    )
    .join("");
  update(visible, layers);
  if (!$("#gallery").hidden) renderGallery();
  hide();
}
$("#empty button").onclick = () => {
  filter = "";
  render();
};
$("#legend").onclick = (e) => {
  const k = e.target.closest("button")?.dataset.layer;
  if (k) {
    layers[k] = !layers[k];
    render();
  }
};
function hide() {
  menu.hidden = tip.hidden = results.hidden = true;
  search.value = "";
}
function showMenu(id, choices, fn) {
  const open = menu.hidden || menu.dataset.id !== id;
  hide();
  if (!open) return;
  menu.dataset.id = id;
  menu.innerHTML = choices
    .map(
      ([label, i, selected]) =>
        "<button>" +
        icon(i) +
        esc(label) +
        (selected ? icon(Check) : "") +
        "</button>",
    )
    .join("");
  menu.hidden = false;
  menu.style.right =
    Math.max(12, innerWidth - $("#" + id).getBoundingClientRect().right) + "px";
  menu.onclick = (e) => {
    const i = [...menu.children].indexOf(e.target.closest("button"));
    if (i >= 0) {
      hide();
      fn(i);
    }
  };
}
$("#people").onclick = () => {
  showMenu(
    "people",
    travelers.map(([value, label]) => [label, Users, filter === value]),
    (i) => {
      filter = travelers[i][0];
      render();
    },
  );
};
document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest("#menu,#people")) menu.hidden = true;
  if (!e.target.closest("#finder")) {
    results.hidden = true;
    search.value = "";
  }
});
document.onkeydown = (e) => {
  if (e.key === "Escape") {
    hide();

    search.blur();
  }
};
function placeIcon(p) {
  return p.poster
    ? '<img class="thumbnail" alt="" src="' + esc(p.poster) + '">'
    : icon(p.coordinates ? MapPin : MapIcon);
}
function browse() {
  const q = search.value.trim().toLowerCase();
  const matching = [...visible]
    .sort((a, b) => title(a).localeCompare(title(b)))
    .filter((p) => (title(p) + " " + locationOf(p)).toLowerCase().includes(q));
  const parks = matching.filter((p) => p.category === "park");
  const others = matching.filter((p) => p.category !== "park");
  const items = [...parks, ...others];
  if (q)
    items.push(
      ...regions.filter(
        (f) => f.name.toLowerCase().includes(q) || f.id.toLowerCase() === q,
      ),
    );
  results.innerHTML =
    items
      .map(
        (p, i) =>
          (parks.length && i === 0
            ? "<h3>Parks</h3>"
            : parks.length && i === parks.length
              ? "<h3>Places</h3>"
              : "") +
          "<button>" +
          placeIcon(p) +
          "<span>" +
          esc(title(p)) +
          "<small>" +
          esc(
            p.id ? (p.id.length === 2 ? "US state" : "Country") : locationOf(p),
          ) +
          "</small></span>" +
          icon(ChevronRight) +
          "</button>",
      )
      .join("") || "<p>No matching places</p>";
  results.hidden = false;
  results.scrollTop = 0;
  results.onclick = (e) => {
    const item =
      items[
        [...results.querySelectorAll("button")].indexOf(
          e.target.closest("button"),
        )
      ];
    if (!item) return;
    hide();
    search.blur();
    const r = item.id ? item : byId(item.state || item.country);
    focus(
      item.coordinates || r.center,
      item.coordinates
        ? 95
        : Math.max(5, Math.min(80, 300 / Math.sqrt(r.area))),
    );
    if (item.id) showRegion(r);
    else detail(item);
  };
}
search.onfocus = search.oninput = browse;
search.onkeydown = (e) => {
  if (e.key === "Enter") results.querySelector("button")?.click();
};
$("#list").onclick = () => (results.hidden ? browse() : hide());
function onBackdrop(event) {
  if (event.target !== dialog) return false;
  const { left, right, top, bottom } = dialog.getBoundingClientRect();
  return (
    event.clientX < left ||
    event.clientX >= right ||
    event.clientY < top ||
    event.clientY >= bottom
  );
}

// A drag that starts inside the dialog should not dismiss it.
let pressedBackdrop = false;
dialog.addEventListener("pointerdown", (event) => {
  pressedBackdrop = onBackdrop(event);
});
dialog.addEventListener("click", (event) => {
  if (pressedBackdrop && onBackdrop(event)) dialog.close();
  pressedBackdrop = false;
});

function modal(label, html) {
  hide();
  dialog.innerHTML =
    '<div class="heading"><h2>' +
    esc(label) +
    '</h2><button aria-label="Close">' +
    icon(X) +
    "</button></div>" +
    html;
  $(".heading button").onclick = () => dialog.close();
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
function visits(p) {
  return p.visits
    .filter((v) => matches(v) && (v.date || v.with || v.description))
    .map(
      (v) =>
        "<section>" +
        (v.date
          ? "<small>" + icon(CalendarDays) + esc(v.date) + "</small>"
          : "") +
        (v.with
          ? "<small>" +
            icon(Users) +
            esc(v.with.length ? "Me + " + v.with.join(", ") : "Just me") +
            "</small>"
          : "") +
        (v.description ? "<p>" + esc(v.description) + "</p>" : "") +
        "</section>",
    )
    .join("");
}
function detail(p) {
  const poster = p.poster
    ? '<img class="poster" src="' +
      esc(p.poster) +
      '" alt="' +
      esc(title(p)) +
      ' poster"><small>Artwork by Anderson Design Group</small>'
    : "";
  modal(
    title(p),
    "<small>" + esc(locationOf(p)) + "</small>" + poster + visits(p),
  );
}
const belongs = (f, p) => f.id === p.state || f.id === p.country;
function showPlaces(label, group, region) {
  // Omit location text already supplied by the heading.
  const subtitle = (p) =>
    region
      ? region.id === p.country
        ? byId(p.state)?.name
        : ""
      : locationOf(p);
  const sorted = [...group].sort(
    (a, b) =>
      (subtitle(a) || "").localeCompare(subtitle(b) || "") ||
      title(a).localeCompare(title(b)),
  );
  const rows = sorted.map((p) => {
    const location = subtitle(p);
    return `<article class="place">
      ${placeIcon(p)}
      <div><h3>${esc(title(p))}</h3>
      ${location ? "<small>" + esc(location) + "</small>" : ""}
      ${visits(p)}</div>
    </article>`;
  });
  modal(label, '<div class="placeList">' + rows.join("") + "</div>");
}
function showRegion(f) {
  if (f.id === "USA") return;
  const group = visible.filter((p) => belongs(f, p));
  if (group.length) showPlaces(f.name, group, f);
}
function hover({ pin, group: cluster, region, x, y }) {
  tip.hidden = true;
  if (!results.hidden || !menu.hidden || dialog.open) return;
  const group = region ? visible.filter((p) => belongs(region, p)) : [];
  if (!pin && !group.length) return;
  const direct = group.find(
    (p) => !p.coordinates && (p.state || p.country) === region.id,
  );
  tip.innerHTML =
    "<strong>" +
    esc(pin ? title(pin) : region.name) +
    "</strong>" +
    (pin
      ? "<small>" + esc(locationOf(pin)) + "</small>" + visits(pin)
      : direct
        ? visits(direct)
        : "<small>" + esc(group.map(title).join(" · ")) + "</small>");
  if (cluster?.length > 1)
    tip.innerHTML =
      "<strong>" +
      esc(title(pin)) +
      " + " +
      (cluster.length - 1) +
      " more</strong><small>" +
      esc(locationOf(pin)) +
      "</small>" +
      visits(pin) +
      "<small>Click to see all " +
      cluster.length +
      " places</small>";
  tip.hidden = false;
  tip.style.left =
    Math.max(8, Math.min(x + 16, innerWidth - tip.offsetWidth - 10)) + "px";
  tip.style.top =
    Math.max(
      8,
      Math.min(y + 15, $("main").clientHeight - tip.offsetHeight - 8),
    ) + "px";
  return pin || region;
}
function click({ point, pin, group, region }) {
  if (!point) return;
  if (group?.length > 1) showPlaces(group.length + " places", group);
  else if (pin) detail(pin);
  else if (region) showRegion(region);
}
start(hover, click);
render();

const gallery = $("#gallery"),
  parkSearch = $("#parkSearch");
let visitedOnly = false;
const stateName = (code) =>
  byId(code)?.name ||
  { AS: "American Samoa", VI: "U.S. Virgin Islands" }[code] ||
  code;
const normalize = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036fʻ’']/g, "")
    .toLowerCase();
function parkMonth(date) {
  const months = date.match(
    /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b/g,
  );
  const year = date.match(/\b\d{4}\b/)?.[0];
  if (!months) return year;
  const range = [...new Set(months.map((month) => month.slice(0, 3)))].join(
    "–",
  );
  return [range, year].filter(Boolean).join(" ");
}
function renderGallery() {
  const records = new Map(
    visible.filter((p) => p.category === "park").map((p) => [p.poster, p]),
  );
  const parks = catalog.map((park) => ({
    ...park,
    caption: [park.name, ...park.states].join(", "),
    record: records.get(park.poster),
    location: park.states.map(stateName).join(", "),
  }));
  const total = parks.filter((p) => p.record).length;
  $("#tally").textContent = total + " of " + parks.length + " visited";
  $("progress").max = parks.length;
  $("progress").value = total;
  const q = normalize(parkSearch.value.trim());
  const shown = parks
    .filter(
      (p) =>
        (!visitedOnly || p.record) &&
        normalize(
          p.name + " National Park " + p.location + " " + p.caption,
        ).includes(q),
    )
    .sort((a, b) => Number(!!b.record) - Number(!!a.record));
  $("#posters").innerHTML = shown
    .map((p) => {
      const dates = p.record?.visits
        .filter(matches)
        .map((v) => v.date)
        .filter(Boolean)
        .map(parkMonth)
        .filter(Boolean);
      const badge = dates
        ? `<span class="parkDate">${icon(Check)}${esc(dates.join(" · ") || "Visited")}</span>`
        : "";
      return `<figure class="parkCard ${p.record ? "visited" : ""}">
      <span class="print"><img loading="lazy" width="800" height="1063" src="${esc(p.poster)}" alt="">${badge}</span>
      <figcaption>${esc(p.caption)}</figcaption>
    </figure>`;
    })
    .join("");
  $("#noParks").hidden = !!shown.length;
  $("#noParks").textContent = q
    ? "No matching parks."
    : "No park visits recorded for this traveler filter.";
  gallery.scrollTop = 0;
}
parkSearch.oninput = renderGallery;
const scopes = [...document.querySelectorAll("#scope button")];
scopes.forEach(
  (button, i) =>
    (button.onclick = () => {
      visitedOnly = i === 1;
      scopes.forEach((b) => b.setAttribute("aria-pressed", b === button));
      renderGallery();
    }),
);
function showView() {
  const active = location.hash === "#parks";
  gallery.hidden = !active;
  $("#mapView").classList.toggle("offstage", active);
  search.hidden = $("#list").hidden = active;
  parkSearch.hidden = !active;
  hide();
  if (active) {
    for (const b of document.querySelectorAll("#mode button"))
      b.setAttribute("aria-pressed", b.id === "parks");
    renderGallery();
  } else {
    const id = location.hash === "#globe" ? "sphere" : "flat";
    if ($("#" + id).getAttribute("aria-pressed") !== "true")
      $("#" + id).click();
  }
}
$("#parks").onclick = () => (location.hash = "parks");
for (const id of ["sphere", "flat"])
  $("#" + id).addEventListener("click", () => {
    if (location.hash === "#parks" || location.hash === "#globe")
      location.hash = id === "sphere" ? "globe" : "map";
    hide();
  });
window.addEventListener("hashchange", showView);
showView();
