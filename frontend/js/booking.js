const API_ROOT = window.location.protocol === "file:" ? "http://127.0.0.1:8000/api" : "/api";
const AUTH_API = `${API_ROOT}/auth`;
const BOOKING_API = `${API_ROOT}/bookings`;
const PENDING_BOOKING_KEY = "pending_booking_room";
const OVERDUE_THRESHOLD_MS = 24 * 60 * 60 * 1000;

let currentUser = null;
let currentToken = null;
let pendingRoomSelection = null;
let weeklyRequestSequence = 0;
let activeBookingStatusFilter = "all";
let activeBookingSort = "created_desc";
let availabilityRequestSequence = 0;
let equipmentRequestSequence = 0;
let allBookingsCache = [];
let lastWeeklySchedulePayload = null;
let pendingLocateBookingId = new URLSearchParams(window.location.search).get("locateBookingId") || null;
let activeAdminSubtab = pendingLocateBookingId ? "history" : "create";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getTaipeiNowParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const rawHour = Number.parseInt(map.hour, 10);
  return {
    dateStr: `${map.year}-${map.month}-${map.day}`,
    hour: rawHour === 24 ? 0 : rawHour,
    minute: Number.parseInt(map.minute, 10),
  };
}

function getTaipeiTodayDateString(now = new Date()) {
  return getTaipeiNowParts(now).dateStr;
}

function addDaysToDateString(dateStr, days) {
  const match = String(dateStr || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateStr;
  const utc = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getNextWholeHourSlot(now = new Date()) {
  const { dateStr, hour } = getTaipeiNowParts(now);
  const nextStartHour = hour + 1;
  if (nextStartHour >= 22) {
    return {
      dateStr: addDaysToDateString(dateStr, 1),
      startTime: "09:00",
      endTime: "11:00",
      rolledToTomorrow: true,
    };
  }
  return {
    dateStr,
    startTime: formatHHMM(nextStartHour, 0),
    endTime: formatHHMM(nextStartHour + 2, 0),
    rolledToTomorrow: false,
  };
}

function syncBookingTimeMinAttr() {
  const bdateInput = document.getElementById("bdate");
  const stimeInput = document.getElementById("stime");
  if (!bdateInput || !stimeInput) return;
  const { dateStr: taipeiToday, hour, minute } = getTaipeiNowParts();
  if (bdateInput.value === taipeiToday) {
    const minHHMM = formatHHMM(hour, minute);
    stimeInput.setAttribute("min", minHHMM);
    stimeInput.dataset.minTime = minHHMM;
  } else {
    stimeInput.removeAttribute("min");
    delete stimeInput.dataset.minTime;
  }
}

function applyDefaultTimeForSelectedDate({ notifyIfRolled = false } = {}) {
  const bdateInput = document.getElementById("bdate");
  const stimeInput = document.getElementById("stime");
  const etimeInput = document.getElementById("etime");
  if (!bdateInput || !stimeInput || !etimeInput) return;

  const taipeiToday = getTaipeiTodayDateString();
  bdateInput.min = taipeiToday;
  if (!bdateInput.value || bdateInput.value < taipeiToday) {
    const slot = getNextWholeHourSlot();
    bdateInput.value = slot.dateStr;
    stimeInput.value = slot.startTime;
    etimeInput.value = slot.endTime;
  } else if (bdateInput.value === taipeiToday) {
    const slot = getNextWholeHourSlot();
    if (slot.rolledToTomorrow) {
      bdateInput.value = slot.dateStr;
      stimeInput.value = slot.startTime;
      etimeInput.value = slot.endTime;
      if (notifyIfRolled) {
        showToast("今日可預約時段已近結束，已自動為您切換至明日 09:00～11:00。");
      }
    } else {
      stimeInput.value = slot.startTime;
      etimeInput.value = slot.endTime;
    }
  } else {
    stimeInput.value = "09:00";
    etimeInput.value = "11:00";
  }
  syncBookingTimeMinAttr();
  renderBookingTimeSelects();
}

function parseTimestamp(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? null : date;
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

let activeTimePickerTargetId = null;

function parseHHMM(value, fallback = "09:00") {
  const match = String(value || "").trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return parseHHMM(fallback);
  const hour = Math.min(23, Math.max(0, Number.parseInt(match[1], 10)));
  const minute = Math.min(59, Math.max(0, Number.parseInt(match[2], 10)));
  return { hour, minute };
}

function formatHHMM(hour, minute) {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function syncBookingTimeDisplays() {
  [
    { inputId: "stime", textId: "stime-display-text" },
    { inputId: "etime", textId: "etime-display-text" },
  ].forEach(({ inputId, textId }) => {
    const hiddenEl = document.getElementById(inputId);
    const textEl = document.getElementById(textId);
    if (!hiddenEl || !textEl) return;
    const val = hiddenEl.value || (inputId === "stime" ? "09:00" : "11:00");
    textEl.textContent = window.NcnuTimeFormat ? window.NcnuTimeFormat.formatClockTime(val) : val;
  });
}

function renderTimePickerPopoverColumns() {
  const colsEl = document.getElementById("booking-time-columns");
  const hiddenEl = activeTimePickerTargetId ? document.getElementById(activeTimePickerTargetId) : null;
  if (!colsEl || !hiddenEl) return;

  const is12h = (window.NcnuTimeFormat?.getTimeFormat() || "24") === "12";
  const { hour, minute } = parseHHMM(hiddenEl.value, activeTimePickerTargetId === "stime" ? "09:00" : "11:00");
  const bdateValue = document.getElementById("bdate")?.value || "";
  const nowParts = getTaipeiNowParts();
  const isTodayStart = activeTimePickerTargetId === "stime" && bdateValue === nowParts.dateStr;
  colsEl.replaceChildren();

  const applyTimeChange = (nextHour, nextMinute) => {
    hiddenEl.value = formatHHMM(nextHour, nextMinute);
    syncBookingTimeDisplays();
    renderTimePickerPopoverColumns();
    hiddenEl.dispatchEvent(new Event("change", { bubbles: true }));
  };

  if (is12h) {
    const isPm = hour >= 12;
    const hour12 = hour % 12 === 0 ? 12 : hour % 12;

    const periodCol = document.createElement("div");
    periodCol.className = "time-picker-col";
    [
      { label: "上午", pm: false },
      { label: "下午", pm: true },
    ].forEach((entry) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `time-picker-item${isPm === entry.pm ? " is-selected" : ""}`;
      btn.textContent = entry.label;
      btn.addEventListener("click", () => {
        const nextHour = entry.pm ? (hour12 === 12 ? 12 : hour12 + 12) : (hour12 === 12 ? 0 : hour12);
        applyTimeChange(nextHour, minute);
      });
      periodCol.appendChild(btn);
    });
    colsEl.appendChild(periodCol);

    const hourCol = document.createElement("div");
    hourCol.className = "time-picker-col";
    for (let h = 1; h <= 12; h += 1) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `time-picker-item${hour12 === h ? " is-selected" : ""}`;
      btn.textContent = String(h).padStart(2, "0");
      const actualHour = isPm ? (h === 12 ? 12 : h + 12) : (h === 12 ? 0 : h);
      if (isTodayStart && actualHour < nowParts.hour) {
        btn.disabled = true;
      }
      btn.addEventListener("click", () => {
        applyTimeChange(actualHour, minute);
      });
      hourCol.appendChild(btn);
    }
    colsEl.appendChild(hourCol);
  } else {
    const hourCol = document.createElement("div");
    hourCol.className = "time-picker-col";
    for (let h = 0; h <= 23; h += 1) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `time-picker-item${hour === h ? " is-selected" : ""}`;
      btn.textContent = String(h).padStart(2, "0");
      if (isTodayStart && h < nowParts.hour) {
        btn.disabled = true;
      }
      btn.addEventListener("click", () => {
        applyTimeChange(h, minute);
      });
      hourCol.appendChild(btn);
    }
    colsEl.appendChild(hourCol);
  }

  const minCol = document.createElement("div");
  minCol.className = "time-picker-col";
  for (let m = 0; m < 60; m += 1) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `time-picker-item${minute === m ? " is-selected" : ""}`;
    btn.textContent = String(m).padStart(2, "0");
    if (isTodayStart && (hour < nowParts.hour || (hour === nowParts.hour && m < nowParts.minute))) {
      btn.disabled = true;
    }
    btn.addEventListener("click", () => {
      applyTimeChange(hour, m);
    });
    minCol.appendChild(btn);
  }
  colsEl.appendChild(minCol);

  requestAnimationFrame(() => {
    colsEl.querySelectorAll(".time-picker-col").forEach((col) => {
      const selected = col.querySelector(".is-selected");
      if (selected) {
        col.scrollTop = Math.max(0, selected.offsetTop - col.clientHeight / 2 + selected.offsetHeight / 2);
      }
    });
  });
}

function positionTimePickerPopover(triggerEl) {
  const popover = document.getElementById("booking-time-popover");
  if (!popover || !triggerEl) return;
  const rect = triggerEl.getBoundingClientRect();
  const popWidth = popover.offsetWidth || 196;
  const popHeight = popover.offsetHeight || 222;
  const edge = 10;
  let left = rect.left;
  if (left + popWidth > window.innerWidth - edge) {
    left = Math.max(edge, rect.right - popWidth);
  }
  let top = rect.bottom + 6;
  if (top + popHeight > window.innerHeight - edge) {
    top = Math.max(edge, rect.top - popHeight - 6);
  }
  popover.style.left = `${left}px`;
  popover.style.top = `${top}px`;
}

function closeBookingTimePopover() {
  const popover = document.getElementById("booking-time-popover");
  if (popover) popover.classList.add("hidden");
  document.getElementById("stime-display")?.setAttribute("aria-expanded", "false");
  document.getElementById("etime-display")?.setAttribute("aria-expanded", "false");
  activeTimePickerTargetId = null;
}

function openBookingTimePopover(targetInputId, triggerEl) {
  const popover = document.getElementById("booking-time-popover");
  if (!popover || !triggerEl) return;
  if (activeTimePickerTargetId === targetInputId && !popover.classList.contains("hidden")) {
    closeBookingTimePopover();
    return;
  }
  activeTimePickerTargetId = targetInputId;
  document.getElementById("stime-display")?.setAttribute("aria-expanded", String(targetInputId === "stime"));
  document.getElementById("etime-display")?.setAttribute("aria-expanded", String(targetInputId === "etime"));
  popover.classList.remove("hidden");
  renderTimePickerPopoverColumns();
  positionTimePickerPopover(triggerEl);
}

