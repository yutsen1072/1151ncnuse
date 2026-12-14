const API_ROOT = window.location.protocol === "file:" ? "http://127.0.0.1:8000/api" : "/api";
const AUTH_API = `${API_ROOT}/auth`;
const BOOKING_API = `${API_ROOT}/bookings`;
const PENDING_BOOKING_KEY = "pending_booking_room";
const OVERDUE_THRESHOLD_MS = 24 * 60 * 60 * 1000;

let currentUser = null;
let currentToken = null;
let pendingRoomSelection = null;
let weeklyRequestSequence = 0;
let availabilityRequestSequence = 0;
let equipmentRequestSequence = 0;
let allBookingsCache = [];

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseTimestamp(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? null : date;
}

function formatDateTimeShort(value) {
  const date = parseTimestamp(value);
  if (!date) return "";
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${month}/${day} ${hours}:${minutes}`;
}

function formatDateTimeFull(value) {
  const date = parseTimestamp(value);
  return date ? date.toLocaleString("zh-TW", { hour12: false }) : "";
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

function isBookingOverdue24h(booking, nowMs = Date.now()) {
  if (!booking) return false;
  const items = Array.isArray(booking.items) ? booking.items : [];
  if (items.length === 0) return false;

  if (getBookingReturnedAt(booking)) return false;
  const status = String(booking.status || "").toLowerCase();
  if (["rejected", "cancelled", "returned", "completed"].includes(status)) {
    return false;
  }

  const bookingStartIso =
    booking.booking_date && booking.start_time
      ? `${booking.booking_date}T${String(booking.start_time).slice(0, 8)}`
      : null;

  const candidates = [
    getBookingBorrowedAt(booking),
    bookingStartIso,
    booking.created_at,
  ];
  const referenceDate = candidates.map(parseTimestamp).find(Boolean);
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

function setMsg(text, isError = false) {
  const el = document.getElementById("msg");
  el.textContent = text;
  el.style.color = isError ? "#8F3D37" : "#637E72";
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
    renderBorrowerInfo(null);
    const weeklyStatus = document.getElementById("weekly-status");
    const weeklyRange = document.getElementById("weekly-status-range");
    if (weeklyStatus) weeklyStatus.textContent = "登入並選擇教室後載入。";
    if (weeklyRange) weeklyRange.textContent = "";
    return;
  }

  infoEl.textContent = `${currentUser.name || currentUser.username}（${currentUser.role || "user"}）`;
  logoutBtn.classList.remove("hidden");
  if (submitBtn) submitBtn.disabled = false;
  const searchBar = document.getElementById("admin-booking-search-bar");
  if (searchBar) searchBar.hidden = currentUser.role !== "admin";
  renderBorrowerInfo(currentUser);
  const weeklyStatus = document.getElementById("weekly-status");
  const roomSelect = document.getElementById("room");
  if (weeklyStatus && roomSelect && !roomSelect.value) {
    weeklyStatus.textContent = "請先選擇上方教室以檢視本週空間使用狀況。";
  }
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

async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: buildHeaders(options.headers || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      `[${res.status}] ` + (typeof data.detail === "string" ? data.detail : JSON.stringify(data))
    );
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
    approved: "已核准",
    checked_out: "已領用",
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
    window.parent.postMessage({ type: "ncnu:logout" }, location.origin === "null" ? "*" : location.origin);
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
      location.origin === "null" ? "*" : location.origin,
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

  const roomSelect = document.getElementById("room");
  if (!roomSelect || !roomSelect.options.length) return false;
  return selectRoomByCode(pendingRoomSelection);
}

function renderWeeklySchedule(schedule) {
  const status = document.getElementById("weekly-status");
  const range = document.getElementById("weekly-status-range");
  range.textContent = `${schedule.week_start} – ${schedule.week_end}`;
  status.replaceChildren();

  const bookingLabels = {
    pending: "借用待審",
    approved: "借用已核准",
    checked_out: "借用中",
    returned: "已歸還",
  };
  const courseLabels = { confirmed: "已排定課程", pending: "課程志願" };
  let eventCount = 0;

  (schedule.days || []).forEach((day) => {
    const entries = [
      ...(day.bookings || []).map((booking) => ({
        type: "booking",
        start: booking.start_time,
        end: booking.end_time,
        label: `${bookingLabels[booking.status] || "借用"}${booking.purpose ? `：${booking.purpose}` : ""}`,
      })),
      ...(day.courses || []).map((course) => ({
        type: "course",
        start: course.start_time,
        end: course.end_time,
        label: `${courseLabels[course.status] || "課程"}：${course.course_name || course.course_code || ""}`,
      })),
    ];
    if (!entries.length) return;
    eventCount += entries.length;

    const dayRow = document.createElement("div");
    dayRow.className = "weekly-status-day";
    const dayLabel = document.createElement("strong");
    const date = new Date(`${day.date}T00:00:00`);
    dayLabel.textContent = Number.isNaN(date.valueOf())
      ? day.date
      : date.toLocaleDateString("zh-TW", { month: "numeric", day: "numeric", weekday: "short" });
    const list = document.createElement("ul");

    entries.forEach((entry) => {
      const item = document.createElement("li");
      item.className = `weekly-status-${entry.type}`;
      item.textContent = `${entry.start}-${entry.end} ${entry.label}`;
      list.appendChild(item);
    });

    dayRow.append(dayLabel, list);
    status.appendChild(dayRow);
  });

  if (!eventCount) {
    const empty = document.createElement("span");
    empty.className = "weekly-status-empty";
    empty.textContent = "本週尚無借用或排課紀錄。";
    status.appendChild(empty);
  }
}

async function loadWeeklySchedule() {
  const requestSequence = ++weeklyRequestSequence;
  const roomSelect = document.getElementById("room");
  const dateInput = document.getElementById("bdate");
  const status = document.getElementById("weekly-status");
  const range = document.getElementById("weekly-status-range");

  if (!currentUser) {
    range.textContent = "";
    status.textContent = "登入並選擇教室後載入。";
    return;
  }

  if (!roomSelect?.value) {
    range.textContent = "";
    status.textContent = "請先選擇上方教室以檢視本週空間使用狀況。";
    return;
  }

  const weekStart = dateInput.value || new Date().toISOString().slice(0, 10);
  status.textContent = "正在載入本週空間狀況…";
  try {
    const params = new URLSearchParams({
      classroom_id: roomSelect.value,
      week_start: weekStart,
    });
    const schedule = await apiFetch(`${BOOKING_API}/weekly?${params}`);
    if (requestSequence !== weeklyRequestSequence) return;
    renderWeeklySchedule(schedule);
  } catch (error) {
    if (requestSequence !== weeklyRequestSequence) return;
    range.textContent = "";
    status.textContent = `無法載入本週空間狀況：${error.message}`;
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

  const bdate = document.getElementById("bdate")?.value || new Date().toISOString().slice(0, 10);
  const stime = document.getElementById("stime")?.value;
  const etime = document.getElementById("etime")?.value;

  const params = new URLSearchParams({ booking_date: bdate });
  if (stime && etime && stime < etime) {
    params.set("start_time", `${stime}:00`);
    params.set("end_time", `${etime}:00`);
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
      bdateEl.value = new Date().toISOString().slice(0, 10);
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

    loadWeeklySchedule();
    await loadBookings();
  } catch (err) {
    setMsg(`載入失敗：${err.message}`, true);
  }
}

async function handleBookingSubmit(e) {
  e.preventDefault();
  if (!currentUser) {
    setMsg("請先登入帳號再送出預約。", true);
    return;
  }

  const roomValue = document.getElementById("room").value;
  if (!roomValue) {
    setMsg("請選擇此時段可用的空堂教室。", true);
    return;
  }

  const purpose = getSelectedPurpose();
  if (purpose.length < 2) {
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

  const payload = {
    classroom_id: Number(document.getElementById("room").value),
    booking_date: document.getElementById("bdate").value,
    start_time: `${document.getElementById("stime").value}:00`,
    end_time: `${document.getElementById("etime").value}:00`,
    purpose,
    items,
  };

  try {
    const created = await apiFetch(BOOKING_API, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    const purposeSelect = document.getElementById("purposeSelect");
    if (purposeSelect) purposeSelect.value = "";
    const customPurpose = document.getElementById("customPurpose");
    if (customPurpose) customPurpose.value = "";
    syncCustomPurposeField();

    const displayCode = created.booking_code || `#${created.id}`;
    setMsg(`已送出預約！借用代碼：${displayCode}`);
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
    document.getElementById("tb")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  } catch (err) {
    setMsg(`預約失敗：${err.message}`, true);
  }
}

