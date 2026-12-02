const COURSE_API = "http://127.0.0.1:8000/api/courses";
const BOOKING_API = "http://127.0.0.1:8000/api/bookings";
const SEMESTER_START_DATE = "2026-09-07";
const LUNCH_BREAK_MESSAGE = "下午課程最早需從 13:30 開始（12:00 - 13:30 為午休時間）";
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
// 讀取登入使用者資訊；若直接開啟頁面未登入，預設提供一組教師測試帳號方便檢視
let currentUser = JSON.parse(localStorage.getItem("currentUser")) || {
  id: 1,
  name: "測試教師",
  role: "teacher",
};

let is24Hour = localStorage.getItem("scheduleTimeFormat") !== "12";
let scheduleEvents = [];
let conflictingEventIds = new Set();
let scheduleWeekDate = new Date();
let scheduleMonthDate = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let activeScheduleView = "week";

// 初始化頁面
document.addEventListener("DOMContentLoaded", () => {
  applyRoleUI();
  prefillBookingApplicant();
  initRecurringWeekSelection();
  document.querySelectorAll("#timeFormatSegmented [data-format]").forEach((button) => {
    button.addEventListener("click", () => setTimeFormat(button.dataset.format));
  });
  document.getElementById("calendar-prev").addEventListener("click", () => navigateCalendar(-1));
  document.getElementById("calendar-next").addEventListener("click", () => navigateCalendar(1));
  document.getElementById("calendar-today").addEventListener("click", goToToday);
  document.querySelectorAll(".calendar-view-btn").forEach((button) => {
    button.addEventListener("click", () => setScheduleView(button.dataset.view));
  });
  updateTimeFormatButton();
  renderWeekGrid();
  renderMonthGrid();
  setScheduleView("week");
  loadAllScheduleData();
});

// 顯示浮動提示訊息
function showToast(msg, isError = false) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.style.background = isError ? "#D38882" : "#7F988D";
  toast.style.display = "block";
  setTimeout(() => {
    toast.style.display = "none";
  }, 3200);
}

function timeToMinutes(value) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function overlapsLunchBreak(startTime, endTime) {
  return timeToMinutes(startTime) < 13 * 60 + 30 && timeToMinutes(endTime) > 12 * 60;
}

// 依據登入身分調整畫面權限與欄位
function applyRoleUI() {
  document.getElementById("user-info").textContent = `${currentUser.name} (ID: ${currentUser.id})`;
  document.getElementById("user-role-badge").textContent = currentUser.role.toUpperCase();
  document.getElementById("booking-card").classList.remove("hidden");

  const isAdmin = currentUser.role === "admin";
  const isTeacher = currentUser.role === "teacher";
  document.getElementById("recurring-schedule-section").classList.toggle("hidden", !isTeacher);
  if (!isTeacher) resetRecurringWeekSelection();

  // 學生僅能瀏覽日曆，隱藏新增表單與衝突明細
  document.getElementById("form-card").classList.toggle("hidden", !isAdmin && !isTeacher);
  document.getElementById("conflict-list").classList.toggle("hidden", !isAdmin);

  if (isTeacher) {
    document.getElementById("form-title").textContent = "教師登記排課志願";
    document.getElementById("submit-course-btn").textContent = "送出志願登記";
    document.getElementById("teacher-id").value = currentUser.id;
    document.getElementById("teacher-id").readOnly = true;
  } else if (isAdmin) {
    document.getElementById("form-title").textContent = "管理員直接指派排課";
    document.getElementById("submit-course-btn").textContent = "確認並排入課表";
    document.getElementById("teacher-id").readOnly = false;
  }
}

// 測試用：一鍵在教師與管理員之間切換，方便驗收不同權限功能
function switchDemoRole() {
  if (currentUser.role === "teacher") {
    currentUser = { ...currentUser, role: "admin", name: currentUser.name.replace(" (管理員)", "") + " (管理員)" };
  } else {
    currentUser = { ...currentUser, role: "teacher", name: currentUser.name.replace(" (管理員)", "") };
  }
  localStorage.setItem("currentUser", JSON.stringify(currentUser));
  applyRoleUI();
  prefillBookingApplicant();
  renderWeekGrid();
  renderMonthGrid();
  loadAllScheduleData();
  showToast(`已切換為 ${currentUser.role} 身分檢視`);
}