function renderBookingTimeSelects() {
  syncBookingTimeDisplays();
  if (activeTimePickerTargetId) {
    renderTimePickerPopoverColumns();
  }
}

function formatDisplayClock(value) {
  if (window.NcnuTimeFormat) return window.NcnuTimeFormat.formatClockTime(value);
  return String(value || "").slice(0, 5);
}

function formatDateTimeShort(value) {
  if (window.NcnuTimeFormat) return window.NcnuTimeFormat.formatDateTimeShort(value);
  const date = parseUtcTimestamp(value);
  if (!date) return "";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = map.hour === "24" ? "00" : map.hour;
  return `${map.month}/${map.day} ${hour}:${map.minute}`;
}

function formatDateTimeFull(value) {
  if (window.NcnuTimeFormat) return window.NcnuTimeFormat.formatDateTimeFull(value);
  const date = parseUtcTimestamp(value);
  return date ? date.toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false }) : "";
}

function getBookingBorrowedAt(booking) {
  return booking?.checked_out_at || booking?.item_borrowed_at || null;
}

function getBookingReturnedAt(booking) {
  return booking?.returned_at || booking?.item_returned_at || null;
}

function isCompletedStatus(status) {
  return ["returned", "completed"].includes(String(status || "").toLowerCase());
}

function getEffectiveBookingStatus(booking, nowMs = Date.now()) {
  const raw = String(booking?.status || "").toLowerCase();
  if (raw === "checked_out") return "borrowed";
  if (raw === "overdue_unclaimed") return "no_show";
  if (booking?.booking_date && booking?.end_time) {
    const endDate = parseTimestamp(`${booking.booking_date}T${String(booking.end_time).slice(0, 8)}`);
    if (endDate && nowMs > endDate.getTime()) {
      if (raw === "pending") return "expired";
      if (raw === "approved" && !getBookingBorrowedAt(booking)) return "no_show";
    }
  }
  return raw;
}

function isBookingOverdue24h(booking, nowMs = Date.now()) {
  if (!booking) return false;
  if (getBookingReturnedAt(booking)) return false;

  const status = getEffectiveBookingStatus(booking, nowMs);
  if (status !== "borrowed") {
    return false;
  }

  const bookingEndIso =
    booking.booking_date && booking.end_time
      ? `${booking.booking_date}T${String(booking.end_time).slice(0, 8)}`
      : null;
  const referenceDate = parseTimestamp(bookingEndIso);
  if (!referenceDate) return false;

  return nowMs - referenceDate.getTime() >= OVERDUE_THRESHOLD_MS;
}

