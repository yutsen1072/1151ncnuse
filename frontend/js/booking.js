const API_ROOT = "http://127.0.0.1:8000/api";
const AUTH_API = `${API_ROOT}/auth`;
const BOOKING_API = `${API_ROOT}/bookings`;
const PENDING_BOOKING_KEY = "pending_booking_room";

let currentUser = null;
let currentToken = null;
let pendingRoomSelection = null;
let weeklyRequestSequence = 0;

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
    renderBorrowerInfo(null);
    return;
  }

  infoEl.textContent = `${currentUser.name || currentUser.username}（${currentUser.role || "user"}）`;
  logoutBtn.classList.remove("hidden");
  if (submitBtn) submitBtn.disabled = false;
  renderBorrowerInfo(currentUser);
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
  const map = {
    pending: "待審核",
    approved: "已核准",
    checked_out: "已領用",
    returned: "已歸還",
    rejected: "已退件",
    cancelled: "已取消",
  };
  const label = map[status] || status || "-";
  const cls = map[status] ? `status-${status}` : "status-returned";
  return `<span class="status-badge ${cls}">${label}</span>`;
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

  if (!currentUser || !roomSelect.value) {
    range.textContent = "";
    status.textContent = "登入並選擇教室後載入。";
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

async function initBookingData() {
  try {
    const [cs, eqs, crs] = await Promise.all([
      apiFetch(`${BOOKING_API}/classrooms`),
      apiFetch(`${BOOKING_API}/equipment`),
      apiFetch(`${BOOKING_API}/courses`).catch(() => []),
    ]);

    const roomList = Array.isArray(cs) ? cs : cs.data || [];
    const eqList = Array.isArray(eqs) ? eqs : eqs.data || [];
    const courseList = Array.isArray(crs) ? crs : crs.data || crs.courses || [];

    const roomSelect = document.getElementById("room");
    roomSelect.replaceChildren();
    roomList.forEach((classroom) => {
      const option = document.createElement("option");
      option.value = String(classroom.id);
      option.dataset.roomCode = String(classroom.room_code || "");
      option.textContent = `${classroom.room_code || ""} ${classroom.name || ""}`.trim();
      roomSelect.appendChild(option);
    });
    if (!document.getElementById("bdate").value) {
      document.getElementById("bdate").value = new Date().toISOString().slice(0, 10);
    }
    applyPendingBookingAndUser();

    document.getElementById("items").innerHTML = eqList
      .map(
        (eq) => `
        <div class="item-row">
          <label>
            <input type="checkbox" class="item-check" value="${eq.id}" />
            ${eq.name}（庫存 ${eq.total_stock ?? ""}）
          </label>
          <span class="item-qty-wrap">數量：<input type="number" class="item-qty" data-id="${eq.id}" value="1" min="1" /></span>
        </div>`
      )
      .join("");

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

  const purpose = getSelectedPurpose();
  if (purpose.length < 2) {
    setMsg("請選擇課程或輸入至少 2 個字的借用事由。", true);
    return;
  }

  const items = [];
  document.querySelectorAll(".item-check:checked").forEach((chk) => {
    const qtyInput = document.querySelector(`.item-qty[data-id="${chk.value}"]`);
    items.push({
      item_id: Number(chk.value),
      quantity: Number(qtyInput?.value) || 1,
    });
  });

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

    setMsg("已送出預約！");
    alert(`預約成功！單號：#${created.id}`);
    await loadBookings();
    await loadWeeklySchedule();
  } catch (err) {
    setMsg(`預約失敗：${err.message}`, true);
  }
}

async function loadBookings() {
  const res = await apiFetch(BOOKING_API);
  const list = Array.isArray(res) ? res : res.data || res.bookings || [];
  const isAdmin = currentUser?.role === "admin";

  document.getElementById("tb").innerHTML = list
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
          .map((i) => `<span class="item-unit">${i.item_name}x${i.quantity}</span>`)
          .join(", ") || "-";

      return `
        <tr>
          <td>#${b.id}</td>
          <td>${b.borrower_name || ""}</td>
          <td>${b.room_code || ""}</td>
          <td>${b.booking_date} ${(b.start_time || "").slice(0, 5)}-${(b.end_time || "").slice(0, 5)}</td>
          <td class="items-cell">${itemsMarkup}</td>
          <td class="purpose-cell">${b.purpose || ""}</td>
          <td>${formatStatusBadge(b.status)}</td>
          <td>${actions}</td>
        </tr>`;
    })
    .join("");
}

async function handleAction(id, kind, action) {
  const payload = { action };
  if (kind === "review" && ["reject", "cancel"].includes(action)) {
    const label = action === "reject" ? "退件原因" : "取消原因";
    const reason = window.prompt(`請輸入${label}（必填）`);
    if (reason === null) return;
    if (!reason.trim()) {
      setMsg(`${label}不可空白。`, true);
      return;
    }
    payload.admin_comment = reason.trim();
  }

  try {
    await apiFetch(`${BOOKING_API}/${id}/${kind}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    setMsg("操作成功！");
    await loadBookings();
    await loadWeeklySchedule();
  } catch (err) {
    setMsg(`操作失敗：${err.message}`, true);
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
  document.getElementById("bdate").addEventListener("change", loadWeeklySchedule);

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