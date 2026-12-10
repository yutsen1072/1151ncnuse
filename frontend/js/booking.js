const API_ROOT = "http://127.0.0.1:8000/api";
const AUTH_API = `${API_ROOT}/auth`;
const BOOKING_API = `${API_ROOT}/bookings`;

let currentUser = null;
let pendingRoomCode = "";

function loadStoredUser() {
  try {
    const raw = localStorage.getItem("currentUser");
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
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
    return;
  }

  infoEl.textContent = `${currentUser.name || currentUser.username}（${currentUser.role || "user"}）`;
  logoutBtn.classList.remove("hidden");
  if (submitBtn) submitBtn.disabled = false;
}

function buildHeaders(extra = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...extra,
  };
  const token = localStorage.getItem("authToken") || localStorage.getItem("token");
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

function selectRoomByCode(roomCode) {
  const roomSelect = document.getElementById("room");
  const option = Array.from(roomSelect.options).find((item) => item.dataset.roomCode === roomCode);
  if (!option) {
    pendingRoomCode = roomCode;
    setMsg(`教室「${roomCode}」目前不在可預約清單中，請確認教室資料已同步。`, true);
    return;
  }
  roomSelect.value = option.value;
  pendingRoomCode = "";
  setMsg(`已為您選擇 ${roomCode}。`);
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
    if (pendingRoomCode) selectRoomByCode(pendingRoomCode);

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

    if (!document.getElementById("bdate").value) {
      document.getElementById("bdate").value = new Date().toISOString().slice(0, 10);
    }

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
          actions = `<div class="action-group"><button type="button" onclick="handleAction(${b.id}, 'handover', 'checkout')">領用</button></div>`;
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
  try {
    await apiFetch(`${BOOKING_API}/${id}/${kind}`, {
      method: "PATCH",
      body: JSON.stringify({ action }),
    });
    setMsg("操作成功！");
    await loadBookings();
  } catch (err) {
    setMsg(`操作失敗：${err.message}`, true);
  }
}

window.addEventListener("DOMContentLoaded", () => {
  currentUser = loadStoredUser();
  renderAuthUI();
  syncCustomPurposeField();

  document.getElementById("loginForm").addEventListener("submit", handleLogin);
  document.getElementById("logoutBtn").addEventListener("click", handleLogout);
  document.getElementById("bookingForm").addEventListener("submit", handleBookingSubmit);
  document.getElementById("purposeSelect")?.addEventListener("change", syncCustomPurposeField);

  if (currentUser) {
    initBookingData();
  }
});

window.addEventListener("message", (event) => {
  if (event.source !== window.parent || (location.protocol !== "file:" && event.origin !== location.origin)) return;
  if (event.data?.type === "ncnu:select-booking-room" && typeof event.data.roomCode === "string") {
    pendingRoomCode = event.data.roomCode.trim();
    if (document.getElementById("room").options.length) selectRoomByCode(pendingRoomCode);
  }
});

window.addEventListener("storage", (event) => {
  if (event.key !== "currentUser") return;
  currentUser = loadStoredUser();
  renderAuthUI();
  if (currentUser) {
    initBookingData();
  } else {
    document.getElementById("tb").replaceChildren();
    setMsg("登入後即可查看借用紀錄。", true);
  }
});