const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

document.documentElement.setAttribute("data-theme", "light");
localStorage.setItem("theme", "light");

const state = {
  employees: [],
  selectedEmployeeIds: new Set(),
  employeeView: localStorage.getItem("employeeView") || "grid",
  employeeFilter: "All",
  selectedJob: "",
  selectedConsultation: "",
  dashboardInterval: null,
  clockInterval: null,
  paletteIndex: 0,
  paletteItems: []
};

const api = async (url, options = {}) => {
  let res;
  try {
    res = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...options
    });
  } catch (_error) {
    const err = new Error("Network unavailable. Please check the server and retry.");
    err.status = 0;
    throw err;
  }
  const type = res.headers.get("content-type") || "";
  const data = type.includes("application/json") ? await res.json().catch(() => ({})) : await res.text();
  if (!res.ok || data.success === false) {
    const err = new Error(data.message || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data.data ?? data;
};
const safeApi = async (url, fallback, options = {}) => {
  try {
    return await api(url, options);
  } catch (err) {
    console.warn(url, err);
    return fallback;
  }
};
const withButtonLoading = async (button, task) => {
  if (!button) return task();
  button.disabled = true;
  button.classList.add("loading");
  try {
    return await task();
  } finally {
    button.disabled = false;
    button.classList.remove("loading");
  }
};

const currentUser = () => ({
  id: localStorage.loggedInUser,
  role: localStorage.loggedInRole,
  name: localStorage.loggedInName,
  department: localStorage.loggedInDepartment
});
const icon = (name, attrs = "") => `<i data-lucide="${name}" ${attrs}></i>`;
const money = (value) => `Rs. ${Math.round(Number(value || 0)).toLocaleString("en-IN")}`;
const today = () => new Date().toISOString().slice(0, 10);
const monthKey = () => new Date().toISOString().slice(0, 7);
const initials = (name = "") => name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "HA";
const esc = (value = "") => String(value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const refreshIcons = () => window.lucide && lucide.createIcons();
const APP_VERSION = "HRMS v1.0.0";
const debounce = (fn, wait = 250) => {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
};

const setTheme = () => {
  document.documentElement.setAttribute("data-theme", "light");
  localStorage.setItem("theme", "light");
};

const toast = (message, type = "success") => {
  let stack = $(".toast-stack");
  if (!stack) {
    stack = document.createElement("div");
    stack.className = "toast-stack";
    document.body.appendChild(stack);
  }
  while (stack.children.length >= 4) stack.firstElementChild.remove();
  const iconMap = { success: "check-circle-2", error: "x-circle", warning: "triangle-alert", info: "info" };
  const item = document.createElement("div");
  item.className = `toast-item ${type}`;
  item.innerHTML = `${icon(iconMap[type] || "info")}<p>${esc(message)}</p><button aria-label="Dismiss">${icon("x")}</button>`;
  stack.appendChild(item);
  refreshIcons();
  const close = () => {
    item.style.animation = "toastIn 180ms var(--ease-out) reverse forwards";
    setTimeout(() => item.remove(), 190);
  };
  $("button", item).onclick = close;
  setTimeout(close, 4100);
};

const badgeClass = (value) => {
  const v = String(value || "").toLowerCase();
  if (["active", "present", "paid", "hired", "reviewed", "open", "submitted"].includes(v)) return "success";
  if (["pending", "processing", "late", "screening", "interview", "important"].includes(v)) return "warning";
  if (["inactive", "absent", "rejected", "closed", "urgent"].includes(v)) return "danger";
  if (["on leave", "offer", "pinned"].includes(v)) return "info";
  return "neutral";
};
const badge = (value) => `<span class="badge ${badgeClass(value)}">${esc(value || "NA")}</span>`;

const csv = (name, rows = []) => {
  if (!rows.length) return toast("Nothing to export", "warning");
  const keys = Object.keys(rows[0]).filter((key) => !key.toLowerCase().includes("password"));
  const text = [keys.join(","), ...rows.map((row) => keys.map((key) => `"${String(row[key] ?? "").replaceAll('"', '""')}"`).join(","))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
};

const countUp = (root = document) => {
  $$(".count-up", root).forEach((el) => {
    const raw = el.dataset.value || el.textContent;
    const numeric = Number(String(raw).replace(/[^\d.-]/g, ""));
    if (!Number.isFinite(numeric)) return;
    const prefix = raw.trim().startsWith("Rs") ? "Rs. " : "";
    const suffix = raw.trim().endsWith("%") ? "%" : "";
    let start = null;
    const run = (ts) => {
      start ||= ts;
      const p = Math.min((ts - start) / 780, 1);
      const n = Math.round(numeric * (1 - Math.pow(1 - p, 3)));
      el.textContent = `${prefix}${n.toLocaleString("en-IN")}${suffix}`;
      if (p < 1) requestAnimationFrame(run);
    };
    requestAnimationFrame(run);
  });
};

const sparkline = (values = []) => {
  if (!values.length) return "";
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => `${i * 10},${18 - (v / max) * 16 + 1}`).join(" ");
  return `<svg class="sparkline" viewBox="0 0 60 22" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
};
const kpi = (label, value, iconName, tone = "", trend = "", down = false, index = 0, trendValues = []) => `
  <article class="card kpi hover-lift" style="--i:${index}">
    <div class="kpi-top"><span class="icon-box ${tone}">${icon(iconName)}</span><span>${label}</span></div>
    <div>
      <div class="kpi-number count-up" data-value="${esc(value)}">${esc(value)}</div>
      ${trend ? `<span class="trend ${down ? "down" : ""}">${icon(down ? "trending-down" : "trending-up")}${esc(trend)}${sparkline(trendValues)}</span>` : ""}
    </div>
  </article>`;

const emptyState = (message, cta = "") => `
  <div class="empty">
    <div>
      <svg viewBox="0 0 160 160" fill="none" aria-hidden="true">
        <rect x="28" y="38" width="104" height="78" rx="18" stroke="currentColor" stroke-width="8"/>
        <path d="M50 66h60M50 86h38" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>
        <circle cx="116" cy="112" r="22" fill="currentColor" opacity=".18"/>
      </svg>
      <h3>${esc(message)}</h3>
      ${cta}
    </div>
  </div>`;

const table = ({ columns, rows, selectable = false, rowClick, empty = "No records found", sortKey = "" }) => {
  if (!rows.length) return `<div class="table-shell">${emptyState(empty)}</div>`;
  const body = rows.map((row) => `
    <tr data-row-id="${esc(row.id || row.empId || "")}">
      ${selectable ? `<td><input class="checkbox row-select" type="checkbox" data-id="${esc(row.id)}" ${state.selectedEmployeeIds.has(row.id) ? "checked" : ""} aria-label="Select row"></td>` : ""}
      ${columns.map((col) => `<td ${rowClick ? "class='clickable-row'" : ""}>${col.render(row)}</td>`).join("")}
    </tr>`).join("");
  return `
    <div class="table-shell">
      <div class="table-scroll">
        <table>
          <thead><tr>${selectable ? "<th><input class='checkbox all-select' type='checkbox' aria-label='Select all'></th>" : ""}${columns.map((col) => `<th data-sort="${esc(col.key || "")}">${esc(col.label)} ${sortKey === col.key ? "▲" : ""}</th>`).join("")}</tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>
      <div class="pagination"><span class="tiny">Showing ${rows.length} records</span></div>
    </div>`;
};

const areaChart = (values = []) => {
  if (!values.length) return emptyState("No chart data available");
  if (values.length === 1) values = [0, values[0]];
  const data = values;
  const max = Math.max(...data, 1);
  const step = 600 / Math.max(data.length - 1, 1);
  const points = data.map((v, i) => [i * step + 12, 190 - (v / max) * 160]);
  const line = points.map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join(" ");
  const fill = `${line} L${points.at(-1)[0]},210 L12,210 Z`;
  return `<svg class="area-chart" viewBox="0 0 630 230" preserveAspectRatio="none">
    <defs><linearGradient id="areaGradient" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#8b5cf6" stop-opacity=".55"/><stop offset="1" stop-color="#8b5cf6" stop-opacity="0"/></linearGradient></defs>
    <path class="fill" d="${fill}"/><path class="line" d="${line}"/>
  </svg>`;
};

const donut = (items = {}) => {
  const values = Object.entries(items);
  if (!values.length || values.every(([, v]) => Number(v) === 0)) return emptyState("No data available");
  const total = values.reduce((sum, [, v]) => sum + Number(v), 0) || 1;
  let offset = 0;
  const colors = ["#7c3aed", "#ec4899", "#0d9488", "#d97706", "#2563eb"];
  const arcs = values.map(([label, value], i) => {
    const dash = (Number(value) / total) * 302;
    const arc = `<circle class="arc" cx="85" cy="85" r="48" style="--dash:${dash};stroke:${colors[i % colors.length]};stroke-dasharray:${dash} 302;stroke-dashoffset:${-offset}"/>`;
    offset += dash;
    return arc;
  }).join("");
  return `<div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap"><svg class="donut" viewBox="0 0 170 170"><circle class="track" cx="85" cy="85" r="48"/>${arcs}</svg><div>${values.map(([k, v], i) => `<div class="bar-row" style="grid-template-columns:14px 1fr auto;margin:8px 0"><span style="width:10px;height:10px;border-radius:50%;background:${colors[i % colors.length]}"></span><span>${esc(k)}</span><b>${v}</b></div>`).join("")}</div></div>`;
};

const navGroups = (role) => {
  const admin = [
    ["Overview", [["admin-dashboard.html", "layout-dashboard", "Dashboard"]]],
    ["Workforce", [["employees.html", "users", "Employees"], ["attendance.html", "clock-3", "Attendance"], ["payroll.html", "wallet", "Payroll"], ["performance.html", "star", "Performance"], ["leave-balances.html", "calendar-check", "Leave Balances"]]],
    ["Modules", [["consultations.html", "messages-square", "Consultations"], ["documents.html", "folder-lock", "Documents"], ["recruitment.html", "target", "Recruitment"], ["departments.html", "building-2", "Departments"], ["announcements.html", "megaphone", "Announcements"], ["assets.html", "monitor-dot", "Assets"], ...(role === "superadmin" ? [["audit-logs.html", "shield-check", "Audit Logs"]] : []), ["reports.html", "chart-column", "Reports"]]]
  ];
  const employee = [
    ["Overview", [["employee-portal.html", "home", "My Dashboard"]]],
    ["Self Service", [["attendance.html", "clock-3", "My Attendance"], ["payroll.html", "wallet", "My Payslips"], ["documents.html", "folder-lock", "My Documents"], ["consultations.html", "messages-square", "Consultation Center"], ["leave-balances.html", "calendar-check", "Leave Balances"], ["performance.html", "star", "My Reviews"], ["announcements.html", "megaphone", "Announcements"]]],
    ["Wellness", [["/herally/leave.html", "file-pen-line", "Request Leave"]]]
  ];
  return role === "employee" ? employee : admin;
};

const mobileNavLinks = (role, path) => {
  const links = role === "employee"
    ? [
        [path.includes("portal"), "employee-portal.html", "home", "Dashboard"],
        [path === "attendance.html", "attendance.html", "clock-3", "Attendance"],
        [path === "payroll.html", "payroll.html", "wallet", "Payroll"],
        [path === "consultations.html", "consultations.html", "messages-square", "Consultations"]
      ]
    : [
        [path.includes("dashboard"), "admin-dashboard.html", "home", "Dashboard"],
        [path === "employees.html", "employees.html", "users", "Employees"],
        [path === "attendance.html", "attendance.html", "clock-3", "Attendance"],
        [path === "payroll.html", "payroll.html", "wallet", "Payroll"]
      ];
  return links.map(([active, href, i, label]) => `<a class="${active ? "active" : ""}" href="${href}" aria-label="${label}">${icon(i)}</a>`).join("");
};

const pageMeta = {
  dashboard: ["Dashboard", "Home / Dashboard", "A command center for people, payroll, hiring and wellness."],
  portal: ["My Dashboard", "Home / Self Service", "Your day, benefits, payslips and wellness tools in one place."],
  employees: ["Employees", "Workforce / Employees", "A living directory for every person in the company."],
  attendance: ["Attendance", "Workforce / Attendance", "Clock activity, heatmaps and team presence at a glance."],
  payroll: ["Payroll", "Workforce / Payroll", "Monthly compensation, payslips and payout status."],
  consultations: ["Consultation Center", "HR Ally / Confidential Support", "Confidential workplace concerns and HR support requests."],
  documents: ["Employee Documents", "Workforce / Documents", "Upload, review and download employee records."],
  leaveBalances: ["Leave Balances", "Workforce / Leave", "Allocated, used and remaining leave by type."],
  auditLogs: ["Audit Logs", "Security / Audit", "Trace important administrative and employee actions."],
  recruitment: ["Recruitment", "Modules / Recruitment", "Jobs, candidates and hiring stages with a focused Kanban flow."],
  performance: ["Performance", "Workforce / Performance", "Reviews, feedback and rating trends that managers can act on."],
  departments: ["Departments", "Modules / Org", "Department budgets, leaders, headcount and reporting structure."],
  announcements: ["Announcements", "Modules / Updates", "Company-wide updates with read states and priorities."],
  assets: ["Assets", "Modules / Assets", "Track company equipment assigned to employees."],
  reports: ["Reports", "Analytics / Reports", "Exportable analytics for workforce, attendance and payroll."]
};

const shell = (title, subtitle, actions = "") => {
  const me = currentUser();
  const groups = navGroups(me.role);
  const path = location.pathname.split("/").pop() || "index.html";
  const collapsed = localStorage.getItem("sidebarCollapsed") === "true";
  document.body.className = collapsed ? "sidebar-collapsed" : "";
  document.body.innerHTML = `
    <aside class="sidebar" aria-label="Primary navigation">
      <div class="sidebar-top">
        <div class="brand-mark">${icon("sparkles")}</div>
        <div class="brand-copy"><strong>HR Ally</strong><span>People platform</span></div>
        <button class="btn secondary icon collapse-btn tooltip" data-tip="Collapse" aria-label="Collapse sidebar">${icon("panel-left-close")}</button>
      </div>
      <div class="nav-scroll">
        ${groups.map(([group, links]) => `<div class="nav-group"><small class="nav-group-label">${group}</small>${links.map(([href, i, label]) => `<a class="nav-item ${path === href ? "active" : ""}" href="${href}" data-tip="${label}">${icon(i)}<span class="nav-label">${label}</span></a>`).join("")}</div>`).join("")}
      </div>
      <div class="sidebar-bottom">
        <a class="herally-pill" href="/herally/start.html" data-tip="HerAlly Wellness">${icon("heart-pulse")}<span>HerAlly Wellness</span></a>
        <button class="nav-item tooltip coming-soon-btn" data-tip="Settings" type="button">${icon("settings")}<span class="nav-label">Settings</span></button>
        <button class="nav-item logout-btn tooltip" data-tip="Logout" type="button">${icon("log-out")}<span class="nav-label">Logout</span></button>
        <div class="user-box">
          <div class="avatar">${initials(me.name)}</div>
          <div class="user-meta"><b>${esc(me.name || "User")}</b><span>${esc(me.role || "employee")}</span></div>
        </div>
        <span class="app-version">${APP_VERSION}</span>
      </div>
    </aside>
    <main class="main">
      <header class="topbar">
        <div style="display:flex;align-items:center;gap:10px">
          <button class="btn secondary icon mobile-menu" aria-label="Open menu">${icon("menu")}</button>
          <div><span class="page-kicker">${esc(subtitle)}</span><h1>${esc(title)}</h1></div>
        </div>
        <button class="global-search" type="button" aria-label="Open command palette">${icon("search")}Search people, pages, actions <kbd>Ctrl K</kbd></button>
        <div class="top-actions">
          <button class="btn secondary icon" aria-label="Notifications">${icon("bell-dot")}</button>
          <div class="top-user"><div class="avatar">${initials(me.name)}</div><span>${esc(me.name || "User")}</span></div>
          <button class="btn secondary logout-btn" type="button">${icon("log-out")}Logout</button>
        </div>
      </header>
      <section class="content">
        <div class="page-hero">
          <div><h2>${esc(title)}</h2><p>${esc(subtitle || "")}</p></div>
          <div class="hero-actions">${actions}</div>
        </div>
        <div id="page-root"><div class="table-shell">${skeletonTable()}</div></div>
      </section>
    </main>
    <nav class="bottom-nav" aria-label="Mobile navigation">
      ${mobileNavLinks(me.role, path)}
      <button type="button" class="more-mobile" aria-label="More">${icon("more-horizontal")}</button>
    </nav>
    <div class="more-sheet"><div class="grid">${groups.flatMap(([, links]) => links).map(([href, i, label]) => `<a class="nav-item" href="${href}">${icon(i)}<span>${label}</span></a>`).join("")}</div></div>
    <div class="modal-backdrop" id="modal-backdrop"></div>
    <div class="drawer-backdrop" id="drawer-backdrop"></div>
    <div class="palette-backdrop" id="palette-backdrop"></div>
    <div class="toast-stack"></div>`;
  $(".collapse-btn").onclick = () => {
    const next = !document.body.classList.toggle("sidebar-collapsed");
    localStorage.setItem("sidebarCollapsed", String(!next));
  };
  $(".mobile-menu").onclick = () => document.body.classList.toggle("mobile-open");
  $(".more-mobile").onclick = () => $(".more-sheet").classList.toggle("show");
  $$(".logout-btn").forEach((button) => button.onclick = async () => {
    try { await api("/hr-ally/logout", { method: "POST", body: "{}" }); } catch (_error) {}
    localStorage.clear();
    location.href = "index.html";
  });
  $(".coming-soon-btn").onclick = () => toast("Settings are coming soon.", "info");
  $(".global-search").onclick = openPalette;
  document.addEventListener("scroll", () => $(".topbar")?.classList.toggle("scrolled", window.scrollY > 8), { passive: true });
  refreshIcons();
};

const skeletonTable = () => `<div class="table-scroll"><table><tbody>${Array.from({ length: 6 }, () => `<tr class="skeleton-row"><td><div class="skeleton" style="width:70%"></div></td><td><div class="skeleton" style="width:55%"></div></td><td><div class="skeleton" style="width:85%"></div></td></tr>`).join("")}</tbody></table></div>`;
const setRoot = (html) => {
  $("#page-root").innerHTML = html;
  refreshIcons();
  countUp($("#page-root"));
};

const fieldsHtml = (fields, values = {}) => fields.map((field) => {
  const value = values[field.name] ?? field.value ?? "";
  const full = field.full ? " full" : "";
  if (field.type === "textarea") {
    return `<div class="field${full}" data-field="${field.name}"><textarea name="${field.name}" placeholder=" " ${field.required ? "required" : ""} maxlength="${field.max || 400}">${esc(value)}</textarea><label>${field.label}</label><small class="error-msg"></small><small class="tiny counter">${String(value).length}/${field.max || 400}</small></div>`;
  }
  if (field.type === "select") {
    return `<div class="field${full}" data-field="${field.name}"><select name="${field.name}" class="${value ? "has-value" : ""}" ${field.required ? "required" : ""}>${(field.options || []).map((opt) => {
      const val = typeof opt === "object" ? opt.value : opt;
      const lbl = typeof opt === "object" ? opt.label : opt;
      return `<option value="${esc(String(val))}" ${String(val) === String(value) ? "selected" : ""}>${esc(lbl)}</option>`;
    }).join("")}</select><label>${field.label}</label><small class="error-msg"></small></div>`;
  }
  return `<div class="field${full}" data-field="${field.name}"><input name="${field.name}" type="${field.type || "text"}" placeholder=" " value="${esc(value)}" ${field.required ? "required" : ""}><label>${field.label}</label><small class="error-msg"></small></div>`;
}).join("");

const modal = ({ title, fields, values = {}, submit, steps = null }) => {
  const backdrop = $("#modal-backdrop");
  const stepFields = steps || [{ title, fields }];
  let step = 0;
  const render = () => {
    backdrop.innerHTML = `<section class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <header><div class="modal-title"><div><h3>${esc(title)}</h3><p class="muted">${esc(stepFields[step].title)}</p></div><button class="btn secondary icon modal-close" aria-label="Close">${icon("x")}</button></div><div class="stepper">${stepFields.map((_, i) => `<span class="step-dot ${i <= step ? "active" : ""}"></span>`).join("")}</div></header>
      <form class="modal-body"><div class="form-grid">${fieldsHtml(stepFields[step].fields, values)}</div><div style="display:flex;justify-content:space-between;gap:10px;margin-top:18px">${step ? `<button class="btn secondary prev" type="button">${icon("arrow-left")}Back</button>` : "<span></span>"}<button class="btn next" type="submit">${step === stepFields.length - 1 ? `${icon("save")}Save` : `Next${icon("arrow-right")}`}</button></div></form>
    </section>`;
    refreshIcons();
    $(".modal-close", backdrop).onclick = closeModal;
    $(".prev", backdrop)?.addEventListener("click", () => { collect(backdrop, values); step -= 1; render(); });
    $$("textarea", backdrop).forEach((el) => el.oninput = () => { $(".counter", el.closest(".field")).textContent = `${el.value.length}/${el.maxLength}`; });
    $("form", backdrop).onsubmit = async (event) => {
      event.preventDefault();
      if (!validateForm(event.currentTarget)) return;
      collect(backdrop, values);
      if (step < stepFields.length - 1) { step += 1; render(); return; }
      const btn = $(".next", backdrop);
      btn.classList.add("loading");
      btn.disabled = true;
      try {
        await submit(values);
        closeModal();
        toast("Saved successfully", "success");
        await route();
      } catch (err) {
        toast(err.message, "error");
        btn.classList.remove("loading");
        btn.disabled = false;
      }
    };
  };
  backdrop.classList.add("show");
  backdrop.onclick = (e) => { if (e.target === backdrop) closeModal(); };
  document.addEventListener("keydown", escModal);
  render();
};
const closeModal = () => {
  $("#modal-backdrop")?.classList.remove("show");
  document.removeEventListener("keydown", escModal);
};
const escModal = (e) => { if (e.key === "Escape") closeModal(); };
const confirmAction = (message, onConfirm) => {
  showStaticModal("Confirm action", `
    <p>${esc(message)}</p>
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:18px">
      <button class="btn secondary" id="confirm-cancel" type="button">${icon("x")}Cancel</button>
      <button class="btn danger" id="confirm-ok" type="button">${icon("check")}Confirm</button>
    </div>`);
  $("#confirm-cancel").onclick = closeModal;
  $("#confirm-ok").onclick = async () => {
    const btn = $("#confirm-ok");
    btn.disabled = true;
    btn.classList.add("loading");
    try {
      await onConfirm();
      closeModal();
    } catch (err) {
      toast(err.message, "error");
      btn.disabled = false;
      btn.classList.remove("loading");
    }
  };
};
const collect = (root, target) => {
  $$("input,select,textarea", root).forEach((el) => { target[el.name] = el.value; });
};
const validateForm = (form) => {
  let ok = true;
  $$("[required]", form).forEach((el) => {
    const field = el.closest(".field");
    const msg = $(".error-msg", field);
    if (!el.value.trim()) {
      ok = false;
      field.classList.add("error");
      msg.textContent = "This field is required.";
    } else {
      field.classList.remove("error");
      msg.textContent = "";
    }
  });
  return ok;
};

const drawer = (html) => {
  const backdrop = $("#drawer-backdrop");
  backdrop.innerHTML = `<aside class="drawer">${html}</aside>`;
  backdrop.classList.add("show");
  backdrop.onclick = (e) => { if (e.target === backdrop) backdrop.classList.remove("show"); };
  refreshIcons();
  requestAnimationFrame(() => {
    refreshIcons();
    countUp($(".drawer"));
  });
};

const commandPages = [
  ["Dashboard", "layout-dashboard", "admin-dashboard.html"],
  ["Employee Portal", "home", "employee-portal.html"],
  ["Employees", "users", "employees.html"],
  ["Attendance", "clock-3", "attendance.html"],
  ["Payroll", "wallet", "payroll.html"],
  ["Consultations", "messages-square", "consultations.html"],
  ["Documents", "folder-lock", "documents.html"],
  ["Leave Balances", "calendar-check", "leave-balances.html"],
  ["Recruitment", "target", "recruitment.html"],
  ["Performance", "star", "performance.html"],
  ["Departments", "building-2", "departments.html"],
  ["Announcements", "megaphone", "announcements.html"],
  ["Assets", "monitor-dot", "assets.html"],
  ["Audit Logs", "shield-check", "audit-logs.html"],
  ["Reports", "chart-column", "reports.html"]
];
const paletteBase = () => [
  ...commandPages.map(([label, i, href]) => ({ section: "Pages", label, icon: i, href, hint: "Go" })),
  { section: "Quick Actions", label: "Add Employee", icon: "user-plus", action: () => employeeModal(), hint: "Action" },
  { section: "Quick Actions", label: "Generate Payroll", icon: "wallet", action: () => confirmAction(`Generate payroll for ${monthKey()}?`, async () => {
    await api("/hr-ally/payroll/generate", { method: "POST", body: JSON.stringify({ month: monthKey() }) });
    toast("Payroll generated", "success");
  }), hint: "Action" },
  { section: "Quick Actions", label: "Post Announcement", icon: "megaphone", href: "announcements.html", hint: "Open" },
  { section: "Quick Actions", label: "Open HerAlly", icon: "heart-pulse", href: "/herally/start.html", hint: "Open" }
];
const openPalette = async () => {
  const backdrop = $("#palette-backdrop");
  state.paletteIndex = 0;
  state.paletteItems = paletteBase();
  backdrop.innerHTML = `<section class="palette" role="dialog" aria-modal="true" aria-label="Command palette"><div class="palette-input">${icon("search")}<input placeholder="Search pages, actions, employees..." autofocus></div><div class="palette-list"></div></section>`;
  backdrop.classList.add("show");
  const input = $("input", backdrop);
  const list = $(".palette-list", backdrop);
  const render = (items) => {
    state.paletteItems = items;
    const groups = items.reduce((acc, item) => ({ ...acc, [item.section]: [...(acc[item.section] || []), item] }), {});
    let offset = 0;
    list.innerHTML = Object.entries(groups).map(([section, rows]) => `<div class="palette-section">${section}</div>${rows.map((item, i) => {
      const index = offset + i;
      return `<button class="palette-item ${index === state.paletteIndex ? "active" : ""}" data-index="${index}">${icon(item.icon)}<span>${esc(item.label)}</span><kbd>${esc(item.hint || "")}</kbd></button>`;
    }).join("")}${(offset += rows.length, "")}`).join("") || emptyState("No matching command");
    $$(".palette-item", list).forEach((btn) => btn.onclick = () => runPalette(Number(btn.dataset.index)));
    refreshIcons();
  };
  const search = debounce(async () => {
    const q = input.value.toLowerCase();
    const base = paletteBase().filter((item) => item.label.toLowerCase().includes(q));
    let employees = [];
    if (q.length > 1) {
      employees = (await api(`/hr-ally/employees?q=${encodeURIComponent(q)}`)).slice(0, 5).map((emp) => ({ section: "Recent Employees", label: `${emp.name} - ${emp.empid}`, icon: "user", href: "employees.html", hint: emp.department }));
    }
    state.paletteIndex = 0;
    render([...base, ...employees]);
  }, 300);
  input.oninput = search;
  input.onkeydown = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); state.paletteIndex = Math.min(state.paletteIndex + 1, state.paletteItems.length - 1); render(state.paletteItems); }
    if (e.key === "ArrowUp") { e.preventDefault(); state.paletteIndex = Math.max(state.paletteIndex - 1, 0); render(state.paletteItems); }
    if (e.key === "Enter") { e.preventDefault(); runPalette(state.paletteIndex); }
    if (e.key === "Escape") backdrop.classList.remove("show");
  };
  backdrop.onclick = (e) => { if (e.target === backdrop) backdrop.classList.remove("show"); };
  render(state.paletteItems);
  setTimeout(() => input.focus(), 20);
};
const runPalette = async (index) => {
  const item = state.paletteItems[index];
  if (!item) return;
  $("#palette-backdrop").classList.remove("show");
  if (item.href) location.href = item.href;
  if (item.action) await item.action();
};
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if ($("#palette-backdrop")) openPalette();
  }
});

