"use strict";

const WATCH_MODELS = {
  "s6-38": { name: "Series 6/SE", size: "38 mm", width: 324, height: 394 },
  "s6-40": { name: "Series 6/SE", size: "40 mm", width: 324, height: 394 },
  "s6-42": { name: "Series 6/SE", size: "42 mm", width: 340, height: 416 },
  "s6-44": { name: "Series 6/SE", size: "44 mm", width: 368, height: 448 },
  "s7-41": { name: "Series 7/8/9", size: "41 mm", width: 352, height: 430 },
  "s7-45": { name: "Series 7/8/9", size: "45 mm", width: 396, height: 484 },
  "ultra-49": { name: "Ultra/Ultra 2", size: "49 mm", width: 410, height: 502 }
};

const $ = selector => document.querySelector(selector);
const $s = selector => document.querySelectorAll(selector);
const MAJOR_SIX = ["NYSE", "LSE", "FWB", "HKEX", "JPX", "ASX"];
const VENUE_LIMIT = 6;
const FACE_API_BASE = location.protocol === "https:"
  ? `${location.origin}/api`
  : `${location.protocol}//${location.hostname}:8903`;

let previewTimer;
let previewController;
let previewRequest = 0;
let previewUrl;

function selectedWatchfaceVenues() {
  return Array.from($s("#watchface-venue-options input[data-venue]:checked"), input => input.dataset.venue);
}

function resolvedTheme(theme = storedTheme()) {
  if (theme !== "system") return theme;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function selectedTimezone() {
  return $("#wf-timezone")?.value || storedTimezone();
}

function timezoneOffset() {
  return tzOffsetMinutes(selectedTimezone());
}

function watchfaceParameters() {
  return new URLSearchParams({
    model: $("#watch-model").value,
    theme: resolvedTheme(),
    active_venues: JSON.stringify(selectedWatchfaceVenues()),
    show_labels: $("#wf-labels").checked.toString(),
    show_minute_hand: $("#wf-minute-hand").checked.toString(),
    timezone: formatTzOffset(timezoneOffset()),
    dst_variant: $("#wf-dst").value,
    offset_from_device: String(timezoneOffset() - tzOffsetMinutes("device"))
  });
}

function updateCurrentSettingsDisplay() {
  const timezone = selectedTimezone();
  const theme = storedTheme();
  const appearance = { dark: "Black", light: "Cream" }[resolvedTheme(theme)];
  const selected = selectedWatchfaceVenues();
  const model = WATCH_MODELS[$("#watch-model").value];
  const offset = formatTzOffset(timezoneOffset());

  $("#wf-tz-display").textContent = timezone === "device" ? `Device · ${offset}` : offset;
  $("#wf-theme-display").textContent = theme === "system" ? `System · ${appearance}` : appearance;
  $("#wf-dst-display").textContent = $("#wf-dst").value === "summer" ? "Summer · daylight time" : "Winter · standard time";
  $("#wf-venues-count").textContent = selected.length ? selected.join(" · ") : "None";
  $("#wf-venues-count").title = selected.join(" · ");
  $("#wf-selection-count").textContent = `${selected.length} of ${VENUE_LIMIT} selected`;
  $("#model-dimensions").textContent = `${model.width} × ${model.height} px native canvas`;
  $("#preview-title").textContent = `${model.size} preview`;
  $("#wf-preview-image").alt = `${model.size} 24-hour market watch face with ${selected.length ? selected.join(", ") : "no"} venue sessions`;
}

function defaultVenueHelp() {
  $("#wf-venue-limit").textContent = "Names appear on arcs wider than 40°. Short sessions remain visible without labels.";
}

async function renderNativePreview() {
  const request = ++previewRequest;
  previewController?.abort();
  previewController = new AbortController();
  const image = $("#wf-preview-image");
  const frame = $("#wf-preview-frame");
  const model = WATCH_MODELS[$("#watch-model").value];

  try {
    const response = await fetch(`${FACE_API_BASE}/preview?${watchfaceParameters()}`, {
      signal: previewController.signal,
      cache: "no-store"
    });
    if (!response.ok) throw new Error(await responseError(response));
    const nextUrl = URL.createObjectURL(await response.blob());
    if (request !== previewRequest) {
      URL.revokeObjectURL(nextUrl);
      return;
    }

    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("The rendered preview could not be displayed."));
      image.src = nextUrl;
    });
    if (request !== previewRequest) {
      URL.revokeObjectURL(nextUrl);
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = nextUrl;
    image.classList.remove("loading");
    frame.setAttribute("aria-busy", "false");
    $("#wf-preview-status").textContent = `${model.width} × ${model.height} px · session states captured now`;
  } catch (error) {
    if (error.name === "AbortError" || request !== previewRequest) return;
    image.classList.remove("loading");
    frame.setAttribute("aria-busy", "false");
    $("#wf-preview-status").textContent = `Preview unavailable. ${error.message}`;
  }
}

