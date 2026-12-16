(function () {
  const STORAGE_KEY = "ncnuTimeFormat";
  const LEGACY_STORAGE_KEY = "scheduleTimeFormat";

  function normalizeFormat(value) {
    return value === "12" ? "12" : "24";
  }

  function getTimeFormat() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
      return normalizeFormat(saved);
    } catch (_) {
      return "24";
    }
  }

  function setTimeFormat(format) {
    const next = normalizeFormat(format);
    try {
      localStorage.setItem(STORAGE_KEY, next);
      localStorage.setItem(LEGACY_STORAGE_KEY, next);
    } catch (_) {}
    window.dispatchEvent(new CustomEvent("ncnu:time-format-changed", { detail: { format: next } }));
    return next;
  }

  function toggleTimeFormat() {
    return setTimeFormat(getTimeFormat() === "24" ? "12" : "24");
  }

  function parseUtcTimestamp(value) {
    if (!value) return null;
    if (value instanceof Date) return Number.isNaN(value.valueOf()) ? null : value;
    let normalized = String(value).trim().replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/, "$1T$2");
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(normalized)) {
      normalized += "Z";
    }
    const date = new Date(normalized);
    return Number.isNaN(date.valueOf()) ? null : date;
  }

  function format12HourClock(hours24, minutes) {
    const period = hours24 < 12 ? "上午" : "下午";
    const h12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
    return `${period} ${String(h12).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  }

  function formatClockTime(value, format = getTimeFormat()) {
    if (value == null || value === "") return "";
    const mode = normalizeFormat(format);

    if (typeof value === "string") {
      const clockMatch = value.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
      if (clockMatch) {
        const hours = Number.parseInt(clockMatch[1], 10);
        const minutes = Number.parseInt(clockMatch[2], 10);
        if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
          return mode === "12"
            ? format12HourClock(hours, minutes)
            : `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
        }
      }
    }

    const date = parseUtcTimestamp(value);
    if (!date) return String(value);
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Taipei",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(date);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const hours = Number.parseInt(map.hour === "24" ? "0" : map.hour, 10);
    const minutes = Number.parseInt(map.minute, 10);
    return mode === "12"
      ? format12HourClock(hours, minutes)
      : `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  }

  function formatTimeRange(startVal, endVal, format = getTimeFormat()) {
    const startText = formatClockTime(startVal, format);
    const endText = formatClockTime(endVal, format);
    if (!startText && !endText) return "";
    if (!endText) return startText;
    return `${startText}-${endText}`;
  }

  function formatDateTimeShort(value, format = getTimeFormat()) {
    const date = parseUtcTimestamp(value);
    if (!date) return "";
    const mode = normalizeFormat(format);
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Taipei",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(date);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const hours = Number.parseInt(map.hour === "24" ? "0" : map.hour, 10);
    const minutes = Number.parseInt(map.minute, 10);
    const clock = mode === "12"
      ? format12HourClock(hours, minutes)
      : `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
    return `${map.month}/${map.day} ${clock}`;
  }

  function formatDateTimeFull(value, format = getTimeFormat()) {
    const date = parseUtcTimestamp(value);
    if (!date) return "";
    const mode = normalizeFormat(format);
    return date.toLocaleString("zh-TW", {
      timeZone: "Asia/Taipei",
      hour12: mode === "12",
    });
  }

  window.NcnuTimeFormat = {
    getTimeFormat,
    setTimeFormat,
    toggleTimeFormat,
    parseUtcTimestamp,
    formatClockTime,
    formatTimeRange,
    formatDateTimeShort,
    formatDateTimeFull,
  };
})();