const employeeFields = {
  basic: [
    { name: "name", label: "Full name", required: true },
    { name: "empid", label: "Employee ID" },
    { name: "email", label: "Email", type: "email", required: true },
    { name: "phone", label: "Phone" },
    { name: "birthDate", label: "Date of birth", type: "date" },
    { name: "joinDate", label: "Joining date", type: "date" },
    { name: "department", label: "Department", type: "select", options: ["Engineering", "HR", "Design", "Sales", "Leadership"], required: true },
    { name: "designation", label: "Designation", required: true }
  ],
  access: [
    { name: "username", label: "Username", required: true },
    { name: "password", label: "Temporary password", type: "password", required: true },
    { name: "role", label: "Role", type: "select", options: ["employee", "admin"] },
    { name: "salary", label: "Monthly salary", type: "number" },
    { name: "managerId", label: "Manager ID" },
    { name: "status", label: "Status", type: "select", options: ["Active", "On Leave", "Inactive"] }
  ]
};
const employeeModal = (employee = {}) => {
  const accessFields = employee.id
    ? employeeFields.access.map((field) => field.name === "password" ? { ...field, required: false, label: "New password" } : field)
    : employeeFields.access;
  modal({
    title: employee.id ? "Edit employee" : "Add employee",
    values: { role: "employee", status: "Active", ...employee, password: "" },
    steps: [
      { title: "Basic Info", fields: employeeFields.basic },
      { title: "Role and Access", fields: accessFields }
    ],
    submit: (body) => employee.id
      ? api(`/hr-ally/employees/${employee.id}`, { method: "PUT", body: JSON.stringify(body) })
      : api("/hr-ally/employees", { method: "POST", body: JSON.stringify(body) })
  });
};

