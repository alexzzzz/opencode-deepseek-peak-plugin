// SPDX-License-Identifier: WTFPL

// src/tui.tsx
import { template as _$template } from "solid-js/web";
import { createComponent as _$createComponent } from "solid-js/web";
import { setAttribute as _$setAttribute } from "solid-js/web";
import { effect as _$effect } from "solid-js/web";
import { insert as _$insert } from "solid-js/web";
import { Show, onCleanup, onMount, createMemo, createSignal } from "solid-js";

// src/peak-line.ts
var UNKNOWN_LINE = "DeepSeek: unknown";
var MAX_CACHE_AGE_MS = 24 * 60 * 60 * 1e3;
var MINUTE_MS = 6e4;
var DAY_MS = 24 * 60 * MINUTE_MS;
var MINUTES_PER_DAY = 24 * 60;
var PEAK_HOURS_SENTENCE = /peak hours are (\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s+and\s+(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s+UTC,\s*([A-Za-z]+)\s+(?:through|to|-)\s*([A-Za-z]+)/i;
var WEEKDAY_NAMES = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday"
];
function renderSidebarLine(input) {
  return evaluateSchedule(input).line;
}
function evaluateSchedule(input) {
  const unknown = {
    line: UNKNOWN_LINE,
    state: "unknown",
    prefix: "DeepSeek: ",
    suffix: "",
    tone: "unknown"
  };
  if (input.body === null) return unknown;
  if (input.cacheAgeMs === null || input.cacheAgeMs > MAX_CACHE_AGE_MS) return unknown;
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
  const next = nextWindow(schedule, nowMs, weekday, dayStartMs);
  if (next === null) return unknown;
  const nextEndMs = next.startMs + (next.window.endMin - next.window.startMin) * MINUTE_MS;
  const suffix = ` (${formatDuration(nextEndMs - nowMs)})`;
  return {
    line: `DeepSeek: off-peak${suffix}`,
    state: "off-peak",
    prefix: "DeepSeek: ",
    suffix,
    tone: toneForRunOut((next.startMs - nowMs) / MINUTE_MS)
  };
}
function parseSchedule(html) {
  const text = html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/\s+/g, " ");
  const match = PEAK_HOURS_SENTENCE.exec(text);
  if (match === null) return null;
  const numbers = match.slice(1, 9).map(Number);
  const from = WEEKDAY_NAMES.indexOf(match[9].toLowerCase());
  const to = WEEKDAY_NAMES.indexOf(match[10].toLowerCase());
  if (from < 0 || to < 0) return null;
  const windows = [
    { startMin: numbers[0] * 60 + numbers[1], endMin: numbers[2] * 60 + numbers[3] },
    { startMin: numbers[4] * 60 + numbers[5], endMin: numbers[6] * 60 + numbers[7] }
  ];
  if (windows.some((w) => w.startMin < 0 || w.endMin > MINUTES_PER_DAY || w.startMin >= w.endMin)) {
    return null;
  }
  return { windows, days: weekdayRange(from, to) };
}
function weekdayRange(from, to) {
  if (from === to) return /* @__PURE__ */ new Set([from]);
  const days = /* @__PURE__ */ new Set();
  let day = from;
  do {
    days.add(day);
    day = (day + 1) % 7;
  } while (day !== to);
  days.add(to);
  return days;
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
      if (startMs > nowMs) return { window, startMs };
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
  if (minutesLeft < WARNING_MINUTES) return "warning";
  return "calm";
}

// src/tui.tsx
var _tmpl$ = /* @__PURE__ */ _$template(`<box flexdirection=row><text></text><text></text><text>`);
var _tmpl$2 = /* @__PURE__ */ _$template(`<svg><text>\u25CF</svg>`, false, true, false);
var SIDEBAR_SLOT = "sidebar.content";
var STATUS_SLOT = "prompt.footer.status";
var SUPPORTED_OPENCODE_RANGE = ">=2.0.0 <3.0.0";
var SCHEDULE_URL = "https://opencode.ai/v2/docs/console/go/";
var SCHEDULE_CACHE_KEY = "deepseek-peak-schedule";
var TICK_INTERVAL_MS = 3e4;
var NO_ENTRY = {
  body: null,
  fetchedAtMs: 0
};
var VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)/;
var COMPARATOR_PATTERN = /^(>=|<=|>|<|=)?(\d+)\.(\d+)\.(\d+)$/;
function compare(a, b) {
  for (let index = 0; index < 3; index++) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}