function scheduleNativePreview() {
  clearTimeout(previewTimer);
  $("#wf-preview-image").classList.add("loading");
  $("#wf-preview-frame").setAttribute("aria-busy", "true");
  $("#wf-preview-status").textContent = "Rendering preview…";
  previewTimer = setTimeout(renderNativePreview, 180);
}

function refreshWatchface() {
  updateCurrentSettingsDisplay();
  const manifest = $("#manifest-preview");
  if (manifest.dataset.loaded === "true") {
    manifest.textContent = "Configuration changed. Select Preview manifest to refresh it.";
    delete manifest.dataset.loaded;
  }
  $("#wf-export-status").textContent = "Open the download on your iPhone and choose Open in Clockology.";
  scheduleNativePreview();
}

function setWatchfaceVenues(venueIds) {
  const selected = new Set(venueIds);
  VENUES.forEach(venue => { TRACK_VISIBLE[venue.id] = selected.has(venue.id); });
  $s("#watchface-venue-options input[data-venue]").forEach(input => {
    input.checked = selected.has(input.dataset.venue);
  });
  defaultVenueHelp();
  refreshWatchface();
}

function populateTimezone() {
  const select = $("#wf-timezone");
  const current = storedTimezone();
  select.append(new Option(`Device clock · ${formatTzOffset(tzOffsetMinutes("device"))}`, "device"));
  UTC_OFFSET_CHOICES.forEach(timezone => select.append(new Option(timezone, timezone)));
  if (current !== "device" && !UTC_OFFSET_CHOICES.includes(current)) {
    select.append(new Option(current, current));
  }
  select.value = current;
}

function persistSeason() {
  TRACK_VISIBLE.dst = $("#wf-dst").value === "summer";
  try {
    const stored = JSON.parse(localStorage.getItem("marketClock.tracks.v1") || "{}");
    localStorage.setItem("marketClock.tracks.v1", JSON.stringify({ ...stored, dst: TRACK_VISIBLE.dst }));
  } catch {}
}

