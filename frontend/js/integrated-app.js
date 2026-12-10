(() => {
  const frame = document.getElementById("module-frame");
  const accessCard = document.getElementById("access-card");
  const accessTitle = document.getElementById("access-title");
  const accessDescription = document.getElementById("access-description");
  const authModal = document.getElementById("auth-modal");
  const userLabel = document.getElementById("user-label");
  const openAuthButton = document.getElementById("open-auth");
  const roleLabels = {
    student: "學生",
    teacher: "老師",
    admin: "管理員",
    user: "使用者",
  };
  const modules = {
    space: { src: "space-query.html?embedded=1", title: "管院空間查詢", requiresLogin: false },
    booking: { src: "booking.html?embedded=1", title: "空間與物品預約", requiresLogin: true },
    schedule: { src: "schedule.html?embedded=1", title: "志願排課系統", requiresLogin: true },
  };

  let currentPage = "space";
  let pendingRoomCode = "";

  function readUser() {
    try {
      const user = JSON.parse(localStorage.getItem("currentUser"));
      return user && typeof user === "object" ? user : null;
    } catch (error) {
      console.error("無法讀取登入使用者資料", error);
      return null;
    }
  }

  function setAuthUI(user) {
    const loggedIn = Boolean(user);
    openAuthButton.hidden = loggedIn;
    userLabel.hidden = !loggedIn;
    document.getElementById("logout").hidden = !loggedIn;
    if (loggedIn) {
      const role = roleLabels[user.role] || user.role || "使用者";
      userLabel.textContent = `${user.name || user.username}（身分：${role}）`;
    } else {
      userLabel.textContent = "";
    }
  }

  function updateView() {
    const module = modules[currentPage];
    document.querySelectorAll(".main-tab").forEach((tab) => {
      const active = tab.dataset.page === currentPage;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-current", active ? "page" : "false");
    });

    if (module.requiresLogin && !readUser()) {
      frame.hidden = true;
      accessCard.hidden = false;
      accessTitle.textContent = currentPage === "booking" ? "登入後即可預約空間與物品" : "登入後即可使用志願排課系統";
      accessDescription.textContent = "此功能需要使用校務帳號登入。管院空間查詢仍可免登入瀏覽教室、平面圖與 360° 全景。";
      return;
    }

    accessCard.hidden = true;
    frame.hidden = false;
    frame.title = module.title;
    if (frame.dataset.page !== currentPage) {
      frame.dataset.page = currentPage;
      frame.src = module.src;
    } else if (currentPage === "booking" && pendingRoomCode) {
      sendRoomSelection();
    }
  }

  function sendRoomSelection() {
    if (!pendingRoomCode || currentPage !== "booking" || !frame.contentWindow) return;
    frame.contentWindow.postMessage(
      { type: "ncnu:select-booking-room", roomCode: pendingRoomCode },
      location.origin === "null" ? "*" : location.origin,
    );
    pendingRoomCode = "";
  }

  function openAuth() {
    authModal.hidden = false;
    document.getElementById("login-username").focus();
  }

  function closeAuth() {
    authModal.hidden = true;
  }

  function selectPage(page) {
    if (!modules[page]) return;
    currentPage = page;
    updateView();
  }

  document.querySelectorAll(".main-tab").forEach((tab) => {
    tab.addEventListener("click", () => selectPage(tab.dataset.page));
  });
  openAuthButton.addEventListener("click", openAuth);
  document.getElementById("access-login").addEventListener("click", openAuth);
  document.getElementById("close-auth").addEventListener("click", closeAuth);
  document.getElementById("logout").addEventListener("click", () => {
    localStorage.removeItem("currentUser");
    localStorage.removeItem("authToken");
    localStorage.removeItem("token");
    pendingRoomCode = "";
    currentPage = "space";
    setAuthUI(null);
    updateView();
    window.dispatchEvent(new CustomEvent("auth-state-changed", { detail: null }));
  });
  authModal.addEventListener("click", (event) => {
    if (event.target === authModal) closeAuth();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !authModal.hidden) closeAuth();
  });

  frame.addEventListener("load", sendRoomSelection);
  window.addEventListener("auth-state-changed", (event) => {
    setAuthUI(event.detail || readUser());
    closeAuth();
    if (modules[currentPage].requiresLogin) updateView();
  });
  window.addEventListener("storage", (event) => {
    if (event.key !== "currentUser") return;
    const user = readUser();
    setAuthUI(user);
    if (!user && modules[currentPage].requiresLogin) currentPage = "space";
    updateView();
  });
  window.addEventListener("message", (event) => {
    if (event.source !== frame.contentWindow) return;
    if (location.protocol !== "file:" && event.origin !== location.origin) return;
    if (event.data?.type === "ncnu:book-room" && typeof event.data.roomCode === "string") {
      pendingRoomCode = event.data.roomCode.trim();
      currentPage = "booking";
      if (!readUser()) openAuth();
      updateView();
    } else if (event.data?.type === "ncnu:auth-required") {
      currentPage = "schedule";
      updateView();
      openAuth();
    } else if (event.data?.type === "ncnu:logout") {
      document.getElementById("logout").click();
    }
  });

  setAuthUI(readUser());
  frame.dataset.page = "space";
  updateView();
})();