function loadStoredUser() {
  try {
    const raw = localStorage.getItem("currentUser");
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

function loadStoredToken() {
  try {
    return localStorage.getItem("authToken") || localStorage.getItem("token");
  } catch (error) {
    console.warn("無法讀取登入憑證", error);
    return null;
  }
}

function loadPendingBookingRoom() {
  try {
    const raw = localStorage.getItem(PENDING_BOOKING_KEY);
    const selection = raw ? JSON.parse(raw) : null;
    return selection && typeof selection === "object" ? selection : null;
  } catch (error) {
    console.warn("無法讀取待預約教室暫存", error);
    return null;
  }
}

function savePendingBookingRoom(selection) {
  try {
    localStorage.setItem(PENDING_BOOKING_KEY, JSON.stringify(selection));
  } catch (error) {
    console.warn("無法暫存待預約教室，改用視窗訊息傳遞", error);
  }
}

function clearPendingBookingRoom() {
  try {
    localStorage.removeItem(PENDING_BOOKING_KEY);
  } catch (error) {
    console.warn("無法清除待預約教室暫存", error);
  }
}

let bookingToastTimer = null;

function showToast(msg, isError = false) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  const cleanText = String(msg || "").trim();
  clearTimeout(bookingToastTimer);
  if (!cleanText) {
    toast.style.display = "none";
    toast.dataset.isError = "false";
    return;
  }
  toast.textContent = cleanText;
  toast.style.background = isError ? "#D38882" : "#7F988D";
  toast.dataset.isError = isError ? "true" : "false";
  toast.style.display = "block";
  const displayDuration = Math.max(3200, Math.min(12000, 3200 + cleanText.length * 35));
  bookingToastTimer = setTimeout(() => {
    toast.style.display = "none";
  }, displayDuration);
}

function setMsg(text, isError = false) {
  const el = document.getElementById("msg");
  const cleanText = String(text || "").trim();
  if (el) {
    el.style.color = "";
    el.className = "";
    el.textContent = "";
  }
  if (cleanText) {
    showToast(cleanText, isError);
  } else {
    const toast = document.getElementById("toast");
    if (toast && toast.dataset.isError === "true") {
      showToast("");
    }
  }
}

function clearBookingErrorMsg() {
  const toast = document.getElementById("toast");
  if (toast && toast.dataset.isError === "true") {
    showToast("");
  }
}

function syncAdminSubtabView() {
  const subtabsNav = document.getElementById("admin-booking-subtabs");
  const createSection = document.getElementById("booking-create-section");
  const historySection = document.getElementById("booking-history-section");
  const reportsPanel = document.getElementById("admin-booking-reports-panel");
  const isAdmin = currentUser?.role === "admin";

  if (!isAdmin) {
    if (subtabsNav) subtabsNav.hidden = true;
    if (reportsPanel) reportsPanel.hidden = true;
    if (createSection) createSection.hidden = false;
    if (historySection) historySection.hidden = false;
    return;
  }

  if (subtabsNav) subtabsNav.hidden = false;
  if (reportsPanel) reportsPanel.hidden = false;
  if (createSection) createSection.hidden = activeAdminSubtab !== "create";
  if (historySection) historySection.hidden = activeAdminSubtab !== "history";

  document.querySelectorAll(".admin-subtab-btn").forEach((btn) => {
    const active = btn.dataset.adminSubtab === activeAdminSubtab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });
}

function setAdminBookingSubtab(subtab) {
  activeAdminSubtab = subtab === "history" ? "history" : "create";
  syncAdminSubtabView();
  if (activeAdminSubtab === "history" && currentUser?.role === "admin") {
    renderBookingReportStats();
  }
}

function isBookingOverdue24hSimple(b) {
  const items = Array.isArray(b?.items) ? b.items : [];
  if (!items.length || b?.returned_at) return false;
  const st = String(b?.status || "").toLowerCase();
  if (["rejected", "cancelled", "returned", "completed"].includes(st)) return false;
  const refStr = b.checked_out_at || (b.booking_date && b.start_time ? `${b.booking_date}T${String(b.start_time).slice(0, 8)}` : b.created_at);
  if (!refStr) return false;
  const refDate = new Date(refStr);
  if (Number.isNaN(refDate.valueOf())) return false;
  return Date.now() - refDate.getTime() >= 24 * 60 * 60 * 1000;
}

function getScopedBookings() {
  const isAdmin = currentUser?.role === "admin";
  return !isAdmin && currentUser?.id != null
    ? allBookingsCache.filter((b) => b.user_id === undefined || String(b.user_id) === String(currentUser.id))
    : allBookingsCache;
}

function getFilteredBookingsForView() {
  const reportKeyword = (document.getElementById("booking-report-keyword")?.value || "").trim().toLowerCase();
  const codeKeyword = (document.getElementById("booking-code-search")?.value || "").trim().toLowerCase();
  return getScopedBookings().filter((b) => {
    if (!matchesBookingStatusFilter(b, activeBookingStatusFilter)) return false;
    if (reportKeyword) {
      const hay = `${b.room_code || ""} ${b.room_name || ""} ${b.purpose || ""} ${b.user_name || ""} ${b.username || ""} ${b.booking_code || ""} #${b.id ?? ""}`.toLowerCase();
      if (!hay.includes(reportKeyword)) return false;
    }
    if (codeKeyword) {
      const code = String(b.booking_code || "").toLowerCase();
      const idStr = String(b.id || "");
      const matchesCode = code.includes(codeKeyword) || `#${idStr}`.includes(codeKeyword) || idStr === codeKeyword;
      if (!matchesCode) return false;
    }
    return true;
  });
}

function getFilteredReportBookings() {
  return getFilteredBookingsForView();
}

function renderBookingReportStats() {
  const grid = document.getElementById("booking-report-stat-grid");
  const summary = document.getElementById("booking-report-summary");
  if (!grid || !summary) return;
  grid.replaceChildren();

  if (currentUser?.role !== "admin") return;

  const records = allBookingsCache;
  const totalCount = records.length;
  const unreturnedCount = records.filter((b) => b.status === "checked_out" && !b.returned_at).length;
  const overdueCount = records.filter(isBookingOverdue24hSimple).length;
  const roomCounts = new Map();
  records.forEach((b) => {
    if (b.room_code) roomCounts.set(b.room_code, (roomCounts.get(b.room_code) || 0) + 1);
  });
  const topRooms = [...roomCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([code, count], idx) => `${idx + 1}. ${code} (${count})`)
    .join("、") || "尚無資料";

  const cards = [
    { label: "累計借用次數", value: `${totalCount} 筆` },
    { label: "借出未歸還件數", value: `${unreturnedCount} 筆` },
    { label: "逾期超過 24 小時", value: `${overdueCount} 筆` },
    { label: "熱門空間 Top 1～3", value: topRooms, small: true },
  ];

  cards.forEach((c) => {
    const card = document.createElement("div");
    card.className = "booking-stat-card";
    const lbl = document.createElement("div");
    lbl.className = "booking-stat-label";
    lbl.textContent = c.label;
    const val = document.createElement("div");
    val.className = `booking-stat-value${c.small ? " small-text" : ""}`;
    val.textContent = c.value;
    card.append(lbl, val);
    grid.appendChild(card);
  });

  const filtered = getFilteredReportBookings();
  summary.textContent = `符合目前篩選條件共 ${filtered.length} 筆借用紀錄（總計 ${records.length} 筆）。`;
}

function buildBookingExportRows(records) {
  const statusLabels = {
    pending: "待審核",
    approved: "已核准",
    checked_out: "使用中",
    returned: "已歸還",
    rejected: "已退件",
    cancelled: "已取消",
  };
  const header = ["借用代碼", "單號", "教室", "日期", "開始時間", "結束時間", "事由", "申請人", "狀態", "借用物品"];
  const rows = records.map((b) => {
    const itemsText = (Array.isArray(b.items) ? b.items : [])
      .map((it) => `${it.item_name || it.name || "物品"}×${it.quantity ?? 1}`)
      .join("、") || "-";
    return [
      b.booking_code || (b.id != null ? `#${b.id}` : ""),
      b.id ?? "",
      b.room_code || "",
      b.booking_date || "",
      String(b.start_time || "").slice(0, 5),
      String(b.end_time || "").slice(0, 5),
      b.purpose || "",
      b.user_name || b.username || "",
      statusLabels[b.status] || b.status || "",
      itemsText,
    ];
  });
  return { header, rows };
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportBookingsCsv() {
  if (currentUser?.role !== "admin") return;
  const filtered = getFilteredReportBookings();
  if (!filtered.length) {
    showToast("目前篩選條件下沒有可匯出的借用紀錄。", true);
    return;
  }
  try {
    const { header, rows } = buildBookingExportRows(filtered);
    const csvEscape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csvContent = "\uFEFF" + [header, ...rows].map((r) => r.map(csvEscape).join(",")).join("\r\n");
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    triggerBlobDownload(new Blob([csvContent], { type: "text/csv;charset=utf-8;" }), `1151_借用報表_${todayStr}.csv`);
    showToast(`已匯出 ${filtered.length} 筆借用紀錄（CSV）。`);
  } catch (err) {
    showToast(`CSV 匯出失敗：${err.message || "未知錯誤"}`, true);
  }
}

function exportBookingsXlsx() {
  if (currentUser?.role !== "admin") return;
  if (typeof XLSX === "undefined") {
    showToast("Excel 匯出元件尚未載入，請重新整理頁面後再試。", true);
    return;
  }
  const filtered = getFilteredReportBookings();
  if (!filtered.length) {
    showToast("目前篩選條件下沒有可匯出的借用紀錄。", true);
    return;
  }
  try {
    const { header, rows } = buildBookingExportRows(filtered);
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
    ws["!cols"] = [
      { wch: 18 }, { wch: 8 }, { wch: 12 }, { wch: 13 }, { wch: 10 }, { wch: 10 },
      { wch: 24 }, { wch: 16 }, { wch: 12 }, { wch: 24 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "借用報表");
    const wbout = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    triggerBlobDownload(
      new Blob([wbout], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
      `1151_借用報表_${todayStr}.xlsx`
    );
    showToast(`已匯出 ${filtered.length} 筆借用紀錄（Excel）。`);
  } catch (err) {
    showToast(`Excel 匯出失敗：${err.message || "未知錯誤"}`, true);
  }
}

function updateAdminPendingBadge() {
  const badge = document.getElementById("admin-pending-booking-badge");
  if (!badge) return;
  if (currentUser?.role !== "admin") {
    badge.hidden = true;
    return;
  }
  const pendingCount = allBookingsCache.filter((b) => b.status === "pending").length;
  badge.textContent = String(pendingCount);
  badge.hidden = pendingCount === 0;
}

function renderAuthUI() {
  const infoEl = document.getElementById("userInfo");
  const logoutBtn = document.getElementById("logoutBtn");
  const submitBtn = document.querySelector('#bookingForm button[type="submit"]');

  if (!currentUser) {
    infoEl.textContent = "尚未登入";
    logoutBtn.classList.add("hidden");
    if (submitBtn) submitBtn.disabled = true;
    const searchBar = document.getElementById("admin-booking-search-bar");
    if (searchBar) searchBar.hidden = true;
    document.getElementById("adminNoteWrap")?.classList.add("hidden");
    const purposeSelect = document.getElementById("purposeSelect");
    if (purposeSelect) purposeSelect.required = true;
    renderBorrowerInfo(null);
    const weeklyStatus = document.getElementById("weekly-status");
    const weeklyRange = document.getElementById("weekly-status-range");
    if (weeklyStatus) weeklyStatus.textContent = "登入並選擇教室後載入。";
    if (weeklyRange) weeklyRange.textContent = "";
    syncAdminSubtabView();
    return;
  }

  infoEl.textContent = `${currentUser.name || currentUser.username}（${currentUser.role || "user"}）`;
  logoutBtn.classList.remove("hidden");
  if (submitBtn) submitBtn.disabled = false;
  const isAdmin = currentUser.role === "admin";
  const searchBar = document.getElementById("admin-booking-search-bar");
  if (searchBar) searchBar.hidden = !isAdmin;
  document.getElementById("adminNoteWrap")?.classList.toggle("hidden", !isAdmin);
  const purposeSelect = document.getElementById("purposeSelect");
  if (purposeSelect) purposeSelect.required = !isAdmin;
  renderBorrowerInfo(currentUser);
  const weeklyStatus = document.getElementById("weekly-status");
  const roomSelect = document.getElementById("room");
  if (weeklyStatus && roomSelect && !roomSelect.value) {
    weeklyStatus.textContent = "請先選擇上方教室以檢視本週空間使用狀況。";
  }
  syncAdminSubtabView();
}

function renderBorrowerInfo(user) {
  const info = document.getElementById("borrower-info");
  if (!info) return;
  info.hidden = !user;
  if (!user) return;

  const roleLabels = {
    student: "學生",
    teacher: "老師",
    admin: "管理員",
    user: "使用者",
  };
  document.getElementById("borrower-name").textContent = user.name || user.username || "";
  document.getElementById("borrower-account").textContent = user.username || String(user.id || "");
  document.getElementById("borrower-role").textContent = roleLabels[user.role] || user.role || "";
}

function buildHeaders(extra = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...extra,
  };
  const token = currentToken || loadStoredToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (currentUser?.id != null) {
    headers["X-Dev-User-Id"] = String(currentUser.id);
  }
  return headers;
}

function extractApiErrorMessage(data, status) {
  const cleanDetailText = (value) => String(value || "").replace(/^Value error,\s*/i, "").trim();

  if (typeof data?.detail === "string") {
    return cleanDetailText(data.detail) || `請求失敗（${status}）`;
  }
  if (Array.isArray(data?.detail)) {
    const messages = data.detail
      .map((item) => cleanDetailText(item?.msg || item?.message || ""))
      .filter(Boolean);
    if (messages.length > 0) {
      return [...new Set(messages)].join("；");
    }
  }
  if (data?.detail && typeof data.detail === "object") {
    const nested = data.detail.message || data.detail.summary || data.detail.detail;
    if (nested) return cleanDetailText(nested);
  }
  if (typeof data?.message === "string" && data.message.trim()) {
    return cleanDetailText(data.message);
  }
  return `請求失敗（${status}）`;
}

function normalizeTimeTo24Hour(rawValue) {
  const value = String(rawValue || "").trim();
  if (!value) return "";

  const isPm = /下午|pm/i.test(value);
  const isAm = /上午|am/i.test(value);
  const match = value.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return "";

  let hours = Number.parseInt(match[1], 10);
  const minutes = match[2];
  if (Number.isNaN(hours)) return "";
  if (isPm && hours >= 1 && hours <= 11) {
    hours += 12;
  } else if (isAm && hours === 12) {
    hours = 0;
  }
  return `${String(hours).padStart(2, "0")}:${minutes}:00`;
}

async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: buildHeaders(options.headers || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(extractApiErrorMessage(data, res.status));
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function syncCustomPurposeField() {
  const sel = document.getElementById("purposeSelect");
  const wrap = document.getElementById("customPurposeWrap");
  if (!sel || !wrap) return;
  wrap.classList.toggle("hidden", sel.value !== "__other__");
}

function getSelectedPurpose() {
  const sel = document.getElementById("purposeSelect");
  if (!sel) {
    return document.getElementById("purpose")?.value.trim() || "";
  }
  if (sel.value === "__other__") {
    return document.getElementById("customPurpose")?.value.trim() || "";
  }
  return sel.value.trim();
}

function formatStatusBadge(status) {
  const normalized = String(status || "").toLowerCase();
  const map = {
    pending: "待審核",
    approved: "已核准・待領用",
    borrowed: "借用中",
    checked_out: "借用中",
    no_show: "逾期未領用",
    overdue_unclaimed: "逾期未領用",
    expired: "已逾期",
    returned: "已歸還",
    completed: "已完成",
    rejected: "已退件",
    cancelled: "已取消",
  };
  const label = map[normalized] || status || "-";
  const cls = map[normalized] ? `status-${normalized}` : "status-returned";
  return `<span class="status-badge ${cls}">${escapeHtml(label)}</span>`;
}

async function handleLogin(e) {
  e.preventDefault();
  const username = document.getElementById("loginUsername").value.trim();
  const password = document.getElementById("loginPassword").value;

  try {
    const res = await fetch(`${AUTH_API}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.detail || `登入失敗 (${res.status})`);
    }

    currentUser = data.user || data;
    localStorage.setItem("currentUser", JSON.stringify(currentUser));
    const token = data.access_token || data.token;
    if (token) {
      localStorage.setItem("authToken", token);
      localStorage.setItem("token", token);
    } else {
      localStorage.removeItem("authToken");
      localStorage.removeItem("token");
    }
    document.getElementById("loginPassword").value = "";
    renderAuthUI();
    setMsg(`歡迎回來，${currentUser.name || currentUser.username}！`);
    await initBookingData();
  } catch (err) {
    setMsg(`登入失敗：${err.message}`, true);
  }
}

function handleLogout() {
  if (window.parent !== window) {
    window.parent.postMessage(
      { type: "ncnu:logout" },
      window.location.protocol === "file:" || location.origin === "null" ? "*" : location.origin
    );
    return;
  }
  currentUser = null;
  localStorage.removeItem("currentUser");
  localStorage.removeItem("authToken");
  localStorage.removeItem("token");
  document.getElementById("tb").innerHTML = "";
  renderAuthUI();
  setMsg("已登出。");
}

function normalizeRoomIdentifier(value) {
  return String(value || "").trim().replace(/\s+/g, "").toLocaleLowerCase();
}

function selectRoomByCode(selection) {
  const roomSelection = typeof selection === "string" ? { roomCode: selection } : selection;
  const roomCode = String(roomSelection.roomCode || "").trim();
  const roomId = String(roomSelection.roomId || "").trim();
  const roomName = String(roomSelection.roomName || "").trim();
  const roomSelect = document.getElementById("room");
  const options = Array.from(roomSelect.options);
  const normalizedCode = normalizeRoomIdentifier(roomCode);
  const normalizedName = normalizeRoomIdentifier(roomName);
  const option = normalizedCode
    ? options.find((item) => normalizeRoomIdentifier(item.dataset.roomCode) === normalizedCode) ||
      options.find((item) => normalizeRoomIdentifier(item.value) === normalizedCode) ||
      options.find((item) => normalizeRoomIdentifier(item.textContent).includes(normalizedCode))
    : options.find((item) => roomId && item.value === roomId) ||
      options.find((item) => normalizedName && normalizeRoomIdentifier(item.textContent).includes(normalizedName));
  if (!option) {
    const label = roomCode || roomName || roomId;
    roomSelect.value = "";
    roomSelect.dispatchEvent(new Event("change", { bubbles: true }));
    setMsg(`教室「${label}」不在可預約清單中，未選擇其他教室；請確認教室資料已同步。`, true);
    return false;
  }

  roomSelect.value = option.value;
  pendingRoomSelection = null;
  clearPendingBookingRoom();
  renderBorrowerInfo(roomSelection.userInfo || currentUser);
  roomSelect.dispatchEvent(new Event("change", { bubbles: true }));
  setMsg(`已為您選擇 ${roomCode || roomName || option.textContent}。`);
  if (roomSelection.requestId && window.parent !== window) {
    window.parent.postMessage(
      { type: "ncnu:booking-room-selected", requestId: roomSelection.requestId },
      window.location.protocol === "file:" || location.origin === "null" ? "*" : location.origin,
    );
  }
  return true;
}

function applyPendingBookingAndUser() {
  const storedUser = loadStoredUser();
  if (storedUser) currentUser = storedUser;

  const storedSelection = loadPendingBookingRoom();
  if (storedSelection && !pendingRoomSelection) {
    pendingRoomSelection = storedSelection;
  }

  renderBorrowerInfo(pendingRoomSelection?.userInfo || currentUser);
  if (!pendingRoomSelection) return false;
  if (currentUser?.role === "admin") {
    setAdminBookingSubtab("create");
  }

  const roomSelect = document.getElementById("room");
  if (!roomSelect || !roomSelect.options.length) return false;
  return selectRoomByCode(pendingRoomSelection);
}

function renderWeeklySchedule(schedule, selectedDate) {
  const status = document.getElementById("weekly-status");
  const range = document.getElementById("weekly-status-range");
  const targetDate = selectedDate || document.getElementById("bdate")?.value || "";
  range.textContent = targetDate ? `(${targetDate})` : "";
  status.replaceChildren();

  const targetDay = (schedule.days || []).find((day) => day.date === targetDate);
  const entries = targetDay
    ? [
        ...(targetDay.bookings || [])
          .filter((booking) => booking.status === "approved")
          .map((booking) => ({
            type: "booking",
            start: booking.start_time,
            end: booking.end_time,
            label: `空間借用（已核准）${booking.purpose ? `：${booking.purpose}` : ""}`,
          })),
        ...(targetDay.courses || [])
          .filter((course) => course.status === "confirmed")
          .map((course) => ({
            type: "course",
            start: course.start_time,
            end: course.end_time,
            label: `已核定課程：${course.course_name || course.course_code || ""}`,
          })),
      ].sort((a, b) => String(a.start).localeCompare(String(b.start)))
    : [];

  if (!entries.length) {
    const empty = document.createElement("span");
    empty.className = "weekly-status-empty";
    empty.textContent = "當日尚無已核定的課程或空間借用紀錄。";
    status.appendChild(empty);
    return;
  }

  const dayRow = document.createElement("div");
  dayRow.className = "weekly-status-day";
  const dayLabel = document.createElement("strong");
  const date = new Date(`${targetDate}T00:00:00`);
  dayLabel.textContent = Number.isNaN(date.valueOf())
    ? targetDate
    : date.toLocaleDateString("zh-TW", { month: "numeric", day: "numeric", weekday: "short" });
  const list = document.createElement("ul");

  entries.forEach((entry) => {
    const item = document.createElement("li");
    item.className = `weekly-status-${entry.type}`;
    item.textContent = `${formatDisplayClock(entry.start)}-${formatDisplayClock(entry.end)} ${entry.label}`;
    list.appendChild(item);
  });

  dayRow.append(dayLabel, list);
  status.appendChild(dayRow);
}

let isNoAvailableSlotForDay = false;

function syncSubmitButtonState() {
  const submitBtn = document.querySelector('#bookingForm button[type="submit"]');
  if (!submitBtn) return;
  submitBtn.disabled = !currentUser || isBookingSubmitting || isNoAvailableSlotForDay;
}

function timeToMinutes(hhmm) {
  const norm = normalizeTimeTo24Hour(hhmm);
  if (!norm) return null;
  const [h, m] = norm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function minutesToHHMM(totalMinutes) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  return formatHHMM(Math.floor(clamped / 60), clamped % 60);
}

function extractOccupiedIntervalsForDate(schedule, targetDate) {
  const targetDay = (schedule?.days || []).find((day) => day.date === targetDate);
  if (!targetDay) return [];

  const nowParts = getTaipeiNowParts();
  const isToday = targetDate === nowParts.dateStr;
  const nowTotalMins = nowParts.hour * 60 + nowParts.minute;
  const intervals = [];

  (targetDay.courses || []).forEach((course) => {
    if (String(course.status || "").toLowerCase() !== "confirmed") return;
    const s = timeToMinutes(course.start_time);
    const e = timeToMinutes(course.end_time);
    if (s !== null && e !== null && e > s) intervals.push([s, e]);
  });

  (targetDay.bookings || []).forEach((booking) => {
    const st = String(booking.status || "").toLowerCase();
    if (!["approved", "checked_out", "borrowed", "pending"].includes(st)) return;
    const s = timeToMinutes(booking.start_time);
    const e = timeToMinutes(booking.end_time);
    if (s === null || e === null || e <= s) return;
    if (st === "pending" && isToday && e <= nowTotalMins) return;
    intervals.push([s, e]);
  });

  return intervals;
}

function hasIntervalOverlap(startMins, endMins, intervals) {
  return intervals.some(([occStart, occEnd]) => startMins < occEnd && endMins > occStart);
}

function autoAdjustTimeToNextAvailableSlot(schedule, selectedDate) {
  const stimeInput = document.getElementById("stime");
  const etimeInput = document.getElementById("etime");
  if (!stimeInput || !etimeInput || !selectedDate) return;

  const intervals = extractOccupiedIntervalsForDate(schedule, selectedDate);
  const nowParts = getTaipeiNowParts();
  const isToday = selectedDate === nowParts.dateStr;
  const earliestStartMins = isToday ? (nowParts.hour + 1) * 60 : 9 * 60;
  const latestEndMins = 22 * 60;

  const curStart = timeToMinutes(stimeInput.value);
  const curEnd = timeToMinutes(etimeInput.value);
  const currentValid =
    curStart !== null &&
    curEnd !== null &&
    curEnd > curStart &&
    curStart >= earliestStartMins &&
    curEnd <= latestEndMins &&
    !hasIntervalOverlap(curStart, curEnd, intervals);

  if (currentValid) {
    isNoAvailableSlotForDay = false;
    syncSubmitButtonState();
    clearBookingErrorMsg();
    return;
  }

  let foundStart = null;
  let foundEnd = null;
  for (let candStart = earliestStartMins; candStart <= latestEndMins - 60; candStart += 60) {
    const tryDurations = candStart + 120 <= latestEndMins ? [120, 60] : [60];
    for (const dur of tryDurations) {
      const candEnd = candStart + dur;
      if (!hasIntervalOverlap(candStart, candEnd, intervals)) {
        foundStart = candStart;
        foundEnd = candEnd;
        break;
      }
    }
    if (foundStart !== null) break;
  }

  if (foundStart !== null && foundEnd !== null) {
    isNoAvailableSlotForDay = false;
    stimeInput.value = minutesToHHMM(foundStart);
    etimeInput.value = minutesToHHMM(foundEnd);
    syncBookingTimeMinAttr();
    renderBookingTimeSelects();
    clearBookingErrorMsg();
    syncSubmitButtonState();
    refreshRoomAvailability({ suppressOccupiedAlert: true });
    refreshEquipmentAvailability();
    return;
  }

  isNoAvailableSlotForDay = true;
  syncSubmitButtonState();
  setMsg("當日已無時段可借用，請選擇其他教室", true);
}

async function loadWeeklySchedule({ autoAdjustTime = false } = {}) {
  const requestSequence = ++weeklyRequestSequence;
  const roomSelect = document.getElementById("room");
  const dateInput = document.getElementById("bdate");
  const status = document.getElementById("weekly-status");
  const range = document.getElementById("weekly-status-range");

  if (!currentUser) {
    range.textContent = "";
    status.textContent = "請先選擇教室與預約日期以檢視當日使用狀況。";
    return;
  }

  const selectedDate = dateInput?.value || "";
  if (!roomSelect?.value || !selectedDate) {
    range.textContent = "";
    status.textContent = "請先選擇教室與預約日期以檢視當日使用狀況。";
    return;
  }

  range.textContent = `(${selectedDate})`;
  status.textContent = "正在載入當日空間狀況…";
  try {
    const params = new URLSearchParams({
      classroom_id: roomSelect.value,
      week_start: selectedDate,
      approved_only: "false",
    });
    const schedule = await apiFetch(`${BOOKING_API}/weekly?${params}`);
    if (requestSequence !== weeklyRequestSequence) return;
    lastWeeklySchedulePayload = { schedule, selectedDate };
    renderWeeklySchedule(schedule, selectedDate);
    if (autoAdjustTime) {
      autoAdjustTimeToNextAvailableSlot(schedule, selectedDate);
    }
  } catch (error) {
    if (requestSequence !== weeklyRequestSequence) return;
    range.textContent = "";
    status.textContent = `無法載入當日空間狀況：${error.message}`;
  }
}

function renderEquipmentItems(eqList) {
  const container = document.getElementById("items");
  if (!container) return;

  const previousSelections = new Map();
  container.querySelectorAll(".item-check").forEach((chk) => {
    const qtyInput = container.querySelector(`.item-qty[data-id="${chk.value}"]`);
    previousSelections.set(String(chk.value), {
      checked: chk.checked,
      quantity: Number(qtyInput?.value) || 1,
    });
  });

  if (!eqList.length) {
    container.innerHTML = `<span class="weekly-status-empty">目前尚無可借用物品。</span>`;
    return;
  }

  container.innerHTML = eqList
    .map((eq) => {
      const total = Math.max(Number(eq.total_stock ?? 0), 0);
      const available = Math.max(
        Number(eq.available_stock !== undefined ? eq.available_stock : total),
        0
      );
      const isOutOfStock = available <= 0;
      const prev = previousSelections.get(String(eq.id));
      const checked = !isOutOfStock && prev?.checked ? "checked" : "";
      const safeQty = isOutOfStock
        ? 0
        : Math.min(Math.max(prev?.quantity || 1, 1), available);
      const stockText = isOutOfStock
        ? `當日已無庫存（剩餘 0 / 總庫存 ${total}）`
        : `當日剩餘 ${available} / 總庫存 ${total}`;

      return `
        <div class="item-row${isOutOfStock ? " is-out-of-stock" : ""}">
          <label>
            <input type="checkbox" class="item-check" value="${eq.id}" data-available="${available}" data-name="${escapeHtml(eq.name)}" ${checked} ${isOutOfStock ? "disabled" : ""} />
            ${escapeHtml(eq.name)}（${stockText}）
          </label>
          <span class="item-qty-wrap">數量：<input type="number" class="item-qty" data-id="${eq.id}" data-available="${available}" value="${safeQty}" min="${isOutOfStock ? 0 : 1}" max="${available}" ${isOutOfStock ? "disabled" : ""} /></span>
        </div>`;
    })
    .join("");

  container.querySelectorAll(".item-qty").forEach((input) => {
    input.addEventListener("input", () => {
      const max = Math.max(Number(input.dataset.available || 0), 0);
      if (max <= 0) {
        input.value = "0";
        return;
      }
      const val = Number(input.value);
      if (!Number.isFinite(val) || val < 1) {
        input.value = "1";
      } else if (val > max) {
        input.value = String(max);
        setMsg(`借用數量不可超過當日可用庫存（最多 ${max}）。`, true);
      }
    });
  });
}

async function refreshEquipmentAvailability() {
  const container = document.getElementById("items");
  if (!container || !currentUser) return;

  const bdate = document.getElementById("bdate")?.value || getTaipeiTodayDateString();
  const stime = normalizeTimeTo24Hour(document.getElementById("stime")?.value);
  const etime = normalizeTimeTo24Hour(document.getElementById("etime")?.value);

  const params = new URLSearchParams({ booking_date: bdate });
  if (stime && etime && stime < etime) {
    params.set("start_time", stime);
    params.set("end_time", etime);
  }

  const requestSeq = ++equipmentRequestSequence;
  try {
    const eqs = await apiFetch(`${BOOKING_API}/equipment?${params}`);
    if (requestSeq !== equipmentRequestSequence) return;
    const eqList = Array.isArray(eqs) ? eqs : eqs.data || [];
    renderEquipmentItems(eqList);
  } catch (err) {
    if (requestSeq !== equipmentRequestSequence) return;
    setMsg(`無法重新計算物品庫存：${err.message}`, true);
  }
}

async function initBookingData() {
  try {
    const bdateEl = document.getElementById("bdate");
    if (bdateEl && !bdateEl.value) {
      bdateEl.value = getTaipeiTodayDateString();
    }

    const [cs, crs] = await Promise.all([
      apiFetch(`${BOOKING_API}/classrooms`),
      apiFetch(`${BOOKING_API}/courses`).catch(() => []),
    ]);

    const roomList = Array.isArray(cs) ? cs : cs.data || [];
    const courseList = Array.isArray(crs) ? crs : crs.data || crs.courses || [];

    const roomSelect = document.getElementById("room");
    roomSelect.replaceChildren();
    const placeholderOption = document.createElement("option");
    placeholderOption.value = "";
    placeholderOption.textContent = "-- 請選擇教室 --";
    roomSelect.appendChild(placeholderOption);
    roomList.forEach((classroom) => {
      const option = document.createElement("option");
      const baseLabel = `${classroom.room_code || ""} ${classroom.name || ""}`.trim();
      option.value = String(classroom.id);
      option.dataset.roomCode = String(classroom.room_code || "");
      option.dataset.baseLabel = baseLabel;
      option.textContent = baseLabel;
      roomSelect.appendChild(option);
    });
    applyPendingBookingAndUser();
    await Promise.all([refreshRoomAvailability(), refreshEquipmentAvailability()]);

    const purposeSelect = document.getElementById("purposeSelect");
    if (purposeSelect) {
      const uniqueCourses = [];
      const seenKeys = new Set();

      for (const c of courseList) {
        const label = [c.course_code, c.course_name].filter(Boolean).join(" ").trim();
        if (!label || seenKeys.has(label)) continue;
        seenKeys.add(label);
        uniqueCourses.push(label);
      }

      purposeSelect.innerHTML =
        `<option value="">-- 請選擇課程 --</option>` +
        uniqueCourses
          .map((label) => `<option value="${label}">${label}</option>`)
          .join("") +
        `<option value="__other__">其他事由（自行輸入）</option>`;
      syncCustomPurposeField();
    }

    loadWeeklySchedule({ autoAdjustTime: true });
    await loadBookings();
  } catch (err) {
    setMsg(`載入失敗：${err.message}`, true);
  }
}

let isBookingSubmitting = false;

function getSelectedRoomDisplayLabel() {
  const roomSelect = document.getElementById("room");
  const selectedOption = roomSelect?.selectedOptions?.[0];
  if (!selectedOption || !selectedOption.value) return "-";
  return (
    selectedOption.dataset?.baseLabel ||
    selectedOption.textContent.replace(/\s*\(此時段已預約／有課\)\s*$/, "").trim() ||
    "-"
  );
}

async function showBookingErrorModal(err, payload) {
  clearBookingErrorMsg();
  const errorMessage = String(err?.message || "送出預約時發生錯誤，請稍後再試。").trim();
  const conflicts = Array.isArray(err?.data?.detail?.conflicts)
    ? err.data.detail.conflicts.map((item) => String(item || "").trim()).filter(Boolean)
    : [];
  const isConflict =
    err?.status === 409 ||
    conflicts.length > 0 ||
    /衝突|已有課程|已核准|已預約|剩餘可借數量/.test(errorMessage);

  const roomLabel = getSelectedRoomDisplayLabel();
  const timeSlotLabel = `${payload.booking_date} ${String(payload.start_time).slice(0, 5)}-${String(payload.end_time).slice(0, 5)}`;

  if (typeof window.showConfirmModal === "function") {
    await window.showConfirmModal({
      title: isConflict ? "時段衝突" : "預約失敗",
      message: errorMessage,
      badgeText: "!",
      variant: "danger",
      details: [
        { label: "借用空間", value: roomLabel },
        { label: "所選時段", value: timeSlotLabel },
      ],
      warningText: conflicts.length > 0 ? `衝突明細：${conflicts.join("；")}` : "",
      confirmText: isConflict ? "更換時段" : "我知道了",
      hideCancel: true,
      showCloseButton: true,
    });
  } else {
    setMsg(`預約失敗：${errorMessage}`, true);
  }
}

async function handleBookingSubmit(e) {
  e.preventDefault();
  if (isBookingSubmitting) return;
  if (!currentUser) {
    setMsg("請先登入帳號再送出預約。", true);
    return;
  }
  if (isNoAvailableSlotForDay) {
    setMsg("當日已無時段可借用，請選擇其他教室", true);
    return;
  }

  const roomValue = document.getElementById("room").value;
  if (!roomValue) {
    setMsg("請選擇此時段可用的空堂教室。", true);
    return;
  }

  const isAdmin = currentUser.role === "admin";
  const purpose = getSelectedPurpose();
  const note = isAdmin ? (document.getElementById("bookingNote")?.value.trim() || "") : "";
  if (isAdmin) {
    if (purpose.length < 2 && !note) {
      setMsg("請至少填寫借用事由或備註內容。", true);
      return;
    }
  } else if (purpose.length < 2) {
    setMsg("請選擇課程或輸入至少 2 個字的借用事由。", true);
    return;
  }

  const items = [];
  for (const chk of document.querySelectorAll(".item-check:checked")) {
    const qtyInput = document.querySelector(`.item-qty[data-id="${chk.value}"]`);
    const available = Math.max(Number(chk.dataset.available ?? qtyInput?.dataset.available ?? 0), 0);
    const qty = Number(qtyInput?.value) || 0;
    const itemName = chk.dataset.name || "物品";
    if (available <= 0) {
      setMsg(`「${itemName}」當日已無可用庫存。`, true);
      return;
    }
    if (qty < 1 || qty > available) {
      setMsg(`「${itemName}」借用數量須介於 1 與當日可用庫存 ${available} 之間。`, true);
      return;
    }
    items.push({
      item_id: Number(chk.value),
      quantity: qty,
    });
  }

  const bookingDate = document.getElementById("bdate")?.value || "";
  const startTime = normalizeTimeTo24Hour(document.getElementById("stime")?.value);
  const endTime = normalizeTimeTo24Hour(document.getElementById("etime")?.value);
  if (!startTime || !endTime || startTime >= endTime) {
    setMsg("結束時間必須晚於開始時間", true);
    return;
  }
  const bookingStartMs = Date.parse(`${bookingDate}T${startTime}+08:00`);
  const bookingEndMs = Date.parse(`${bookingDate}T${endTime}+08:00`);
  const nowMs = Date.now();
  if (!bookingDate || Number.isNaN(bookingStartMs) || Number.isNaN(bookingEndMs)) {
    setMsg("請選擇有效的預約日期與時段。", true);
    return;
  }
  if (bookingEndMs <= nowMs) {
    setMsg("所選時段已過，請選擇之後的日期或時段。", true);
    return;
  }
  if (bookingStartMs < nowMs && nowMs < bookingEndMs) {
    setMsg("開始時間已過，請將開始時間向後調整。", true);
    return;
  }

  const payload = {
    classroom_id: Number(document.getElementById("room").value),
    booking_date: bookingDate,
    start_time: startTime,
    end_time: endTime,
    purpose: purpose || null,
    note: note || null,
    items,
  };

  const submitBtn = document.querySelector('#bookingForm button[type="submit"]');
  const originalSubmitText = submitBtn ? submitBtn.textContent : "送出預約";
  isBookingSubmitting = true;
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "處理中...";
    submitBtn.classList.add("is-submitting");
  }

  let created = null;
  let submitError = null;
  try {
    created = await apiFetch(BOOKING_API, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  } catch (err) {
    submitError = err;
  } finally {
    isBookingSubmitting = false;
    if (submitBtn) {
      submitBtn.textContent = originalSubmitText || "送出預約";
      submitBtn.classList.remove("is-submitting");
    }
    syncSubmitButtonState();
  }

  if (submitError) {
    await showBookingErrorModal(submitError, payload);
    return;
  }

  const purposeSelect = document.getElementById("purposeSelect");
  if (purposeSelect) purposeSelect.value = "";
  const customPurpose = document.getElementById("customPurpose");
  if (customPurpose) customPurpose.value = "";
  const bookingNote = document.getElementById("bookingNote");
  if (bookingNote) bookingNote.value = "";
  syncCustomPurposeField();
  setMsg("");

  const displayCode = created.booking_code || `#${created.id}`;
  await Promise.all([
    loadBookings(),
    loadWeeklySchedule(),
    refreshEquipmentAvailability(),
  ]);
  await window.showConfirmModal({
    title: "預約成功",
    message: "您的空間／物品預約申請已成功送出，目前為待審核狀態。",
    badgeText: "✓",
    details: [
      { label: "借用代碼", value: displayCode },
      { label: "單號", value: `#${created.id}` },
      { label: "借用空間", value: [created.room_code, created.room_name].filter(Boolean).join(" ") || "-" },
      { label: "借用時段", value: `${created.booking_date || payload.booking_date} ${String(created.start_time || payload.start_time).slice(0, 5)}-${String(created.end_time || payload.end_time).slice(0, 5)}` },
    ],
    confirmText: "查看紀錄",
    hideCancel: true,
  });
  if (currentUser?.role === "admin") {
    setAdminBookingSubtab("history");
  }
  document.getElementById("tb")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

const BOOKING_STATUS_FILTER_LABELS = {
  all: "狀態",
  pending: "狀態（待審核）",
  approved: "狀態（已核准）",
  borrowed: "狀態（借用中）",
  returned: "狀態（已歸還）",
  no_show: "狀態（逾期未領用）",
  rejected: "狀態（已退件）",
  cancelled: "狀態（已取消）",
};

function matchesBookingStatusFilter(booking, filter) {
  if (!filter || filter === "all") return true;
  const effectiveStatus = getEffectiveBookingStatus(booking);
  if (filter === "borrowed" || filter === "checked_out") {
    return effectiveStatus === "borrowed";
  }
  if (filter === "no_show") {
    return effectiveStatus === "no_show" || effectiveStatus === "expired";
  }
  if (filter === "returned") {
    return effectiveStatus === "returned" || effectiveStatus === "completed";
  }
  return effectiveStatus === filter;
}

function positionBookingStatusMenu() {
  const trigger = document.getElementById("booking-status-trigger");
  const menu = document.getElementById("booking-status-menu");
  if (!trigger || !menu) return;
  const anchorRect = (trigger.closest("th") || trigger).getBoundingClientRect();
  const triggerRect = trigger.getBoundingClientRect();
  const menuWidth = menu.offsetWidth || 280;
  const edge = 12;
  let left = anchorRect.left;
  if (left + menuWidth > window.innerWidth - edge) {
    left = Math.max(edge, anchorRect.right - menuWidth);
  }
  const menuHeight = menu.offsetHeight || 320;
  const top = Math.min(window.innerHeight - menuHeight - edge, triggerRect.bottom + 8);
  menu.style.left = `${left}px`;
  menu.style.top = `${Math.max(edge, top)}px`;
}

const BOOKING_SORT_LABELS = {
  created_desc: "時段",
  booking_asc: "時段（由近到遠）",
  booking_desc: "時段（由遠到近）",
};

function compareBookingsBySort(left, right, sortMode = activeBookingSort) {
  if (sortMode === "booking_asc" || sortMode === "booking_desc") {
    const dir = sortMode === "booking_asc" ? 1 : -1;
    const leftKey = `${left?.booking_date || ""} ${String(left?.start_time || "").slice(0, 8)}`;
    const rightKey = `${right?.booking_date || ""} ${String(right?.start_time || "").slice(0, 8)}`;
    const cmp = leftKey.localeCompare(rightKey);
    if (cmp !== 0) return cmp * dir;
    const endCmp = String(left?.end_time || "").localeCompare(String(right?.end_time || ""));
    if (endCmp !== 0) return endCmp * dir;
    return (Number(right?.id) || 0) - (Number(left?.id) || 0);
  }

  const leftCreated = parseUtcTimestamp(left?.created_at)?.getTime() ?? 0;
  const rightCreated = parseUtcTimestamp(right?.created_at)?.getTime() ?? 0;
  if (rightCreated !== leftCreated) return rightCreated - leftCreated;
  return (Number(right?.id) || 0) - (Number(left?.id) || 0);
}

function positionFloatingHeaderMenu(triggerId, menuId) {
  const trigger = document.getElementById(triggerId);
  const menu = document.getElementById(menuId);
  if (!trigger || !menu) return;
  const anchorRect = (trigger.closest("th") || trigger).getBoundingClientRect();
  const triggerRect = trigger.getBoundingClientRect();
  const menuWidth = menu.offsetWidth || 280;
  const edge = 12;
  let left = anchorRect.left;
  if (left + menuWidth > window.innerWidth - edge) {
    left = Math.max(edge, anchorRect.right - menuWidth);
  }
  const menuHeight = menu.offsetHeight || 280;
  const top = Math.min(window.innerHeight - menuHeight - edge, triggerRect.bottom + 8);
  menu.style.left = `${left}px`;
  menu.style.top = `${Math.max(edge, top)}px`;
}

function openBookingSortMenu() {
  closeBookingStatusMenu();
  const trigger = document.getElementById("booking-sort-trigger");
  const menu = document.getElementById("booking-sort-menu");
  if (!trigger || !menu) return;
  menu.classList.remove("hidden");
  trigger.setAttribute("aria-expanded", "true");
  positionFloatingHeaderMenu("booking-sort-trigger", "booking-sort-menu");
}

function closeBookingSortMenu() {
  const trigger = document.getElementById("booking-sort-trigger");
  const menu = document.getElementById("booking-sort-menu");
  if (!trigger || !menu) return;
  menu.classList.add("hidden");
  trigger.setAttribute("aria-expanded", "false");
}

function toggleBookingSortMenu() {
  const menu = document.getElementById("booking-sort-menu");
  if (!menu) return;
  if (menu.classList.contains("hidden")) openBookingSortMenu();
  else closeBookingSortMenu();
}

function setBookingSort(sortMode) {
  activeBookingSort = sortMode || "created_desc";
  const trigger = document.getElementById("booking-sort-trigger");
  const label = document.getElementById("booking-sort-trigger-label");
  if (label) label.textContent = BOOKING_SORT_LABELS[activeBookingSort] || "時段";
  if (trigger) trigger.classList.toggle("is-filtered", activeBookingSort !== "created_desc");
  document.querySelectorAll("#booking-sort-menu [data-booking-sort]").forEach((option) => {
    const active = option.dataset.bookingSort === activeBookingSort;
    option.classList.toggle("active", active);
    option.setAttribute("aria-selected", String(active));
  });
  renderBookingsTable();
}

function openBookingStatusMenu() {
  closeBookingSortMenu();
  const trigger = document.getElementById("booking-status-trigger");
  const menu = document.getElementById("booking-status-menu");
  if (!trigger || !menu) return;
  menu.classList.remove("hidden");
  trigger.setAttribute("aria-expanded", "true");
  positionFloatingHeaderMenu("booking-status-trigger", "booking-status-menu");
}

function closeBookingStatusMenu() {
  const trigger = document.getElementById("booking-status-trigger");
  const menu = document.getElementById("booking-status-menu");
  if (!trigger || !menu) return;
  menu.classList.add("hidden");
  trigger.setAttribute("aria-expanded", "false");
}

function toggleBookingStatusMenu() {
  const menu = document.getElementById("booking-status-menu");
  if (!menu) return;
  if (menu.classList.contains("hidden")) openBookingStatusMenu();
  else closeBookingStatusMenu();
}

function setBookingStatusFilter(filter) {
  const normalizedFilter = filter === "checked_out" ? "borrowed" : (filter || "all");
  activeBookingStatusFilter = normalizedFilter;
  const trigger = document.getElementById("booking-status-trigger");
  const label = document.getElementById("booking-status-trigger-label");
  if (label) label.textContent = BOOKING_STATUS_FILTER_LABELS[activeBookingStatusFilter] || "狀態";
  if (trigger) trigger.classList.toggle("is-filtered", activeBookingStatusFilter !== "all");
  document.querySelectorAll("#booking-status-menu [data-booking-status]").forEach((option) => {
    const active = option.dataset.bookingStatus === activeBookingStatusFilter;
    option.classList.toggle("active", active);
    option.setAttribute("aria-selected", String(active));
  });
  const reportStatusSelect = document.getElementById("booking-report-status");
  if (reportStatusSelect) {
    const hasOption = Array.from(reportStatusSelect.options).some((opt) => opt.value === activeBookingStatusFilter);
    reportStatusSelect.value = hasOption ? activeBookingStatusFilter : "all";
  }
  renderBookingsTable();
  renderBookingReportStats();
}

function renderBookingsTable() {
  updateAdminPendingBadge();
  const tbody = document.getElementById("tb");
  if (!tbody) return;
  const isAdmin = currentUser?.role === "admin";
  const reportKeyword = (document.getElementById("booking-report-keyword")?.value || "").trim();
  const codeKeyword = (document.getElementById("booking-code-search")?.value || "").trim();
  const filtered = getFilteredBookingsForView();

  if (!filtered.length) {
    const emptyText = reportKeyword || codeKeyword || activeBookingStatusFilter !== "all"
      ? "查無符合篩選條件的借用紀錄。"
      : "目前尚無借用紀錄。";
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:18px;">${emptyText}</td></tr>`;
    return;
  }

  const sorted = [...filtered].sort((a, b) => compareBookingsBySort(a, b, activeBookingSort));

  tbody.innerHTML = sorted
    .map((b) => {
      const effectiveStatus = getEffectiveBookingStatus(b);
      let actions = "-";
      const isOwner = currentUser?.id != null && (b.user_id === undefined || String(b.user_id) === String(currentUser.id));
      if (isAdmin) {
        if (effectiveStatus === "pending") {
          actions = `<div class="action-group"><button type="button" onclick="handleAction(${b.id}, 'review', 'approve')">通過</button><button type="button" class="btn-secondary" onclick="handleAction(${b.id}, 'review', 'reject')">退件</button></div>`;
        } else if (effectiveStatus === "approved") {
          actions = `<div class="action-group"><button type="button" onclick="handleAction(${b.id}, 'handover', 'checkout')">確認領出</button><button type="button" class="btn-secondary" onclick="handleAction(${b.id}, 'review', 'cancel')">取消</button></div>`;
        } else if (effectiveStatus === "borrowed") {
          actions = `<div class="action-group"><button type="button" onclick="handleAction(${b.id}, 'handover', 'return')">確認歸還</button></div>`;
        }
      } else if (isOwner && effectiveStatus === "pending") {
        actions = `<div class="action-group"><button type="button" class="btn-delete-outline" onclick="handleCancelBooking(${b.id})">取消</button></div>`;
      }

      const itemsMarkup =
        (b.items || [])
          .map((i) => `<span class="item-unit">${escapeHtml(i.item_name)}x${escapeHtml(i.quantity)}</span>`)
          .join(", ") || "-";

      const borrowedAt = getBookingBorrowedAt(b);
      const returnedAt = getBookingReturnedAt(b);
      const isOverdue = isBookingOverdue24h(b);

      const handoverParts = [];
      if (borrowedAt) {
        handoverParts.push(
          `<span class="handover-time-pill" title="借出時間：${escapeHtml(formatDateTimeFull(borrowedAt))}">借出 ${escapeHtml(formatDateTimeShort(borrowedAt))}</span>`
        );
      }
      if (returnedAt) {
        handoverParts.push(
          `<span class="handover-time-pill is-returned" title="歸還時間：${escapeHtml(formatDateTimeFull(returnedAt))}">歸還 ${escapeHtml(formatDateTimeShort(returnedAt))}</span>`
        );
      }
      const handoverHtml = handoverParts.length
        ? `<div class="booking-handover-meta">${handoverParts.join("")}</div>`
        : "";

      const statusCellHtml = `<div class="status-cell-group">${formatStatusBadge(effectiveStatus)}${
        isOverdue
          ? `<span class="overdue-badge" title="借用物品已超過 24 小時尚未歸還">逾 24h 未歸還</span>`
          : ""
      }</div>`;

      const displayCode = b.booking_code || `#${b.id}`;

      return `
        <tr data-booking-id="${escapeHtml(b.id)}">
          <td>
            <div class="booking-code-pill">${escapeHtml(displayCode)}</div>
            <div class="booking-id-sub">#${b.id}</div>
          </td>
          <td>${escapeHtml(b.borrower_name || "")}</td>
          <td>${escapeHtml(b.room_code || "")}</td>
          <td>
            <div class="booking-time-main">${escapeHtml(b.booking_date)} ${escapeHtml(formatDisplayClock(b.start_time))}-${escapeHtml(formatDisplayClock(b.end_time))}</div>
            ${handoverHtml}
          </td>
          <td class="items-cell">${itemsMarkup}</td>
          <td class="purpose-cell">
            <div>${escapeHtml(b.purpose || "")}</div>
            ${b.note ? `<div class="booking-note-sub">備註：${escapeHtml(b.note)}</div>` : ""}
          </td>
          <td>${statusCellHtml}</td>
          <td>${actions}</td>
        </tr>`;
    })
    .join("");
}

function highlightBookingRow(row) {
  if (!row) return;
  row.classList.remove("row-highlight-flash");
  void row.offsetWidth;
  row.classList.add("row-highlight-flash");
  clearTimeout(row._highlightTimer);
  row._highlightTimer = setTimeout(() => {
    row.classList.remove("row-highlight-flash");
  }, 2200);
}

function locateAndHighlightBookingRow() {
  if (!pendingLocateBookingId) return;
  if (currentUser?.role === "admin" && activeAdminSubtab !== "history") {
    setAdminBookingSubtab("history");
  }
  const tbody = document.getElementById("tb");
  if (!tbody) return;
  const targetId = String(pendingLocateBookingId).trim();
  if (!targetId) {
    pendingLocateBookingId = null;
    return;
  }

  const escapedId = typeof CSS !== "undefined" && typeof CSS.escape === "function"
    ? CSS.escape(targetId)
    : targetId.replace(/"/g, '\\"');
  let targetRow = tbody.querySelector(`tr[data-booking-id="${escapedId}"]`);
  if (!targetRow) {
    const searchInput = document.getElementById("booking-code-search");
    let resetNeeded = false;
    if (searchInput && searchInput.value.trim()) {
      searchInput.value = "";
      resetNeeded = true;
    }
    if (activeBookingStatusFilter !== "all") {
      setBookingStatusFilter("all");
      resetNeeded = false;
    } else if (resetNeeded) {
      renderBookingsTable();
    }
    targetRow = tbody.querySelector(`tr[data-booking-id="${escapedId}"]`);
  }

  if (targetRow) {
    pendingLocateBookingId = null;
    targetRow.scrollIntoView({ behavior: "smooth", block: "center" });
    highlightBookingRow(targetRow);
  }
}

async function loadBookings() {
  const res = await apiFetch(BOOKING_API);
  allBookingsCache = Array.isArray(res) ? res : res.data || res.bookings || [];
  renderBookingsTable();
  renderBookingReportStats();
  locateAndHighlightBookingRow();
}

async function handleCancelBooking(bookingId) {
  const confirmed = await window.showConfirmModal({
    title: "確認取消借用申請",
    message: "確定要取消此筆待審核的借用申請嗎？取消後將保留紀錄並釋出所預約的空間與物品庫存。",
    confirmText: "確認取消",
    cancelText: "返回",
    variant: "danger",
    badgeText: "!",
  });
  if (!confirmed) return;

  try {
    await apiFetch(`${BOOKING_API}/${bookingId}/cancel`, { method: "PATCH" });
    setMsg("已取消待審核借用申請");
    await Promise.all([
      loadBookings(),
      loadWeeklySchedule(),
      refreshRoomAvailability(),
      refreshEquipmentAvailability(),
    ]);
  } catch (err) {
    setMsg(err.message || "取消失敗", true);
  }
}

async function handleAction(id, kind, action) {
  const payload = { action };
  if (kind === "review" && ["reject", "cancel"].includes(action)) {
    const isReject = action === "reject";
    const label = isReject ? "退件原因" : "取消原因";
    const result = await window.showConfirmModal({
      title: isReject ? "確認退件" : "確認取消預約",
      message: isReject
        ? `確定要退回預約單 #${id} 的申請嗎？`
        : `確定要取消預約單 #${id} 嗎？取消後將釋放空間與物品庫存。`,
      confirmText: isReject ? "確認退件" : "確認取消預約",
      cancelText: "返回",
      variant: "danger",
      requireInput: {
        label: `${label}（必填）`,
        placeholder: `請輸入${label}`,
        requiredMessage: `${label}不可空白。`,
      },
    });
    if (!result?.confirmed) return;
    payload.admin_comment = result.value;
  } else {
    const modalConfig = {
      approve: {
        title: "確認核准預約",
        message: `確定要核准預約單 #${id} 的空間與物品借用嗎？`,
        confirmText: "確認核准",
      },
      checkout: {
        title: "確認登記領用",
        message: `確定要為預約單 #${id} 登記領用嗎？`,
        confirmText: "確認領用",
      },
      return: {
        title: "確認登記歸還",
        message: `確定要為預約單 #${id} 登記歸還並釋放當日物品庫存嗎？`,
        confirmText: "確認歸還",
      },
    }[action] || {
      title: "確認操作",
      message: `確定要執行此項變更嗎？（單號 #${id}）`,
      confirmText: "確認修改",
    };

    const confirmed = await window.showConfirmModal({
      ...modalConfig,
      cancelText: "取消",
    });
    if (!confirmed) return;
  }

  try {
    const updated = await apiFetch(`${BOOKING_API}/${id}/${kind}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    if (kind === "handover" && action === "checkout") {
      const t = formatDateTimeFull(getBookingBorrowedAt(updated));
      setMsg(t ? `已確認領出（借出時間：${t}）。` : "已確認領出（借用中）！");
    } else if (kind === "handover" && action === "return") {
      const t = formatDateTimeFull(getBookingReturnedAt(updated));
      setMsg(t ? `已確認歸還（歸還時間：${t}）。` : "已確認歸還！");
    } else if (kind === "review" && action === "approve") {
      setMsg("已核准借用申請！");
    } else if (kind === "review" && action === "reject") {
      setMsg("已退件借用申請。");
    } else if (kind === "review" && action === "cancel") {
      setMsg("已取消借用申請。");
    } else {
      setMsg("操作成功！");
    }
    await Promise.all([
      loadBookings(),
      loadWeeklySchedule(),
      refreshRoomAvailability(),
      refreshEquipmentAvailability(),
    ]);
  } catch (err) {
    setMsg(`操作失敗：${err.message}`, true);
  }
}

async function refreshRoomAvailability({ suppressOccupiedAlert = false } = {}) {
  const roomSelect = document.getElementById("room");
  const bdate = document.getElementById("bdate")?.value;
  const stime = normalizeTimeTo24Hour(document.getElementById("stime")?.value);
  const etime = normalizeTimeTo24Hour(document.getElementById("etime")?.value);
  if (!roomSelect) return;

  const restoreDefaultOptions = () => {
    Array.from(roomSelect.options).forEach((option) => {
      if (!option.value) return;
      option.disabled = false;
      option.textContent = option.dataset.baseLabel || option.textContent;
    });
  };

  if (!currentUser || !bdate || !stime || !etime || stime >= etime) {
    restoreDefaultOptions();
    return;
  }

  const requestSeq = ++availabilityRequestSequence;
  try {
    const params = new URLSearchParams({
      booking_date: bdate,
      start_time: stime,
      end_time: etime,
    });
    const data = await apiFetch(`${BOOKING_API}/availability?${params}`);
    if (requestSeq !== availabilityRequestSequence) return;

    const occupiedSet = new Set(
      (Array.isArray(data?.occupied_classroom_ids) ? data.occupied_classroom_ids : []).map(Number)
    );

    let selectedBecameOccupied = false;
    Array.from(roomSelect.options).forEach((option) => {
      if (!option.value) return;
      const baseLabel = option.dataset.baseLabel || option.textContent;
      const isOccupied = occupiedSet.has(Number(option.value));
      option.disabled = false;
      option.textContent = isOccupied
        ? `${baseLabel} (此時段已預約／有課)`
        : baseLabel;
      if (isOccupied && option.selected) {
        selectedBecameOccupied = true;
      }
    });

    if (selectedBecameOccupied && !suppressOccupiedAlert && !isNoAvailableSlotForDay) {
      setMsg("目前所選時段該教室已有預約或課程，請調整時間或改選其他空堂教室。", true);
    }
  } catch (error) {
    if (requestSeq !== availabilityRequestSequence) return;
    restoreDefaultOptions();
  }
}

window.addEventListener("DOMContentLoaded", () => {
  currentUser = loadStoredUser();
  renderAuthUI();
  applyPendingBookingAndUser();
  syncCustomPurposeField();

  applyDefaultTimeForSelectedDate();

  document.querySelectorAll(".admin-subtab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      setAdminBookingSubtab(btn.dataset.adminSubtab);
    });
  });

  document.getElementById("booking-report-status")?.addEventListener("change", (event) => {
    setBookingStatusFilter(event.target.value || "all");
  });
  document.getElementById("booking-report-keyword")?.addEventListener("input", () => {
    renderBookingsTable();
    renderBookingReportStats();
  });
  document.getElementById("booking-export-csv")?.addEventListener("click", exportBookingsCsv);
  document.getElementById("booking-export-xlsx")?.addEventListener("click", exportBookingsXlsx);

  document.getElementById("loginForm").addEventListener("submit", handleLogin);
  document.getElementById("logoutBtn").addEventListener("click", handleLogout);
  document.getElementById("bookingForm").addEventListener("submit", handleBookingSubmit);
  document.getElementById("purposeSelect")?.addEventListener("change", syncCustomPurposeField);
  document.getElementById("room").addEventListener("change", () => {
    isNoAvailableSlotForDay = false;
    syncSubmitButtonState();
    clearBookingErrorMsg();
    loadWeeklySchedule({ autoAdjustTime: true });
  });
  const validateSelectedBookingTimes = () => {
    const bdate = document.getElementById("bdate")?.value || "";
    const stime = normalizeTimeTo24Hour(document.getElementById("stime")?.value);
    const etime = normalizeTimeTo24Hour(document.getElementById("etime")?.value);
    if (!bdate || !stime || !etime) return true;
    if (stime >= etime) {
      setMsg("結束時間必須晚於開始時間。", true);
      return false;
    }
    const nowParts = getTaipeiNowParts();
    if (bdate === nowParts.dateStr && stime < formatHHMM(nowParts.hour, nowParts.minute)) {
      setMsg("開始時間不可早於目前時間，請向後調整。", true);
      return false;
    }
    clearBookingErrorMsg();
    return true;
  };

  document.getElementById("bdate").addEventListener("change", () => {
    isNoAvailableSlotForDay = false;
    syncSubmitButtonState();
    clearBookingErrorMsg();
    applyDefaultTimeForSelectedDate({ notifyIfRolled: true });
    loadWeeklySchedule({ autoAdjustTime: true });
    refreshRoomAvailability({ suppressOccupiedAlert: true });
    refreshEquipmentAvailability();
  });
  document.getElementById("stime").addEventListener("change", () => {
    isNoAvailableSlotForDay = false;
    syncSubmitButtonState();
    syncBookingTimeMinAttr();
    validateSelectedBookingTimes();
    refreshRoomAvailability();
    refreshEquipmentAvailability();
  });
  document.getElementById("etime").addEventListener("change", () => {
    isNoAvailableSlotForDay = false;
    syncSubmitButtonState();
    validateSelectedBookingTimes();
    refreshRoomAvailability();
    refreshEquipmentAvailability();
  });
  document.getElementById("stime-display")?.addEventListener("click", (event) => {
    event.stopPropagation();
    openBookingTimePopover("stime", event.currentTarget);
  });
  document.getElementById("etime-display")?.addEventListener("click", (event) => {
    event.stopPropagation();
    openBookingTimePopover("etime", event.currentTarget);
  });
  document.addEventListener("click", (event) => {
    const popover = document.getElementById("booking-time-popover");
    const stimeBtn = document.getElementById("stime-display");
    const etimeBtn = document.getElementById("etime-display");
    if (!popover || popover.classList.contains("hidden")) return;
    if (!popover.contains(event.target) && !stimeBtn?.contains(event.target) && !etimeBtn?.contains(event.target)) {
      closeBookingTimePopover();
    }
  });
  window.addEventListener("resize", closeBookingTimePopover);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeBookingTimePopover();
  });

  document.getElementById("booking-code-search")?.addEventListener("input", () => {
    renderBookingsTable();
    renderBookingReportStats();
  });
  document.getElementById("booking-code-clear")?.addEventListener("click", () => {
    const input = document.getElementById("booking-code-search");
    if (input) input.value = "";
    setBookingStatusFilter("all");
  });
  document.getElementById("booking-sort-trigger")?.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleBookingSortMenu();
  });
  document.querySelectorAll("#booking-sort-menu [data-booking-sort]").forEach((button) => {
    button.addEventListener("click", () => {
      setBookingSort(button.dataset.bookingSort || "created_desc");
      closeBookingSortMenu();
    });
  });
  document.getElementById("booking-status-trigger")?.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleBookingStatusMenu();
  });
  document.querySelectorAll("#booking-status-menu [data-booking-status]").forEach((button) => {
    button.addEventListener("click", () => {
      setBookingStatusFilter(button.dataset.bookingStatus || "all");
      closeBookingStatusMenu();
    });
  });
  document.addEventListener("click", (event) => {
    const statusMenu = document.getElementById("booking-status-menu");
    const statusTrigger = document.getElementById("booking-status-trigger");
    if (statusMenu && !statusMenu.classList.contains("hidden") && !statusMenu.contains(event.target) && !statusTrigger?.contains(event.target)) {
      closeBookingStatusMenu();
    }
    const sortMenu = document.getElementById("booking-sort-menu");
    const sortTrigger = document.getElementById("booking-sort-trigger");
    if (sortMenu && !sortMenu.classList.contains("hidden") && !sortMenu.contains(event.target) && !sortTrigger?.contains(event.target)) {
      closeBookingSortMenu();
    }
  });
  window.addEventListener("resize", () => {
    closeBookingStatusMenu();
    closeBookingSortMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeBookingStatusMenu();
      closeBookingSortMenu();
    }
  });

  if (currentUser) {
    initBookingData();
  }
});

window.addEventListener("message", (event) => {
  if (event.source !== window.parent || (location.protocol !== "file:" && event.origin !== location.origin)) return;
  if (event.data?.type === "ncnu:time-format-changed" && event.data.format) {
    window.NcnuTimeFormat?.setTimeFormat(event.data.format);
    renderBookingTimeSelects();
    renderBookingsTable();
    if (lastWeeklySchedulePayload) {
      renderWeeklySchedule(lastWeeklySchedulePayload.schedule, lastWeeklySchedulePayload.selectedDate);
    }
    return;
  }
  if (event.data?.type === "FILL_BOOKING_FORM" || event.data?.type === "ncnu:select-booking-room") {
    const roomCode = typeof event.data.roomCode === "string" ? event.data.roomCode.trim() : "";
    const roomId = event.data.roomId == null ? "" : String(event.data.roomId).trim();
    const roomName = typeof event.data.roomName === "string" ? event.data.roomName.trim() : "";
    if (!roomCode && !roomId && !roomName) return;
    const receivedUser = event.data.userInfo && typeof event.data.userInfo === "object"
      ? event.data.userInfo
      : currentUser;
    if (typeof event.data.authToken === "string") currentToken = event.data.authToken;
    const userChanged = receivedUser &&
      (currentUser?.id !== receivedUser.id || currentUser?.username !== receivedUser.username);
    if (receivedUser) {
      currentUser = receivedUser;
      renderAuthUI();
      if (userChanged) initBookingData();
    }
    pendingRoomSelection = {
      roomCode,
      roomId,
      roomName,
      userInfo: receivedUser,
      requestId: event.data.requestId,
      timestamp: Number(event.data.timestamp) || Date.now(),
    };
    savePendingBookingRoom(pendingRoomSelection);
    applyPendingBookingAndUser();
  } else if (event.data?.type === "ncnu:locate-booking-row") {
    const bookingId = event.data.bookingId == null ? "" : String(event.data.bookingId).trim();
    if (!bookingId) return;
    pendingLocateBookingId = bookingId;
    if (currentUser?.role === "admin") {
      setAdminBookingSubtab("history");
    }
    if (allBookingsCache.length > 0) {
      locateAndHighlightBookingRow();
    }
  }
});

window.addEventListener("storage", (event) => {
  if (event.key === PENDING_BOOKING_KEY) {
    pendingRoomSelection = event.newValue ? loadPendingBookingRoom() : null;
    applyPendingBookingAndUser();
    return;
  }

  if (event.key === "currentUser") {
    currentUser = loadStoredUser();
    renderAuthUI();
    if (currentUser) {
      initBookingData();
    } else {
      document.getElementById("tb").replaceChildren();
      setMsg("登入後即可查看借用紀錄。", true);
      document.getElementById("weekly-status").textContent = "請先選擇教室與預約日期以檢視當日使用狀況。";
      document.getElementById("weekly-status-range").textContent = "";
    }
  }
  applyPendingBookingAndUser();
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) applyPendingBookingAndUser();
});
window.addEventListener("focus", applyPendingBookingAndUser);