const API_ROOT = window.location.protocol === "file:" ? "http://127.0.0.1:8000/api" : "/api";
const COURSE_API = `${API_ROOT}/courses`;
const CLASSROOM_OPTIONS_API = `${API_ROOT}/options`;
let SEMESTER_NAME = "115-1 學期";
let SEMESTER_START_DATE = "2026-09-06";
let SEMESTER_WEEK_COUNT = 18;
let SEMESTER_END_DATE = "2027-01-09";
let ALL_SEMESTER_SETTINGS = [];
const LUNCH_BREAK_MESSAGE = "12:00 - 13:30 午間時段僅開放借用，不開放排課";
const CLASSROOM_SPECIAL_PURPOSES = ["階梯教室", "電腦教室", "個案教室", "視聽教室", "多媒體教室", "討論室", "研討室", "會議室", "實驗室"];
const LESSON_PERIODS = [
  { code: "A", start: "08:10", end: "09:00" },
  { code: "B", start: "09:10", end: "10:00" },
  { code: "C", start: "10:10", end: "11:00" },
  { code: "D", start: "11:10", end: "12:00" },
  { code: "E", start: "13:30", end: "14:20" },
  { code: "F", start: "14:30", end: "15:20" },
  { code: "G", start: "15:30", end: "16:20" },
  { code: "H", start: "16:30", end: "17:20" },
  { code: "I", start: "17:30", end: "18:20" },
  { code: "J", start: "18:30", end: "19:20" },
  { code: "K", start: "19:30", end: "20:20" },
  { code: "L", start: "20:30", end: "21:20" },
];
function loadStoredUser() {
  try {
    const user = JSON.parse(localStorage.getItem("currentUser"));
    return user && typeof user === "object" ? user : null;
  } catch (error) {
    console.error("無法讀取登入使用者資料", error);
    return null;
  }
}

let currentUser = loadStoredUser();

let is24Hour = (window.NcnuTimeFormat?.getTimeFormat() ?? localStorage.getItem("scheduleTimeFormat")) !== "12";
let scheduleEvents = [];
let conflictingEventIds = new Set();
let scheduleWeekDate = new Date();
let scheduleMonthDate = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let activeScheduleView = "week";
let activeCalendarStatusFilter = "all";
let activeTableStatusFilter = "all";
let isLegendDetailOpen = false;
let editingCourse = null;
let allTeachers = [];
let allClassrooms = [];
let classroomLoadState = "loading";
let studentContentObserver = null;
let studentHeightReportPending = false;
let courseLookupTimer = null;
let courseLookupSeq = 0;
let lastLookedUpCourseCode = "";

function normalizeHalfWidthCourseCode(raw) {
  return String(raw || "")
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/\u3000/g, "")
    .replace(/[^\x21-\x7E]/g, "")
    .slice(0, 20);
}

function setCourseCodeHint(text) {
  const hint = document.getElementById("course-code-hint");
  if (!hint) return;
  if (!text) {
    hint.textContent = "";
    hint.classList.add("hidden");
    return;
  }
  hint.textContent = text;
  hint.classList.remove("hidden");
}

function applyCourseLookupResult(course) {
  if (!course || typeof course !== "object") return;
  const courseNameInput = document.getElementById("course-name");
  if (courseNameInput && course.course_name) {
    courseNameInput.value = course.course_name;
  }

  if (currentUser?.role === "admin") {
    const teacherVal = course.teacher_username || (course.teacher_id != null ? String(course.teacher_id) : "");
    const teacherInput = document.getElementById("teacher-id");
    const teacherSelect = document.getElementById("teacher-select");
    if (teacherVal && teacherInput) {
      teacherInput.value = teacherVal;
      if (teacherSelect) {
        teacherSelect.value = Array.from(teacherSelect.options).some((opt) => opt.value === teacherVal)
          ? teacherVal
          : "";
      }
    }
  }

  const classroomSearch = document.getElementById("classroom-search");
  const classroomIdInput = document.getElementById("classroom-id");
  if (classroomIdInput && classroomSearch && course.classroom_id != null) {
    const matchedRoom = allClassrooms.find((room) => String(room.id) === String(course.classroom_id));
    classroomIdInput.value = String(course.classroom_id);
    classroomSearch.value = matchedRoom
      ? getClassroomDisplayText(matchedRoom)
      : (course.room_code || "");
  }

  setCourseCodeHint(`已從資料庫帶入「${course.course_name || course.course_code}」資訊，可視需要修改`);
}

function findLocalCourseByCode(code) {
  const target = normalizeHalfWidthCourseCode(code).toLowerCase();
  if (!target) return null;
  for (let i = scheduleEvents.length - 1; i >= 0; i -= 1) {
    const entry = scheduleEvents[i];
    if (!entry || isBookingEvent(entry)) continue;
    const entryCode = normalizeHalfWidthCourseCode(entry.course_code || "").toLowerCase();
    if (entryCode === target) {
      const matchedTeacher = allTeachers.find((t) => String(t.id) === String(entry.teacher_id));
      return {
        course_code: entry.course_code,
        course_name: entry.course_name,
        teacher_id: entry.teacher_id,
        teacher_username: matchedTeacher?.username || null,
        classroom_id: entry.classroom_id ?? null,
        room_code: entry.room_code || entry.classroom || null,
      };
    }
  }
  return null;
}