function renderBookingsTable() {
  const tbody = document.getElementById("tb");
  if (!tbody) return;
  const isAdmin = currentUser?.role === "admin";
  const keyword = (document.getElementById("booking-code-search")?.value || "").trim().toLowerCase();

  const filtered = keyword
    ? allBookingsCache.filter((b) => {
        const code = String(b.booking_code || "").toLowerCase();
        const idStr = String(b.id || "");
        return code.includes(keyword) || `#${idStr}`.includes(keyword) || idStr === keyword;
      })
    : allBookingsCache;

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:18px;">${
      keyword ? "查無符合此借用代碼的紀錄。" : "目前尚無借用紀錄。"
    }</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((b) => {
      let actions = "-";
      if (isAdmin) {
        if (b.status === "pending") {
          actions = `<div class="action-group"><button type="button" onclick="handleAction(${b.id}, 'review', 'approve')">通過</button><button type="button" class="btn-secondary" onclick="handleAction(${b.id}, 'review', 'reject')">退件</button></div>`;
        } else if (b.status === "approved") {
          actions = `<div class="action-group"><button type="button" onclick="handleAction(${b.id}, 'handover', 'checkout')">領用</button><button type="button" class="btn-secondary" onclick="handleAction(${b.id}, 'review', 'cancel')">取消</button></div>`;
        } else if (b.status === "checked_out") {
          actions = `<div class="action-group"><button type="button" onclick="handleAction(${b.id}, 'handover', 'return')">歸還</button></div>`;
        }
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

      const statusCellHtml = `<div class="status-cell-group">${formatStatusBadge(b.status)}${
        isOverdue
          ? `<span class="overdue-badge" title="借用物品已超過 24 小時尚未歸還">逾 24h 未歸還</span>`
          : ""
      }</div>`;

      const displayCode = b.booking_code || `#${b.id}`;

      return `
        <tr>
          <td>
            <div class="booking-code-pill">${escapeHtml(displayCode)}</div>
            <div class="booking-id-sub">#${b.id}</div>
          </td>
          <td>${escapeHtml(b.borrower_name || "")}</td>
          <td>${escapeHtml(b.room_code || "")}</td>
          <td>
            <div class="booking-time-main">${escapeHtml(b.booking_date)} ${escapeHtml((b.start_time || "").slice(0, 5))}-${escapeHtml((b.end_time || "").slice(0, 5))}</div>
            ${handoverHtml}
          </td>
          <td class="items-cell">${itemsMarkup}</td>
          <td class="purpose-cell">${escapeHtml(b.purpose || "")}</td>
          <td>${statusCellHtml}</td>
          <td>${actions}</td>
        </tr>`;
    })
    .join("");
}

