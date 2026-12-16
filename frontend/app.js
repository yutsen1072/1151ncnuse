const API_BASE = window.location.protocol === "file:" ? "http://127.0.0.1:8000/api/auth" : "/api/auth";
let sessionAuthToken = null;

function normalizeTokenValue(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "null" || trimmed === "undefined") return null;
  return trimmed;
}

function readAuthToken() {
  if (sessionAuthToken) return sessionAuthToken;
  try {
    const stored =
      normalizeTokenValue(localStorage.getItem("authToken")) ||
      normalizeTokenValue(localStorage.getItem("token"));
    if (stored) sessionAuthToken = stored;
    return stored;
  } catch (error) {
    return sessionAuthToken;
  }
}

function saveAuthToken(token) {
  const clean = normalizeTokenValue(token);
  sessionAuthToken = clean;
  try {
    if (clean) {
      localStorage.setItem("authToken", clean);
      localStorage.setItem("token", clean);
    } else {
      localStorage.removeItem("authToken");
      localStorage.removeItem("token");
    }
  } catch (storageError) {
    console.warn("本機憑證儲存不可用，改用記憶體憑證", storageError);
  }
}

function clearAuthTokens() {
  sessionAuthToken = null;
  try {
    localStorage.removeItem("authToken");
    localStorage.removeItem("token");
  } catch (_) {}
}

function switchTab(mode) {
  const loginForm = document.getElementById("login-form");
  const regForm = document.getElementById("register-form");
  const tabLogin = document.getElementById("tab-login");
  const tabReg = document.getElementById("tab-register");
  const authSubtitle = document.getElementById("auth-subtitle");
  clearMessage();

  if (mode === "login") {
    loginForm.classList.remove("hidden");
    regForm.classList.add("hidden");
    tabLogin.classList.add("active");
    tabReg.classList.remove("active");
    if (authSubtitle) authSubtitle.textContent = "帳號登入";
  } else {
    loginForm.classList.add("hidden");
    regForm.classList.remove("hidden");
    tabLogin.classList.remove("active");
    tabReg.classList.add("active");
    if (authSubtitle) authSubtitle.textContent = "新帳號註冊";
  }
}

function showMessage(text, isSuccess) {
  const msgBox = document.getElementById("message");
  if (!msgBox) return;
  msgBox.style.display = "";
  msgBox.replaceChildren();
  const msgText = document.createElement("div");
  msgText.textContent = text;
  msgBox.appendChild(msgText);

  if (!isSuccess && String(text || "").includes("已退回")) {
    const shortcutBtn = document.createElement("button");
    shortcutBtn.type = "button";
    shortcutBtn.className = "msg-shortcut-btn";
    shortcutBtn.textContent = "前往重新註冊 →";
    shortcutBtn.addEventListener("click", () => {
      const loginUsername = document.getElementById("login-username")?.value.trim() || "";
      switchTab("register");
      const regUsername = document.getElementById("reg-username");
      if (regUsername && loginUsername && !regUsername.value) {
        regUsername.value = loginUsername;
      }
    });
    msgBox.appendChild(shortcutBtn);
  }

  msgBox.className = isSuccess ? "msg-ok" : "msg-err";
  msgBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function clearMessage() {
  const msgBox = document.getElementById("message");
  msgBox.style.display = "none";
  msgBox.className = "";
}

function refreshCaptcha() {
  const randomBytes = new Uint32Array(1);
  crypto.getRandomValues(randomBytes);
  document.getElementById("captcha-code").textContent = String(randomBytes[0] % 10000).padStart(4, "0");
  document.getElementById("login-captcha").value = "";
}

document.getElementById("captcha-refresh").addEventListener("click", refreshCaptcha);
refreshCaptcha();

const regEmailInput = document.getElementById("reg-email");
const regEmailHint = document.getElementById("reg-email-hint");
const regPasswordInput = document.getElementById("reg-password");
const regPasswordConfirmInput = document.getElementById("reg-password-confirm");
const regPasswordHint = document.getElementById("reg-password-hint");
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateRegisterEmail(forceShow = false) {
  if (!regEmailInput || !regEmailHint) return true;
  const email = regEmailInput.value.trim();

  if (!email && !forceShow) {
    regEmailHint.textContent = "";
    regEmailHint.hidden = true;
    return true;
  }

  if (!email || !EMAIL_PATTERN.test(email)) {
    regEmailHint.textContent = "請輸入包含 @ 的有效電子信箱格式";
    regEmailHint.hidden = false;
    return false;
  }

  regEmailHint.textContent = "";
  regEmailHint.hidden = true;
  return true;
}

function validateRegisterPasswordMatch(forceShow = false) {
  if (!regPasswordInput || !regPasswordConfirmInput || !regPasswordHint) return true;
  const password = regPasswordInput.value;
  const confirmPassword = regPasswordConfirmInput.value;

  if (!confirmPassword && !forceShow) {
    regPasswordHint.textContent = "";
    regPasswordHint.hidden = true;
    return true;
  }

  if (!confirmPassword || password !== confirmPassword) {
    regPasswordHint.textContent = "兩次輸入的密碼不一致，請重新確認";
    regPasswordHint.hidden = false;
    return false;
  }

  regPasswordHint.textContent = "";
  regPasswordHint.hidden = true;
  return true;
}

regEmailInput?.addEventListener("input", () => validateRegisterEmail(false));
regEmailInput?.addEventListener("blur", () => validateRegisterEmail(false));
regPasswordInput?.addEventListener("input", () => validateRegisterPasswordMatch(false));
regPasswordConfirmInput?.addEventListener("input", () => validateRegisterPasswordMatch(false));
regPasswordConfirmInput?.addEventListener("blur", () => validateRegisterPasswordMatch(false));

// 處理註冊送出
document.getElementById("register-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!validateRegisterEmail(true)) {
    showMessage("請輸入包含 @ 的有效電子信箱格式", false);
    regEmailInput?.focus();
    return;
  }
  if (!validateRegisterPasswordMatch(true)) {
    showMessage("兩次輸入的密碼不一致，請重新確認", false);
    regPasswordConfirmInput?.focus();
    return;
  }

  const submitBtn = e.target.querySelector('button[type="submit"]');
  const originalLabel = submitBtn ? submitBtn.textContent : "";
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "送出中...";
  }

  const payload = {
    username: document.getElementById("reg-username").value.trim(),
    name: document.getElementById("reg-name").value.trim(),
    email: regEmailInput.value.trim().toLowerCase(),
    password: regPasswordInput.value,
    role: document.getElementById("reg-role").value,
  };

  try {
    const res = await fetch(`${API_BASE}/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (!res.ok) {
      showMessage(data.detail || "註冊失敗", false);
      return;
    }
    showMessage(`${data.message}（使用者編號：${data.user_id}）`, true);
    e.target.reset();
    validateRegisterEmail(false);
    validateRegisterPasswordMatch(false);
  } catch (err) {
    showMessage("無法連線至後端伺服器，請確認 FastAPI 是否已啟動", false);
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
    }
  }
});

// 處理登入送出
document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const captchaInput = document.getElementById("login-captcha");
  const captchaCode = document.getElementById("captcha-code").textContent;
  if (captchaInput.value !== captchaCode) {
    showMessage("數字驗證碼錯誤，請重新輸入", false);
    refreshCaptcha();
    return;
  }

  const submitBtn = e.target.querySelector('button[type="submit"]');
  const originalLabel = submitBtn ? submitBtn.textContent : "";
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "登入中...";
  }

  const payload = {
    username: document.getElementById("login-username").value.trim(),
    password: document.getElementById("login-password").value,
  };
  refreshCaptcha();

  try {
    const res = await fetch(`${API_BASE}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (!res.ok) {
      showMessage(data.detail || "登入失敗", false);
      return;
    }
    const token = normalizeTokenValue(data.access_token || data.token);
    try {
      localStorage.setItem("currentUser", JSON.stringify(data.user));
    } catch (storageError) {
      console.warn("本機儲存不可用，使用目前頁面的登入狀態", storageError);
    }
    saveAuthToken(token);
    showMessage(`歡迎回來，${data.user.name}（身分：${data.user.role}）！`, true);
    window.dispatchEvent(new CustomEvent("auth-state-changed", { detail: { user: data.user, token } }));
    if (data.user?.role === "admin") {
      checkPendingRegistrationModal({ isInitialLogin: true });
      startAdminPendingPolling();
    }
  } catch (err) {
    showMessage("無法連線至後端伺服器，請確認 FastAPI 是否已啟動", false);
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
    }
  }
});