async function lookupAndAutofillCourseCode(rawCode, { force = false } = {}) {
  const code = normalizeHalfWidthCourseCode(rawCode);
  if (!code) {
    lastLookedUpCourseCode = "";
    setCourseCodeHint("");
    return;
  }
  if (!force && code === lastLookedUpCourseCode) return;
  lastLookedUpCourseCode = code;

  const seq = ++courseLookupSeq;
  try {
    const token = localStorage.getItem("authToken") || localStorage.getItem("token");
    const res = await fetch(`${COURSE_API}/lookup?course_code=${encodeURIComponent(code)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (seq !== courseLookupSeq) return;
    if (res.ok) {
      const data = await res.json();
      if (seq !== courseLookupSeq) return;
      if (data?.found && data.course) {
        applyCourseLookupResult(data.course);
        return;
      }
      setCourseCodeHint("");
      return;
    }
  } catch (_) {
    if (seq !== courseLookupSeq) return;
  }

  const localMatch = findLocalCourseByCode(code);
  if (localMatch) {
    applyCourseLookupResult(localMatch);
  } else {
    setCourseCodeHint("");
  }
}

// 初始化頁面
document.addEventListener("DOMContentLoaded", () => {
  if (!currentUser) {
    if (window.parent !== window) {
      window.parent.postMessage(
        { type: "ncnu:auth-required" },
        window.location.protocol === "file:" || location.origin === "null" ? "*" : location.origin
      );
    } else {
      window.location.replace("index.html");
    }
    return;
  }
  applyRoleUI();
  loadSemesterSettings().then(() => {
    renderWeekPickerOptions();
    initRecurringWeekSelection();
    updateCalendarControls();
  });
  initPeriodTimeSelects();
  initClassroomAutocomplete();
  document.querySelectorAll("#timeFormatSegmented [data-format]").forEach((button) => {
    button.addEventListener("click", () => setTimeFormat(button.dataset.format));
  });
  document.getElementById("calendar-prev").addEventListener("click", () => navigateCalendar(-1));
  document.getElementById("calendar-next").addEventListener("click", () => navigateCalendar(1));
  document.getElementById("calendar-today").addEventListener("click", goToToday);
  document.getElementById("teacher-select")?.addEventListener("change", (event) => {
    const teacherInput = document.getElementById("teacher-id");
    if (teacherInput && event.target.value) {
      teacherInput.value = event.target.value;
    }
  });
  document.getElementById("teacher-id")?.addEventListener("input", (event) => {
    const teacherSelect = document.getElementById("teacher-select");
    if (!teacherSelect) return;
    const val = event.target.value.trim();
    teacherSelect.value = Array.from(teacherSelect.options).some((opt) => opt.value === val) ? val : "";
  });
  const courseCodeInput = document.getElementById("course-code");
  if (courseCodeInput) {
    let isCourseCodeComposing = false;
    const syncCourseCodeInput = (triggerLookup = false) => {
      const prev = courseCodeInput.value;
      const next = normalizeHalfWidthCourseCode(prev);
      if (prev !== next) {
        const start = courseCodeInput.selectionStart ?? next.length;
        const removedBeforeCursor = prev.slice(0, start).length - normalizeHalfWidthCourseCode(prev.slice(0, start)).length;
        courseCodeInput.value = next;
        const nextCursor = Math.max(0, start - removedBeforeCursor);
        try {
          courseCodeInput.setSelectionRange(nextCursor, nextCursor);
        } catch (_) {}
      }
      if (triggerLookup) {
        clearTimeout(courseLookupTimer);
        lookupAndAutofillCourseCode(next);
      } else {
        clearTimeout(courseLookupTimer);
        if (!next) {
          lastLookedUpCourseCode = "";
          setCourseCodeHint("");
        } else {
          courseLookupTimer = setTimeout(() => {
            lookupAndAutofillCourseCode(next);
          }, 260);
        }
      }
    };
    courseCodeInput.addEventListener("compositionstart", () => {
      isCourseCodeComposing = true;
    });
    courseCodeInput.addEventListener("compositionend", () => {
      isCourseCodeComposing = false;
      syncCourseCodeInput(false);
    });
    courseCodeInput.addEventListener("input", (event) => {
      if (isCourseCodeComposing || event.isComposing) return;
      syncCourseCodeInput(false);
    });
    courseCodeInput.addEventListener("paste", () => {
      requestAnimationFrame(() => syncCourseCodeInput(true));
    });
    courseCodeInput.addEventListener("change", () => syncCourseCodeInput(true));
    courseCodeInput.addEventListener("blur", () => syncCourseCodeInput(true));
  }
  document.getElementById("cancel-course-edit").addEventListener("click", resetCourseForm);
  document.querySelectorAll(".calendar-view-btn").forEach((button) => {
    button.addEventListener("click", () => setScheduleView(button.dataset.view));
  });
  document.querySelectorAll("#calendar-legend [data-status-filter]").forEach((button) => {
    button.addEventListener("click", () => toggleLegendStatusFilter(button.dataset.statusFilter));
  });
  document.getElementById("table-status-trigger")?.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleTableStatusMenu();
  });
  document.querySelectorAll("#table-status-menu [data-table-status]").forEach((button) => {
    button.addEventListener("click", () => {
      setTableStatusFilter(button.dataset.tableStatus || "all");
      closeTableStatusMenu();
    });
  });
  document.addEventListener("click", (event) => {
    const menu = document.getElementById("table-status-menu");
    const trigger = document.getElementById("table-status-trigger");
    if (!menu || menu.classList.contains("hidden")) return;
    if (!menu.contains(event.target) && !trigger?.contains(event.target)) {
      closeTableStatusMenu();
    }
  });
  window.addEventListener("resize", closeTableStatusMenu);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeTableStatusMenu();
  });
  document.getElementById("legend-show-all-btn")?.addEventListener("click", () => {
    setCalendarStatusFilter("all", { openPanel: false });
  });
  document.getElementById("legend-close-btn")?.addEventListener("click", () => {
    isLegendDetailOpen = false;
    renderLegendDetailPanel();
  });
  document.getElementById("export-schedule-xlsx")?.addEventListener("click", handleExportButtonClick);
  document.querySelectorAll("#exportScopeModal [data-export-scope]").forEach((button) => {
    button.addEventListener("click", () => {
      const scope = button.dataset.exportScope || "all";
      closeExportScopeModal();
      exportScheduleToXlsx(scope);
    });
  });
  document.getElementById("exportScopeCancel")?.addEventListener("click", closeExportScopeModal);
  document.getElementById("exportScopeModal")?.addEventListener("click", (event) => {
    if (event.target?.id === "exportScopeModal") closeExportScopeModal();
  });
  document.getElementById("bookingDetailClose")?.addEventListener("click", closeBookingDetailModal);
  document.getElementById("bookingDetailModal")?.addEventListener("click", (event) => {
    if (event.target?.id === "bookingDetailModal") closeBookingDetailModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeExportScopeModal();
      closeBookingDetailModal();
    }
  });
  updateTimeFormatButton();
  renderWeekGrid();
  renderMonthGrid();
  setScheduleView("week");
  loadClassrooms();
  loadAllScheduleData();
});

// 顯示浮動提示訊息
function showToast(msg, isError = false) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.style.background = isError ? "#D38882" : "#7F988D";
  toast.style.display = "block";
  const displayDuration = Math.max(3200, Math.min(12000, 3200 + msg.length * 35));
  setTimeout(() => {
    toast.style.display = "none";
  }, displayDuration);
}

function reportStudentContentHeight() {
  if (currentUser?.role !== "student" || window.parent === window || studentHeightReportPending) return;
  studentHeightReportPending = true;
  requestAnimationFrame(() => {
    studentHeightReportPending = false;
    const height = Math.ceil(Math.max(document.body.scrollHeight, document.documentElement.scrollHeight));
    window.parent.postMessage(
      { type: "ncnu:schedule-content-height", height },
      location.protocol === "file:" ? "*" : location.origin,
    );
  });
}

function updateStudentContentObserver() {
  const isEmbeddedStudent = currentUser?.role === "student" && window.parent !== window;
  if (!isEmbeddedStudent) {
    studentContentObserver?.disconnect();
    studentContentObserver = null;
    return;
  }
  if (!studentContentObserver && typeof ResizeObserver !== "undefined") {
    studentContentObserver = new ResizeObserver(reportStudentContentHeight);
    studentContentObserver.observe(document.body);
  }
  reportStudentContentHeight();
}

function timeToMinutes(value) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function getPeriodLabelText(period, isEnd = false) {
  return `${period.code} (${isEnd ? period.end : period.start})`;
}

function setTimeSelectValue(selectEl, timeStr, isEnd = false) {
  if (!selectEl || !timeStr) return;
  const normalized = String(timeStr).slice(0, 5);
  const exact = Array.from(selectEl.options).find((opt) => opt.value === normalized);
  if (exact) {
    selectEl.value = normalized;
    return;
  }

  const targetMins = timeToMinutes(normalized);
  const matchedPeriod = isEnd
    ? LESSON_PERIODS.find((p) => timeToMinutes(p.end) >= targetMins) || LESSON_PERIODS[LESSON_PERIODS.length - 1]
    : LESSON_PERIODS.find((p) => timeToMinutes(p.start) <= targetMins && timeToMinutes(p.end) >= targetMins) ||
      LESSON_PERIODS.find((p) => timeToMinutes(p.start) >= targetMins) ||
      LESSON_PERIODS[0];

  if (matchedPeriod) {
    selectEl.value = isEnd ? matchedPeriod.end : matchedPeriod.start;
  }
}

function syncEndTimeOptions() {
  const startSelect = document.getElementById("start-time");
  const endSelect = document.getElementById("end-time");
  if (!startSelect || !endSelect) return;

  const startMins = timeToMinutes(startSelect.value);
  let firstValidValue = "";
  Array.from(endSelect.options).forEach((opt) => {
    const isValid = timeToMinutes(opt.value) > startMins;
    opt.disabled = !isValid;
    if (isValid && !firstValidValue) firstValidValue = opt.value;
  });

  if (!endSelect.value || timeToMinutes(endSelect.value) <= startMins) {
    if (firstValidValue) endSelect.value = firstValidValue;
  }
}

function initPeriodTimeSelects() {
  const startSelect = document.getElementById("start-time");
  const endSelect = document.getElementById("end-time");
  if (!startSelect || !endSelect) return;

  startSelect.replaceChildren();
  endSelect.replaceChildren();

  LESSON_PERIODS.forEach((period) => {
    const startOpt = document.createElement("option");
    startOpt.value = period.start;
    startOpt.textContent = getPeriodLabelText(period, false);
    if (period.code === "B") startOpt.defaultSelected = true;
    startSelect.appendChild(startOpt);

    const endOpt = document.createElement("option");
    endOpt.value = period.end;
    endOpt.textContent = getPeriodLabelText(period, true);
    if (period.code === "D") endOpt.defaultSelected = true;
    endSelect.appendChild(endOpt);
  });

  startSelect.value = "09:10";
  endSelect.value = "12:00";
  syncEndTimeOptions();
  startSelect.addEventListener("change", () => {
    syncEndTimeOptions();
    if (overlapsLunchBreak(startSelect.value, endSelect.value)) {
      showToast(LUNCH_BREAK_MESSAGE, true);
    }
  });
  endSelect.addEventListener("change", () => {
    if (overlapsLunchBreak(startSelect.value, endSelect.value)) {
      showToast(LUNCH_BREAK_MESSAGE, true);
    }
  });
}

function overlapsLunchBreak(startTime, endTime) {
  return timeToMinutes(startTime) < 13 * 60 + 30 && timeToMinutes(endTime) > 12 * 60;
}

function getClassroomDisplayText(classroom) {
  const roomCode = classroom.room_code || `教室 ${classroom.id}`;
  const roomName = String(classroom.name || "");
  const specialPurpose = CLASSROOM_SPECIAL_PURPOSES.find((purpose) => roomName.includes(purpose));
  return specialPurpose ? `${roomCode} (${specialPurpose})` : roomCode;
}

function getClassroomAutocompleteFields() {
  return [{
    wrapperId: "course-classroom-autocomplete",
    inputId: "classroom-search",
    hiddenId: "classroom-id",
    dropdownId: "course-classroom-dropdown",
  }];
}

function initClassroomAutocomplete() {
  const fields = getClassroomAutocompleteFields();
  fields.forEach((field) => {
    const input = document.getElementById(field.inputId);
    const dropdown = document.getElementById(field.dropdownId);
    input.addEventListener("focus", () => renderClassroomSuggestions(field));
    input.addEventListener("input", () => {
      document.getElementById(field.hiddenId).value = "";
      renderClassroomSuggestions(field);
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Escape") hideClassroomSuggestions(field);
    });
    dropdown.addEventListener("click", (event) => {
      const option = event.target.closest(".classroom-option");
      if (!option) return;
      const classroom = allClassrooms.find((item) => String(item.id) === option.dataset.classroomId);
      if (!classroom) return;

      input.value = getClassroomDisplayText(classroom);
      document.getElementById(field.hiddenId).value = String(classroom.id);
      hideClassroomSuggestions(field);
    });
  });

  document.addEventListener("click", (event) => {
    fields.forEach((field) => {
      const wrapper = document.getElementById(field.wrapperId);
      if (!wrapper.contains(event.target)) hideClassroomSuggestions(field);
    });
  });
}

function renderClassroomSuggestions(field) {
  const input = document.getElementById(field.inputId);
  const dropdown = document.getElementById(field.dropdownId);
  const keyword = input.value.trim().toLowerCase();
  const matches = allClassrooms.filter((classroom) => {
    const searchableText = [
      classroom.room_code,
      classroom.name,
      classroom.floor,
    ].map((value) => String(value ?? "").toLowerCase()).join(" ");
    const displayText = getClassroomDisplayText(classroom).toLowerCase();
    return !keyword || searchableText.includes(keyword) || displayText.includes(keyword);
  });

  dropdown.replaceChildren();
  if (matches.length === 0) {
    const emptyMessage = document.createElement("div");
    emptyMessage.className = "classroom-empty";
    emptyMessage.textContent = classroomLoadState === "loading"
      ? "教室清單載入中..."
      : classroomLoadState === "error"
        ? "教室清單載入失敗"
        : "找不到符合的教室";
    dropdown.appendChild(emptyMessage);
  } else {
    matches.forEach((classroom) => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "classroom-option";
      option.setAttribute("role", "option");
      option.dataset.classroomId = String(classroom.id);

      const label = document.createElement("span");
      label.className = "classroom-option-label";
      label.textContent = getClassroomDisplayText(classroom);

      const meta = document.createElement("small");
      meta.className = "classroom-option-meta";
      const floorValue = classroom.floor === null || classroom.floor === undefined
        ? ""
        : String(classroom.floor).trim();
      const floor = !floorValue
        ? "樓層未提供"
        : /^\d+$/.test(floorValue)
          ? `${floorValue}F`
          : floorValue;
      const capacity = classroom.capacity === null || classroom.capacity === undefined
        ? "人數未提供"
        : `${classroom.capacity}人`;
      meta.textContent = `${floor} · ${capacity}`;
      option.append(label, meta);
      dropdown.appendChild(option);
    });
  }

  dropdown.classList.add("is-open");
  input.setAttribute("aria-expanded", "true");
}

function hideClassroomSuggestions(field) {
  const dropdown = document.getElementById(field.dropdownId);
  const input = document.getElementById(field.inputId);
  dropdown.classList.remove("is-open");
  input.setAttribute("aria-expanded", "false");
}

async function loadClassrooms() {
  try {
    const response = await fetch(CLASSROOM_OPTIONS_API);
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || "教室清單載入失敗");
    if (!Array.isArray(data.classrooms)) throw new Error("後端未回傳有效的教室清單");

    const floorRank = (floorValue) => {
      const normalized = String(floorValue || "").trim().toUpperCase();
      if (normalized === "B1") return 0;
      const parsed = Number.parseInt(normalized.replace(/F$/i, ""), 10);
      return Number.isNaN(parsed) ? 99 : parsed;
    };
    allTeachers = Array.isArray(data.teachers) ? data.teachers.slice() : [];
    renderTeacherSelectOptions();
    allClassrooms = data.classrooms.slice().sort((left, right) =>
      floorRank(left.floor) - floorRank(right.floor) ||
      String(left.room_code).localeCompare(String(right.room_code), "zh-Hant", { numeric: true, sensitivity: "base" }));
    classroomLoadState = "ready";
    getClassroomAutocompleteFields().forEach((field) => {
      if (document.activeElement.id === field.inputId) renderClassroomSuggestions(field);
    });
  } catch (error) {
    classroomLoadState = "error";
    getClassroomAutocompleteFields().forEach((field) => {
      if (document.activeElement.id === field.inputId) renderClassroomSuggestions(field);
    });
    showToast(error.message || "無法載入教室清單，請確認後端伺服器", true);
  }
}

function renderTeacherSelectOptions() {
  const select = document.getElementById("teacher-select");
  if (!select) return;
  const currentValue = document.getElementById("teacher-id")?.value.trim() || "";
  select.replaceChildren();

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = allTeachers.length ? "請選擇授課教師（或下方手動輸入編號）" : "載入教師清單中...";
  select.appendChild(placeholder);

  allTeachers.forEach((teacher) => {
    const option = document.createElement("option");
    option.value = teacher.username || String(teacher.id);
    option.textContent = teacher.username ? `${teacher.name} (${teacher.username})` : teacher.name;
    select.appendChild(option);
  });

  if (currentValue && Array.from(select.options).some((opt) => opt.value === currentValue)) {
    select.value = currentValue;
  }
}

function getCurrentTeacherCode() {
  if (!currentUser) return "";
  return String(
    currentUser.teacher_id ||
    currentUser.account ||
    currentUser.username ||
    currentUser.id ||
    ""
  ).trim();
}

// 依據登入身分調整畫面權限與欄位
function applyRoleUI() {
  const roleLabels = { student: "學生", teacher: "老師", admin: "管理員", user: "使用者" };
  document.getElementById("user-info").textContent = `${currentUser.name || currentUser.username}`;
  document.getElementById("user-role-badge").textContent = roleLabels[currentUser.role] || currentUser.role;

  const isAdmin = currentUser.role === "admin";
  const isTeacher = currentUser.role === "teacher";
  const isStudent = currentUser.role === "student";
  document.body.classList.toggle("student-view", isStudent);
  updateStudentContentObserver();
  document.getElementById("schedule-sidebar").classList.toggle("hidden", isStudent);
  document.getElementById("course-list-card").classList.toggle("hidden", isStudent);
  document.getElementById("conflict-panel").classList.toggle("hidden", isStudent);
  document.getElementById("recurring-schedule-section").classList.toggle("hidden", !isTeacher && !isAdmin);
  document.getElementById("course-list-title").textContent = isAdmin
    ? "全院課程"
    : isTeacher ? "我的排課與志願紀錄" : "課程清單";
  if (!isTeacher && !isAdmin) resetRecurringWeekSelection();

  // 學生僅能瀏覽日曆，隱藏新增表單與衝突明細；僅學生隱藏圖例「志願待審」
  document.getElementById("form-card").classList.toggle("hidden", !isAdmin && !isTeacher);
  document.getElementById("conflict-list").classList.toggle("hidden", !isAdmin);
  const pendingLegendBtn = document.querySelector('#calendar-legend [data-status-filter="pending"]');
  if (pendingLegendBtn) {
    pendingLegendBtn.classList.toggle("hidden", !isAdmin && !isTeacher);
  }
  if (!isAdmin && !isTeacher && activeCalendarStatusFilter === "pending") {
    activeCalendarStatusFilter = "all";
    isLegendDetailOpen = false;
    syncStatusFilterUI();
  }

  const dragHint = document.getElementById("drag-hint");
  if (dragHint) {
    if (isAdmin) {
      dragHint.textContent = "（管理員模式：可直接拖曳課表調整時段或點擊編輯）";
    } else if (isTeacher || currentUser?.role === "faculty") {
      dragHint.textContent = "（可登記志願排課，已排定課程如需異動請洽管理員）";
    } else {
      dragHint.textContent = "（僅供檢視課表與空間使用狀況）";
    }
  }

  const teacherSelect = document.getElementById("teacher-select");
  const teacherIdInput = document.getElementById("teacher-id");
  const teacherIdLabel = document.getElementById("teacher-id-label");
  if (isTeacher) {
    document.getElementById("form-title").textContent = "教師登記排課志願";
    document.getElementById("submit-course-btn").textContent = "送出志願登記";
    if (teacherIdLabel) teacherIdLabel.textContent = "教師編號";
    if (teacherIdInput) {
      teacherIdInput.value = getCurrentTeacherCode();
      teacherIdInput.readOnly = true;
      teacherIdInput.setAttribute("aria-readonly", "true");
      teacherIdInput.classList.add("input-locked");
    }
    teacherSelect?.classList.add("hidden");
  } else if (isAdmin) {
    document.getElementById("form-title").textContent = "管理員直接指派排課";
    document.getElementById("submit-course-btn").textContent = "確認並排入課表";
    if (teacherIdLabel) teacherIdLabel.textContent = "授課教師";
    if (teacherIdInput) {
      teacherIdInput.readOnly = false;
      teacherIdInput.removeAttribute("aria-readonly");
      teacherIdInput.classList.remove("input-locked");
    }
    teacherSelect?.classList.remove("hidden");
  }
}

function logout() {
  if (window.parent !== window) {
    window.parent.postMessage(
      { type: "ncnu:logout" },
      window.location.protocol === "file:" || location.origin === "null" ? "*" : location.origin
    );
    return;
  }
  localStorage.removeItem("currentUser");
  localStorage.removeItem("authToken");
  localStorage.removeItem("token");
  window.location.replace("index.html");
}

function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function resetRecurringWeekSelection() {
  document.getElementById("full-semester-checkbox").checked = false;
  document.querySelectorAll('input[name="schedule-week"]').forEach((input) => {
    input.checked = false;
  });
}

function computeSemesterEndDate(startDateStr, totalWeeks) {
  const [y, m, d] = startDateStr.split("-").map(Number);
  return localDateString(new Date(y, m - 1, d + totalWeeks * 7 - 1));
}

function applySemesterSettings(setting) {
  if (!setting || typeof setting !== "object") return;
  if (typeof setting.semester_name === "string" && setting.semester_name.trim()) {
    SEMESTER_NAME = setting.semester_name.trim();
  }
  if (typeof setting.start_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(setting.start_date)) {
    SEMESTER_START_DATE = setting.start_date;
  }
  const weeks = Number(setting.total_weeks);
  if (Number.isInteger(weeks) && weeks >= 1 && weeks <= 30) {
    SEMESTER_WEEK_COUNT = weeks;
  }
  SEMESTER_END_DATE = computeSemesterEndDate(SEMESTER_START_DATE, SEMESTER_WEEK_COUNT);
  if (Array.isArray(setting.semesters)) {
    ALL_SEMESTER_SETTINGS = setting.semesters.filter(
      (item) => item && typeof item.semester_name === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.start_date || "")
    );
  } else if (ALL_SEMESTER_SETTINGS.length === 0) {
    ALL_SEMESTER_SETTINGS = [{
      semester_name: SEMESTER_NAME,
      start_date: SEMESTER_START_DATE,
      total_weeks: SEMESTER_WEEK_COUNT,
    }];
  }
}

async function loadSemesterSettings() {
  try {
    const res = await fetch(`${COURSE_API}/semester-settings`);
    if (res.ok) {
      const data = await res.json();
      applySemesterSettings(data);
      return;
    }
  } catch (_) {}
  try {
    const cached = JSON.parse(localStorage.getItem("ncnuSemesterSetting") || "null");
    if (cached) applySemesterSettings(cached);
  } catch (_) {}
}

function renderWeekPickerOptions() {
  const picker = document.querySelector(".week-picker");
  const fullLabel = document.querySelector('label[for="full-semester-checkbox"] span, .semester-toggle span');
  if (fullLabel) {
    fullLabel.textContent = `全學期（第 1～${SEMESTER_WEEK_COUNT} 週）`;
  }
  if (!picker) return;
  picker.replaceChildren();
  for (let w = 1; w <= SEMESTER_WEEK_COUNT; w += 1) {
    const lbl = document.createElement("label");
    lbl.className = "week-option";
    lbl.title = `第 ${w} 週`;
    const input = document.createElement("input");
    input.type = "checkbox";
    input.name = "schedule-week";
    input.value = String(w);
    const span = document.createElement("span");
    span.textContent = `${w} 週`;
    lbl.append(input, span);
    picker.appendChild(lbl);
  }
}

function initRecurringWeekSelection() {
  const fullSemester = document.getElementById("full-semester-checkbox");
  const weekInputs = Array.from(document.querySelectorAll('input[name="schedule-week"]'));
  if (!fullSemester) return;
  fullSemester.checked = false;
  fullSemester.onchange = () => {
    weekInputs.forEach((input) => {
      input.checked = fullSemester.checked;
    });
  };
  weekInputs.forEach((input) => {
    input.addEventListener("change", () => {
      fullSemester.checked = weekInputs.length > 0 && weekInputs.every((weekInput) => weekInput.checked);
    });
  });
}

function getSelectedWeeks() {
  return Array.from(document.querySelectorAll('input[name="schedule-week"]:checked'))
    .map((input) => Number(input.value))
    .sort((a, b) => a - b);
}

function getSemesterDates(selectedWeeks, anchorDate) {
  const [anchorYear, anchorMonth, anchorDay] = anchorDate.split("-").map(Number);
  const weekday = new Date(anchorYear, anchorMonth - 1, anchorDay).getDay();
  const weekdayOffset = weekday;
  const [startYear, startMonth, startDay] = SEMESTER_START_DATE.split("-").map(Number);

  return selectedWeeks.map((week) => localDateString(
    new Date(startYear, startMonth - 1, startDay + (week - 1) * 7 + weekdayOffset)
  ));
}

function formatSelectedWeekRange(weeks) {
  const ranges = [];
  let start = weeks[0];
  let end = weeks[0];
  for (const week of weeks.slice(1)) {
    if (week === end + 1) {
      end = week;
    } else {
      ranges.push(start === end ? String(start) : `${start}～${end}`);
      start = end = week;
    }
  }
  ranges.push(start === end ? String(start) : `${start}～${end}`);
  return `第 ${ranges.join("、")} 週`;
}

function getWeekDates(date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - start.getDay());
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start);
    day.setDate(start.getDate() + index);
    return day;
  });
}

function getEventClock(event, key) {
  const props = event.extendedProps || {};
  const directTime = event[`${key}_time`] || props[`${key}_time`];
  if (typeof directTime === "string") return directTime.slice(0, 5);

  const value = event[key] || props[key];
  if (value instanceof Date) {
    return `${String(value.getHours()).padStart(2, "0")}:${String(value.getMinutes()).padStart(2, "0")}`;
  }
  if (typeof value === "string") {
    const match = value.match(/T(\d{2}:\d{2})/);
    return match ? match[1] : value.slice(0, 5);
  }
  return "";
}

function isBookingEvent(event) {
  const props = event.extendedProps || event;
  const title = String(props.course_name || event.course_name || event.title || props.title || "");
  return Boolean(
    event.is_booking ||
    props.is_booking ||
    event.booking_id !== undefined ||
    props.booking_id !== undefined ||
    String(event.id || "").startsWith("booking-") ||
    title.includes("[空間借用]")
  );
}

function getNormalizedCourseStatus(event) {
  const props = event?.extendedProps || event || {};
  const raw = String(props.status ?? event?.status ?? "").trim().toLowerCase();
  if (isBookingEvent(event)) {
    if (raw === "checked_out") return "checked_out";
    if (raw === "approved" || raw === "已核准") return "approved";
    return raw || "pending";
  }
  if (raw === "confirmed" || raw === "approved" || raw === "已核定") return "confirmed";
  return "pending";
}

function getEventFilterCategory(event) {
  if (isBookingEvent(event)) return "booking";
  return getNormalizedCourseStatus(event) === "confirmed" ? "confirmed" : "pending";
}

function matchesCalendarStatusFilter(event) {
  if (getEventFilterCategory(event) === "pending") {
    if (currentUser?.role === "admin") {
      // Admin can see all pending wishes.
    } else if (currentUser?.role === "teacher") {
      const props = event?.extendedProps || event || {};
      const isOwn = String(props.teacher_id ?? event?.teacher_id ?? "") === String(currentUser.id);
      if (!isOwn) return false;
    } else {
      return false;
    }
  }
  if (activeCalendarStatusFilter === "all") return true;
  return getEventFilterCategory(event) === activeCalendarStatusFilter;
}

const STATUS_FILTER_LABELS = {
  all: "全部狀態",
  confirmed: "已核定／已排定課程",
  pending: "志願待審（待審核）",
  booking: "已核准空間借用",
};

function syncStatusFilterUI() {
  document.querySelectorAll("#calendar-legend [data-status-filter]").forEach((button) => {
    const active = button.dataset.statusFilter === activeCalendarStatusFilter;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

const TABLE_STATUS_LABELS = {
  all: "狀態",
  confirmed: "狀態（已核定）",
  pending: "狀態（志願待審）",
  booking: "狀態（空間借用）",
};

function positionTableStatusMenu() {
  const trigger = document.getElementById("table-status-trigger");
  const menu = document.getElementById("table-status-menu");
  if (!trigger || !menu) return;
  const anchorRect = (trigger.closest("th") || trigger).getBoundingClientRect();
  const triggerRect = trigger.getBoundingClientRect();
  const menuWidth = menu.offsetWidth || 276;
  const edge = 12;
  let left = anchorRect.left;
  if (left + menuWidth > window.innerWidth - edge) {
    left = Math.max(edge, anchorRect.right - menuWidth);
  }
  const top = Math.min(window.innerHeight - (menu.offsetHeight || 220) - edge, triggerRect.bottom + 8);
  menu.style.left = `${left}px`;
  menu.style.top = `${Math.max(edge, top)}px`;
}

function openTableStatusMenu() {
  const trigger = document.getElementById("table-status-trigger");
  const menu = document.getElementById("table-status-menu");
  if (!trigger || !menu) return;
  menu.classList.remove("hidden");
  trigger.setAttribute("aria-expanded", "true");
  positionTableStatusMenu();
}

function closeTableStatusMenu() {
  const trigger = document.getElementById("table-status-trigger");
  const menu = document.getElementById("table-status-menu");
  if (!trigger || !menu) return;
  menu.classList.add("hidden");
  trigger.setAttribute("aria-expanded", "false");
}

function toggleTableStatusMenu() {
  const menu = document.getElementById("table-status-menu");
  if (!menu) return;
  if (menu.classList.contains("hidden")) openTableStatusMenu();
  else closeTableStatusMenu();
}

function setTableStatusFilter(filter) {
  activeTableStatusFilter = filter || "all";
  const trigger = document.getElementById("table-status-trigger");
  const label = document.getElementById("table-status-trigger-label");
  if (label) label.textContent = TABLE_STATUS_LABELS[activeTableStatusFilter] || "全部";
  if (trigger) trigger.classList.toggle("is-filtered", activeTableStatusFilter !== "all");
  document.querySelectorAll("#table-status-menu [data-table-status]").forEach((option) => {
    const active = option.dataset.tableStatus === activeTableStatusFilter;
    option.classList.toggle("active", active);
    option.setAttribute("aria-selected", String(active));
  });
  renderCourseTable(scheduleEvents);
}

function renderLegendDetailPanel() {
  const panel = document.getElementById("legend-detail-panel");
  const titleEl = document.getElementById("legend-detail-title");
  const listEl = document.getElementById("legend-detail-list");
  if (!panel || !titleEl || !listEl) return;

  if (!isLegendDetailOpen || activeCalendarStatusFilter === "all") {
    panel.classList.add("hidden");
    listEl.replaceChildren();
    return;
  }

  panel.classList.remove("hidden");
  const visibleEvents = scheduleEvents
    .filter((event) => getEventFilterCategory(event) === activeCalendarStatusFilter)
    .sort((a, b) => String(getEventDate(a)).localeCompare(String(getEventDate(b))));

  const label = STATUS_FILTER_LABELS[activeCalendarStatusFilter] || "課程清單";
  titleEl.textContent = `${label}（共 ${visibleEvents.length} 筆）`;
  listEl.replaceChildren();

  if (visibleEvents.length === 0) {
    const empty = document.createElement("div");
    empty.className = "legend-detail-empty";
    empty.textContent = "目前沒有符合此狀態的排課或空間借用紀錄。";
    listEl.appendChild(empty);
    return;
  }

  visibleEvents.forEach((event) => {
    const isBooking = isBookingEvent(event);
    const { name: eventName, room, teacher } = getEventText(event);
    const bookingDetails = isBooking ? getBookingCardDetails(event) : null;
    const isMasked = currentUser?.role !== "admin" && (isBooking || isOtherOccupiedEvent(event));
    const displayName = bookingDetails
      ? bookingDetails.name
      : (!isBooking && isMasked ? `${eventName} [已借用]` : eventName);
    const dateStr = getEventDate(event) || "未定日期";
    const span = getEventPeriodSpan(event);
    const periodText = span ? formatPeriodSpan(span) : `${getEventClock(event, "start")}-${getEventClock(event, "end")}`;
    const statusInfo = getCourseStatus(event, isBooking);

    const card = document.createElement("div");
    card.className = "legend-detail-item";
    const title = document.createElement("div");
    title.className = "legend-detail-item-title";
    title.textContent = displayName;
    const meta = document.createElement("div");
    meta.className = "legend-detail-item-meta";
    meta.textContent = [dateStr, periodText, room, !isMasked && teacher ? teacher : "", statusInfo.label]
      .filter(Boolean)
      .join(" · ");
    card.append(title, meta);
    listEl.appendChild(card);
  });
}

function setCalendarStatusFilter(filter, { openPanel = false } = {}) {
  activeCalendarStatusFilter = filter || "all";
  isLegendDetailOpen = activeCalendarStatusFilter !== "all" ? openPanel : false;
  syncStatusFilterUI();
  renderWeekGrid();
  renderMonthGrid();
  renderLegendDetailPanel();
}

function toggleLegendStatusFilter(filter) {
  if (activeCalendarStatusFilter === filter && isLegendDetailOpen) {
    setCalendarStatusFilter("all", { openPanel: false });
  } else {
    setCalendarStatusFilter(filter, { openPanel: true });
  }
}

function getEventDate(event) {
  const props = event.extendedProps || {};
  const explicitDate = event.course_date || event.booking_date || props.course_date || props.booking_date;
  if (typeof explicitDate === "string") return explicitDate.slice(0, 10);
  const start = event.start || props.start;
  if (start instanceof Date) return localDateString(start);
  if (typeof start === "string") return start.slice(0, 10);
  return "";
}

function findPeriodSpanForTimes(startTime, endTime) {
  const startClock = String(startTime || "").slice(0, 5);
  const endClock = String(endTime || "").slice(0, 5);
  if (!startClock || !endClock) return null;
  const startMinute = timeToMinutes(startClock);
  const endMinute = timeToMinutes(endClock);
  if (!Number.isFinite(startMinute) || !Number.isFinite(endMinute) || endMinute <= startMinute) {
    return null;
  }
  const occupied = LESSON_PERIODS
    .map((period, index) => ({
      index,
      code: period.code,
      start: timeToMinutes(period.start),
      end: timeToMinutes(period.end),
    }))
    .filter((period) => startMinute < period.end && endMinute > period.start);
  if (occupied.length === 0) return null;
  const first = occupied[0].index;
  const last = occupied[occupied.length - 1].index;
  const startPeriod = LESSON_PERIODS[first].code;
  const endPeriod = LESSON_PERIODS[last].code;
  return {
    first,
    last,
    startPeriod,
    endPeriod,
    label: startPeriod === endPeriod ? startPeriod : `${startPeriod}-${endPeriod}`,
  };
}

function periodIndexToGridRow(periodIndex) {
  return periodIndex >= 4 ? periodIndex + 3 : periodIndex + 2;
}

function getEventPeriodSpan(event) {
  const startClock = getEventClock(event, "start");
  const endClock = getEventClock(event, "end");
  const span = findPeriodSpanForTimes(startClock, endClock);
  if (span) return span;
  if (isBookingEvent(event) && startClock && endClock) {
    const startMinute = timeToMinutes(startClock);
    const endMinute = timeToMinutes(endClock);
    if (Number.isFinite(startMinute) && Number.isFinite(endMinute) && endMinute > startMinute) {
      if (startMinute < 13 * 60 + 30 && endMinute > 12 * 60) {
        return { first: 3.5, last: 3.5, startPeriod: "", endPeriod: "", label: "", isLunchOnly: true };
      }
    }
  }
  return null;
}

function formatPeriodSpan(span) {
  if (span?.isLunchOnly) return "";
  const startCode = LESSON_PERIODS[span.first].code;
  const endCode = LESSON_PERIODS[span.last].code;
  return startCode === endCode ? startCode : `${startCode}–${endCode}`;
}

function formatPeriodTime(value) {
  if (window.NcnuTimeFormat) {
    return window.NcnuTimeFormat.formatClockTime(value, is24Hour ? "24" : "12");
  }
  const [hours, minutes] = value.split(":").map(Number);
  const date = new Date(2000, 0, 1, hours, minutes);
  return new Intl.DateTimeFormat("zh-TW", is24Hour
    ? { hour: "2-digit", minute: "2-digit", hour12: false }
    : { hour: "numeric", minute: "2-digit", hour12: true }).format(date);
}

function getEventText(event) {
  const props = event.extendedProps || {};
  const isBooking = isBookingEvent(event);
  const purpose = props.purpose || event.purpose || "未命名活動";
  return {
    isBooking,
    name: isBooking
      ? `[空間借用] ${purpose}`
      : props.course_name || event.course_name || event.title || "未命名課程",
    room: props.room_code || event.room_code || "未定教室",
    teacher: props.teacher_name || event.teacher_name || "",
  };
}

function isCurrentTeacherCourse(event) {
  if (!currentUser || currentUser.role !== "teacher" || isBookingEvent(event)) return false;
  const props = event.extendedProps || event;
  const eventTeacherId = String(props.teacher_id ?? event.teacher_id ?? "").trim();
  const userId = String(currentUser.id ?? "").trim();
  const eventTeacherCode = String(
    props.teacher_code ?? props.teacher_username ?? event.teacher_code ?? ""
  ).trim();
  const userCode = String(
    currentUser.teacher_code ?? currentUser.username ?? ""
  ).trim();
  const eventTeacherName = String(props.teacher_name ?? event.teacher_name ?? "").trim();
  const userName = String(currentUser.name ?? "").trim();

  return Boolean(
    (eventTeacherId && userId && eventTeacherId === userId) ||
    (eventTeacherCode && userCode && eventTeacherCode === userCode) ||
    (eventTeacherName && userName && eventTeacherName === userName)
  );
}

function isOtherOccupiedEvent(event) {
  if (!currentUser || currentUser.role === "admin") return false;
  if (isBookingEvent(event)) return true;
  if (currentUser.role === "teacher") {
    return !isCurrentTeacherCourse(event);
  }
  return false;
}

function getBookingCardDetails(event) {
  const props = event.extendedProps || event;
  const rawPurpose = props.purpose || event.purpose || "未命名活動";
  const match = rawPurpose.match(/^(.*)（借用人：(.+?)\s*\/\s*(.+)）$/);
  const cleanPurpose = match ? match[1] : rawPurpose;
  const isAdmin = currentUser?.role === "admin";
  return {
    name: `${isAdmin ? "[空間借用]" : "[已借用]"} ${cleanPurpose}`,
    applicantName: isAdmin ? (match ? match[2] : props.applicant_name || event.applicant_name || "") : "",
    username: isAdmin ? (match ? match[3] : props.username || event.username || "") : "",
  };
}

function isSemesterCourse(event) {
  if (getEventText(event).isBooking || getNormalizedCourseStatus(event) !== "confirmed") return false;
  const props = event.extendedProps || event;

  const semesterWeeks = props.semester_weeks ?? event.semester_weeks;
  if (props.is_semester === true || event.is_semester === true ||
      (Array.isArray(semesterWeeks) && semesterWeeks.length > 1) ||
      (Number.isFinite(Number(semesterWeeks)) && Number(semesterWeeks) > 1)) {
    return true;
  }

  const courseCode = String(props.course_code ?? event.course_code ?? "").trim();
  const courseName = String(props.course_name ?? event.course_name ?? event.title ?? "").trim();
  const eventDate = getEventDate(event);
  if ((!courseCode && !courseName) || eventDate < SEMESTER_START_DATE || eventDate > SEMESTER_END_DATE) return false;

  const weekday = new Date(`${eventDate}T00:00:00`).getDay();
  const startTime = getEventClock(event, "start");
  const endTime = getEventClock(event, "end");
  const teacherId = String(props.teacher_id ?? event.teacher_id ?? "");
  const classroom = String(props.classroom_id ?? event.classroom_id ?? props.room_code ?? event.room_code ?? "");
  const recurringDates = new Set(scheduleEvents.flatMap((candidate) => {
    const candidateProps = candidate.extendedProps || candidate;
    const candidateDate = getEventDate(candidate);
    const candidateCode = String(candidateProps.course_code ?? candidate.course_code ?? "").trim();
    const candidateName = String(candidateProps.course_name ?? candidate.course_name ?? candidate.title ?? "").trim();
    const sameCourse = courseCode
      ? candidateCode === courseCode
      : (!candidateCode && candidateName === courseName);
    if (getEventText(candidate).isBooking ||
        (candidateProps.status ?? candidate.status) !== "confirmed" ||
        !sameCourse ||
        candidateDate < SEMESTER_START_DATE || candidateDate > SEMESTER_END_DATE ||
        String(candidateProps.teacher_id ?? candidate.teacher_id ?? "") !== teacherId ||
        String(candidateProps.classroom_id ?? candidate.classroom_id ?? candidateProps.room_code ?? candidate.room_code ?? "") !== classroom ||
        getEventClock(candidate, "start") !== startTime ||
        getEventClock(candidate, "end") !== endTime) {
      return [];
    }

    const candidateWeekday = new Date(`${candidateDate}T00:00:00`).getDay();
    return candidateWeekday === weekday ? [candidateDate] : [];
  }));
  return recurringDates.size > 1;
}

const TEACHER_OWN_CONFIRMED_COLORS = {
  bg: "#DCE8E0",     // 淡鼠尾草綠實色背景
  accent: "#4E7A5F", // 深綠左側線條
  text: "#1F3D2B",   // 高對比深綠文字
};

const NON_GREEN_COURSE_PALETTE = [
  { bg: "#DCE6F0", accent: "#7A9BB0", text: "#244254" }, // 柔和藍灰
  { bg: "#F2E6D8", accent: "#B5A186", text: "#4A3B28" }, // 暖米棕
  { bg: "#CBDCE8", accent: "#6F95B0", text: "#1F3A4D" }, // 灰藍調
  { bg: "#DFD2C0", accent: "#9E8768", text: "#3E301E" }, // 暖卡其棕
  { bg: "#B6CEDE", accent: "#557F9C", text: "#182E3D" }, // 深海藍
  { bg: "#CEB99E", accent: "#876D4D", text: "#332514" }, // 焦糖可可棕
  { bg: "#E2DDD5", accent: "#9C9182", text: "#3D362D" }, // 暖岩灰棕
];

const CONFIRMED_COURSE_PALETTE = [
  { bg: "#DCEAF2", accent: "#87AFC7", text: "#244254" }, // 淺霧藍
  { bg: "#DFECE5", accent: "#89A898", text: "#294537" }, // 淺鼠尾草綠
  { bg: "#ECE4D8", accent: "#B5A186", text: "#4A3B28" }, // 淺燕麥棕
  { bg: "#CBDCE8", accent: "#6F95B0", text: "#1F3A4D" }, // 灰藍調
  { bg: "#CBE0D3", accent: "#6B947C", text: "#1F3D2B" }, // 苔蘚綠
  { bg: "#DFD2C0", accent: "#9E8768", text: "#3E301E" }, // 暖卡其棕
  { bg: "#B6CEDE", accent: "#557F9C", text: "#182E3D" }, // 深海藍
  { bg: "#B7D1C0", accent: "#537D63", text: "#173021" }, // 橄欖森林綠
  { bg: "#CEB99E", accent: "#876D4D", text: "#332514" }, // 焦糖可可棕
  { bg: "#D4E8EA", accent: "#74A3A8", text: "#22474B" }, // 青瓷藍
  { bg: "#D8E5DC", accent: "#7D9C87", text: "#284231" }, // 灰豆綠
  { bg: "#E2DDD5", accent: "#9C9182", text: "#3D362D" }, // 暖岩灰棕
];

function getCourseColorKey(event) {
  const props = event.extendedProps || event;
  return String(
    props.course_code || props.courseCode || props.course_name || props.title || event.title || event.id || ""
  ).trim();
}

function hashCourseKey(key) {
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = ((hash << 5) - hash + key.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function getConfirmedCourseColors(event, colorMap = null) {
  const key = getCourseColorKey(event);
  if (colorMap && colorMap.has(key)) return colorMap.get(key);
  const palette = currentUser?.role === "teacher" ? NON_GREEN_COURSE_PALETTE : CONFIRMED_COURSE_PALETTE;
  return palette[hashCourseKey(key) % palette.length];
}

function buildCourseColorMap(events) {
  const colorMap = new Map();
  const palette = currentUser?.role === "teacher" ? NON_GREEN_COURSE_PALETTE : CONFIRMED_COURSE_PALETTE;
  let usedIndices = new Set();

  events.forEach((event) => {
    if (getEventText(event).isBooking || getNormalizedCourseStatus(event) !== "confirmed") return;
    if (currentUser?.role === "teacher" && isCurrentTeacherCourse(event)) return;
    const key = getCourseColorKey(event);
    if (!key || colorMap.has(key)) return;

    if (usedIndices.size >= palette.length) {
      usedIndices = new Set();
    }

    let index = hashCourseKey(key) % palette.length;
    for (let step = 0; step < palette.length; step += 1) {
      if (!usedIndices.has(index)) break;
      index = (index + 1) % palette.length;
    }

    usedIndices.add(index);
    colorMap.set(key, palette[index]);
  });

  return colorMap;
}

function applyCalendarEventClasses(card, event, colorMap = null) {
  const isBooking = getEventText(event).isBooking;
  if (isBooking) card.classList.add("schedule-booking");
  else if (getNormalizedCourseStatus(event) === "confirmed") {
    card.classList.add(isSemesterCourse(event) ? "event-semester" : "status-confirmed");
    const isTeacherOwn = isCurrentTeacherCourse(event);
    const colors = isTeacherOwn
      ? TEACHER_OWN_CONFIRMED_COLORS
      : getConfirmedCourseColors(event, colorMap);
    if (isTeacherOwn) card.classList.add("teacher-own-confirmed");
    card.style.setProperty("--course-bg", colors.bg);
    card.style.setProperty("--course-accent", colors.accent);
    card.style.setProperty("--course-text", colors.text);
  } else card.classList.add("status-pending");

  if (conflictingEventIds.has(String(event.id))) card.classList.add("schedule-conflict");
  if (isOtherOccupiedEvent(event)) card.classList.add("is-other-occupied");
}

function getCourseStatus(event, isBooking) {
  const normalizedStatus = getNormalizedCourseStatus(event);
  if (conflictingEventIds.has(String(event.id))) {
    return { label: "衝堂警示", className: "status-conflict" };
  }
  if (isBooking) {
    const label = normalizedStatus === "checked_out" ? "使用中" : "已核准借用";
    return { label, className: "status-booking" };
  }
  if (normalizedStatus === "confirmed") {
    if (isSemesterCourse(event)) return { label: "固定課程", className: "status-semester" };
    return { label: "已核定", className: "status-confirmed" };
  }
  return { label: "待審核", className: "status-pending" };
}

function positionCourseTooltip(pointerEvent) {
  const tooltip = document.getElementById("courseHoverTooltip");
  if (!tooltip.classList.contains("is-visible")) return;

  const gap = 14;
  const edge = 8;
  const bounds = tooltip.getBoundingClientRect();
  let left = pointerEvent.clientX + gap;
  let top = pointerEvent.clientY + gap;
  if (left + bounds.width > window.innerWidth - edge) left = pointerEvent.clientX - bounds.width - gap;
  if (top + bounds.height > window.innerHeight - edge) top = pointerEvent.clientY - bounds.height - gap;
  tooltip.style.left = `${Math.max(edge, left)}px`;
  tooltip.style.top = `${Math.max(edge, top)}px`;
}

function showCourseTooltip(item, pointerEvent) {
  const tooltip = document.getElementById("courseHoverTooltip");
  const event = item.event;
  const props = event.extendedProps || event;
  const { isBooking, name: eventName, room, teacher } = getEventText(event);
  const isMasked = currentUser?.role !== "admin" && (isBooking || isOtherOccupiedEvent(event));
  const bookingDetails = isBooking ? getBookingCardDetails(event) : null;
  const baseName = bookingDetails ? bookingDetails.name : eventName;
  const name = !isBooking && isMasked ? `${baseName} [已借用]` : baseName;
  const courseCode = String(props.course_code ?? event.course_code ?? "").trim();
  const startTime = getEventClock(event, "start");
  const endTime = getEventClock(event, "end");
  const person = isMasked
    ? ""
    : isBooking
      ? [bookingDetails.applicantName, bookingDetails.username].filter(Boolean).join(" / ")
      : teacher || "未指派";
  const status = getCourseStatus(event, isBooking);

  tooltip.replaceChildren();
  const title = document.createElement("div");
  title.className = "course-hover-title";
  title.textContent = isBooking ? name : [courseCode, name].filter(Boolean).join(" · ");
  tooltip.appendChild(title);

  const period = document.createElement("div");
  period.className = "course-hover-detail";
  const formattedStart = startTime ? formatPeriodTime(startTime) : "";
  const formattedEnd = endTime ? formatPeriodTime(endTime) : "";
  const spanText = item.span ? formatPeriodSpan(item.span) : "";
  period.textContent = spanText
    ? `${spanText} (${formattedStart} - ${formattedEnd})`
    : `${formattedStart} - ${formattedEnd}`;
  tooltip.appendChild(period);

  const details = document.createElement("div");
  details.className = "course-hover-detail";
  details.textContent = isMasked
    ? `教室：${room}`
    : `教室：${room} ｜ ${isBooking ? "借用人" : "教師"}：${person}`;
  tooltip.appendChild(details);

  const noteText = isBooking && !isMasked ? (props.note || event.note || "") : "";
  if (noteText) {
    const noteEl = document.createElement("div");
    noteEl.className = "course-hover-detail";
    noteEl.textContent = `備註：${noteText}`;
    tooltip.appendChild(noteEl);
  }

  const statusLabel = document.createElement("span");
  statusLabel.className = `course-hover-status ${status.className}`;
  statusLabel.textContent = status.label;
  tooltip.appendChild(statusLabel);

  if (currentUser?.role !== "student" && isBooking && canViewBookingRecord(event)) {
    const hint = document.createElement("div");
    hint.className = "course-hover-hint";
    hint.textContent = "點擊前往「空間與物品管理」檢視借用紀錄";
    hint.addEventListener("click", (clickEvent) => {
      clickEvent.stopPropagation();
      handleCalendarEventClick(event);
    });
    tooltip.appendChild(hint);
  }

  tooltip.classList.add("is-visible");
  tooltip.setAttribute("aria-hidden", "false");
  positionCourseTooltip(pointerEvent);
}

function hideCourseTooltip() {
  const tooltip = document.getElementById("courseHoverTooltip");
  if (!tooltip) return;
  tooltip.classList.remove("is-visible");
  tooltip.setAttribute("aria-hidden", "true");
}

function updateTimeFormatButton() {
  const activeFormat = is24Hour ? "24" : "12";
  document.querySelectorAll("#timeFormatSegmented [data-format]").forEach((button) => {
    const isActive = button.dataset.format === activeFormat;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
}

function setTimeFormat(format) {
  is24Hour = format !== "12";
  if (window.NcnuTimeFormat) {
    window.NcnuTimeFormat.setTimeFormat(is24Hour ? "24" : "12");
  } else {
    localStorage.setItem("scheduleTimeFormat", is24Hour ? "24" : "12");
  }
  updateTimeFormatButton();
  renderWeekGrid();
  renderMonthGrid();
  renderCourseTable(scheduleEvents);
  renderLegendDetailPanel();
}

function findMatchingSemesterForWeek(weekStartStr) {
  const candidates = ALL_SEMESTER_SETTINGS.length > 0
    ? ALL_SEMESTER_SETTINGS
    : [{
        semester_name: SEMESTER_NAME,
        start_date: SEMESTER_START_DATE,
        total_weeks: SEMESTER_WEEK_COUNT,
      }];
  const [wy, wm, wd] = weekStartStr.split("-").map(Number);
  if (!wy || !wm || !wd) return null;
  const weekUtc = Date.UTC(wy, wm - 1, wd);

  for (const sem of candidates) {
    const [sy, sm, sd] = String(sem.start_date || "").split("-").map(Number);
    const totalWeeks = Number(sem.total_weeks);
    if (!sy || !sm || !sd || !Number.isInteger(totalWeeks) || totalWeeks < 1) continue;
    const diffDays = Math.round((weekUtc - Date.UTC(sy, sm - 1, sd)) / (24 * 60 * 60 * 1000));
    const weekNum = Math.floor(diffDays / 7) + 1;
    if (weekNum >= 1 && weekNum <= totalWeeks) {
      return { semester: sem, weekNum };
    }
  }
  return null;
}

function findMatchingSemesterForMonth(year, monthIndex) {
  const monthStart = `${year}-${String(monthIndex + 1).padStart(2, "0")}-01`;
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const monthEnd = `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  const candidates = ALL_SEMESTER_SETTINGS.length > 0
    ? ALL_SEMESTER_SETTINGS
    : [{
        semester_name: SEMESTER_NAME,
        start_date: SEMESTER_START_DATE,
        total_weeks: SEMESTER_WEEK_COUNT,
      }];

  for (const sem of candidates) {
    const semEnd = computeSemesterEndDate(sem.start_date, Number(sem.total_weeks) || 18);
    if (sem.start_date <= monthEnd && semEnd >= monthStart) {
      return sem;
    }
  }
  return null;
}

function updateCalendarControls() {
  const range = document.getElementById("calendar-range");
  if (!range) return;
  if (activeScheduleView === "month") {
    const year = scheduleMonthDate.getFullYear();
    const monthIndex = scheduleMonthDate.getMonth();
    const matchedMonthSem = findMatchingSemesterForMonth(year, monthIndex);
    range.textContent = matchedMonthSem
      ? `${matchedMonthSem.semester_name} · ${year}年${monthIndex + 1}月`
      : `${year}年${monthIndex + 1}月`;
    return;
  }
  const week = getWeekDates(scheduleWeekDate);
  const formatter = new Intl.DateTimeFormat("zh-TW", { year: "numeric", month: "numeric", day: "numeric" });
  const weekStartStr = localDateString(week[0]);
  const rangeText = `${formatter.format(week[0])} – ${formatter.format(week[6])}`;
  const matched = findMatchingSemesterForWeek(weekStartStr);
  range.textContent = matched
    ? `${matched.semester.semester_name} · 第 ${matched.weekNum} 週（${rangeText}）`
    : rangeText;
}

function setScheduleView(view) {
  activeScheduleView = view === "month" ? "month" : "week";
  document.getElementById("period-grid-wrap").classList.toggle("hidden", activeScheduleView !== "week");
  document.getElementById("calendar-month").classList.toggle("hidden", activeScheduleView !== "month");
  document.querySelectorAll(".calendar-view-btn").forEach((button) => {
    const isActive = button.dataset.view === activeScheduleView;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
  if (activeScheduleView === "month") {
    scheduleMonthDate = new Date(scheduleWeekDate.getFullYear(), scheduleWeekDate.getMonth(), 1);
    renderMonthGrid();
  } else {
    renderWeekGrid();
  }
  updateCalendarControls();
}

function navigateCalendar(direction) {
  if (activeScheduleView === "month") {
    scheduleMonthDate = new Date(scheduleMonthDate.getFullYear(), scheduleMonthDate.getMonth() + direction, 1);
    scheduleWeekDate = new Date(scheduleMonthDate);
    renderMonthGrid();
  } else {
    scheduleWeekDate.setDate(scheduleWeekDate.getDate() + direction * 7);
    renderWeekGrid();
  }
  updateCalendarControls();
}

function goToToday() {
  const today = new Date();
  scheduleWeekDate = today;
  scheduleMonthDate = new Date(today.getFullYear(), today.getMonth(), 1);
  if (activeScheduleView === "month") renderMonthGrid();
  else renderWeekGrid();
  updateCalendarControls();
}

function createPeriodGridCell(date, period, dayIndex) {
  const cell = document.createElement("button");
  cell.type = "button";
  cell.className = "period-grid-cell";
  cell.style.gridColumn = String(dayIndex + 2);
  const periodIndex = LESSON_PERIODS.indexOf(period);
  cell.style.gridRow = String(periodIndexToGridRow(periodIndex));
  cell.setAttribute("aria-label", `${localDateString(date)} ${period.code} 節`);
  cell.addEventListener("click", () => fillCourseForm(date, period));
  cell.addEventListener("dragover", (event) => {
    if (currentUser.role === "admin") {
      event.preventDefault();
      cell.classList.add("drag-over");
    }
  });
  cell.addEventListener("dragleave", () => cell.classList.remove("drag-over"));
  cell.addEventListener("drop", async (event) => {
    event.preventDefault();
    cell.classList.remove("drag-over");
    const courseId = event.dataTransfer.getData("text/plain");
    const course = scheduleEvents.find((item) => String(item.id) === courseId);
    if (course && !isBookingEvent(course)) await moveCourseToPeriod(course, date, periodIndex);
  });
  return cell;
}

function fillCourseForm(date, period) {
  const dateValue = localDateString(date);
  if (!document.getElementById("form-card").classList.contains("hidden")) {
    document.getElementById("course-date").value = dateValue;
    document.getElementById("course-date").value = localDateString(date);
    setTimeSelectValue(document.getElementById("start-time"), period.start, false);
    syncEndTimeOptions();
    setTimeSelectValue(document.getElementById("end-time"), period.end, true);
  }
}

function getGridEventItems(dates) {
  const dateIndexes = new Map(dates.map((date, index) => [localDateString(date), index]));
  const items = scheduleEvents
    .filter(matchesCalendarStatusFilter)
    .map((event) => {
    const dayIndex = dateIndexes.get(getEventDate(event));
    if (dayIndex === undefined) return null;
    const span = getEventPeriodSpan(event);
    const startTime = getEventClock(event, "start");
    const endTime = getEventClock(event, "end");
    if (!span) return null;
    return {
      event,
      dayIndex,
      span,
      startMinute: timeToMinutes(startTime),
      endMinute: timeToMinutes(endTime),
    };
  }).filter(Boolean);

  for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
    const dailyItems = items.filter((item) => item.dayIndex === dayIndex)
      .sort((a, b) => a.span.first - b.span.first || a.startMinute - b.startMinute);
    let overlapGroup = [];
    let groupEnd = Number.NEGATIVE_INFINITY;
    const layoutOverlapGroup = () => {
      if (overlapGroup.length === 0) return;

      const laneEnds = [];
      overlapGroup.forEach((item) => {
        let lane = laneEnds.findIndex((end) => end <= item.span.first);
        if (lane === -1) lane = laneEnds.length;
        laneEnds[lane] = item.span.last + 1;
        item.lane = lane;
      });

      const boundaries = overlapGroup.flatMap((item) => [
        { time: item.span.first, change: 1 },
        { time: item.span.last + 1, change: -1 },
      ]).sort((a, b) => a.time - b.time || a.change - b.change);
      let activeCount = 0;
      let overlapCount = 1;
      boundaries.forEach(({ change }) => {
        activeCount += change;
        overlapCount = Math.max(overlapCount, activeCount);
      });
      overlapGroup.forEach((item) => {
        item.overlapCount = overlapCount;
        item.laneCount = overlapCount;
      });
      overlapGroup = [];
    };

    dailyItems.forEach((item) => {
      if (overlapGroup.length && item.span.first >= groupEnd) layoutOverlapGroup();
      overlapGroup.push(item);
      groupEnd = Math.max(groupEnd, item.span.last + 1);
    });
    layoutOverlapGroup();
  }
  return items;
}

function getEventBookingId(event) {
  const props = event?.extendedProps || event || {};
  const raw = props.booking_id ?? event?.booking_id ?? String(event?.id || "").replace(/^booking-/, "");
  return raw != null && String(raw).trim() !== "" ? String(raw).trim() : "";
}

function canViewBookingRecord(event) {
  if (!currentUser) return false;
  if (currentUser.role === "admin") return true;
  const props = event?.extendedProps || event || {};
  if (props.is_own_booking === true || event?.is_own_booking === true) return true;
  const ownerId = props.user_id ?? event?.user_id;
  return ownerId != null && String(ownerId) === String(currentUser.id);
}

function highlightTableRow(row) {
  if (!row) return;
  row.classList.remove("row-highlight-flash");
  void row.offsetWidth;
  row.classList.add("row-highlight-flash");
  clearTimeout(row._highlightTimer);
  row._highlightTimer = setTimeout(() => {
    row.classList.remove("row-highlight-flash");
  }, 2200);
}

function findCourseRowInTable(courseId) {
  const tbody = document.getElementById("course-table-body");
  if (!tbody || !courseId) return null;
  const escapedId = typeof CSS !== "undefined" && typeof CSS.escape === "function"
    ? CSS.escape(courseId)
    : courseId.replace(/"/g, '\\"');
  const direct = tbody.querySelector(`tr[data-course-id="${escapedId}"]`);
  if (direct) return direct;
  const groupedRows = tbody.querySelectorAll("tr[data-course-ids]");
  for (const row of groupedRows) {
    const ids = (row.dataset.courseIds || "").split(",");
    if (ids.includes(courseId)) return row;
  }
  return null;
}

function locateCourseInTable(event) {
  const courseId = String(event?.id ?? "").trim();
  if (!courseId) return;

  let targetRow = findCourseRowInTable(courseId);
  if (!targetRow && activeTableStatusFilter !== "all") {
    setTableStatusFilter("all");
    targetRow = findCourseRowInTable(courseId);
  }

  if (!targetRow) {
    if (currentUser?.role === "teacher" && isOtherOccupiedEvent(event)) {
      showToast("此為其他教師的已排定課程，未列入您的個人排課清單。");
    } else {
      showToast("目前清單中找不到對應的課程紀錄。", true);
    }
    return;
  }

  targetRow.scrollIntoView({ behavior: "smooth", block: "center" });
  highlightTableRow(targetRow);
}

function openBookingDetailModal(event) {
  const modal = document.getElementById("bookingDetailModal");
  if (!modal) return;
  const props = event?.extendedProps || event || {};
  const { room } = getEventText(event);
  const rawPurpose = props.purpose || event?.purpose || "未命名活動";
  const match = rawPurpose.match(/^(.*)（借用人：(.+?)\s*\/\s*(.+)）$/);
  const cleanPurpose = match ? match[1] : rawPurpose;
  const dateStr = getEventDate(event) || "未定日期";
  const startTime = getEventClock(event, "start");
  const endTime = getEventClock(event, "end");
  const span = getEventPeriodSpan(event);
  const timeText = span
    ? `${dateStr} ${formatPeriodSpan(span)}（${startTime} - ${endTime}）`
    : `${dateStr} ${startTime} - ${endTime}`;

  document.getElementById("bookingDetailRoom").textContent = room || "未定教室";
  document.getElementById("bookingDetailTime").textContent = timeText;
  document.getElementById("bookingDetailPurpose").textContent = cleanPurpose || "空間借用";
  document.getElementById("bookingDetailStatus").textContent = "已核准佔用中";
  modal.hidden = false;
}

function closeBookingDetailModal() {
  const modal = document.getElementById("bookingDetailModal");
  if (modal) modal.hidden = true;
}

function handleCalendarEventClick(event) {
  if (!event || currentUser?.role === "student") return;
  hideCourseTooltip();
  if (isBookingEvent(event)) {
    const bookingId = getEventBookingId(event);
    if (canViewBookingRecord(event) && bookingId) {
      if (window.parent !== window) {
        window.parent.postMessage(
          { type: "ncnu:locate-booking", bookingId },
          window.location.protocol === "file:" || location.origin === "null" ? "*" : location.origin
        );
      } else {
        window.location.href = `booking.html?locateBookingId=${encodeURIComponent(bookingId)}`;
      }
    } else {
      openBookingDetailModal(event);
    }
    return;
  }
  locateCourseInTable(event);
}

function computeWeekDropTargetFromCenter(centerX, centerY, periodCount) {
  const grid = document.getElementById("period-grid");
  if (!grid) return null;

  const dayHeaders = Array.from(grid.querySelectorAll(".period-grid-day"));
  if (dayHeaders.length !== 7) return null;

  const firstDayRect = dayHeaders[0].getBoundingClientRect();
  const lastDayRect = dayHeaders[dayHeaders.length - 1].getBoundingClientRect();
  if (centerX < firstDayRect.left || centerX > lastDayRect.right) return null;

  let dayIndex = -1;
  let minDayDist = Infinity;
  for (let i = 0; i < dayHeaders.length; i += 1) {
    const r = dayHeaders[i].getBoundingClientRect();
    if (centerX >= r.left && centerX <= r.right) {
      dayIndex = i;
      break;
    }
    const dist = Math.abs(centerX - (r.left + r.width / 2));
    if (dist < minDayDist) {
      minDayDist = dist;
      dayIndex = i;
    }
  }
  if (dayIndex === -1) return null;

  const rowLabels = Array.from(grid.querySelectorAll(".period-label"));
  if (rowLabels.length !== LESSON_PERIODS.length) return null;

  const firstRect = rowLabels[0].getBoundingClientRect();
  const lastRect = rowLabels[rowLabels.length - 1].getBoundingClientRect();
  if (centerY < firstRect.top || centerY > lastRect.bottom) return null;

  let exactRow = -1;
  let minRowDist = Infinity;
  let nearestRow = 0;
  for (let i = 0; i < rowLabels.length; i += 1) {
    const r = rowLabels[i].getBoundingClientRect();
    if (centerY >= r.top && centerY <= r.bottom) {
      exactRow = i + (centerY - r.top) / Math.max(r.height, 1);
      break;
    }
    const dist = Math.abs(centerY - (r.top + r.height / 2));
    if (dist < minRowDist) {
      minRowDist = dist;
      nearestRow = i + 0.5;
    }
  }
  if (exactRow === -1) {
    exactRow = nearestRow;
  }

  const maxStart = Math.max(0, LESSON_PERIODS.length - periodCount);
  const startPeriodIndex = Math.min(maxStart, Math.max(0, Math.round(exactRow - periodCount / 2)));
  const endPeriodIndex = startPeriodIndex + periodCount - 1;
  const startTime = LESSON_PERIODS[startPeriodIndex].start;
  const endTime = LESSON_PERIODS[endPeriodIndex].end;

  return {
    dayIndex,
    startPeriodIndex,
    endPeriodIndex,
    startTime,
    endTime,
    isLunchInvalid: overlapsLunchBreak(startTime, endTime),
  };
}

function isAdminUser() {
  const stored = loadStoredUser();
  const role = String(
    currentUser?.role ??
    currentUser?.user?.role ??
    stored?.role ??
    stored?.user?.role ??
    ""
  ).trim().toLowerCase();
  return role === "admin";
}

function bindCalendarCardInteractions(card, event) {
  let isDraggingCard = false;
  const isMonthCard = card.classList.contains("month-event");

  if (isAdminUser() && !isBookingEvent(event)) {
    if (isMonthCard) {
      card.draggable = true;
      card.setAttribute("draggable", "true");
      card.addEventListener("dragstart", (dragEvent) => {
        isDraggingCard = true;
        hideCourseTooltip();
        dragEvent.dataTransfer.setData("text/plain", String(event.id));
        dragEvent.dataTransfer.effectAllowed = "move";
      });
      card.addEventListener("dragend", () => {
        setTimeout(() => {
          isDraggingCard = false;
        }, 50);
      });
    } else {
      card.draggable = false;
      card.setAttribute("draggable", "false");
      card.classList.add("is-draggable-course");
      card.addEventListener("dragstart", (dragEvent) => {
        dragEvent.preventDefault();
      });

      let sessionActive = false;

      const startDragSession = (downEvent) => {
        if (sessionActive) return;
        if (typeof downEvent.button === "number" && downEvent.button !== 0) return;
        if (downEvent.target && downEvent.target.closest("button, a, input, select")) return;
        const grid = document.getElementById("period-grid");
        if (!grid) return;

        sessionActive = true;
        downEvent.preventDefault();

        const origDayIndex = Number(card.dataset.dayIndex ?? -1);
        const spanFirst = Number(card.dataset.spanFirst ?? 0);
        const spanLast = Number(card.dataset.spanLast ?? spanFirst);
        const periodCount = Math.max(1, spanLast - spanFirst + 1);
        const origRect = card.getBoundingClientRect();
        const startX = downEvent.clientX;
        const startY = downEvent.clientY;
        const offsetToCenterX = (origRect.left + origRect.width / 2) - startX;
        const offsetToCenterY = (origRect.top + origRect.height / 2) - startY;

        let activeDrag = false;
        let dragClone = null;
        let previewEl = null;
        let currentTarget = null;
        let settled = false;

        const cleanup = () => {
          sessionActive = false;
          document.removeEventListener("pointermove", onMove, true);
          document.removeEventListener("mousemove", onMove, true);
          document.removeEventListener("pointerup", onEnd, true);
          document.removeEventListener("mouseup", onEnd, true);
          window.removeEventListener("blur", onAbort);
          if (dragClone) dragClone.remove();
          if (previewEl) previewEl.remove();
          card.style.opacity = "";
          document.body.classList.remove("is-pointer-dragging");
          setTimeout(() => {
            isDraggingCard = false;
          }, 60);
        };

        const updatePreview = (clientX, clientY) => {
          if (!dragClone) return;
          dragClone.style.left = `${origRect.left + (clientX - startX)}px`;
          dragClone.style.top = `${origRect.top + (clientY - startY)}px`;

          const dropCenterX = clientX + offsetToCenterX;
          const dropCenterY = clientY + offsetToCenterY;
          currentTarget = computeWeekDropTargetFromCenter(dropCenterX, dropCenterY, periodCount);

          if (!currentTarget) {
            if (previewEl) previewEl.hidden = true;
            return;
          }
          if (!previewEl) {
            previewEl = document.createElement("div");
            previewEl.className = "period-drop-preview";
            grid.appendChild(previewEl);
          }
          previewEl.hidden = false;
          previewEl.classList.toggle("is-invalid", currentTarget.isLunchInvalid);
          previewEl.style.gridColumn = String(currentTarget.dayIndex + 2);
          previewEl.style.gridRow = `${periodIndexToGridRow(currentTarget.startPeriodIndex)} / ${periodIndexToGridRow(currentTarget.endPeriodIndex) + 1}`;
        };

        const onMove = (moveEvent) => {
          if (settled) return;
          const clientX = moveEvent.clientX;
          const clientY = moveEvent.clientY;
          if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return;

          const dist = Math.hypot(clientX - startX, clientY - startY);
          if (!activeDrag) {
            if (dist <= 4) return;
            activeDrag = true;
            isDraggingCard = true;
            hideCourseTooltip();

            dragClone = card.cloneNode(true);
            dragClone.style.position = "fixed";
            dragClone.style.left = `${origRect.left}px`;
            dragClone.style.top = `${origRect.top}px`;
            dragClone.style.width = `${origRect.width}px`;
            dragClone.style.height = `${origRect.height}px`;
            dragClone.style.margin = "0";
            dragClone.style.zIndex = "9999";
            dragClone.style.opacity = "0.9";
            dragClone.style.boxShadow = "0 14px 32px rgba(63, 60, 58, 0.24)";
            dragClone.style.pointerEvents = "none";
            document.body.appendChild(dragClone);

            card.style.opacity = "0.28";
            document.body.classList.add("is-pointer-dragging");
          }
          updatePreview(clientX, clientY);
        };

        const onEnd = async (upEvent) => {
          if (settled) return;
          settled = true;
          const wasDragging = activeDrag;
          const dropCenterX = Number.isFinite(upEvent?.clientX)
            ? upEvent.clientX + offsetToCenterX
            : null;
          const dropCenterY = Number.isFinite(upEvent?.clientY)
            ? upEvent.clientY + offsetToCenterY
            : null;
          const droppedTarget = wasDragging && dropCenterX !== null && dropCenterY !== null
            ? (computeWeekDropTargetFromCenter(dropCenterX, dropCenterY, periodCount) || currentTarget)
            : currentTarget;
          cleanup();
          if (!wasDragging || !droppedTarget) return;
          if (droppedTarget.dayIndex === origDayIndex && droppedTarget.startPeriodIndex === spanFirst) {
            return;
          }
          if (droppedTarget.isLunchInvalid) {
            showToast(LUNCH_BREAK_MESSAGE, true);
            return;
          }
          const weekDates = getWeekDates(scheduleWeekDate);
          const targetDate = weekDates[droppedTarget.dayIndex];
          if (!targetDate) {
            showToast("無法辨識目標日期，請重新拖曳", true);
            return;
          }
          try {
            const siblings = findMultiWeekCourseSiblings(event);
            const isMultiWeek = isMultiWeekCourse(event, siblings);
            const origStatus = getNormalizedCourseStatus(event);
            if (isMultiWeek || origStatus !== "pending") {
              await promptAndSaveCourseMove(event, targetDate, droppedTarget.startTime, droppedTarget.endTime);
            } else {
              await saveCourseMove(event, targetDate, droppedTarget.startTime, droppedTarget.endTime, {
                skipConfirm: true,
                moveMode: "single",
              });
            }
          } catch (err) {
            console.error("課程拖曳更新失敗", err);
            showToast(err?.message || "課程拖曳更新失敗，請稍後再試", true);
            await loadAllScheduleData();
          }
        };

        const onAbort = () => {
          if (settled) return;
          settled = true;
          cleanup();
        };

        document.addEventListener("pointermove", onMove, true);
        document.addEventListener("mousemove", onMove, true);
        document.addEventListener("pointerup", onEnd, true);
        document.addEventListener("mouseup", onEnd, true);
        window.addEventListener("blur", onAbort);
      };

      card.addEventListener("pointerdown", startDragSession);
      card.addEventListener("mousedown", startDragSession);
    }
  }
  if (currentUser?.role === "student") return;
  card.addEventListener("click", (clickEvent) => {
    if (isDraggingCard) return;
    clickEvent.stopPropagation();
    handleCalendarEventClick(event);
  });
}

function createPeriodEventCard(item, colorMap = null) {
  const event = item.event;
  const { isBooking, name: eventName, room, teacher } = getEventText(event);
  const isMasked = currentUser?.role !== "admin" && (isBooking || isOtherOccupiedEvent(event));
  const bookingDetails = isBooking ? getBookingCardDetails(event) : null;
  const baseName = bookingDetails ? bookingDetails.name : eventName;
  const name = !isBooking && isMasked ? `${baseName} [已借用]` : baseName;
  const span = item.span;
  const card = document.createElement("article");
  card.className = "period-event";
  card.dataset.eventId = String(event.id);
  card.dataset.dayIndex = String(item.dayIndex);
  card.dataset.spanFirst = String(span.first);
  card.dataset.spanLast = String(span.last);
  if (item.overlapCount >= 2) card.classList.add("compact-card");
  applyCalendarEventClasses(card, event, colorMap);
  card.style.gridColumn = String(item.dayIndex + 2);
  if (span?.isLunchOnly) {
    card.style.gridRow = "6 / 7";
  } else {
    let rowStart = periodIndexToGridRow(span.first);
    let rowEnd = periodIndexToGridRow(span.last) + 1;
    if (isBookingEvent(event)) {
      if (item.endMinute > 12 * 60 && span.last === 3) {
        rowEnd = 7;
      }
      if (item.startMinute < 13 * 60 + 30 && span.first === 4) {
        rowStart = 6;
      }
    }
    card.style.gridRow = `${rowStart} / ${rowEnd}`;
  }
  const laneCount = item.laneCount || 1;
  card.style.width = `calc(${100 / laneCount}% - 8px)`;
  card.style.marginLeft = `calc(${(item.lane || 0) * 100 / laneCount}% + 4px)`;
  if (item.overlapCount < 2 && span) {
    const range = document.createElement("div");
    range.className = "period-event-range";
    range.textContent = span.isLunchOnly
      ? `${formatPeriodTime(getEventClock(event, "start"))}–${formatPeriodTime(getEventClock(event, "end"))}`
      : formatPeriodSpan(span);
    card.appendChild(range);
  }
  const title = document.createElement("div");
  title.className = "period-event-name";
  title.textContent = name;
  card.appendChild(title);
  if (item.overlapCount < 2) {
    const meta = document.createElement("div");
    meta.className = "period-event-meta";
    meta.textContent = isMasked
      ? room
      : isBooking
        ? [room, bookingDetails.applicantName].filter(Boolean).join(" · ")
        : [room, teacher].filter(Boolean).join(" · ");
    card.appendChild(meta);
  }

  card.addEventListener("mouseenter", (pointerEvent) => showCourseTooltip(item, pointerEvent));
  card.addEventListener("mousemove", positionCourseTooltip);
  card.addEventListener("mouseleave", hideCourseTooltip);

  bindCalendarCardInteractions(card, event);
  return card;
}

function renderWeekGrid() {
  const grid = document.getElementById("period-grid");
  if (!grid) return;
  hideCourseTooltip();
  grid.replaceChildren();
  const dates = getWeekDates(scheduleWeekDate);
  const today = localDateString(new Date());
  document.querySelectorAll(".period-weekday-name span").forEach((label, index) => {
    label.classList.toggle("is-today", localDateString(dates[index]) === today);
  });
  const corner = document.createElement("div");
  corner.className = "period-grid-corner";
  corner.textContent = "節 / 時間";
  corner.style.gridColumn = "1";
  corner.style.gridRow = "1";
  grid.appendChild(corner);

  dates.forEach((date, index) => {
    const day = document.createElement("div");
    day.className = "period-grid-day";
    day.style.gridColumn = String(index + 2);
    day.style.gridRow = "1";
    const dateLabel = document.createElement("span");
    dateLabel.textContent = `${date.getMonth() + 1}/${date.getDate()}`;
    dateLabel.classList.toggle("is-today", localDateString(date) === today);
    day.appendChild(dateLabel);
    grid.appendChild(day);
  });

  LESSON_PERIODS.forEach((period, index) => {
    const row = periodIndexToGridRow(index);
    const label = document.createElement("div");
    label.className = "period-label";
    label.style.gridColumn = "1";
    label.style.gridRow = String(row);
    const code = document.createElement("strong");
    code.textContent = period.code;
    const startTime = document.createElement("span");
    startTime.className = "period-time";
    startTime.textContent = formatPeriodTime(period.start);
    const endTime = document.createElement("span");
    endTime.className = "period-time";
    endTime.textContent = formatPeriodTime(period.end);
    label.append(code, startTime, endTime);
    grid.appendChild(label);
    dates.forEach((date, dayIndex) => grid.appendChild(createPeriodGridCell(date, period, dayIndex)));

    if (index === 3) {
      const lunchLabel = document.createElement("div");
      lunchLabel.className = "period-label-lunch";
      lunchLabel.style.gridColumn = "1";
      lunchLabel.style.gridRow = "6";
      const lunchStart = document.createElement("span");
      lunchStart.className = "period-time";
      lunchStart.textContent = formatPeriodTime("12:00");
      const lunchEnd = document.createElement("span");
      lunchEnd.className = "period-time";
      lunchEnd.textContent = formatPeriodTime("13:30");
      lunchLabel.append(lunchStart, lunchEnd);
      grid.appendChild(lunchLabel);
      dates.forEach((_, dayIndex) => {
        const lunchCell = document.createElement("div");
        lunchCell.className = "period-grid-cell-lunch";
        lunchCell.style.gridColumn = String(dayIndex + 2);
        lunchCell.style.gridRow = "6";
        lunchCell.title = "12:00 - 13:30 午間時段僅開放借用，不開放排課";
        grid.appendChild(lunchCell);
      });
    }
  });

  const weekDateSet = new Set(dates.map((date) => localDateString(date)));
  const weekColorMap = buildCourseColorMap(
    scheduleEvents.filter((event) => weekDateSet.has(getEventDate(event)))
  );
  const weekItems = getGridEventItems(dates);
  weekItems.forEach((item) => grid.appendChild(createPeriodEventCard(item, weekColorMap)));
  updateCalendarControls();
  renderLegendDetailPanel();
}

function createMonthEventCard(event, colorMap = null) {
  const { isBooking, name: eventName, room, teacher } = getEventText(event);
  const isMasked = currentUser?.role !== "admin" && (isBooking || isOtherOccupiedEvent(event));
  const bookingDetails = isBooking ? getBookingCardDetails(event) : null;
  const baseName = bookingDetails ? bookingDetails.name : eventName;
  const name = !isBooking && isMasked ? `${baseName} [已借用]` : baseName;
  const card = document.createElement("div");
  card.className = "month-event";
  applyCalendarEventClasses(card, event, colorMap);

  const span = getEventPeriodSpan(event);
  if (span) {
    const range = document.createElement("div");
    range.textContent = span.isLunchOnly
      ? `${formatPeriodTime(getEventClock(event, "start"))}–${formatPeriodTime(getEventClock(event, "end"))}`
      : formatPeriodSpan(span);
    card.appendChild(range);
  }
  const title = document.createElement("div");
  title.className = "month-event-name";
  title.textContent = name;
  card.appendChild(title);
  const meta = document.createElement("div");
  meta.className = "month-event-meta";
  meta.textContent = isMasked ? room : [room, !isBooking && teacher].filter(Boolean).join(" · ");
  card.appendChild(meta);

  card.addEventListener("mouseenter", (pointerEvent) => {
    showCourseTooltip({ event, span: getEventPeriodSpan(event) }, pointerEvent);
  });
  card.addEventListener("mousemove", positionCourseTooltip);
  card.addEventListener("mouseleave", hideCourseTooltip);

  bindCalendarCardInteractions(card, event);
  return card;
}

function renderMonthGrid() {
  const grid = document.getElementById("month-grid");
  if (!grid) return;
  grid.replaceChildren();

  const year = scheduleMonthDate.getFullYear();
  const month = scheduleMonthDate.getMonth();
  const today = localDateString(new Date());
  const firstWeekday = new Date(year, month, 1).getDay();
  const dayCount = new Date(year, month + 1, 0).getDate();
  const weekCount = Math.ceil((firstWeekday + dayCount) / 7);
  grid.style.gridTemplateRows = `36px repeat(${weekCount}, minmax(110px, auto))`;

  ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].forEach((name, index) => {
    const heading = document.createElement("div");
    heading.className = "month-weekday";
    heading.style.gridColumn = String(index + 1);
    heading.style.gridRow = "1";
    heading.textContent = name;
    grid.appendChild(heading);
  });

  const monthPrefix = `${year}-${String(month + 1).padStart(2, "0")}-`;
  const monthColorMap = buildCourseColorMap(
    scheduleEvents.filter((event) => String(getEventDate(event) || "").startsWith(monthPrefix))
  );

  for (let slot = 0; slot < weekCount * 7; slot += 1) {
    const dayNumber = slot - firstWeekday + 1;
    const cell = document.createElement("div");
    cell.className = "month-cell";
    cell.style.gridColumn = String((slot % 7) + 1);
    cell.style.gridRow = String(Math.floor(slot / 7) + 2);

    if (dayNumber < 1 || dayNumber > dayCount) {
      cell.classList.add("empty");
      grid.appendChild(cell);
      continue;
    }

    const date = new Date(year, month, dayNumber);
    const dateLabel = document.createElement("div");
    dateLabel.className = "month-date";
    const dateText = document.createElement("span");
    dateText.textContent = String(dayNumber);
    dateText.classList.toggle("is-today", localDateString(date) === today);
    dateLabel.appendChild(dateText);
    cell.appendChild(dateLabel);
    const eventList = document.createElement("div");
    eventList.className = "month-events";
    scheduleEvents
      .filter((event) => getEventDate(event) === localDateString(date) && matchesCalendarStatusFilter(event))
      .forEach((event) => eventList.appendChild(createMonthEventCard(event, monthColorMap)));
    cell.appendChild(eventList);

    cell.addEventListener("dragover", (dragEvent) => {
      if (currentUser.role === "admin") dragEvent.preventDefault();
    });
    cell.addEventListener("drop", async (dropEvent) => {
      if (currentUser.role !== "admin") return;
      dropEvent.preventDefault();
      const courseId = dropEvent.dataTransfer.getData("text/plain");
      const course = scheduleEvents.find((item) => String(item.id) === courseId);
      if (course && !isBookingEvent(course)) await moveCourseToDate(course, date);
    });
    grid.appendChild(cell);
  }
  updateCalendarControls();
}

async function moveCourseToPeriod(course, date, startPeriodIndex) {
  const span = getEventPeriodSpan(course);
  if (!span) return;
  const periodCount = span.last - span.first + 1;
  const endPeriodIndex = startPeriodIndex + periodCount - 1;
  if (endPeriodIndex >= LESSON_PERIODS.length) {
    showToast("課程超出當日最後一節，無法移動", true);
    return;
  }
  const startTime = LESSON_PERIODS[startPeriodIndex].start;
  const endTime = LESSON_PERIODS[endPeriodIndex].end;
  if (overlapsLunchBreak(startTime, endTime)) {
    showToast(LUNCH_BREAK_MESSAGE, true);
    return;
  }
  await saveCourseMove(course, date, startTime, endTime);
}

async function moveCourseToDate(course, date) {
  const startTime = getEventClock(course, "start");
  const endTime = getEventClock(course, "end");
  if (!startTime || !endTime) return;
  if (overlapsLunchBreak(startTime, endTime)) {
    showToast(LUNCH_BREAK_MESSAGE, true);
    return;
  }
  await saveCourseMove(course, date, startTime, endTime);
}

function getDateDiffDays(dateStrA, dateStrB) {
  const [ay, am, ad] = String(dateStrA || "").slice(0, 10).split("-").map(Number);
  const [by, bm, bd] = String(dateStrB || "").slice(0, 10).split("-").map(Number);
  if (!ay || !am || !ad || !by || !bm || !bd) return null;
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

function getCourseSemesterKey(item, dateStr = "") {
  if (!item) return "";
  const props = item.extendedProps || item;
  const explicitSemester = String(
    props.semester ?? item.semester ?? props.semester_name ?? item.semester_name ?? ""
  ).trim();
  if (explicitSemester) return explicitSemester;
  const resolvedDate = dateStr || getEventDate(item) || "";
  if (resolvedDate && typeof findMatchingSemesterForWeek === "function") {
    const semMatch = findMatchingSemesterForWeek(resolvedDate);
    if (semMatch?.semester?.semester_name) {
      return `${semMatch.semester.semester_name}::${semMatch.semester.start_date || ""}`;
    }
  }
  return "";
}

function splitRecordsByDateGap(records, dateGetter, maxGapDays = 14) {
  const sorted = records.slice().sort((left, right) =>
    String(dateGetter(left) || "").localeCompare(String(dateGetter(right) || ""))
  );
  const batches = [];
  let currentBatch = [];
  let prevDate = "";
  for (const record of sorted) {
    const curDate = String(dateGetter(record) || "").slice(0, 10);
    if (currentBatch.length > 0 && prevDate && curDate) {
      const diff = getDateDiffDays(prevDate, curDate);
      if (diff !== null && diff > maxGapDays) {
        batches.push(currentBatch);
        currentBatch = [];
      }
    }
    currentBatch.push(record);
    if (curDate) prevDate = curDate;
  }
  if (currentBatch.length > 0) batches.push(currentBatch);
  return batches;
}

function findMultiWeekCourseSiblings(course) {
  if (!course || isBookingEvent(course)) return [course].filter(Boolean);
  const props = course.extendedProps || course;
  const courseCode = String(props.course_code ?? course.course_code ?? "").trim();
  const courseName = String(props.course_name ?? course.course_name ?? course.title ?? "").trim();
  const eventDate = getEventDate(course);
  if ((!courseCode && !courseName) || !eventDate) {
    return [course];
  }

  let rangeStart = SEMESTER_START_DATE;
  let rangeEnd = SEMESTER_END_DATE;
  const semMatch = typeof findMatchingSemesterForWeek === "function"
    ? findMatchingSemesterForWeek(eventDate)
    : null;
  if (semMatch?.semester) {
    rangeStart = semMatch.semester.start_date;
    rangeEnd = typeof computeSemesterEndDate === "function"
      ? computeSemesterEndDate(semMatch.semester.start_date, Number(semMatch.semester.total_weeks) || 18)
      : SEMESTER_END_DATE;
  } else if (eventDate < SEMESTER_START_DATE || eventDate > SEMESTER_END_DATE) {
    const baseMs = Date.parse(`${eventDate}T00:00:00Z`);
    if (Number.isFinite(baseMs)) {
      rangeStart = new Date(baseMs - 140 * 86400000).toISOString().slice(0, 10);
      rangeEnd = new Date(baseMs + 140 * 86400000).toISOString().slice(0, 10);
    }
  }

  const courseSemesterKey = getCourseSemesterKey(course, eventDate);
  const weekday = new Date(`${eventDate}T00:00:00`).getDay();
  const startTime = getEventClock(course, "start");
  const endTime = getEventClock(course, "end");
  const teacherId = String(props.teacher_id ?? course.teacher_id ?? "").trim();
  const classroom = String(props.classroom_id ?? course.classroom_id ?? props.room_code ?? course.room_code ?? "").trim();

  const sameCourseSiblings = scheduleEvents.filter((candidate) => {
    if (isBookingEvent(candidate)) return false;
    const cProps = candidate.extendedProps || candidate;
    const cDate = getEventDate(candidate);
    if (!cDate || cDate < rangeStart || cDate > rangeEnd) return false;
    if (getCourseSemesterKey(candidate, cDate) !== courseSemesterKey) return false;

    const cCode = String(cProps.course_code ?? candidate.course_code ?? "").trim();
    const cName = String(cProps.course_name ?? candidate.course_name ?? candidate.title ?? "").trim();
    const sameCourse = courseCode
      ? (cCode === courseCode)
      : (!cCode && Boolean(courseName) && cName === courseName);
    if (!sameCourse) return false;

    const cTeacherId = String(cProps.teacher_id ?? candidate.teacher_id ?? "").trim();
    if (teacherId && cTeacherId && cTeacherId !== teacherId) return false;
    return true;
  });

  const exactSiblings = sameCourseSiblings.filter((candidate) => {
    const cProps = candidate.extendedProps || candidate;
    const cDate = getEventDate(candidate);
    const cRoom = String(cProps.classroom_id ?? candidate.classroom_id ?? cProps.room_code ?? candidate.room_code ?? "").trim();
    if (classroom && cRoom && cRoom !== classroom) return false;
    if (getEventClock(candidate, "start") !== startTime || getEventClock(candidate, "end") !== endTime) {
      return false;
    }
    return new Date(`${cDate}T00:00:00`).getDay() === weekday;
  });

  const pickAnchorBatch = (list) => {
    const batches = splitRecordsByDateGap(list, getEventDate, 14);
    const targetId = course.id != null ? String(course.id) : null;
    return (
      batches.find((batch) =>
        targetId !== null
          ? batch.some((item) => String(item.id) === targetId)
          : batch.some((item) => getEventDate(item) === eventDate)
      ) || batches.find((batch) => batch.some((item) => getEventDate(item) === eventDate)) || list
    );
  };

  const contiguousExact = pickAnchorBatch(exactSiblings);
  if (contiguousExact.length > 1) return contiguousExact;
  const contiguousSameCourse = pickAnchorBatch(sameCourseSiblings);
  if (contiguousSameCourse.length > 1) return contiguousSameCourse;

  const hasExplicitMultiWeeks =
    (Array.isArray(props.weeks) && props.weeks.length > 1) ||
    (Array.isArray(props.week_list) && props.week_list.length > 1) ||
    Number(props.week_count || 0) > 1;
  return hasExplicitMultiWeeks ? [course] : [course];
}

function isMultiWeekCourse(course, siblings = null) {
  const props = course?.extendedProps || course || {};
  const list = Array.isArray(siblings) ? siblings : findMultiWeekCourseSiblings(course);
  if (list.length > 1) return true;
  return (
    (Array.isArray(props.weeks) && props.weeks.length > 1) ||
    (Array.isArray(props.week_list) && props.week_list.length > 1) ||
    Number(props.week_count || 0) > 1
  );
}

function checkCourseConflict(course, targetDate, startTime, endTime, excludeIds = []) {
  const targetDateStr = typeof targetDate === "string" ? targetDate : localDateString(targetDate);
  const startClock = String(startTime || "").slice(0, 5);
  const endClock = String(endTime || "").slice(0, 5);
  const startMin = timeToMinutes(startClock);
  const endMin = timeToMinutes(endClock);
  if (!targetDateStr || !Number.isFinite(startMin) || !Number.isFinite(endMin) || endMin <= startMin) {
    return { hasConflict: false, conflicts: [] };
  }

  const props = course?.extendedProps || course || {};
  const courseId = String(course?.id ?? props.id ?? "");
  const excluded = new Set([courseId, ...excludeIds.map(String)].filter(Boolean));
  const targetRoomId = String(props.classroom_id ?? course?.classroom_id ?? "").trim();
  const targetRoomCode = String(props.room_code ?? course?.room_code ?? "").trim();
  const targetTeacherId = String(props.teacher_id ?? course?.teacher_id ?? "").trim();

  const conflicts = [];
  for (const candidate of scheduleEvents || []) {
    const cProps = candidate.extendedProps || candidate;
    const cid = String(candidate.id ?? cProps.id ?? "");
    if (excluded.has(cid)) continue;
    if (getEventDate(candidate) !== targetDateStr) continue;

    const cStart = timeToMinutes(getEventClock(candidate, "start"));
    const cEnd = timeToMinutes(getEventClock(candidate, "end"));
    if (!Number.isFinite(cStart) || !Number.isFinite(cEnd)) continue;
    if (!(startMin < cEnd && endMin > cStart)) continue;

    const cRoomId = String(cProps.classroom_id ?? candidate.classroom_id ?? "").trim();
    const cRoomCode = String(cProps.room_code ?? candidate.room_code ?? "").trim();
    const sameRoom = (targetRoomId && cRoomId && targetRoomId === cRoomId) ||
      (targetRoomCode && cRoomCode && targetRoomCode === cRoomCode);

    if (isBookingEvent(candidate)) {
      if (sameRoom) {
        conflicts.push({ type: "空間借用衝堂", event: candidate });
      }
      continue;
    }

    const cTeacherId = String(cProps.teacher_id ?? candidate.teacher_id ?? "").trim();
    const sameTeacher = targetTeacherId && cTeacherId && targetTeacherId === cTeacherId;
    if (sameRoom || sameTeacher) {
      conflicts.push({
        type: sameRoom ? "教室衝堂" : "教師衝堂",
        event: candidate,
      });
    }
  }

  return { hasConflict: conflicts.length > 0, conflicts };
}

function detectCourseConflict(course, targetDate, startTime, endTime, excludeIds = []) {
  return checkCourseConflict(course, targetDate, startTime, endTime, excludeIds);
}

function hasCourseConflict(course, targetDate, startTime, endTime, excludeIds = []) {
  return checkCourseConflict(course, targetDate, startTime, endTime, excludeIds).hasConflict;
}

function formatCourseScheduleLabel(dateStr, startTime, endTime) {
  const weekdayNames = ["週日", "週一", "週二", "週三", "週四", "週五", "週六"];
  const dateObj = dateStr ? new Date(`${dateStr}T00:00:00`) : null;
  const weekday = dateObj && !Number.isNaN(dateObj.getTime()) ? (weekdayNames[dateObj.getDay()] || "") : "";
  const startClock = String(startTime || "").slice(0, 5);
  const endClock = String(endTime || "").slice(0, 5);
  const span = findPeriodSpanForTimes(startClock, endClock);
  const periodPrefix = span ? `${formatPeriodSpan(span)} ` : "";
  const formattedRange = startClock && endClock
    ? `${formatPeriodTime(startClock)}-${formatPeriodTime(endClock)}`
    : "-";
  return `${dateStr || "-"}${weekday ? `（${weekday}）` : ""} ${periodPrefix}${formattedRange}`.trim();
}

async function promptAndSaveCourseMove(course, targetDate, startTime, endTime) {
  const props = course.extendedProps || course;
  const courseCode = String(props.course_code ?? course.course_code ?? "").trim();
  const courseName = props.course_name || course.course_name || course.title || "未命名課程";
  const courseLabel = courseCode ? `${courseCode}・${courseName}` : courseName;
  const teacherLabel = props.teacher_name || course.teacher_name || "未指定";

  const origDateStr = getEventDate(course);
  const origStart = getEventClock(course, "start");
  const origEnd = getEventClock(course, "end");
  const targetDateStr = localDateString(targetDate);

  const origText = formatCourseScheduleLabel(origDateStr, origStart, origEnd);
  const newText = formatCourseScheduleLabel(targetDateStr, startTime, endTime);

  const siblings = findMultiWeekCourseSiblings(course);
  const isMultiWeek = isMultiWeekCourse(course, siblings);
  const details = [
    { label: "課程", value: courseLabel },
    { label: "授課教師", value: teacherLabel },
    { label: "原時段", value: origText },
    { label: "新時段", value: newText },
    {
      label: "調整範圍",
      value: isMultiWeek ? `全學期多週次課程（共 ${siblings.length} 週）` : "單次課程調整",
    },
  ];

  if (isMultiWeek) {
    await window.showChoiceModal({
      title: "確認更改課程時間",
      message: `此課程為全學期多週次課程（共 ${siblings.length} 週），請選擇「單次修改」或「批量修改」：`,
      details,
      showCloseButton: true,
      choices: [
        { label: "單次修改", value: "single", variant: "secondary" },
        { label: "批量修改", value: "batch", variant: "primary" },
        { label: "取消", value: "cancel", variant: "cancel" },
      ],
      onSelect: async (moveMode) => {
        try {
          await saveCourseMove(course, targetDate, startTime, endTime, {
            skipConfirm: true,
            moveMode,
            siblings,
          });
        } catch (err) {
          console.error("課程時間更新失敗", err);
          showToast(err?.message || "課程時間更新失敗，請稍後再試", true);
          await loadAllScheduleData();
        }
      },
    });
    return;
  }

  await window.showConfirmModal({
    title: "確認更改課程時間",
    message: "確定要更改此課程的上課時間嗎？",
    details,
    confirmText: "確定更改",
    cancelText: "取消",
    showCloseButton: true,
    onConfirm: async () => {
      try {
        await saveCourseMove(course, targetDate, startTime, endTime, {
          skipConfirm: true,
          moveMode: "single",
          siblings,
        });
      } catch (err) {
        console.error("課程時間更新失敗", err);
        showToast(err?.message || "課程時間更新失敗，請稍後再試", true);
        await loadAllScheduleData();
      }
    },
  });
}

async function saveCourseMove(course, date, startTime, endTime, options = {}) {
  if (!options.skipConfirm) {
    await promptAndSaveCourseMove(course, date, startTime, endTime);
    return;
  }

  const courseDate = localDateString(date);
  const siblings = Array.isArray(options.siblings) ? options.siblings : findMultiWeekCourseSiblings(course);
  const weekdayNames = ["週日", "週一", "週二", "週三", "週四", "週五", "週六"];
  const targetWeekday = weekdayNames[date.getDay()] || "";
  const targetSpan = findPeriodSpanForTimes(startTime, endTime);
  const targetPeriodText = targetSpan
    ? `${formatPeriodSpan(targetSpan)} 節（${formatPeriodTime(startTime.slice(0, 5))}-${formatPeriodTime(endTime.slice(0, 5))}）`
    : `${formatPeriodTime(startTime.slice(0, 5))}-${formatPeriodTime(endTime.slice(0, 5))}`;

  const moveMode = options.moveMode || "single";

  try {
    if (moveMode === "batch") {
      const origDate = getEventDate(course);
      const dayShift = Math.round(
        (Date.parse(`${courseDate}T00:00:00Z`) - Date.parse(`${origDate}T00:00:00Z`)) /
        (24 * 60 * 60 * 1000)
      );
      const token = localStorage.getItem("authToken") || localStorage.getItem("token");
      const headers = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(`${COURSE_API}/batch/move`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          ids: siblings.map((s) => s.id),
          day_shift: dayShift,
          start_time: `${startTime}:00`,
          end_time: `${endTime}:00`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const conflictList = Array.isArray(data.detail?.conflicts) ? data.detail.conflicts : [];
        const errMsg = conflictList.length
          ? `${data.detail.message || "批次調整衝突"}\n${conflictList.slice(0, 5).join("\n")}${conflictList.length > 5 ? `\n...等共 ${conflictList.length} 筆衝突` : ""}`
          : (typeof data.detail === "string" ? data.detail : data.detail?.message || "批次拖曳更新失敗");
        await window.showConfirmModal({
          title: "無法套用至全學期",
          message: errMsg,
          confirmText: "我知道了",
          hideCancel: true,
          variant: "danger",
        });
        await loadAllScheduleData();
        return;
      }
      showToast(data.message || `已將「${course.course_name || course.title}」全學期共 ${siblings.length} 週調整至 ${targetWeekday} ${targetPeriodText}`);
      await loadAllScheduleData();
      return;
    }

    const token = localStorage.getItem("authToken") || localStorage.getItem("token");
    const singleMoveHeaders = { "Content-Type": "application/json" };
    if (token) singleMoveHeaders.Authorization = `Bearer ${token}`;
    const res = await fetch(`${COURSE_API}/${course.id}/move`, {
      method: "PATCH",
      headers: singleMoveHeaders,
      body: JSON.stringify({ course_date: courseDate, start_time: `${startTime}:00`, end_time: `${endTime}:00` }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = Array.isArray(data.detail)
        ? data.detail.map((item) => item?.msg || JSON.stringify(item)).join("；")
        : (typeof data.detail === "string"
          ? data.detail
          : (data.detail?.message || "拖曳更新失敗"));
      showToast(errMsg, true);
      await loadAllScheduleData();
      return;
    }
    showToast(`已將「${course.course_name || course.title}」調整至 ${courseDate} ${formatPeriodTime(startTime.slice(0, 5))}-${formatPeriodTime(endTime.slice(0, 5))}`);
    await loadAllScheduleData();
  } catch (error) {
    console.error("saveCourseMove error:", error);
    showToast(error?.message || "連線後端失敗，課程時段未更新", true);
    await loadAllScheduleData();
  }
}

window.checkCourseConflict = checkCourseConflict;
window.detectCourseConflict = detectCourseConflict;
window.hasCourseConflict = hasCourseConflict;
window.promptAndSaveCourseMove = promptAndSaveCourseMove;
window.saveCourseMove = saveCourseMove;
window.loadConflicts = loadConflicts;
window.loadAllScheduleData = loadAllScheduleData;
window.setConflictPanelState = setConflictPanelState;

function setConflictPanelState(state, summaryText) {
  const panel = document.getElementById("conflict-panel");
  const summary = document.getElementById("conflict-summary");
  const list = document.getElementById("conflict-list");
  if (!panel || !summary) return;

  panel.classList.remove("checking", "clean", "is-collapsible", "is-expanded");
  panel.removeAttribute("tabindex");
  panel.removeAttribute("aria-expanded");
  if (state === "hidden") {
    panel.classList.add("hidden");
    if (list) list.innerHTML = "";
    summary.textContent = "";
    return;
  }
  if (currentUser?.role !== "student") {
    panel.classList.remove("hidden");
  }
  if (state === "checking") {
    panel.classList.add("checking");
    if (list) list.innerHTML = "";
  } else if (state === "clean") {
    panel.classList.add("clean");
    if (list) list.innerHTML = "";
  }
  summary.textContent = summaryText;
}

// 載入課程與已核准空間借用日曆資料
async function loadAllScheduleData() {
  if (currentUser?.role === "teacher" || currentUser?.role === "student") {
    setConflictPanelState("hidden", "");
  } else {
    setConflictPanelState("checking", "正在檢查排課與空間借用衝突...");
  }
  try {
    const token = localStorage.getItem("authToken") || localStorage.getItem("token");
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const res = await fetch(COURSE_API, { headers });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "無法讀取排課資料");
    scheduleEvents = data.filter((event) => {
      if (isBookingEvent(event)) return ["approved", "checked_out"].includes(getNormalizedCourseStatus(event));
      if (currentUser?.role === "teacher") {
        return String(event.teacher_id) === String(currentUser.id) || getNormalizedCourseStatus(event) === "confirmed";
      }
      if (currentUser?.role === "student") {
        return getNormalizedCourseStatus(event) === "confirmed";
      }
      return true;
    });
    conflictingEventIds = new Set();

    renderWeekGrid();
    renderMonthGrid();
    renderCourseTable(scheduleEvents);
    await loadConflicts();
  } catch (err) {
    setConflictPanelState("error", "衝突偵測載入失敗");
    showToast("無法讀取排課資料，請確認 FastAPI 後端是否啟動", true);
  }
}

function isCurrentTeacherBooking(event) {
  if (!currentUser || currentUser.role !== "teacher" || !isBookingEvent(event)) return false;
  const props = event.extendedProps || event;
  const eventUserId = String(props.user_id ?? props.applicant_id ?? event.user_id ?? "").trim();
  const userId = String(currentUser.id ?? "").trim();
  const eventUsername = String(
    props.username ?? props.applicant_username ?? props.teacher_code ?? event.username ?? ""
  ).trim();
  const userCode = String(currentUser.teacher_code ?? currentUser.username ?? "").trim();
  const rawPurpose = String(props.purpose ?? event.purpose ?? "");
  const purposeMatch = rawPurpose.match(/（借用人：(.+?)\s*\/\s*(.+)）$/);
  const applicantName = String(
    props.applicant_name ?? event.applicant_name ?? (purposeMatch ? purposeMatch[1] : "")
  ).trim();
  const applicantUsername = String(
    eventUsername || (purposeMatch ? purposeMatch[2] : "")
  ).trim();
  const userName = String(currentUser.name ?? "").trim();

  return Boolean(
    (eventUserId && userId && eventUserId === userId) ||
    (applicantUsername && userCode && applicantUsername === userCode) ||
    (applicantName && userName && applicantName === userName)
  );
}

function isConflictRelevantToCurrentTeacher(conflict) {
  if (!currentUser || currentUser.role !== "teacher") return true;
  const userId = String(currentUser.id ?? "").trim();
  const userCode = String(currentUser.teacher_code ?? currentUser.username ?? "").trim();
  const userName = String(currentUser.name ?? "").trim();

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

  const courseIds = (conflict.course_ids || []).map(String);
  const hasOwnCourse = courseIds.some((cid) => {
    const matched = scheduleEvents.find(
      (event) => !isBookingEvent(event) && String(event.id) === cid
    );
    return matched ? isCurrentTeacherCourse(matched) : false;
  });
  if (hasOwnCourse) return true;

  if (conflict.booking_id !== undefined) {
    const targetBookingId = String(conflict.booking_id);
    const matchedBooking = scheduleEvents.find(
      (event) =>
        isBookingEvent(event) &&
        String(event.booking_id ?? String(event.id).replace(/^booking-/, "")) === targetBookingId
    );
    if (matchedBooking && isCurrentTeacherBooking(matchedBooking)) return true;
  }

  return false;
}

function renderConflictPanelList(conflicts) {
  const panel = document.getElementById("conflict-panel");
  const list = document.getElementById("conflict-list");
  if (!panel || !list) return;

  list.innerHTML = "";
  const hasMultiple = Array.isArray(conflicts) && conflicts.length > 1;
  panel.classList.toggle("is-collapsible", hasMultiple);
  panel.classList.remove("is-expanded");
  if (hasMultiple) {
    panel.tabIndex = 0;
    panel.setAttribute("aria-expanded", "false");
    if (!panel.dataset.collapseBound) {
      panel.dataset.collapseBound = "1";
      const togglePanel = () => {
        if (!panel.classList.contains("is-collapsible")) return;
        const next = !panel.classList.contains("is-expanded");
        panel.classList.toggle("is-expanded", next);
        panel.setAttribute("aria-expanded", String(next));
      };
      panel.addEventListener("click", togglePanel);
      panel.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          togglePanel();
        }
      });
    }
  } else {
    panel.removeAttribute("tabindex");
    panel.removeAttribute("aria-expanded");
  }

  conflicts.forEach((c, index) => {
    const li = document.createElement("li");
    if (index > 0) li.className = "conflict-extra-item";
    li.textContent = `【${c.type}】(${c.date}) ${c.detail}`;
    list.appendChild(li);

    if (index === 0 && hasMultiple) {
      const summaryLi = document.createElement("li");
      summaryLi.className = "conflict-summary-item";
      summaryLi.textContent = `其餘衝突：另有 ${conflicts.length - 1} 筆（滑鼠移入查看全部）`;
      list.appendChild(summaryLi);
    }
  });
}

// 取得並渲染時間衝突警告 (GET /api/courses/conflicts)
async function loadConflicts() {
  const isAdmin = currentUser?.role === "admin";
  const isTeacher = currentUser?.role === "teacher";
  if (isTeacher) {
    setConflictPanelState("hidden", "");
  } else {
    setConflictPanelState("checking", "正在檢查排課與空間借用衝突...");
  }
  try {
    const res = await fetch(`${COURSE_API}/conflicts${isAdmin || isTeacher ? "" : "?confirmed_only=true"}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "衝突偵測載入失敗");
    const visibleBookingIds = new Set(scheduleEvents
      .filter(isBookingEvent)
      .map((event) => String(event.booking_id ?? String(event.id).replace(/^booking-/, ""))));
    const visibleCourseIds = new Set(scheduleEvents
      .filter((event) => !isBookingEvent(event))
      .map((event) => String(event.id)));
    const allConflicts = (data.conflicts || []).filter((conflict) => {
      const bookingVisible = conflict.booking_id === undefined || visibleBookingIds.has(String(conflict.booking_id));
      const coursesVisible = !Array.isArray(conflict.course_ids)
        || conflict.course_ids.length === 0
        || conflict.course_ids.every((id) => visibleCourseIds.has(String(id)));
      return bookingVisible && coursesVisible;
    });
    const conflicts = isTeacher
      ? allConflicts.filter(isConflictRelevantToCurrentTeacher)
      : allConflicts;
    conflictingEventIds = new Set(
      conflicts.flatMap((conflict) => [
        ...(conflict.course_ids || []).map(String),
        ...(conflict.booking_id === undefined
          ? []
          : [`booking-${conflict.booking_id}`, String(conflict.booking_id)]),
      ])
    );
    renderWeekGrid();
    renderMonthGrid();

    if (isTeacher) {
      if (conflicts.length === 0) {
        setConflictPanelState("hidden", "");
      } else {
        setConflictPanelState("error", `偵測到 ${conflicts.length} 筆與您相關的排課／空間衝堂，請確認以下時段：`);
        renderConflictPanelList(conflicts);
      }
      return;
    }

    if (conflicts.length === 0) {
      setConflictPanelState("clean", "目前排課與空間借用均無任何時間衝突");
    } else if (isAdmin) {
      setConflictPanelState("error", `偵測到 ${conflicts.length} 筆排課／空間衝堂，請拖曳課表或調整時段：`);
      renderConflictPanelList(conflicts);
    }
  } catch (err) {
    setConflictPanelState("error", "衝突偵測載入失敗");
    conflictingEventIds = new Set();
    renderWeekGrid();
    renderMonthGrid();
  }
}

// 渲染課程清單
function groupCourseTableItems(items) {
  const groupedByKey = new Map();

  items.filter((item) => !isBookingEvent(item)).forEach((item, index) => {
    const itemDate = item.course_date || "";
    const parsedDate = new Date(`${itemDate}T00:00:00`);
    const weekday = Number.isNaN(parsedDate.getTime()) ? null : parsedDate.getDay();
    const semesterKey = getCourseSemesterKey(item, itemDate);
    const key = weekday === null
      ? `unique:${index}`
      : JSON.stringify([
          semesterKey,
          item.course_code || "",
          item.course_name || "",
          item.teacher_id ?? "",
          item.classroom_id ?? item.room_code ?? "",
          weekday,
          (item.start_time || "").slice(0, 5),
          (item.end_time || "").slice(0, 5),
          item.status || "",
        ]);
    let group = groupedByKey.get(key);
    if (!group) {
      group = { records: [] };
      groupedByKey.set(key, group);
    }
    group.records.push(item);
  });

  return [...groupedByKey.values()].flatMap((group) => {
    const batches = splitRecordsByDateGap(group.records, (record) => record.course_date || "", 14);
    return batches.flatMap((records) => {
      const dates = [...new Set(records.map((record) => record.course_date).filter(Boolean))];
      if (dates.length < 2) return records.map((record) => ({ ...record, ids: [record.id] }));

      return [{
        ...records[0],
        id: records[0].id,
        ids: records.map((record) => record.id),
        grouped_dates: dates,
        is_course_group: true,
      }];
    });
  });
}

function getCourseWeekdayName(dateString) {
  const date = new Date(`${dateString}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "";
  return ["日", "一", "二", "三", "四", "五", "六"][date.getDay()];
}

function getSemesterWeekNumber(dateString) {
  const start = Date.parse(`${SEMESTER_START_DATE}T00:00:00Z`);
  const date = Date.parse(`${dateString}T00:00:00Z`);
  if (!Number.isFinite(date)) return null;
  return Math.floor((date - start) / (7 * 24 * 60 * 60 * 1000)) + 1;
}

function formatCourseTableDate(item) {
  const startRaw = typeof item.start_time === "string" ? item.start_time.slice(0, 5) : "";
  const endRaw = typeof item.end_time === "string" ? item.end_time.slice(0, 5) : "";
  const startTime = startRaw ? formatPeriodTime(startRaw) : "";
  const endTime = endRaw ? formatPeriodTime(endRaw) : "";
  if (!item.is_course_group) {
    const itemDate = item.course_date || "";
    return `${itemDate} ${startTime}~${endTime}`.trim();
  }

  const firstDate = item.grouped_dates[0];
  const lastDate = item.grouped_dates[item.grouped_dates.length - 1];
  return `${firstDate} ~ ${lastDate} (每週${getCourseWeekdayName(firstDate)}) ${startTime}~${endTime}`;
}

function positionCourseDatesTooltip(dateCell) {
  const tooltip = document.getElementById("courseDatesTooltip");
  if (!tooltip.classList.contains("is-visible")) return;

  const gap = 8;
  const edge = 8;
  const cellBounds = dateCell.getBoundingClientRect();
  const bounds = tooltip.getBoundingClientRect();
  const maxLeft = window.innerWidth - bounds.width - edge;
  const belowTop = cellBounds.bottom + gap;
  const aboveTop = cellBounds.top - bounds.height - gap;
  const top = belowTop + bounds.height <= window.innerHeight - edge
    ? belowTop
    : aboveTop;
  tooltip.style.left = `${Math.min(Math.max(edge, cellBounds.left), maxLeft)}px`;
  tooltip.style.top = `${Math.min(Math.max(edge, top), window.innerHeight - bounds.height - edge)}px`;
}

function showCourseDatesTooltip(item, dateCell) {
  const tooltip = document.getElementById("courseDatesTooltip");
  const title = document.createElement("div");
  title.className = "course-dates-tooltip-title";
  const courseCode = String(item.course_code ?? "").trim();
  title.textContent = `${[courseCode, item.course_name].filter(Boolean).join(" ")} · 排課日期明細 (共 ${item.grouped_dates.length} 週)`;

  const period = document.createElement("div");
  period.className = "course-dates-tooltip-period";
  const startRaw = typeof item.start_time === "string" ? item.start_time.slice(0, 5) : "";
  const endRaw = typeof item.end_time === "string" ? item.end_time.slice(0, 5) : "";
  const startTime = startRaw ? formatPeriodTime(startRaw) : "";
  const endTime = endRaw ? formatPeriodTime(endRaw) : "";
  period.textContent = `每週${getCourseWeekdayName(item.grouped_dates[0])} ${startTime}~${endTime}`;

  const dates = document.createElement("div");
  dates.className = "course-dates-tooltip-grid";
  item.grouped_dates.forEach((date) => {
    const dateItem = document.createElement("div");
    dateItem.className = "course-dates-tooltip-item";
    const weekNumber = getSemesterWeekNumber(date);
    dateItem.textContent = weekNumber && weekNumber > 0 ? `第 ${weekNumber} 週：${date}` : date;
    dates.appendChild(dateItem);
  });

  tooltip.replaceChildren(title, period, dates);
  tooltip.classList.add("is-visible");
  tooltip.setAttribute("aria-hidden", "false");
  positionCourseDatesTooltip(dateCell);
}

function hideCourseDatesTooltip() {
  const tooltip = document.getElementById("courseDatesTooltip");
  if (!tooltip) return;
  tooltip.classList.remove("is-visible");
  tooltip.setAttribute("aria-hidden", "true");
}

function renderCourseTable(items) {
  const tbody = document.getElementById("course-table-body");
  hideCourseDatesTooltip();
  tbody.replaceChildren();
  const isBookingFilter = activeTableStatusFilter === "booking";
  const visibleItems = (items || []).filter((item) => {
    const isBooking = isBookingEvent(item);
    if (isBookingFilter) {
      if (!isBooking) return false;
      return currentUser.role === "admin" || !isOtherOccupiedEvent(item);
    }
    if (isBooking) return false;
    if (currentUser.role === "teacher" && String(item.teacher_id) !== String(currentUser.id)) {
      return false;
    }
    if (activeTableStatusFilter === "confirmed") return getNormalizedCourseStatus(item) === "confirmed";
    if (activeTableStatusFilter === "pending") return getNormalizedCourseStatus(item) !== "confirmed";
    return true;
  });

  const tableItems = isBookingFilter
    ? [...visibleItems].sort((left, right) =>
      String(getEventDate(left)).localeCompare(String(getEventDate(right))) ||
      String(getEventClock(left, "start")).localeCompare(String(getEventClock(right, "start"))))
    : groupCourseTableItems(visibleItems).sort((left, right) =>
      (left.course_date || "").localeCompare(right.course_date || "") ||
      (left.start_time || "").localeCompare(right.start_time || "") ||
      (left.course_code || "").localeCompare(right.course_code || ""));

  if (tableItems.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 7;
    cell.textContent = activeTableStatusFilter === "all" ? "目前尚無課程" : "沒有符合此狀態的紀錄";
    cell.style.textAlign = "center";
    row.appendChild(cell);
    tbody.appendChild(row);
    return;
  }

  tableItems.forEach((item) => {
    const row = document.createElement("tr");
    row.className = "row-course";

    if (isBookingEvent(item)) {
      const bookingId = getEventBookingId(item);
      if (bookingId) row.dataset.bookingId = bookingId;
      const bookingDetails = getBookingCardDetails(item);
      const typeCell = document.createElement("td");
      typeCell.textContent = item.booking_code || "空間借用";

      const nameCell = document.createElement("td");
      const nameLabel = document.createElement("strong");
      nameLabel.textContent = bookingDetails.name;
      nameCell.appendChild(nameLabel);

      const personCell = document.createElement("td");
      personCell.textContent = bookingDetails.applicantName || "借用人";

      const roomCell = document.createElement("td");
      roomCell.textContent = item.room_code || "未定教室";

      const dateCell = document.createElement("td");
      dateCell.textContent = `${getEventDate(item)} ${getEventClock(item, "start")}-${getEventClock(item, "end")}`;

      const statusCell = document.createElement("td");
      const statusTag = document.createElement("span");
      statusTag.className = "status-tag status-booking";
      statusTag.textContent = "已核准空間借用";
      statusCell.appendChild(statusTag);

      const actionCell = document.createElement("td");
      actionCell.textContent = "-";

      row.append(typeCell, nameCell, personCell, roomCell, dateCell, statusCell, actionCell);
      tbody.appendChild(row);
      return;
    }

    row.dataset.courseId = String(item.id);
    if (Array.isArray(item.ids) && item.ids.length > 0) {
      row.dataset.courseIds = item.ids.map((id) => String(id)).join(",");
    }

    const typeCell = document.createElement("td");
    typeCell.textContent = (item.course_code || "").trim() || "-";

    const nameCell = document.createElement("td");
    const nameLabel = document.createElement("strong");
    nameLabel.textContent = item.course_name || "";
    nameCell.appendChild(nameLabel);

    const personCell = document.createElement("td");
    personCell.textContent = item.teacher_name || "未指派";

    const roomCell = document.createElement("td");
    roomCell.textContent = item.room_code || "未定教室";

    const dateCell = document.createElement("td");
    if (item.is_course_group) {
      dateCell.className = "course-date-cell";
      const dateContent = document.createElement("div");
      dateContent.className = "course-date-content";
      const dateRange = document.createElement("span");
      dateRange.className = "course-date-range";
      dateRange.textContent = formatCourseTableDate(item);
      const weekCount = document.createElement("span");
      weekCount.className = "course-week-count";
      weekCount.textContent = `共 ${item.grouped_dates.length} 週`;
      dateContent.append(dateRange, weekCount);
      dateCell.appendChild(dateContent);
      row.addEventListener("mouseenter", () => showCourseDatesTooltip(item, dateCell));
      row.addEventListener("mouseleave", hideCourseDatesTooltip);
    } else {
      dateCell.textContent = formatCourseTableDate(item);
    }
    const statusCell = document.createElement("td");
    const statusTag = document.createElement("span");
    statusTag.className = "status-tag";
    const isConfirmed = getNormalizedCourseStatus(item) === "confirmed";
    statusTag.classList.add(isConfirmed ? "status-confirmed" : "status-pending");
    statusTag.textContent = isConfirmed ? "已核定" : "待審核";
    statusCell.appendChild(statusTag);

    const actionCell = document.createElement("td");
    const canApprove = currentUser.role === "admin" && !isConfirmed;
    const canManage = currentUser.role === "admin" ||
      (currentUser.role === "teacher" && String(item.teacher_id) === String(currentUser.id));
    if (canApprove || canManage) {
      const actions = document.createElement("div");
      actions.className = "table-actions";
      if (canApprove) {
        const approveButton = document.createElement("button");
        approveButton.type = "button";
        approveButton.className = "btn-confirm";
        approveButton.textContent = "同意";
        approveButton.addEventListener("click", () => confirmCourse(item));
        actions.appendChild(approveButton);
      }
      if (canManage) {
        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.className = "btn-edit";
        editButton.textContent = "修改";
        editButton.addEventListener("click", () => editCourse(item));
        actions.appendChild(editButton);

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "btn-del";
        deleteButton.textContent = "刪除";
        deleteButton.addEventListener("click", () => deleteCourse(item));
        actions.appendChild(deleteButton);
      }
      actionCell.appendChild(actions);
    } else {
      actionCell.textContent = "-";
    }

    row.append(typeCell, nameCell, personCell, roomCell, dateCell, statusCell, actionCell);
    tbody.appendChild(row);
  });
}

function resetCourseForm() {
  editingCourse = null;
  clearTimeout(courseLookupTimer);
  lastLookedUpCourseCode = "";
  setCourseCodeHint("");
  document.getElementById("course-form").reset();
  syncEndTimeOptions();
  document.getElementById("classroom-id").value = "";
  document.getElementById("recurring-schedule-section").classList.remove("hidden");
  document.getElementById("edit-scope-section")?.classList.add("hidden");
  document.getElementById("cancel-course-edit").classList.add("hidden");
  resetRecurringWeekSelection();
  applyRoleUI();
}

function editCourse(item) {
  const firstCourseId = (item.ids || [item.id])[0];
  const course = scheduleEvents.find((entry) => String(entry.id) === String(firstCourseId));
  if (!course || isBookingEvent(course)) {
    showToast("找不到要修改的課程，請重新載入清單", true);
    return;
  }
  if (currentUser.role === "teacher" && String(course.teacher_id) !== String(currentUser.id)) {
    showToast("老師只能修改自己的課程", true);
    return;
  }

  editingCourse = item;
  clearTimeout(courseLookupTimer);
  const normalizedEditCode = normalizeHalfWidthCourseCode(course.course_code || "");
  lastLookedUpCourseCode = normalizedEditCode;
  setCourseCodeHint("");
  document.getElementById("course-code").value = normalizedEditCode;
  document.getElementById("course-name").value = course.course_name || "";
  const matchedTeacher = allTeachers.find((t) => String(t.id) === String(course.teacher_id));
  const teacherVal = currentUser.role === "teacher"
    ? getCurrentTeacherCode()
    : ((matchedTeacher?.username || course.teacher_id) ?? "");
  const teacherIdInput = document.getElementById("teacher-id");
  if (teacherIdInput) {
    teacherIdInput.value = teacherVal;
    const isTeacher = currentUser.role === "teacher";
    teacherIdInput.readOnly = isTeacher;
    teacherIdInput.classList.toggle("input-locked", isTeacher);
    if (isTeacher) {
      teacherIdInput.setAttribute("aria-readonly", "true");
    } else {
      teacherIdInput.removeAttribute("aria-readonly");
    }
  }
  const teacherSelect = document.getElementById("teacher-select");
  if (teacherSelect) {
    teacherSelect.value = Array.from(teacherSelect.options).some((opt) => opt.value === String(teacherVal))
      ? String(teacherVal)
      : "";
  }
  document.getElementById("course-date").value = item.grouped_dates?.[0] || course.course_date || "";
  setTimeSelectValue(document.getElementById("start-time"), (course.start_time || "").slice(0, 5), false);
  syncEndTimeOptions();
  setTimeSelectValue(document.getElementById("end-time"), (course.end_time || "").slice(0, 5), true);

  const rawRoom = course.room_code ?? course.room ?? course.classroom ?? "";
  const normalizedRoom = typeof rawRoom === "string" ? rawRoom.trim() : "";
  const isUnassignedRoom =
    course.classroom_id == null ||
    !normalizedRoom ||
    normalizedRoom === "未定" ||
    normalizedRoom === "未定教室";
  const classroom = !isUnassignedRoom
    ? allClassrooms.find((entry) => String(entry.id) === String(course.classroom_id))
    : null;
  document.getElementById("classroom-search").value = classroom
    ? getClassroomDisplayText(classroom)
    : isUnassignedRoom
      ? ""
      : normalizedRoom;
  document.getElementById("classroom-id").value = isUnassignedRoom
    ? ""
    : String(course.classroom_id);
  document.getElementById("recurring-schedule-section").classList.add("hidden");
  const editScopeSection = document.getElementById("edit-scope-section");
  if (editScopeSection) {
    const isMulti = (item.ids?.length || 0) > 1;
    editScopeSection.classList.toggle("hidden", !isMulti);
    const batchRadio = editScopeSection.querySelector('input[name="edit-course-scope"][value="batch"]');
    if (batchRadio) batchRadio.checked = true;
  }
  document.getElementById("form-title").textContent = item.ids?.length > 1
    ? `修改定期課程（${item.ids.length} 筆）`
    : "修改課程排課";
  document.getElementById("submit-course-btn").textContent = "儲存修改";
  document.getElementById("cancel-course-edit").classList.remove("hidden");
  document.getElementById("form-card").scrollIntoView({ behavior: "smooth", block: "start" });
}

function resolveCourseTeacherLabel(teacherVal) {
  const matched = allTeachers.find(
    (t) => String(t.id) === String(teacherVal) || String(t.username) === String(teacherVal)
  );
  if (matched) return matched.name || matched.username || String(teacherVal);
  if (currentUser?.role === "teacher") return currentUser.name || currentUser.username || String(teacherVal || "-");
  return String(teacherVal || "-");
}

function buildScheduleModalDetails({ courseName, teacherLabel, classroomLabel, dateLabel, timeRangeLabel }) {
  return [
    { label: "課程名稱", value: courseName || "-" },
    { label: "授課教師", value: teacherLabel || "-" },
    { label: "教室", value: classroomLabel || "未定教室" },
    { label: "上課日期／時段", value: [dateLabel, timeRangeLabel].filter(Boolean).join(" · ") || "-" },
  ];
}

async function showScheduleSuccessModal(options) {
  if (typeof window.showConfirmModal !== "function") {
    console.error("[schedule] window.showConfirmModal 未定義，無法顯示中央成功彈窗。", options);
    return;
  }
  try {
    await window.showConfirmModal(options);
  } catch (modalError) {
    console.error("[schedule] 顯示中央成功彈窗失敗：", modalError, options);
  }
}

async function updateCourse(item, payload) {
  const courseIds = item.ids || [item.id];
  const allRecords = courseIds.map((id) => scheduleEvents.find((event) => String(event.id) === String(id)));
  if (allRecords.some((record) => !record || isBookingEvent(record))) {
    showToast("課程清單已變更，請重新載入後再修改", true);
    await loadAllScheduleData();
    return;
  }

  const scopeValue = document.querySelector('input[name="edit-course-scope"]:checked')?.value || "batch";
  const isSingleScope = allRecords.length > 1 && scopeValue === "single";
  const records = isSingleScope ? [allRecords[0]] : allRecords;

  const anchorDate = item.grouped_dates?.[0] || records[0].course_date;
  const dayShift = Math.round(
    (Date.parse(`${payload.course_date}T00:00:00Z`) - Date.parse(`${anchorDate}T00:00:00Z`)) /
    (24 * 60 * 60 * 1000)
  );
  const confirmed = await window.showConfirmModal({
    title: "確認儲存課程修改",
    message: isSingleScope
      ? `確定要僅修改「${item.course_name || payload.course_name}」單週（${payload.course_date}）的課程資料嗎？`
      : records.length > 1
        ? `確定要將修改套用至「${item.course_name || payload.course_name}」全學期共 ${records.length} 週課程嗎？`
        : `確定要儲存「${item.course_name || payload.course_name}」的修改嗎？`,
    confirmText: "確認修改",
    cancelText: "取消",
  });
  if (!confirmed) return;
  try {
    const token = localStorage.getItem("authToken") || localStorage.getItem("token");
    const putHeaders = { "Content-Type": "application/json" };
    if (token) putHeaders.Authorization = `Bearer ${token}`;

    const isBatchUpdate = records.length > 1;
    let updatedCount = 0;
    let revertedToPending = false;

    if (isBatchUpdate) {
      const { course_date: _ignoredDate, ...batchFields } = payload;
      const batchPayload = {
        ...batchFields,
        ids: records.map((record) => record.id),
        day_shift: Number.isFinite(dayShift) ? dayShift : 0,
      };
      const res = await fetch(`${COURSE_API}/batch`, {
        method: "PUT",
        headers: putHeaders,
        body: JSON.stringify(batchPayload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail = Array.isArray(data.detail)
          ? data.detail.map((d) => d?.msg || JSON.stringify(d)).join("；")
          : (typeof data.detail === "string"
            ? data.detail
            : (data.detail?.message || `HTTP ${res.status} 課程批次修改失敗`));
        throw new Error(detail);
      }
      const updatedList = Array.isArray(data.courses) ? data.courses : [];
      const returnedCount = data.updated_count !== undefined && data.updated_count !== null
        ? Number(data.updated_count)
        : updatedList.length;
      if (!Number.isFinite(returnedCount) || returnedCount !== batchPayload.ids.length) {
        throw new Error(
          `批次更新筆數不一致：送出 ${batchPayload.ids.length} 筆，後端實際回傳 ${data.updated_count ?? updatedList.length} 筆。`
        );
      }
      updatedCount = returnedCount;
      revertedToPending = records.some((record, idx) => {
        const wasConfirmed = getNormalizedCourseStatus(record) === "confirmed";
        const nextStatus = updatedList[idx]?.status;
        return wasConfirmed && nextStatus === "pending";
      });
    } else {
      const record = records[0];
      const wasConfirmed = getNormalizedCourseStatus(record) === "confirmed";
      const [year, month, day] = record.course_date.split("-").map(Number);
      const courseDate = localDateString(new Date(year, month - 1, day + dayShift));
      const updatePayload = { ...payload, course_date: courseDate };
      const res = await fetch(
        `${COURSE_API}/${record.id}`,
        {
          method: "PUT",
          headers: putHeaders,
          body: JSON.stringify(updatePayload),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail = Array.isArray(data.detail)
          ? data.detail.map((d) => d?.msg || JSON.stringify(d)).join("；")
          : (typeof data.detail === "string"
            ? data.detail
            : (data.detail?.message || `HTTP ${res.status} 課程修改失敗`));
        throw new Error(detail);
      }
      if (wasConfirmed && data?.course?.status === "pending") {
        revertedToPending = true;
      }
      updatedCount = 1;
    }

    const successMessage = revertedToPending
      ? (updatedCount > 1
        ? `已修改定期課程，共 ${updatedCount} 筆（因異動時間或教室已改為待審核）。`
        : "課程修改成功（因異動時間或教室已改為待審核）。")
      : (updatedCount > 1
        ? `已將修改套用至定期課程，共 ${updatedCount} 週。`
        : "課程排課資料已更新。");
    const teacherLabel = resolveCourseTeacherLabel(payload.teacher_id);
    const classroomLabel = document.getElementById("classroom-search")?.value.trim() || "未定教室";
    const timeRangeLabel = `${formatPeriodTime(payload.start_time.slice(0, 5))} - ${formatPeriodTime(payload.end_time.slice(0, 5))}`;
    const shiftedDates = records.map((record) => {
      const [year, month, day] = record.course_date.split("-").map(Number);
      return localDateString(new Date(year, month - 1, day + (Number.isFinite(dayShift) ? dayShift : 0)));
    });
    const dateLabel = records.length > 1
      ? `${shiftedDates[0]} ~ ${shiftedDates[shiftedDates.length - 1]}（共 ${records.length} 週）`
      : shiftedDates[0];

    resetCourseForm();
    await loadAllScheduleData();
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        { type: "ncnu:schedule-updated" },
        window.location.protocol === "file:" || location.origin === "null" ? "*" : location.origin
      );
    }

    await showScheduleSuccessModal({
      title: "修改成功",
      message: successMessage,
      details: buildScheduleModalDetails({
        courseName: payload.course_name,
        teacherLabel,
        classroomLabel,
        dateLabel,
        timeRangeLabel,
      }),
      badgeText: "✓",
      confirmText: "確定",
      hideCancel: true,
      showCloseButton: true,
    });
  } catch (error) {
    const reason = error?.message === "Failed to fetch"
      ? "無法連線至後端伺服器或被 CORS 阻擋（請確認後端服務已啟動）"
      : (error?.message || "課程修改失敗");
    await loadAllScheduleData();
    await window.showConfirmModal({
      title: "課程修改失敗",
      message: records.length > 1
        ? `批次修改未完成，所有週次皆維持原狀（未部分寫入）：\n${reason}`
        : `無法儲存課程修改：\n${reason}`,
      variant: "danger",
      badgeText: "!",
      confirmText: "確認",
      hideCancel: true,
      showCloseButton: true,
    });
  }
}

// 送出新增排課志願 / 管理員直接排課 (POST /api/courses)
let isSubmittingCourseForm = false;
document.getElementById("course-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (isSubmittingCourseForm) return;
  const startTime = document.getElementById("start-time").value;
  const endTime = document.getElementById("end-time").value;
  if (timeToMinutes(startTime) >= timeToMinutes(endTime)) {
    showToast("結束時間必須晚於開始時間", true);
    return;
  }
  if (overlapsLunchBreak(startTime, endTime)) {
    showToast(LUNCH_BREAK_MESSAGE, true);
    return;
  }

  const roomSearch = document.getElementById("classroom-search").value.trim();
  const roomVal = document.getElementById("classroom-id").value.trim();
  if (roomSearch && !roomVal) {
    showToast("請從教室清單選擇教室，或清空欄位保留待定", true);
    return;
  }
  const selectedWeeks =
    !editingCourse && ["teacher", "admin"].includes(currentUser.role) ? getSelectedWeeks() : [];
  const recurringDates = selectedWeeks.length
    ? getSemesterDates(selectedWeeks, document.getElementById("course-date").value)
    : null;

  const rawTeacherVal = (
    document.getElementById("teacher-id").value.trim() ||
    document.getElementById("teacher-select")?.value.trim() ||
    ""
  );
  if (!rawTeacherVal) {
    showToast("請選擇或輸入授課教師編號", true);
    return;
  }

  const payload = {
    course_code: normalizeHalfWidthCourseCode(document.getElementById("course-code").value),
    course_name: document.getElementById("course-name").value.trim(),
    teacher_id: /^\d+$/.test(rawTeacherVal) ? parseInt(rawTeacherVal, 10) : rawTeacherVal,
    classroom_id: roomVal ? parseInt(roomVal, 10) : null,
    course_date: document.getElementById("course-date").value,
    start_time: startTime + ":00",
    end_time: endTime + ":00",
  };

  const submitBtn = document.getElementById("submit-course-btn");
  isSubmittingCourseForm = true;
  if (submitBtn) submitBtn.disabled = true;

  try {
    if (editingCourse) {
      await updateCourse(editingCourse, payload);
      return;
    }
    payload.status = currentUser.role === "admin" ? "confirmed" : "pending";
    if (recurringDates) payload.dates = recurringDates;

    const token = localStorage.getItem("authToken") || localStorage.getItem("token");
    const authHeaders = {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };

    let res = await fetch(COURSE_API, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify(payload),
    });
    let data = await res.json();

    if (res.status === 409 && data.detail && Array.isArray(data.detail.conflicts)) {
      const conflicts = data.detail.conflicts;
      const details = conflicts.map((c) => ({
        label: [c.week_label || c.date, c.time_range].filter(Boolean).join(" · "),
        value: `【${c.type || "時段衝突"}】${c.name || ""}${c.reason ? `（${c.reason}）` : ""}`,
      }));
      const forceSubmit = await window.showConfirmModal({
        title: "偵測到排課時段衝突",
        message: currentUser.role === "admin"
          ? "所選時段與現有課程或空間借用重疊，仍要直接排入課表嗎？"
          : "所選時段與已核定課程／已核准空間借用重疊，仍要送出志願或選擇其他時間？",
        details,
        collapsibleDetails: conflicts.length > 1,
        warningText: "選擇「仍要排入」將送出並保留為待審或衝突項目；若要避開重疊，請選「選擇其他時間」修改表單。",
        confirmText: "仍要排入",
        cancelText: "選擇其他時間",
        variant: "danger",
        badgeText: "!",
      });
      if (!forceSubmit) return;

      res = await fetch(COURSE_API, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ ...payload, allow_conflict: true }),
      });
      data = await res.json();
    }

    if (!res.ok) {
      const errMsg = typeof data.detail === "string"
        ? data.detail
        : (data.detail?.summary || data.detail?.message || "新增失敗");
      showToast(errMsg, true);
      return;
    }

    const isAdminAssign = currentUser.role === "admin";
    const successMessage = recurringDates
      ? (isAdminAssign
        ? `已直接排入課表：${formatSelectedWeekRange(selectedWeeks)}共 ${recurringDates.length} 筆。`
        : `已成功登記 ${formatSelectedWeekRange(selectedWeeks)}共 ${recurringDates.length} 筆排課志願（待審核）。`)
      : (data.message || (isAdminAssign ? "課程已直接排入課表。" : "課程登記成功，已送出排課志願（待審核）。"));
    const teacherLabel = resolveCourseTeacherLabel(payload.teacher_id);
    const classroomLabel = document.getElementById("classroom-search")?.value.trim() || "未定教室";
    const timeRangeLabel = `${formatPeriodTime(startTime)} - ${formatPeriodTime(endTime)}`;
    const dateOrWeeksLabel = recurringDates
      ? `${formatSelectedWeekRange(selectedWeeks)}（共 ${recurringDates.length} 週）`
      : payload.course_date;

    resetCourseForm();
    await loadAllScheduleData();
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        { type: "ncnu:schedule-updated" },
        window.location.protocol === "file:" || location.origin === "null" ? "*" : location.origin
      );
    }

    await showScheduleSuccessModal({
      title: "排課成功",
      message: successMessage,
      details: buildScheduleModalDetails({
        courseName: payload.course_name,
        teacherLabel,
        classroomLabel,
        dateLabel: dateOrWeeksLabel,
        timeRangeLabel,
      }),
      badgeText: "✓",
      confirmText: "確定",
      hideCancel: true,
      showCloseButton: true,
    });
  } catch (err) {
    showToast("無法連線至後端伺服器", true);
  } finally {
    isSubmittingCourseForm = false;
    if (submitBtn) submitBtn.disabled = false;
  }
});