const pages = {};

pages.login = () => {
  $$("[data-role]").forEach((btn) => {
    btn.onclick = () => {
      $$("[data-role]").forEach((b) => b.classList.toggle("active", b === btn));
    };
  });
  $("form:not(#bootstrap-form)").onsubmit = async (event) => {
    event.preventDefault();
    const btn = $("button[type='submit']", event.currentTarget);
    btn.classList.add("loading");
    btn.disabled = true;
    try {
      const body = Object.fromEntries(new FormData(event.currentTarget).entries());
      delete body.role;
      const me = await api("/hr-ally/login", { method: "POST", body: JSON.stringify(body) });
      localStorage.loggedInUser = me.id;
      localStorage.loggedInRole = me.role;
      localStorage.loggedInName = me.name;
      localStorage.loggedInDepartment = me.department;
      location.href = me.role === "employee" ? "employee-portal.html" : "admin-dashboard.html";
    } catch (err) {
      toast(err.message, "error");
      btn.classList.remove("loading");
      btn.disabled = false;
    }
  };
  $("#bootstrap-form").onsubmit = async (event) => {
    event.preventDefault();
    const btn = $("#bootstrap-form button[type='submit']");
    btn.classList.add("loading");
    btn.disabled = true;
    try {
      const body = Object.fromEntries(new FormData(event.currentTarget).entries());
      const me = await api("/hr-ally/register", { method: "POST", body: JSON.stringify({ ...body, role: "admin" }) });
      localStorage.loggedInUser = me.id;
      localStorage.loggedInRole = me.role;
      localStorage.loggedInName = me.name;
      localStorage.loggedInDepartment = me.department;
      location.href = "admin-dashboard.html";
    } catch (err) {
      toast(err.message, "error");
      btn.classList.remove("loading");
      btn.disabled = false;
    }
  };
  refreshIcons();
};

pages.forgotPassword = () => {
  $("#forgot-form").onsubmit = async (event) => {
    event.preventDefault();
    const button = $("button[type='submit']", event.currentTarget);
    try {
      await withButtonLoading(button, () => api("/hr-ally/password/forgot", { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget).entries())) }));
      toast("Reset instructions issued if the account exists.", "success");
    } catch (err) {
      toast(err.message, "error");
    }
  };
  refreshIcons();
};

pages.resetPassword = () => {
  const params = new URLSearchParams(location.search);
  $("#reset-form [name='id']").value = params.get("id") || "";
  $("#reset-form [name='token']").value = params.get("token") || "";
  $("#reset-form").onsubmit = async (event) => {
    event.preventDefault();
    const button = $("button[type='submit']", event.currentTarget);
    try {
      await withButtonLoading(button, () => api("/hr-ally/password/reset", { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget).entries())) }));
      toast("Password reset. You can sign in now.", "success");
      setTimeout(() => { location.href = "index.html"; }, 900);
    } catch (err) {
      toast(err.message, "error");
    }
  };
  refreshIcons();
};

pages.dashboard = async () => {
  shell("Dashboard", pageMeta.dashboard[2], `<button class="btn" id="add-employee">${icon("user-plus")}Add Employee</button>`);
  const [employees, attendance, jobs, payroll, announcements, reports] = await Promise.all([
    safeApi("/hr-ally/employees", []),
    safeApi("/hr-ally/attendance", []),
    safeApi("/hr-ally/jobs", []),
    safeApi("/hr-ally/payroll", []),
    safeApi("/hr-ally/announcements", []),
    safeApi("/hr-ally/reports/overview", { attendanceTrend: [], departmentHeadcount: {}, payrollByMonth: {}, totalEmployees: 0, attendanceRate: 0, payrollThisMonth: 0, openPositions: 0 })
  ]);
  const herally = await safeApi("/hr-ally/herally/summary", { pendingLeaves: 0, pendingConsults: 0, offline: true });
  const presentToday = attendance.filter((r) => r.date === today() && ["Present", "Late"].includes(r.status)).length;
  const absentToday = Math.max(0, employees.filter((e) => e.status !== "Inactive").length - presentToday);
  const isMilestoneThisWeek = (dateStr) => {
    if (!dateStr) return false;
    const now = new Date();
    const source = new Date(dateStr);
    if (Number.isNaN(source.getTime())) return false;
    const thisYear = new Date(now.getFullYear(), source.getMonth(), source.getDate());
    if (thisYear < new Date(now.getFullYear(), now.getMonth(), now.getDate())) thisYear.setFullYear(now.getFullYear() + 1);
    const diff = (thisYear - now) / 86400000;
    return diff >= -1 && diff <= 7;
  };
  const milestones = employees.flatMap((emp) => {
    const items = [];
    if (isMilestoneThisWeek(emp.birthDate)) items.push({ name: emp.name, type: "Birthday", dept: emp.department });
    if (isMilestoneThisWeek(emp.joinDate)) {
      const years = new Date().getFullYear() - new Date(emp.joinDate).getFullYear();
      if (years > 0) items.push({ name: emp.name, type: `${years}-year anniversary`, dept: emp.department });
    }
    return items;
  });
  const maxPayrollMonth = Math.max(...Object.values(reports.payrollByMonth || {}), 1);
  setRoot(`
    <section class="grid grid-4 stagger">
      ${kpi("Employees", employees.length, "users", "", "", false, 0)}
      ${kpi("Present Today", presentToday, "clock-3", "teal", "", false, 1)}
      ${kpi("Departments", Object.keys(reports.departmentHeadcount || {}).length, "building-2", "pink", "", false, 2)}
      ${kpi("Open Jobs", jobs.filter((j) => j.status === "Open").length, "briefcase", "amber", "", false, 3)}
    </section>
    <section class="grid grid-2" style="margin-top:16px">
      <article class="card pad">
        <div class="section-title"><h3>Recent activity</h3><span class="tiny">Live feed</span></div>
        <div class="timeline">
          ${announcements.slice(0, 3).map((a) => `<div class="timeline-item"><b>${esc(a.title)}</b><p class="muted">${esc(a.body)}</p><span class="tiny">${esc(a.createdAt || "Posted")}</span></div>`).join("") || `<div class="milestone-empty">No announcements available</div>`}
          <div class="timeline-item"><b>Payroll processing</b><p class="muted">${payroll.filter((p) => p.status !== "Paid").length} payroll items still need review.</p><span class="tiny">Current records</span></div>
          <div class="timeline-item"><b>HerAlly requests</b><p class="muted">${herally.pendingLeaves} leave requests and ${herally.pendingConsults} consultations need attention.</p><span class="tiny">${herally.offline ? "Fallback totals" : "Connected live"}</span></div>
        </div>
      </article>
      <article class="card pad">
        <div class="section-title"><h3>Quick actions</h3><span>${icon("zap")}</span></div>
        <div class="grid grid-2">
          ${quickAction("Add Employee", "Invite and configure access.", "user-plus", "employees.html")}
          ${quickAction("Post Job", "Open a new hiring pipeline.", "target", "recruitment.html")}
          ${quickAction("Generate Payroll", "Run current month payroll.", "wallet", "#", "gen-payroll")}
          ${quickAction("Post Announcement", "Share a company update.", "megaphone", "announcements.html")}
        </div>
      </article>
    </section>
    <section class="grid grid-3" style="margin-top:16px">
      <article class="card chart-card"><div class="section-title"><h3>Attendance trend</h3><span class="tiny">7 days</span></div>${areaChart((reports.attendanceTrend || []).slice(-7))}</article>
      <article class="card chart-card"><div class="section-title"><h3>Department headcount</h3></div>${donut(reports.departmentHeadcount || {})}</article>
      <article class="card chart-card"><div class="section-title"><h3>Payroll spend</h3></div>${Object.entries(reports.payrollByMonth || {}).slice(-6).map(([m, v]) => `<div class="bar-row"><span>${m}</span><div class="bar-track"><span class="bar-fill" style="width:${Math.min(100, Math.max(0, Math.round((Number(v) / maxPayrollMonth) * 100)))}%"></span></div><b>${money(v)}</b></div>`).join("") || emptyState("No payroll data yet")}</article>
    </section>
    ${milestones.length ? `<section class="card pad" style="margin-top:16px"><div class="section-title"><h3>Milestones this week</h3><span>${icon("gift")}</span></div>${milestones.map((m) => `<div class="timeline-item"><div class="row-main"><div class="avatar">${initials(m.name)}</div><div><b>${esc(m.name)}</b><p class="muted">${esc(m.type)} - ${esc(m.dept)}</p></div></div></div>`).join("")}</section>` : ""}`);
  $("#add-employee").onclick = () => employeeModal();
  $("#gen-payroll").onclick = async (e) => {
    e.preventDefault();
    confirmAction(`Generate payroll for ${monthKey()}?`, async () => {
      await api("/hr-ally/payroll/generate", { method: "POST", body: JSON.stringify({ month: monthKey() }) });
      toast("Payroll generated", "success");
    });
  };
  state.dashboardInterval = setInterval(async () => {
    if (!location.pathname.endsWith("admin-dashboard.html")) return;
    try { await api("/hr-ally/herally/summary"); } catch (_) {}
  }, 30000);
};
const quickAction = (title, desc, i, href, id = "") => `<a class="card quick-action hover-lift" href="${href}" ${id ? `id="${id}"` : ""}><span class="icon-box">${icon(i)}</span><div><h3>${title}</h3><p class="muted">${desc}</p></div></a>`;

