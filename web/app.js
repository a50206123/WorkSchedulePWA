import { createDemoStore } from "./mock-data.js";
import {
  WEEKDAY_MON_FIRST,
  SNAP_MINUTES,
  MIN_TIMED_DURATION_MIN,
  DEFAULT_TIMED_DURATION_MIN,
  getTaipeiTodayYmd,
  getTaipeiNowMinutes,
  addDaysYmd,
  addMonthsYmd,
  getWeekYmds,
  getMonthWeeks,
  formatTaipeiIso,
  parseTaipeiDateTime,
  minutesToHm,
  hmToMinutes,
  snapMinutes,
  clipTimedTaskToDay,
  layoutDaySegments,
  getAllDayTasksForDate,
  layoutAllDayWeek,
  collectCasesInYmdRange,
  shiftTimedTaskDate,
  resizeTimedTaskDate,
  shiftAllDayTaskDate,
  toTimedDate,
  toAllDayDate,
  clampEndDateTime,
  validateEndNotBeforeStart,
  formatDayHeading,
  formatWeekHeading,
  formatMonthHeading,
  formatShortMd,
  formatShortMdWd,
  formatSegmentTimeLabel,
  formatTaskDateSummary,
  parseYmd,
} from "./dates.js";

/* ===== 儲存鍵與常數 ===== */
const STORAGE = {
  workerUrl: "np.workerUrl",
  appKey: "np.appKey",
  demoMode: "np.demoMode",
  mainView: "np.mainView",
  range: "np.range",
  groupBy: "np.groupBy",
};

const APP_VERSION = "1.0.13";
const HOUR_HEIGHT = 52;
const LONG_PRESS_MS = 500;
const TOUCH_HOLD_SLOP_PX = 8;
const MOUSE_DRAG_SLOP_PX = 6;
const TOUCH_DRAG_SCALE = 1.04;
const STATUS_ORDER = ["事件", "待辦", "等待中", "進行中", "完成"];
// Notion「任務狀態」的完成群組選項名稱就是「完成」（schema 與示範資料一致）
const DONE_STATUS = "完成";
const STATUS_COLORS = {
  事件: "#dc2626",
  待辦: "#57534e",
  等待中: "#7c3aed",
  進行中: "#2563eb",
  完成: "#16a34a",
};
const NOTION_COLOR_MAP = {
  red: "#dc2626",
  default: "#57534e",
  gray: "#57534e",
  purple: "#7c3aed",
  blue: "#2563eb",
  green: "#16a34a",
  orange: "#d97706",
  yellow: "#ca8a04",
  pink: "#db2777",
  brown: "#92400e",
};

/* ===== 狀態 ===== */
const demoStore = createDemoStore();

const state = {
  demoMode: initDemoMode(),
  workerUrl: cleanUrl(localStorage.getItem(STORAGE.workerUrl) || ""),
  appKey: localStorage.getItem(STORAGE.appKey) || "",
  mainView: readEnum(STORAGE.mainView, ["timeline", "list", "settings"], "timeline"),
  range: readEnum(STORAGE.range, ["day", "week", "month"], "day"),
  groupBy: readEnum(STORAGE.groupBy, ["status", "case"], "status"),
  focusDate: getTaipeiTodayYmd(),

  schema: null,
  tasks: [],
  loading: false,
  error: null,
  needsSetup: false,

  filters: {
    search: "",
    statuses: new Set(),
    caseFilter: "__all__",
    dateFilter: "all", // all | dated | undated
  },

  modal: {
    open: false,
    mode: "create", // create | edit
    taskId: null,
    saving: false,
    confirmArchive: false,
  },

  daySheetYmd: null,
  connTest: null, // { loading, ok, message, details }
  shouldAutoScroll: true,
};

let activeDrag = null;
let suppressClickUntil = 0;

/* ===== DOM 參考 ===== */
const $main = document.getElementById("app-main");
const $demoBadge = document.getElementById("demo-badge");
const $btnRefresh = document.getElementById("btn-refresh");
const $navTabs = [...document.querySelectorAll(".nav-tab")];

// 任務表單 DOM
const $taskModal = document.getElementById("task-modal");
const $modalTitle = document.getElementById("modal-title");
const $modalClose = document.getElementById("modal-close");
const $taskForm = document.getElementById("task-form");
const $formError = document.getElementById("form-error");
const $fTitle = document.getElementById("f-title");
const $fStatus = document.getElementById("f-status");
const $fCase = document.getElementById("f-case");
const $fAllDay = document.getElementById("f-allday");
const $fStartDate = document.getElementById("f-start-date");
const $fStartTime = document.getElementById("f-start-time");
const $fEndDate = document.getElementById("f-end-date");
const $fEndTime = document.getElementById("f-end-time");
const $wrapStartTime = document.getElementById("wrap-start-time");
const $wrapEndTime = document.getElementById("wrap-end-time");
const $btnClearDate = document.getElementById("btn-clear-date");
const $modalEditActions = document.getElementById("modal-edit-actions");
const $linkNotion = document.getElementById("link-notion");
const $btnArchive = document.getElementById("btn-archive");
const $archiveConfirmBar = document.getElementById("archive-confirm-bar");
const $btnArchiveCancel = document.getElementById("btn-archive-cancel");
const $btnArchiveConfirm = document.getElementById("btn-archive-confirm");
const $btnCancel = document.getElementById("btn-cancel");
const $btnSave = document.getElementById("btn-save");

// 當日清單彈窗 DOM
const $daySheet = document.getElementById("day-sheet");
const $daySheetTitle = document.getElementById("day-sheet-title");
const $daySheetBody = document.getElementById("day-sheet-body");
const $daySheetClose = document.getElementById("day-sheet-close");
const $daySheetAdd = document.getElementById("day-sheet-add");
const $daySheetGoto = document.getElementById("day-sheet-goto");

const $dragTooltip = document.getElementById("drag-tooltip");
const $toastRoot = document.getElementById("toast-root");

/* ===== 工具函式 ===== */
function initDemoMode() {
  const raw = localStorage.getItem(STORAGE.demoMode);
  if (raw === null) {
    localStorage.setItem(STORAGE.demoMode, "1");
    return true;
  }
  return raw === "1";
}

function readEnum(key, allowed, fallback) {
  const val = localStorage.getItem(key);
  return allowed.includes(val) ? val : fallback;
}

function cleanUrl(url) {
  return String(url || "").trim().replace(/\/+$/, "");
}

function caseSuffix(task) {
  return task && task.caseTitle ? `<span class="title-case">${escapeHtml(task.caseTitle)}</span>` : "";
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSafeHttpUrl(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url);
}

function getStatusColor(statusName, statusColor) {
  if (statusName && STATUS_COLORS[statusName]) return STATUS_COLORS[statusName];
  if (statusColor && NOTION_COLOR_MAP[statusColor]) return NOTION_COLOR_MAP[statusColor];
  return "#57534e";
}

function getOrderedStatusNames() {
  const fromSchema = state.schema?.properties?.["任務狀態"]?.options?.map((o) => o.name) || [];
  const fromTasks = state.tasks.map((t) => t.status).filter(Boolean);
  const all = new Set([...STATUS_ORDER, ...fromSchema, ...fromTasks]);
  const ordered = [];
  for (const name of STATUS_ORDER) {
    if (all.has(name)) {
      ordered.push(name);
      all.delete(name);
    }
  }
  for (const rest of all) ordered.push(rest);
  return ordered;
}

function getSchemaCases() {
  return state.schema?.cases || [];
}

function showToast(message, type = "info") {
  const el = document.createElement("div");
  el.className = `toast ${type === "error" ? "toast-error" : type === "success" ? "toast-success" : ""}`;
  el.textContent = message;
  $toastRoot.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3600);
}

/* ===== API 客戶端（真實模式與示範模式） ===== */
function formatApiError(err, status) {
  if (err && err.friendlyMessage) return err.friendlyMessage;
  if (status === 401) return "驗證失敗（401）：請檢查設定頁的 App Key 是否正確。";
  if (status === 403) return "存取被拒（403）：Worker 的 ALLOWED_ORIGIN 可能尚未包含目前網站網址。";
  if (status === 404) return "找不到 API 端點（404）：請檢查 Worker 網址是否正確。";
  if (status >= 500) return `伺服器發生錯誤（${status}）：請確認 Worker 環境變數與 Notion 權限。`;
  if (err instanceof TypeError) {
    return "無法連線至 Worker：請檢查網址是否正確、網路是否正常，以及 CORS（ALLOWED_ORIGIN）設定。";
  }
  return err?.message || "發生未知錯誤，請稍後再試。";
}