var COMPARISONS = {
  "": (a, b) => compare(a, b) === 0,
  ">": (a, b) => compare(a, b) > 0,
  ">=": (a, b) => compare(a, b) >= 0,
  "<": (a, b) => compare(a, b) < 0,
  "<=": (a, b) => compare(a, b) <= 0,
  "=": (a, b) => compare(a, b) === 0
};
function parseRange(range) {
  return range.split(/\s+/).filter((term) => term.length > 0).map((term) => {
    const match = COMPARATOR_PATTERN.exec(term);
    if (match === null) {
      throw new Error(`opencode-deepseek-peak-plugin: "${term}" in ${SUPPORTED_OPENCODE_RANGE} is not a version range term.`);
    }
    const target = [Number(match[2]), Number(match[3]), Number(match[4])];
    const compareToTarget = COMPARISONS[match[1] ?? ""];
    if (compareToTarget === void 0) {
      throw new Error(`opencode-deepseek-peak-plugin: unsupported operator "${match[1]}" in ${SUPPORTED_OPENCODE_RANGE}.`);
    }
    return (version) => compareToTarget(version, target);
  });
}
function assertSupportedHost(version) {
  const match = VERSION_PATTERN.exec(version.trim());
  if (match === null) {
    throw new Error(`opencode-deepseek-peak-plugin: cannot read an opencode version from "${version}", so support for ${SUPPORTED_OPENCODE_RANGE} is unverified. Refusing to render a rate.`);
  }
  const current = [Number(match[1]), Number(match[2]), Number(match[3])];
  const supported = parseRange(SUPPORTED_OPENCODE_RANGE).every((test) => test(current));
  if (!supported) {
    throw new Error(`opencode-deepseek-peak-plugin: opencode ${version} is outside the supported range ${SUPPORTED_OPENCODE_RANGE}. Refusing to render a rate on an unverified host.`);
  }
}
function cacheAgeMs(cache, nowMs) {
  if (cache.body === null || cache.fetchedAtMs <= 0) return null;
  return Math.max(0, nowMs - cache.fetchedAtMs);
}
function needsFetch(cache, nowMs) {
  const age = cacheAgeMs(cache, nowMs);
  return age === null || age > MAX_CACHE_AGE_MS;
}
async function refreshSchedule(updateCache, signal) {
  const response = await fetch(SCHEDULE_URL, {
    signal
  });
  if (!response.ok) {
    throw new Error(`opencode-deepseek-peak-plugin: ${SCHEDULE_URL} responded ${response.status}.`);
  }
  const body = await response.text();
  if (renderSidebarLine({
    body,
    now: /* @__PURE__ */ new Date(),
    cacheAgeMs: 0
  }) === UNKNOWN_LINE) {
    throw new Error("opencode-deepseek-peak-plugin: page no longer carries a parseable peak-hours sentence.");
  }
  await updateCache((draft) => {
    draft.body = body;
    draft.fetchedAtMs = Date.now();
  });
}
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
function PeakLine(props) {
  const view = createMemo(() => {
    const now = props.now();
    return evaluateSchedule({
      body: props.cache.body,
      now,
      cacheAgeMs: cacheAgeMs(props.cache, now.getTime())
    });
  });
  return (() => {
    var _el$ = _tmpl$(), _el$2 = _el$.firstChild, _el$3 = _el$2.nextSibling, _el$4 = _el$3.nextSibling;
    _$insert(_el$2, () => view().prefix);
    _$insert(_el$3, () => view().state);
    _$insert(_el$4, () => view().suffix);
    _$effect((_p$) => {
      var _v$ = props.context.theme.text.muted, _v$2 = toneColour(props.context, view().tone), _v$3 = props.context.theme.text.muted;
      _v$ !== _p$.e && _$setAttribute(_el$2, "fg", _p$.e = _v$);
      _v$2 !== _p$.t && _$setAttribute(_el$3, "fg", _p$.t = _v$2);
      _v$3 !== _p$.a && _$setAttribute(_el$4, "fg", _p$.a = _v$3);
      return _p$;
    }, {
      e: void 0,
      t: void 0,
      a: void 0
    });
    return _el$;
  })();
}
function SidebarPeak(props) {
  onMount(() => props.onMounted());
  onCleanup(() => props.onUnmounted());
  return _$createComponent(PeakLine, {
    get context() {
      return props.context;
    },
    get cache() {
      return props.cache;
    },
    get now() {
      return props.now;
    }
  });
}
function StatusPeak(props) {
  const view = createMemo(() => {
    const now = props.now();
    return evaluateSchedule({
      body: props.cache.body,
      now,
      cacheAgeMs: cacheAgeMs(props.cache, now.getTime())
    });
  });
  return (() => {
    var _el$5 = _tmpl$2();
    _$effect(() => _$setAttribute(_el$5, "fg", toneColour(props.context, view().tone)));
    return _el$5;
  })();
}
var mod = {
  id: "alexzzzz.deepseek-peak.tui",
  setup(context) {
    assertSupportedHost(context.app.version);
    const [cache, updateCache] = context.storage.store(SCHEDULE_CACHE_KEY, {
      initial: NO_ENTRY
    });
    const [now, setNow] = createSignal(/* @__PURE__ */ new Date());
    const timer = setInterval(() => setNow(/* @__PURE__ */ new Date()), TICK_INTERVAL_MS);
    const [sidebarMounted, setSidebarMounted] = createSignal(null);
    let mountCheck;
    mountCheck = setTimeout(() => {
      if (sidebarMounted() === null) setSidebarMounted(false);
    }, 150);
    const releaseSidebarSlot = context.ui.slot({
      append: SIDEBAR_SLOT,
      render: () => _$createComponent(SidebarPeak, {
        context,
        cache,
        now,
        onMounted: () => {
          if (mountCheck !== void 0) clearTimeout(mountCheck);
          mountCheck = void 0;
          setSidebarMounted(true);
        },
        onUnmounted: () => setSidebarMounted(false)
      })
    });
    const releaseStatusSlot = context.ui.slot({
      append: STATUS_SLOT,
      render: () => _$createComponent(Show, {
        get when() {
          return sidebarMounted() === false;
        },
        get children() {
          return _$createComponent(StatusPeak, {
            context,
            cache,
            now
          });
        }
      })
    });
    const inflight = new AbortController();
    if (needsFetch(cache, now().getTime())) {
      void refreshSchedule(updateCache, inflight.signal).catch(() => {
      });
    }
    return () => {
      if (mountCheck !== void 0) clearTimeout(mountCheck);
      clearInterval(timer);
      inflight.abort();
      releaseSidebarSlot();
      releaseStatusSlot();
    };
  }
};
var tui_default = mod;
export {
  SCHEDULE_CACHE_KEY,
  SCHEDULE_URL,
  SIDEBAR_SLOT,
  STATUS_SLOT,
  SUPPORTED_OPENCODE_RANGE,
  TICK_INTERVAL_MS,
  tui_default as default
};