function logout() {
  localStorage.removeItem("currentUser");
  window.location.href = "index.html";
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

function prefillBookingApplicant() {
  document.getElementById("booking-applicant-name").value = currentUser.name || "";
  document.getElementById("booking-username").value = currentUser.username || "";
}

function initRecurringWeekSelection() {
  const fullSemester = document.getElementById("full-semester-checkbox");
  const weekInputs = Array.from(document.querySelectorAll('input[name="schedule-week"]'));
  fullSemester.addEventListener("change", () => {
    weekInputs.forEach((input) => {
      input.checked = fullSemester.checked;
    });
  });
  weekInputs.forEach((input) => {
    input.addEventListener("change", () => {
      fullSemester.checked = weekInputs.every((weekInput) => weekInput.checked);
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
  const weekdayOffset = (weekday + 6) % 7;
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

function getEventDate(event) {
  const props = event.extendedProps || {};
  const explicitDate = event.course_date || event.booking_date || props.course_date || props.booking_date;
  if (typeof explicitDate === "string") return explicitDate.slice(0, 10);
  const start = event.start || props.start;
  if (start instanceof Date) return localDateString(start);
  if (typeof start === "string") return start.slice(0, 10);
  return "";
}

function getEventPeriodSpan(event) {
  const startTime = getEventClock(event, "start");
  const endTime = getEventClock(event, "end");
  if (!startTime || !endTime) return null;
  const startMinute = timeToMinutes(startTime);
  const endMinute = timeToMinutes(endTime);
  const occupied = LESSON_PERIODS
    .map((period, index) => ({
      index,
      start: timeToMinutes(period.start),
      end: timeToMinutes(period.end),
    }))
    .filter((period) => startMinute < period.end && endMinute > period.start);
  if (occupied.length === 0) return null;
  return { first: occupied[0].index, last: occupied[occupied.length - 1].index };
}

function formatPeriodSpan(span) {
  const startCode = LESSON_PERIODS[span.first].code;
  const endCode = LESSON_PERIODS[span.last].code;
  return startCode === endCode ? startCode : `${startCode}–${endCode}`;
}

function formatPeriodTime(value) {
  const [hours, minutes] = value.split(":").map(Number);
  const date = new Date(2000, 0, 1, hours, minutes);
  return new Intl.DateTimeFormat("zh-TW", is24Hour
    ? { hour: "2-digit", minute: "2-digit", hour12: false }
    : { hour: "numeric", minute: "2-digit", hour12: true }).format(date);
}

function getEventText(event) {
  const props = event.extendedProps || {};
  const isBooking = Boolean(event.is_booking || props.is_booking);
  return {
    isBooking,
    name: isBooking ? props.purpose || event.purpose || "未命名活動" : props.course_name || event.course_name || event.title || "未命名課程",
    room: props.room_code || event.room_code || "未定教室",
    teacher: props.teacher_name || event.teacher_name || "",
  };
}

function getBookingCardDetails(event) {
  const props = event.extendedProps || event;
  const purpose = props.purpose || event.purpose || "未命名活動";
  const match = purpose.match(/^(.*)（借用人：(.+?)\s*\/\s*(.+)）$/);
  return {
    name: match ? match[1] : purpose,
    applicantName: match ? match[2] : props.applicant_name || event.applicant_name || "",
    username: match ? match[3] : props.username || event.username || "",
  };
}

function getCourseStatus(event, isBooking) {
  const props = event.extendedProps || event;
  if (conflictingEventIds.has(String(event.id))) {
    return { label: "衝堂警示", className: "status-conflict" };
  }
  if (isBooking) return { label: "空間借用", className: "status-booking" };
  if (props.status === "confirmed") return { label: "已核定", className: "status-confirmed" };
  return { label: "志願待審", className: "status-pending" };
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
  const bookingDetails = isBooking ? getBookingCardDetails(event) : null;
  const name = bookingDetails ? bookingDetails.name : eventName;
  const courseCode = props.course_code || event.course_code || "";
  const startTime = getEventClock(event, "start");
  const endTime = getEventClock(event, "end");
  const person = isBooking
    ? [bookingDetails.applicantName, bookingDetails.username].filter(Boolean).join(" / ")
    : teacher || "未指派";
  const status = getCourseStatus(event, isBooking);

  tooltip.replaceChildren();
  const title = document.createElement("div");
  title.className = "course-hover-title";
  title.textContent = [courseCode, name].filter(Boolean).join(" · ");
  tooltip.appendChild(title);

  const period = document.createElement("div");
  period.className = "course-hover-detail";
  period.textContent = `${formatPeriodSpan(item.span)} (${startTime} - ${endTime})`;
  tooltip.appendChild(period);

  const details = document.createElement("div");
  details.className = "course-hover-detail";
  details.textContent = `教室：${room} ｜ ${isBooking ? "借用人" : "教師"}：${person}`;
  tooltip.appendChild(details);

  const statusLabel = document.createElement("span");
  statusLabel.className = `course-hover-status ${status.className}`;
  statusLabel.textContent = status.label;
  tooltip.appendChild(statusLabel);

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
  is24Hour = format === "24";
  localStorage.setItem("scheduleTimeFormat", is24Hour ? "24" : "12");
  updateTimeFormatButton();
  renderWeekGrid();
}

function updateCalendarControls() {
  const range = document.getElementById("calendar-range");
  if (!range) return;
  if (activeScheduleView === "month") {
    range.textContent = `${scheduleMonthDate.getFullYear()}年${scheduleMonthDate.getMonth() + 1}月`;
    return;
  }
  const week = getWeekDates(scheduleWeekDate);
  const formatter = new Intl.DateTimeFormat("zh-TW", { year: "numeric", month: "numeric", day: "numeric" });
  range.textContent = `${formatter.format(week[0])} – ${formatter.format(week[6])}`;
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
  cell.style.gridRow = String(periodIndex + 2);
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
    if (course) await moveCourseToPeriod(course, date, periodIndex);
  });
  return cell;
}

function fillCourseForm(date, period) {
  const dateValue = localDateString(date);
  document.getElementById("booking-date").value = dateValue;
  document.getElementById("booking-start-time").value = period.start;
  document.getElementById("booking-end-time").value = period.end;
  if (!document.getElementById("form-card").classList.contains("hidden")) {
    document.getElementById("course-date").value = dateValue;
    document.getElementById("start-time").value = period.start;
    document.getElementById("end-time").value = period.end;
  }
}

function getGridEventItems(dates) {
  const dateIndexes = new Map(dates.map((date, index) => [localDateString(date), index]));
  const items = scheduleEvents.map((event) => {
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

function createPeriodEventCard(item) {
  const event = item.event;
  const props = event.extendedProps || event;
  const { isBooking, name: eventName, room, teacher } = getEventText(event);
  const bookingDetails = isBooking ? getBookingCardDetails(event) : null;
  const name = bookingDetails ? bookingDetails.name : eventName;
  const span = item.span;
  const card = document.createElement("article");
  card.className = "period-event";
  if (item.overlapCount >= 2) card.classList.add("compact-card");
  if (isBooking) card.classList.add("schedule-booking");
  else card.classList.add(props.status === "confirmed" ? "status-confirmed" : "status-pending");
  if (conflictingEventIds.has(String(event.id))) card.classList.add("schedule-conflict");
  card.style.gridColumn = String(item.dayIndex + 2);
  card.style.gridRow = `${span.first + 2} / ${span.last + 3}`;
  const laneCount = item.laneCount || 1;
  card.style.width = `calc(${100 / laneCount}% - 8px)`;
  card.style.marginLeft = `calc(${(item.lane || 0) * 100 / laneCount}% + 4px)`;
  if (item.overlapCount < 2 && span) {
    const range = document.createElement("div");
    range.className = "period-event-range";
    range.textContent = formatPeriodSpan(span);
    card.appendChild(range);
  }
  const title = document.createElement("div");
  title.className = "period-event-name";
  title.textContent = name;
  card.appendChild(title);
  if (item.overlapCount < 2) {
    const meta = document.createElement("div");
    meta.className = "period-event-meta";
    meta.textContent = isBooking
      ? [room, bookingDetails.applicantName].filter(Boolean).join(" · ")
      : [room, teacher].filter(Boolean).join(" · ");
    card.appendChild(meta);
  }

  card.addEventListener("mouseenter", (pointerEvent) => showCourseTooltip(item, pointerEvent));
  card.addEventListener("mousemove", positionCourseTooltip);
  card.addEventListener("mouseleave", hideCourseTooltip);

  if (currentUser.role === "admin" && !isBooking) {
    card.draggable = true;
    card.addEventListener("dragstart", (dragEvent) => {
      dragEvent.dataTransfer.setData("text/plain", String(event.id));
      dragEvent.dataTransfer.effectAllowed = "move";
    });
  }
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
    const row = index + 2;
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
  });

  getGridEventItems(dates).forEach((item) => grid.appendChild(createPeriodEventCard(item)));
  updateCalendarControls();
}

function createMonthEventCard(event) {
  const props = event.extendedProps || event;
  const { isBooking, name, room, teacher } = getEventText(event);
  const card = document.createElement("div");
  card.className = "month-event";
  if (isBooking) card.classList.add("schedule-booking");
  else card.classList.add(props.status === "confirmed" ? "status-confirmed" : "status-pending");
  if (conflictingEventIds.has(String(event.id))) card.classList.add("schedule-conflict");

  const span = getEventPeriodSpan(event);
  if (span) {
    const range = document.createElement("div");
    range.textContent = formatPeriodSpan(span);
    card.appendChild(range);
  }
  const title = document.createElement("div");
  title.className = "month-event-name";
  title.textContent = name;
  card.appendChild(title);
  const meta = document.createElement("div");
  meta.className = "month-event-meta";
  meta.textContent = [room, !isBooking && teacher].filter(Boolean).join(" · ");
  card.appendChild(meta);

  if (currentUser.role === "admin" && !isBooking) {
    card.draggable = true;
    card.addEventListener("dragstart", (dragEvent) => {
      dragEvent.dataTransfer.setData("text/plain", String(event.id));
      dragEvent.dataTransfer.effectAllowed = "move";
    });
  }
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
      .filter((event) => getEventDate(event) === localDateString(date))
      .forEach((event) => eventList.appendChild(createMonthEventCard(event)));
    cell.appendChild(eventList);

    cell.addEventListener("dragover", (dragEvent) => {
      if (currentUser.role === "admin") dragEvent.preventDefault();
    });
    cell.addEventListener("drop", async (dropEvent) => {
      if (currentUser.role !== "admin") return;
      dropEvent.preventDefault();
      const courseId = dropEvent.dataTransfer.getData("text/plain");
      const course = scheduleEvents.find((item) => String(item.id) === courseId);
      if (course && !course.is_booking) await moveCourseToDate(course, date);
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

async function saveCourseMove(course, date, startTime, endTime) {
  const courseDate = localDateString(date);
  try {
    const res = await fetch(`${COURSE_API}/${course.id}/move`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ course_date: courseDate, start_time: `${startTime}:00`, end_time: `${endTime}:00` }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.detail || "拖曳更新失敗", true);
      return;
    }
    showToast(`已將「${course.course_name || course.title}」調整至 ${courseDate} ${startTime.slice(0, 5)}-${endTime.slice(0, 5)}`);
    await loadAllScheduleData();
  } catch (error) {
    showToast("連線後端失敗，課程時段未更新", true);
  }
}

// 載入課程清單與衝突偵測資料
async function loadAllScheduleData() {
  try {
    // 老師登入時可選擇看全部課表或只看自己；此處撈全部課表方便參考空堂，並在操作鈕做權限控管
    const res = await fetch(COURSE_API);
    const courses = await res.json();
    scheduleEvents = courses;
    conflictingEventIds = new Set();

    renderWeekGrid();
    renderMonthGrid();

    // 過濾掉空間借用，下方表格只顯示正式課程
    const onlyCourses = courses.filter((item) => !item.is_booking);
    renderCourseTable(onlyCourses);
    
    await loadConflicts();
  } catch (err) {
    showToast("無法讀取排課資料，請確認 FastAPI 後端是否啟動", true);
  }
}

// 取得並渲染時間衝突警告 (GET /api/courses/conflicts)
async function loadConflicts() {
  const panel = document.getElementById("conflict-panel");
  const summary = document.getElementById("conflict-summary");
  const list = document.getElementById("conflict-list");

  panel.classList.remove("clean");
  panel.classList.add("checking");
  summary.textContent = "正在檢查排課與空間借用衝突...";
  list.innerHTML = "";
  try {
    const res = await fetch(`${COURSE_API}/conflicts`);
    const data = await res.json();
    conflictingEventIds = new Set(
      data.conflicts.flatMap((conflict) => [
        ...(conflict.course_ids || []).map(String),
        ...(conflict.booking_id === undefined ? [] : [`booking-${conflict.booking_id}`]),
      ])
    );
    renderWeekGrid();
    renderMonthGrid();

    if (data.total_conflicts === 0) {
      panel.classList.remove("checking");
      panel.classList.add("clean");
      summary.textContent = "目前排課與空間借用均無任何時間衝突";
    } else {
      panel.classList.remove("checking");
      panel.classList.remove("clean");
      if (currentUser.role === "admin") {
        summary.textContent = `偵測到 ${data.total_conflicts} 筆排課／空間衝堂，請拖曳課表或調整時段：`;
        data.conflicts.forEach((c) => {
          const li = document.createElement("li");
          li.textContent = `【${c.type}】(${c.date}) ${c.detail}`;
          list.appendChild(li);
        });
      } else {
        summary.textContent = `偵測到 ${data.total_conflicts} 筆排課／空間衝堂，管理員正在確認。`;
      }
    }
  } catch (err) {
    panel.classList.remove("checking", "clean");
    conflictingEventIds = new Set();
    renderWeekGrid();
    renderMonthGrid();
    summary.textContent = "衝突偵測載入失敗";
  }
}

// 渲染下方課程清單表格
function renderCourseTable(courses) {
  const tbody = document.getElementById("course-table-body");
  if (!courses || courses.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;">目前尚無任何排課資料</td></tr>`;
    return;
  }

  tbody.innerHTML = courses
    .map((c) => {
      const isConfirmed = c.status === "confirmed";
      const statusBadge = isConfirmed
        ? `<span class="status-tag status-confirmed">已核定</span>`
        : `<span class="status-tag status-pending">志願待審</span>`;

      // 權限判斷：管理員可審核與刪除全部；教師僅能刪除自己的課程
      const canDelete =
        currentUser.role === "admin" ||
        (currentUser.role === "teacher" && c.teacher_id === currentUser.id);
      const canConfirm = currentUser.role === "admin" && !isConfirmed;

      return `
        <tr>
          <td>${c.course_code}</td>
          <td><strong>${c.course_name}</strong></td>
          <td>${c.teacher_name} (ID:${c.teacher_id})</td>
          <td>${c.room_code}</td>
          <td>${c.course_date} ${c.start_time.slice(0, 5)}~${c.end_time.slice(0, 5)}</td>
          <td>${statusBadge}</td>
          <td>
            ${canConfirm ? `<button class="btn-confirm" onclick="confirmCourse(${c.id})">核定</button>` : ""}
            ${canDelete ? `<button class="btn-del" onclick="deleteCourse(${c.id})">刪除</button>` : "-"}
          </td>
        </tr>
      `;
    })
    .join("");
}

// 送出新增排課志願 / 管理員直接排課 (POST /api/courses)
document.getElementById("course-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const startTime = document.getElementById("start-time").value;
  const endTime = document.getElementById("end-time").value;
  if (overlapsLunchBreak(startTime, endTime)) {
    showToast(LUNCH_BREAK_MESSAGE, true);
    return;
  }

  const roomVal = document.getElementById("classroom-id").value.trim();
  const selectedWeeks = currentUser.role === "teacher" ? getSelectedWeeks() : [];
  const recurringDates = selectedWeeks.length
    ? getSemesterDates(selectedWeeks, document.getElementById("course-date").value)
    : null;

  const payload = {
    course_code: document.getElementById("course-code").value.trim(),
    course_name: document.getElementById("course-name").value.trim(),
    teacher_id: parseInt(document.getElementById("teacher-id").value, 10),
    classroom_id: roomVal ? parseInt(roomVal, 10) : null,
    course_date: document.getElementById("course-date").value,
    start_time: startTime + ":00",
    end_time: endTime + ":00",
    status: currentUser.role === "admin" ? "confirmed" : "pending",
  };
  if (recurringDates) payload.dates = recurringDates;

  try {
    const res = await fetch(COURSE_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (!res.ok) {
      showToast(data.detail || "新增失敗", true);
      return;
    }

    if (recurringDates) {
      showToast(`已成功登記${formatSelectedWeekRange(selectedWeeks)}共 ${recurringDates.length} 筆排課志願（待審核）`);
    } else {
      showToast(data.message || "課程登記成功");
    }
    e.target.reset();
    applyRoleUI();
    loadAllScheduleData();
  } catch (err) {
    showToast("無法連線至後端伺服器", true);
  }
});

document.getElementById("booking-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const startTime = document.getElementById("booking-start-time").value;
  const endTime = document.getElementById("booking-end-time").value;
  if (timeToMinutes(startTime) >= timeToMinutes(endTime)) {
    showToast("結束時間必須晚於開始時間", true);
    return;
  }
  if (overlapsLunchBreak(startTime, endTime)) {
    showToast(LUNCH_BREAK_MESSAGE, true);
    return;
  }

  const classroomId = Number(document.getElementById("booking-classroom-id").value);
  if (!Number.isInteger(classroomId) || classroomId < 1) {
    showToast("請輸入有效的教室編號", true);
    return;
  }
  const payload = {
    purpose: document.getElementById("booking-purpose").value.trim(),
    applicant_name: document.getElementById("booking-applicant-name").value.trim(),
    username: document.getElementById("booking-username").value.trim(),
    classroom_id: classroomId,
    booking_date: document.getElementById("booking-date").value,
    start_time: `${startTime}:00`,
    end_time: `${endTime}:00`,
  };

  try {
    const res = await fetch(BOOKING_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.detail || "空間租借申請失敗", true);
      return;
    }

    showToast(data.message || "空間租借申請已送出");
    e.target.reset();
    prefillBookingApplicant();
    await loadAllScheduleData();
  } catch (error) {
    showToast("無法連線至後端伺服器，空間租借申請未送出", true);
  }
});

// 管理員單擊「核定」將 pending 改為 confirmed (PUT /api/courses/{id})
async function confirmCourse(courseId) {
  try {
    const res = await fetch(
      `${COURSE_API}/${courseId}?operator_id=${currentUser.id}&operator_role=${currentUser.role}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "confirmed" }),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      showToast(data.detail || "核定失敗", true);
      return;
    }
    showToast("課程已核定為正式排課");
    loadAllScheduleData();
  } catch (err) {
    showToast("連線後端失敗", true);
  }
}

// 刪除課程 (DELETE /api/courses/{id})
async function deleteCourse(courseId) {
  if (!confirm("確定要刪除此筆排課紀錄嗎？")) return;

  try {
    const res = await fetch(
      `${COURSE_API}/${courseId}?operator_id=${currentUser.id}&operator_role=${currentUser.role}`,
      { method: "DELETE" }
    );
    const data = await res.json();
    if (!res.ok) {
      showToast(data.detail || "刪除失敗", true);
      return;
    }
    showToast("課程已刪除");
    loadAllScheduleData();
  } catch (err) {
    showToast("連線後端失敗", true);
  }
}