pages.employees = async () => {
  shell("Employees", pageMeta.employees[2], `<button class="btn" id="add-employee">${icon("user-plus")}Add Employee</button>`);
  state.employees = await api("/hr-ally/employees");
  renderEmployees();
  $("#add-employee").onclick = () => employeeModal();
};
const renderEmployees = () => {
  const rows = state.employees;
  const departments = [...new Set(rows.map((e) => e.department))];
  const active = rows.filter((e) => e.status === "Active").length;
  setRoot(`
    <section class="grid grid-4 stagger">
      ${kpi("Total", rows.length, "users", "", "", false, 0)}
      ${kpi("Active", active, "user-check", "teal", "", false, 1)}
      ${kpi("On Leave", rows.filter((e) => e.status === "On Leave").length, "calendar-x", "pink", "", false, 2)}
      ${kpi("Avg Salary", money(rows.reduce((s, e) => s + e.salary, 0) / (rows.length || 1)), "wallet", "amber", "", false, 3)}
    </section>
    <div class="toolbar">
      <div class="filters">
        <div class="field has-icon" style="width:min(340px,100%)"><span class="prefix">${icon("search")}</span><input id="emp-q" placeholder=" "><label>Search employees</label></div>
        ${["All", "Active", "On Leave", "Inactive"].map((f) => `<button class="chip ${state.employeeFilter === f ? "active" : ""}" data-status="${f}">${f}</button>`).join("")}
        <select id="dept-filter" class="select" style="width:auto"><option value="">All departments</option>${departments.map((d) => `<option>${esc(d)}</option>`).join("")}</select>
      </div>
      <div class="filters">
        <button class="btn secondary" id="view-toggle">${icon(state.employeeView === "grid" ? "table" : "layout-grid")} ${state.employeeView === "grid" ? "Table" : "Grid"}</button>
        <button class="btn secondary" id="export-employees">${icon("download")}Export</button>
      </div>
    </div>
    <div id="employee-list"></div>
    <div class="bulk-bar" id="bulk-bar"><b><span id="bulk-count">0</span> selected</b><button class="btn danger" id="bulk-deactivate">${icon("user-x")}Deactivate Selected</button><button class="btn secondary" id="bulk-export">${icon("download")}Export Selected</button></div>`);
  const apply = () => {
    const q = ($("#emp-q").value || "").toLowerCase();
    const dept = $("#dept-filter").value;
    const filtered = rows.filter((e) =>
      (state.employeeFilter === "All" || e.status === state.employeeFilter) &&
      (!dept || e.department === dept) &&
      (!q || [e.name, e.empid, e.email, e.designation, e.department].some((v) => String(v).toLowerCase().includes(q)))
    );
    $("#employee-list").innerHTML = state.employeeView === "grid" ? employeeGrid(filtered) : employeeTable(filtered);
    bindEmployeeActions(filtered);
    refreshIcons();
  };
  $$(".chip").forEach((b) => b.onclick = () => { state.employeeFilter = b.dataset.status; renderEmployees(); });
  $("#emp-q").oninput = apply;
  $("#dept-filter").onchange = apply;
  $("#view-toggle").onclick = () => { state.employeeView = state.employeeView === "grid" ? "table" : "grid"; localStorage.setItem("employeeView", state.employeeView); renderEmployees(); };
  $("#export-employees").onclick = () => csv("employees.csv", rows);
  $("#bulk-export").onclick = () => csv("selected-employees.csv", rows.filter((e) => state.selectedEmployeeIds.has(e.id)));
  $("#bulk-deactivate").onclick = () => confirmAction("Deactivate selected employees?", async () => {
      await Promise.all([...state.selectedEmployeeIds].map((id) => api(`/hr-ally/employees/${id}`, { method: "DELETE" })));
      state.selectedEmployeeIds.clear();
      toast("Selected employees deactivated", "success");
      pages.employees();
    });
  apply();
};
const employeeGrid = (rows) => rows.length ? `<section class="employee-grid stagger">${rows.map((e, i) => `<article class="card employee-card hover-lift" style="--i:${i}" data-id="${e.id}">
  <div class="avatar">${initials(e.name)}</div><h3>${esc(e.name)}</h3><p class="muted">${esc(e.designation)}</p><p>${esc(e.department)} dept</p><div style="display:flex;justify-content:space-between;align-items:center;gap:8px">${badge(e.status)}<b>${esc(e.empid)}</b></div><p><b>${money(e.salary)}</b><span class="muted"> / mo</span></p>
  <div class="employee-card-actions"><button class="btn secondary edit-emp" data-id="${e.id}">${icon("pencil")}Edit</button><button class="btn secondary detail-emp" data-id="${e.id}">${icon("panel-right-open")}Details</button><button class="btn danger icon del-emp" data-id="${e.id}" aria-label="Deactivate">${icon("user-x")}</button></div>
</article>`).join("")}</section>` : emptyState("No employees match your filters", `<button class="btn" onclick="employeeModal()">${icon("user-plus")}Add Employee</button>`);
const employeeTable = (rows) => table({
  rows,
  selectable: true,
  rowClick: true,
  columns: [
    { label: "Employee", key: "name", render: (e) => `<div class="row-main"><div class="avatar">${initials(e.name)}</div><div><b>${esc(e.name)}</b><span>${esc(e.empid)} - ${esc(e.email)}</span></div></div>` },
    { label: "Department", key: "department", render: (e) => esc(e.department) },
    { label: "Designation", key: "designation", render: (e) => esc(e.designation) },
    { label: "Salary", key: "salary", render: (e) => money(e.salary) },
    { label: "Status", key: "status", render: (e) => badge(e.status) },
    { label: "Actions", render: (e) => `<button class="btn secondary icon detail-emp" data-id="${e.id}" aria-label="Open detail">${icon("panel-right-open")}</button><button class="btn secondary icon edit-emp" data-id="${e.id}" aria-label="Edit">${icon("pencil")}</button>` }
  ]
});
const bindEmployeeActions = (rows) => {
  $$(".edit-emp").forEach((b) => b.onclick = () => employeeModal(state.employees.find((e) => e.id === b.dataset.id)));
  $$(".detail-emp").forEach((b) => b.onclick = () => employeeDrawer(state.employees.find((e) => e.id === b.dataset.id)));
  $$(".del-emp").forEach((b) => b.onclick = () => confirmAction("Deactivate this employee?", async () => {
    await api(`/hr-ally/employees/${b.dataset.id}`, { method: "DELETE" });
    toast("Employee deactivated", "success");
    pages.employees();
  }));
  $$("#employee-list tbody tr").forEach((row) => row.onclick = (event) => {
    if (event.target.closest("button,input,a")) return;
    const emp = state.employees.find((item) => item.id === row.dataset.rowId);
    if (emp) employeeDrawer(emp);
  });
  $$(".row-select").forEach((box) => box.onchange = () => {
    if (box.checked) state.selectedEmployeeIds.add(box.dataset.id); else state.selectedEmployeeIds.delete(box.dataset.id);
    $("#bulk-count").textContent = state.selectedEmployeeIds.size;
    $("#bulk-bar").classList.toggle("show", state.selectedEmployeeIds.size > 0);
  });
  $(".all-select")?.addEventListener("change", (e) => { rows.forEach((row) => e.target.checked ? state.selectedEmployeeIds.add(row.id) : state.selectedEmployeeIds.delete(row.id)); renderEmployees(); });
};
const employeeDrawer = async (emp) => {
  const [att, payroll, timeline] = await Promise.all([api(`/hr-ally/attendance?empId=${emp.id}`), api(`/hr-ally/payroll?empId=${emp.id}`), safeApi(`/hr-ally/employees/${emp.id}/timeline`, [])]);
  const present = att.filter((r) => ["Present", "Late"].includes(r.status)).length;
  drawer(`<div class="section-title"><h2>${esc(emp.name)}</h2><button class="btn secondary icon" onclick="document.getElementById('drawer-backdrop').classList.remove('show')">${icon("x")}</button></div>
    <div class="row-main" style="margin:18px 0"><div class="avatar" style="width:72px;height:72px;border-radius:24px">${initials(emp.name)}</div><div><h3>${esc(emp.designation)}</h3><p class="muted">${esc(emp.department)} - ${esc(emp.email)}</p>${badge(emp.status)}</div></div>
    <section class="grid grid-2">${kpi("Attendance", `${att.length ? Math.round((present / att.length) * 100) : 0}%`, "activity", "teal")}${kpi("Latest Net Pay", money(payroll.at(-1)?.netPay || 0), "wallet", "amber")}</section>
    <article class="card pad" style="margin-top:16px"><h3>Profile</h3><p><b>Employee ID:</b> ${esc(emp.empid)}</p><p><b>Phone:</b> ${esc(emp.phone)}</p><p><b>Joined:</b> ${esc(emp.joinDate)}</p><p><b>Manager:</b> ${esc(emp.managerId || "Unassigned")}</p></article>
    <article class="card pad" style="margin-top:16px"><div class="section-title"><h3>Employee History</h3><button class="btn secondary" id="add-timeline">${icon("plus")}Add Event</button></div><div class="timeline">${timeline.map((item) => `<div class="timeline-item"><b>${esc(item.title)}</b><p class="muted">${esc(item.eventType)} - ${esc(item.details)}</p><span class="tiny">${esc(item.eventDate)}</span></div>`).join("") || `<div class="milestone-empty">No history events yet.</div>`}</div></article>
    <article class="card pad" style="margin-top:16px"><h3>Recent attendance</h3>${table({ rows: att.slice(-5), columns: [{ label: "Date", render: (r) => r.date }, { label: "Clock In", render: (r) => r.clockIn || "-" }, { label: "Status", render: (r) => badge(r.status) }] })}</article>`);
  $("#add-timeline") && ($("#add-timeline").onclick = () => modal({ title: "Add history event", fields: [
    { name: "eventType", label: "Type", type: "select", options: ["Promotion", "Department Changes", "Salary Revisions", "Leaves", "Performance Reviews", "Assets Assigned", "Employee History"] },
    { name: "title", label: "Title", required: true },
    { name: "eventDate", label: "Event date", type: "date" },
    { name: "details", label: "Details", type: "textarea", full: true }
  ], values: { eventDate: today() }, submit: (body) => api(`/hr-ally/employees/${emp.id}/timeline`, { method: "POST", body: JSON.stringify(body) }) }));
};

pages.attendance = async () => {
  shell("Attendance", pageMeta.attendance[2], "");
  const me = currentUser();
  const [records, employees] = await Promise.all([api("/hr-ally/attendance"), api("/hr-ally/employees")]);
  const rows = me.role === "employee" ? records.filter((r) => r.empId === me.id) : records;
  const todayRow = rows.find((r) => r.date === today() && r.empId === me.id);
  const present = rows.filter((r) => ["Present", "Late"].includes(r.status)).length;
  setRoot(`
    <section class="card welcome-hero">
      <div class="section-title"><div><h3 id="live-time" style="font-size:42px;letter-spacing:-.05em"></h3><p class="muted">${todayRow?.clockIn ? `Clocked in at ${todayRow.clockIn}` : "Not clocked in yet"}</p></div><button class="btn ${todayRow?.clockIn && !todayRow?.clockOut ? "secondary" : ""}" id="clock-action">${icon(todayRow?.clockIn && !todayRow?.clockOut ? "log-out" : "log-in")} ${todayRow?.clockIn && !todayRow?.clockOut ? "CLOCK OUT" : "CLOCK IN"}</button></div>
    </section>
    <section class="grid grid-3" style="margin-top:16px">${kpi("Records", rows.length, "calendar")}${kpi("Attendance Rate", `${rows.length ? Math.round((present / rows.length) * 100) : 0}%`, "activity", "teal")}${kpi("Late Marks", rows.filter((r) => r.status === "Late").length, "timer", "amber")}</section>
    <div class="toolbar"><div class="filters"><button class="chip active" data-tab="daily">Daily View</button><button class="chip" data-tab="heatmap">Monthly Heatmap</button><button class="chip" data-tab="summary">Summary</button></div><button class="btn secondary" id="export-att">${icon("download")}Export</button></div>
    <div id="attendance-panel"></div>`);
  const tick = () => { $("#live-time").textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }); };
  tick();
  state.clockInterval = setInterval(tick, 1000);
  $("#clock-action").onclick = async () => {
    const button = $("#clock-action");
    try {
      await withButtonLoading(button, async () => {
        await api(todayRow?.clockIn && !todayRow?.clockOut ? "/hr-ally/attendance/clockout" : "/hr-ally/attendance/clockin", { method: "POST", body: JSON.stringify({ empId: me.id }) });
        toast("Attendance updated", "success");
        route();
      });
    } catch (err) {
      toast(err.message, "error");
    }
  };
  $("#export-att").onclick = () => csv("attendance.csv", rows);
  const renderTab = (tab) => {
    if (tab === "heatmap") {
      const heatRows = me.role === "employee" ? rows.slice(-30) : Object.entries(records.reduce((acc, r) => {
        acc[r.date] ||= { date: r.date, total: 0, present: 0, late: 0 };
        acc[r.date].total += 1;
        if (["Present", "Late"].includes(r.status)) acc[r.date].present += 1;
        if (r.status === "Late") acc[r.date].late += 1;
        return acc;
      }, {})).map(([, value]) => ({ ...value, pct: value.total ? Math.round((value.present / value.total) * 100) : 0 })).sort((a, b) => a.date.localeCompare(b.date)).slice(-30);
      $("#attendance-panel").innerHTML = `<article class="card pad"><div class="section-title"><h3>30-day heatmap</h3><span class="tiny">${me.role === "employee" ? "Hover cells for status" : "Team daily attendance"}</span></div><div class="heatmap">${heatRows.map((r) => {
        const tone = me.role === "employee" ? (r.status === "Present" ? "high" : r.status === "Late" ? "mid" : r.status === "Half Day" ? "low" : "") : (r.pct >= 80 ? "high" : r.pct >= 50 ? "mid" : r.pct > 0 ? "low" : "");
        const label = me.role === "employee" ? `${r.date} - ${r.status} - ${r.hours}h` : `${r.date} - ${r.pct}% present (${r.present}/${r.total})`;
        return `<div class="heat ${tone}" title="${esc(label)}"></div>`;
      }).join("")}</div></article>`;
    } else if (tab === "summary") {
      const departments = ["All", ...new Set(employees.map((e) => e.department))];
      const renderSummary = (department = "All") => {
      const byEmp = employees.filter((e) => department === "All" || e.department === department).map((e) => {
        const mine = records.filter((r) => r.empId === e.id);
        const ok = mine.filter((r) => ["Present", "Late"].includes(r.status)).length;
        return { name: e.name, pct: mine.length ? Math.round((ok / mine.length) * 100) : 0 };
      });
      $("#attendance-panel").innerHTML = `<article class="card pad"><div class="filters" style="margin-bottom:14px">${departments.map((d) => `<button class="chip summary-dept ${d === department ? "active" : ""}" data-dept="${esc(d)}">${esc(d)}</button>`).join("")}</div>${byEmp.map((r) => `<div class="bar-row"><span>${esc(r.name)}</span><div class="bar-track"><span class="bar-fill" style="width:${r.pct}%"></span></div><b>${r.pct}%</b></div>`).join("")}</article>`;
      $$(".summary-dept").forEach((button) => button.onclick = () => renderSummary(button.dataset.dept));
      refreshIcons();
      };
      renderSummary();
    } else {
      const todayRows = records.filter((r) => r.date === today());
      $("#attendance-panel").innerHTML = table({ rows: me.role === "employee" ? rows.slice(-15) : todayRows, columns: [
        { label: "Employee", render: (r) => esc(r.name) }, { label: "Date", render: (r) => r.date }, { label: "Clock In", render: (r) => r.clockIn || "-" }, { label: "Clock Out", render: (r) => r.clockOut || "-" }, { label: "Hours", render: (r) => r.hours }, { label: "Status", render: (r) => badge(r.status) },
        ...(me.role === "employee" ? [] : [{ label: "Correct", render: (r) => `<button class="btn secondary icon edit-att" data-id="${r.id}" aria-label="Correct attendance">${icon("pencil")}</button>` }])
      ] });
      $$(".edit-att").forEach((button) => button.onclick = () => attendanceCorrectionModal(records.find((r) => r.id === button.dataset.id)));
    }
    refreshIcons();
  };
  $$(".chip").forEach((b) => b.onclick = () => { $$(".chip").forEach((c) => c.classList.remove("active")); b.classList.add("active"); renderTab(b.dataset.tab); });
  renderTab("daily");
};
const attendanceCorrectionModal = (record) => modal({
  title: "Correct attendance",
  fields: [
    { name: "clockIn", label: "Clock in", type: "time" },
    { name: "clockOut", label: "Clock out", type: "time" },
    { name: "status", label: "Status", type: "select", options: ["Present", "Absent", "Late", "Half Day"] }
  ],
  values: record,
  submit: (body) => api(`/hr-ally/attendance/${record.id}`, { method: "PUT", body: JSON.stringify(body) })
});

