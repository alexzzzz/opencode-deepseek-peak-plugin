// SPDX-License-Identifier: WTFPL

// src/tui.tsx
import { Show, onCleanup, onMount, createMemo, createSignal } from "solid-js";
import { createElement, spread } from "@opentui/solid";

// src/peak-line.ts
var UNKNOWN_LINE = "DeepSeek: unknown";
var SCHEDULE_URL = "https://opencode.ai/inference/go/v1/models";
var MAX_CACHE_AGE_MS = 24 * 60 * 60 * 1e3;
var MINUTE_MS = 6e4;
var DAY_MS = 24 * 60 * MINUTE_MS;
var WEEKDAY_NAMES = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday"
];
var WEEKDAY_NUMBERS = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6
};
function evaluateSchedule(input) {
  const unknown = {
    line: UNKNOWN_LINE,
    state: "unknown",
    prefix: "DeepSeek: ",
    suffix: "",
    tone: "unknown"
  };
  if (input.body === null) return unknown;
  if (input.cacheAgeMs === null || input.cacheAgeMs < 0 || input.cacheAgeMs > MAX_CACHE_AGE_MS) return unknown;
  const schedule = parseSchedule(input.body);
  if (schedule === null) return unknown;
  const nowMs = input.now.getTime();
  const dayStartMs = startOfUtcDay(input.now);
  const weekday = input.now.getUTCDay();
  const open = openWindow(schedule, nowMs, weekday, dayStartMs);
  if (open !== null) {
    const endMs = dayStartMs + open.endMin * MINUTE_MS;
    const suffix2 = ` (${formatDuration(endMs - nowMs)})`;
    return {
      line: `DeepSeek: peak${suffix2}`,
      state: "peak",
      prefix: "DeepSeek: ",
      suffix: suffix2,
      tone: "peak"
    };
  }
  const nextMs = nextWindow(schedule, nowMs, weekday, dayStartMs);
  if (nextMs === null) return unknown;
  const msUntilChange = nextMs - nowMs;
  const suffix = ` (${formatDuration(msUntilChange)})`;
  return {
    line: `DeepSeek: off-peak${suffix}`,
    state: "off-peak",
    prefix: "DeepSeek: ",
    suffix,
    tone: toneForRunOut(msUntilChange / MINUTE_MS)
  };
}
function hasParseableSchedule(body) {
  return body !== null && parseSchedule(body) !== null;
}
function parseSchedule(body) {
  try {
    return parseCatalogSchedule(JSON.parse(body));
  } catch {
    return null;
  }
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseCatalogSchedule(value) {
  if (!isRecord(value) || !Array.isArray(value.data)) return null;
  let schedule = null;
  for (const model of value.data) {
    if (!isDeepSeekModel(model) || !isRecord(model.cost)) continue;
    const text = model.cost.text;
    const multipliers = isRecord(text) && Array.isArray(text.multipliers) ? text.multipliers : model.cost.multipliers;
    if (!Array.isArray(multipliers)) continue;
    for (const multiplier of multipliers) {
      if (!isRecord(multiplier) || typeof multiplier.factor !== "number" || multiplier.factor <= 1) continue;
      const candidate = parseMultiplier(multiplier.when);
      if (candidate === null) return null;
      if (schedule === null) schedule = candidate;
      else if (!sameSchedule(schedule, candidate)) return null;
    }
  }
  return schedule;
}
function sameSchedule(a, b) {
  if (a.days.size !== b.days.size || a.windows.length !== b.windows.length) return false;
  if ([...a.days].some((day) => !b.days.has(day))) return false;
  return a.windows.every(
    (window, index) => window.startMin === b.windows[index].startMin && window.endMin === b.windows[index].endMin
  );
}
function isDeepSeekModel(value) {
  if (!isRecord(value)) return false;
  if (typeof value.canonical_id === "string") {
    return value.canonical_id.toLowerCase().startsWith("deepseek/");
  }
  return [value.id, value.family].some(
    (name) => typeof name === "string" && /^deepseek(?:[-/]|$)/i.test(name)
  );
}
function parseMultiplier(value) {
  if (!isRecord(value)) return null;
  const utcDays = value.utc_days;
  if (!isRecord(utcDays) || !Array.isArray(utcDays.in) || utcDays.in.length === 0) return null;
  const days = /* @__PURE__ */ new Set();
  for (const day of utcDays.in) {
    if (typeof day !== "string") return null;
    const name = day.toLowerCase();
    const weekday = Object.hasOwn(WEEKDAY_NUMBERS, name) ? WEEKDAY_NUMBERS[name] : WEEKDAY_NAMES.includes(name) ? WEEKDAY_NAMES.indexOf(name) : void 0;
    if (weekday === void 0) return null;
    days.add(weekday);
  }
  if (!Array.isArray(value.any)) return null;
  const windows = [];
  for (const branch of value.any) {
    if (!isRecord(branch) || !Array.isArray(branch.all)) return null;
    let startMin = null;
    let endMin = null;
    for (const condition of branch.all) {
      if (!isRecord(condition) || !isRecord(condition.utc_hours)) return null;
      const hours = condition.utc_hours;
      if (hours.gte !== void 0) {
        if (typeof hours.gte !== "string") return null;
        startMin = parseUtcMinutes(hours.gte);
        if (startMin === null) return null;
      }
      if (hours.lt !== void 0) {
        if (typeof hours.lt !== "string") return null;
        endMin = parseUtcMinutes(hours.lt);
        if (endMin === null) return null;
      }
    }
    if (startMin === null || endMin === null || startMin >= endMin) return null;
    windows.push({ startMin, endMin });
  }
  if (windows.length === 0) return null;
  windows.sort((a, b) => a.startMin - b.startMin);
  for (let index = 1; index < windows.length; index++) {
    if (windows[index].startMin < windows[index - 1].endMin) return null;
  }
  return { windows, days };
}
function parseUtcMinutes(value) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (match === null) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}
function startOfUtcDay(now) {
  const elapsed = now.getUTCHours() * 60 * MINUTE_MS + now.getUTCMinutes() * MINUTE_MS + now.getUTCSeconds() * 1e3 + now.getUTCMilliseconds();
  return now.getTime() - elapsed;
}
function openWindow(schedule, nowMs, weekday, dayStartMs) {
  if (!schedule.days.has(weekday)) return null;
  for (const window of schedule.windows) {
    const startMs = dayStartMs + window.startMin * MINUTE_MS;
    const endMs = dayStartMs + window.endMin * MINUTE_MS;
    if (nowMs >= startMs && nowMs < endMs) return window;
  }
  return null;
}
function nextWindow(schedule, nowMs, weekday, dayStartMs) {
  for (let offset = 0; offset <= 7; offset++) {
    if (!schedule.days.has((weekday + offset) % 7)) continue;
    const thatDay = dayStartMs + offset * DAY_MS;
    for (const window of schedule.windows) {
      const startMs = thatDay + window.startMin * MINUTE_MS;
      if (startMs > nowMs) return startMs;
    }
  }
  return null;
}
function formatDuration(ms) {
  const totalMinutes = Math.max(1, Math.ceil(ms / MINUTE_MS));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${String(minutes).padStart(2, "0")}m` : `${minutes}m`;
}
var URGENT_MINUTES = 5;
var WARNING_MINUTES = 15;
function toneForRunOut(minutesLeft) {
  if (minutesLeft < URGENT_MINUTES) return "urgent";
  if (minutesLeft <= WARNING_MINUTES) return "warning";
  return "calm";
}

// src/refresh-policy.ts
var RETRY_COOLDOWN_MS = 5 * 60 * 1e3;
var FETCH_TIMEOUT_MS = 15 * 1e3;
function cacheAgeMs(body, fetchedAtMs, nowMs) {
  if (body === null || fetchedAtMs <= 0 || nowMs < fetchedAtMs) return null;
  return nowMs - fetchedAtMs;
}
function shouldFetchSchedule(input) {
  if (input.inFlight) return false;
  const ageMs = cacheAgeMs(input.body, input.fetchedAtMs, input.nowMs);
  if (ageMs !== null && ageMs <= MAX_CACHE_AGE_MS && hasParseableSchedule(input.body)) {
    return false;
  }
  if (input.lastFailedAtMs !== null && input.nowMs >= input.lastFailedAtMs && input.nowMs - input.lastFailedAtMs < RETRY_COOLDOWN_MS) {
    return false;
  }
  return true;
}

// src/refresh-schedule.ts
function effectiveDisplayedNowMs(input) {
  return Math.max(input.tickedNowMs, Math.min(input.fetchedAtMs, input.wallNowMs));
}
function scheduleView(input) {
  return evaluateSchedule({
    body: input.body,
    now: new Date(input.nowMs),
    cacheAgeMs: cacheAgeMs(input.body, input.fetchedAtMs, input.nowMs)
  });
}
async function refreshSchedule(input) {
  const response = await input.fetch(SCHEDULE_URL, { signal: input.signal });
  if (!response.ok) {
    throw new Error(`opencode-deepseek-peak-plugin: ${SCHEDULE_URL} responded ${response.status}.`);
  }
  const body = await response.text();
  if (input.signal.aborted) {
    throw new Error("opencode-deepseek-peak-plugin: schedule refresh was aborted.");
  }
  if (!hasParseableSchedule(body)) {
    throw new Error("opencode-deepseek-peak-plugin: catalog no longer carries a parseable DeepSeek peak multiplier.");
  }
  const fetchedAtMs = input.nowMs();
  await input.updateCache((draft) => {
    draft.body = body;
    draft.fetchedAtMs = fetchedAtMs;
  });
  input.setDisplayedNowMs(Math.max(fetchedAtMs, input.nowMs()));
}

// src/tick-schedule.ts
var MINUTE_MS2 = 6e4;
function msUntilNextUtcMinuteBoundary(nowMs) {
  const elapsedInMinute = (nowMs % MINUTE_MS2 + MINUTE_MS2) % MINUTE_MS2;
  return MINUTE_MS2 - elapsedInMinute;
}

// src/version-guard.ts
var MIN_SUPPORTED_OPENCODE_VERSION = [2, 0, 0];
var EXCLUSIVE_UPPER_OPENCODE_VERSION = [3, 0, 0];
var SUPPORTED_OPENCODE_RANGE = `>=${MIN_SUPPORTED_OPENCODE_VERSION.join(".")} <${EXCLUSIVE_UPPER_OPENCODE_VERSION.join(".")}`;
var VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
var COMPARATOR_PATTERN = /^(>=|<)(\d+)\.(\d+)\.(\d+)$/;
function compare(a, b) {
  for (let index = 0; index < 3; index++) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}
var COMPARISONS = {
  ">=": (a, b) => compare(a, b) >= 0,
  "<": (a, b) => compare(a, b) < 0
};
function parseRange(range) {
  return range.split(/\s+/).filter((term) => term.length > 0).map((term) => {
    const match = COMPARATOR_PATTERN.exec(term);
    if (match === null) {
      throw new Error(
        `opencode-deepseek-peak-plugin: "${term}" in ${SUPPORTED_OPENCODE_RANGE} is not a version range term.`
      );
    }
    const target = [Number(match[2]), Number(match[3]), Number(match[4])];
    const compareToTarget = COMPARISONS[match[1]];
    return (version) => compareToTarget(version, target);
  });
}
function assertSupportedHost(version) {
  const match = VERSION_PATTERN.exec(version.trim());
  if (match === null) {
    throw new Error(
      `opencode-deepseek-peak-plugin: cannot read an opencode version from "${version}", so support for ${SUPPORTED_OPENCODE_RANGE} is unverified. Refusing to render a rate.`
    );
  }
  const current = [Number(match[1]), Number(match[2]), Number(match[3])];
  const withinRange = parseRange(SUPPORTED_OPENCODE_RANGE).every((test) => test(current));
  const prereleaseOfMinimum = match[4] !== void 0 && compare(current, MIN_SUPPORTED_OPENCODE_VERSION) === 0;
  if (!withinRange || prereleaseOfMinimum) {
    throw new Error(
      `opencode-deepseek-peak-plugin: opencode ${version} is outside the supported range ${SUPPORTED_OPENCODE_RANGE}. Refusing to render a rate on an unverified host.`
    );
  }
}

// src/slots.ts
var SIDEBAR_SLOT = "sidebar.content";
var STATUS_SLOT = "prompt.footer.status";

// src/tui.tsx
import { jsx } from "@opentui/solid/jsx-runtime";
var SCHEDULE_CACHE_KEY = "deepseek-peak-schedule-v2";
var NO_ENTRY = { body: null, fetchedAtMs: 0 };
var PEAK_COLOUR = "#f76ecb";
function toneColour(context, tone) {
  const feedback = context.theme.text.feedback;
  switch (tone) {
    case "peak":
      return PEAK_COLOUR;
    case "urgent":
      return feedback.error?.base ?? context.theme.text.base;
    case "warning":
      return feedback.warning?.base ?? context.theme.text.base;
    case "calm":
      return feedback.success?.base ?? context.theme.text.base;
    case "unknown":
      return context.theme.text.muted;
  }
}
function reactiveText(props, read) {
  const element = createElement("text");
  spread(element, () => read(props.context, props.view()));
  return element;
}
function PeakLine(props) {
  const prefix = reactiveText(props, (context, view) => ({
    fg: context.theme.text.muted,
    children: view.prefix
  }));
  const state = reactiveText(props, (context, view) => ({
    fg: toneColour(context, view.tone),
    children: view.state
  }));
  const suffix = reactiveText(props, (context, view) => ({
    fg: context.theme.text.muted,
    children: view.suffix
  }));
  const row = createElement("box");
  spread(row, () => ({
    flexDirection: "row",
    children: [prefix, state, suffix]
  }));
  return row;
}
function SidebarPeak(props) {
  onMount(() => props.onMounted());
  onCleanup(() => props.onUnmounted());
  return /* @__PURE__ */ jsx(PeakLine, { context: props.context, view: props.view });
}
function StatusPeak(props) {
  return reactiveText(props, (context, view) => ({
    fg: toneColour(context, view.tone),
    children: "\u25CF"
  }));
}
var mod = {
  id: "deepseek-peak.tui",
  setup(context) {
    assertSupportedHost(context.app.version);
    const [cache, updateCache] = context.storage.store(SCHEDULE_CACHE_KEY, {
      initial: NO_ENTRY
    });
    const startedAt = /* @__PURE__ */ new Date();
    const [now, setNow] = createSignal(startedAt);
    const view = createMemo(() => {
      const moment = now();
      return scheduleView({
        body: cache.body,
        fetchedAtMs: cache.fetchedAtMs,
        nowMs: effectiveDisplayedNowMs({
          tickedNowMs: moment.getTime(),
          fetchedAtMs: cache.fetchedAtMs,
          wallNowMs: Date.now()
        })
      });
    });
    let inFlight = false;
    let lastFailedAtMs = null;
    const lifetime = new AbortController();
    function maybeRefresh(nowMs) {
      if (lifetime.signal.aborted) return;
      if (!shouldFetchSchedule({
        body: cache.body,
        fetchedAtMs: cache.fetchedAtMs,
        nowMs,
        inFlight,
        lastFailedAtMs
      })) {
        return;
      }
      inFlight = true;
      const request = new AbortController();
      const abortRequest = () => request.abort();
      lifetime.signal.addEventListener("abort", abortRequest, { once: true });
      const timeout = setTimeout(() => request.abort(), FETCH_TIMEOUT_MS);
      void refreshSchedule({
        fetch,
        updateCache,
        nowMs: () => Date.now(),
        signal: request.signal,
        setDisplayedNowMs: (nowMs2) => setNow(new Date(nowMs2))
      }).then(() => {
        lastFailedAtMs = null;
      }).catch(() => {
        lastFailedAtMs = Date.now();
      }).finally(() => {
        clearTimeout(timeout);
        lifetime.signal.removeEventListener("abort", abortRequest);
        inFlight = false;
      });
    }
    let boundaryTimer;
    function scheduleNextTick(nowMs) {
      boundaryTimer = setTimeout(() => {
        const moment = /* @__PURE__ */ new Date();
        setNow(moment);
        maybeRefresh(moment.getTime());
        scheduleNextTick(moment.getTime());
      }, msUntilNextUtcMinuteBoundary(nowMs));
    }
    scheduleNextTick(startedAt.getTime());
    const [sidebarMounted, setSidebarMounted] = createSignal(null);
    let mountCheck;
    mountCheck = setTimeout(() => {
      if (sidebarMounted() === null) setSidebarMounted(false);
    }, 150);
    const releaseSidebarSlot = context.ui.slot({
      append: SIDEBAR_SLOT,
      render: () => /* @__PURE__ */ jsx(
        SidebarPeak,
        {
          context,
          view,
          onMounted: () => {
            if (mountCheck !== void 0) clearTimeout(mountCheck);
            mountCheck = void 0;
            setSidebarMounted(true);
          },
          onUnmounted: () => setSidebarMounted(false)
        }
      )
    });
    const releaseStatusSlot = context.ui.slot({
      append: STATUS_SLOT,
      render: () => /* @__PURE__ */ jsx(Show, { when: sidebarMounted() === false, children: /* @__PURE__ */ jsx(StatusPeak, { context, view }) })
    });
    maybeRefresh(startedAt.getTime());
    return () => {
      if (mountCheck !== void 0) clearTimeout(mountCheck);
      if (boundaryTimer !== void 0) clearTimeout(boundaryTimer);
      lifetime.abort();
      releaseSidebarSlot();
      releaseStatusSlot();
    };
  }
};
var tui_default = mod;
export {
  tui_default as default
};
