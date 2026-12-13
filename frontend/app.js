const API_BASE = window.location.protocol === "file:" ? "http://127.0.0.1:8000/api/auth" : "/api/auth";

function switchTab(mode) {
  const loginForm = document.getElementById("login-form");
  const regForm = document.getElementById("register-form");
  const tabLogin = document.getElementById("tab-login");
  const tabReg = document.getElementById("tab-register");
  clearMessage();

  if (mode === "login") {
    loginForm.classList.remove("hidden");
    regForm.classList.add("hidden");
    tabLogin.classList.add("active");
    tabReg.classList.remove("active");
  } else {
    loginForm.classList.add("hidden");
    regForm.classList.remove("hidden");
    tabLogin.classList.remove("active");
    tabReg.classList.add("active");
  }
}

function showMessage(text, isSuccess) {
  const msgBox = document.getElementById("message");
  msgBox.textContent = text;
  msgBox.className = isSuccess ? "msg-ok" : "msg-err";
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

// 處理註冊送出
document.getElementById("register-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  const originalLabel = submitBtn ? submitBtn.textContent : "";
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "送出中...";
  }

  const payload = {
    username: document.getElementById("reg-username").value.trim(),
    name: document.getElementById("reg-name").value.trim(),
    email: document.getElementById("reg-email").value.trim(),
    password: document.getElementById("reg-password").value,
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
    // Share auth state when storage is available; postMessage still carries the active user.
    const token = data.access_token || data.token;
    try {
      localStorage.setItem("currentUser", JSON.stringify(data.user));
      if (token) {
        localStorage.setItem("authToken", token);
        localStorage.setItem("token", token);
      } else {
        localStorage.removeItem("authToken");
        localStorage.removeItem("token");
      }
    } catch (storageError) {
      console.warn("本機儲存不可用，使用目前頁面的登入狀態", storageError);
    }
    showMessage(`歡迎回來，${data.user.name}（身分：${data.user.role}）！`, true);
    window.dispatchEvent(new CustomEvent("auth-state-changed", { detail: { user: data.user, token } }));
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
  const token = localStorage.getItem("authToken") || localStorage.getItem("token");
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function showAdminMessage(text, isSuccess) {
  const message = document.getElementById("admin-message");
  message.textContent = text;
  message.className = `admin-message ${isSuccess ? "success" : "error"}`;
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
  const statusLabels = { pending: "待審核", active: "已啟用", rejected: "已退件" };
  users.forEach((user) => {
    const row = document.createElement("tr");
    addAdminCell(row, user.username);
    addAdminCell(row, user.name);
    addAdminCell(row, user.email);
    addAdminCell(row, roleLabels[user.role] || user.role);
    const createdAt = user.created_at ? new Date(user.created_at) : null;
    addAdminCell(row, createdAt && !Number.isNaN(createdAt.valueOf())
      ? createdAt.toLocaleString("zh-TW")
      : "-");
    const statusCell = document.createElement("td");
    const statusBadge = document.createElement("span");
    statusBadge.className = `admin-status admin-status-${user.status}`;
    statusBadge.textContent = statusLabels[user.status] || user.status || "-";
    statusCell.appendChild(statusBadge);
    row.appendChild(statusCell);

    const actionCell = document.createElement("td");
    const approveButton = document.createElement("button");
    approveButton.type = "button";
    approveButton.className = "button-primary";
    approveButton.textContent = "核准";
    approveButton.addEventListener("click", () => approveUser(user.id, approveButton));
    actionCell.appendChild(approveButton);
    row.appendChild(actionCell);
    tableBody.appendChild(row);
  });
}

async function loadPendingUsers() {
  const response = await fetch(`${API_BASE}/users?status=pending`, {
    headers: getAdminHeaders(),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.detail || `讀取待審核帳號失敗 (${response.status})`);
  }
  showPendingUsers(Array.isArray(data) ? data : []);
}

async function approveUser(userId, button) {
  button.disabled = true;
  try {
    const response = await fetch(`${API_BASE}/users/${encodeURIComponent(userId)}/approve`, {
      method: "PATCH",
      headers: getAdminHeaders(),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.detail || `核准失敗 (${response.status})`);
    }
    showAdminMessage(data.message || "帳號已核准。", true);
    await loadPendingUsers();
  } catch (error) {
    showAdminMessage(error.message || "核准帳號失敗，請稍後再試。", false);
  } finally {
    button.disabled = false;
  }
}

async function refreshAdminPanel(user) {
  const panel = document.getElementById("admin-users");
  const isAdmin = user?.role === "admin";
  panel.hidden = !isAdmin;
  if (!isAdmin) return;

  try {
    await loadPendingUsers();
  } catch (error) {
    showAdminMessage(error.message || "無法載入待審核帳號。", false);
  }
}

window.addEventListener("auth-state-changed", (event) => {
  const nextUser = event.detail?.user || event.detail || getStoredUser();
  Promise.resolve().then(() => refreshAdminPanel(nextUser));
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

// 個人中心：修改密碼表單送出
const changePasswordForm = document.getElementById("change-password-form");
if (changePasswordForm) {
  changePasswordForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const oldPassword = document.getElementById("old-password").value;
    const newPassword = document.getElementById("new-password").value;
    const confirmPassword = document.getElementById("confirm-new-password").value;
    const msgEl = document.getElementById("change-password-msg");
    const submitBtn = document.getElementById("change-password-btn");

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
        try {
          localStorage.setItem("authToken", data.access_token);
          localStorage.setItem("token", data.access_token);
        } catch (storageError) {
          console.warn("無法更新本機憑證", storageError);
        }
        window.dispatchEvent(
          new CustomEvent("auth-state-changed", {
            detail: { user: getStoredUser(), token: data.access_token },
          })
        );
      }

      setPasswordMsg(data.message || "密碼已更新", true);
      changePasswordForm.reset();
    } catch (err) {
      setPasswordMsg("無法連線至後端伺服器，請稍後再試。", false);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
    }
  });
}
window.addEventListener("storage", (event) => {
  if (event.key === "currentUser") refreshAdminPanel(getStoredUser());
});
refreshAdminPanel(getStoredUser());