pages.payroll = async () => {
  shell("Payroll", pageMeta.payroll[2], currentUser().role === "employee" ? "" : `<button class="btn" id="generate-payroll">${icon("badge-indian-rupee")}Generate Payroll</button>`);
  const me = currentUser();
  const rows = (await api("/hr-ally/payroll")).filter((p) => me.role === "employee" ? p.empId === me.id : true);
  const total = rows.reduce((s, r) => s + r.netPay, 0);
  const months = [...new Set(rows.map((r) => r.month))].sort();
  if (!months.length) {
    setRoot(`<article class="card pad">${emptyState("No payroll generated yet", me.role === "employee" ? "" : `<button class="btn" id="empty-generate">${icon("wallet")}Generate Payroll</button>`)}</article>`);
    $("#empty-generate") && ($("#empty-generate").onclick = () => {
      confirmAction(`Generate payroll for ${monthKey()}?`, async () => {
        await api("/hr-ally/payroll/generate", { method: "POST", body: JSON.stringify({ month: monthKey() }) });
        toast("Payroll generated", "success");
        route();
      });
    });
    return;
  }
  setRoot(`
    <section class="grid grid-3">${kpi("Total Spend", money(total), "wallet")}${kpi("Paid", rows.filter((r) => r.status === "Paid").length, "check-circle-2", "teal")}${kpi("Pending", rows.filter((r) => r.status !== "Paid").length, "hourglass", "amber")}</section>
    <section class="grid grid-2" style="margin-top:16px"><article class="card pad"><h3>Payroll breakdown</h3>${donut({ Basic: rows.reduce((s, r) => s + r.basic, 0), HRA: rows.reduce((s, r) => s + r.hra, 0), Deductions: rows.reduce((s, r) => s + r.pfDeduction + r.taxDeduction, 0) })}</article><article class="card pad"><h3>Month selector</h3><div class="filters" id="month-pills">${months.map((m, i) => `<button class="chip ${i === months.length - 1 ? "active" : ""}" data-month="${m}">${m}</button>`).join("")}</div></article></section>
    <div id="payroll-table" style="margin-top:16px"></div>`);
  const render = (month = months[months.length - 1] || "") => {
    const filtered = rows.filter((r) => !month || r.month === month);
    $("#payroll-table").innerHTML = table({ rows: filtered, columns: [
      { label: "Employee", render: (r) => esc(r.name) }, { label: "Month", render: (r) => r.month }, { label: "Gross", render: (r) => money(r.basic + r.hra + r.travel) }, { label: "Deductions", render: (r) => money(r.pfDeduction + r.taxDeduction) }, { label: "Net", render: (r) => money(r.netPay) }, { label: "Status", render: (r) => badge(r.status) }, { label: "Payslip", render: (r) => `<button class="btn secondary view-slip" data-id="${r.id}">${icon("receipt-text")}View</button>` },
      ...(me.role === "employee" ? [] : [{ label: "Payment", render: (r) => r.status === "Paid" ? `<button class="btn secondary paid-pill" disabled>${icon("check")}Paid</button>` : `<button class="btn paid-pill mark-paid" data-id="${r.id}">${icon("check")}Mark Paid</button>` }])
    ] });
    $$(".view-slip").forEach((b) => b.onclick = () => payslipModal(rows.find((r) => r.id === b.dataset.id)));
    $$(".mark-paid").forEach((b) => b.onclick = async () => {
      b.disabled = true;
      b.classList.add("loading");
      try {
        await api(`/hr-ally/payroll/${b.dataset.id}/status`, { method: "PUT", body: JSON.stringify({ status: "Paid" }) });
        toast("Payroll marked as paid", "success");
        route();
      } catch (err) {
        toast(err.message, "error");
        b.disabled = false;
        b.classList.remove("loading");
      }
    });
    refreshIcons();
  };
  $$("#month-pills .chip").forEach((b) => b.onclick = () => { $$("#month-pills .chip").forEach((c) => c.classList.remove("active")); b.classList.add("active"); render(b.dataset.month); });
  $("#generate-payroll") && ($("#generate-payroll").onclick = async () => {
    confirmAction(`Generate payroll for ${monthKey()}?`, async () => {
      await api("/hr-ally/payroll/generate", { method: "POST", body: JSON.stringify({ month: monthKey() }) });
      toast("Payroll generated", "success");
      route();
    });
  });
  render();
};
const showStaticModal = (title, body) => {
  const backdrop = $("#modal-backdrop");
  backdrop.innerHTML = `<section class="modal" role="dialog" aria-modal="true"><header><div class="modal-title"><h3>${esc(title)}</h3><button class="btn secondary icon modal-close">${icon("x")}</button></div></header><div class="modal-body">${body}</div></section>`;
  backdrop.classList.add("show");
  backdrop.onclick = (e) => { if (e.target === backdrop) closeModal(); };
  $(".modal-close").onclick = closeModal;
  refreshIcons();
};
const payslipBody = (r) => `<div class="card pad"><div class="section-title"><div><h2>PAYSLIP</h2><p class="muted">HR Ally</p></div><div class="brand-mark">${icon("sparkles")}</div></div><p><b>Employee:</b> ${esc(r.name)} ${esc(r.empId)}</p><p><b>Month:</b> ${esc(r.month)}</p><div class="grid grid-2" style="margin-top:18px"><div><h3>Earnings</h3><p>Basic: ${money(r.basic)}</p><p>HRA: ${money(r.hra)}</p><p>Travel: ${money(r.travel)}</p><h3>Gross: ${money(r.basic + r.hra + r.travel)}</h3></div><div><h3>Deductions</h3><p>PF: ${money(r.pfDeduction)}</p><p>Tax: ${money(r.taxDeduction)}</p><h3>Net: ${money(r.netPay)}</h3></div></div><div class="toolbar" style="justify-content:flex-end"><a class="btn secondary" href="/hr-ally/payroll/${r.id}/pdf">${icon("download")}Download PDF</a><a class="btn secondary" href="/hr-ally/payroll/${r.id}/slip" target="_blank">${icon("printer")}Print PDF</a></div></div>`;
const payslipModal = (r) => showStaticModal("Payslip preview", payslipBody(r));

pages.recruitment = async () => {
  shell("Recruitment", pageMeta.recruitment[2], `<button class="btn" id="new-job">${icon("briefcase")}New Job</button><button class="btn secondary" id="new-applicant">${icon("user-plus")}Add Applicant</button>`);
  const [jobs, apps] = await Promise.all([api("/hr-ally/jobs"), api("/hr-ally/applicants")]);
  const stages = ["Applied", "Screening", "Interview", "Selected", "Rejected", "Hired"];
  const jobFields = [{ name: "title", label: "Title", required: true }, { name: "department", label: "Department", required: true }, { name: "type", label: "Type", type: "select", options: ["Full-time", "Part-time", "Contract", "Internship"] }, { name: "location", label: "Location" }, { name: "deadline", label: "Deadline", type: "date" }, { name: "status", label: "Status", type: "select", options: ["Open", "Closed"] }, { name: "description", label: "Description", type: "textarea", full: true }];
  const selected = jobs.find((job) => job.id === state.selectedJob);
  const visibleApps = apps.filter((app) => !state.selectedJob || app.jobId === state.selectedJob);
  setRoot(`<section class="grid grid-3">${kpi("Open Jobs", jobs.filter((j) => j.status === "Open").length, "briefcase")}${kpi("Applicants", apps.length, "users", "teal")}${kpi("Interviews", apps.filter((a) => a.status === "Interview").length, "calendar-clock", "amber")}</section>
    <section class="job-grid" style="margin-top:16px">${jobs.map((j) => `<article class="card pad job-card hover-lift ${state.selectedJob === j.id ? "selected" : ""}" data-job="${j.id}"><div class="section-title"><h3>${esc(j.title)}</h3><div class="job-menu"><button class="btn secondary icon edit-job" data-id="${j.id}" aria-label="Edit job">${icon("pencil")}</button><button class="btn secondary icon close-job" data-id="${j.id}" aria-label="Close job">${icon("circle-slash")}</button></div></div><p class="muted">${esc(j.department)} - ${esc(j.type)} - ${esc(j.location)}</p><p>Deadline ${esc(j.deadline)}</p><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><b>${apps.filter((a) => a.jobId === j.id).length} applicants</b>${badge(j.status)}</div></article>`).join("") || emptyState("No job postings available")}</section>
    ${selected ? `<p class="tiny" style="margin:16px 4px 0">Showing ${visibleApps.length} applicants for ${esc(selected.title)}</p>` : ""}
    <section class="kanban" style="margin-top:16px">${visibleApps.length ? stages.map((stage) => kanbanColumn(stage, apps.filter((a) => (!state.selectedJob || a.jobId === state.selectedJob) && a.status === stage), jobs)).join("") : emptyState("No applicants available")}</section>`);
  $$(".job-card").forEach((card) => card.onclick = (event) => { if (event.target.closest("button")) return; state.selectedJob = state.selectedJob === card.dataset.job ? "" : card.dataset.job; pages.recruitment(); });
  const appFields = [{ name: "jobId", label: "Job", type: "select", options: jobs.map((j) => ({ value: j.id, label: j.title })), required: true }, { name: "name", label: "Name", required: true }, { name: "email", label: "Email", type: "email", required: true }, { name: "phone", label: "Phone" }, { name: "status", label: "Status", type: "select", options: stages }, { name: "interviewDate", label: "Interview", type: "datetime-local" }, { name: "mode", label: "Mode", type: "select", options: ["", "Video", "In-person", "Phone"] }, { name: "notes", label: "Notes", type: "textarea", full: true }];
  $("#new-job").onclick = () => modal({ title: "Create job", fields: jobFields, values: { status: "Open" }, submit: (body) => api("/hr-ally/jobs", { method: "POST", body: JSON.stringify({ ...body, postedDate: today() }) }) });
  $("#new-applicant").onclick = () => modal({ title: "Add applicant", fields: appFields, values: { status: "Applied" }, submit: (body) => api("/hr-ally/applicants", { method: "POST", body: JSON.stringify({ ...body, appliedOn: today() }) }) });
  $$(".edit-job").forEach((button) => button.onclick = (event) => {
    event.stopPropagation();
    const job = jobs.find((item) => item.id === button.dataset.id);
    modal({ title: "Edit job", fields: jobFields, values: job, submit: (body) => api(`/hr-ally/jobs/${job.id}`, { method: "PUT", body: JSON.stringify(body) }) });
  });
  $$(".close-job").forEach((button) => button.onclick = (event) => {
    event.stopPropagation();
    confirmAction("Close this job posting?", async () => {
    await api(`/hr-ally/jobs/${button.dataset.id}`, { method: "PUT", body: JSON.stringify({ status: "Closed" }) });
    toast("Job closed", "success");
    pages.recruitment();
  });
  });
  bindKanban(apps);
};
const kanbanColumn = (stage, rows, jobs) => `<div class="kanban-col ${stage === "Rejected" ? "rejected" : ""}" data-stage="${stage}"><div class="kanban-head"><b>${stage}</b><span class="badge neutral">${rows.length}</span></div>${rows.map((a) => `<article class="kanban-card" draggable="true" data-id="${a.id}"><div class="row-main"><div class="avatar">${initials(a.name)}</div><div><b>${esc(a.name)}</b><span>${esc(jobs.find((j) => j.id === a.jobId)?.title || a.jobId)}</span></div></div><p class="tiny">Applied ${esc(a.appliedOn || "")}</p>${a.interviewDate ? `<p>${icon("calendar-clock")} ${esc(a.interviewDate)}</p>` : ""}${badge(a.status)}</article>`).join("")}</div>`;
const bindKanban = (apps) => {
  $$(".kanban-card").forEach((card) => {
    card.ondragstart = (e) => { card.classList.add("dragging"); e.dataTransfer.setData("id", card.dataset.id); };
    card.ondragend = () => card.classList.remove("dragging");
  });
  $$(".kanban-col").forEach((col) => {
    col.ondragover = (e) => { e.preventDefault(); col.classList.add("drag-over"); };
    col.ondragleave = () => col.classList.remove("drag-over");
    col.ondrop = async (e) => {
      e.preventDefault();
      col.classList.remove("drag-over");
      try {
        await api(`/hr-ally/applicants/${e.dataTransfer.getData("id")}`, { method: "PUT", body: JSON.stringify({ status: col.dataset.stage }) });
        toast("Candidate moved", "success");
        pages.recruitment();
      } catch (err) {
        toast(err.message, "error");
      }
    };
  });
};

