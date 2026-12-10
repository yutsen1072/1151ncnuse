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
  let pendingRoomSelection = null;
  let sessionUser = null;
  let sessionToken = null;

  function readUser() {
    try {
      const user = JSON.parse(localStorage.getItem("currentUser"));
      return user && typeof user === "object" ? user : sessionUser;
    } catch (error) {
      console.warn("無法讀取登入使用者資料，使用目前頁面狀態", error);
      return sessionUser;
    }
  }

  function readToken() {
    try {
      return localStorage.getItem("authToken") || localStorage.getItem("token");
    } catch (error) {
      console.warn("無法讀取登入憑證，使用目前頁面的登入狀態", error);
      return sessionToken;
    }
  }

  function readPendingBookingRoom() {
    try {
      const value = JSON.parse(localStorage.getItem("pending_booking_room"));
      if (!value || typeof value !== "object") return null;
      if (!value.roomCode && !value.roomName && value.roomId == null) return null;
      return {
        ...value,
        roomId: value.roomId == null ? "" : String(value.roomId),
        requestId: value.requestId || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      };
    } catch (error) {
      console.warn("無法讀取待預約教室暫存", error);
      return null;
    }
  }

  function persistPendingBookingRoom(selection) {
    try {
      const { authToken, ...pendingRoom } = selection;
      localStorage.setItem("pending_booking_room", JSON.stringify(pendingRoom));
    } catch (error) {
      console.warn("無法暫存待預約教室，改用頁面訊息傳遞", error);
    }
  }

  function clearPendingBookingRoom() {
    try {
      localStorage.removeItem("pending_booking_room");
    } catch (error) {
      console.warn("無法清除待預約教室暫存", error);
    }
  }

  function getUserInfo(user) {
    if (!user || typeof user !== "object") return null;
    return {
      id: user.id ?? null,
      username: typeof user.username === "string" ? user.username : "",
      name: typeof user.name === "string" ? user.name : "",
      role: typeof user.role === "string" ? user.role : "",
    };
  }

  function setAuthUI(user) {
    sessionUser = user && typeof user === "object" ? user : null;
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
    } else if (currentPage === "booking" && pendingRoomSelection) {
      sendRoomSelection();
    }
  }

  function sendRoomSelection() {
    if (!pendingRoomSelection || currentPage !== "booking" || !frame.contentWindow) return;
    frame.contentWindow.postMessage(
      {
        type: "FILL_BOOKING_FORM",
        ...pendingRoomSelection,
        userInfo: pendingRoomSelection.userInfo || getUserInfo(readUser()),
        authToken: sessionToken || readToken(),
      },
      location.protocol === "file:" ? "*" : location.origin,
    );
  }

  function handleBookingRequest(data) {
    const roomCode = typeof data.roomCode === "string" ? data.roomCode.trim() : "";
    const roomName = typeof data.roomName === "string" ? data.roomName.trim() : "";
    const roomId = data.roomId == null ? "" : String(data.roomId);
    if (!roomCode && !roomId && !roomName) return;

    const sameRoom =
      pendingRoomSelection &&
      currentPage === "booking" &&
      pendingRoomSelection.roomCode === roomCode &&
      pendingRoomSelection.roomName === roomName;
    if (!sameRoom) {
      pendingRoomSelection = {
        roomCode,
        roomId,
        roomName,
        userInfo: getUserInfo(readUser()) || getUserInfo(data.userInfo),
        timestamp: Number(data.timestamp) || Date.now(),
        requestId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      };
      persistPendingBookingRoom(pendingRoomSelection);
    } else if (data.userInfo) {
      pendingRoomSelection.userInfo = getUserInfo(readUser()) || getUserInfo(data.userInfo);
      return;
    } else {
      return;
    }

    currentPage = "booking";
    if (!readUser()) openAuth();
    updateView();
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
    try {
      localStorage.removeItem("currentUser");
      localStorage.removeItem("authToken");
      localStorage.removeItem("token");
    } catch (error) {
      console.warn("無法清除本機登入資料", error);
    }
    pendingRoomSelection = null;
    sessionToken = null;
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
    const authState = event.detail;
    const user =
      authState?.user ||
      (authState && (authState.id != null || authState.username) ? authState : readUser());
    if (typeof authState?.token === "string") sessionToken = authState.token;
    setAuthUI(user);
    if (pendingRoomSelection) pendingRoomSelection.userInfo = getUserInfo(user);
    closeAuth();
    if (modules[currentPage].requiresLogin) updateView();
  });
  window.addEventListener("storage", (event) => {
    if (event.key === "pending_booking_room") {
      if (!event.newValue) {
        pendingRoomSelection = null;
        return;
      }
      try {
        handleBookingRequest(JSON.parse(event.newValue));
      } catch (error) {
        console.warn("忽略格式錯誤的待預約教室暫存", error);
      }
      return;
    }
    if (event.key !== "currentUser") return;
    const user = readUser();
    setAuthUI(user);
    if (!user && modules[currentPage].requiresLogin) currentPage = "space";
    updateView();
  });
  window.addEventListener("message", (event) => {
    if (event.source !== frame.contentWindow) return;
    if (location.protocol !== "file:" && event.origin !== location.origin) return;
    if (event.data?.type === "BOOK_THIS_ROOM" || event.data?.type === "ncnu:book-room") {
      if (event.data.targetPage && event.data.targetPage !== "booking") return;
      handleBookingRequest(event.data);
    } else if (
      event.data?.type === "ncnu:booking-room-selected" &&
      event.data.requestId === pendingRoomSelection?.requestId
    ) {
      pendingRoomSelection = null;
      clearPendingBookingRoom();
    } else if (event.data?.type === "ncnu:auth-required") {
      currentPage = "schedule";
      updateView();
      openAuth();
    } else if (event.data?.type === "ncnu:logout") {
      document.getElementById("logout").click();
    }
  });

  pendingRoomSelection = readPendingBookingRoom();
  sessionToken = readToken();
  if (pendingRoomSelection) currentPage = "booking";
  setAuthUI(readUser());
  frame.dataset.page = "space";
  updateView();
  if (pendingRoomSelection && !readUser()) openAuth();
})();