// 管理員可一次核定同批次的多週課程
async function confirmCourse(item) {
  const courseIds = item.ids || [item.id];
  const isBatch = courseIds.length > 1;
  const confirmed = await window.showConfirmModal({
    title: "確認核定課程",
    message: isBatch
      ? `確定要整批核定「${item.course_name}」共 ${item.grouped_dates.length} 週的排課嗎？`
      : `確定要核定「${item.course_name}」為正式排課嗎？`,
    confirmText: "確認核定",
    cancelText: "取消",
  });
  if (!confirmed) return;
  const token = localStorage.getItem("authToken") || localStorage.getItem("token");
  const authHeaders = { "Content-Type": "application/json" };
  if (token) authHeaders.Authorization = `Bearer ${token}`;
  const url = isBatch
    ? `${COURSE_API}/batch/approve`
    : `${COURSE_API}/${courseIds[0]}`;
  const options = isBatch
    ? {
        method: "PATCH",
        headers: authHeaders,
        body: JSON.stringify({ ids: courseIds }),
      }
    : {
        method: "PUT",
        headers: authHeaders,
        body: JSON.stringify({ status: "confirmed" }),
      };

  try {
    const res = await fetch(url, options);
    const data = await res.json();
    if (!res.ok) {
      showToast(data.detail || "核定失敗", true);
      return;
    }
    showToast(isBatch
      ? `「${item.course_name}」共 ${item.grouped_dates.length} 週已核定`
      : "課程已核定為正式排課");
    await loadAllScheduleData();
  } catch (err) {
    showToast("連線後端失敗，課程未核定", true);
  }
}