async function loadBookings() {
  const res = await apiFetch(BOOKING_API);
  allBookingsCache = Array.isArray(res) ? res : res.data || res.bookings || [];
  renderBookingsTable();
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
      setMsg(t ? `已完成領用登記（借出時間：${t}）。` : "已完成領用登記！");
    } else if (kind === "handover" && action === "return") {
      const t = formatDateTimeFull(getBookingReturnedAt(updated));
      setMsg(t ? `已完成歸還登記（歸還時間：${t}）。` : "已完成歸還登記！");
    } else {
      setMsg("操作成功！");
    }
    await loadBookings();
    await loadWeeklySchedule();
    await refreshEquipmentAvailability();
  } catch (err) {
    setMsg(`操作失敗：${err.message}`, true);
  }
}

async function refreshRoomAvailability() {
  const roomSelect = document.getElementById("room");
  const bdate = document.getElementById("bdate")?.value;
  const stime = document.getElementById("stime")?.value;
  const etime = document.getElementById("etime")?.value;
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
      start_time: `${stime}:00`,
      end_time: `${etime}:00`,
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
      option.disabled = isOccupied;
      option.textContent = isOccupied
        ? `${baseLabel} (已預約／有課)`
        : baseLabel;
      if (isOccupied && option.selected) {
        selectedBecameOccupied = true;
      }
    });

    if (selectedBecameOccupied) {
      roomSelect.value = "";
      setMsg("原選取的教室於此時段已有預約或課程，請改選其他空堂教室。", true);
      loadWeeklySchedule();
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

  document.getElementById("loginForm").addEventListener("submit", handleLogin);
  document.getElementById("logoutBtn").addEventListener("click", handleLogout);
  document.getElementById("bookingForm").addEventListener("submit", handleBookingSubmit);
  document.getElementById("purposeSelect")?.addEventListener("change", syncCustomPurposeField);
  document.getElementById("room").addEventListener("change", loadWeeklySchedule);
  document.getElementById("bdate").addEventListener("change", () => {
    loadWeeklySchedule();
    refreshRoomAvailability();
    refreshEquipmentAvailability();
  });
  document.getElementById("stime").addEventListener("change", () => {
    refreshRoomAvailability();
    refreshEquipmentAvailability();
  });
  document.getElementById("etime").addEventListener("change", () => {
    refreshRoomAvailability();
    refreshEquipmentAvailability();
  });
  document.getElementById("booking-code-search")?.addEventListener("input", renderBookingsTable);
  document.getElementById("booking-code-clear")?.addEventListener("click", () => {
    const input = document.getElementById("booking-code-search");
    if (input) input.value = "";
    renderBookingsTable();
  });

  if (currentUser) {
    initBookingData();
  }
});

window.addEventListener("message", (event) => {
  if (event.source !== window.parent || (location.protocol !== "file:" && event.origin !== location.origin)) return;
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
      document.getElementById("weekly-status").textContent = "登入並選擇教室後載入。";
      document.getElementById("weekly-status-range").textContent = "";
    }
  }
  applyPendingBookingAndUser();
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) applyPendingBookingAndUser();
});
window.addEventListener("focus", applyPendingBookingAndUser);