function getStoredUser() {
  try {
    const user = JSON.parse(localStorage.getItem("currentUser"));
    return user && typeof user === "object" ? user : null;
  } catch (error) {
    console.error("無法讀取登入使用者資料", error);
    return null;
  }
}

function getAdminHeaders() {
  const headers = { "Content-Type": "application/json" };
  const token = readAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

class AuthExpiredError extends Error {
  constructor(message = "登入憑證無效或已過期，請重新登入。") {
    super(message);
    this.name = "AuthExpiredError";
    this.status = 401;
  }
}

function showReauthPrompt(messageEl, detailText = "登入憑證無效或已過期，請重新登入以載入帳號資料。") {
  if (!messageEl) return;
  messageEl.replaceChildren();
  messageEl.className = "admin-message error";

  const textSpan = document.createElement("span");
  textSpan.textContent = `${detailText} `;

  const reauthBtn = document.createElement("button");
  reauthBtn.type = "button";
  reauthBtn.className = "button-primary";
  reauthBtn.style.marginLeft = "8px";
  reauthBtn.style.minHeight = "30px";
  reauthBtn.style.padding = "4px 12px";
  reauthBtn.style.fontSize = "12px";
  reauthBtn.textContent = "重新登入";
  reauthBtn.addEventListener("click", () => {
    document.getElementById("open-auth")?.click();
  });

  messageEl.append(textSpan, reauthBtn);
}

function handleAdminAuthExpired(detailText) {
  stopAdminPendingPolling();
  clearAuthTokens();
  const msg = detailText || "登入憑證無效或已過期，請重新登入以繼續操作。";
  showReauthPrompt(document.getElementById("admin-message"), msg);
  showReauthPrompt(document.getElementById("account-manage-message"), msg);
}

function showAdminMessage(text, isSuccess) {
  const message = document.getElementById("admin-message");
  if (!message) return;
  message.textContent = text;
  message.className = text ? `admin-message ${isSuccess ? "success" : "error"}` : "admin-message";
}

function addAdminCell(row, value) {
  const cell = document.createElement("td");
  cell.textContent = value || "-";
  row.appendChild(cell);
  return cell;
}

function showPendingUsers(users) {
  const tableBody = document.getElementById("pending-users");
  const pendingCount = document.getElementById("pending-user-count");
  tableBody.replaceChildren();
  pendingCount.textContent = users.length > 99 ? "99+" : String(users.length);
  pendingCount.hidden = users.length === 0;

  if (!users.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 7;
    cell.className = "empty-row";
    cell.textContent = "目前沒有待審核帳號。";
    row.appendChild(cell);
    tableBody.appendChild(row);
    return;
  }

  const roleLabels = { student: "學生", teacher: "老師", admin: "管理員" };
  const statusLabels = {
    pending: "待審核",
    active: "已啟用",
    suspended: "已停用／凍結",
    rejected: "已退件",
  };
  users.forEach((user) => {
    const row = document.createElement("tr");
    addAdminCell(row, user.username);
    addAdminCell(row, user.name);
    addAdminCell(row, user.email);
    addAdminCell(row, roleLabels[user.role] || user.role);
    const createdAtText = user.created_at
      ? (window.NcnuTimeFormat?.formatDateTimeFull(user.created_at) || new Date(user.created_at).toLocaleString("zh-TW"))
      : "-";
    addAdminCell(row, createdAtText);
    const statusCell = document.createElement("td");
    const statusBadge = document.createElement("span");
    statusBadge.className = `admin-status admin-status-${user.status}`;
    statusBadge.textContent = statusLabels[user.status] || user.status || "-";
    statusCell.appendChild(statusBadge);
    row.appendChild(statusCell);

    const actionCell = document.createElement("td");
    actionCell.style.display = "flex";
    actionCell.style.gap = "6px";
    const approveButton = document.createElement("button");
    approveButton.type = "button";
    approveButton.className = "button-primary";
    approveButton.textContent = "核准";
    approveButton.addEventListener("click", () => approveUser(user.id, approveButton));
    const rejectButton = document.createElement("button");
    rejectButton.type = "button";
    rejectButton.className = "admin-action-btn admin-action-btn-delete";
    rejectButton.textContent = "退回";
    rejectButton.addEventListener("click", () => rejectUser(user.id, rejectButton));
    actionCell.append(approveButton, rejectButton);
    row.appendChild(actionCell);
    tableBody.appendChild(row);
  });
}

let adminPendingPollTimer = null;
let adminPendingToastTimer = null;
let adminPendingToastHideTimer = null;
let seenPendingIds = new Set();
const ADMIN_PENDING_POLL_MS = 15000;
const ADMIN_PENDING_TOAST_MS = 5000;

function clearAdminPendingToastTimers() {
  if (adminPendingToastTimer) {
    clearTimeout(adminPendingToastTimer);
    adminPendingToastTimer = null;
  }
  if (adminPendingToastHideTimer) {
    clearTimeout(adminPendingToastHideTimer);
    adminPendingToastHideTimer = null;
  }
}

function scheduleAdminPendingToastHide() {
  if (adminPendingToastTimer) clearTimeout(adminPendingToastTimer);
  adminPendingToastTimer = setTimeout(() => {
    closeAdminPendingModal();
  }, ADMIN_PENDING_TOAST_MS);
}

function closeAdminPendingModal() {
  clearAdminPendingToastTimers();
  const toast = document.getElementById("admin-pending-toast");
  if (!toast) return;
  toast.classList.remove("is-visible");
  adminPendingToastHideTimer = setTimeout(() => {
    toast.hidden = true;
  }, 220);
}

function openAdminPendingModal(users, newCount = users.length) {
  const toast = document.getElementById("admin-pending-toast");
  const countBadge = document.getElementById("admin-pending-toast-count");
  const bodyEl = document.getElementById("admin-pending-toast-body");
  if (!toast || !countBadge || !bodyEl || !users.length) return;

  clearAdminPendingToastTimers();
  const roleLabels = { student: "學生", teacher: "老師", admin: "管理員" };
  countBadge.textContent = `共 ${users.length} 筆`;

  const latest = users
    .slice()
    .sort((a, b) => Number(b.id || 0) - Number(a.id || 0))[0];
  const applicantText = latest
    ? `${latest.name || latest.username || "-"} · ${latest.username || "-"}（${roleLabels[latest.role] || latest.role || "-"}）`
    : "";
  bodyEl.textContent = newCount < users.length
    ? `剛收到 ${newCount} 筆新申請，最新：${applicantText}`
    : `最新申請：${applicantText}`;

  toast.hidden = false;
  requestAnimationFrame(() => {
    toast.classList.add("is-visible");
  });
  scheduleAdminPendingToastHide();
}

function stopAdminPendingPolling() {
  if (adminPendingPollTimer) {
    clearInterval(adminPendingPollTimer);
    adminPendingPollTimer = null;
  }
  seenPendingIds.clear();
  closeAdminPendingModal();
  window.dispatchEvent(new CustomEvent("admin-pending-users-updated", { detail: { users: [] } }));
}

function startAdminPendingPolling() {
  if (adminPendingPollTimer) return;
  adminPendingPollTimer = setInterval(() => {
    const user = getStoredUser();
    if (user?.role !== "admin") {
      stopAdminPendingPolling();
      return;
    }
    checkPendingRegistrationModal({ isInitialLogin: false });
  }, ADMIN_PENDING_POLL_MS);
}

async function fetchPendingUsersList() {
  if (!readAuthToken()) {
    throw new AuthExpiredError("尚未取得有效登入憑證或憑證已過期，請重新登入。");
  }
  const response = await fetch(`${API_BASE}/users?status=pending`, {
    headers: getAdminHeaders(),
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) {
    throw new AuthExpiredError(data.detail || "登入憑證無效或已過期，請重新登入。");
  }
  if (!response.ok) {
    throw new Error(data.detail || `讀取待審核帳號失敗 (${response.status})`);
  }
  if (!Array.isArray(data)) {
    throw new Error("待審核帳號 API 回傳格式非陣列");
  }
  return data.filter((u) => !u.status || u.status === "pending");
}

async function loadPendingUsers() {
  try {
    const users = await fetchPendingUsersList();
    showPendingUsers(users);
    window.dispatchEvent(new CustomEvent("admin-pending-users-updated", { detail: { users } }));
    seenPendingIds = new Set(users.map((u) => String(u.id)));
    return users;
  } catch (error) {
    if (error instanceof AuthExpiredError || error?.status === 401) {
      handleAdminAuthExpired(error.message);
      return [];
    }
    throw error;
  }
}

async function checkPendingRegistrationModal({ isInitialLogin = false } = {}) {
  const activeUser = getStoredUser();
  if (activeUser?.role !== "admin") {
    stopAdminPendingPolling();
    return;
  }

  try {
    const users = await fetchPendingUsersList();
    showPendingUsers(users);
    window.dispatchEvent(new CustomEvent("admin-pending-users-updated", { detail: { users } }));

    const currentIds = new Set(users.map((u) => String(u.id)));
    if (isInitialLogin) {
      seenPendingIds = currentIds;
      if (users.length > 0) {
        openAdminPendingModal(users, users.length);
      }
      return;
    }

    const newlyAdded = users.filter((u) => !seenPendingIds.has(String(u.id)));
    seenPendingIds = currentIds;
    if (newlyAdded.length > 0) {
      openAdminPendingModal(users, newlyAdded.length);
    }
  } catch (error) {
    if (error instanceof AuthExpiredError || error?.status === 401) {
      handleAdminAuthExpired(error.message);
      return;
    }
    console.warn("檢查待審核帳號通知失敗:", error);
  }
}

async function rejectUser(userId, button) {
  const confirmed = await window.showConfirmModal({
    title: "確認退回帳號申請",
    message: "確定要退回此帳號申請嗎？退回後該使用者可重新註冊。",
    confirmText: "確認退回",
    cancelText: "取消",
    variant: "danger",
    badgeText: "!",
  });
  if (!confirmed) return;
  button.disabled = true;
  try {
    const response = await fetch(`${API_BASE}/users/${encodeURIComponent(userId)}/reject`, {
      method: "PATCH",
      headers: getAdminHeaders(),
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      handleAdminAuthExpired(data.detail || "登入憑證無效或已過期，請重新登入。");
      return;
    }
    if (!response.ok) {
      throw new Error(data.detail || `退回失敗 (${response.status})`);
    }
    showAdminMessage(data.message || "已退回帳號申請。", true);
    await Promise.all([loadPendingUsers(), loadAllUsers()]);
  } catch (error) {
    showAdminMessage(error.message || "退回帳號失敗，請稍後再試。", false);
  } finally {
    button.disabled = false;
  }
}

async function approveUser(userId, button) {
  const confirmed = await window.showConfirmModal({
    title: "確認核准帳號",
    message: "確定要核准並啟用此帳號嗎？",
    confirmText: "確認核准",
    cancelText: "取消",
  });
  if (!confirmed) return;
  button.disabled = true;
  try {
    const response = await fetch(`${API_BASE}/users/${encodeURIComponent(userId)}/approve`, {
      method: "PATCH",
      headers: getAdminHeaders(),
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      handleAdminAuthExpired(data.detail || "登入憑證無效或已過期，請重新登入。");
      return;
    }
    if (!response.ok) {
      throw new Error(data.detail || `核准失敗 (${response.status})`);
    }
    showAdminMessage(data.message || "帳號已核准。", true);
    await Promise.all([loadPendingUsers(), loadAllUsers()]);
  } catch (error) {
    showAdminMessage(error.message || "核准帳號失敗，請稍後再試。", false);
  } finally {
    button.disabled = false;
  }
}

async function refreshAdminPanel(user) {
  const isAdmin = user?.role === "admin";
  if (!isAdmin) {
    stopAdminPendingPolling();
    return;
  }

  showAdminMessage("", true);
  showAccountManageMessage("", true);

  try {
    await Promise.all([loadPendingUsers(), loadAllUsers()]);
    startAdminPendingPolling();
  } catch (error) {
    if (error instanceof AuthExpiredError || error?.status === 401) {
      handleAdminAuthExpired(error.message);
      return;
    }
    console.warn("載入待審核帳號失敗:", error);
    showAdminMessage(error.message || "無法載入待審核帳號。", false);
  }
}

function navigateToAccountReview() {
  closeAdminPendingModal();
  document.getElementById("other-tab")?.click();
  if (typeof switchOtherTab === "function") {
    switchOtherTab("account-review");
  }
}

const adminPendingToastEl = document.getElementById("admin-pending-toast");
adminPendingToastEl?.addEventListener("mouseenter", () => {
  if (adminPendingToastTimer) {
    clearTimeout(adminPendingToastTimer);
    adminPendingToastTimer = null;
  }
});
adminPendingToastEl?.addEventListener("mouseleave", () => {
  if (!adminPendingToastEl.hidden && adminPendingToastEl.classList.contains("is-visible")) {
    scheduleAdminPendingToastHide();
  }
});

document.getElementById("admin-pending-close")?.addEventListener("click", closeAdminPendingModal);
document.getElementById("admin-pending-later")?.addEventListener("click", closeAdminPendingModal);
document.getElementById("admin-pending-goto")?.addEventListener("click", navigateToAccountReview);
window.addEventListener("open-account-review-panel", navigateToAccountReview);

window.addEventListener("auth-state-changed", (event) => {
  if (!event.detail) {
    clearAuthTokens();
    stopAdminPendingPolling();
    return;
  }
  if (typeof event.detail?.token === "string") {
    saveAuthToken(event.detail.token);
  }
  const nextUser = event.detail?.user || event.detail || getStoredUser();
  Promise.resolve().then(() => refreshAdminPanel(nextUser));
});

window.addEventListener("DOMContentLoaded", () => {
  const stored = getStoredUser();
  if (stored?.role === "admin") {
    checkPendingRegistrationModal({ isInitialLogin: true });
    startAdminPendingPolling();
  }
});

// 登入彈窗一鍵帶入測試帳號（Demo 快速切換）
const DEMO_ACCOUNTS = {
  student: { username: "demo_student", password: "DemoUser123!" },
  teacher: { username: "demo_teacher", password: "DemoUser123!" },
  admin: { username: "demo_admin", password: "DemoUser123!" },
};

document.querySelectorAll(".demo-pill-btn[data-demo-role]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const account = DEMO_ACCOUNTS[btn.dataset.demoRole];
    if (!account) return;
    document.getElementById("login-username").value = account.username;
    document.getElementById("login-password").value = account.password;
    clearMessage();
    document.getElementById("login-captcha").focus();
  });
});

// 個人中心：共用修改密碼邏輯
function bindChangePasswordForm({ formId, oldId, newId, confirmId, btnId, msgId }) {
  const form = document.getElementById(formId);
  if (!form) return;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const oldPassword = document.getElementById(oldId).value;
    const newPassword = document.getElementById(newId).value;
    const confirmPassword = document.getElementById(confirmId).value;
    const msgEl = document.getElementById(msgId);
    const submitBtn = document.getElementById(btnId);

    const setPasswordMsg = (text, ok) => {
      msgEl.textContent = text;
      msgEl.className = `user-password-msg ${ok ? "success" : "error"}`;
    };

    if (!oldPassword || !newPassword || !confirmPassword) {
      setPasswordMsg("請填寫所有密碼欄位。", false);
      return;
    }
    if (newPassword.length < 8) {
      setPasswordMsg("新密碼長度至少需 8 個字元。", false);
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMsg("兩次輸入的新密碼不一致。", false);
      return;
    }

    const confirmed = await window.showConfirmModal({
      title: "確認修改密碼",
      message: "確定要儲存此次密碼修改嗎？",
      confirmText: "確認修改",
      cancelText: "取消",
    });
    if (!confirmed) return;

    const originalLabel = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = "更新中...";
    try {
      const res = await fetch(`${API_BASE}/change-password`, {
        method: "POST",
        headers: getAdminHeaders(),
        body: JSON.stringify({
          old_password: oldPassword,
          new_password: newPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPasswordMsg(data.detail || "更新密碼失敗", false);
        return;
      }

      if (data.access_token) {
        saveAuthToken(data.access_token);
        window.dispatchEvent(
          new CustomEvent("auth-state-changed", {
            detail: { user: getStoredUser(), token: data.access_token },
          })
        );
      }

      setPasswordMsg(data.message || "密碼已更新", true);
      form.reset();
    } catch (err) {
      setPasswordMsg("無法連線至後端伺服器，請稍後再試。", false);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
    }
  });
}

bindChangePasswordForm({
  formId: "change-password-form",
  oldId: "old-password",
  newId: "new-password",
  confirmId: "confirm-new-password",
  btnId: "change-password-btn",
  msgId: "change-password-msg",
});

bindChangePasswordForm({
  formId: "other-change-password-form",
  oldId: "other-old-password",
  newId: "other-new-password",
  confirmId: "other-confirm-password",
  btnId: "other-change-password-btn",
  msgId: "other-change-password-msg",
});

// 「其他」分頁：左側選單切換、帳號檢視、借用統計與報表匯出
let otherBookingsCache = [];

function getOtherBookingHeaders(user) {
  const headers = getAdminHeaders();
  if (user?.id != null) headers["X-Dev-User-Id"] = String(user.id);
  return headers;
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

function getFilteredOtherBookings() {
  const statusFilter = document.getElementById("other-report-status")?.value || "all";
  const keyword = (document.getElementById("other-report-keyword")?.value || "").trim().toLowerCase();
  return otherBookingsCache.filter((b) => {
    if (statusFilter !== "all" && b.status !== statusFilter) return false;
    if (keyword) {
      const hay = `${b.room_code || ""} ${b.purpose || ""} ${b.user_name || ""} ${b.username || ""}`.toLowerCase();
      if (!hay.includes(keyword)) return false;
    }
    return true;
  });
}

function switchOtherTab(target) {
  document.querySelectorAll(".other-nav-btn[data-other-tab]").forEach((b) => {
    const isActive = b.dataset.otherTab === target;
    b.classList.toggle("active", isActive);
    b.setAttribute("aria-selected", String(isActive));
  });
  document.querySelectorAll(".other-tab-pane").forEach((pane) => {
    pane.hidden = pane.id !== `other-tab-${target}`;
  });
  if (target === "account-manage") {
    loadAllUsers();
  } else if (target === "semester") {
    loadSemesterSettingsForm();
  }
}

function showSemesterSettingsMessage(text, isSuccess) {
  const el = document.getElementById("semester-settings-message");
  if (!el) return;
  el.textContent = text;
  el.className = text ? `admin-message ${isSuccess ? "success" : "error"}` : "admin-message";
}

function formatSlashDate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}/${m}/${d}`;
}

function parseFlexibleDate(rawValue) {
  const text = String(rawValue || "").trim();
  const match = text.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dateObj = new Date(year, month - 1, day);
  if (
    Number.isNaN(dateObj.valueOf()) ||
    dateObj.getFullYear() !== year ||
    dateObj.getMonth() !== month - 1 ||
    dateObj.getDate() !== day
  ) {
    return null;
  }
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return {
    date: dateObj,
    iso: `${year}-${mm}-${dd}`,
    slash: `${year}/${mm}/${dd}`,
  };
}

function renderSemesterWeeksList() {
  const listEl = document.getElementById("semester-weeks-list");
  const summaryEl = document.getElementById("semester-weeks-summary");
  if (!listEl) return;
  listEl.replaceChildren();

  const semesterName = document.getElementById("semester-name-input")?.value.trim() || "115-1 學期";
  const parsedStart = parseFlexibleDate(document.getElementById("semester-start-date-input")?.value);
  const totalWeeks = Number(document.getElementById("semester-total-weeks-input")?.value || 0);

  if (!parsedStart || !Number.isInteger(totalWeeks) || totalWeeks < 1 || totalWeeks > 30) {
    if (summaryEl) summaryEl.textContent = "請輸入有效的開學第一週起始日期（週日）與學期總週數（1～30 週）。";
    return;
  }

  const baseDate = parsedStart.date;
  const sy = baseDate.getFullYear();
  const sm = baseDate.getMonth() + 1;
  const sd = baseDate.getDate();

  const now = new Date();
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (summaryEl) {
    summaryEl.textContent = `${semesterName} · 共 ${totalWeeks} 週（自 ${formatSlashDate(baseDate)} 起）`;
  }

  for (let w = 1; w <= totalWeeks; w += 1) {
    const weekStart = new Date(sy, sm - 1, sd + (w - 1) * 7);
    const weekEnd = new Date(sy, sm - 1, sd + (w - 1) * 7 + 6);
    const isCurrent = todayMid >= weekStart.getTime() && todayMid <= weekEnd.getTime();

    const li = document.createElement("li");
    li.className = `semester-week-row${isCurrent ? " is-current-week" : ""}`;

    const left = document.createElement("span");
    left.className = "semester-week-num";
    left.textContent = `第 ${w} 週`;

    const right = document.createElement("span");
    right.style.display = "inline-flex";
    right.style.alignItems = "center";
    right.style.gap = "6px";

    const dates = document.createElement("span");
    dates.className = "semester-week-dates";
    dates.textContent = `${formatSlashDate(weekStart)} - ${formatSlashDate(weekEnd)}`;
    right.appendChild(dates);

    if (isCurrent) {
      const badge = document.createElement("span");
      badge.className = "semester-week-badge";
      badge.textContent = "本週";
      right.appendChild(badge);
    }

    li.append(left, right);
    listEl.appendChild(li);
  }
}

let savedSemesters = [];

function getCourseSemesterApiUrl(path = "") {
  const base = window.location.protocol === "file:" ? "http://127.0.0.1:8000/api" : "/api";
  return `${base}/courses/semester-settings${path}`;
}

function broadcastSemesterSetting(settingData) {
  if (!settingData) return;
  const savedSetting = {
    semester_name: settingData.semester_name,
    start_date: settingData.start_date,
    total_weeks: settingData.total_weeks,
    semesters: Array.isArray(settingData.semesters) ? settingData.semesters : savedSemesters,
    updated_at: Date.now(),
  };
  try {
    localStorage.setItem("ncnuSemesterSetting", JSON.stringify(savedSetting));
  } catch (_) {}
  const moduleFrame = document.getElementById("module-frame");
  if (moduleFrame?.contentWindow) {
    moduleFrame.contentWindow.postMessage(
      { type: "ncnu:semester-updated", setting: savedSetting },
      location.origin === "null" ? "*" : location.origin
    );
  }
}

function applySemesterDataToForm(data) {
  const nameEl = document.getElementById("semester-name-input");
  const dateEl = document.getElementById("semester-start-date-input");
  const nativeDateEl = document.getElementById("semester-start-date-native");
  const weeksEl = document.getElementById("semester-total-weeks-input");
  if (nameEl && data.semester_name) nameEl.value = data.semester_name;
  if (data.start_date) {
    const parsed = parseFlexibleDate(data.start_date);
    if (dateEl) dateEl.value = parsed ? parsed.slash : data.start_date;
    if (nativeDateEl && parsed) nativeDateEl.value = parsed.iso;
  }
  if (weeksEl && data.total_weeks != null) weeksEl.value = String(data.total_weeks);
  renderSemesterWeeksList();
}

function renderSavedSemestersList() {
  const listEl = document.getElementById("saved-semesters-list");
  if (!listEl) return;
  listEl.replaceChildren();

  if (!savedSemesters.length) {
    const empty = document.createElement("span");
    empty.className = "saved-semesters-empty";
    empty.textContent = "尚無已儲存的學期設定，請填寫下方表單新增。";
    listEl.appendChild(empty);
    return;
  }

  savedSemesters.forEach((sem) => {
    const group = document.createElement("div");
    group.className = `semester-pill-group${sem.is_active ? " is-active" : ""}`;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "semester-pill-btn";
    btn.textContent = sem.is_active ? `✓ ${sem.semester_name}` : sem.semester_name;
    btn.title = sem.is_active
      ? `目前啟用中（${sem.start_date} 起，共 ${sem.total_weeks} 週）`
      : `點擊切換至「${sem.semester_name}」（${sem.start_date} 起，共 ${sem.total_weeks} 週）`;
    btn.addEventListener("click", () => {
      if (sem.is_active) {
        applySemesterDataToForm(sem);
      } else {
        activateSemesterSetting(sem.id);
      }
    });
    group.appendChild(btn);

    if (!sem.is_active) {
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "semester-pill-delete";
      delBtn.textContent = "×";
      delBtn.setAttribute("aria-label", `刪除學期 ${sem.semester_name}`);
      delBtn.title = `刪除學期「${sem.semester_name}」`;
      delBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteSemesterSetting(sem);
      });
      group.appendChild(delBtn);
    }

    listEl.appendChild(group);
  });
}

async function activateSemesterSetting(semesterId) {
  try {
    const res = await fetch(getCourseSemesterApiUrl(`/${semesterId}/activate`), {
      method: "PATCH",
      headers: getAdminHeaders(),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      handleAdminAuthExpired(data.detail || "登入憑證無效或已過期，請重新登入。");
      return;
    }
    if (!res.ok) throw new Error(data.detail || "切換學期失敗");

    savedSemesters = Array.isArray(data.semesters) ? data.semesters : savedSemesters;
    applySemesterDataToForm(data);
    renderSavedSemestersList();
    broadcastSemesterSetting(data);
    showSemesterSettingsMessage(data.message || `已切換至「${data.semester_name}」`, true);
  } catch (err) {
    showSemesterSettingsMessage(err.message || "切換學期失敗。", false);
  }
}

async function deleteSemesterSetting(sem) {
  const confirmed = await window.showConfirmModal({
    title: "確認刪除學期設定",
    message: `確定要刪除「${sem.semester_name}」（${sem.start_date} 起，共 ${sem.total_weeks} 週）嗎？`,
    confirmText: "確認刪除",
    cancelText: "取消",
    variant: "danger",
    badgeText: "!",
  });
  if (!confirmed) return;

  try {
    const res = await fetch(getCourseSemesterApiUrl(`/${sem.id}`), {
      method: "DELETE",
      headers: getAdminHeaders(),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      handleAdminAuthExpired(data.detail || "登入憑證無效或已過期，請重新登入。");
      return;
    }
    if (!res.ok) throw new Error(data.detail || "刪除學期設定失敗");

    savedSemesters = Array.isArray(data.semesters) ? data.semesters : savedSemesters.filter((s) => s.id !== sem.id);
    renderSavedSemestersList();
    const activeSem = savedSemesters.find((s) => s.is_active) || savedSemesters[0];
    if (activeSem) broadcastSemesterSetting({ ...activeSem, semesters: savedSemesters });
    showSemesterSettingsMessage(data.message || `已刪除學期「${sem.semester_name}」`, true);
  } catch (err) {
    showSemesterSettingsMessage(err.message || "刪除學期設定失敗。", false);
  }
}

async function loadSemesterSettingsForm() {
  const activeUser = getStoredUser();
  if (activeUser?.role !== "admin") return;
  try {
    const res = await fetch(getCourseSemesterApiUrl(), { headers: getAdminHeaders() });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.detail || "無法讀取學期週次設定");
    savedSemesters = Array.isArray(data.semesters) ? data.semesters : [];
    applySemesterDataToForm(data);
    renderSavedSemestersList();
  } catch (err) {
    renderSavedSemestersList();
    renderSemesterWeeksList();
    showSemesterSettingsMessage(err.message || "無法讀取學期週次設定。", false);
  }
}

function alignSemesterDateToSunday(dateInput, { showErrorOnInvalid = false } = {}) {
  if (!dateInput) return null;
  const raw = String(dateInput.value || "").trim();
  if (!raw) return null;

  const parsed = parseFlexibleDate(raw);
  if (!parsed) {
    if (showErrorOnInvalid) {
      showSemesterSettingsMessage("請輸入正確的日期格式（例如 2027/02/21）", false);
    }
    return null;
  }

  const dt = new Date(parsed.date.getTime());
  const nativeDateEl = document.getElementById("semester-start-date-native");
  if (dt.getDay() !== 0) {
    dt.setDate(dt.getDate() - dt.getDay());
    const alignedIso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    const alignedSlash = `${dt.getFullYear()}/${String(dt.getMonth() + 1).padStart(2, "0")}/${String(dt.getDate()).padStart(2, "0")}`;
    dateInput.value = alignedSlash;
    if (nativeDateEl) nativeDateEl.value = alignedIso;
    showSemesterSettingsMessage(`已自動對齊該週週日：${alignedSlash}（每週區間為週日至週六）`, true);
    return alignedIso;
  }

  dateInput.value = parsed.slash;
  if (nativeDateEl) nativeDateEl.value = parsed.iso;
  return parsed.iso;
}

const semesterDateTextInput = document.getElementById("semester-start-date-input");
const semesterDateNativeInput = document.getElementById("semester-start-date-native");
const semesterDatePickerBtn = document.getElementById("semester-start-date-picker-btn");

semesterDateTextInput?.addEventListener("blur", (e) => {
  alignSemesterDateToSunday(e.target, { showErrorOnInvalid: true });
  renderSemesterWeeksList();
});

semesterDateTextInput?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    alignSemesterDateToSunday(e.target, { showErrorOnInvalid: true });
    renderSemesterWeeksList();
  }
});

semesterDatePickerBtn?.addEventListener("click", () => {
  if (!semesterDateNativeInput) return;
  const parsed = parseFlexibleDate(semesterDateTextInput?.value);
  if (parsed) semesterDateNativeInput.value = parsed.iso;
  if (typeof semesterDateNativeInput.showPicker === "function") {
    semesterDateNativeInput.showPicker();
  } else {
    semesterDateNativeInput.click();
  }
});

semesterDateNativeInput?.addEventListener("change", (e) => {
  if (semesterDateTextInput && e.target.value) {
    semesterDateTextInput.value = e.target.value;
    alignSemesterDateToSunday(semesterDateTextInput, { showErrorOnInvalid: true });
    renderSemesterWeeksList();
  }
});

["semester-name-input", "semester-start-date-input", "semester-total-weeks-input"].forEach((id) => {
  document.getElementById(id)?.addEventListener("input", renderSemesterWeeksList);
});

document.getElementById("semester-settings-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const semesterName = document.getElementById("semester-name-input")?.value.trim() || "";
  const rawStartDate = document.getElementById("semester-start-date-input")?.value || "";
  const totalWeeks = Number(document.getElementById("semester-total-weeks-input")?.value || 18);

  if (!semesterName) {
    showSemesterSettingsMessage("請輸入學期名稱。", false);
    return;
  }
  const parsedStart = parseFlexibleDate(rawStartDate);
  if (!parsedStart) {
    showSemesterSettingsMessage("請輸入正確的日期格式（例如 2027/02/21）", false);
    return;
  }
  const alignedStartIso = alignSemesterDateToSunday(document.getElementById("semester-start-date-input"), { showErrorOnInvalid: true });
  const startDate = alignedStartIso || parsedStart.iso;
  const parsedDate = new Date(`${startDate}T00:00:00`);
  if (Number.isNaN(parsedDate.valueOf()) || parsedDate.getDay() !== 0) {
    showSemesterSettingsMessage("開學第一週起始日期必須為星期日。", false);
    return;
  }
  if (!Number.isInteger(totalWeeks) || totalWeeks < 1 || totalWeeks > 30) {
    showSemesterSettingsMessage("學期總週數須為 1 至 30 之間的整數。", false);
    return;
  }

  const confirmed = await window.showConfirmModal({
    title: "確認儲存學期週次設定",
    message: `確定要將學期設定更新為「${semesterName}」（${startDate} 起，共 ${totalWeeks} 週）嗎？`,
    confirmText: "確認儲存",
    cancelText: "取消",
  });
  if (!confirmed) return;

  const btn = document.getElementById("save-semester-settings-btn");
  if (btn) btn.disabled = true;
  try {
    const courseApiUrl = `${window.location.protocol === "file:" ? "http://127.0.0.1:8000/api" : "/api"}/courses/semester-settings`;
    const res = await fetch(courseApiUrl, {
      method: "PUT",
      headers: getAdminHeaders(),
      body: JSON.stringify({
        semester_name: semesterName,
        start_date: startDate,
        total_weeks: totalWeeks,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      handleAdminAuthExpired(data.detail || "登入憑證無效或已過期，請重新登入。");
      return;
    }
    if (!res.ok) {
      throw new Error(data.detail || "儲存學期週次設定失敗");
    }
    savedSemesters = Array.isArray(data.semesters) ? data.semesters : savedSemesters;
    applySemesterDataToForm(data);
    renderSavedSemestersList();
    broadcastSemesterSetting(data);
    showSemesterSettingsMessage(data.message || "學期週次設定已儲存！", true);
  } catch (err) {
    showSemesterSettingsMessage(err.message || "儲存學期週次設定失敗。", false);
  } finally {
    if (btn) btn.disabled = false;
  }
});

let allUsersCache = [];

function showAccountManageMessage(text, isSuccess) {
  const message = document.getElementById("account-manage-message");
  if (!message) return;
  message.textContent = text;
  message.className = text ? `admin-message ${isSuccess ? "success" : "error"}` : "admin-message";
}

function renderAccountManageTable() {
  const tbody = document.getElementById("account-manage-tbody");
  if (!tbody) return;
  tbody.replaceChildren();

  const statusFilter = document.getElementById("account-manage-status")?.value || "all";
  const roleFilter = document.getElementById("account-manage-role")?.value || "all";
  const keyword = (document.getElementById("account-manage-keyword")?.value || "").trim().toLowerCase();
  const activeAdmin = getStoredUser();

  const filtered = allUsersCache.filter((u) => {
    if (statusFilter !== "all" && u.status !== statusFilter) return false;
    if (roleFilter !== "all" && u.role !== roleFilter) return false;
    if (keyword) {
      const hay = `${u.username || ""} ${u.name || ""} ${u.email || ""}`.toLowerCase();
      if (!hay.includes(keyword)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 7;
    cell.className = "empty-row";
    cell.textContent = "目前沒有符合條件的帳號資料。";
    row.appendChild(cell);
    tbody.appendChild(row);
    return;
  }

  const roleLabels = { student: "學生", teacher: "老師", admin: "管理員" };
  const statusLabels = {
    pending: "待審核",
    active: "已啟用",
    suspended: "已停用／凍結",
    rejected: "已退件",
  };

  filtered.forEach((u) => {
    const row = document.createElement("tr");
    const isSelf = activeAdmin && Number(activeAdmin.id) === Number(u.id);

    addAdminCell(row, u.username);
    addAdminCell(row, isSelf ? `${u.name || "-"}（目前登入）` : u.name);
    addAdminCell(row, u.email);
    addAdminCell(row, roleLabels[u.role] || u.role);
    const createdAtText = u.created_at
      ? (window.NcnuTimeFormat?.formatDateTimeFull(u.created_at) || new Date(u.created_at).toLocaleString("zh-TW"))
      : "-";
    addAdminCell(row, createdAtText);

    const statusCell = document.createElement("td");
    const statusBadge = document.createElement("span");
    statusBadge.className = `admin-status admin-status-${u.status || "pending"}`;
    statusBadge.textContent = statusLabels[u.status] || u.status || "-";
    statusCell.appendChild(statusBadge);
    row.appendChild(statusCell);

    const actionCell = document.createElement("td");
    const group = document.createElement("div");
    group.className = "admin-action-group";

    if (u.status === "pending") {
      const approveBtn = document.createElement("button");
      approveBtn.type = "button";
      approveBtn.className = "button-primary";
      approveBtn.textContent = "核准";
      approveBtn.addEventListener("click", () => approveUser(u.id, approveBtn));
      group.appendChild(approveBtn);
    } else if (u.status === "active") {
      const suspendBtn = document.createElement("button");
      suspendBtn.type = "button";
      suspendBtn.className = "admin-action-btn admin-action-btn-suspend";
      suspendBtn.textContent = "停用／凍結";
      if (isSelf) {
        suspendBtn.disabled = true;
        suspendBtn.title = "無法停用目前登入中的管理員帳號";
      } else {
        suspendBtn.addEventListener("click", () => toggleUserStatus(u, "suspended", suspendBtn));
      }
      group.appendChild(suspendBtn);
    } else {
      const activateBtn = document.createElement("button");
      activateBtn.type = "button";
      activateBtn.className = "admin-action-btn admin-action-btn-activate";
      activateBtn.textContent = "恢復啟用";
      activateBtn.addEventListener("click", () => toggleUserStatus(u, "active", activateBtn));
      group.appendChild(activateBtn);
    }

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "admin-action-btn admin-action-btn-delete";
    deleteBtn.textContent = "刪除帳號";
    if (isSelf) {
      deleteBtn.disabled = true;
      deleteBtn.title = "無法刪除目前登入中的管理員帳號";
    } else {
      deleteBtn.addEventListener("click", () => deleteUserAccount(u, deleteBtn));
    }
    group.appendChild(deleteBtn);

    actionCell.appendChild(group);
    row.appendChild(actionCell);
    tbody.appendChild(row);
  });
}

async function loadAllUsers() {
  const activeUser = getStoredUser();
  if (activeUser?.role !== "admin") return;

  if (!readAuthToken()) {
    handleAdminAuthExpired("尚未取得有效登入憑證或憑證已過期，請重新登入。");
    return;
  }

  try {
    const response = await fetch(`${API_BASE}/users?status=all`, {
      headers: getAdminHeaders(),
    });
    const data = await response.json().catch(() => []);
    if (response.status === 401) {
      handleAdminAuthExpired(data?.detail || "登入憑證無效或已過期，請重新登入。");
      return;
    }
    if (!response.ok) {
      throw new Error(data.detail || "無法載入帳號列表");
    }
    showAccountManageMessage("", true);
    allUsersCache = Array.isArray(data) ? data : [];
    renderAccountManageTable();
  } catch (error) {
    showAccountManageMessage(error.message || "無法載入帳號列表。", false);
  }
}

async function toggleUserStatus(targetUser, nextStatus, button) {
  const isSuspend = nextStatus === "suspended";
  const roleLabels = { student: "學生", teacher: "老師", admin: "管理員" };
  const confirmed = await window.showConfirmModal({
    title: isSuspend ? "確認停用／凍結帳號" : "確認恢復啟用帳號",
    message: isSuspend
      ? "確定要停用／凍結此帳號嗎？停用後該使用者將無法登入系統。"
      : "確定要恢復啟用此帳號嗎？恢復後該使用者將可正常登入。",
    details: [
      { label: "姓名", value: targetUser.name || "-" },
      { label: "帳號 / 學號", value: targetUser.username || "-" },
      { label: "身分角色", value: roleLabels[targetUser.role] || targetUser.role || "-" },
    ],
    confirmText: isSuspend ? "確認停用" : "確認恢復啟用",
    cancelText: "取消",
    variant: isSuspend ? "danger" : "primary",
  });
  if (!confirmed) return;

  button.disabled = true;
  try {
    const response = await fetch(`${API_BASE}/users/${encodeURIComponent(targetUser.id)}/status`, {
      method: "PATCH",
      headers: getAdminHeaders(),
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      handleAdminAuthExpired(data.detail || "登入憑證無效或已過期，請重新登入。");
      return;
    }
    if (!response.ok) {
      throw new Error(data.detail || `更新帳號狀態失敗 (${response.status})`);
    }
    showAccountManageMessage(data.message || "帳號狀態已更新。", true);
    await Promise.all([loadAllUsers(), loadPendingUsers()]);
  } catch (error) {
    showAccountManageMessage(error.message || "更新帳號狀態失敗。", false);
  } finally {
    button.disabled = false;
  }
}

async function deleteUserAccount(targetUser, button) {
  const roleLabels = { student: "學生", teacher: "老師", admin: "管理員" };
  const confirmed = await window.showConfirmModal({
    title: "刪除帳號確認",
    message: "確定要永久刪除此帳號嗎？",
    details: [
      { label: "姓名", value: targetUser.name || "-" },
      { label: "帳號 / 學號", value: targetUser.username || "-" },
      { label: "信箱", value: targetUser.email || "-" },
      { label: "身分角色", value: roleLabels[targetUser.role] || targetUser.role || "-" },
    ],
    warningText: "警告：帳號刪除後無法復原！該帳號相關的預約與排課紀錄也將一併移除。",
    confirmText: "確認刪除",
    cancelText: "取消",
    variant: "danger",
  });
  if (!confirmed) return;

  button.disabled = true;
  try {
    const response = await fetch(`${API_BASE}/users/${encodeURIComponent(targetUser.id)}`, {
      method: "DELETE",
      headers: getAdminHeaders(),
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      handleAdminAuthExpired(data.detail || "登入憑證無效或已過期，請重新登入。");
      return;
    }
    if (!response.ok) {
      throw new Error(data.detail || `刪除帳號失敗 (${response.status})`);
    }
    showAccountManageMessage(data.message || "帳號已刪除。", true);
    await Promise.all([loadAllUsers(), loadPendingUsers()]);
  } catch (error) {
    showAccountManageMessage(error.message || "刪除帳號失敗。", false);
  } finally {
    button.disabled = false;
  }
}

function renderOtherReportStats(user) {
  const grid = document.getElementById("other-stat-grid");
  const summary = document.getElementById("other-report-summary");
  if (!grid || !summary) return;
  grid.replaceChildren();

  if (user?.role !== "admin") return;

  const records = otherBookingsCache;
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
    card.className = "other-stat-card";
    const lbl = document.createElement("div");
    lbl.className = "other-stat-label";
    lbl.textContent = c.label;
    const val = document.createElement("div");
    val.className = `other-stat-value${c.small ? " small-text" : ""}`;
    val.textContent = c.value;
    card.append(lbl, val);
    grid.appendChild(card);
  });

  const filtered = getFilteredOtherBookings();
  summary.textContent = `符合目前篩選條件共 ${filtered.length} 筆借用紀錄（總計 ${records.length} 筆）。`;
}

async function refreshOtherPanel(user) {
  const activeUser = user || getStoredUser();
  if (!activeUser) return;
  const roleMap = { student: "學生", teacher: "老師", admin: "管理員" };
  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setText("other-user-name", activeUser.name || "-");
  setText("other-user-username", activeUser.username || "-");
  setText("other-user-id", activeUser.id != null ? `#${activeUser.id}` : "-");
  setText("other-user-role", roleMap[activeUser.role] || activeUser.role || "-");

  const isAdmin = activeUser.role === "admin";
  const reportsNavBtn = document.getElementById("other-reports-nav");
  if (reportsNavBtn) reportsNavBtn.hidden = !isAdmin;
  if (!isAdmin) {
    otherBookingsCache = [];
    const reportsPane = document.getElementById("other-tab-reports");
    if (reportsPane && !reportsPane.hidden) switchOtherTab("account");
    return;
  }

  const summary = document.getElementById("other-report-summary");
  try {
    const bookingApiUrl = `${window.location.protocol === "file:" ? "http://127.0.0.1:8000/api" : "/api"}/bookings`;
    const res = await fetch(bookingApiUrl, { headers: getOtherBookingHeaders(activeUser) });
    const data = await res.json().catch(() => []);
    if (!res.ok) throw new Error(data.detail || "讀取借用統計失敗");
    const list = Array.isArray(data) ? data : data.data || data.bookings || [];
    otherBookingsCache = list;
    renderOtherReportStats(activeUser);
  } catch (err) {
    if (summary) summary.textContent = err.message || "無法載入借用統計資料。";
  }
  loadPendingUsers().catch(() => {});
  loadAllUsers().catch(() => {});
  loadSemesterSettingsForm().catch(() => {});
}

document.querySelectorAll(".other-nav-btn[data-other-tab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (btn.hidden) return;
    switchOtherTab(btn.dataset.otherTab);
  });
});