pages.performance = async () => {
  shell("Performance", pageMeta.performance[2], currentUser().role === "employee" ? "" : `<button class="btn" id="new-review">${icon("star")}Create Review</button>`);
  const me = currentUser();
  const [reviews, employees] = await Promise.all([api("/hr-ally/performance"), api("/hr-ally/employees")]);
  const visible = me.role === "employee" ? reviews.filter((r) => r.empId === me.id) : reviews;
  const top = [...reviews].sort((a, b) => b.overall - a.overall).slice(0, 5);
  setRoot(`<section class="grid grid-3">${kpi("Reviews", visible.length, "star")}${kpi("Average", visible.length ? (visible.reduce((s, r) => s + Number(r.overall || 0), 0) / visible.length).toFixed(1) : "0.0", "activity", "teal")}${kpi("Pending", visible.filter((r) => r.status === "Pending").length, "hourglass", "amber")}</section>
    <section class="grid grid-2" style="margin-top:16px"><article class="card pad"><h3>Leaderboard</h3>${top.length ? top.map((r, i) => `<div class="bar-row"><span><b>#${i + 1}</b> ${esc(r.name)}</span><div class="bar-track"><span class="bar-fill" style="width:${Number(r.overall || 0) * 20}%"></span></div><b>${esc(r.overall)}</b></div>`).join("") : emptyState("Not enough data to generate reports")}</article><article class="card pad"><h3>Reviews</h3><div class="grid">${visible.length ? visible.map(reviewCard).join("") : emptyState("No performance reviews available")}</div></article></section>`);
  $("#new-review") && ($("#new-review").onclick = () => reviewModal(employees));
};
const reviewCard = (r) => `<article class="card pad hover-lift"><div class="section-title"><div><h3>${esc(r.name)}</h3><span class="tiny">${esc(r.cycle)}</span></div>${badge(r.status)}</div><div class="stars">${"★".repeat(Math.round(r.overall))}${"☆".repeat(5 - Math.round(r.overall))}</div><div class="mini-bars">${Object.entries(r.ratings || {}).map(([k, v]) => `<div class="mini-bar"><span>${esc(k)}</span><div class="bar-track"><span class="bar-fill" style="width:${Number(v) * 20}%"></span></div><b>${v}</b></div>`).join("")}</div><blockquote class="muted">"${esc(r.feedback || "No feedback yet.")}"</blockquote></article>`;
const reviewModal = (employees) => {
  showStaticModal("Create review", `<form id="review-form" class="grid"><div class="form-grid"><div class="field"><input name="cycle" placeholder=" " required><label>Cycle</label><small class="error-msg"></small></div><div class="field"><select name="empId" required>${employees.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join("")}</select><label>Employee</label><small class="error-msg"></small></div></div>${["communication", "technical", "teamwork", "initiative", "delivery"].map((m) => `<div><b>${m}</b><div class="stars rating" data-name="${m}">${[1,2,3,4,5].map((n) => `<button type="button" class="btn secondary icon ${n <= 4 ? "active" : ""}" data-value="${n}">★</button>`).join("")}<input type="hidden" name="${m}" value="4"></div></div>`).join("")}<div class="field"><textarea name="feedback" placeholder=" "></textarea><label>Feedback</label><small class="error-msg"></small></div><button class="btn" type="submit">${icon("save")}Save review</button></form>`);
  $$(".rating button").forEach((btn) => btn.onclick = () => {
    const wrap = btn.closest(".rating");
    $("input", wrap).value = btn.dataset.value;
    $$("button", wrap).forEach((b) => b.classList.toggle("active", Number(b.dataset.value) <= Number(btn.dataset.value)));
  });
  $$(".rating button").forEach((btn) => {
    btn.onmouseenter = () => {
      const wrap = btn.closest(".rating");
      $$("button", wrap).forEach((b) => b.classList.toggle("preview", Number(b.dataset.value) <= Number(btn.dataset.value)));
    };
    btn.onmouseleave = () => $$("button", btn.closest(".rating")).forEach((b) => b.classList.remove("preview"));
  });
  $("#review-form").onsubmit = async (event) => {
    event.preventDefault();
    const button = $("#review-form button[type='submit']");
    const body = Object.fromEntries(new FormData(event.currentTarget).entries());
    const emp = employees.find((item) => item.id === body.empId);
    try {
      await withButtonLoading(button, () => api("/hr-ally/performance", {
        method: "POST",
        body: JSON.stringify({
          cycle: body.cycle,
          empId: body.empId,
          name: emp?.name || body.empId,
          managerId: currentUser().id,
          ratings: {
            communication: body.communication,
            technical: body.technical,
            teamwork: body.teamwork,
            initiative: body.initiative,
            delivery: body.delivery
          },
          feedback: body.feedback
        })
      }));
      closeModal();
      toast("Review created", "success");
      route();
    } catch (err) {
      toast(err.message, "error");
    }
  };
};

pages.departments = async () => {
  shell("Departments", pageMeta.departments[2], `<button class="btn" id="add-dept">${icon("building-2")}Add Department</button>`);
  const [deps, employees] = await Promise.all([api("/hr-ally/departments"), api("/hr-ally/employees")]);
  const utilizationCards = deps.map((dept) => {
    const activeEmployees = employees.filter((emp) => emp.department === dept.name && emp.status !== "Inactive");
    const annualSalarySpend = activeEmployees.reduce((sum, emp) => sum + Number(emp.salary || 0), 0) * 12;
    const pct = dept.budget > 0 ? Math.min(Math.round((annualSalarySpend / dept.budget) * 100), 100) : 0;
    const tone = pct >= 100 ? "danger" : pct >= 80 ? "warning" : "success";
    return `<article class="card pad hover-lift">
      <div class="section-title"><div><h3>${esc(dept.name)}</h3><p class="muted">Head: ${esc(dept.head || "Unassigned")}</p></div><span class="badge ${tone}">${pct}% utilized</span></div>
      <div class="bar-track" style="height:10px;margin-top:10px"><span class="bar-fill ${tone}" style="width:${pct}%"></span></div>
      <p class="tiny" style="margin-top:8px">Salary spend: ${money(annualSalarySpend)}/yr of ${money(dept.budget)} budget</p>
    </article>`;
  }).join("");
  setRoot(`<section class="grid grid-3">${kpi("Departments", deps.length, "building-2")}${kpi("Headcount", employees.length, "users", "teal")}${kpi("Avg Salary", money(employees.reduce((s,e)=>s+e.salary,0)/(employees.length||1)), "wallet", "amber")}</section>
    <section class="grid grid-3" style="margin-top:16px">${utilizationCards}</section>
    ${organizationChart(employees)}
    <section style="margin-top:16px">${table({ rows: deps, columns: [{ label: "Department", render: (d) => esc(d.name) }, { label: "Head", render: (d) => esc(d.head) }, { label: "Headcount", render: (d) => employees.filter((e) => e.department === d.name).length }, { label: "Budget", render: (d) => money(d.budget) }, { label: "Action", render: (d) => `<button class="btn secondary dept-open" data-dept="${esc(d.name)}">${icon("panel-right-open")}View</button>` }] })}</section>`);
  $$(".dept-node,.dept-open").forEach((b) => b.onclick = () => departmentDrawer(b.dataset.dept, employees));
  $("#add-dept").onclick = () => modal({ title: "Add department", fields: [{ name: "name", label: "Name", required: true }, { name: "head", label: "Head" }, { name: "budget", label: "Budget", type: "number" }, { name: "description", label: "Description", type: "textarea", full: true }], submit: (body) => api("/hr-ally/departments", { method: "POST", body: JSON.stringify(body) }) });
};
const departmentDrawer = (dept, employees) => drawer(`<div class="section-title"><h2>${esc(dept)}</h2><button class="btn secondary icon" onclick="document.getElementById('drawer-backdrop').classList.remove('show')">${icon("x")}</button></div><div class="grid">${employees.filter((e) => e.department === dept).map((e) => `<article class="card pad row-main"><div class="avatar">${initials(e.name)}</div><div><b>${esc(e.name)}</b><p class="muted">${esc(e.designation)}</p>${badge(e.status)}</div></article>`).join("")}</div>`);

const organizationChart = (employees = []) => {
  const active = employees.filter((emp) => emp.status !== "Inactive");
  const byId = new Map();
  active.forEach((emp) => {
    byId.set(emp.id, emp);
    byId.set(emp.empid, emp);
  });
  const children = new Map();
  active.forEach((emp) => {
    const manager = emp.managerId && byId.get(emp.managerId);
    if (manager) {
      const list = children.get(manager.id) || [];
      list.push(emp);
      children.set(manager.id, list);
    }
  });
  const roots = active.filter((emp) => !emp.managerId || !byId.get(emp.managerId));
  const roleLabel = (emp, depth) => {
    const text = `${emp.designation || ""} ${emp.role || ""}`.toLowerCase();
    if (text.includes("ceo") || text.includes("chief") || depth === 0) return "CEO";
    if (text.includes("hr") || text.includes("manager") || depth === 1) return "HR Manager";
    if (text.includes("lead") || depth === 2) return "Team Lead";
    return "Employee";
  };
  const renderNode = (emp, depth = 0) => `<div class="org-branch">
    <article class="org-node">
      <span class="tiny">${roleLabel(emp, depth)}</span>
      <h3>${esc(emp.name)}</h3>
      <p class="muted">${esc(emp.designation || emp.department || "")}</p>
    </article>
    ${(children.get(emp.id) || []).length ? `<div class="org-level">${children.get(emp.id).map((child) => renderNode(child, depth + 1)).join("")}</div>` : ""}
  </div>`;
  return `<section class="card org-tree" style="margin-top:16px"><div class="section-title"><h3>Organization Chart</h3><span class="tiny">Manager hierarchy</span></div>${roots.length ? `<div class="org-level root">${roots.map((emp) => renderNode(emp)).join("")}</div>` : `<div class="milestone-empty">No employees available.</div>`}</section>`;
};

pages.announcements = async () => {
  shell("Announcements", pageMeta.announcements[2], currentUser().role === "employee" ? "" : `<button class="btn" id="post-ann">${icon("megaphone")}Post Announcement</button>`);
  const me = currentUser();
  const readKey = `ann-read-${me.id}`;
  const read = new Set(JSON.parse(localStorage.getItem(readKey) || "[]"));
  const rows = (await api("/hr-ally/announcements")).filter((a) => !a.archived).sort((a, b) => Number(b.pinned) - Number(a.pinned) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  const unread = rows.filter((a) => !read.has(a.id)).length;
  if (unread > 0 && !$('[href="announcements.html"] .nav-badge')) {
    $('[href="announcements.html"]')?.insertAdjacentHTML("beforeend", `<span class="nav-badge">${unread}</span>`);
  }
  setRoot(`<section class="grid">${rows.map((a) => `<article class="card announcement-card ${esc(a.priority)} ${a.pinned ? "pinned" : ""}" data-id="${a.id}"><div class="section-title"><div><h3>${a.pinned ? "Pinned: " : ""}${esc(a.title)}</h3><span class="tiny">${esc(a.createdAt)} - ${read.has(a.id) ? "Read" : "Unread"}</span></div>${badge(a.priority)}</div><p>${esc(a.body)}</p><div class="toolbar" style="margin-bottom:0;justify-content:flex-end">${me.role === "employee" ? `<button class="btn secondary mark-read" data-id="${a.id}">${icon("check")}Mark read</button>` : `<button class="btn secondary archive" data-id="${a.id}">${icon("archive")}Archive</button>`}</div></article>`).join("") || emptyState("No announcements available")}</section>`);
  $("#post-ann") && ($("#post-ann").onclick = () => modal({ title: "Post announcement", fields: [{ name: "title", label: "Title", required: true }, { name: "priority", label: "Priority", type: "select", options: ["Normal", "Important", "Urgent"] }, { name: "target", label: "Target", type: "select", options: ["All", "Department"] }, { name: "department", label: "Department" }, { name: "pinned", label: "Pinned", type: "select", options: ["false", "true"] }, { name: "body", label: "Body", type: "textarea", full: true, required: true }], values: { priority: "Normal", target: "All", pinned: "false" }, submit: (body) => api("/hr-ally/announcements", { method: "POST", body: JSON.stringify({ ...body, pinned: body.pinned === "true", archived: false, createdAt: today(), readBy: [] }) }) }));
  $$(".mark-read").forEach((b) => b.onclick = () => {
    read.add(b.dataset.id);
    localStorage.setItem(readKey, JSON.stringify([...read]));
    if (rows.filter((a) => !read.has(a.id)).length === 0) $('[href="announcements.html"] .nav-badge')?.remove();
    toast("Marked as read", "success");
    pages.announcements();
  });
  $$(".archive").forEach((b) => b.onclick = async () => {
    const card = b.closest(".announcement-card");
    try {
      b.disabled = true;
      card.classList.add("archiving");
      await new Promise((r) => setTimeout(r, 220));
      await api(`/hr-ally/announcements/${b.dataset.id}`, { method: "PUT", body: JSON.stringify({ archived: true }) });
      toast("Announcement archived", "success");
      pages.announcements();
    } catch (err) {
      card.classList.remove("archiving");
      b.disabled = false;
      toast(err.message, "error");
    }
  });
};

pages.assets = async () => {
  shell("Assets", pageMeta.assets[2], `<button class="btn" id="add-asset">${icon("plus")}Add Asset</button>`);
  let assets = [];
  let employees = [];
  try {
    [assets, employees] = await Promise.all([api("/hr-ally/assets"), api("/hr-ally/employees")]);
  } catch (error) {
    setRoot(`<article class="card pad">${emptyState("Assets are temporarily unavailable", `<p class="muted">Please refresh once the asset service is reachable.</p>`)}</article>`);
    $("#add-asset").disabled = true;
    return;
  }
  const getEmpName = (empId) => employees.find((emp) => emp.id === empId)?.name || empId || "Unassigned";
  const assetFields = [
    { name: "type", label: "Type", type: "select", options: ["Laptop", "Monitor", "Phone", "Tablet", "Keyboard", "Other"], required: true },
    { name: "name", label: "Asset name", required: true },
    { name: "empId", label: "Assign to employee", type: "select", options: ["", ...employees.map((emp) => emp.id)] },
    { name: "status", label: "Status", type: "select", options: ["Assigned", "Available", "In Repair"] },
    { name: "assignedOn", label: "Assigned on", type: "date" }
  ];
  setRoot(`
    <section class="grid grid-3">
      ${kpi("Total Assets", assets.length, "monitor-dot")}
      ${kpi("Assigned", assets.filter((asset) => asset.status === "Assigned").length, "user-check", "teal")}
      ${kpi("Available", assets.filter((asset) => asset.status === "Available").length, "package", "amber")}
    </section>
    <div class="toolbar" style="margin-top:16px">
      <div class="filters">
        <div class="field has-icon" style="width:280px"><span class="prefix">${icon("search")}</span><input id="asset-q" placeholder=" "><label>Search assets</label></div>
        <select class="select" id="asset-type" style="width:auto"><option value="">All types</option>${[...new Set(assets.map((asset) => asset.type))].map((type) => `<option>${esc(type)}</option>`).join("")}</select>
        <select class="select" id="asset-status" style="width:auto"><option value="">All statuses</option><option>Assigned</option><option>Available</option><option>In Repair</option></select>
      </div>
      <button class="btn secondary" id="export-assets">${icon("download")}Export CSV</button>
    </div>
    <div id="asset-table" style="margin-top:8px"></div>`);
  const render = () => {
    const q = ($("#asset-q").value || "").toLowerCase();
    const type = $("#asset-type").value;
    const status = $("#asset-status").value;
    const filtered = assets.filter((asset) =>
      (!q || [asset.name, asset.type, getEmpName(asset.empId)].some((value) => String(value || "").toLowerCase().includes(q))) &&
      (!type || asset.type === type) &&
      (!status || asset.status === status)
    );
    $("#asset-table").innerHTML = table({
      rows: filtered,
      empty: "No assets found",
      columns: [
        { label: "Asset", render: (asset) => `<b>${esc(asset.name)}</b>` },
        { label: "Type", render: (asset) => `<span class="asset-type-chip">${icon("monitor-dot")}${esc(asset.type)}</span>` },
        { label: "Assigned To", render: (asset) => asset.empId ? `<div class="row-main"><div class="avatar">${initials(getEmpName(asset.empId))}</div><span>${esc(getEmpName(asset.empId))}</span></div>` : `<span class="muted">Unassigned</span>` },
        { label: "Status", render: (asset) => badge(asset.status) },
        { label: "Assigned On", render: (asset) => esc(asset.assignedOn || "-") },
        { label: "Actions", render: (asset) => `<button class="btn secondary icon edit-asset" data-id="${asset.id}" aria-label="Edit asset">${icon("pencil")}</button><button class="btn secondary icon return-asset" data-id="${asset.id}" aria-label="Return asset">${icon("undo-2")}</button>` }
      ]
    });
    $$(".edit-asset").forEach((button) => button.onclick = () => {
      const asset = assets.find((item) => item.id === button.dataset.id);
      modal({ title: "Edit asset", fields: assetFields, values: asset, submit: (body) => api(`/hr-ally/assets/${button.dataset.id}`, { method: "PUT", body: JSON.stringify(body) }) });
    });
    $$(".return-asset").forEach((button) => button.onclick = () => confirmAction("Mark this asset as available?", async () => {
      await api(`/hr-ally/assets/${button.dataset.id}`, { method: "PUT", body: JSON.stringify({ status: "Available", empId: "" }) });
      toast("Asset returned", "success");
      pages.assets();
    }));
    refreshIcons();
  };
  $("#asset-q").oninput = render;
  $("#asset-type").onchange = render;
  $("#asset-status").onchange = render;
  $("#add-asset").onclick = () => modal({ title: "Add asset", fields: assetFields, values: { status: "Available" }, submit: (body) => api("/hr-ally/assets", { method: "POST", body: JSON.stringify(body) }) });
  $("#export-assets").onclick = () => csv("assets.csv", assets);
  render();
};

pages.reports = async () => {
  shell("Reports", pageMeta.reports[2], "");
  const [overview, employees, attendance, payroll] = await Promise.all([
    safeApi("/hr-ally/reports/overview", { departmentHeadcount: {}, payrollByMonth: {}, attendanceTrend: [], totalEmployees: 0, attendanceRate: 0, payrollThisMonth: 0, openPositions: 0 }),
    safeApi("/hr-ally/employees", []),
    safeApi("/hr-ally/attendance", []),
    safeApi("/hr-ally/payroll", [])
  ]);
  const maxDept = Math.max(...Object.values(overview.departmentHeadcount || {}), 1);
  const maxPay = Math.max(...Object.values(overview.payrollByMonth || {}), 1);
  setRoot(`<section class="grid grid-4">${kpi("Employees", overview.totalEmployees, "users")}${kpi("Attendance", `${overview.attendanceRate}%`, "activity", "teal")}${kpi("Payroll", money(overview.payrollThisMonth), "wallet", "amber")}${kpi("Open Roles", overview.openPositions, "briefcase", "pink")}</section>
    <section class="card chart-card" style="margin-top:16px"><div class="section-title"><h3>30-day attendance area chart</h3><button class="btn secondary" id="ex-att">${icon("download")}Export Attendance</button></div>${areaChart(overview.attendanceTrend || [])}</section>
    <section class="grid grid-2" style="margin-top:16px"><article class="card pad"><h3>Department Distribution</h3>${Object.entries(overview.departmentHeadcount || {}).map(([k, v]) => `<div class="bar-row"><span>${esc(k)}</span><div class="bar-track"><span class="bar-fill" style="width:${Math.min(100, Math.max(0, (Number(v) / maxDept) * 100))}%"></span></div><b>${v}</b></div>`).join("") || emptyState("No department data yet")}</article><article class="card pad"><h3>Payroll Trends</h3>${Object.entries(overview.payrollByMonth || {}).map(([k, v]) => `<div class="bar-row"><span>${esc(k)}</span><div class="bar-track"><span class="bar-fill" style="width:${Math.min(100, Math.max(0, (Number(v) / maxPay) * 100))}%"></span></div><b>${money(v)}</b></div>`).join("") || emptyState("No payroll data yet")}</article></section>
    <section class="grid grid-3" style="margin-top:16px"><article class="card pad"><h3>Leave Trends</h3>${donut(overview.leaveByType || {})}</article><article class="card pad"><h3>Hiring Trends</h3>${donut(overview.hiringByStage || {})}</article><article class="card pad"><h3>Consultation Metrics</h3>${donut(overview.consultationByStatus || {})}</article></section>
    <section class="grid grid-3" style="margin-top:16px">${exportCard("Employee Report", "Complete directory and compensation snapshot.", "users", "ex-emp")}${exportCard("Attendance Report", "Clock records and status history.", "clock-3", "ex-att2")}${exportCard("Payroll Report", "Payslip and net pay records.", "wallet", "ex-pay")}</section>`);
  $("#ex-emp").onclick = () => csv("employee-report.csv", employees);
  $("#ex-att").onclick = $("#ex-att2").onclick = () => csv("attendance-report.csv", attendance);
  $("#ex-pay").onclick = () => csv("payroll-report.csv", payroll);
};
const exportCard = (title, desc, i, id) => `<article class="card quick-action hover-lift"><span class="icon-box">${icon(i)}</span><div><h3>${title}</h3><p class="muted">${desc}</p></div><button class="btn secondary" id="${id}">${icon("download")}Export</button></article>`;

pages.consultations = async () => {
  const me = currentUser();
  shell(me.role === "employee" ? "Consultation Center" : "HR Consultation Dashboard", pageMeta.consultations[2], me.role === "employee" ? `<button class="btn" id="new-consult">${icon("message-square-plus")}Create Request</button>` : "");
  const [rows, employees] = await Promise.all([safeApi("/hr-ally/consultations", []), safeApi("/hr-ally/employees", [])]);
  const open = rows.filter((r) => !["Resolved", "Closed"].includes(r.status)).length;
  setRoot(`<section class="grid grid-4">${kpi("Requests", rows.length, "messages-square")}${kpi("Open", open, "message-circle", "amber")}${kpi("Resolved", rows.filter((r)=>r.status==="Resolved").length, "check-circle-2", "teal")}${kpi("Closed", rows.filter((r)=>r.status==="Closed").length, "lock", "pink")}</section>
    <section style="margin-top:16px">${table({ rows, empty: "No consultation requests yet", columns: [
      { label: "Subject", render: (r) => `<b>${esc(r.subject)}</b><span class="tiny">${esc(r.category)}</span>` },
      { label: "Employee", render: (r) => esc(r.employeeName || r.employeeId) },
      { label: "Priority", render: (r) => badge(r.priority) },
      { label: "Status", render: (r) => badge(r.status) },
      { label: "Updated", render: (r) => esc(String(r.updatedAt || "").slice(0, 10)) },
      { label: "Action", render: (r) => `<button class="btn secondary consult-open" data-id="${r.id}">${icon("panel-right-open")}Open</button>` }
    ] })}</section>`);
  $("#new-consult") && ($("#new-consult").onclick = () => modal({ title: "Create consultation request", fields: [
    { name: "subject", label: "Subject", required: true },
    { name: "category", label: "Category", type: "select", options: ["Workplace issue", "Harassment complaint", "Manager concern", "Grievance report", "HR support request", "Policy clarification", "Career guidance"], required: true },
    { name: "priority", label: "Priority", type: "select", options: ["Low", "Medium", "High", "Critical"] },
    { name: "description", label: "Description", type: "textarea", full: true, required: true, max: 1200 }
  ], values: { priority: "Medium" }, submit: (body) => api("/hr-ally/consultations", { method: "POST", body: JSON.stringify(body) }) }));
  $$(".consult-open").forEach((button) => button.onclick = async () => consultationDrawer(rows.find((r) => r.id === button.dataset.id), employees));
};

const consultationDrawer = async (row, employees) => {
  const me = currentUser();
  const messages = await safeApi(`/hr-ally/consultations/${row.id}/messages`, []);
  const assigneeOptions = employees.filter((e) => e.role !== "employee").map((e) => `<option value="${esc(e.id)}" ${row.assignedTo === e.id ? "selected" : ""}>${esc(e.name)}</option>`).join("");
  drawer(`<div class="section-title"><div><h2>${esc(row.subject)}</h2><p class="muted">${esc(row.category)} - ${esc(row.employeeName || row.employeeId)}</p></div><button class="btn secondary icon" onclick="document.getElementById('drawer-backdrop').classList.remove('show')">${icon("x")}</button></div>
    <section class="grid grid-3" style="margin:16px 0">${kpi("Status", row.status, "activity")}${kpi("Priority", row.priority, "flag", "amber")}${kpi("Messages", messages.length, "message-circle", "teal")}</section>
    ${me.role !== "employee" ? `<article class="card pad"><div class="form-grid"><div class="field"><select id="consult-status">${["Open","Under Review","In Progress","Resolved","Closed"].map((s) => `<option ${row.status === s ? "selected" : ""}>${s}</option>`).join("")}</select><label>Status</label></div><div class="field"><select id="consult-assigned"><option value="">Unassigned</option>${assigneeOptions}</select><label>Assigned to</label></div><button class="btn" id="consult-update">${icon("save")}Update</button></div></article>` : `<button class="btn secondary" id="consult-close">${icon("lock")}Close Request</button>`}
    <article class="card pad" style="margin-top:16px"><h3>Conversation</h3><div class="timeline">${messages.map((m) => `<div class="timeline-item"><b>${esc(m.authorRole)}</b><p>${esc(m.message)}</p><span class="tiny">${esc(String(m.createdAt).replace("T", " ").slice(0, 16))}</span></div>`).join("")}</div><form id="consult-reply" class="grid" style="margin-top:14px"><div class="field"><textarea name="message" placeholder=" " required maxlength="1000"></textarea><label>Reply</label><small class="error-msg"></small></div><button class="btn" type="submit">${icon("send")}Reply</button></form></article>`);
  $("#consult-update") && ($("#consult-update").onclick = async () => { await api(`/hr-ally/consultations/${row.id}`, { method: "PUT", body: JSON.stringify({ status: $("#consult-status").value, assignedTo: $("#consult-assigned").value }) }); toast("Consultation updated", "success"); route(); });
  $("#consult-close") && ($("#consult-close").onclick = async () => { await api(`/hr-ally/consultations/${row.id}`, { method: "PUT", body: JSON.stringify({ status: "Closed" }) }); toast("Request closed", "success"); route(); });
  $("#consult-reply").onsubmit = async (event) => { event.preventDefault(); await api(`/hr-ally/consultations/${row.id}/messages`, { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget).entries())) }); toast("Reply sent", "success"); consultationDrawer(row, employees); };
};

