const API_ROOT = "http://127.0.0.1:8000/api";
const AUTH_API = `${API_ROOT}/auth`;
const BOOKING_API = `${API_ROOT}/bookings`;

let currentUser = null;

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
  el.style.color = isError ? "#b91c1c" : "#1d4ed8";
}

function renderAuthUI() {
  const infoEl = document.getElementById("userInfo");
  const logoutBtn = document.getElementById("logoutBtn");

  if (!currentUser) {
    infoEl.textContent = "尚未登入";
    logoutBtn.classList.add("hidden");
    return;
  }

  infoEl.textContent = `${currentUser.name || currentUser.username}（${currentUser.role || "user"}）`;
  logoutBtn.classList.remove("hidden");
}

function buildHeaders(extra = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...extra,
  };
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
    document.getElementById("loginPassword").value = "";
    renderAuthUI();
    setMsg(`歡迎回來，${currentUser.name || currentUser.username}！`);
    await initBookingData();
  } catch (err) {
    setMsg(`登入失敗：${err.message}`, true);
  }
}

function handleLogout() {
  currentUser = null;
  localStorage.removeItem("currentUser");
  document.getElementById("tb").innerHTML = "";
  renderAuthUI();
  setMsg("已登出。");
}

async function initBookingData() {
  try {
    const [cs, eqs] = await Promise.all([
      apiFetch(`${BOOKING_API}/classrooms`),
      apiFetch(`${BOOKING_API}/equipment`),
    ]);

    const roomList = Array.isArray(cs) ? cs : cs.data || [];
    const eqList = Array.isArray(eqs) ? eqs : eqs.data || [];

    document.getElementById("room").innerHTML = roomList
      .map((c) => `<option value="${c.id}">${c.room_code} ${c.name}</option>`)
      .join("");

    document.getElementById("items").innerHTML = eqList
      .map(
        (eq) => `
        <div class="item-row">
          <label>
            <input type="checkbox" class="item-check" value="${eq.id}" />
            ${eq.name}（庫存 ${eq.total_stock ?? ""}）
          </label>
          <span>數量：<input type="number" class="item-qty" data-id="${eq.id}" value="1" min="1" /></span>
        </div>`
      )
      .join("");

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
    purpose: document.getElementById("purpose").value.trim(),
    items,
  };

  try {
    await apiFetch(BOOKING_API, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    document.getElementById("purpose").value = "";
    setMsg("已送出預約！");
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
          actions = `<button type="button" onclick="handleAction(${b.id}, 'review', 'approve')">通過</button><button type="button" class="btn-secondary" onclick="handleAction(${b.id}, 'review', 'reject')">退件</button>`;
        } else if (b.status === "approved") {
          actions = `<button type="button" onclick="handleAction(${b.id}, 'handover', 'checkout')">領用</button>`;
        } else if (b.status === "checked_out") {
          actions = `<button type="button" onclick="handleAction(${b.id}, 'handover', 'return')">歸還</button>`;
        }
      }

      const itemsText = (b.items || [])
        .map((i) => `${i.item_name}x${i.quantity}`)
        .join(", ") || "-";

      return `
        <tr>
          <td>#${b.id}</td>
          <td>${b.borrower_name || ""}</td>
          <td>${b.room_code || ""}</td>
          <td>${b.booking_date} ${(b.start_time || "").slice(0, 5)}-${(b.end_time || "").slice(0, 5)}</td>
          <td>${itemsText}</td>
          <td>${b.purpose || ""}</td>
          <td>${b.status}</td>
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

  document.getElementById("loginForm").addEventListener("submit", handleLogin);
  document.getElementById("logoutBtn").addEventListener("click", handleLogout);
  document.getElementById("bookingForm").addEventListener("submit", handleBookingSubmit);

  if (currentUser) {
    initBookingData();
  }
});