function initWatchFaceGenerator() {
  const savedTheme = storedTheme();
  applyTheme(savedTheme);
  $("#wf-theme").value = savedTheme;
  populateTimezone();
  $("#wf-dst").value = TRACK_VISIBLE.dst ? "summer" : "winter";

  $("#wf-theme").addEventListener("change", event => {
    applyTheme(event.target.value);
    try { localStorage.setItem("marketClock.theme", event.target.value); } catch {}
    refreshWatchface();
  });
  $("#wf-timezone").addEventListener("change", event => {
    try { localStorage.setItem("marketClock.timezone", event.target.value); } catch {}
    refreshWatchface();
  });
  $("#wf-dst").addEventListener("change", () => {
    persistSeason();
    refreshWatchface();
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (storedTheme() !== "system") return;
    applyTheme("system");
    refreshWatchface();
  });

  const current = VENUES.filter(venue => TRACK_VISIBLE[venue.id]).map(venue => venue.id);
  const initial = current.length && current.length <= VENUE_LIMIT ? current : MAJOR_SIX;
  const venueBox = $("#watchface-venue-options");
  VENUES.forEach(venue => {
    const label = document.createElement("label");
    label.className = "check-row";
    label.title = venue.label;
    const input = document.createElement("input");
    input.type = "checkbox";
    input.dataset.venue = venue.id;
    input.checked = initial.includes(venue.id);
    TRACK_VISIBLE[venue.id] = input.checked;
    const span = document.createElement("span");
    span.textContent = venue.label;
    label.append(input, span);
    venueBox.appendChild(label);
  });

  venueBox.addEventListener("change", event => {
    const input = event.target.closest("input[data-venue]");
    if (!input) return;
    if (input.checked && selectedWatchfaceVenues().length > VENUE_LIMIT) {
      input.checked = false;
      $("#wf-venue-limit").textContent = "Six venues maximum. Deselect one before adding another.";
      return;
    }
    TRACK_VISIBLE[input.dataset.venue] = input.checked;
    defaultVenueHelp();
    refreshWatchface();
  });

  $("#wf-major").addEventListener("click", () => setWatchfaceVenues(MAJOR_SIX));
  $("#wf-clear").addEventListener("click", () => setWatchfaceVenues([]));
  $("#watch-model").addEventListener("change", refreshWatchface);
  $("#wf-labels").addEventListener("change", event => {
    TRACK_VISIBLE.labels = event.target.checked;
    refreshWatchface();
  });
  $("#wf-minute-hand").addEventListener("change", refreshWatchface);
  $("#btn-preview").addEventListener("click", generatePreview);
  $("#btn-export").addEventListener("click", exportWatchFace);
  $("#btn-export-face").addEventListener("click", exportFaceFile);
  refreshWatchface();
}

async function responseError(response) {
  try {
    const body = await response.json();
    return typeof body.detail === "string" ? body.detail : `Generator returned HTTP ${response.status}.`;
  } catch {
    return `Generator returned HTTP ${response.status}.`;
  }
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function fetchDownload(path, fallbackName) {
  const response = await fetch(`${FACE_API_BASE}${path}?${watchfaceParameters()}`);
  if (!response.ok) throw new Error(await responseError(response));
  const disposition = response.headers.get("Content-Disposition") || "";
  const filename = disposition.match(/filename="([^"]+)"/)?.[1] || fallbackName;
  saveBlob(await response.blob(), filename);
  return filename;
}

async function generatePreview() {
  const button = $("#btn-preview");
  button.disabled = true;
  button.textContent = "Loading…";
  try {
    const response = await fetch(`${FACE_API_BASE}/manifest?${watchfaceParameters()}`);
    if (!response.ok) throw new Error(await responseError(response));
    $("#manifest-preview").textContent = JSON.stringify(await response.json(), null, 2);
    $("#manifest-preview").dataset.loaded = "true";
  } catch (error) {
    $("#manifest-preview").textContent = `Manifest unavailable. ${error.message}`;
  } finally {
    button.disabled = false;
    button.textContent = "Preview manifest";
  }
}

async function exportWatchFace() {
  const button = $("#btn-export");
  button.disabled = true;
  button.textContent = "Preparing…";
  try {
    const filename = await fetchDownload("/generate-assets-download", `market-clock-${$("#watch-model").value}-assets.zip`);
    $("#wf-export-status").textContent = `${filename} downloaded.`;
  } catch (error) {
    $("#wf-export-status").textContent = `Asset export failed. ${error.message}`;
  } finally {
    button.disabled = false;
    button.textContent = "Download ZIP";
  }
}

async function exportFaceFile() {
  const button = $("#btn-export-face");
  button.disabled = true;
  button.textContent = "Preparing download…";
  $("#wf-export-status").textContent = "Building your native Clockology package…";
  try {
    const filename = await fetchDownload("/generate-face-download", `Market Clock - ${$("#watch-model").value}.clock2`);
    $("#wf-export-status").textContent = `${filename} downloaded. Open it on your iPhone with Clockology.`;
  } catch (error) {
    $("#wf-export-status").textContent = `Export failed. ${error.message}`;
  } finally {
    button.disabled = false;
    button.textContent = "Download .clock2";
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initWatchFaceGenerator);
} else {
  initWatchFaceGenerator();
}