pages.documents = async () => {
  const me = currentUser();
  shell("Employee Documents", pageMeta.documents[2], `<button class="btn" id="upload-doc">${icon("upload")}Upload Document</button>`);
  const rows = await safeApi("/hr-ally/documents", []);
  setRoot(`<section class="grid grid-3">${kpi("Documents", rows.length, "folder-lock")}${kpi("Pending Review", rows.filter((r)=>r.status==="Pending Review").length, "hourglass", "amber")}${kpi("Approved", rows.filter((r)=>r.status==="Approved").length, "check-circle-2", "teal")}</section>
    <section style="margin-top:16px">${table({ rows, empty: "No documents uploaded yet", columns: [
      { label: "Document", render: (r) => `<b>${esc(r.type)}</b><span class="tiny">${esc(r.fileName)}</span>` },
      { label: "Employee", render: (r) => esc(r.employeeName || r.employeeId) },
      { label: "Status", render: (r) => badge(r.status) },
      { label: "Uploaded", render: (r) => esc(String(r.uploadedAt || "").slice(0,10)) },
      { label: "Actions", render: (r) => `<a class="btn secondary" href="/hr-ally/documents/${r.id}/download">${icon("download")}Download</a>${me.role === "employee" ? "" : `<button class="btn secondary review-doc" data-id="${r.id}">${icon("check")}Review</button>`}` }
    ] })}</section>`);
  $("#upload-doc").onclick = () => documentUploadModal();
  $$(".review-doc").forEach((button) => button.onclick = () => modal({ title: "Review document", fields: [
    { name: "status", label: "Status", type: "select", options: ["Pending Review", "Approved", "Needs Update", "Rejected"] },
    { name: "notes", label: "Notes", type: "textarea", full: true }
  ], values: rows.find((r) => r.id === button.dataset.id), submit: (body) => api(`/hr-ally/documents/${button.dataset.id}`, { method: "PUT", body: JSON.stringify(body) }) }));
};