// 刪除單筆課程或同批次多週課程
async function deleteCourse(item) {
  const courseIds = item.ids || [item.id];
  const isBatch = courseIds.length > 1;
  const message = isBatch
    ? `確定要整批刪除「${item.course_name}」共 ${item.grouped_dates.length} 週的紀錄嗎？`
    : `確定要刪除「${item.course_name || "此筆排課紀錄"}」嗎？`;
  const confirmed = await window.showConfirmModal({
    title: "確認刪除課程",
    message,
    confirmText: "確認刪除",
    cancelText: "取消",
    variant: "danger",
    warningText: "刪除後無法復原。",
  });
  if (!confirmed) return;

  try {
    const token = localStorage.getItem("authToken") || localStorage.getItem("token");
    const delHeaders = token ? { Authorization: `Bearer ${token}` } : {};
    const url = isBatch
      ? `${COURSE_API}/batch`
      : `${COURSE_API}/${courseIds[0]}`;
    const options = isBatch
      ? {
          method: "DELETE",
          headers: { "Content-Type": "application/json", ...delHeaders },
          body: JSON.stringify({ ids: courseIds }),
        }
      : { method: "DELETE", headers: delHeaders };
    const res = await fetch(url, options);
    const data = await res.json();
    if (!res.ok) {
      showToast(data.detail || "刪除失敗", true);
      return;
    }
    showToast(data.message || (isBatch ? "課程批次刪除完成" : "課程已刪除"));
    await loadAllScheduleData();
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        { type: "ncnu:schedule-updated" },
        window.location.protocol === "file:" || location.origin === "null" ? "*" : location.origin
      );
    }
  } catch (err) {
    showToast("連線後端失敗", true);
  }
}