document.getElementById("other-report-status")?.addEventListener("change", () => renderOtherReportStats(getStoredUser()));
document.getElementById("other-report-keyword")?.addEventListener("input", () => renderOtherReportStats(getStoredUser()));
document.getElementById("account-manage-status")?.addEventListener("change", renderAccountManageTable);
document.getElementById("account-manage-role")?.addEventListener("change", renderAccountManageTable);
document.getElementById("account-manage-keyword")?.addEventListener("input", renderAccountManageTable);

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

document.getElementById("other-export-csv")?.addEventListener("click", () => {
  if (getStoredUser()?.role !== "admin") return;
  const filtered = getFilteredOtherBookings();
  const { header, rows } = buildBookingExportRows(filtered);
  const csvEscape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csvContent = "\uFEFF" + [header, ...rows].map((r) => r.map(csvEscape).join(",")).join("\r\n");
  const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  triggerBlobDownload(new Blob([csvContent], { type: "text/csv;charset=utf-8;" }), `1151_借用報表_${todayStr}.csv`);
});

document.getElementById("other-export-xlsx")?.addEventListener("click", () => {
  if (getStoredUser()?.role !== "admin") return;
  if (typeof XLSX === "undefined") {
    alert("Excel 匯出元件尚未載入，請重新整理頁面後再試。");
    return;
  }
  const filtered = getFilteredOtherBookings();
  const { header, rows } = buildBookingExportRows(filtered);
  const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
  ws["!cols"] = [
    { wch: 8 }, { wch: 12 }, { wch: 13 }, { wch: 10 }, { wch: 10 },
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
});

window.addEventListener("other-panel-opened", (event) => {
  refreshOtherPanel(event.detail?.user || getStoredUser());
});
window.addEventListener("auth-state-changed", (event) => {
  const panel = document.getElementById("other-panel");
  if (panel && !panel.hidden) refreshOtherPanel(event.detail?.user || getStoredUser());
});
function syncGlobalTimeFormatButton() {
  const btn = document.getElementById("global-time-format-toggle");
  const label = document.getElementById("global-time-format-label");
  const fmt = window.NcnuTimeFormat?.getTimeFormat() || "24";
  if (label) label.textContent = fmt === "12" ? "12H" : "24H";
  if (btn) {
    btn.title = fmt === "12"
      ? "目前為 12 小時制（上午/下午），點擊切換為 24 小時制"
      : "目前為 24 小時制，點擊切換為 12 小時制";
    btn.setAttribute("aria-pressed", String(fmt === "12"));
  }
}

function broadcastGlobalTimeFormat(format) {
  const moduleFrame = document.getElementById("module-frame");
  if (moduleFrame?.contentWindow) {
    moduleFrame.contentWindow.postMessage(
      { type: "ncnu:time-format-changed", format },
      location.origin === "null" ? "*" : location.origin
    );
  }
}

document.getElementById("global-time-format-toggle")?.addEventListener("click", () => {
  const next = window.NcnuTimeFormat ? window.NcnuTimeFormat.toggleTimeFormat() : "24";
  syncGlobalTimeFormatButton();
  broadcastGlobalTimeFormat(next);
  renderAccountManageTable();
  loadPendingUsers().catch(() => {});
});

document.getElementById("module-frame")?.addEventListener("load", () => {
  broadcastGlobalTimeFormat(window.NcnuTimeFormat?.getTimeFormat() || "24");
});

syncGlobalTimeFormatButton();

window.addEventListener("storage", (event) => {
  if (event.key === "currentUser") refreshAdminPanel(getStoredUser());
  if (event.key === "ncnuTimeFormat" || event.key === "scheduleTimeFormat") {
    syncGlobalTimeFormatButton();
    broadcastGlobalTimeFormat(window.NcnuTimeFormat?.getTimeFormat() || "24");
    renderAccountManageTable();
  }
});
refreshAdminPanel(getStoredUser());