const documentUploadModal = () => {
  showStaticModal("Upload document", `<form id="doc-upload-form" class="grid"><div class="field"><select name="type">${["Resume","Certificates","ID Documents","Offer Letters","PAN","Aadhaar","Offer Letter","Experience Letters"].map((t) => `<option>${t}</option>`).join("")}</select><label>Document type</label></div><div class="field"><input name="file" type="file" required><label>File</label><small class="error-msg"></small></div><button class="btn" type="submit">${icon("upload")}Upload</button></form>`);
  $("#doc-upload-form").onsubmit = async (event) => {
    event.preventDefault();
    const file = $("input[type='file']", event.currentTarget).files[0];
    if (!file) return toast("Select a file first", "warning");
    const content = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
    await api("/hr-ally/documents", { method: "POST", body: JSON.stringify({ type: event.currentTarget.type.value, fileName: file.name, mimeType: file.type, content }) });
    closeModal();
    toast("Document uploaded", "success");
    route();
  };
};

pages.leaveBalances = async () => {
  shell("Leave Balances", pageMeta.leaveBalances[2], "");
  const me = currentUser();
  const rows = await safeApi("/hr-ally/leave-balances", []);
  setRoot(`<section class="grid grid-3">${kpi("Allocated", rows.reduce((s,r)=>s+Number(r.allocated||0),0), "calendar-plus")}${kpi("Used", rows.reduce((s,r)=>s+Number(r.used||0),0), "calendar-minus", "amber")}${kpi("Remaining", rows.reduce((s,r)=>s+Number(r.remaining||0),0), "calendar-check", "teal")}</section>
    <section style="margin-top:16px">${table({ rows, empty: "No leave balances found", columns: [
      { label: "Employee", render: (r) => esc(r.employeeName || r.employeeId) },
      { label: "Type", render: (r) => esc(r.type) },
      { label: "Allocated", render: (r) => r.allocated },
      { label: "Used", render: (r) => r.used },
      { label: "Remaining", render: (r) => `<b>${esc(r.remaining)}</b>` },
      ...(me.role === "employee" ? [] : [{ label: "Action", render: (r) => `<button class="btn secondary leave-edit" data-id="${r.id}">${icon("pencil")}Edit</button>` }])
    ] })}</section>`);
  $$(".leave-edit").forEach((button) => button.onclick = () => modal({ title: "Update leave balance", fields: [{ name: "allocated", label: "Allocated", type: "number" }, { name: "used", label: "Used", type: "number" }], values: rows.find((r) => r.id === button.dataset.id), submit: (body) => api(`/hr-ally/leave-balances/${button.dataset.id}`, { method: "PUT", body: JSON.stringify(body) }) }));
};

pages.auditLogs = async () => {
  shell("Audit Logs", pageMeta.auditLogs[2], `<button class="btn secondary" id="export-audit">${icon("download")}Export</button>`);
  const rows = await safeApi("/hr-ally/audit-logs", []);
  setRoot(`<section class="grid grid-3">${kpi("Events", rows.length, "shield-check")}${kpi("Users", new Set(rows.map((r)=>r.userId).filter(Boolean)).size, "users", "teal")}${kpi("Today", rows.filter((r)=>String(r.timestamp).slice(0,10)===today()).length, "calendar", "amber")}</section>
    <section style="margin-top:16px">${table({ rows, empty: "No audit events yet", columns: [
      { label: "Action", render: (r) => `<b>${esc(r.action)}</b><span class="tiny">${esc(r.entity)} ${esc(r.entityId)}</span>` },
      { label: "User", render: (r) => esc(r.userName || r.userId || "System") },
      { label: "Timestamp", render: (r) => esc(String(r.timestamp).replace("T", " ").slice(0,19)) },
      { label: "Details", render: (r) => esc(JSON.stringify(r.details || {})) }
    ] })}</section>`);
  $("#export-audit").onclick = () => csv("audit-logs.csv", rows);
};

pages.portal = async () => {
  shell("My Dashboard", pageMeta.portal[2], "");
  const me = currentUser();
  const [employees, attendance, payroll, announcements, reviews] = await Promise.all([
    safeApi("/hr-ally/employees", []),
    safeApi("/hr-ally/attendance", []),
    safeApi("/hr-ally/payroll", []),
    safeApi("/hr-ally/announcements", []),
    safeApi(`/hr-ally/performance/employee/${me.id}`, [])
  ]);
  const emp = employees.find((e) => e.id === me.id) || {};
  const att = attendance.filter((a) => a.empId === me.id);
  const todayRow = att.find((a) => a.date === today());
  const thisMonth = monthKey();
  const monthRows = att.filter((a) => a.date.startsWith(thisMonth));
  const attendanceRate = monthRows.length ? Math.round((monthRows.filter((a) => ["Present", "Late"].includes(a.status)).length / monthRows.length) * 100) : 0;
  const punctualRate = monthRows.length ? Math.round((monthRows.filter((a) => a.status === "Present").length / monthRows.length) * 100) : 0;
  const completedRate = monthRows.length ? Math.round((monthRows.filter((a) => a.clockOut).length / monthRows.length) * 100) : 0;
  const joinedDaysAgo = emp.joinDate ? Math.floor((new Date() - new Date(emp.joinDate)) / 86400000) : 999;
  const dismissKey = `onboarding-dismissed-${me.id}`;
  const readAnnouncements = JSON.parse(localStorage.getItem(`ann-read-${me.id}`) || "[]");
  const checklistItems = [
    { label: "Complete your profile", done: Boolean(emp.phone && emp.designation) },
    { label: "Clock in for the first time", done: att.length > 0 },
    { label: "View your payslip", done: payroll.filter((p) => p.empId === me.id).length > 0 },
    { label: "Read an announcement", done: readAnnouncements.length > 0 },
    { label: "Open HerAlly Wellness", done: Boolean(localStorage.getItem("herally-visited")) }
  ];
  const completedCount = checklistItems.filter((item) => item.done).length;
  const showChecklist = joinedDaysAgo <= 30 && !localStorage.getItem(dismissKey);
  const checklistHtml = showChecklist ? `<section class="card pad" style="margin-top:16px;border:2px solid var(--brand-purple-light)">
    <div class="section-title"><div><h3>Welcome checklist</h3><p class="muted">${completedCount}/${checklistItems.length} complete</p></div><button class="btn secondary icon" id="dismiss-checklist" aria-label="Dismiss">${icon("x")}</button></div>
    <div class="bar-track" style="margin:12px 0 18px"><span class="bar-fill" style="width:${(completedCount / checklistItems.length) * 100}%"></span></div>
    <div class="grid">${checklistItems.map((item) => `<div class="checklist-item ${item.done ? "done" : ""}"><span>${item.done ? "Done" : "Todo"}</span><span>${esc(item.label)}</span></div>`).join("")}</div>
  </section>` : "";
  const now = new Date();
  setRoot(`<section class="card welcome-hero"><div class="section-title"><div><h2>Good ${now.getHours() < 12 ? "morning" : now.getHours() < 17 ? "afternoon" : "evening"}, ${esc(emp.name || me.name)}</h2><p class="muted">Today is ${now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p></div><div><h3 id="live-time"></h3><p class="muted">${todayRow?.clockIn ? `Clocked in since ${todayRow.clockIn}` : "Not clocked in"}</p></div></div></section>
    <section class="grid grid-3" style="margin-top:16px"><article class="card pad"><h3>Attendance signals</h3><p class="tiny">Live attendance records for the current month.</p><div class="ring-grid">${ring("Monthly attendance", attendanceRate)}${ring("Punctual days", punctualRate)}${ring("Completed shifts", completedRate)}</div></article><article class="card pad"><h3>Last payslip</h3><div class="kpi-number">${money(payroll.filter((p) => p.empId === me.id).at(-1)?.netPay || 0)}</div><p class="muted">${payroll.filter((p) => p.empId === me.id).at(-1)?.month || "No payslip yet"}</p></article><article class="card pad"><h3>Upcoming review</h3><p class="stars">${reviews.length ? "★★★★☆" : "No reviews yet"}</p><p class="muted">${reviews.at(-1)?.cycle || "Not scheduled"}</p></article></section>
    <section class="grid grid-4" style="margin-top:16px">${quickAction("My Payslips", "View salary history.", "wallet", "payroll.html")}${quickAction("Request Leave", "Open HerAlly leave.", "file-pen-line", "/herally/leave.html")}${quickAction("HerAlly Wellness", "Support and consultations.", "heart-pulse", "/herally/start.html")}${quickAction("My Reviews", "Feedback history.", "star", "performance.html")}</section>
    ${checklistHtml}
    <section class="grid grid-2" style="margin-top:16px"><article class="card pad"><h3>Latest announcements</h3>${announcements.slice(0, 3).map((a) => `<div class="timeline-item"><b>${esc(a.title)}</b><p class="muted">${esc(a.body)}</p></div>`).join("") || emptyState("No announcements available")}</article><article class="card pad"><h3>Recent attendance</h3>${table({ rows: att.slice(-6), empty: "No attendance records available", columns: [{ label: "Date", render: (r) => r.date }, { label: "In", render: (r) => r.clockIn || "-" }, { label: "Out", render: (r) => r.clockOut || "-" }, { label: "Status", render: (r) => badge(r.status) }] })}</article></section>`);
  $("#dismiss-checklist") && ($("#dismiss-checklist").onclick = () => {
    localStorage.setItem(dismissKey, "true");
    pages.portal();
  });
  $$('[href^="/herally"]').forEach((link) => link.onclick = () => localStorage.setItem("herally-visited", "true"));
  const tick = () => { $("#live-time").textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); };
  tick();
  state.clockInterval = setInterval(tick, 1000);
};
const ring = (label, pct) => `<div style="text-align:center"><div class="ring" style="--pct:${pct}%"><span>${pct}%</span></div><b>${label}</b></div>`;

const ensureAuth = async () => {
  const page = document.body.dataset.page;
  if (["login", "forgotPassword", "resetPassword"].includes(page)) return;
  try {
    const me = await api("/hr-ally/me");
    if (!me) throw new Error("Authentication required");
    localStorage.loggedInUser = me.id;
    localStorage.loggedInRole = me.role;
    localStorage.loggedInName = me.name;
    localStorage.loggedInDepartment = me.department;
  } catch (err) {
    if (err.status === 401 || err.status === 403 || err.message.includes("Authentication")) {
      localStorage.clear();
      location.href = "index.html";
      throw err;
    }
    toast("Unable to verify session. Working with cached page state.", "warning");
    if (!localStorage.loggedInUser) {
      throw err;
    }
  }
};

async function route() {
  if (state.dashboardInterval) clearInterval(state.dashboardInterval);
  if (state.clockInterval) clearInterval(state.clockInterval);
  state.dashboardInterval = null;
  state.clockInterval = null;
  const page = document.body.dataset.page;
  try {
    await ensureAuth();
    if (page && pages[page]) await pages[page]();
  } catch (err) {
    if ($("#page-root")) setRoot(`<article class="card pad">${emptyState(err.message, `<button class="btn" onclick="route()">${icon("refresh-cw")}Retry</button>`)}</article>`);
    toast(err.message, "error");
  }
}

document.addEventListener("DOMContentLoaded", route);
window.route = route;
window.employeeModal = employeeModal;