window.addEventListener("message", (event) => {
  if (event.source !== window.parent || (location.protocol !== "file:" && event.origin !== location.origin)) return;
  if (event.data?.type === "ncnu:semester-updated" && event.data.setting) {
    applySemesterSettings(event.data.setting);
    renderWeekPickerOptions();
    initRecurringWeekSelection();
    updateCalendarControls();
  } else if (event.data?.type === "ncnu:time-format-changed" && event.data.format) {
    setTimeFormat(event.data.format);
  }
});

window.addEventListener("storage", (event) => {
  if (event.key === "ncnuTimeFormat" || event.key === "scheduleTimeFormat") {
    setTimeFormat(event.newValue || "24");
  }
  if (event.key === "ncnuSemesterSetting" && event.newValue) {
    try {
      applySemesterSettings(JSON.parse(event.newValue));
      renderWeekPickerOptions();
      initRecurringWeekSelection();
      updateCalendarControls();
    } catch (_) {}
    return;
  }
  if (event.key !== "currentUser") return;
  const updatedUser = loadStoredUser();
  if (!updatedUser) {
    currentUser = null;
    if (window.parent === window) window.location.replace("index.html");
    return;
  }
  currentUser = updatedUser;
  applyRoleUI();
  loadAllScheduleData();
});

