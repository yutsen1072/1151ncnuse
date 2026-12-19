(() => {
  const frame = document.getElementById("module-frame");
  const otherPanel = document.getElementById("other-panel");
  const otherTab = document.getElementById("other-tab");
  const apiRoot = window.location.protocol === "file:" ? "http://127.0.0.1:8000/api" : "/api";
  const bookingApi = `${apiRoot}/bookings`;
  const accessCard = document.getElementById("access-card");
  const accessTitle = document.getElementById("access-title");
  const accessDescription = document.getElementById("access-description");
  const authModal = document.getElementById("auth-modal");
  const userMenu = document.getElementById("user-menu");
  const userMenuToggle = document.getElementById("user-menu-toggle");
  const userDetailsPanel = document.getElementById("user-details-panel");
  const openAuthButton = document.getElementById("open-auth");
  const notificationShell = document.getElementById("review-notifications");
  const notificationCount = document.getElementById("review-notification-count");
  const notificationToggle = document.getElementById("review-notification-toggle");
  const notificationPanel = document.getElementById("review-notification-panel");
  const notificationSummary = document.getElementById("review-notification-summary");
  const notificationList = document.getElementById("review-notification-list");
  const markAllNotificationsRead = document.getElementById("review-notification-mark-all");
  const teacherToastEl = document.getElementById("teacher-course-change-toast");
  const teacherToastList = document.getElementById("teacher-course-change-list");
  const teacherToastCount = document.getElementById("teacher-course-toast-count");
  const teacherToastCloseBtn = document.getElementById("teacher-course-toast-close");
  const teacherToastAckBtn = document.getElementById("teacher-course-ack-btn");
  const teacherToastViewAllBtn = document.getElementById("teacher-course-view-all-btn");
  const roleLabels = {
    student: "學生",
    teacher: "老師",
    admin: "管理員",
    user: "使用者",
  };
  const modules = {
    space: { src: "space-query.html?embedded=1", title: "管院空間查詢", adminTitle: "管院空間管理", requiresLogin: false },
    booking: { src: "booking.html?embedded=1", title: "空間與物品預約", adminTitle: "空間與物品管理", requiresLogin: true },
    schedule: { src: "schedule.html?embedded=1&v=20261219-7", title: "志願排課系統", adminTitle: "志願排課管理", requiresLogin: true },
    other: { title: "其他", adminTitle: "其他", requiresLogin: true, requiresAdmin: true },
  };

  const pageToHash = {
    space: "#classrooms",
    booking: "#booking",
    schedule: "#schedule",
    other: "#other",
  };
  const hashToPage = {
    classrooms: "space",
    space: "space",
    booking: "booking",
    schedule: "schedule",
    other: "other",
  };

  let currentPage = "space";
  let pendingBookingLocate = null;
  let pendingRoomSelection = null;
  let sessionUser = null;
  let sessionToken = null;
  let reviewNotifications = [];
  let teacherConflictNotifications = [];
  let teacherCourseChangeNotifications = [];
  let teacherCourseToastDismissed = false;
  let reviewReadKeys = new Set();
  let reviewReadStorageKey = "";
  let reviewDeletedKeys = new Set();
  let reviewDeletedStorageKey = "";
  let reviewNotificationUserKey = "";
  let reviewNotificationsExpanded = false;
  let reviewNotificationError = "";
  let reviewNotificationRequest = 0;
  let adminPendingUsers = [];
  let userPopoverPinned = false;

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

  function getReviewNotificationUserKey(user) {
    return String(user?.id ?? user?.username ?? "");
  }

  function getReviewReadStorageKey(user) {
    return `ncnu-review-notifications-read:${getReviewNotificationUserKey(user)}`;
  }

  function loadReviewReadKeys(user) {
    try {
      const saved = JSON.parse(localStorage.getItem(getReviewReadStorageKey(user)) || "[]");
      return new Set(Array.isArray(saved) ? saved.filter((key) => typeof key === "string") : []);
    } catch (error) {
      console.warn("無法讀取審核通知已讀狀態", error);
      return new Set();
    }
  }

  function saveReviewReadKeys() {
    try {
      localStorage.setItem(reviewReadStorageKey, JSON.stringify([...reviewReadKeys]));
    } catch (error) {
      console.warn("無法儲存審核通知已讀狀態", error);
    }
  }

  function getReviewDeletedStorageKey(user) {
    return `ncnu-review-notifications-deleted:${getReviewNotificationUserKey(user)}`;
  }

  function loadReviewDeletedKeys(user) {
    try {
      const saved = JSON.parse(localStorage.getItem(getReviewDeletedStorageKey(user)) || "[]");
      return new Set(Array.isArray(saved) ? saved.filter((key) => typeof key === "string") : []);
    } catch (error) {
      console.warn("無法讀取已刪除通知狀態", error);
      return new Set();
    }
  }

  function saveReviewDeletedKeys() {
    try {
      localStorage.setItem(reviewDeletedStorageKey, JSON.stringify([...reviewDeletedKeys]));
    } catch (error) {
      console.warn("無法儲存已刪除通知狀態", error);
    }
  }

  function getReviewStatus(booking) {
    if (booking.review_status) return booking.review_status;
    return ["checked_out", "returned"].includes(booking.status) ? "approved" : booking.status;
  }

  function getReviewNotificationKey(booking) {
    return `${booking.id}:${booking.notificationStatus}`;
  }

  function getTeacherConflictKey(conflict) {
    const cIds = Array.isArray(conflict.course_ids) ? conflict.course_ids.join(",") : "";
    return `conflict:${conflict.type || ""}:${conflict.date || ""}:${cIds}:${conflict.booking_id ?? ""}`;
  }

  function isConflictRelevantToTeacher(conflict, user) {
    if (!user || user.role !== "teacher") return false;
    const userId = String(user.id ?? "").trim();
    const userCode = String(user.teacher_code ?? user.username ?? "").trim();
    const userName = String(user.name ?? "").trim();

    if (Array.isArray(conflict.teacher_ids) && userId) {
      if (conflict.teacher_ids.some((tid) => String(tid ?? "").trim() === userId)) return true;
    }
    if (Array.isArray(conflict.teacher_codes) && userCode) {
      if (conflict.teacher_codes.some((code) => String(code ?? "").trim() === userCode)) return true;
    }
    if (Array.isArray(conflict.teacher_names) && userName) {
      if (conflict.teacher_names.some((name) => String(name ?? "").trim() === userName)) return true;
    }
    if (
      (conflict.booking_user_id !== undefined && userId && String(conflict.booking_user_id).trim() === userId) ||
      (conflict.booking_username && userCode && String(conflict.booking_username).trim() === userCode) ||
      (conflict.booking_applicant_name && userName && String(conflict.booking_applicant_name).trim() === userName)
    ) {
      return true;
    }
    return false;
  }

  function setUserDetailsOpen(open) {
    userDetailsPanel.hidden = !open;
    userMenuToggle.setAttribute("aria-expanded", String(open));
  }

  function formatReviewTime(value) {
    if (!value) return "";
    if (window.NcnuTimeFormat) {
      return window.NcnuTimeFormat.formatDateTimeFull(value);
    }
    const time = new Date(value);
    return Number.isNaN(time.valueOf()) ? "" : time.toLocaleString("zh-TW", { timeZone: "Asia/Taipei" });
  }

  function formatCourseChangeLine(change) {
    if (!change || typeof change !== "object") return "";
    if (change.kind === "info") {
      return String(change.text || change.after || "").trim();
    }
    if (change.kind === "schedule") {
      const fmtClock = (t) => (window.NcnuTimeFormat ? window.NcnuTimeFormat.formatClockTime(t) : String(t || "").slice(0, 5));
      const beforeText = [
        change.before_weekday || change.before_date,
        change.before_start && change.before_end ? `${fmtClock(change.before_start)}-${fmtClock(change.before_end)}` : "",
      ].filter(Boolean).join(" ");
      if (!change.after_date && !change.after_start) {
        return beforeText ? `原時段：${beforeText}` : "";
      }
      const afterText = [
        change.after_weekday || change.after_date,
        change.after_start && change.after_end ? `${fmtClock(change.after_start)}-${fmtClock(change.after_end)}` : "",
      ].filter(Boolean).join(" ");
      if (!beforeText && !afterText) return "";
      return `時段：${beforeText || "-"} → ${afterText || "-"}`;
    }
    const field = String(change.field || "").trim();
    const beforeVal = String(change.before ?? change.old_value ?? "").trim();
    const afterVal = String(change.after ?? change.new_value ?? "").trim();
    const isEmptyMarker = (v) => !v || v === "-" || v === "→";
    if (isEmptyMarker(beforeVal) && isEmptyMarker(afterVal)) {
      return "";
    }
    return `${field || "異動項目"}：${beforeVal || "-"} → ${afterVal || "-"}`;
  }

  function getRenderableCourseChangeLines(notif) {
    const rawLines = (Array.isArray(notif?.changes) ? notif.changes : [])
      .map(formatCourseChangeLine)
      .filter(Boolean);
    return rawLines.length > 0 ? rawLines : ["已更新課程排定資訊"];
  }

  function renderTeacherCourseChangeToast() {
    if (!teacherToastEl || !teacherToastList) return;
    const user = readUser();
    const unreadChanges = teacherCourseChangeNotifications.filter((n) => !n.is_read);
    if (!user || user.role !== "teacher" || unreadChanges.length === 0 || teacherCourseToastDismissed || reviewNotificationsExpanded) {
      teacherToastEl.hidden = true;
      return;
    }

    if (teacherToastCount) {
      teacherToastCount.textContent = `共 ${unreadChanges.length} 筆`;
    }
    teacherToastList.replaceChildren();

    const actionLabels = {
      created: "已新增",
      approved: "已核定",
      updated: "課程異動",
      moved: "已改期",
      deleted: "已取消",
    };
    unreadChanges.forEach((notif) => {
      const item = document.createElement("div");
      item.className = "teacher-course-toast-item";

      const head = document.createElement("div");
      head.className = "teacher-course-toast-item-head";
      const title = document.createElement("strong");
      title.textContent = [notif.course_code, notif.course_name].filter(Boolean).join(" · ") || "課程異動";
      const tag = document.createElement("span");
      tag.className = `teacher-course-toast-tag is-${notif.action_type || "updated"}`;
      tag.textContent = actionLabels[notif.action_type] || "已異動";
      head.append(title, tag);
      item.appendChild(head);

      getRenderableCourseChangeLines(notif).forEach((text) => {
        const line = document.createElement("div");
        line.className = "teacher-course-toast-diff";
        line.textContent = text;
        item.appendChild(line);
      });

      const timeStr = formatReviewTime(notif.created_at);
      if (timeStr) {
        const timeEl = document.createElement("div");
        timeEl.className = "teacher-course-toast-diff";
        timeEl.textContent = `異動時間：${timeStr}`;
        item.appendChild(timeEl);
      }

      teacherToastList.appendChild(item);
    });

    teacherToastEl.hidden = false;
  }

  function renderReviewNotifications() {
    if (!notificationShell || notificationShell.hidden) return;

    const unread = reviewNotifications.filter(
      (booking) => !reviewReadKeys.has(getReviewNotificationKey(booking)),
    );
    const unreadConflicts = teacherConflictNotifications.filter(
      (conflict) => !reviewReadKeys.has(getTeacherConflictKey(conflict)),
    );
    const unreadCourseChanges = teacherCourseChangeNotifications.filter((n) => !n.is_read);
    const totalBadgeCount = unread.length + unreadConflicts.length + unreadCourseChanges.length + adminPendingUsers.length;
    notificationCount.textContent = totalBadgeCount > 99 ? "99+" : String(totalBadgeCount);
    notificationCount.hidden = totalBadgeCount === 0;
    notificationToggle.setAttribute(
      "aria-label",
      totalBadgeCount ? `審核通知，有 ${totalBadgeCount} 則待處理` : "審核通知",
    );
    notificationToggle.setAttribute("aria-expanded", String(reviewNotificationsExpanded));
    notificationPanel.hidden = !reviewNotificationsExpanded;
    notificationSummary.textContent = reviewNotificationError
      ? `無法載入審核通知：${reviewNotificationError}`
      : totalBadgeCount
        ? `您有 ${unread.length + unreadConflicts.length + unreadCourseChanges.length} 則未讀通知${adminPendingUsers.length ? `、${adminPendingUsers.length} 筆待審核帳號` : ""}。`
        : `共 ${reviewNotifications.length + teacherConflictNotifications.length + teacherCourseChangeNotifications.length} 則通知紀錄。`;
    const unreadCount = unread.length + unreadConflicts.length + unreadCourseChanges.length;
    const clearableCount = reviewNotifications.length + teacherConflictNotifications.length + teacherCourseChangeNotifications.length;
    if (clearableCount === 0) {
      markAllNotificationsRead.hidden = true;
      markAllNotificationsRead.classList.remove("is-delete-all");
      delete markAllNotificationsRead.dataset.mode;
    } else if (unreadCount > 0) {
      markAllNotificationsRead.hidden = false;
      markAllNotificationsRead.disabled = false;
      markAllNotificationsRead.textContent = "全部已讀";
      markAllNotificationsRead.classList.remove("is-delete-all");
      markAllNotificationsRead.dataset.mode = "mark-read";
    } else {
      markAllNotificationsRead.hidden = false;
      markAllNotificationsRead.disabled = false;
      markAllNotificationsRead.textContent = "全部刪除";
      markAllNotificationsRead.classList.add("is-delete-all");
      markAllNotificationsRead.dataset.mode = "delete-all";
    }
    notificationList.replaceChildren();

    teacherConflictNotifications.forEach((conflict) => {
      const key = getTeacherConflictKey(conflict);
      const isRead = reviewReadKeys.has(key);
      const conflictCard = document.createElement("article");
      conflictCard.className = `review-notice-card${isRead ? " is-read" : ""}`;
      conflictCard.setAttribute("role", "listitem");

      const content = document.createElement("div");
      content.className = "review-notice-content";
      const titleRow = document.createElement("div");
      titleRow.className = "review-notice-title";
      const titleText = document.createElement("strong");
      titleText.textContent = `【${conflict.type || "衝堂警示"}】${conflict.date || ""}`;
      const badge = document.createElement("span");
      badge.className = "review-notice-status rejected";
      badge.textContent = "衝堂警示";
      titleRow.append(titleText, badge);

      const detail = document.createElement("p");
      detail.className = "review-notice-detail";
      detail.textContent = conflict.detail || "請至排課總覽確認衝突時段。";
      content.append(titleRow, detail);

      const gotoBtn = document.createElement("button");
      gotoBtn.type = "button";
      gotoBtn.className = "button-secondary review-notice-read";
      gotoBtn.textContent = "前往排課日曆";
      gotoBtn.addEventListener("click", () => {
        reviewReadKeys.add(key);
        saveReviewReadKeys();
        reviewNotificationsExpanded = false;
        renderReviewNotifications();
        setActivePage("schedule");
      });
      conflictCard.append(content, gotoBtn);
      notificationList.appendChild(conflictCard);
    });

    if (adminPendingUsers.length > 0) {
      const pendingCard = document.createElement("article");
      pendingCard.className = "review-notice-card";
      pendingCard.setAttribute("role", "listitem");
      const content = document.createElement("div");
      content.className = "review-notice-content";
      const titleRow = document.createElement("div");
      titleRow.className = "review-notice-title";
      const titleText = document.createElement("strong");
      titleText.textContent = `新帳號申請待審核（${adminPendingUsers.length} 筆）`;
      titleRow.appendChild(titleText);
      const detail = document.createElement("p");
      detail.className = "review-notice-detail";
      detail.textContent = `最新申請：${adminPendingUsers.slice(-2).map((u) => u.name || u.username).join("、")}`;
      content.append(titleRow, detail);

      const gotoBtn = document.createElement("button");
      gotoBtn.type = "button";
      gotoBtn.className = "button-secondary review-notice-read";
      gotoBtn.textContent = "前往帳號審核";
      gotoBtn.addEventListener("click", () => {
        reviewNotificationsExpanded = false;
        renderReviewNotifications();
        window.dispatchEvent(new CustomEvent("open-account-review-panel"));
      });
      pendingCard.append(content, gotoBtn);
      notificationList.appendChild(pendingCard);
    }

    if (!reviewNotifications.length && !teacherConflictNotifications.length && !teacherCourseChangeNotifications.length && !adminPendingUsers.length) {
      const empty = document.createElement("p");
      empty.className = "review-notice-empty";
      empty.textContent = reviewNotificationError || "目前尚無通知紀錄。";
      notificationList.appendChild(empty);
      renderTeacherCourseChangeToast();
      return;
    }

    const changeActionLabels = {
      created: "已新增",
      approved: "已核定",
      updated: "課程異動",
      moved: "已改期",
      deleted: "已取消",
    };
    teacherCourseChangeNotifications.forEach((notif) => {
      const card = document.createElement("article");
      card.className = `review-notice-card${notif.is_read ? " is-read" : ""}`;
      card.setAttribute("role", "listitem");

      const content = document.createElement("div");
      content.className = "review-notice-content";
      const titleRow = document.createElement("div");
      titleRow.className = "review-notice-title";
      const titleText = document.createElement("strong");
      titleText.textContent = [notif.course_code, notif.course_name].filter(Boolean).join(" · ") || "已核定課程異動";
      const badge = document.createElement("span");
      badge.className = `review-notice-status ${notif.action_type === "deleted" ? "rejected" : "approved"}`;
      badge.textContent = changeActionLabels[notif.action_type] || "已異動";
      titleRow.append(titleText, badge);
      content.appendChild(titleRow);

      getRenderableCourseChangeLines(notif).forEach((text) => {
        const line = document.createElement("p");
        line.className = "review-notice-detail";
        line.textContent = text;
        content.appendChild(line);
      });

      const timeStr = formatReviewTime(notif.created_at);
      if (timeStr) {
        const timeEl = document.createElement("p");
        timeEl.className = "review-notice-detail";
        timeEl.textContent = `異動時間：${timeStr}`;
        content.appendChild(timeEl);
      }

      if (!notif.is_read) {
        const readBtn = document.createElement("button");
        readBtn.type = "button";
        readBtn.className = "button-secondary review-notice-read";
        readBtn.textContent = "標記已讀";
        readBtn.addEventListener("click", async () => {
          await markTeacherCourseNotificationRead(notif.id);
        });
        card.append(content, readBtn);
      } else {
        card.append(content);
      }
      notificationList.appendChild(card);
    });

    const statusLabels = {
      approved: "已通過",
      rejected: "已退件",
      cancelled: "已取消",
    };
    reviewNotifications.forEach((booking) => {
      const key = getReviewNotificationKey(booking);
      const isRead = reviewReadKeys.has(key);
      const status = booking.notificationStatus;
      const room = [booking.room_code, booking.room_name].filter(Boolean).join(" ");
      const items = (booking.items || [])
        .map((item) => `${item.item_name || item.name || "物品"} ×${item.quantity}`)
        .join("、");
      const period = `${booking.booking_date || ""} ${(booking.start_time || "").slice(0, 5)}–${(booking.end_time || "").slice(0, 5)}`.trim();

      const card = document.createElement("article");
      card.className = `review-notice-card ${status}`;
      card.setAttribute("role", "listitem");
      const content = document.createElement("div");
      content.className = "review-notice-content";
      const title = document.createElement("div");
      title.className = "review-notice-title";
      const titleText = document.createElement("strong");
      titleText.textContent = room || `借用單 #${booking.id}`;
      const statusBadge = document.createElement("span");
      statusBadge.className = `review-notice-status ${status}`;
      statusBadge.textContent = statusLabels[status] || status;
      title.append(titleText, statusBadge);
      content.appendChild(title);

      const details = document.createElement("p");
      details.className = "review-notice-detail";
      details.textContent = [
        `單號 #${booking.id}`,
        period,
        booking.purpose,
        items ? `借用物品：${items}` : "",
      ].filter(Boolean).join(" · ");
      content.appendChild(details);

      if (["rejected", "cancelled"].includes(status)) {
        const reason = document.createElement("p");
        reason.className = "review-notice-reason";
        reason.textContent = `原因：${booking.reject_reason || booking.cancel_reason || booking.review_note || booking.admin_comment || "管理員未提供原因"}`;
        content.appendChild(reason);
      } else if (status === "approved" && booking.review_note) {
        const note = document.createElement("p");
        note.className = "review-notice-detail";
        note.textContent = `審核備註：${booking.review_note}`;
        content.appendChild(note);
      }

      const reviewedAt = formatReviewTime(booking.reviewed_at);
      if (reviewedAt) {
        const reviewedTime = document.createElement("p");
        reviewedTime.className = "review-notice-detail";
        reviewedTime.textContent = `審核時間：${reviewedAt}`;
        content.appendChild(reviewedTime);
      }

      const readButton = document.createElement("button");
      readButton.type = "button";
      readButton.className = "button-secondary review-notice-read";
      readButton.textContent = isRead ? "已讀" : "標示已讀";
      readButton.disabled = isRead;
      readButton.addEventListener("click", () => {
        reviewReadKeys.add(key);
        saveReviewReadKeys();
        renderReviewNotifications();
      });

      card.append(content, readButton);
      notificationList.appendChild(card);
    });
  }

  function getBookingHeaders(user) {
    const headers = { "Content-Type": "application/json" };
    const token = sessionToken || readToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (user?.id != null) headers["X-Dev-User-Id"] = String(user.id);
    return headers;
  }

  async function refreshReviewNotifications() {
    const user = readUser();
    const requestId = ++reviewNotificationRequest;
    if (!user) {
      reviewNotifications = [];
      teacherConflictNotifications = [];
      teacherCourseChangeNotifications = [];
      teacherCourseToastDismissed = false;
      reviewReadKeys = new Set();
      reviewReadStorageKey = "";
      reviewDeletedKeys = new Set();
      reviewDeletedStorageKey = "";
      reviewNotificationUserKey = "";
      reviewNotificationsExpanded = false;
      reviewNotificationError = "";
      notificationShell.hidden = true;
      renderTeacherCourseChangeToast();
      return;
    }

    const userKey = getReviewNotificationUserKey(user);
    if (userKey !== reviewNotificationUserKey) {
      reviewNotificationUserKey = userKey;
      reviewReadStorageKey = getReviewReadStorageKey(user);
      reviewReadKeys = loadReviewReadKeys(user);
      reviewDeletedStorageKey = getReviewDeletedStorageKey(user);
      reviewDeletedKeys = loadReviewDeletedKeys(user);
      reviewNotifications = [];
      teacherCourseChangeNotifications = [];
      teacherCourseToastDismissed = false;
      reviewNotificationsExpanded = false;
    }
    notificationShell.hidden = false;
    reviewNotificationError = "";
    renderReviewNotifications();

    try {
      const response = await fetch(bookingApi, { headers: getBookingHeaders(user) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.detail || `讀取審核通知失敗 (${response.status})`);
      }
      if (requestId !== reviewNotificationRequest) return;

      const records = Array.isArray(data) ? data : data.data || data.bookings || [];
      const nextNotifications = records
        .filter((booking) => String(booking.user_id) === String(user.id))
        .map((booking) => ({ ...booking, notificationStatus: getReviewStatus(booking) }))
        .filter((booking) => ["approved", "rejected", "cancelled"].includes(booking.notificationStatus))
        .filter((booking) => !reviewDeletedKeys.has(getReviewNotificationKey(booking)))
        .sort((left, right) => {
          const leftTime = new Date(left.reviewed_at || left.created_at || 0).valueOf();
          const rightTime = new Date(right.reviewed_at || right.created_at || 0).valueOf();
          return rightTime - leftTime;
        });
      reviewNotifications = nextNotifications;
      if (user.role === "teacher") {
        try {
          const [conflictRes, changeNotifRes] = await Promise.all([
            fetch(`${apiRoot}/courses/conflicts?confirmed_only=true`, {
              headers: getBookingHeaders(user),
            }),
            fetch(`${apiRoot}/courses/notifications`, {
              headers: getBookingHeaders(user),
            }),
          ]);
          const conflictData = await conflictRes.json().catch(() => ({}));
          const changeNotifData = await changeNotifRes.json().catch(() => []);
          if (requestId !== reviewNotificationRequest) return;
          const rawConflicts = Array.isArray(conflictData.conflicts) ? conflictData.conflicts : [];
          teacherConflictNotifications = rawConflicts.filter(
            (c) => isConflictRelevantToTeacher(c, user) && !reviewDeletedKeys.has(getTeacherConflictKey(c)),
          );
          teacherCourseChangeNotifications = Array.isArray(changeNotifData) ? changeNotifData : [];
        } catch (_conflictErr) {
          teacherConflictNotifications = [];
          teacherCourseChangeNotifications = [];
        }
      } else {
        teacherConflictNotifications = [];
        teacherCourseChangeNotifications = [];
      }
      renderReviewNotifications();
      renderTeacherCourseChangeToast();
    } catch (error) {
      if (requestId !== reviewNotificationRequest) return;
      reviewNotificationError = error.message || "讀取審核通知失敗。";
      renderReviewNotifications();
    }
  }

  function setAuthUI(user) {
    sessionUser = user && typeof user === "object" ? user : null;
    const loggedIn = Boolean(user);
    openAuthButton.hidden = loggedIn;
    userMenu.hidden = !loggedIn;
    document.getElementById("logout").hidden = !loggedIn;
    if (loggedIn) {
      const role = roleLabels[user.role] || user.role || "使用者";
      document.getElementById("user-detail-name").textContent = user.name || user.username || "-";
      document.getElementById("user-detail-account").textContent = user.username || "-";
      document.getElementById("user-detail-role").textContent = role;
    } else {
      userPopoverPinned = false;
      setUserDetailsOpen(false);
      document.getElementById("user-detail-name").textContent = "";
      document.getElementById("user-detail-account").textContent = "";
      document.getElementById("user-detail-role").textContent = "";
    }
  }

  function getPageFromUrl() {
    const rawHash = (window.location.hash || "").replace(/^#/, "").trim().toLowerCase();
    if (rawHash && hashToPage[rawHash]) {
      return hashToPage[rawHash];
    }
    try {
      const params = new URLSearchParams(window.location.search);
      const rawTab = (params.get("tab") || "").trim().toLowerCase();
      if (rawTab && hashToPage[rawTab]) {
        return hashToPage[rawTab];
      }
    } catch (_) {}
    return "space";
  }

  function syncUrlForPage(page, { replace = false } = {}) {
    const targetHash = pageToHash[page];
    if (!targetHash) return;
    if (window.location.hash === targetHash && window.history.state?.page === page) return;
    try {
      const method = replace ? "replaceState" : "pushState";
      if (typeof window.history?.[method] === "function") {
        if (window.location.hash === targetHash) {
          window.history.replaceState({ page }, "", targetHash);
        } else {
          window.history[method]({ page }, "", targetHash);
        }
        return;
      }
    } catch (_) {}
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  }

  function syncNavActiveState(page = currentPage) {
    const user = readUser();
    const isAdmin = user?.role === "admin";
    if (otherTab) otherTab.hidden = !isAdmin;
    document.querySelectorAll(".main-tab").forEach((tab) => {
      const pageKey = tab.dataset.page;
      const mod = modules[pageKey];
      if (mod && pageKey !== "other") {
        tab.textContent = isAdmin ? mod.adminTitle : mod.title;
      }
      const active = pageKey === page;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-current", active ? "page" : "false");
    });
  }

  function navigateFrame(src) {
    try {
      if (frame.contentWindow && frame.contentWindow.location) {
        frame.contentWindow.location.replace(src);
        return;
      }
    } catch (_) {}
    frame.src = src;
  }

  function updateView() {
    const user = readUser();
    if (currentPage !== "schedule" || user?.role !== "student") frame.style.height = "";
    const isAdmin = user?.role === "admin";
    if (otherTab) otherTab.hidden = !isAdmin;
    if (currentPage === "other" && !isAdmin) {
      currentPage = "space";
      syncUrlForPage("space", { replace: true });
    }

    const module = modules[currentPage];
    syncNavActiveState(currentPage);

    if (module.requiresAdmin && user?.role !== "admin") {
      currentPage = "space";
      syncUrlForPage("space", { replace: true });
      updateView();
      return;
    }

    if (module.requiresLogin && !user) {
      frame.hidden = true;
      if (otherPanel) otherPanel.hidden = true;
      accessCard.hidden = false;
      accessTitle.textContent =
        currentPage === "booking"
          ? "登入後即可預約空間與物品"
          : currentPage === "other"
            ? "登入後即可使用其他功能"
            : "登入後即可使用志願排課系統";
      accessDescription.textContent = "此功能需要使用校務帳號登入。管院空間查詢仍可免登入瀏覽教室、平面圖與 360° 全景。";
      return;
    }

    if (currentPage === "other") {
      frame.hidden = true;
      accessCard.hidden = true;
      if (otherPanel) otherPanel.hidden = false;
      window.dispatchEvent(new CustomEvent("other-panel-opened", { detail: { user } }));
      return;
    }

    if (otherPanel) otherPanel.hidden = true;
    accessCard.hidden = true;
    frame.hidden = false;
    frame.title = isAdmin ? (module.adminTitle || module.title) : module.title;
    if (frame.dataset.page !== currentPage) {
      frame.dataset.page = currentPage;
      navigateFrame(module.src);
    } else if (currentPage === "booking" && pendingRoomSelection) {
      sendRoomSelection();
    } else if (currentPage === "booking" && pendingBookingLocate) {
      sendPendingBookingLocate();
    }
  }

  function sendPendingBookingLocate() {
    if (!pendingBookingLocate || currentPage !== "booking" || !frame.contentWindow) return;
    frame.contentWindow.postMessage(
      {
        type: "ncnu:locate-booking-row",
        bookingId: pendingBookingLocate.bookingId,
      },
      location.protocol === "file:" ? "*" : location.origin,
    );
    pendingBookingLocate = null;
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
    syncUrlForPage("booking");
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

  function selectPage(page, { updateHistory = true, replaceHistory = false } = {}) {
    if (!modules[page]) return;
    const targetPage = modules[page].requiresAdmin && readUser()?.role !== "admin" ? "space" : page;
    currentPage = targetPage;
    if (updateHistory) {
      syncUrlForPage(targetPage, { replace: replaceHistory });
    }
    updateView();
    refreshReviewNotifications();
  }

  async function markTeacherCourseNotificationRead(notifId) {
    const user = readUser();
    if (!user) return;
    try {
      await fetch(`${apiRoot}/courses/notifications/${encodeURIComponent(notifId)}/read`, {
        method: "PATCH",
        headers: getBookingHeaders(user),
      });
      teacherCourseChangeNotifications = teacherCourseChangeNotifications.map((n) =>
        n.id === notifId ? { ...n, is_read: true } : n,
      );
      renderReviewNotifications();
      renderTeacherCourseChangeToast();
    } catch (_) {}
  }

  async function markAllTeacherCourseNotificationsRead() {
    const user = readUser();
    if (!user || user.role !== "teacher") return;
    try {
      await fetch(`${apiRoot}/courses/notifications/read-all`, {
        method: "PATCH",
        headers: getBookingHeaders(user),
      });
      teacherCourseChangeNotifications = teacherCourseChangeNotifications.map((n) => ({ ...n, is_read: true }));
    } catch (_) {}
  }

  async function deleteAllTeacherCourseNotifications() {
    const user = readUser();
    if (!user || user.role !== "teacher") return;
    try {
      await fetch(`${apiRoot}/courses/notifications`, {
        method: "DELETE",
        headers: getBookingHeaders(user),
      });
      teacherCourseChangeNotifications = [];
    } catch (_) {}
  }

  notificationToggle.addEventListener("click", (event) => {
    event.stopPropagation();
    reviewNotificationsExpanded = !reviewNotificationsExpanded;
    renderReviewNotifications();
    renderTeacherCourseChangeToast();
  });
  teacherToastCloseBtn?.addEventListener("click", () => {
    teacherCourseToastDismissed = true;
    renderTeacherCourseChangeToast();
  });
  teacherToastAckBtn?.addEventListener("click", async () => {
    teacherCourseToastDismissed = true;
    await markAllTeacherCourseNotificationsRead();
    renderReviewNotifications();
    renderTeacherCourseChangeToast();
  });
  teacherToastViewAllBtn?.addEventListener("click", () => {
    teacherCourseToastDismissed = true;
    reviewNotificationsExpanded = true;
    renderReviewNotifications();
    renderTeacherCourseChangeToast();
  });
  markAllNotificationsRead.addEventListener("click", async (event) => {
    event.stopPropagation();
    if (markAllNotificationsRead.dataset.mode === "delete-all") {
      reviewNotifications.forEach((booking) => {
        reviewDeletedKeys.add(getReviewNotificationKey(booking));
      });
      teacherConflictNotifications.forEach((conflict) => {
        reviewDeletedKeys.add(getTeacherConflictKey(conflict));
      });
      saveReviewDeletedKeys();
      reviewNotifications = [];
      teacherConflictNotifications = [];
      await deleteAllTeacherCourseNotifications();
      renderReviewNotifications();
      renderTeacherCourseChangeToast();
      return;
    }

    reviewNotifications.forEach((booking) => {
      reviewReadKeys.add(getReviewNotificationKey(booking));
    });
    teacherConflictNotifications.forEach((conflict) => {
      reviewReadKeys.add(getTeacherConflictKey(conflict));
    });
    saveReviewReadKeys();
    await markAllTeacherCourseNotificationsRead();
    renderReviewNotifications();
    renderTeacherCourseChangeToast();
  });
  window.addEventListener("ncnu:time-format-changed", () => {
    renderReviewNotifications();
    renderTeacherCourseChangeToast();
  });
  notificationPanel.addEventListener("click", (event) => event.stopPropagation());
  userMenu.addEventListener("mouseenter", () => setUserDetailsOpen(true));
  userMenu.addEventListener("mouseleave", () => {
    if (!userPopoverPinned) setUserDetailsOpen(false);
  });
  userMenu.addEventListener("focusin", () => setUserDetailsOpen(true));
  userMenu.addEventListener("focusout", (event) => {
    if (!userMenu.contains(event.relatedTarget)) {
      userPopoverPinned = false;
      setUserDetailsOpen(false);
    }
  });
  userMenuToggle.addEventListener("click", (event) => {
    event.stopPropagation();
    userPopoverPinned = !userPopoverPinned;
    setUserDetailsOpen(userPopoverPinned);
  });
  userDetailsPanel.addEventListener("click", (event) => event.stopPropagation());
  document.addEventListener("click", (event) => {
    if (!notificationShell.contains(event.target) && reviewNotificationsExpanded) {
      reviewNotificationsExpanded = false;
      renderReviewNotifications();
    }
    if (!userMenu.contains(event.target)) {
      userPopoverPinned = false;
      setUserDetailsOpen(false);
    }
  });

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
    syncUrlForPage("space", { replace: true });
    setAuthUI(null);
    updateView();
    window.dispatchEvent(new CustomEvent("auth-state-changed", { detail: null }));
  });
  authModal.addEventListener("click", (event) => {
    if (event.target === authModal) closeAuth();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!authModal.hidden) closeAuth();
    reviewNotificationsExpanded = false;
    renderReviewNotifications();
    userPopoverPinned = false;
    setUserDetailsOpen(false);
  });

  frame.addEventListener("load", () => {
    sendRoomSelection();
    sendPendingBookingLocate();
    refreshReviewNotifications();
  });
  window.addEventListener("auth-state-changed", (event) => {
    const authState = event.detail;
    const user =
      authState?.user ||
      (authState && (authState.id != null || authState.username) ? authState : readUser());
    if (typeof authState?.token === "string") sessionToken = authState.token;
    setAuthUI(user);
    if (pendingRoomSelection) pendingRoomSelection.userInfo = getUserInfo(user);
    closeAuth();
    updateView();
    refreshReviewNotifications();
  });
  window.addEventListener("storage", (event) => {
    if (event.key?.startsWith("ncnu-review-notifications-read:")) {
      const user = readUser();
      if (user && event.key === getReviewReadStorageKey(user)) {
        reviewReadKeys = loadReviewReadKeys(user);
        renderReviewNotifications();
      }
      return;
    }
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
    if (!user && modules[currentPage].requiresLogin) {
      currentPage = "space";
      syncUrlForPage("space", { replace: true });
    }
    updateView();
    refreshReviewNotifications();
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
    } else if (
      event.data?.type === "ncnu:locate-booking" ||
      (event.data?.type === "navigate" && event.data?.tab === "space-management")
    ) {
      const bookingId = event.data.bookingId == null ? "" : String(event.data.bookingId).trim();
      if (bookingId) {
        pendingBookingLocate = { bookingId, timestamp: Date.now() };
      }
      currentPage = "booking";
      syncUrlForPage("booking");
      if (!readUser()) openAuth();
      updateView();
    } else if (event.data?.type === "ncnu:auth-required") {
      currentPage = "schedule";
      syncUrlForPage("schedule", { replace: true });
      updateView();
      openAuth();
    } else if (event.data?.type === "ncnu:schedule-content-height") {
      const height = Number(event.data.height);
      if (currentPage === "schedule" && readUser()?.role === "student" && Number.isFinite(height) && height > 0) {
        frame.style.height = `${Math.ceil(height)}px`;
      }
    } else if (event.data?.type === "ncnu:logout") {
      document.getElementById("logout").click();
    } else if (event.data?.type === "ncnu:schedule-updated") {
      refreshReviewNotifications();
    }
  });
  window.addEventListener("admin-pending-users-updated", (event) => {
    const user = readUser();
    adminPendingUsers = user?.role === "admin" && Array.isArray(event.detail?.users)
      ? event.detail.users
      : [];
    renderReviewNotifications();
  });
  window.addEventListener("focus", refreshReviewNotifications);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshReviewNotifications();
  });

  function restorePageFromUrl() {
    currentPage = getPageFromUrl();
    syncNavActiveState(currentPage);
    updateView();
    refreshReviewNotifications();
  }

  window.addEventListener("popstate", restorePageFromUrl);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted || getPageFromUrl() !== currentPage) {
      restorePageFromUrl();
    } else {
      syncNavActiveState(currentPage);
    }
  });

  pendingRoomSelection = readPendingBookingRoom();
  sessionToken = readToken();
  currentPage = pendingRoomSelection ? "booking" : getPageFromUrl();
  if (pendingRoomSelection) {
    syncUrlForPage("booking", { replace: true });
  } else if (!window.location.hash && !new URLSearchParams(window.location.search).get("tab")) {
    syncUrlForPage(currentPage, { replace: true });
  }
  setAuthUI(readUser());
  frame.dataset.page = "space";
  syncNavActiveState(currentPage);
  updateView();
  refreshReviewNotifications();
  if (pendingRoomSelection && !readUser()) openAuth();
})();