function createRemoteClient(workerUrl, appKey) {
  const base = cleanUrl(workerUrl);

  async function request(path, method = "GET", body) {
    let res;
    try {
      res = await fetch(`${base}${path}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          "X-App-Key": appKey,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (err) {
      const wrapped = new Error(formatApiError(err));
      wrapped.friendlyMessage = formatApiError(err);
      throw wrapped;
    }

    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { error: text };
    }

    if (!res.ok) {
      const msg = data.error || formatApiError(null, res.status);
      const err = new Error(msg);
      err.status = res.status;
      err.friendlyMessage = msg;
      throw err;
    }
    return data;
  }

  return {
    health: () => request("/health", "GET"),
    getSchema: () => request("/schema", "GET"),
    query: () => request("/query", "POST", {}),
    create: (body) => request("/tasks", "POST", body),
    update: (id, body) => request(`/tasks/${encodeURIComponent(id)}`, "PATCH", body),
    archive: (id) => request(`/tasks/${encodeURIComponent(id)}`, "DELETE"),
  };
}

function getClient() {
  if (state.demoMode) return demoStore;
  return createRemoteClient(state.workerUrl, state.appKey);
}

async function loadData({ silent = false } = {}) {
  if (!state.demoMode && (!state.workerUrl || !state.appKey)) {
    state.needsSetup = true;
    state.loading = false;
    state.error = null;
    state.tasks = [];
    state.schema = null;
    render();
    return;
  }

  state.needsSetup = false;
  if (!silent) {
    state.loading = true;
    state.error = null;
    render();
  }
  $btnRefresh.classList.add("is-spinning");

  try {
    const client = getClient();
    const [schema, queryRes] = await Promise.all([client.getSchema(), client.query()]);
    state.schema = schema;
    state.tasks = (queryRes.tasks || []).filter((t) => !t.archived);
    state.error = null;
  } catch (err) {
    state.error = formatApiError(err, err.status);
  } finally {
    state.loading = false;
    $btnRefresh.classList.remove("is-spinning");
    render();
  }
}

/* ===== 頂欄與切換 ===== */
function syncTopbar() {
  $demoBadge.hidden = !state.demoMode;
  for (const tab of $navTabs) {
    const active = tab.dataset.nav === state.mainView;
    tab.classList.toggle("is-active", active);
    if (active) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
}

function setMainView(view) {
  state.mainView = view;
  if (view === "timeline" || view === "list") {
    localStorage.setItem(STORAGE.mainView, view);
  }
  if (view === "timeline") state.shouldAutoScroll = true;
  render();
}

function setRange(range) {
  state.range = range;
  localStorage.setItem(STORAGE.range, range);
  state.shouldAutoScroll = true;
  render();
}

function setGroupBy(groupBy) {
  state.groupBy = groupBy;
  localStorage.setItem(STORAGE.groupBy, groupBy);
  render();
}

function stepPeriod(dir) {
  if (state.range === "day") {
    state.focusDate = addDaysYmd(state.focusDate, dir);
  } else if (state.range === "week") {
    state.focusDate = addDaysYmd(state.focusDate, dir * 7);
  } else {
    state.focusDate = addMonthsYmd(state.focusDate, dir);
  }
  state.shouldAutoScroll = true;
  render();
}

function jumpToday() {
  state.focusDate = getTaipeiTodayYmd();
  state.shouldAutoScroll = true;
  render();
}

/* ===== 主渲染入口 ===== */
function render() {
  syncTopbar();

  if (state.mainView === "settings") {
    renderSettingsView();
    return;
  }

  if (state.needsSetup) {
    renderSetupGuide();
    return;
  }

  if (state.loading && !state.schema) {
    $main.innerHTML = `
      <div class="state-card">
        <div class="spinner" aria-hidden="true"></div>
        <h2>正在載入任務資料…</h2>
        <p>正在同步任務結構與排程清單，請稍候。</p>
      </div>
    `;
    return;
  }

  if (state.error && !state.schema) {
    $main.innerHTML = `
      <div class="state-card">
        <h2>無法載入資料</h2>
        <p>${escapeHtml(state.error)}</p>
        <div class="state-actions">
          <button type="button" class="btn btn-primary" data-action="retry-load">重新嘗試</button>
          <button type="button" class="btn btn-ghost" data-action="go-settings">前往設定</button>
        </div>
      </div>
    `;
    return;
  }

  if (state.mainView === "timeline") {
    renderTimelineView();
  } else {
    renderListView();
  }
}

function renderSetupGuide() {
  $main.innerHTML = `
    <div class="state-card">
      <h2>尚未完成連線設定</h2>
      <p>目前已關閉示範模式，請先到設定頁填入 Cloudflare Worker 網址與 App Key，或切回示範模式體驗介面。</p>
      <div class="state-actions">
        <button type="button" class="btn btn-primary" data-action="go-settings">前往設定連線</button>
        <button type="button" class="btn btn-ghost" data-action="enable-demo">啟用示範模式</button>
      </div>
    </div>
  `;
}

/* ===== 1. 時間軸視圖 ===== */
function renderTimelineView() {
  const datedTasks = state.tasks.filter((t) => t.date && t.date.start);
  const weekYmds = getWeekYmds(state.focusDate);
  let heading = "";
  if (state.range === "day") heading = formatDayHeading(state.focusDate);
  else if (state.range === "week") heading = formatWeekHeading(weekYmds);
  else heading = formatMonthHeading(state.focusDate);

  const errorInline = state.error
    ? `<div class="inline-alert inline-alert-error">同步提示：${escapeHtml(state.error)} <button type="button" class="text-btn" data-action="retry-load">重試</button></div>`
    : "";

  let bodyHtml = "";
  if (state.range === "day") {
    bodyHtml = buildDayViewHtml(datedTasks, state.focusDate);
  } else if (state.range === "week") {
    bodyHtml = buildWeekViewHtml(datedTasks, weekYmds);
  } else {
    bodyHtml = buildMonthViewHtml(datedTasks, state.focusDate);
  }

  const preserveScroll = !state.shouldAutoScroll && (state.range === "day" || state.range === "week");
  const savedScroll = preserveScroll ? captureTimelineScroll() : null;

  $main.innerHTML = `
    <section class="timeline-section">
      ${errorInline}
      <div class="timeline-toolbar">
        <div class="toolbar-group">
          <div class="segmented" role="tablist" aria-label="時間範圍">
            <button type="button" class="seg-btn ${state.range === "day" ? "is-active" : ""}" data-range="day">日</button>
            <button type="button" class="seg-btn ${state.range === "week" ? "is-active" : ""}" data-range="week">週</button>
            <button type="button" class="seg-btn ${state.range === "month" ? "is-active" : ""}" data-range="month">月</button>
          </div>
          <div class="nav-cluster">
            <button type="button" data-action="prev-period" aria-label="上一期">上一期</button>
            <button type="button" data-action="today">今天</button>
            <button type="button" data-action="next-period" aria-label="下一期">下一期</button>
          </div>
        </div>

        <h2 class="range-heading tabular">${escapeHtml(heading)}</h2>

        <div class="toolbar-group">
          <button type="button" class="btn btn-primary" data-action="new-task-timeline">＋ 新增任務</button>
        </div>
      </div>

      ${bodyHtml}
    </section>
  `;

  if (state.shouldAutoScroll && (state.range === "day" || state.range === "week")) {
    autoScrollTimeline();
    state.shouldAutoScroll = false;
  } else if (savedScroll) {
    restoreTimelineScroll(savedScroll);
  }
}

function getTimelineScrollers() {
  const v = $main.querySelector(".calendar-vscroll") || $main.querySelector(".time-scroll");
  return { v, h: v };
}

function captureTimelineScroll() {
  const { v, h } = getTimelineScrollers();
  return {
    top: v ? v.scrollTop : null,
    left: h ? h.scrollLeft : null,
  };
}

function restoreTimelineScroll(saved) {
  const { v, h } = getTimelineScrollers();
  if (v && saved.top != null) v.scrollTop = saved.top;
  if (h && saved.left != null) h.scrollLeft = saved.left;
}

function autoScrollTimeline() {
  const scroller = $main.querySelector(".calendar-vscroll") || $main.querySelector(".time-scroll");
  if (!scroller) return;
  const today = getTaipeiTodayYmd();
  const weekYmds = state.range === "week" ? getWeekYmds(state.focusDate) : [];
  const showNow =
    (state.range === "day" && state.focusDate === today) ||
    (state.range === "week" && weekYmds.includes(today));
  const targetMin = showNow ? getTaipeiNowMinutes() : 8 * 60;
  const targetPx = Math.max(0, (targetMin / 60) * HOUR_HEIGHT - 18);
  const sticky = scroller.querySelector(".week-sticky-head, .allday-strip");
  const grid = scroller.querySelector("[data-drag-grid]");
  const stickyH = sticky ? sticky.offsetHeight : 0;
  const gridTop = grid ? grid.offsetTop : stickyH;
  scroller.scrollTop = Math.max(0, gridTop + targetPx - stickyH);

  if (state.range === "week") {
    const todayCol = $main.querySelector(`.week-time-grid [data-day-col="${today}"]`);
    if (todayCol) {
      const area = scroller.getBoundingClientRect();
      const col = todayCol.getBoundingClientRect();
      const gutter = scroller.querySelector(".week-time-grid .time-gutter, .week-corner");
      const gutterW = gutter ? gutter.getBoundingClientRect().width : 0;
      const leftEdge = area.left + gutterW;
      if (col.left < leftEdge || col.right > area.right) {
        scroller.scrollLeft += col.left - leftEdge - 8;
      }
    }
  }
}

function buildRangeCasesNoticeHtml(datedTasks, startYmd, endYmd, rangeKind) {
  const cases = collectCasesInYmdRange(datedTasks, startYmd, endYmd);
  const scopeLabel = rangeKind === "week" ? "本週" : "今日";
  if (!cases.length) {
    return `<div class="range-cases-notice is-empty" role="status"><span>${scopeLabel}無關聯案件</span></div>`;
  }

  const chips = cases
    .map((c) => {
      const title = c.title || "未知案件";
      return `<span class="range-case-chip" title="${escapeHtml(`${title}：${c.taskCount} 項任務`)}"><span class="range-case-title">${escapeHtml(title)}</span><span class="range-case-count tabular">${c.taskCount}</span></span>`;
    })
    .join("");

  return `
    <div class="range-cases-notice" role="status">
      <div class="range-cases-head">
        <span class="range-cases-label">${scopeLabel}案件</span>
        <span class="range-cases-meta tabular">${cases.length} 案</span>
      </div>
      <div class="range-cases-list">${chips}</div>
    </div>
  `;
}

function buildOverlapBannerHtml(overlapClusters, showDayLabel) {
  if (!overlapClusters.length) return "";
  const rows = overlapClusters
    .map((cluster) => {
      const dayLabel = showDayLabel
        ? `<span class="overlap-day-label tabular">${escapeHtml(formatShortMdWd(cluster.dayYmd))}：</span>`
        : "";
      const chips = cluster.segments
        .map((seg) => {
          const color = getStatusColor(seg.task.status, seg.task.statusColor);
          const timeLabel = formatSegmentTimeLabel(seg);
          return `
            <button type="button" class="overlap-chip" data-open-task="${escapeHtml(seg.task.id)}">
              <span class="status-dot" style="--status-color:${color}"></span>
              <span>${escapeHtml(seg.task.title || "未命名任務")}</span>${caseSuffix(seg.task)}
              <span class="tabular" style="color:var(--text-muted)">${escapeHtml(timeLabel)}</span>
            </button>
          `;
        })
        .join("");
      return `<div class="overlap-group-row">${dayLabel}${chips}</div>`;
    })
    .join("");

  return `
    <div class="overlap-banner" role="alert">
      <div class="overlap-banner-head">
        <span class="overlap-banner-badge">時段重疊提醒</span>
        <span>偵測到 ${overlapClusters.length} 組重疊時段，已並排顯示</span>
      </div>
      <div class="overlap-list">${rows}</div>
    </div>
  `;
}

function buildHourGutterHtml() {
  let html = `<div class="time-gutter tabular">`;
  for (let h = 0; h < 24; h++) {
    const top = h * HOUR_HEIGHT;
    const label = `${String(h).padStart(2, "0")}:00`;
    html += `<div class="hour-label ${h === 0 ? "is-first" : ""}" style="top:${top}px">${label}</div>`;
  }
  html += `</div>`;
  return html;
}

function buildHourSlotsHtml(dayYmd) {
  let html = "";
  for (let h = 0; h < 24; h++) {
    html += `<div class="hour-slot" data-slot-date="${dayYmd}" data-slot-hour="${h}"></div>`;
  }
  return html;
}

function buildTimedBlocksHtml(items, dayYmd) {
  return items
    .map((seg) => {
      const durMin = Math.max(seg.endMin - seg.startMin, 15);
      const topPx = (seg.startMin / 60) * HOUR_HEIGHT;
      const heightPx = Math.max((durMin / 60) * HOUR_HEIGHT - 2, 22);
      const widthPct = 100 / seg.colCount;
      const leftPct = seg.colIndex * widthPct;
      const color = getStatusColor(seg.task.status, seg.task.statusColor);
      const isCompact = heightPx < 44;
      const isDone = seg.task.status === "完成";
      const timeLabel = formatSegmentTimeLabel(seg);
      const classes = [
        "event-block",
        seg.isOverlapping ? "is-overlap" : "",
        seg.continuesBefore ? "continues-before" : "",
        seg.continuesAfter ? "continues-after" : "",
        isCompact ? "is-compact" : "",
        isDone ? "is-done" : "",
      ]
        .filter(Boolean)
        .join(" ");

      const resizeHtml = !seg.continuesAfter
        ? `<div class="resize-handle" data-resize-task="${escapeHtml(seg.task.id)}" data-resize-day="${dayYmd}" title="拖曳調整結束時間"></div>`
        : "";

      const metaHtml =
        false
          ? ""
          : "";

      return `
        <div
          class="${classes}"
          data-event-task="${escapeHtml(seg.task.id)}"
          data-event-day="${dayYmd}"
          data-start-min="${seg.startMin}"
          data-end-min="${seg.endMin}"
          style="--status-color:${color}; top:${topPx}px; height:${heightPx}px; left:calc(${leftPct}% + 2px); width:calc(${widthPct}% - 4px);"
          title="${escapeHtml(`${seg.task.title} (${timeLabel})`)}"
        >
          <div class="event-block-head">
            <span class="event-title">${escapeHtml(seg.task.title || "未命名任務")}</span>${caseSuffix(seg.task)}
            ${seg.isOverlapping ? `<span class="overlap-tag">重疊</span>` : ""}
          </div>
          <div class="event-time tabular">${seg.continuesBefore ? "← " : ""}${escapeHtml(timeLabel)}${seg.continuesAfter ? " →" : ""}</div>
          ${metaHtml}
          ${resizeHtml}
        </div>
      `;
    })
    .join("");
}

function buildDayViewHtml(datedTasks, dayYmd) {
  const today = getTaipeiTodayYmd();
  const isToday = dayYmd === today;

  const allDayTasks = getAllDayTasksForDate(datedTasks, dayYmd);
  const rawSegments = datedTasks.map((t) => clipTimedTaskToDay(t, dayYmd)).filter(Boolean);
  const { items, overlapClusters } = layoutDaySegments(rawSegments);

  const overlapBanner = buildOverlapBannerHtml(overlapClusters, false);
  const allDayNotice =
    allDayTasks.length >= 2
      ? `<div class="allday-notice"><span>今日有 <strong class="tabular">${allDayTasks.length}</strong> 項整天行程，已並列於上方整天列。</span></div>`
      : "";
  const rangeCasesNotice = buildRangeCasesNoticeHtml(datedTasks, dayYmd, dayYmd, "day");

  const allDayChips = allDayTasks.length
    ? allDayTasks
        .map((t) => {
          const color = getStatusColor(t.status, t.statusColor);
          const caseText = "";
          return `
            <button type="button" class="allday-chip" data-allday-drag="${escapeHtml(t.id)}" data-open-task="${escapeHtml(t.id)}" style="--status-color:${color}">
              <span class="status-dot" style="--status-color:${color}"></span>
              <span class="allday-chip-title">${escapeHtml(t.title || "未命名任務")}</span>${caseSuffix(t)}
              ${caseText}
            </button>
          `;
        })
        .join("")
    : `<span class="allday-strip-empty">點此新增整天行程</span>`;

  const nowLineHtml = isToday
    ? `<div class="now-line" data-now-line style="top:${(getTaipeiNowMinutes() / 60) * HOUR_HEIGHT}px"><span class="now-dot"></span></div>`
    : "";

  return `
    ${overlapBanner}
    ${allDayNotice}
    ${rangeCasesNotice}
    <div class="calendar-card day-view">
      <div class="calendar-vscroll time-scroll">
      <div class="allday-strip">
        <div class="allday-strip-label">整天</div>
        <div class="allday-strip-items" data-allday-slot="${dayYmd}">
          ${allDayChips}
        </div>
      </div>

        <div class="day-grid" data-drag-grid="day">
          ${buildHourGutterHtml()}
          <div class="day-column ${isToday ? "is-today" : ""}" data-day-col="${dayYmd}">
            ${buildHourSlotsHtml(dayYmd)}
            <div class="day-events-layer">
              ${nowLineHtml}
              ${buildTimedBlocksHtml(items, dayYmd)}
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function buildWeekViewHtml(datedTasks, weekYmds) {
  const today = getTaipeiTodayYmd();
  const nowMin = getTaipeiNowMinutes();

  const allDayLayout = layoutAllDayWeek(datedTasks, weekYmds);
  const allOverlapClusters = [];
  const perDayLayouts = weekYmds.map((ymd) => {
    const segs = datedTasks.map((t) => clipTimedTaskToDay(t, ymd)).filter(Boolean);
    const layout = layoutDaySegments(segs);
    allOverlapClusters.push(...layout.overlapClusters);
    return layout;
  });

  // 檢查本週是否有單日多項整天行程（較輕提示）
  const multiAllDayDays = weekYmds
    .map((ymd) => ({ ymd, count: getAllDayTasksForDate(datedTasks, ymd).length }))
    .filter((x) => x.count >= 2);
  const allDayNotice = multiAllDayDays.length
    ? `<div class="allday-notice"><span>整天行程提示：${multiAllDayDays
        .map((x) => `${formatShortMdWd(x.ymd)} 有 ${x.count} 項`)
        .join("、")}。</span></div>`
    : "";
  const rangeCasesNotice = buildRangeCasesNoticeHtml(
    datedTasks,
    weekYmds[0],
    weekYmds[weekYmds.length - 1],
    "week"
  );

  const headerCells = weekYmds
    .map((ymd, idx) => {
      const { d } = parseYmd(ymd);
      const isToday = ymd === today;
      return `
        <div class="week-day-head ${isToday ? "is-today" : ""}" data-goto-day="${ymd}" title="切換至 ${formatDayHeading(ymd)}">
          <span class="week-wd">週${WEEKDAY_MON_FIRST[idx]}</span>
          <span class="week-date-num tabular">${d}</span>
        </div>
      `;
    })
    .join("");

  const allDayBgCells = weekYmds
    .map((ymd) => `<div class="week-allday-cell ${ymd === today ? "is-today" : ""}" data-allday-slot="${ymd}"></div>`)
    .join("");

  const allDayBarsHtml = allDayLayout.bars
    .map((bar) => {
      const color = getStatusColor(bar.task.status, bar.task.statusColor);
      const isDone = bar.task.status === "完成";
      const classes = [
        "allday-bar",
        bar.continuesLeft ? "continues-left" : "",
        bar.continuesRight ? "continues-right" : "",
        isDone ? "is-done" : "",
      ]
        .filter(Boolean)
        .join(" ");
      return `
        <div
          class="${classes}"
          data-allday-drag="${escapeHtml(bar.task.id)}"
          data-start-col="${bar.startCol}"
          data-span="${bar.span}"
          style="--status-color:${color}; grid-column:${bar.startCol + 1} / span ${bar.span}; grid-row:${bar.lane + 1};"
          title="${escapeHtml(bar.task.title)}"
        >
          <span class="status-dot" style="--status-color:${color}"></span>
          <span class="allday-bar-title">${escapeHtml(bar.task.title || "未命名任務")}</span>${caseSuffix(bar.task)}
        </div>
      `;
    })
    .join("");

  const dayColumnsHtml = weekYmds
    .map((ymd, idx) => {
      const isToday = ymd === today;
      const nowLine = isToday
        ? `<div class="now-line" data-now-line style="top:${(nowMin / 60) * HOUR_HEIGHT}px"><span class="now-dot"></span></div>`
        : "";
      return `
        <div class="day-column ${isToday ? "is-today" : ""}" data-day-col="${ymd}" data-col-index="${idx}">
          ${buildHourSlotsHtml(ymd)}
          <div class="day-events-layer">
            ${nowLine}
            ${buildTimedBlocksHtml(perDayLayouts[idx].items, ymd)}
          </div>
        </div>
      `;
    })
    .join("");

  return `
    ${buildOverlapBannerHtml(allOverlapClusters, true)}
    ${allDayNotice}
    ${rangeCasesNotice}
    <div class="calendar-card week-view">
      <div class="calendar-vscroll time-scroll">
        <div class="week-frame">
          <div class="week-sticky-head">
            <div class="week-header">
              <div class="week-corner">時間</div>
              ${headerCells}
            </div>

            <div class="week-allday-row">
              <div class="week-allday-label">整天</div>
              <div class="week-allday-area" data-week-allday-area>
                <div class="week-allday-bg">${allDayBgCells}</div>
                <div class="week-allday-bars" style="min-height:${Math.max(1, allDayLayout.laneCount) * 27 + 8}px;">
                  ${allDayBarsHtml}
                </div>
              </div>
            </div>
          </div>

          <div class="week-time-grid" data-drag-grid="week" data-week-start="${weekYmds[0]}">
            ${buildHourGutterHtml()}
            ${dayColumnsHtml}
          </div>
        </div>
      </div>
    </div>
  `;
}

function buildMonthViewHtml(datedTasks, focusDate) {
  const today = getTaipeiTodayYmd();
  const weeks = getMonthWeeks(focusDate);
  const MAX_ITEMS_PER_CELL = 3;
  const MAX_VISIBLE_ALLDAY_LANES = 2;

  const wdHeader = WEEKDAY_MON_FIRST.map((w) => `<div class="month-wd-cell">週${w}</div>`).join("");

  // 統計本月（畫面涵蓋範圍內）重疊時段提醒
  const monthOverlapClusters = [];
  const weekRowsHtml = weeks
    .map((weekDays) => {
      const weekYmds = weekDays.map((d) => d.ymd);
      const { bars } = layoutAllDayWeek(datedTasks, weekYmds);

      const visibleBars = bars.filter((b) => b.lane < MAX_VISIBLE_ALLDAY_LANES);
      const hiddenAllDayCountByCol = new Array(7).fill(0);
      const visibleAllDayCountByCol = new Array(7).fill(0);

      for (const bar of bars) {
        for (let c = bar.startCol; c <= bar.endCol; c++) {
          if (bar.lane < MAX_VISIBLE_ALLDAY_LANES) visibleAllDayCountByCol[c]++;
          else hiddenAllDayCountByCol[c]++;
        }
      }

      const bgCells = weekDays
        .map(
          (d) =>
            `<div class="month-bg-cell ${d.inMonth ? "" : "is-other"} ${d.ymd === today ? "is-today" : ""}" data-month-slot="${d.ymd}"></div>`
        )
        .join("");

      const headCells = weekDays
        .map(
          (d) => `
          <div class="month-day-head">
            <button type="button" class="month-day-num tabular ${d.inMonth ? "" : "is-other"} ${d.ymd === today ? "is-today" : ""}" data-goto-day="${d.ymd}" title="切換至 ${formatDayHeading(d.ymd)}">
              ${d.dayNum}
            </button>
          </div>
        `
        )
        .join("");

      const barsHtml = visibleBars
        .map((bar) => {
          const color = getStatusColor(bar.task.status, bar.task.statusColor);
          const isDone = bar.task.status === "完成";
          const classes = [
            "allday-bar",
            bar.continuesLeft ? "continues-left" : "",
            bar.continuesRight ? "continues-right" : "",
            isDone ? "is-done" : "",
          ]
            .filter(Boolean)
            .join(" ");
          return `
            <div
              class="${classes}"
              data-open-task="${escapeHtml(bar.task.id)}"
              style="--status-color:${color}; grid-column:${bar.startCol + 1} / span ${bar.span}; grid-row:${bar.lane + 1};"
              title="${escapeHtml(bar.task.title)}"
            >
              <span class="status-dot" style="--status-color:${color}"></span>
              <span class="allday-bar-title">${escapeHtml(bar.task.title || "未命名任務")}</span>${caseSuffix(bar.task)}
            </div>
          `;
        })
        .join("");

      const timedColsHtml = weekDays
        .map((d, colIdx) => {
          const segs = datedTasks.map((t) => clipTimedTaskToDay(t, d.ymd)).filter(Boolean);
          const { items, overlapClusters } = layoutDaySegments(segs);
          if (d.inMonth && overlapClusters.length) {
            monthOverlapClusters.push(...overlapClusters);
          }

          const budget = Math.max(0, MAX_ITEMS_PER_CELL - visibleAllDayCountByCol[colIdx]);
          const visibleTimed = items.slice(0, budget);
          const hiddenTimedCount = Math.max(0, items.length - visibleTimed.length);
          const overflowCount = hiddenAllDayCountByCol[colIdx] + hiddenTimedCount;

          const itemsHtml = visibleTimed
            .map((seg) => {
              const color = getStatusColor(seg.task.status, seg.task.statusColor);
              const hm = seg.continuesBefore ? "00:00" : minutesToHm(seg.startMin);
              const isDone = seg.task.status === "完成";
              return `
                <button
                  type="button"
                  class="month-timed-item ${seg.isOverlapping ? "is-overlap" : ""} ${isDone ? "is-done" : ""}"
                  data-open-task="${escapeHtml(seg.task.id)}"
                  title="${escapeHtml(`${hm} ${seg.task.title}`)}"
                >
                  <span class="status-dot" style="--status-color:${color}"></span>
                  <span class="month-timed-time tabular">${hm}</span>
                  <span class="month-timed-title">${escapeHtml(seg.task.title || "未命名任務")}</span>${caseSuffix(seg.task)}
                </button>
              `;
            })
            .join("");

          const moreBtn =
            overflowCount > 0
              ? `<button type="button" class="month-more-btn tabular" data-open-day-sheet="${d.ymd}">還有 ${overflowCount} 項</button>`
              : "";

          return `<div class="month-timed-col">${itemsHtml}${moreBtn}</div>`;
        })
        .join("");

      return `
        <div class="month-week-row">
          <div class="month-week-bg">${bgCells}</div>
          <div class="month-week-head">${headCells}</div>
          ${visibleBars.length ? `<div class="month-week-allday">${barsHtml}</div>` : ""}
          <div class="month-week-timed">${timedColsHtml}</div>
        </div>
      `;
    })
    .join("");

  return `
    ${buildOverlapBannerHtml(monthOverlapClusters, true)}
    <div class="calendar-card month-view">
      <div class="month-weekdays">${wdHeader}</div>
      <div class="month-weeks">${weekRowsHtml}</div>
    </div>
  `;
}

/* ===== 2. 清單視圖 ===== */
function renderListView() {
  const orderedStatuses = getOrderedStatusNames();
  const cases = getSchemaCases();
  const f = state.filters;

  const filtered = state.tasks.filter((task) => {
    if (f.search.trim()) {
      const q = f.search.trim().toLowerCase();
      const hay = `${task.title || ""} ${task.caseTitle || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (f.statuses.size > 0 && !f.statuses.has(task.status || "")) {
      return false;
    }
    if (f.caseFilter === "__none__") {
      if (task.caseId) return false;
    } else if (f.caseFilter !== "__all__") {
      if (task.caseId !== f.caseFilter) return false;
    }
    if (f.dateFilter === "dated" && !(task.date && task.date.start)) return false;
    if (f.dateFilter === "undated" && task.date && task.date.start) return false;
    return true;
  });

  // 建立分組
  const groups = [];
  if (state.groupBy === "status") {
    const byStatus = new Map();
    for (const st of orderedStatuses) byStatus.set(st, []);
    for (const t of filtered) {
      const key = t.status || "未設定狀態";
      if (!byStatus.has(key)) byStatus.set(key, []);
      byStatus.get(key).push(t);
    }
    for (const [statusName, list] of byStatus.entries()) {
      if (f.statuses.size > 0 && !f.statuses.has(statusName) && list.length === 0) continue;
      groups.push({
        key: statusName,
        title: statusName,
        color: getStatusColor(statusName),
        tasks: list,
        quickAddPayload: { status: statusName === "未設定狀態" ? "待辦" : statusName, caseId: null },
      });
    }
  } else {
    const caseMap = new Map();
    for (const c of cases) {
      caseMap.set(c.id, { id: c.id, title: c.title, tasks: [] });
    }
    const uncategorized = [];
    for (const t of filtered) {
      if (t.caseId) {
        if (!caseMap.has(t.caseId)) {
          caseMap.set(t.caseId, { id: t.caseId, title: t.caseTitle || "未知案件", tasks: [] });
        }
        caseMap.get(t.caseId).tasks.push(t);
      } else {
        uncategorized.push(t);
      }
    }
    for (const c of caseMap.values()) {
      if (f.caseFilter !== "__all__" && f.caseFilter !== c.id) continue;
      groups.push({
        key: c.id,
        title: c.title,
        color: "#0f766e",
        tasks: c.tasks,
        quickAddPayload: { status: "待辦", caseId: c.id },
      });
    }
    if (f.caseFilter === "__all__" || f.caseFilter === "__none__") {
      groups.push({
        key: "__none__",
        title: "未分類",
        color: "#8a8278",
        tasks: uncategorized,
        quickAddPayload: { status: "待辦", caseId: null },
      });
    }
  }

  const hasActiveFilter =
    Boolean(f.search.trim()) ||
    f.statuses.size > 0 ||
    f.caseFilter !== "__all__" ||
    f.dateFilter !== "all";

  const statusChipsHtml = orderedStatuses
    .map((st) => {
      const active = f.statuses.has(st);
      const color = getStatusColor(st);
      return `
        <button type="button" class="filter-chip ${active ? "is-active" : ""}" data-toggle-status="${escapeHtml(st)}">
          <span class="status-dot" style="--status-color:${color}"></span>
          <span>${escapeHtml(st)}</span>
        </button>
      `;
    })
    .join("");

  const caseOptionsHtml = [
    `<option value="__all__" ${f.caseFilter === "__all__" ? "selected" : ""}>全部案件</option>`,
    ...cases.map(
      (c) =>
        `<option value="${escapeHtml(c.id)}" ${f.caseFilter === c.id ? "selected" : ""}>${escapeHtml(c.title)}</option>`
    ),
    `<option value="__none__" ${f.caseFilter === "__none__" ? "selected" : ""}>未分類</option>`,
  ].join("");

  const groupsHtml =
    groups.length === 0
      ? `<div class="state-card"><h2>沒有符合條件的任務</h2><p>請調整搜尋或篩選條件後再試。</p></div>`
      : groups
          .map((g) => {
            const rowsHtml = g.tasks.length
              ? g.tasks
                  .map((t) => {
                    const color = getStatusColor(t.status, t.statusColor);
                    const dateText = formatTaskDateSummary(t.date);
                    const isEmptyDate = !(t.date && t.date.start);
                    const isDone = t.status === "完成";
                    return `
                      <button type="button" class="task-row ${isDone ? "is-done" : ""}" data-open-task="${escapeHtml(t.id)}">
                        <div class="task-row-main">
                          <span class="status-dot" style="--status-color:${color}" title="${escapeHtml(t.status || "")}"></span>
                          <span class="task-row-title">${escapeHtml(t.title || "未命名任務")}</span>${caseSuffix(t)}
                        </div>
                        <div class="task-row-meta">
                          <span class="date-pill tabular ${isEmptyDate ? "is-empty" : ""}">${escapeHtml(dateText)}</span>
                          
                        </div>
                      </button>
                    `;
                  })
                  .join("")
              : `<div class="group-empty">此分組目前沒有任務</div>`;

            return `
              <section class="group-card">
                <div class="group-head">
                  <div class="group-title-wrap">
                    <span class="status-dot" style="--status-color:${g.color}"></span>
                    <h3 class="group-title">${escapeHtml(g.title)}</h3>
                  </div>
                  <span class="group-count tabular">${g.tasks.length}</span>
                </div>
                <div class="task-rows">${rowsHtml}</div>
                <form class="quick-add-form" data-quick-add data-qa-status="${escapeHtml(g.quickAddPayload.status || "待辦")}" data-qa-case="${escapeHtml(g.quickAddPayload.caseId || "")}">
                  <input type="text" class="quick-add-input" placeholder="快速新增至「${escapeHtml(g.title)}」（無排程日期）…" aria-label="快速新增任務">
                  <button type="submit" class="btn btn-sm btn-ghost">新增</button>
                </form>
              </section>
            `;
          })
          .join("");

  $main.innerHTML = `
    <section class="list-view">
      <div class="list-toolbar">
        <div class="list-toolbar-top">
          <div class="toolbar-group">
            <span class="filter-label">分組依據</span>
            <div class="segmented" role="tablist" aria-label="分組依據">
              <button type="button" class="seg-btn ${state.groupBy === "status" ? "is-active" : ""}" data-groupby="status">任務狀態</button>
              <button type="button" class="seg-btn ${state.groupBy === "case" ? "is-active" : ""}" data-groupby="case">Case List</button>
            </div>
          </div>

          <div class="toolbar-group">
            <span class="filter-label tabular">顯示 ${filtered.length} / ${state.tasks.length} 項</span>
            <button type="button" class="btn btn-primary" data-action="new-task-list">＋ 新增任務</button>
          </div>
        </div>

        <div class="list-filters-row">
          <input
            type="search"
            id="list-search"
            class="input search-input"
            placeholder="搜尋任務標題…"
            value="${escapeHtml(f.search)}"
          >
          <select id="list-case-filter" class="input filter-select" aria-label="篩選案件">
            ${caseOptionsHtml}
          </select>
          <select id="list-date-filter" class="input filter-select" aria-label="篩選有無日期">
            <option value="all" ${f.dateFilter === "all" ? "selected" : ""}>全部日期狀態</option>
            <option value="dated" ${f.dateFilter === "dated" ? "selected" : ""}>僅有日期</option>
            <option value="undated" ${f.dateFilter === "undated" ? "selected" : ""}>僅無日期</option>
          </select>
          ${hasActiveFilter ? `<button type="button" class="btn btn-ghost btn-sm" data-action="clear-filters">清除篩選</button>` : ""}
        </div>

        <div class="status-filter-row">
          <span class="filter-label">狀態：</span>
          ${statusChipsHtml}
        </div>
      </div>

      <div class="group-list">${groupsHtml}</div>
    </section>
  `;
}

/* ===== 3. 設定視圖 ===== */
function renderSettingsView() {
  const connHtml = state.connTest
    ? `
      <div class="conn-result ${state.connTest.loading ? "" : state.connTest.ok ? "is-ok" : "is-error"}">
        <strong>${escapeHtml(state.connTest.message)}</strong>
        ${state.connTest.details ? `<div style="margin-top:4px">${escapeHtml(state.connTest.details)}</div>` : ""}
      </div>
    `
    : "";

  $main.innerHTML = `
    <section class="settings-view">
      <div class="settings-card">
        <div class="settings-toggle-row">
          <div>
            <h2>示範模式</h2>
            <p class="settings-desc" style="margin-bottom:0">
              開啟時使用內建虛構示範資料（含今日重疊時段、跨夜與多日行程），不連線到 Notion，可完整操作新增、編輯、拖曳與封存。
            </p>
          </div>
          <label class="switch" aria-label="切換示範模式">
            <input type="checkbox" id="set-demo-mode" ${state.demoMode ? "checked" : ""}>
            <span class="switch-slider"></span>
          </label>
        </div>
      </div>

      <div class="settings-card">
        <h2>Cloudflare Worker 連線設定</h2>
        <p class="settings-desc">關閉示範模式後，前端將透過你的 Cloudflare Worker 轉接 Notion API（2022-06-28）。</p>

        <form id="settings-form" novalidate>
          <div class="field">
            <label for="set-worker-url" class="field-label">Worker 網址</label>
            <input
              type="url"
              id="set-worker-url"
              class="input"
              placeholder="https://notion-planner-api.你的帳號.workers.dev"
              value="${escapeHtml(state.workerUrl)}"
              autocomplete="off"
            >
            <p class="field-hint">儲存時會自動移除結尾斜線。</p>
          </div>

          <div class="field">
            <label for="set-app-key" class="field-label">App Key（前端存取密鑰）</label>
            <div class="password-wrap">
              <input
                type="password"
                id="set-app-key"
                class="input"
                placeholder="輸入你在 Worker 設定的 APP_KEY"
                value="${escapeHtml(state.appKey)}"
                autocomplete="off"
              >
              <button type="button" class="btn btn-ghost btn-sm" id="btn-toggle-key">顯示</button>
            </div>
            <p class="field-hint">此欄位為 Worker 的 APP_KEY（每次請求放入 X-App-Key 標頭），並非 Notion Integration Token。</p>
          </div>

          <div class="settings-actions">
            <button type="submit" class="btn btn-primary">儲存設定</button>
            <button type="button" class="btn btn-ghost" id="btn-test-conn" ${state.connTest?.loading ? "disabled" : ""}>
              ${state.connTest?.loading ? "測試中…" : "測試連線"}
            </button>
          </div>
        </form>

        ${connHtml}
      </div>

      <div class="settings-card">
        <h2>應用程式更新</h2>
        <p class="settings-desc">目前版本 v${APP_VERSION}。開啟 App、回到前景時會自動檢查；若有新版會出現「有新版，點此更新」。強制重新載入只清除離線快取，不會刪除本機的 Worker 設定。</p>
        <div class="settings-actions">
          <button type="button" class="btn btn-primary" id="btn-check-update-settings">檢查更新</button>
          <button type="button" class="btn btn-ghost" id="btn-force-reload">強制重新載入</button>
        </div>
      </div>

      <div class="security-box">
        <strong>金鑰與安全說明</strong>
        <ul>
          <li>Worker 網址與 App Key 只儲存在這台裝置瀏覽器的 <code>localStorage</code>，不會傳送給第三方。</li>
          <li>GitHub Pages 為公開靜態網站，請勿將 <code>NOTION_TOKEN</code> 或 <code>APP_KEY</code> 寫進專案程式碼或公開儲存庫。</li>
          <li>請在 Cloudflare Worker 的 <code>ALLOWED_ORIGIN</code> 設定你的 GitHub Pages 網域，以限制來源存取。</li>
        </ul>
      </div>
    </section>
  `;
}

async function runConnectionTest(urlInput, keyInput) {
  const url = cleanUrl(urlInput);
  const key = String(keyInput || "").trim();
  if (!url) {
    state.connTest = { loading: false, ok: false, message: "請先輸入 Worker 網址。" };
    renderSettingsView();
    return;
  }
  if (!/^https?:\/\//i.test(url)) {
    state.connTest = { loading: false, ok: false, message: "Worker 網址須以 https:// 或 http:// 開頭。" };
    renderSettingsView();
    return;
  }
  if (!key) {
    state.connTest = { loading: false, ok: false, message: "請先輸入 App Key。" };
    renderSettingsView();
    return;
  }

  state.connTest = { loading: true, ok: false, message: "正在檢查 Worker 健康狀態與 Notion 資料庫結構…" };
  renderSettingsView();

  const client = createRemoteClient(url, key);
  try {
    await client.health();
    const schema = await client.getSchema();
    const statusCount = schema?.properties?.["任務狀態"]?.options?.length || 0;
    const caseCount = schema?.cases?.length || 0;
    state.connTest = {
      loading: false,
      ok: true,
      message: "連線成功！已成功讀取 Notion 任務資料庫。",
      details: `資料庫：${schema.title || "任務"}｜API 版本：${schema.apiVersion || "2022-06-28"}｜狀態選項：${statusCount} 個｜Case List：${caseCount} 筆`,
    };
  } catch (err) {
    state.connTest = {
      loading: false,
      ok: false,
      message: "連線測試失敗",
      details: formatApiError(err, err.status),
    };
  }
  renderSettingsView();
}

const NONE_CASE_LABEL = "未分類（無案件）";

function getCaseChoices(selectedCaseId = "") {
  const cases = [...getSchemaCases()];
  if (selectedCaseId && !cases.some((c) => c.id === selectedCaseId)) {
    const fallbackTask = state.tasks.find((t) => t.caseId === selectedCaseId);
    cases.push({
      id: selectedCaseId,
      title: fallbackTask?.caseTitle || "目前案件",
    });
  }
  return cases;
}

function caseSearchText(c) {
  // Case List 的標題欄就是「案件編號」，Worker 目前只回傳 title；
  // 若之後多帶名稱／案號欄位，一併納入比對。
  return [c.title, c.name, c.caseName, c.caseNumber, c.number, c.code]
    .filter((v) => typeof v === "string" && v.trim())
    .join(" ");
}

function normalizeCaseQuery(s) {
  return String(s || "")
    .normalize("NFKC")
    .toLowerCase()
    .trim();
}

function caseMatchesQuery(c, query) {
  const q = normalizeCaseQuery(query);
  if (!q) return true;
  const hay = normalizeCaseQuery(caseSearchText(c));
  return q.split(/\s+/).every((token) => hay.includes(token));
}

function selectedFormCaseId() {
  return $fCase?.value || "";
}

function caseTitleById(caseId) {
  if (!caseId) return NONE_CASE_LABEL;
  const found = getCaseChoices(caseId).find((c) => c.id === caseId);
  return found?.title || "目前案件";
}

function setFormCase(caseId) {
  if ($fCase) $fCase.value = caseId || "";
  const label = document.getElementById("case-picker-label");
  if (label) {
    label.textContent = caseId ? caseTitleById(caseId) : NONE_CASE_LABEL;
    label.classList.toggle("is-empty", !caseId);
  }
}

function isCasePickerOpen() {
  const el = document.getElementById("case-picker");
  return !!(el && !el.hidden);
}

function renderCasePickerList(query = "") {
  const list = document.getElementById("case-picker-list");
  if (!list) return;
  const selected = selectedFormCaseId();
  const cases = getCaseChoices(selected).filter((c) => caseMatchesQuery(c, query));
  const noneMatches = caseMatchesQuery({ title: NONE_CASE_LABEL }, query);

  const rows = [];
  if (noneMatches) {
    const isSel = !selected;
    rows.push(`
      <button type="button" class="case-picker-item ${isSel ? "is-selected" : ""}" role="option" aria-selected="${isSel}" data-pick-case="">
        <span class="case-picker-item-title">${NONE_CASE_LABEL}</span>
        ${isSel ? `<span class="case-picker-check" aria-hidden="true">✓</span>` : ""}
      </button>
    `);
  }
  for (const c of cases) {
    const isSel = c.id === selected;
    rows.push(`
      <button type="button" class="case-picker-item ${isSel ? "is-selected" : ""}" role="option" aria-selected="${isSel}" data-pick-case="${escapeHtml(c.id)}">
        <span class="case-picker-item-title">${escapeHtml(c.title || "未命名案件")}</span>
        ${isSel ? `<span class="case-picker-check" aria-hidden="true">✓</span>` : ""}
      </button>
    `);
  }
  if (!rows.length) {
    list.innerHTML = `<p class="case-picker-empty">找不到符合的案件</p>`;
    return;
  }
  list.innerHTML = rows.join("");
}

function openCasePicker() {
  const picker = document.getElementById("case-picker");
  const search = document.getElementById("case-picker-search");
  if (!picker || !search) return;
  search.value = "";
  renderCasePickerList("");
  picker.hidden = false;
  // iOS 只在使用者手勢的同步呼叫中聚焦才會叫出鍵盤
  search.focus({ preventScroll: true });
}

function closeCasePicker() {
  const picker = document.getElementById("case-picker");
  if (picker) picker.hidden = true;
}

function chooseCaseFromPicker(caseId) {
  setFormCase(caseId || "");
  closeCasePicker();
}

/* ===== 4. 任務新增 / 編輯表單 ===== */
function populateFormSelects(selectedStatus, selectedCaseId) {
  const statuses = getOrderedStatusNames();
  $fStatus.innerHTML = statuses
    .map(
      (s) =>
        `<option value="${escapeHtml(s)}" ${s === selectedStatus ? "selected" : ""}>${escapeHtml(s)}</option>`
    )
    .join("");

  setFormCase(selectedCaseId || "");
}

function syncAllDayVisibility() {
  const isAllDay = $fAllDay.checked;
  $wrapStartTime.hidden = isAllDay;
  $wrapEndTime.hidden = isAllDay;
}

function applyEndConstraints() {
  const next = clampEndDateTime({
    startDate: $fStartDate.value.trim(),
    startTime: $fStartTime.value.trim(),
    endDate: $fEndDate.value.trim(),
    endTime: $fEndTime.value.trim(),
    allDay: $fAllDay.checked,
  });
  if (next.endDateMin) $fEndDate.min = next.endDateMin;
  else $fEndDate.removeAttribute("min");
  if (next.endTimeMin && !$fAllDay.checked) $fEndTime.min = next.endTimeMin;
  else $fEndTime.removeAttribute("min");
  if ($fEndDate.value !== next.endDate) $fEndDate.value = next.endDate;
  if ($fEndTime.value !== next.endTime) $fEndTime.value = next.endTime;
}

/* ===== 時長快捷（v1.0.12）===== */
const QUICK_DURATIONS_MIN = [30, 60, 90, 120, 180, 240];
const $durationQuick = document.getElementById("duration-quick");
const $durationQuickNote = document.getElementById("duration-quick-note");
// 使用者按下的時長快捷（分鐘）；null 表示沒有啟用，改開始時間時不自動移動結束時間
let quickDurationActive = null;

function pad2(n) {
  return String(n).padStart(2, "0");
}

/** 表單目前的時長（分鐘）；整天、缺開始／結束時間時回傳 null */
function currentFormDurationMin() {
  if ($fAllDay.checked) return null;
  const sd = $fStartDate.value.trim();
  const st = $fStartTime.value.trim();
  const et = $fEndTime.value.trim();
  if (!sd || !st || !et) return null;
  const ed = $fEndDate.value.trim() || sd;
  const startMs = new Date(formatTaipeiIso(sd, st)).getTime();
  const endMs = new Date(formatTaipeiIso(ed, et)).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return null;
  return Math.round((endMs - startMs) / 60000);
}

function syncDurationQuickButtons() {
  if (!$durationQuick) return;
  const cur = currentFormDurationMin();
  for (const btn of $durationQuick.querySelectorAll("[data-duration-min]")) {
    const on = cur !== null && Number(btn.dataset.durationMin) === cur;
    btn.classList.toggle("is-active", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  }
}

function setDurationQuickNote(text) {
  if (!$durationQuickNote) return;
  $durationQuickNote.textContent = text || "";
  $durationQuickNote.hidden = !text;
}

function resetDurationQuick() {
  quickDurationActive = null;
  setDurationQuickNote("");
  syncDurationQuickButtons();
}

/** 沒有開始時間時的預設：與表單其他地方一致，用 09:00 */
function ensureTimedStartForQuick() {
  if ($fAllDay.checked) {
    $fAllDay.checked = false;
    syncAllDayVisibility();
  }
  if (!$fStartDate.value) {
    $fStartDate.value = state.focusDate || getTaipeiTodayYmd();
  }
  if (!$fStartTime.value) {
    $fStartTime.value = "09:00";
  }
}

/** 結束 = 開始 + 時長；跨午夜時結束日期自動加一天（沿用點時間格新增的做法） */
function writeEndFromQuickDuration(minutes) {
  const sd = $fStartDate.value.trim();
  const st = $fStartTime.value.trim();
  if (!sd || !st) return;
  const endTotal = hmToMinutes(st) + minutes;
  const dayOffset = Math.floor(endTotal / 1440);
  const endMin = endTotal - dayOffset * 1440;
  $fEndDate.value = dayOffset > 0 ? addDaysYmd(sd, dayOffset) : sd;
  $fEndTime.value = pad2(Math.floor(endMin / 60)) + ":" + pad2(endMin % 60);
}

function applyQuickDuration(minutes) {
  if (!QUICK_DURATIONS_MIN.includes(minutes)) return;
  ensureTimedStartForQuick();
  writeEndFromQuickDuration(minutes);
  quickDurationActive = minutes;
  applyEndConstraints();
  syncDurationQuickButtons();
  const crosses = ($fEndDate.value || "") !== $fStartDate.value;
  setDurationQuickNote(
    "已設定 " + $fStartTime.value + "–" + $fEndTime.value + (crosses ? "（跨日，結束日期為隔天）" : "")
  );
}

$durationQuick?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-duration-min]");
  if (!btn) return;
  applyQuickDuration(Number(btn.dataset.durationMin));
});

function onStartFieldChanged() {
  if (quickDurationActive !== null && !$fAllDay.checked && $fStartDate.value && $fStartTime.value) {
    writeEndFromQuickDuration(quickDurationActive);
  }
  applyEndConstraints();
  setDurationQuickNote("");
  syncDurationQuickButtons();
}

function onEndFieldChanged() {
  applyEndConstraints();
  if (quickDurationActive !== null && currentFormDurationMin() !== quickDurationActive) {
    quickDurationActive = null;
  }
  setDurationQuickNote("");
  syncDurationQuickButtons();
}

function isTextEntryTarget(el) {
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable) return true;
  if (tag === "INPUT") {
    const type = (el.getAttribute("type") || "text").toLowerCase();
    return !["button", "submit", "reset", "checkbox", "radio"].includes(type);
  }
  return false;
}

function openCreateModal(prefill = {}) {
  state.modal = {
    open: true,
    mode: "create",
    taskId: null,
    saving: false,
    confirmArchive: false,
  };

  $modalTitle.textContent = "新增任務";
  $formError.hidden = true;
  $archiveConfirmBar.hidden = true;
  $modalEditActions.hidden = true;
  syncMarkDoneButton(null);
  $btnSave.disabled = false;
  $btnSave.textContent = "新增";

  $fTitle.value = prefill.title || "";
  populateFormSelects(prefill.status || "待辦", prefill.caseId || "");

  const isAllDay = Boolean(prefill.allDay);
  $fAllDay.checked = isAllDay;
  $fStartDate.value = prefill.startDate || "";
  $fStartTime.value = prefill.startTime || "";
  $fEndDate.value = prefill.endDate || "";
  $fEndTime.value = prefill.endTime || "";
  syncAllDayVisibility();
  applyEndConstraints();
  resetDurationQuick();

  $taskModal.hidden = false;
  setTimeout(() => $fTitle.focus(), 20);
}

function openEditModal(taskId) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;

  state.modal = {
    open: true,
    mode: "edit",
    taskId: task.id,
    saving: false,
    confirmArchive: false,
  };

  $modalTitle.textContent = "編輯任務";
  $formError.hidden = true;
  $archiveConfirmBar.hidden = true;
  $modalEditActions.hidden = false;
  syncMarkDoneButton(task);
  $btnSave.disabled = false;
  $btnSave.textContent = "儲存變更";

  if (isSafeHttpUrl(task.url)) {
    $linkNotion.href = task.url;
    $linkNotion.hidden = false;
  } else {
    $linkNotion.hidden = true;
  }

  $fTitle.value = task.title || "";
  populateFormSelects(task.status || "待辦", task.caseId || "");

  if (!task.date || !task.date.start) {
    $fAllDay.checked = false;
    $fStartDate.value = "";
    $fStartTime.value = "";
    $fEndDate.value = "";
    $fEndTime.value = "";
  } else if (!task.date.hasTime) {
    $fAllDay.checked = true;
    $fStartDate.value = task.date.start.slice(0, 10);
    $fEndDate.value = task.date.end ? task.date.end.slice(0, 10) : task.date.start.slice(0, 10);
    $fStartTime.value = "";
    $fEndTime.value = "";
  } else {
    $fAllDay.checked = false;
    const s = parseTaipeiDateTime(task.date.start);
    const e = task.date.end ? parseTaipeiDateTime(task.date.end) : null;
    $fStartDate.value = s ? s.ymd : "";
    $fStartTime.value = s ? s.hm : "";
    $fEndDate.value = e ? e.ymd : "";
    $fEndTime.value = e ? e.hm : "";
  }
  syncAllDayVisibility();
  applyEndConstraints();
  resetDurationQuick();

  $taskModal.hidden = false;
  setTimeout(() => $fTitle.focus(), 20);
}

const $btnMarkDone = document.getElementById("btn-mark-done");

function syncMarkDoneButton(task) {
  if (!$btnMarkDone) return;
  const isEdit = Boolean(task) && state.modal.mode === "edit";
  $btnMarkDone.hidden = !isEdit;
  if (!isEdit) return;
  const done = task.status === DONE_STATUS;
  $btnMarkDone.disabled = done || state.modal.saving;
  $btnMarkDone.classList.toggle("is-done", done);
  $btnMarkDone.textContent = done ? "✓ 已完成" : "已完成";
  $btnMarkDone.setAttribute("aria-pressed", done ? "true" : "false");
  $btnMarkDone.title = done ? "這項任務已經是「完成」" : "把任務狀態改成「完成」";
}

async function markTaskDone() {
  if (state.modal.mode !== "edit" || !state.modal.taskId || state.modal.saving) return;
  const taskId = state.modal.taskId;
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task || task.status === DONE_STATUS) return;

  state.modal.saving = true;
  syncMarkDoneButton(task);
  if ($btnMarkDone) $btnMarkDone.textContent = "更新中…";

  try {
    const client = getClient();
    const res = await client.update(taskId, { status: DONE_STATUS });
    const updated = res?.task ? res.task : { ...task, status: DONE_STATUS };
    state.tasks = state.tasks.map((t) => (t.id === taskId ? updated : t));
    state.modal.saving = false;
    closeTaskModal();
    render(); // shouldAutoScroll 維持 false，依既有規則保留捲動位置
    showToast("已將任務標為完成", "success");
  } catch (err) {
    state.modal.saving = false;
    syncMarkDoneButton(task);
    showToast(`標記完成失敗：${formatApiError(err, err.status)}`, "error");
  }
}

function closeTaskModal() {
  if (state.modal.saving) return;
  closeCasePicker();
  state.modal.open = false;
  $taskModal.hidden = true;
  $archiveConfirmBar.hidden = true;
}

function showFormError(msg) {
  $formError.textContent = msg;
  $formError.hidden = false;
}

function buildDateFromForm() {
  const startDate = $fStartDate.value.trim();
  const endDate = $fEndDate.value.trim();
  const allDay = $fAllDay.checked;

  if (!startDate) {
    if (endDate) {
      throw new Error("若要設定結束日期，請同時填寫開始日期。");
    }
    return null;
  }

  const orderError = validateEndNotBeforeStart({
    startDate,
    startTime: $fStartTime.value.trim(),
    endDate,
    endTime: $fEndTime.value.trim(),
    allDay,
  });
  if (orderError) throw new Error(orderError);

  if (allDay) {
    if (endDate && endDate < startDate) {
      throw new Error("結束日期不可早於開始日期。");
    }
    const cleanEnd = endDate && endDate !== startDate ? endDate : null;
    return { start: startDate, end: cleanEnd, hasTime: false };
  }

  const startTime = $fStartTime.value.trim();
  const endTime = $fEndTime.value.trim();
  if (!startTime) {
    throw new Error("請填寫開始時間，或勾選「整天行程」。");
  }
  const startIso = formatTaipeiIso(startDate, startTime);

  if (endTime || (endDate && endDate !== startDate)) {
    const effEndDate = endDate || startDate;
    const effEndTime = endTime || startTime;
    const endIso = formatTaipeiIso(effEndDate, effEndTime);
    if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
      throw new Error("結束時間必須晚於開始時間。");
    }
    return { start: startIso, end: endIso, hasTime: true };
  }

  return { start: startIso, end: null, hasTime: true };
}

async function handleTaskFormSubmit(e) {
  e.preventDefault();
  if (state.modal.saving) return;
  $formError.hidden = true;

  const title = $fTitle.value.trim();
  if (!title) {
    showFormError("請填寫任務標題。");
    $fTitle.focus();
    return;
  }

  let datePayload;
  try {
    datePayload = buildDateFromForm();
  } catch (err) {
    showFormError(err.message);
    return;
  }

  const payload = {
    title,
    status: $fStatus.value || "待辦",
    caseId: $fCase.value || null,
    date: datePayload,
  };

  state.modal.saving = true;
  $btnSave.disabled = true;
  $btnSave.textContent = "儲存中…";

  try {
    const client = getClient();
    if (state.modal.mode === "create") {
      const res = await client.create(payload);
      if (res?.task) state.tasks = [res.task, ...state.tasks];
      showToast("已新增任務", "success");
    } else {
      const res = await client.update(state.modal.taskId, payload);
      if (res?.task) {
        state.tasks = state.tasks.map((t) => (t.id === state.modal.taskId ? res.task : t));
      }
      showToast("已儲存變更", "success");
    }
    state.modal.saving = false;
    closeTaskModal();
    render();
  } catch (err) {
    state.modal.saving = false;
    $btnSave.disabled = false;
    $btnSave.textContent = state.modal.mode === "create" ? "新增" : "儲存變更";
    showFormError(formatApiError(err, err.status));
  }
}

async function handleArchiveConfirm() {
  if (state.modal.saving || !state.modal.taskId) return;
  state.modal.saving = true;
  $btnArchiveConfirm.disabled = true;
  $btnArchiveConfirm.textContent = "封存中…";
  $btnSave.disabled = true;

  try {
    const client = getClient();
    await client.archive(state.modal.taskId);
    state.tasks = state.tasks.filter((t) => t.id !== state.modal.taskId);
    state.modal.saving = false;
    $btnArchiveConfirm.disabled = false;
    $btnArchiveConfirm.textContent = "確認封存";
    closeTaskModal();
    showToast("已封存任務", "success");
    render();
  } catch (err) {
    state.modal.saving = false;
    $btnArchiveConfirm.disabled = false;
    $btnArchiveConfirm.textContent = "確認封存";
    $btnSave.disabled = false;
    showFormError(formatApiError(err, err.status));
  }
}

/* ===== 月視圖當日清單彈窗 ===== */
function openDaySheet(ymd) {
  state.daySheetYmd = ymd;
  $daySheetTitle.textContent = formatDayHeading(ymd);

  const datedTasks = state.tasks.filter((t) => t.date && t.date.start);
  const allDay = getAllDayTasksForDate(datedTasks, ymd);
  const segs = datedTasks.map((t) => clipTimedTaskToDay(t, ymd)).filter(Boolean);
  const { items } = layoutDaySegments(segs);

  const parts = [];
  for (const t of allDay) {
    const color = getStatusColor(t.status, t.statusColor);
    parts.push(`
      <button type="button" class="day-sheet-item" data-sheet-task="${escapeHtml(t.id)}" style="--status-color:${color}">
        <span style="font-weight:600">${escapeHtml(t.title || "未命名任務")}</span>${caseSuffix(t)}
        <span class="date-pill tabular">整天</span>
      </button>
    `);
  }
  for (const seg of items) {
    const color = getStatusColor(seg.task.status, seg.task.statusColor);
    const label = formatSegmentTimeLabel(seg);
    parts.push(`
      <button type="button" class="day-sheet-item ${seg.isOverlapping ? "is-overlap" : ""}" data-sheet-task="${escapeHtml(seg.task.id)}" style="--status-color:${color}">
        <span style="display:flex;align-items:center;gap:6px;min-width:0">
          <span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(seg.task.title || "未命名任務")}</span>${caseSuffix(seg.task)}
          ${seg.isOverlapping ? `<span class="overlap-tag">重疊</span>` : ""}
        </span>
        <span class="date-pill tabular">${escapeHtml(label)}</span>
      </button>
    `);
  }

  $daySheetBody.innerHTML = parts.length
    ? `<div class="day-sheet-list">${parts.join("")}</div>`
    : `<p style="color:var(--text-muted);margin:0">這一天目前沒有排程任務。</p>`;

  $daySheet.hidden = false;
}

function closeDaySheet() {
  state.daySheetYmd = null;
  $daySheet.hidden = true;
}

/* ===== 拖曳移動與調整結束時間（日／週視圖） ===== */
function showDragTooltip(x, y, text) {
  $dragTooltip.textContent = text;
  $dragTooltip.style.left = `${Math.min(window.innerWidth - 150, x + 14)}px`;
  $dragTooltip.style.top = `${Math.max(12, y - 34)}px`;
  $dragTooltip.hidden = false;
}

function hideDragTooltip() {
  $dragTooltip.hidden = true;
}

function clearDropTargets() {
  for (const el of $main.querySelectorAll(".is-drop-target")) {
    el.classList.remove("is-drop-target");
  }
}

function hitAllDayZone(x, y) {
  const skip = (el) =>
    el.closest?.("#drag-tooltip, .is-dragging, .event-block, [data-allday-drag]");
  for (const el of document.elementsFromPoint(x, y)) {
    if (skip(el)) continue;
    const slot = el.closest("[data-allday-slot]");
    if (slot?.dataset.alldaySlot) {
      return { ymd: slot.dataset.alldaySlot, el: slot.closest(".allday-strip, .week-allday-row") || slot };
    }
    const area = el.closest("[data-week-allday-area]");
    if (area) {
      const rect = area.getBoundingClientRect();
      const idx = Math.min(6, Math.max(0, Math.floor(((x - rect.left) / rect.width) * 7)));
      const weekStart = document.querySelector("[data-week-start]")?.dataset.weekStart;
      const ymd = weekStart ? addDaysYmd(weekStart, idx) : state.focusDate;
      return { ymd, el: area.closest(".week-allday-row") || area };
    }
    const strip = el.closest(".allday-strip, .week-allday-row, .week-sticky-head");
    if (strip) {
      const daySlot = strip.querySelector("[data-allday-slot]");
      return { ymd: daySlot?.dataset.alldaySlot || state.focusDate, el: strip };
    }
  }
  return null;
}

function hitTimeGrid(x, y) {
  const grid = document.querySelector("[data-drag-grid]");
  if (!grid) return null;
  const scroll = grid.closest(".calendar-vscroll") || grid.closest(".time-scroll") || grid;
  const vis = scroll.getBoundingClientRect();
  if (x < vis.left || x > vis.right || y < vis.top || y > vis.bottom) return null;

  const gridRect = grid.getBoundingClientRect();
  if (y < gridRect.top || y > gridRect.bottom) return null;

  const rawMin = ((y - gridRect.top) / HOUR_HEIGHT) * 60;
  const minutes = Math.max(
    0,
    Math.min(1440 - DEFAULT_TIMED_DURATION_MIN, snapMinutes(rawMin, SNAP_MINUTES))
  );

  let ymd = null;
  if (grid.dataset.dragGrid === "day") {
    ymd = grid.querySelector("[data-day-col]")?.dataset.dayCol || state.focusDate;
  } else {
    const cols = [...grid.querySelectorAll("[data-day-col]")];
    const hitCol = cols.find((c) => {
      const r = c.getBoundingClientRect();
      return x >= r.left && x < r.right;
    });
    ymd = hitCol?.dataset.dayCol || null;
    if (!ymd && cols.length) {
      const first = cols[0].getBoundingClientRect();
      const last = cols[cols.length - 1].getBoundingClientRect();
      if (x < first.left) ymd = cols[0].dataset.dayCol;
      else if (x >= last.right) ymd = cols[cols.length - 1].dataset.dayCol;
    }
  }
  if (!ymd) return null;
  return { ymd, minutes, el: grid };
}

function isTouchLikePointer(e) {
  return e.pointerType === "touch" || e.pointerType === "pen";
}

function dragVisualEl(drag) {
  return drag.block || drag.bar || null;
}

function applyDragVisual(el, tx, ty, drag) {
  if (!el) return;
  const scale = drag.pointerType !== "mouse" ? TOUCH_DRAG_SCALE : 1;
  el.style.transform =
    scale === 1 ? `translate(${tx}px, ${ty}px)` : `translate(${tx}px, ${ty}px) scale(${scale})`;
}

function hapticArmed() {
  try {
    navigator.vibrate?.(15);
  } catch {
    /* 部分瀏覽器在未授權時會丟錯，略過即可 */
  }
}

function preventTouchScroll(e) {
  e.preventDefault();
}

function armActiveDrag() {
  if (!activeDrag || activeDrag.armed) return;
  activeDrag.armed = true;
  const el = dragVisualEl(activeDrag);
  if (el) {
    el.classList.add("is-drag-armed");
    if (activeDrag.pointerType !== "mouse") {
      el.style.transform = `scale(${TOUCH_DRAG_SCALE})`;
    }
    el.setPointerCapture?.(activeDrag.pointerId);
  }
  document.body.classList.add("is-task-dragging");
  window.addEventListener("touchmove", preventTouchScroll, { passive: false });
  hapticArmed();
}

function clearHoldTimer() {
  if (activeDrag?.holdTimer != null) {
    clearTimeout(activeDrag.holdTimer);
    activeDrag.holdTimer = null;
  }
}

function startPointerInteraction(e) {
  if (e.button !== 0 && e.pointerType === "mouse") return;
  if (activeDrag) return;

  const touchLike = isTouchLikePointer(e);

  const beginTracking = (drag) => {
    drag.pointerType = e.pointerType;
    drag.pointerId = e.pointerId;
    drag.armed = !touchLike;
    drag.moved = false;
    drag.holdTimer = null;
    activeDrag = drag;

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);

    if (touchLike) {
      drag.holdTimer = setTimeout(() => {
        if (!activeDrag || activeDrag !== drag || activeDrag.moved) return;
        drag.holdTimer = null;
        armActiveDrag();
      }, LONG_PRESS_MS);
    } else {
      const el = dragVisualEl(drag);
      el?.setPointerCapture?.(e.pointerId);
    }
  };

  // 1. 調整結束時間手把
  const resizeEl = e.target.closest("[data-resize-task]");
  if (resizeEl) {
    const taskId = resizeEl.dataset.resizeTask;
    const dayYmd = resizeEl.dataset.resizeDay;
    const block = resizeEl.closest(".event-block");
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task || !block) return;

    if (!touchLike) {
      e.preventDefault();
      e.stopPropagation();
    }

    beginTracking({
      kind: "resize",
      taskId,
      task,
      dayYmd,
      block,
      startX: e.clientX,
      startY: e.clientY,
      origStartMin: Number(block.dataset.startMin),
      origEndMin: Number(block.dataset.endMin),
      currentEndMin: Number(block.dataset.endMin),
    });
    return;
  }

  // 2. 拖曳時間區塊（可上下改時間，也可拖到整天列改為整天）
  const blockEl = e.target.closest("[data-event-task]");
  if (blockEl) {
    const taskId = blockEl.dataset.eventTask;
    const dayYmd = blockEl.dataset.eventDay;
    const task = state.tasks.find((t) => t.id === taskId);
    const grid = blockEl.closest("[data-drag-grid]");
    if (!task || !grid) return;

    const mode = grid.dataset.dragGrid; // day | week
    const colEl = blockEl.closest(".day-column");
    const colWidth = colEl ? colEl.getBoundingClientRect().width : 0;

    beginTracking({
      kind: "move-timed",
      mode,
      taskId,
      task,
      dayYmd,
      block: blockEl,
      colWidth,
      startX: e.clientX,
      startY: e.clientY,
      origStartMin: Number(blockEl.dataset.startMin),
      origEndMin: Number(blockEl.dataset.endMin),
      deltaDays: 0,
      deltaMin: 0,
      convertTo: null,
      dropYmd: null,
    });
    return;
  }

  // 3. 整天列（日視圖標籤或週視圖橫條）：可按日移動，也可拖到時間格改為 1 小時時段
  const allDayBar = e.target.closest("[data-allday-drag]");
  if (allDayBar) {
    const taskId = allDayBar.dataset.alldayDrag;
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) return;

    const weekArea = allDayBar.closest("[data-week-allday-area]");
    const daySlot = allDayBar.closest("[data-allday-slot]");
    const mode = weekArea ? "week" : "day";
    const colWidth = weekArea ? weekArea.getBoundingClientRect().width / 7 : 0;

    beginTracking({
      kind: "move-allday",
      mode,
      taskId,
      task,
      bar: allDayBar,
      colWidth,
      startX: e.clientX,
      startY: e.clientY,
      originYmd: daySlot?.dataset.alldaySlot || state.focusDate,
      deltaDays: 0,
      convertTo: null,
      dropYmd: null,
      dropStartMin: 0,
    });
  }
}

function onPointerMove(e) {
  if (!activeDrag) return;
  if (e.pointerId !== activeDrag.pointerId) return;

  const dx = e.clientX - (activeDrag.startX ?? e.clientX);
  const dy = e.clientY - (activeDrag.startY ?? e.clientY);
  const dist = Math.hypot(dx, dy);

  if (!activeDrag.armed) {
    if (dist > TOUCH_HOLD_SLOP_PX) {
      clearHoldTimer();
      cleanupDragListeners();
    }
    return;
  }

  if (!activeDrag.moved) {
    if (activeDrag.pointerType === "mouse" && dist < MOUSE_DRAG_SLOP_PX) return;
    activeDrag.moved = true;
    if (activeDrag.kind === "resize") {
      activeDrag.block.classList.add("is-resizing");
    } else if (activeDrag.kind === "move-timed") {
      activeDrag.block.classList.add("is-dragging");
    } else if (activeDrag.kind === "move-allday") {
      activeDrag.bar.classList.add("is-dragging");
    }
  }

  e.preventDefault();

  if (activeDrag.kind === "resize") {
    const rawDeltaMin = (dy / HOUR_HEIGHT) * 60;
    const snappedEnd = snapMinutes(activeDrag.origEndMin + rawDeltaMin, SNAP_MINUTES);
    const minEnd = activeDrag.origStartMin + MIN_TIMED_DURATION_MIN;
    const clampedEnd = Math.max(minEnd, Math.min(1440, snappedEnd));
    activeDrag.currentEndMin = clampedEnd;

    const heightPx = Math.max(((clampedEnd - activeDrag.origStartMin) / 60) * HOUR_HEIGHT - 2, 22);
    activeDrag.block.style.height = `${heightPx}px`;
    showDragTooltip(
      e.clientX,
      e.clientY,
      `${minutesToHm(activeDrag.origStartMin)}–${minutesToHm(clampedEnd)}`
    );
    return;
  }

  if (activeDrag.kind === "move-timed") {
    clearDropTargets();
    const allDayHit = hitAllDayZone(e.clientX, e.clientY);
    if (allDayHit) {
      activeDrag.convertTo = "allday";
      activeDrag.dropYmd = allDayHit.ymd;
      allDayHit.el?.classList.add("is-drop-target");
      applyDragVisual(activeDrag.block, dx, dy, activeDrag);
      showDragTooltip(e.clientX, e.clientY, `改為整天行程（${formatShortMd(allDayHit.ymd)}）`);
      return;
    }

    activeDrag.convertTo = null;
    const rawDeltaMin = (dy / HOUR_HEIGHT) * 60;
    const snappedDeltaMin = snapMinutes(rawDeltaMin, SNAP_MINUTES);
    const deltaDays =
      activeDrag.mode === "week" && activeDrag.colWidth > 0
        ? Math.round(dx / activeDrag.colWidth)
        : 0;

    activeDrag.deltaMin = snappedDeltaMin;
    activeDrag.deltaDays = deltaDays;

    const translateY = (snappedDeltaMin / 60) * HOUR_HEIGHT;
    const translateX = deltaDays * activeDrag.colWidth;
    applyDragVisual(activeDrag.block, translateX, translateY, activeDrag);

    const previewDate = shiftTimedTaskDate(activeDrag.task.date, deltaDays, snappedDeltaMin);
    const s = parseTaipeiDateTime(previewDate.start);
    const en = previewDate.end ? parseTaipeiDateTime(previewDate.end) : null;
    const label = s
      ? `${formatShortMd(s.ymd)} ${s.hm}${en ? `–${en.hm}` : ""}`
      : "";
    showDragTooltip(e.clientX, e.clientY, label);
    return;
  }

  if (activeDrag.kind === "move-allday") {
    clearDropTargets();
    const timeHit = hitTimeGrid(e.clientX, e.clientY);
    if (timeHit) {
      activeDrag.convertTo = "timed";
      activeDrag.dropYmd = timeHit.ymd;
      activeDrag.dropStartMin = timeHit.minutes;
      timeHit.el?.classList.add("is-drop-target");
      applyDragVisual(activeDrag.bar, dx, dy, activeDrag);
      const preview = toTimedDate(timeHit.ymd, timeHit.minutes, DEFAULT_TIMED_DURATION_MIN);
      const s = parseTaipeiDateTime(preview.start);
      const en = preview.end ? parseTaipeiDateTime(preview.end) : null;
      const label = s
        ? `改為時段 ${formatShortMd(s.ymd)} ${s.hm}${en ? `–${en.hm}` : ""}`
        : "改為時段";
      showDragTooltip(e.clientX, e.clientY, label);
      return;
    }

    activeDrag.convertTo = null;
    const deltaDays = activeDrag.colWidth > 0 ? Math.round(dx / activeDrag.colWidth) : 0;
    activeDrag.deltaDays = deltaDays;
    applyDragVisual(activeDrag.bar, deltaDays * activeDrag.colWidth, 0, activeDrag);
    const preview = shiftAllDayTaskDate(activeDrag.task.date, deltaDays);
    const text = preview.end
      ? `${formatShortMd(preview.start)}–${formatShortMd(preview.end)}`
      : formatShortMd(preview.start);
    showDragTooltip(e.clientX, e.clientY, `${text} 整天`);
  }
}

async function onPointerUp() {
  if (!activeDrag) return;
  const drag = activeDrag;
  const wasArmed = drag.armed;
  const wasMoved = drag.moved;
  cleanupDragListeners();
  hideDragTooltip();
  clearDropTargets();

  if (!wasMoved) {
    if (wasArmed && drag.pointerType !== "mouse") {
      // 觸控已進入拖移模式但沒移動：取消，不開編輯
      const el = dragVisualEl(drag);
      if (el) {
        el.classList.remove("is-drag-armed", "is-dragging", "is-resizing");
        el.style.transform = "";
      }
      return;
    }
    if (drag.kind === "move-timed" || drag.kind === "move-allday") {
      suppressClickUntil = Date.now() + 250;
      openEditModal(drag.taskId);
    }
    return;
  }

  suppressClickUntil = Date.now() + 250;

  let nextDate = null;
  if (drag.kind === "resize") {
    if (drag.currentEndMin === drag.origEndMin) {
      render();
      return;
    }
    nextDate = resizeTimedTaskDate(drag.task.date, drag.dayYmd, drag.currentEndMin);
  } else if (drag.kind === "move-timed" && drag.convertTo === "allday" && drag.dropYmd) {
    nextDate = toAllDayDate(drag.dropYmd);
  } else if (drag.kind === "move-allday" && drag.convertTo === "timed" && drag.dropYmd) {
    nextDate = toTimedDate(drag.dropYmd, drag.dropStartMin, DEFAULT_TIMED_DURATION_MIN);
  } else if (drag.kind === "move-timed") {
    if (drag.deltaDays === 0 && drag.deltaMin === 0) {
      render();
      return;
    }
    nextDate = shiftTimedTaskDate(drag.task.date, drag.deltaDays, drag.deltaMin);
  } else if (drag.kind === "move-allday") {
    if (!drag.deltaDays) {
      render();
      return;
    }
    nextDate = shiftAllDayTaskDate(drag.task.date, drag.deltaDays);
  }

  if (!nextDate) {
    render();
    return;
  }

  // 樂觀更新，失敗則還原並提示
  const prevTasks = state.tasks;
  state.tasks = state.tasks.map((t) => (t.id === drag.taskId ? { ...t, date: nextDate } : t));
  render();

  try {
    const client = getClient();
    const res = await client.update(drag.taskId, { date: nextDate });
    if (res?.task) {
      state.tasks = state.tasks.map((t) => (t.id === drag.taskId ? res.task : t));
      render();
    }
    showToast("已更新排程時間", "success");
  } catch (err) {
    state.tasks = prevTasks;
    render();
    showToast(`更新失敗，已還原：${formatApiError(err, err.status)}`, "error");
  }
}

function onPointerCancel() {
  if (!activeDrag) return;
  const wasArmed = activeDrag.armed;
  cleanupDragListeners();
  hideDragTooltip();
  clearDropTargets();
  if (wasArmed) render();
}

function cleanupDragListeners() {
  clearHoldTimer();
  document.body.classList.remove("is-task-dragging");
  window.removeEventListener("touchmove", preventTouchScroll);
  activeDrag = null;
  window.removeEventListener("pointermove", onPointerMove);
  window.removeEventListener("pointerup", onPointerUp);
  window.removeEventListener("pointercancel", onPointerCancel);
}

/* ===== 事件繫結 ===== */
for (const tab of $navTabs) {
  tab.addEventListener("click", () => setMainView(tab.dataset.nav));
}

$btnRefresh.addEventListener("click", () => loadData({ silent: false }));

// 主區域事件委派（點擊）
$main.addEventListener("click", (e) => {
  if (Date.now() < suppressClickUntil) return;

  const target = e.target;

  const rangeBtn = target.closest("[data-range]");
  if (rangeBtn) {
    setRange(rangeBtn.dataset.range);
    return;
  }

  const groupBtn = target.closest("[data-groupby]");
  if (groupBtn) {
    setGroupBy(groupBtn.dataset.groupby);
    return;
  }

  const actionEl = target.closest("[data-action]");
  if (actionEl) {
    const act = actionEl.dataset.action;
    if (act === "prev-period") stepPeriod(-1);
    else if (act === "next-period") stepPeriod(1);
    else if (act === "today") jumpToday();
    else if (act === "retry-load") loadData();
    else if (act === "go-settings") setMainView("settings");
    else if (act === "enable-demo") {
      state.demoMode = true;
      localStorage.setItem(STORAGE.demoMode, "1");
      loadData();
    } else if (act === "clear-filters") {
      state.filters.search = "";
      state.filters.statuses.clear();
      state.filters.caseFilter = "__all__";
      state.filters.dateFilter = "all";
      render();
    } else if (act === "new-task-timeline") {
      if (state.range === "month") {
        openCreateModal({ allDay: true, startDate: state.focusDate, endDate: state.focusDate });
      } else {
        openCreateModal({
          allDay: false,
          startDate: state.focusDate,
          startTime: "09:00",
          endDate: state.focusDate,
          endTime: "10:00",
        });
      }
    } else if (act === "new-task-list") {
      openCreateModal({ allDay: false });
    }
    return;
  }

  const toggleStatusEl = target.closest("[data-toggle-status]");
  if (toggleStatusEl) {
    const st = toggleStatusEl.dataset.toggleStatus;
    if (state.filters.statuses.has(st)) state.filters.statuses.delete(st);
    else state.filters.statuses.add(st);
    render();
    return;
  }

  const openTaskEl = target.closest("[data-open-task]");
  if (openTaskEl) {
    openEditModal(openTaskEl.dataset.openTask);
    return;
  }

  const daySheetEl = target.closest("[data-open-day-sheet]");
  if (daySheetEl) {
    openDaySheet(daySheetEl.dataset.openDaySheet);
    return;
  }

  const gotoDayEl = target.closest("[data-goto-day]");
  if (gotoDayEl) {
    state.focusDate = gotoDayEl.dataset.gotoDay;
    setRange("day");
    return;
  }

  // 點擊日／週空白整天列
  const allDaySlot = target.closest("[data-allday-slot]");
  if (allDaySlot && !target.closest("[data-open-task]") && !target.closest("[data-allday-drag]")) {
    const ymd = allDaySlot.dataset.alldaySlot;
    openCreateModal({ allDay: true, startDate: ymd, endDate: ymd });
    return;
  }

  // 點擊月視圖空白格
  const monthSlot = target.closest("[data-month-slot]");
  if (monthSlot) {
    const ymd = monthSlot.dataset.monthSlot;
    openCreateModal({ allDay: true, startDate: ymd, endDate: ymd });
    return;
  }

  // 點擊日／週空白時間格（預設 1 小時）
  const slotEl = target.closest("[data-slot-date]");
  if (slotEl) {
    const ymd = slotEl.dataset.slotDate;
    const hour = Number(slotEl.dataset.slotHour);
    const startMin = hour * 60;
    const endMin = startMin + 60;
    const endDate = endMin >= 1440 ? addDaysYmd(ymd, 1) : ymd;
    const endHm = minutesToHm(endMin >= 1440 ? endMin - 1440 : endMin);
    openCreateModal({
      allDay: false,
      startDate: ymd,
      startTime: minutesToHm(startMin),
      endDate,
      endTime: endHm,
    });
    return;
  }

  // 設定頁按鈕
  if (target.id === "btn-toggle-key") {
    const input = document.getElementById("set-app-key");
    if (input) {
      const showing = input.type === "text";
      input.type = showing ? "password" : "text";
      target.textContent = showing ? "顯示" : "隱藏";
    }
    return;
  }

  if (target.id === "btn-test-conn") {
    const url = document.getElementById("set-worker-url")?.value || "";
    const key = document.getElementById("set-app-key")?.value || "";
    runConnectionTest(url, key);
    return;
  }

  if (target.id === "btn-check-update-settings") {
    checkForAppUpdate({ manual: true });
    return;
  }

  if (target.id === "btn-force-reload") {
    forceReloadApp();
  }
});

// 拖曳 pointerdown 委派
$main.addEventListener("pointerdown", startPointerInteraction);
$main.addEventListener("contextmenu", (e) => {
  if (e.target.closest("[data-event-task], [data-allday-drag], [data-resize-task]")) {
    e.preventDefault();
  }
});

// 清單篩選與設定變更委派
$main.addEventListener("input", (e) => {
  if (e.target.id === "list-search") {
    state.filters.search = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const nextInput = document.getElementById("list-search");
    if (nextInput) {
      nextInput.focus();
      nextInput.setSelectionRange(pos, pos);
    }
  }
});

$main.addEventListener("change", (e) => {
  if (e.target.id === "list-case-filter") {
    state.filters.caseFilter = e.target.value;
    render();
    return;
  }
  if (e.target.id === "list-date-filter") {
    state.filters.dateFilter = e.target.value;
    render();
    return;
  }
  if (e.target.id === "set-demo-mode") {
    state.demoMode = e.target.checked;
    localStorage.setItem(STORAGE.demoMode, state.demoMode ? "1" : "0");
    state.connTest = null;
    if (state.demoMode) {
      showToast("已切換至示範模式", "success");
      loadData();
    } else if (!state.workerUrl || !state.appKey) {
      state.needsSetup = true;
      showToast("已關閉示範模式，請填入 Worker 網址與 App Key");
      renderSettingsView();
    } else {
      showToast("已關閉示範模式，正在同步真實資料");
      loadData();
    }
  }
});

// 表單送出委派（清單快速新增、設定儲存）
$main.addEventListener("submit", async (e) => {
  const qaForm = e.target.closest("[data-quick-add]");
  if (qaForm) {
    e.preventDefault();
    const input = qaForm.querySelector(".quick-add-input");
    const btn = qaForm.querySelector("button[type='submit']");
    const title = (input?.value || "").trim();
    if (!title) return;

    const status = qaForm.dataset.qaStatus || "待辦";
    const caseId = qaForm.dataset.qaCase || null;

    input.disabled = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = "新增中…";
    }
    try {
      const client = getClient();
      const res = await client.create({ title, status, caseId, date: null });
      if (res?.task) state.tasks = [res.task, ...state.tasks];
      showToast("已快速新增任務", "success");
      render();
    } catch (err) {
      input.disabled = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = "新增";
      }
      showToast(`新增失敗：${formatApiError(err, err.status)}`, "error");
    }
    return;
  }

  if (e.target.id === "settings-form") {
    e.preventDefault();
    const url = cleanUrl(document.getElementById("set-worker-url")?.value || "");
    const key = (document.getElementById("set-app-key")?.value || "").trim();

    if (url && !/^https?:\/\//i.test(url)) {
      state.connTest = {
        loading: false,
        ok: false,
        message: "Worker 網址格式不正確，請以 https:// 或 http:// 開頭。",
      };
      renderSettingsView();
      return;
    }

    state.workerUrl = url;
    state.appKey = key;
    localStorage.setItem(STORAGE.workerUrl, url);
    localStorage.setItem(STORAGE.appKey, key);
    showToast("設定已儲存在本裝置瀏覽器", "success");

    if (!state.demoMode) {
      if (url && key) {
        await loadData();
        if (state.error) {
          showToast(`同步失敗：${state.error}`, "error");
        } else {
          showToast("已同步 Notion 任務資料", "success");
        }
      } else {
        state.needsSetup = true;
        renderSettingsView();
      }
    }
  }
});

// 任務表單互動
$taskForm.addEventListener("submit", handleTaskFormSubmit);
const $btnPickCase = document.getElementById("btn-pick-case");
const $casePicker = document.getElementById("case-picker");
const $casePickerSearch = document.getElementById("case-picker-search");
const $casePickerList = document.getElementById("case-picker-list");

$btnPickCase?.addEventListener("click", () => openCasePicker());
document.getElementById("case-picker-close")?.addEventListener("click", () => closeCasePicker());
document.getElementById("case-picker-cancel")?.addEventListener("click", () => closeCasePicker());
document.getElementById("case-picker-clear")?.addEventListener("click", () => chooseCaseFromPicker(""));
$casePicker?.addEventListener("click", (e) => {
  if (e.target === $casePicker) closeCasePicker();
});
$casePickerSearch?.addEventListener("input", () => {
  renderCasePickerList($casePickerSearch.value);
});
$casePickerSearch?.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const items = [...($casePickerList?.querySelectorAll("[data-pick-case]") || [])];
  const hasQuery = Boolean($casePickerSearch.value.trim());
  const first = hasQuery ? items.find((el) => el.getAttribute("data-pick-case")) || items[0] : null;
  if (!first) return;
  if (first) chooseCaseFromPicker(first.getAttribute("data-pick-case") || "");
});
$casePickerList?.addEventListener("click", (e) => {
  const item = e.target.closest("[data-pick-case]");
  if (!item) return;
  chooseCaseFromPicker(item.getAttribute("data-pick-case") || "");
});

$btnMarkDone?.addEventListener("click", () => markTaskDone());
$modalClose.addEventListener("click", closeTaskModal);
$btnCancel.addEventListener("click", closeTaskModal);
$taskModal.addEventListener("click", (e) => {
  if (e.target === $taskModal) closeTaskModal();
});

$fAllDay.addEventListener("change", () => {
  if ($fAllDay.checked) {
    if (!$fStartDate.value) $fStartDate.value = state.focusDate;
    if (!$fEndDate.value) $fEndDate.value = $fStartDate.value;
  } else if ($fStartDate.value && !$fStartTime.value) {
    $fStartTime.value = "09:00";
    $fEndDate.value = $fStartDate.value;
    $fEndTime.value = "10:00";
  }
  quickDurationActive = null;
  setDurationQuickNote("");
  syncAllDayVisibility();
  applyEndConstraints();
  syncDurationQuickButtons();
});

for (const el of [$fStartDate, $fStartTime]) {
  el.addEventListener("change", onStartFieldChanged);
  el.addEventListener("input", onStartFieldChanged);
}
for (const el of [$fEndDate, $fEndTime]) {
  el.addEventListener("change", onEndFieldChanged);
  el.addEventListener("input", onEndFieldChanged);
}

$btnClearDate.addEventListener("click", () => {
  $fAllDay.checked = false;
  $fStartDate.value = "";
  $fStartTime.value = "";
  $fEndDate.value = "";
  $fEndTime.value = "";
  resetDurationQuick();
  syncAllDayVisibility();
  applyEndConstraints();
});

$btnArchive.addEventListener("click", () => {
  $archiveConfirmBar.hidden = false;
});
$btnArchiveCancel.addEventListener("click", () => {
  $archiveConfirmBar.hidden = true;
});
$btnArchiveConfirm.addEventListener("click", handleArchiveConfirm);

// 當日清單彈窗互動
$daySheetClose.addEventListener("click", closeDaySheet);
$daySheet.addEventListener("click", (e) => {
  if (e.target === $daySheet) closeDaySheet();
});
$daySheetBody.addEventListener("click", (e) => {
  const item = e.target.closest("[data-sheet-task]");
  if (item) {
    const id = item.dataset.sheetTask;
    closeDaySheet();
    openEditModal(id);
  }
});
$daySheetAdd.addEventListener("click", () => {
  const ymd = state.daySheetYmd || state.focusDate;
  closeDaySheet();
  openCreateModal({ allDay: true, startDate: ymd, endDate: ymd });
});
$daySheetGoto.addEventListener("click", () => {
  const ymd = state.daySheetYmd || state.focusDate;
  closeDaySheet();
  state.focusDate = ymd;
  setRange("day");
});

// 電腦鍵盤 1–6：任務表單開啟、且焦點不在文字輸入欄時，選擇時長快捷
window.addEventListener("keydown", (e) => {
  if (!state.modal.open || $taskModal.hidden) return;
  if (typeof isCasePickerOpen === "function" && isCasePickerOpen()) return;
  if (!$daySheet.hidden) return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  if (isTextEntryTarget(e.target)) return;
  const idx = ["1", "2", "3", "4", "5", "6"].indexOf(e.key);
  if (idx < 0) return;
  e.preventDefault();
  applyQuickDuration(QUICK_DURATIONS_MIN[idx]);
});

// Esc 關閉彈窗（選擇案件視窗優先，避免連帶關掉任務表單）
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (isCasePickerOpen()) closeCasePicker();
    else if (!$daySheet.hidden) closeDaySheet();
    else if (state.modal.open) closeTaskModal();
  }
});

// 每分鐘更新現在時間線位置
setInterval(() => {
  const lines = document.querySelectorAll("[data-now-line]");
  if (!lines.length) return;
  const topPx = (getTaipeiNowMinutes() / 60) * HOUR_HEIGHT;
  for (const line of lines) {
    line.style.top = `${topPx}px`;
  }
}, 60000);

/* ===== PWA 一鍵更新 ===== */
const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000;

function showUpdateBanner() {
  const banner = document.getElementById("update-banner");
  if (banner) banner.hidden = false;
}

async function waitForInstalled(reg) {
  const worker = reg.installing;
  if (!worker) return;
  if (worker.state === "installed" || worker.state === "redundant") return;
  await new Promise((resolve) => {
    worker.addEventListener("statechange", () => {
      if (worker.state === "installed" || worker.state === "redundant") resolve();
    });
  });
}

function watchForWaitingWorker(reg) {
  const notifyIfWaiting = () => {
    if (reg.waiting && navigator.serviceWorker.controller) {
      showUpdateBanner();
    }
  };
  notifyIfWaiting();
  const track = (worker) => {
    if (!worker) return;
    worker.addEventListener("statechange", () => {
      if (worker.state === "installed") notifyIfWaiting();
    });
  };
  if (reg.installing) track(reg.installing);
  if (reg.waiting) track(reg.waiting);
  reg.addEventListener("updatefound", () => track(reg.installing));
}

async function applyWaitingUpdate(reg) {
  if (!reg?.waiting) return false;
  reg.waiting.postMessage("SKIP_WAITING");
  return true;
}

async function checkForAppUpdate({ manual = false } = {}) {
  if (!("serviceWorker" in navigator)) {
    if (manual) showToast("此瀏覽器不支援離線更新檢查", "error");
    return;
  }
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) {
    if (manual) showToast(`已是最新版 v${APP_VERSION}`, "success");
    return;
  }
  try {
    await reg.update();
    await waitForInstalled(reg);
  } catch {
    if (manual) showToast("檢查更新失敗，請稍後再試", "error");
    return;
  }
  if (reg.waiting && navigator.serviceWorker.controller) {
    showUpdateBanner();
    return;
  }
  if (manual) showToast(`已是最新版 v${APP_VERSION}`, "success");
}

async function forceReloadApp() {
  const ok = window.confirm("將清除離線快取並重新載入以取得最新版。本機資料與設定不會刪除。確定嗎？");
  if (!ok) return;
  try {
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if (window.caches) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } finally {
    location.reload();
  }
}

function initServiceWorkerUpdates() {
  if (
    !("serviceWorker" in navigator) ||
    !(
      location.protocol === "https:" ||
      location.hostname === "localhost" ||
      location.hostname === "127.0.0.1"
    )
  ) {
    return;
  }

  let reloading = false;
  let readyController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!readyController) {
      readyController = true;
      return;
    }
    if (reloading) return;
    reloading = true;
    location.reload();
  });

  const start = () => {
    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .then((reg) => {
        watchForWaitingWorker(reg);
        if (reg.waiting && !navigator.serviceWorker.controller) {
          reg.waiting.postMessage("SKIP_WAITING");
        }
        const requestUpdate = () => {
          if (document.visibilityState === "visible") reg.update();
        };
        document.addEventListener("visibilitychange", requestUpdate);
        setInterval(requestUpdate, UPDATE_CHECK_INTERVAL_MS);
        reg.update();
      })
      .catch(() => {});
  };

  if (document.readyState === "complete") start();
  else window.addEventListener("load", start);

  document.getElementById("btn-check-update")?.addEventListener("click", () => {
    checkForAppUpdate({ manual: true });
  });
  document.getElementById("update-banner")?.addEventListener("click", async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!(await applyWaitingUpdate(reg))) location.reload();
  });
}

initServiceWorkerUpdates();

/* ===== 啟動 ===== */
function applyUrlPrefs() {
  const q = new URLSearchParams(location.search);
  const range = q.get("range");
  if (range && ["day", "week", "month"].includes(range)) {
    state.range = range;
  }
  const view = q.get("view");
  if (view && ["timeline", "list", "settings"].includes(view)) {
    state.mainView = view;
  }
}
applyUrlPrefs();
loadData();