function toIsoDateStr(val) {
  if (typeof val === "string") return val.slice(0, 10);
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const year = val.getFullYear();
    const month = String(val.getMonth() + 1).padStart(2, "0");
    const day = String(val.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  if (val && typeof val === "object") {
    const candidate = val.date ?? val.iso ?? val.dateStr ?? val.value;
    if (candidate != null) return toIsoDateStr(candidate);
  }
  return "";
}

function ensureXlsxLoaded() {
  if (typeof XLSX !== "undefined") return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "js/xlsx.full.min.js";
    script.onload = () => {
      if (typeof XLSX !== "undefined") resolve();
      else reject(new Error("SheetJS 載入後仍無法使用"));
    };
    script.onerror = () => reject(new Error("無法載入本地 Excel 匯出元件"));
    document.head.appendChild(script);
  });
}

function openExportScopeModal() {
  const modal = document.getElementById("exportScopeModal");
  if (modal) modal.hidden = false;
}

function closeExportScopeModal() {
  const modal = document.getElementById("exportScopeModal");
  if (modal) modal.hidden = true;
}

function handleExportButtonClick() {
  if (currentUser?.role === "teacher") {
    openExportScopeModal();
    return;
  }
  exportScheduleToXlsx("all");
}

async function exportScheduleToXlsx(scope = "all") {
  const exportBtn = document.getElementById("export-schedule-xlsx");
  const originalLabel = exportBtn ? exportBtn.textContent : "";
  if (exportBtn) {
    exportBtn.disabled = true;
    exportBtn.textContent = "匯出中...";
  }

  try {
    await ensureXlsxLoaded();

    const role = currentUser?.role || "student";
    const isAdmin = role === "admin";
    const isTeacherMine = role === "teacher" && scope === "mine";
    const exportEvents = (scheduleEvents || []).filter((event) => {
      const isBooking = isBookingEvent(event);
      if (isAdmin) {
        return isBooking ? event.status === "approved" : event.status === "confirmed";
      }
      if (role === "teacher") {
        if (isTeacherMine) {
          return !isBooking && String(event.teacher_id) === String(currentUser.id);
        }
        if (isBooking) return event.status === "approved";
        return String(event.teacher_id) === String(currentUser.id) || event.status === "confirmed";
      }
      return isBooking ? event.status === "approved" : event.status === "confirmed";
    });

    if (!exportEvents.length) {
      showToast(
        isTeacherMine ? "目前沒有屬於您的課程資料可匯出。" : "目前沒有可匯出的課表或空間借用資料。",
        true
      );
      return;
    }

    const formatCellEvent = (event) => {
      const isBooking = isBookingEvent(event);
      const { name: eventName, room, teacher } = getEventText(event);
      const isMasked = !isAdmin && (isBooking || isOtherOccupiedEvent(event));
      if (isBooking) {
        const details = getBookingCardDetails(event);
        return isMasked
          ? `${details.name}\n(${room})`
          : `${details.name}\n(${room}${details.applicantName ? ` / ${details.applicantName}` : ""})`;
      }
      const baseName = isMasked ? `${eventName} [已借用]` : eventName;
      return isMasked
        ? `${baseName}\n(${room})`
        : `${baseName}\n(${room}${teacher ? ` / ${teacher}` : ""})`;
    };

    // 工作表 1：週課表矩陣總覽（橫軸星期一～星期日，縱軸 A～L 節次）
    const baseDate = scheduleWeekDate instanceof Date && !Number.isNaN(scheduleWeekDate.getTime())
      ? scheduleWeekDate
      : new Date();
    let rawWeekDates = typeof getWeekDates === "function" ? getWeekDates(baseDate) : [];
    if (!Array.isArray(rawWeekDates) || rawWeekDates.length < 7) {
      const start = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
      start.setDate(start.getDate() - start.getDay());
      rawWeekDates = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return d;
      });
    }
    const weekDates = rawWeekDates.slice(0, 7).map(toIsoDateStr);
    const mondayToSundayIndices = [1, 2, 3, 4, 5, 6, 0];
    const dayLabels = ["星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日"];
    const matrixHeader = [
      "節次",
      "時間",
      ...mondayToSundayIndices.map((idx, i) => {
        const dateText = weekDates[idx] ? weekDates[idx].slice(5) : "";
        return dateText ? `${dayLabels[i]} (${dateText})` : dayLabels[i];
      }),
    ];

    const matrixRows = LESSON_PERIODS.map((period, periodIdx) => {
      const row = [period.code, `${period.start}-${period.end}`];
      mondayToSundayIndices.forEach((dayIdx) => {
        const targetDate = weekDates[dayIdx];
        const cellItems = exportEvents.filter((event) => {
          if (getEventDate(event) !== targetDate) return false;
          const span = getEventPeriodSpan(event);
          return span && periodIdx >= span.first && periodIdx <= span.last;
        });
        row.push(cellItems.map(formatCellEvent).join("\n---\n"));
      });
      return row;
    });

    const matrixSheet = XLSX.utils.aoa_to_sheet([matrixHeader, ...matrixRows]);
    matrixSheet["!cols"] = [
      { wch: 8 },
      { wch: 14 },
      ...dayLabels.map(() => ({ wch: 24 })),
    ];

    // 工作表 2：課程明細清單
    const sortedEvents = exportEvents.slice().sort((a, b) =>
      (getEventDate(a) || "").localeCompare(getEventDate(b) || "") ||
      (getEventClock(a, "start") || "").localeCompare(getEventClock(b, "start") || "")
    );

    const detailHeader = isAdmin
      ? ["類型", "代碼", "課程／活動名稱", "教師／借用人", "教室", "日期", "時段", "節次", "狀態"]
      : ["代碼", "課程／活動名稱", "授課教師", "教室", "上課日期", "時段", "節次", "狀態"];

    const detailRows = sortedEvents.map((event) => {
      const props = event.extendedProps || event;
      const isBooking = isBookingEvent(event);
      const { name: eventName, room, teacher } = getEventText(event);
      const isMasked = !isAdmin && (isBooking || isOtherOccupiedEvent(event));
      const bookingDetails = isBooking ? getBookingCardDetails(event) : null;
      const span = getEventPeriodSpan(event);
      const periodCode = span ? formatPeriodSpan(span).replace("節", "") : "-";
      const timeRange = `${getEventClock(event, "start")} - ${getEventClock(event, "end")}`;
      const statusLabel = getCourseStatus(event, isBooking).label;
      const dateValue = getEventDate(event) || "-";
      const codeValue = isBooking ? "-" : (props.course_code || event.course_code || "-");
      const displayName = isBooking
        ? bookingDetails.name
        : (isMasked ? `${eventName} [已借用]` : eventName);

      if (isAdmin) {
        const personValue = isBooking
          ? [bookingDetails.applicantName, bookingDetails.username].filter(Boolean).join(" / ") || "-"
          : (teacher || "未指派");
        return [
          isBooking ? "空間借用" : "課程",
          codeValue,
          displayName,
          personValue,
          room,
          dateValue,
          timeRange,
          periodCode,
          statusLabel,
        ];
      }

      return [
        codeValue,
        displayName,
        isMasked ? "-" : (teacher || "未指派"),
        room,
        dateValue,
        timeRange,
        periodCode,
        statusLabel,
      ];
    });

    const detailSheet = XLSX.utils.aoa_to_sheet([detailHeader, ...detailRows]);
    detailSheet["!cols"] = isAdmin
      ? [
          { wch: 10 },
          { wch: 12 },
          { wch: 28 },
          { wch: 20 },
          { wch: 14 },
          { wch: 13 },
          { wch: 15 },
          { wch: 10 },
          { wch: 14 },
        ]
      : [
          { wch: 12 },
          { wch: 28 },
          { wch: 14 },
          { wch: 14 },
          { wch: 13 },
          { wch: 15 },
          { wch: 10 },
          { wch: 14 },
        ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, matrixSheet, "週課表矩陣總覽");
    XLSX.utils.book_append_sheet(workbook, detailSheet, "課程明細清單");

    const today = new Date();
    const yyyymmdd = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, "0"),
      String(today.getDate()).padStart(2, "0"),
    ].join("");
    const filenamePrefix = role === "teacher"
      ? (isTeacherMine ? "1151_我的課表" : "1151_全院課表")
      : "1151_管院課表";
    const filename = `${filenamePrefix}_${yyyymmdd}.xlsx`;

    const wbout = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
    const blob = new Blob([wbout], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    showToast(`已匯出 ${filename}`);
  } catch (error) {
    console.error("匯出 Excel 失敗:", error);
    showToast(`匯出 Excel 失敗：${error?.message || "未知錯誤"}`, true);
  } finally {
    if (exportBtn) {
      exportBtn.disabled = false;
      exportBtn.textContent = originalLabel;
    }
  }
}