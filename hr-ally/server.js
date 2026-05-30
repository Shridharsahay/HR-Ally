const express = require("express");
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcrypt");
const nodemailer = require("nodemailer");
const crypto = require("crypto");
const { spawn } = require("child_process");
const { DatabaseSync } = require("node:sqlite");
const PDFDocument = require("pdfkit");

const loadEnvFile = () => {
  const envPath = path.join(path.resolve(__dirname, ".."), ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  lines.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const index = trimmed.indexOf("=");
    if (index < 0) return;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^["']|["']$/g, "");
    if (key && process.env[key] === undefined) process.env[key] = value;
  });
};

loadEnvFile();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HERALLY_PORT = Number(process.env.HERALLY_PORT) || 3001;
const SALT_ROUNDS = 10;
const publicDir = path.join(__dirname, "public");
const herAllyDir = path.resolve(__dirname, "..");
const herAllyPublicDir = path.join(herAllyDir, "public");
const dbPath = path.join(__dirname, "hr-ally.db");
const mailer = process.env.SMTP_HOST ? nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: false,
  connectionTimeout: 8000,
  greetingTimeout: 8000,
  socketTimeout: 12000,
  auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
}) : null;

app.use(express.json({ limit: "1mb" }));
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  const origin = req.headers.origin;
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method) && origin) {
    try {
      const host = `${req.protocol}://${req.headers.host}`;
      if (new URL(origin).origin !== host) return fail(res, "Invalid request origin", 403);
    } catch (_error) {
      return fail(res, "Invalid request origin", 403);
    }
  }
  next();
});
app.use((req, _res, next) => {
  if (req.url === "/hrms" || req.url.startsWith("/hrms/")) {
    req.url = `/hr-ally${req.url.slice(5)}`;
  }
  next();
});

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode=WAL;');
try {
  db.exec("PRAGMA journal_mode = WAL");
} catch (error) {
  console.warn(`SQLite WAL disabled: ${error.message}`);
  db.exec("PRAGMA journal_mode = PERSIST");
}
db.exec("PRAGMA foreign_keys = ON");
const prepareSqlite = db.prepare.bind(db);
db.prepare = (sql) => {
  const statement = prepareSqlite(sql);
  return new Proxy(statement, {
    get(target, prop, receiver) {
      if (["all", "get", "run"].includes(prop)) {
        return (...params) => target[prop](...(Array.isArray(params[0]) ? params[0] : params));
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
};
db.transaction = (callback) => (...args) => {
  db.exec("BEGIN");
  try {
    const result = callback(...args);
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
};

const all = (sql, params = []) => db.prepare(sql).all(params);
const get = (sql, params = []) => db.prepare(sql).get(params);
const run = (sql, params = []) => db.prepare(sql).run(params);

const initDb = () => db.exec(`
  CREATE TABLE IF NOT EXISTS employees (
    id TEXT PRIMARY KEY,
    empid TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    department TEXT,
    designation TEXT,
    email TEXT UNIQUE NOT NULL,
    phone TEXT,
    joinDate TEXT,
    birthDate TEXT,
    salary REAL DEFAULT 0,
    role TEXT DEFAULT 'employee',
    status TEXT DEFAULT 'Active',
    profileImage TEXT DEFAULT '',
    managerId TEXT DEFAULT '',
    createdAt TEXT,
    username TEXT UNIQUE NOT NULL,
    passwordHash TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS departments (
    id TEXT PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    headId TEXT,
    head TEXT,
    budget REAL DEFAULT 0,
    description TEXT
  );

  CREATE TABLE IF NOT EXISTS attendance (
    id TEXT PRIMARY KEY,
    empId TEXT NOT NULL,
    name TEXT,
    department TEXT,
    date TEXT NOT NULL,
    clockIn TEXT DEFAULT '',
    clockOut TEXT DEFAULT '',
    hours REAL DEFAULT 0,
    status TEXT DEFAULT 'Absent'
  );

  CREATE TABLE IF NOT EXISTS payroll (
    id TEXT PRIMARY KEY,
    empId TEXT NOT NULL,
    name TEXT,
    month TEXT NOT NULL,
    basic REAL DEFAULT 0,
    hra REAL DEFAULT 0,
    travel REAL DEFAULT 0,
    pfDeduction REAL DEFAULT 0,
    taxDeduction REAL DEFAULT 0,
    netPay REAL DEFAULT 0,
    status TEXT DEFAULT 'Pending',
    paidOn TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    department TEXT NOT NULL,
    type TEXT DEFAULT 'Full-time',
    location TEXT,
    description TEXT,
    status TEXT DEFAULT 'Open',
    postedDate TEXT,
    deadline TEXT
  );

  CREATE TABLE IF NOT EXISTS applicants (
    id TEXT PRIMARY KEY,
    jobId TEXT NOT NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    status TEXT DEFAULT 'Applied',
    resumeLink TEXT DEFAULT '',
    interviewDate TEXT DEFAULT '',
    mode TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    appliedOn TEXT
  );

  CREATE TABLE IF NOT EXISTS performance (
    id TEXT PRIMARY KEY,
    cycle TEXT,
    empId TEXT NOT NULL,
    name TEXT,
    managerId TEXT,
    ratings TEXT DEFAULT '{}',
    overall REAL DEFAULT 0,
    status TEXT DEFAULT 'Submitted',
    feedback TEXT DEFAULT '',
    createdAt TEXT
  );

  CREATE TABLE IF NOT EXISTS announcements (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    priority TEXT DEFAULT 'Normal',
    target TEXT DEFAULT 'All',
    department TEXT DEFAULT '',
    pinned INTEGER DEFAULT 0,
    archived INTEGER DEFAULT 0,
    createdAt TEXT,
    readBy TEXT DEFAULT '[]'
  );

  CREATE TABLE IF NOT EXISTS assets (
    id TEXT PRIMARY KEY,
    empId TEXT DEFAULT '',
    type TEXT NOT NULL,
    name TEXT NOT NULL,
    status TEXT DEFAULT 'Available',
    assignedOn TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS consultations (
    id TEXT PRIMARY KEY,
    employeeId TEXT NOT NULL,
    subject TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT DEFAULT 'Open',
    assignedTo TEXT DEFAULT '',
    priority TEXT DEFAULT 'Medium',
    createdAt TEXT,
    updatedAt TEXT
  );

  CREATE TABLE IF NOT EXISTS consultation_messages (
    id TEXT PRIMARY KEY,
    consultationId TEXT NOT NULL,
    authorId TEXT NOT NULL,
    authorRole TEXT,
    message TEXT NOT NULL,
    createdAt TEXT
  );

  CREATE TABLE IF NOT EXISTS employee_documents (
    id TEXT PRIMARY KEY,
    employeeId TEXT NOT NULL,
    type TEXT NOT NULL,
    fileName TEXT NOT NULL,
    mimeType TEXT DEFAULT '',
    content TEXT NOT NULL,
    status TEXT DEFAULT 'Pending Review',
    reviewedBy TEXT DEFAULT '',
    uploadedAt TEXT,
    reviewedAt TEXT DEFAULT '',
    notes TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS password_resets (
    id TEXT PRIMARY KEY,
    employeeId TEXT NOT NULL,
    tokenHash TEXT NOT NULL,
    otpHash TEXT NOT NULL,
    expiresAt INTEGER NOT NULL,
    usedAt INTEGER DEFAULT 0,
    createdAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    userId TEXT DEFAULT '',
    userName TEXT DEFAULT '',
    action TEXT NOT NULL,
    entity TEXT DEFAULT '',
    entityId TEXT DEFAULT '',
    details TEXT DEFAULT '{}',
    timestamp TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS leave_balances (
    id TEXT PRIMARY KEY,
    employeeId TEXT NOT NULL,
    type TEXT NOT NULL,
    allocated REAL DEFAULT 0,
    used REAL DEFAULT 0,
    remaining REAL DEFAULT 0,
    year TEXT NOT NULL,
    UNIQUE(employeeId, type, year)
  );

  CREATE TABLE IF NOT EXISTS employee_timeline (
    id TEXT PRIMARY KEY,
    employeeId TEXT NOT NULL,
    eventType TEXT NOT NULL,
    title TEXT NOT NULL,
    details TEXT DEFAULT '',
    eventDate TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_employees_department ON employees(department);
  CREATE INDEX IF NOT EXISTS idx_employees_role ON employees(role);
  CREATE INDEX IF NOT EXISTS idx_attendance_emp_date ON attendance(empId, date);
  CREATE INDEX IF NOT EXISTS idx_consultations_employee ON consultations(employeeId);
  CREATE INDEX IF NOT EXISTS idx_consultations_status ON consultations(status);
  CREATE INDEX IF NOT EXISTS idx_documents_employee ON employee_documents(employeeId);
  CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_logs(timestamp);
  CREATE INDEX IF NOT EXISTS idx_timeline_employee ON employee_timeline(employeeId, eventDate);
  DELETE FROM payroll
    WHERE rowid NOT IN (SELECT MIN(rowid) FROM payroll GROUP BY empId, month);
  UPDATE applicants SET status='Interview' WHERE status IN ('Interview Scheduled','Interviewed');
  UPDATE applicants SET status='Selected' WHERE status='Offer';
  CREATE INDEX IF NOT EXISTS idx_payroll_emp_month ON payroll(empId, month);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_payroll_emp_month_unique ON payroll(empId, month);
  CREATE INDEX IF NOT EXISTS idx_applicants_job ON applicants(jobId);
  CREATE INDEX IF NOT EXISTS idx_performance_emp ON performance(empId);
`);

const initializeDatabase = () => {
  initDb();
};

const genId = (prefix) => `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const nextEmployeeDisplayId = () => {
  const rows = all("SELECT empid FROM employees WHERE empid LIKE 'EMP%'");
  const used = new Set(rows.map((row) => row.empid));
  let next = rows.reduce((max, row) => {
    const match = String(row.empid || "").match(/^EMP(\d+)$/);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0) + 1;
  let empid = `EMP${String(next).padStart(3, "0")}`;
  while (used.has(empid)) {
    next += 1;
    empid = `EMP${String(next).padStart(3, "0")}`;
  }
  return empid;
};
const localDateParts = (d = new Date()) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return { year, month, day };
};
const todayStr = (d = new Date()) => {
  const { year, month, day } = localDateParts(d);
  return `${year}-${month}-${day}`;
};
const monthStr = (d = new Date()) => {
  const { year, month } = localDateParts(d);
  return `${year}-${month}`;
};
const ok = (res, data, extra = {}) => res.json({ success: true, data, ...(Array.isArray(data) ? { total: data.length } : {}), ...extra });
const fail = (res, message, status = 400) => res.status(status).json({ success: false, message });
const clean = (value) => String(value || "").trim();
const hasText = (value) => clean(value).length > 0;
const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(value));
const isDate = (value) => !value || /^\d{4}-\d{2}-\d{2}$/.test(clean(value));
const isMonth = (value) => !value || /^\d{4}-\d{2}$/.test(clean(value));
const isTime = (value) => !value || /^\d{2}:\d{2}$/.test(clean(value));
const strongPassword = (value) => /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(String(value || ""));
const numberOr = (value, fallback = 0) => {
  if (value === undefined || value === null || value === "") return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};
const htmlEsc = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");
const requireFields = (body, fields) => fields.filter((field) => !hasText(body?.[field]));
const validateChoice = (value, allowed, fallback) => allowed.includes(value) ? value : fallback;
const sessions = new Map();
const rateBuckets = new Map();
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const rateLimit = (name, limit, windowMs) => (req, res, next) => {
  const key = `${name}:${req.ip || req.socket.remoteAddress || "local"}`;
  const now = Date.now();
  const bucket = rateBuckets.get(key) || { count: 0, resetAt: now + windowMs };
  if (now > bucket.resetAt) {
    bucket.count = 0;
    bucket.resetAt = now + windowMs;
  }
  bucket.count += 1;
  rateBuckets.set(key, bucket);
  if (bucket.count > limit) return fail(res, "Too many requests. Please try again later.", 429);
  next();
};
setInterval(() => {
  const now = Date.now();
  for (const [token, session] of sessions.entries()) {
    if (now - (session.lastSeenAt || session.createdAt) > SESSION_TTL_MS) sessions.delete(token);
  }
  for (const [key, bucket] of rateBuckets.entries()) {
    if (now > bucket.resetAt) rateBuckets.delete(key);
  }
}, 30 * 60 * 1000).unref();
const parseCookies = (req) => Object.fromEntries(String(req.headers.cookie || "").split(";").filter(Boolean).map((item) => {
  const index = item.indexOf("=");
  if (index < 0) return [decodeURIComponent(item.trim()), ""];
  return [decodeURIComponent(item.slice(0, index).trim()), decodeURIComponent(item.slice(index + 1).trim())];
}));
const cookieOptions = "HttpOnly; SameSite=Lax; Path=/; Max-Age=28800; Secure";
const makeSession = (prefix, data) => {
  const token = `${prefix}-${Date.now()}-${crypto.randomBytes(16).toString('hex')}`;
  sessions.set(token, { ...data, createdAt: Date.now(), lastSeenAt: Date.now() });
  return token;
};
const getSession = (req, name) => {
  const token = parseCookies(req)[name] || "";
  const session = sessions.get(token);
  if (!session) return undefined;
  if (Date.now() - (session.lastSeenAt || session.createdAt) > SESSION_TTL_MS) {
    sessions.delete(token);
    return undefined;
  }
  session.lastSeenAt = Date.now();
  return session;
};
const setSessionCookie = (res, name, token) => res.setHeader("Set-Cookie", `${name}=${encodeURIComponent(token)}; ${cookieOptions}`);
const clearSessionCookie = (res, name) => res.setHeader("Set-Cookie", `${name}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
const adminRoles = new Set(["superadmin", "admin"]);
const isAdminRole = (role) => adminRoles.has(role);
const frontendRoles = new Set(["employee", "admin", "superadmin"]);
const employeeColumns = "id,empid,name,department,designation,email,phone,joinDate,birthDate,salary,role,status,profileImage,managerId,createdAt,username,passwordHash";
const hrallySession = (req) => getSession(req, "hrally_session");
const requireHrAllyAuth = (req, res) => {
  const session = hrallySession(req);
  if (!session) {
    fail(res, "Authentication required", 401);
    return null;
  }
  return session;
};
const requireHrAllyAdmin = (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return null;
  if (!isAdminRole(session.role)) {
    fail(res, "Forbidden", 403);
    return null;
  }
  return session;
};
const requireHrAllySuperadmin = (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return null;
  if (session.role !== "superadmin") {
    fail(res, "Superadmin access required", 403);
    return null;
  }
  return session;
};
const audit = (req, action, entity = "", entityId = "", details = {}) => {
  const session = hrallySession(req) || {};
  try {
    run("INSERT INTO audit_logs (id,userId,userName,action,entity,entityId,details,timestamp) VALUES (?,?,?,?,?,?,?,?)",
      [genId("AUD"), session.id || "", session.name || session.username || "", action, entity, entityId, JSON.stringify(details), new Date().toISOString()]);
  } catch (error) {
    console.warn(`Audit log failed: ${error.message}`);
  }
};
const addTimeline = (employeeId, eventType, title, details = "", eventDate = todayStr()) => {
  if (!employeeId) return;
  try {
    run("INSERT INTO employee_timeline (id,employeeId,eventType,title,details,eventDate,createdAt) VALUES (?,?,?,?,?,?,?)",
      [genId("TIM"), employeeId, eventType, title, details, eventDate, new Date().toISOString()]);
  } catch (error) {
    console.warn(`Timeline write failed: ${error.message}`);
  }
};
const ensureLeaveBalances = (employeeId, year = String(new Date().getFullYear())) => {
  const defaults = { "Annual Leave": 18, "Sick Leave": 10, "Casual Leave": 7 };
  Object.entries(defaults).forEach(([type, allocated]) => {
    run("INSERT OR IGNORE INTO leave_balances (id,employeeId,type,allocated,used,remaining,year) VALUES (?,?,?,?,?,?,?)",
      [genId("LVB"), employeeId, type, allocated, 0, allocated, year]);
  });
};
const herallySession = (req) => getSession(req, "herally_session");
const requireHerAllyEmployee = (req, res) => {
  const session = herallySession(req);
  if (!session || session.role !== "employee") {
    res.redirect("/herally/login.html");
    return null;
  }
  return session;
};
const requireHerAllyHr = (req, res) => {
  const session = herallySession(req);
  if (!session || session.role !== "hr") {
    res.redirect("/herally/login.html");
    return null;
  }
  return session;
};
const requireOperationsAccess = (req, res) => {
  const hrAlly = hrallySession(req);
  if (hrAlly && isAdminRole(hrAlly.role)) return hrAlly;
  const herally = herallySession(req);
  if (herally && herally.role === "hr") return herally;
  fail(res, "Forbidden", hrAlly || herally ? 403 : 401);
  return null;
};
const herallyPublicPages = new Set(["start.html", "awareness.html", "quiz.html", "quiz.js", "result.html", "login.html", "register.html", "styles.css", "favicon.svg", "symptoms.html"]);
const herallyHrPages = new Set(["hr.html", "leave-history.html"]);
const hrAllyPublicAssets = new Set(["index.html", "forgot-password.html", "reset-password.html", "styles.css", "app.js", "favicon.svg"]);
const protectHrAllyStaticPages = (req, res, next) => {
  if (req.method !== "GET") return next();
  if (req.path === "/herally" || req.path.startsWith("/herally/")) return next();
  const page = path.basename(req.path);
  if (!page || !page.endsWith(".html") || hrAllyPublicAssets.has(page)) return next();
  const session = hrallySession(req);
  if (!session) return res.redirect("/login");
  const employeeOnly = page === "employee-portal.html";
  if (employeeOnly && session.role !== "employee") return res.redirect("/admin-dashboard.html");
  if (!employeeOnly && session.role === "employee" && !["announcements.html", "attendance.html", "payroll.html", "performance.html", "consultations.html", "documents.html", "leave-balances.html"].includes(page)) {
    return res.redirect("/employee-portal.html");
  }
  return next();
};
const herallyApi = async (pathName, req, res) => {
  const target = `http://localhost:${HERALLY_PORT}${pathName}${req.url.includes("?") ? `?${req.url.split("?")[1]}` : ""}`;
  const response = await fetch(target, {
    method: req.method,
    headers: { "Content-Type": "application/json" },
    body: ["GET", "HEAD"].includes(req.method) ? undefined : JSON.stringify(req.body || {})
  });
  const text = await response.text();
  res.status(response.status);
  const type = response.headers.get("content-type");
  if (type) res.type(type);
  return text;
};

const calcStatus = (clockIn, clockOut) => {
  if (!clockIn) return "Absent";
  if (clockOut && hoursBetween(clockIn, clockOut) < 4) return "Half Day";
  if (clockIn > "09:30") return "Late";
  return "Present";
};
const hoursBetween = (start, end) => {
  if (!start || !end) return 0;
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  if (![sh, sm, eh, em].every(Number.isFinite)) return 0;
  const startMinutes = sh * 60 + sm;
  let endMinutes = eh * 60 + em;
  if (endMinutes < startMinutes) endMinutes += 24 * 60;
  return Number(Math.max(0, (endMinutes - startMinutes) / 60).toFixed(2));
};

const stripPassword = (row) => {
  if (!row) return row;
  const { passwordHash, ...safe } = row;
  return safe;
};
const parseJson = (value, fallback) => {
  try {
    return JSON.parse(value || JSON.stringify(fallback));
  } catch (_error) {
    return fallback;
  }
};
const normalizeAnnouncement = (row) => row ? ({
  ...row,
  pinned: Boolean(row.pinned),
  archived: Boolean(row.archived),
  readBy: parseJson(row.readBy, [])
}) : row;
const normalizeRow = (table, row) => {
  if (!row) return row;
  if (table === "announcements") return normalizeAnnouncement(row);
  return row;
};
const validateTableBody = (table, body) => {
  if (table === "applicants" && body.email && !isEmail(body.email)) return "Valid email required";
  if (table === "jobs" && (body.deadline && !isDate(body.deadline) || body.postedDate && !isDate(body.postedDate))) return "Dates must use YYYY-MM-DD";
  if (table === "applicants" && body.appliedOn && !isDate(body.appliedOn)) return "appliedOn must use YYYY-MM-DD";
  if (table === "assets" && body.assignedOn && !isDate(body.assignedOn)) return "assignedOn must use YYYY-MM-DD";
  return "";
};
const tableColumns = {
  jobs: ["id", "title", "department", "type", "location", "description", "status", "postedDate", "deadline"],
  applicants: ["id", "jobId", "name", "email", "phone", "status", "resumeLink", "interviewDate", "mode", "notes", "appliedOn"],
  departments: ["id", "name", "headId", "head", "budget", "description"],
  announcements: ["id", "title", "body", "priority", "target", "department", "pinned", "archived", "createdAt", "readBy"],
  assets: ["id", "empId", "type", "name", "status", "assignedOn"]
};
const tableSort = {
  jobs: "postedDate DESC, title ASC",
  applicants: "appliedOn DESC, name ASC",
  departments: "name ASC",
  announcements: "pinned DESC, createdAt DESC",
  assets: "assignedOn DESC, name ASC"
};
const tableLimit = {
  jobs: 200,
  applicants: 500,
  departments: 200,
  announcements: 200,
  assets: 500
};
const prepareBody = (table, body) => {
  const prepared = { ...body };
  if (table === "announcements") {
    if (Object.prototype.hasOwnProperty.call(prepared, "pinned")) prepared.pinned = prepared.pinned ? 1 : 0;
    if (Object.prototype.hasOwnProperty.call(prepared, "archived")) prepared.archived = prepared.archived ? 1 : 0;
    if (Array.isArray(prepared.readBy)) prepared.readBy = JSON.stringify(prepared.readBy);
  }
  if (table === "performance" && prepared.ratings && typeof prepared.ratings === "object") {
    prepared.ratings = JSON.stringify(prepared.ratings);
  }
  return prepared;
};
const genUniqueId = (table, prefix) => {
  for (let i = 0; i < 8; i += 1) {
    const id = genId(prefix);
    if (!get(`SELECT id FROM ${table} WHERE id=?`, [id])) return id;
  }
  throw new Error(`Unable to generate ${prefix} id`);
};

const migrateJsonStores = () => {
  const dataDir = path.join(__dirname, "data");
  const migrations = [
    "employees",
    "departments",
    "attendance",
    "payroll",
    "jobs",
    "applicants",
    "performance",
    "announcements",
    "assets"
  ];
  migrations.forEach((table) => {
    const filePath = path.join(dataDir, `${table}.json`);
    if (!fs.existsSync(filePath)) return;
    try {
      const rows = JSON.parse(fs.readFileSync(filePath, "utf8"));
      if (!Array.isArray(rows)) return;
      rows.forEach((row) => {
        const prepared = prepareBody(table, row);
        const keys = tableColumns[table].filter((key) => Object.prototype.hasOwnProperty.call(prepared, key));
        if (!keys.length) return;
        run(`INSERT OR IGNORE INTO ${table} (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`, keys.map((key) => prepared[key]));
      });
    } catch (error) {
      console.warn(`JSON migration skipped for ${table}: ${error.message}`);
    }
  });
};

const startHerAlly = () => {
  if (process.env.START_HERALLY !== "true") return;
  if (!fs.existsSync(path.join(herAllyDir, "server.js"))) return;
  try {
    const child = spawn(process.execPath, ["server.js"], {
      cwd: herAllyDir,
      env: { ...process.env, PORT: String(HERALLY_PORT), HERALLY_STANDALONE: "1" },
      stdio: "ignore",
      windowsHide: true
    });
    child.unref();
  } catch (_) {}
};

const sendInterviewMail = async (applicant) => {
  if (!mailer) return;
  const key = `${applicant.id}:${applicant.interviewDate || ""}:${applicant.mode || ""}`;
  if (sendInterviewMail.sent.has(key)) return;
  try {
    await mailer.sendMail({
      from: process.env.SMTP_FROM || "hrally@company.com",
      to: applicant.email,
      subject: "Interview scheduled",
      text: `Hi ${applicant.name}, your interview is scheduled for ${applicant.interviewDate || "soon"} (${applicant.mode || "TBD"}).`
    });
    sendInterviewMail.sent.add(key);
  } catch (error) {
    console.warn(`Interview email failed for ${applicant.id}: ${error.message}`);
    throw error;
  }
};
sendInterviewMail.sent = new Set();

const syncApprovedHerAllyLeave = async (body = {}) => {
  if (body.status !== "Approved") return;
  try {
    const history = JSON.parse(await fs.promises.readFile(path.join(herAllyDir, "leaveHistory.json"), "utf8"));
    const item = history.find((entry) => entry.entryId === body.entryId || entry.id === body.id || entry.date === body.date && entry.empid === body.empid);
    if (!item || item.status !== "Approved") return;
    const employee = get("SELECT id FROM employees WHERE empid=? OR lower(username)=? OR lower(email)=? LIMIT 1", [item.empid || "", clean(item.user).toLowerCase(), clean(item.user).toLowerCase()]);
    if (!employee) return;
    const year = String(new Date(item.date || todayStr()).getFullYear());
    ensureLeaveBalances(employee.id, year);
    const reason = String(item.reason || "").toLowerCase();
    const type = reason.includes("sick") ? "Sick Leave" : reason.includes("casual") ? "Casual Leave" : "Annual Leave";
    const row = get("SELECT * FROM leave_balances WHERE employeeId=? AND type=? AND year=?", [employee.id, type, year]);
    if (!row) return;
    const used = Number(row.used || 0) + Number(item.days || item.duration || 1);
    run("UPDATE leave_balances SET used=?,remaining=? WHERE id=?", [used, Math.max(0, Number(row.allocated || 0) - used), row.id]);
    addTimeline(employee.id, "Leaves", `${type} approved`, `${item.date || ""} ${item.reason || ""}`.trim(), item.date || todayStr());
  } catch (error) {
    console.warn(`Leave balance sync skipped: ${error.message}`);
  }
};

app.use(protectHrAllyStaticPages);
app.use(express.static(publicDir));

app.get(["/", "/login"], (_req, res) => res.sendFile(path.join(publicDir, "index.html")));

app.post("/hr-ally/login", rateLimit("hr-ally-login", 10, 15 * 60 * 1000), async (req, res) => {
  const { username, password } = req.body || {};
  if (!hasText(username) || !hasText(password)) return fail(res, "Username/email and password required");
  const identity = clean(username).toLowerCase();
  const user = get(`SELECT ${employeeColumns} FROM employees WHERE lower(username)=? OR lower(email)=? LIMIT 1`, [identity, identity]);
  if (!user || !(await bcrypt.compare(password || "", user.passwordHash || ""))) return fail(res, "Invalid credentials", 401);
  if (user.status !== "Active") return fail(res, "Account is inactive", 403);
  const token = makeSession("hrally", { id: user.id, username: user.username, role: user.role, department: user.department, name: user.name });
  setSessionCookie(res, "hrally_session", token);
  ok(res, stripPassword(user));
});

app.get("/hr-ally/bootstrap-status", (_req, res) => {
  const count = get("SELECT COUNT(*) as c FROM employees").c;
  ok(res, { needsBootstrap: count === 0 });
});

app.post("/hr-ally/register", rateLimit("hr-ally-register", 8, 15 * 60 * 1000), async (req, res) => {
  const body = req.body || {};
  if (!body.name || !body.username || !body.password || !body.email) return fail(res, "Name, username, email and password required");
  if (!isEmail(body.email)) return fail(res, "Valid email required");
  if (!strongPassword(body.password)) return fail(res, "Password must be 8+ chars with uppercase, lowercase and number");
  if (body.joinDate && !isDate(body.joinDate)) return fail(res, "joinDate must use YYYY-MM-DD");
  const count = get("SELECT COUNT(*) as c FROM employees").c;
  const validAdminExists = count > 0 && get("SELECT id FROM employees WHERE role IN ('superadmin','admin') AND passwordHash != '' AND status='Active'");
  const creatorSession = validAdminExists ? requireHrAllyAdmin(req, res) : null;
  if (validAdminExists && !creatorSession) return;
  const role = !validAdminExists ? "superadmin" : (frontendRoles.has(body.role) ? body.role : "admin");
  const existing = get("SELECT id FROM employees WHERE username=? OR email=?", [clean(body.username), clean(body.email)]);
  if (existing) return fail(res, "User already exists");
  const empid = nextEmployeeDisplayId();
  if (get("SELECT id FROM employees WHERE empid=?", [empid])) return fail(res, "Employee ID already exists", 409);
  const internalId = genUniqueId("employees", "EMP");
  const hash = await bcrypt.hash(body.password, SALT_ROUNDS);
  run(`INSERT INTO employees (id,empid,name,department,designation,email,phone,joinDate,salary,role,status,profileImage,managerId,createdAt,username,passwordHash)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [internalId, empid, clean(body.name), body.department || "", body.designation || "Employee", clean(body.email), body.phone || "", body.joinDate || todayStr(), numberOr(body.salary, 0), role, "Active", "", body.managerId || "", todayStr(), clean(body.username), hash]);
  const created = get("SELECT * FROM employees WHERE id=?", [internalId]);
  ensureLeaveBalances(internalId);
  addTimeline(internalId, "Joined", "Employee joined", `${created.name} joined as ${created.designation}`, created.joinDate || todayStr());
  audit(req, "Employee created", "employees", internalId, { role });
  if (creatorSession) return ok(res, stripPassword(created));
  const token = makeSession("hrally", { id: created.id, username: created.username, role: created.role, department: created.department, name: created.name });
  setSessionCookie(res, "hrally_session", token);
  ok(res, stripPassword(created));
});

app.get("/hr-ally/me", (req, res) => {
  const session = hrallySession(req);
  if (session) {
    const user = get("SELECT * FROM employees WHERE id=?", [session.id]);
    if (user) return ok(res, stripPassword(user));
  }
  fail(res, "Authentication required", 401);
});
app.post("/hr-ally/logout", (req, res) => {
  const token = parseCookies(req).hrally_session;
  if (token) sessions.delete(token);
  clearSessionCookie(res, "hrally_session");
  ok(res, { loggedOut: true });
});

app.post("/hr-ally/password/forgot", rateLimit("hr-ally-forgot", 5, 15 * 60 * 1000), async (req, res) => {
  const identity = clean((req.body || {}).identity).toLowerCase();
  if (!identity) return fail(res, "Email or username required");
  const user = get("SELECT id,email,name FROM employees WHERE lower(email)=? OR lower(username)=? LIMIT 1", [identity, identity]);
  if (user) {
    const token = crypto.randomBytes(24).toString("hex");
    const otp = String(crypto.randomInt(100000, 1000000));
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const otpHash = crypto.createHash("sha256").update(otp).digest("hex");
    const expiresAt = Date.now() + 15 * 60 * 1000;
    const id = genId("RST");
    run("INSERT INTO password_resets (id,employeeId,tokenHash,otpHash,expiresAt,createdAt) VALUES (?,?,?,?,?,?)", [id, user.id, tokenHash, otpHash, expiresAt, Date.now()]);
    const link = `${req.protocol}://${req.headers.host}/reset-password.html?id=${encodeURIComponent(id)}&token=${encodeURIComponent(token)}`;
    if (mailer) {
      await mailer.sendMail({
        from: process.env.SMTP_FROM || "hrally@company.com",
        to: user.email,
        subject: "Reset your HR Ally password",
        text: `Use this reset link within 15 minutes: ${link}\nOTP: ${otp}`
      }).catch(() => {});
    }
    audit(req, "Password reset requested", "employees", user.id, {});
  }
  ok(res, { message: "If the account exists, a reset link or OTP has been issued." });
});

app.post("/hr-ally/password/reset", rateLimit("hr-ally-reset", 8, 15 * 60 * 1000), async (req, res) => {
  const body = req.body || {};
  if (!hasText(body.id) || !hasText(body.password)) return fail(res, "Reset id and new password required");
  if (!strongPassword(body.password)) return fail(res, "Password must be 8+ chars with uppercase, lowercase and number");
  const row = get("SELECT * FROM password_resets WHERE id=?", [clean(body.id)]);
  if (!row || row.usedAt || row.expiresAt < Date.now()) return fail(res, "Reset token expired or invalid", 400);
  const tokenHash = body.token ? crypto.createHash("sha256").update(clean(body.token)).digest("hex") : "";
  const otpHash = body.otp ? crypto.createHash("sha256").update(clean(body.otp)).digest("hex") : "";
  if (tokenHash !== row.tokenHash && otpHash !== row.otpHash) return fail(res, "Reset token or OTP invalid", 400);
  const hash = await bcrypt.hash(body.password, SALT_ROUNDS);
  run("UPDATE employees SET passwordHash=? WHERE id=?", [hash, row.employeeId]);
  run("UPDATE password_resets SET usedAt=? WHERE id=?", [Date.now(), row.id]);
  audit(req, "Password reset completed", "employees", row.employeeId, {});
  ok(res, { reset: true });
});

app.get("/hr-ally/employees", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  if (!isAdminRole(session.role)) return ok(res, all(`SELECT ${employeeColumns} FROM employees WHERE id=?`, [session.id]).map(stripPassword));
  const { q, department, role, status } = req.query;
  let sql = `SELECT ${employeeColumns} FROM employees WHERE 1=1`;
  const params = [];
  if (q) {
    sql += " AND (name LIKE ? OR empid LIKE ? OR email LIKE ? OR designation LIKE ?)";
    const lq = `%${q}%`;
    params.push(lq, lq, lq, lq);
  }
  if (department) { sql += " AND department=?"; params.push(department); }
  if (role) { sql += " AND role=?"; params.push(role); }
  if (status) { sql += " AND status=?"; params.push(status); }
  sql += " ORDER BY createdAt DESC, name ASC LIMIT 500";
  ok(res, all(sql, params).map(stripPassword));
});

app.get("/hr-ally/employees/:id", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  if (!isAdminRole(session.role) && session.id !== req.params.id) return fail(res, "Forbidden", 403);
  const emp = get(`SELECT ${employeeColumns} FROM employees WHERE id=?`, [req.params.id]);
  if (!emp) return fail(res, "Not found", 404);
  ok(res, stripPassword(emp));
});

app.post("/hr-ally/employees", async (req, res) => {
  const session = requireHrAllyAdmin(req, res);
  if (!session) return;
  const body = req.body || {};
  const missing = requireFields(body, ["name", "email", "department", "designation", "username", "password"]);
  if (missing.length) return fail(res, `${missing.join(", ")} required`);
  if (!isEmail(body.email)) return fail(res, "Valid email required");
  if (!strongPassword(body.password)) return fail(res, "Password must be 8+ chars with uppercase, lowercase and number");
  if (!isDate(body.joinDate) || !isDate(body.birthDate)) return fail(res, "Dates must use YYYY-MM-DD");
  const count = get("SELECT COUNT(*) as c FROM employees").c;
  const empid = body.empid || nextEmployeeDisplayId();
  const role = body.role === "superadmin" && session.role !== "superadmin" ? "admin" : (frontendRoles.has(body.role) ? body.role : "employee");
  if (get("SELECT id FROM employees WHERE username=? OR email=? OR empid=?", [clean(body.username), clean(body.email), empid])) return fail(res, "Duplicate username, email or employee ID", 409);
  const internalId = genUniqueId("employees", "EMP");
  const hash = await bcrypt.hash(body.password, SALT_ROUNDS);
  run(`INSERT INTO employees (id,empid,name,department,designation,email,phone,joinDate,birthDate,salary,role,status,profileImage,managerId,createdAt,username,passwordHash)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [internalId, empid, clean(body.name), clean(body.department), clean(body.designation), clean(body.email), body.phone || "", body.joinDate || todayStr(), body.birthDate || "", numberOr(body.salary, 0), role, body.status || "Active", body.profileImage || "", body.managerId || "", todayStr(), clean(body.username) || empid.toLowerCase(), hash]);
  ensureLeaveBalances(internalId);
  addTimeline(internalId, "Joined", "Employee joined", `${clean(body.name)} joined ${clean(body.department)}`, body.joinDate || todayStr());
  audit(req, "Employee created", "employees", internalId, { role, department: body.department });
  ok(res, stripPassword(get("SELECT * FROM employees WHERE id=?", [internalId])));
});

app.put("/hr-ally/employees/:id", async (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  if (!isAdminRole(session.role) && session.id !== req.params.id) return fail(res, "Forbidden", 403);
  const emp = get("SELECT * FROM employees WHERE id=?", [req.params.id]);
  if (!emp) return fail(res, "Not found", 404);
  const body = req.body || {};
  if (body.email && !isEmail(body.email)) return fail(res, "Valid email required");
  if (!isDate(body.joinDate) || !isDate(body.birthDate)) return fail(res, "Dates must use YYYY-MM-DD");
  if ((body.username && body.username !== emp.username) || (body.email && body.email !== emp.email)) {
    const duplicate = get("SELECT id FROM employees WHERE (username=? OR email=?) AND id!=?", [clean(body.username || emp.username), clean(body.email || emp.email), req.params.id]);
    if (duplicate) return fail(res, "Duplicate username or email", 409);
  }
  if (body.password && !strongPassword(body.password)) return fail(res, "Password must be 8+ chars with uppercase, lowercase and number");
  const hash = body.password ? await bcrypt.hash(body.password, SALT_ROUNDS) : emp.passwordHash;
  const role = isAdminRole(session.role) && frontendRoles.has(body.role) ? (body.role === "superadmin" && session.role !== "superadmin" ? emp.role : body.role) : emp.role;
  const status = isAdminRole(session.role) ? (body.status || emp.status) : emp.status;
  run("UPDATE employees SET name=?,department=?,designation=?,email=?,phone=?,joinDate=?,birthDate=?,salary=?,role=?,status=?,managerId=?,username=?,passwordHash=? WHERE id=?",
    [body.name || emp.name, body.department || emp.department, body.designation || emp.designation, clean(body.email || emp.email), body.phone ?? emp.phone, body.joinDate || emp.joinDate, body.birthDate ?? emp.birthDate ?? "", numberOr(body.salary, emp.salary), role, status, body.managerId ?? emp.managerId, clean(body.username || emp.username), hash, req.params.id]);
  if (body.department && body.department !== emp.department) addTimeline(emp.id, "Department Changes", "Department changed", `${emp.department || "Unassigned"} to ${body.department}`);
  if (Number(body.salary || emp.salary) !== Number(emp.salary)) addTimeline(emp.id, "Salary Revisions", "Salary revised", `${emp.salary} to ${body.salary}`);
  if (body.designation && body.designation !== emp.designation) addTimeline(emp.id, "Promotion", "Designation updated", `${emp.designation || "Employee"} to ${body.designation}`);
  audit(req, "Employee updated", "employees", emp.id, { fields: Object.keys(body) });
  ok(res, stripPassword(get("SELECT * FROM employees WHERE id=?", [req.params.id])));
});

app.delete("/hr-ally/employees/:id", (req, res) => {
  if (!requireHrAllyAdmin(req, res)) return;
  const emp = get("SELECT id FROM employees WHERE id=?", [req.params.id]);
  if (!emp) return fail(res, "Not found", 404);
  run("UPDATE employees SET status='Inactive' WHERE id=?", [req.params.id]);
  audit(req, "Employee updated", "employees", req.params.id, { status: "Inactive" });
  ok(res, stripPassword(get("SELECT * FROM employees WHERE id=?", [req.params.id])));
});

app.post("/hr-ally/attendance/clockin", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  const body = req.body || {};
  if (!hasText(body.empId)) return fail(res, "empId required");
  if (!isAdminRole(session.role) && session.id !== body.empId) return fail(res, "Forbidden", 403);
  const emp = get("SELECT * FROM employees WHERE id=?", [body.empId]);
  if (!emp) return fail(res, "Employee not found", 404);
  const d = todayStr();
  if (get("SELECT id FROM attendance WHERE empId=? AND clockIn!='' AND clockOut=''", [emp.id])) return fail(res, "Please clock out before starting a new shift");
  if (get("SELECT id FROM attendance WHERE empId=? AND date=? AND clockIn!=''", [emp.id, d])) return fail(res, "Already clocked in today");
  const now = new Date().toTimeString().slice(0, 5);
  const rowId = genId("ATT");
  run("INSERT INTO attendance (id,empId,name,department,date,clockIn,clockOut,hours,status) VALUES (?,?,?,?,?,?,?,?,?)",
    [rowId, emp.id, emp.name, emp.department, d, now, "", 0, calcStatus(now)]);
  ok(res, get("SELECT * FROM attendance WHERE id=?", [rowId]));
});

app.post("/hr-ally/attendance/clockout", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  const body = req.body || {};
  if (!hasText(body.empId)) return fail(res, "empId required");
  if (!isAdminRole(session.role) && session.id !== body.empId) return fail(res, "Forbidden", 403);
  const row = get("SELECT * FROM attendance WHERE empId=? AND clockIn!='' AND clockOut='' ORDER BY date DESC LIMIT 1", [body.empId]);
  if (!row) return fail(res, "Clock-in not found", 404);
  const clockOut = new Date().toTimeString().slice(0, 5);
  if (row.date === todayStr() && clockOut < row.clockIn) return fail(res, "Clock-out cannot be earlier than clock-in on the same day");
  const hours = hoursBetween(row.clockIn, clockOut);
  if (hours <= 0) return fail(res, "Invalid clock-out time");
  const status = calcStatus(row.clockIn, clockOut);
  run("UPDATE attendance SET clockOut=?,hours=?,status=? WHERE id=?", [clockOut, hours, status, row.id]);
  ok(res, get("SELECT * FROM attendance WHERE id=?", [row.id]));
});

app.get("/hr-ally/attendance", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  const { from, to, department, empId } = req.query;
  let sql = "SELECT * FROM attendance WHERE 1=1";
  const params = [];
  if (from) { sql += " AND date>=?"; params.push(from); }
  if (to) { sql += " AND date<=?"; params.push(to); }
  if (department) { sql += " AND department=?"; params.push(department); }
  if (!isAdminRole(session.role)) { sql += " AND empId=?"; params.push(session.id); }
  else if (empId) { sql += " AND empId=?"; params.push(empId); }
  sql += " ORDER BY date DESC LIMIT 500";
  ok(res, all(sql, params));
});

app.put("/hr-ally/attendance/:id", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  const row = get("SELECT * FROM attendance WHERE id=?", [req.params.id]);
  if (!row) return fail(res, "Not found", 404);
  if (!isAdminRole(session.role) && session.id !== row.empId) return fail(res, "Forbidden", 403);
  const body = req.body || {};
  const clockIn = body.clockIn ?? row.clockIn;
  const clockOut = body.clockOut ?? row.clockOut;
  if (!isTime(clockIn) || !isTime(clockOut)) return fail(res, "Clock times must use HH:mm");
  const hours = hoursBetween(clockIn, clockOut);
  if (clockIn && clockOut && hours <= 0) return fail(res, "Invalid attendance duration");
  const status = body.status || calcStatus(clockIn, clockOut);
  run("UPDATE attendance SET clockIn=?,clockOut=?,hours=?,status=? WHERE id=?", [clockIn, clockOut, hours, status, row.id]);
  ok(res, get("SELECT * FROM attendance WHERE id=?", [row.id]));
});

app.get("/hr-ally/attendance/summary/:empId", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  if (!isAdminRole(session.role) && session.id !== req.params.empId) return fail(res, "Forbidden", 403);
  const month = req.query.month || monthStr();
  const rows = all("SELECT * FROM attendance WHERE empId=? AND date LIKE ?", [req.params.empId, `${month}%`]);
  const present = rows.filter((r) => ["Present", "Late"].includes(r.status)).length;
  ok(res, { month, total: rows.length, present, percent: rows.length ? Math.round((present / rows.length) * 100) : 0 });
});

app.get("/hr-ally/payroll", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  const { month, empId, status } = req.query;
  let sql = "SELECT * FROM payroll WHERE 1=1";
  const params = [];
  if (month) { sql += " AND month=?"; params.push(month); }
  if (!isAdminRole(session.role)) { sql += " AND empId=?"; params.push(session.id); }
  else if (empId) { sql += " AND empId=?"; params.push(empId); }
  if (status) { sql += " AND status=?"; params.push(status); }
  sql += " ORDER BY month DESC, name ASC LIMIT 500";
  ok(res, all(sql, params));
});

app.post("/hr-ally/payroll/generate", (req, res) => {
  if (!requireHrAllyAdmin(req, res)) return;
  const body = req.body || {};
  const month = body.month || monthStr();
  if (!isMonth(month)) return fail(res, "month must use YYYY-MM");
  const employees = all("SELECT * FROM employees WHERE status!='Inactive'");
  const targets = body.empId ? employees.filter((e) => e.id === body.empId) : employees;
  if (body.empId && targets.length === 0) return fail(res, "Employee not found", 404);
  const existing = new Set(all("SELECT empId FROM payroll WHERE month=?", [month]).map((r) => r.empId));
  const stmt = db.prepare("INSERT OR IGNORE INTO payroll (id,empId,name,month,basic,hra,travel,pfDeduction,taxDeduction,netPay,status,paidOn) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
  const generated = [];
  db.transaction(() => {
    targets.filter((emp) => !existing.has(emp.id)).forEach((emp) => {
      const basic = Math.round(emp.salary * 0.6);
      const hra = Math.round(emp.salary * 0.2);
      const travel = Math.round(emp.salary * 0.1);
      const pf = Math.round(basic * 0.12);
      const tax = Math.round(emp.salary > 100000 ? emp.salary * 0.08 : emp.salary * 0.04);
      const net = basic + hra + travel - pf - tax;
      const rowId = genUniqueId("payroll", "PAY");
      stmt.run([rowId, emp.id, emp.name, month, basic, hra, travel, pf, tax, net, "Pending", ""]);
      generated.push(get("SELECT * FROM payroll WHERE id=?", [rowId]));
    });
  })();
  audit(req, "Payroll generated", "payroll", month, { count: generated.length });
  ok(res, generated);
});

app.put("/hr-ally/payroll/:id/status", (req, res) => {
  if (!requireHrAllyAdmin(req, res)) return;
  const row = get("SELECT * FROM payroll WHERE id=?", [req.params.id]);
  if (!row) return fail(res, "Not found", 404);
  const status = validateChoice((req.body || {}).status || row.status, ["Pending", "Processing", "Paid"], row.status);
  run("UPDATE payroll SET status=?,paidOn=? WHERE id=?", [status, status === "Paid" ? todayStr() : "", req.params.id]);
  audit(req, "Payroll modified", "payroll", row.id, { status });
  ok(res, get("SELECT * FROM payroll WHERE id=?", [req.params.id]));
});

app.get("/hr-ally/payroll/:id/slip", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  const r = get("SELECT * FROM payroll WHERE id=?", [req.params.id]);
  if (!r) return res.status(404).send("Not found");
  if (!isAdminRole(session.role) && session.id !== r.empId) return res.status(403).send("Forbidden");
  res.type("html").send(`<!doctype html><html><head><title>Payslip</title><style>body{font-family:Inter,Arial;padding:40px}.slip{max-width:720px;margin:auto;border:1px solid #ddd;border-radius:20px;padding:32px}td{padding:10px;border-bottom:1px solid #eee}.total{font-weight:800}</style></head><body><section class="slip"><h1>Payslip</h1><p>${htmlEsc(r.name)} (${htmlEsc(r.empId)}) - ${htmlEsc(r.month)}</p><table width="100%"><tr><td>Basic</td><td>${htmlEsc(r.basic)}</td></tr><tr><td>HRA</td><td>${htmlEsc(r.hra)}</td></tr><tr><td>Travel</td><td>${htmlEsc(r.travel)}</td></tr><tr><td>PF</td><td>-${htmlEsc(r.pfDeduction)}</td></tr><tr><td>Tax</td><td>-${htmlEsc(r.taxDeduction)}</td></tr><tr class="total"><td>Net Pay</td><td>${htmlEsc(r.netPay)}</td></tr></table><script>window.print()</script></section></body></html>`);
});

app.get("/hr-ally/payroll/:id/pdf", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  const r = get("SELECT * FROM payroll WHERE id=?", [req.params.id]);
  if (!r) return fail(res, "Not found", 404);
  if (!isAdminRole(session.role) && session.id !== r.empId) return fail(res, "Forbidden", 403);
  audit(req, "Payslip PDF generated", "payroll", r.id, {});
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="payslip-${r.month}-${r.empId}.pdf"`);
  const doc = new PDFDocument({ size: "A4", margin: 50 });
  doc.pipe(res);
  doc.rect(0, 0, doc.page.width, 92).fill("#0f172a");
  doc.fillColor("#ffffff").fontSize(24).font("Helvetica-Bold").text("DataHat Technologies", 50, 28);
  doc.fontSize(12).font("Helvetica").text("HR Ally - Official Payroll Payslip", 50, 62);
  doc.fillColor("#0f172a").fontSize(20).font("Helvetica-Bold").text("Payslip", 50, 122);
  doc.fontSize(11).font("Helvetica").fillColor("#475569")
    .text(`Employee: ${r.name || "-"}`, 50, 160)
    .text(`Employee ID: ${r.empId || "-"}`, 50, 180)
    .text(`Month: ${r.month || "-"}`, 50, 200)
    .text(`Status: ${r.status || "Pending"}`, 50, 220);
  const drawBox = (x, y, title, rows) => {
    doc.roundedRect(x, y, 230, 160, 8).strokeColor("#e2e8f0").stroke();
    doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(14).text(title, x + 16, y + 16);
    let offset = y + 48;
    rows.forEach(([label, value]) => {
      doc.fillColor("#475569").font("Helvetica").fontSize(11).text(label, x + 16, offset);
      doc.fillColor("#0f172a").font("Helvetica-Bold").text(`Rs. ${Math.round(Number(value || 0)).toLocaleString("en-IN")}`, x + 126, offset, { width: 86, align: "right" });
      offset += 26;
    });
  };
  drawBox(50, 270, "Earnings", [["Basic", r.basic], ["HRA", r.hra], ["Travel", r.travel], ["Gross", Number(r.basic || 0) + Number(r.hra || 0) + Number(r.travel || 0)]]);
  drawBox(315, 270, "Deductions", [["PF", r.pfDeduction], ["Tax", r.taxDeduction], ["Total", Number(r.pfDeduction || 0) + Number(r.taxDeduction || 0)]]);
  doc.roundedRect(50, 470, 495, 70, 8).fill("#eef2ff");
  doc.fillColor("#4f46e5").font("Helvetica-Bold").fontSize(14).text("Net Pay", 70, 492);
  doc.fontSize(24).text(`Rs. ${Math.round(Number(r.netPay || 0)).toLocaleString("en-IN")}`, 70, 512);
  doc.fillColor("#64748b").font("Helvetica").fontSize(9).text("This is a computer-generated payslip from DataHat Technologies HRMS v1.0.0.", 50, 760, { align: "center" });
  doc.end();
});

const crud = (table, prefix, required = []) => {
  app.get(`/hr-ally/${table}`, (req, res) => {
    const session = requireHrAllyAuth(req, res);
    if (!session) return;
    if (!isAdminRole(session.role) && !["announcements"].includes(table)) return fail(res, "Forbidden", 403);
    ok(res, all(`SELECT * FROM ${table} ORDER BY ${tableSort[table]} LIMIT ${tableLimit[table]}`).map((row) => normalizeRow(table, row)));
  });

  app.post(`/hr-ally/${table}`, (req, res) => {
    if (!requireHrAllyAdmin(req, res)) return;
    const input = req.body || {};
    const missing = requireFields(input, required);
    if (missing.length) return fail(res, `${missing.join(", ")} required`);
    const validationError = validateTableBody(table, input);
    if (validationError) return fail(res, validationError);
    const rowId = input.id || genUniqueId(table, prefix);
    const body = prepareBody(table, { ...input, id: rowId });
    const keys = tableColumns[table].filter((key) => Object.prototype.hasOwnProperty.call(body, key));
    const info = run(`INSERT OR IGNORE INTO ${table} (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`, keys.map((key) => body[key]));
    if (info.changes === 0) return fail(res, "Record already exists", 409);
    if (table === "jobs") audit(req, "Job posted", table, rowId, { title: body.title });
    if (table === "assets" && body.empId) {
      audit(req, "Asset assigned", table, rowId, { empId: body.empId });
      addTimeline(body.empId, "Assets Assigned", "Asset assigned", `${body.type || "Asset"}: ${body.name || rowId}`);
    }
    const created = normalizeRow(table, get(`SELECT * FROM ${table} WHERE id=?`, [rowId]));
    if (table === "applicants" && created.interviewDate) {
      sendInterviewMail(created).catch((error) => audit(req, "Interview email failed", table, rowId, { error: error.message }));
    }
    ok(res, created);
  });

  app.put(`/hr-ally/${table}/:id`, (req, res) => {
    if (!requireHrAllyAdmin(req, res)) return;
    const row = get(`SELECT * FROM ${table} WHERE id=?`, [req.params.id]);
    if (!row) return fail(res, "Not found", 404);
    const validationError = validateTableBody(table, req.body || {});
    if (validationError) return fail(res, validationError);
    const body = prepareBody(table, req.body || {});
    const keys = tableColumns[table].filter((key) => key !== "id" && Object.prototype.hasOwnProperty.call(body, key));
    if (keys.length) run(`UPDATE ${table} SET ${keys.map((key) => `${key}=?`).join(",")} WHERE id=?`, [...keys.map((key) => body[key]), req.params.id]);
    const updated = normalizeRow(table, get(`SELECT * FROM ${table} WHERE id=?`, [req.params.id]));
    if (table === "applicants" && req.body.interviewDate && (req.body.interviewDate !== row.interviewDate || req.body.mode !== row.mode)) {
      sendInterviewMail(updated).catch((error) => audit(req, "Interview email failed", table, req.params.id, { error: error.message }));
    }
    if (table === "applicants" && req.body.status === "Hired" && row.status !== "Hired") audit(req, "Applicant hired", table, req.params.id, { name: row.name });
    if (table === "assets" && req.body.empId && req.body.empId !== row.empId) {
      audit(req, "Asset assigned", table, req.params.id, { empId: req.body.empId });
      addTimeline(req.body.empId, "Assets Assigned", "Asset assigned", `${updated.type || "Asset"}: ${updated.name || req.params.id}`);
    }
    ok(res, updated);
  });

  app.delete(`/hr-ally/${table}/:id`, (req, res) => {
    if (!requireHrAllyAdmin(req, res)) return;
    const info = run(`DELETE FROM ${table} WHERE id=?`, [req.params.id]);
    ok(res, { deleted: info.changes > 0 });
  });
};

crud("jobs", "JOB", ["title", "department"]);
crud("applicants", "APP", ["name", "email", "jobId"]);
crud("departments", "DEP", ["name"]);
crud("announcements", "ANN", ["title", "body"]);
crud("assets", "AST", ["type", "name"]);

app.get("/hr-ally/consultations", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  const rows = isAdminRole(session.role)
    ? all("SELECT c.*, e.name employeeName FROM consultations c LEFT JOIN employees e ON e.id=c.employeeId ORDER BY updatedAt DESC LIMIT 500")
    : all("SELECT c.*, e.name employeeName FROM consultations c LEFT JOIN employees e ON e.id=c.employeeId WHERE c.employeeId=? ORDER BY updatedAt DESC LIMIT 100", [session.id]);
  ok(res, rows);
});

app.post("/hr-ally/consultations", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  const body = req.body || {};
  const missing = requireFields(body, ["subject", "category", "description"]);
  if (missing.length) return fail(res, `${missing.join(", ")} required`);
  const id = genUniqueId("consultations", "CON");
  const status = "Open";
  const priority = validateChoice(body.priority || "Medium", ["Low", "Medium", "High", "Critical"], "Medium");
  run("INSERT INTO consultations (id,employeeId,subject,category,description,status,assignedTo,priority,createdAt,updatedAt) VALUES (?,?,?,?,?,?,?,?,?,?)",
    [id, session.id, clean(body.subject), clean(body.category), clean(body.description), status, "", priority, new Date().toISOString(), new Date().toISOString()]);
  run("INSERT INTO consultation_messages (id,consultationId,authorId,authorRole,message,createdAt) VALUES (?,?,?,?,?,?)",
    [genId("MSG"), id, session.id, session.role, clean(body.description), new Date().toISOString()]);
  audit(req, "Consultation created", "consultations", id, { category: body.category, priority });
  ok(res, get("SELECT * FROM consultations WHERE id=?", [id]));
});

app.get("/hr-ally/consultations/:id/messages", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  const row = get("SELECT * FROM consultations WHERE id=?", [req.params.id]);
  if (!row) return fail(res, "Not found", 404);
  if (!isAdminRole(session.role) && row.employeeId !== session.id) return fail(res, "Forbidden", 403);
  ok(res, all("SELECT * FROM consultation_messages WHERE consultationId=? ORDER BY createdAt ASC", [row.id]));
});

app.post("/hr-ally/consultations/:id/messages", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  const row = get("SELECT * FROM consultations WHERE id=?", [req.params.id]);
  if (!row) return fail(res, "Not found", 404);
  if (!isAdminRole(session.role) && row.employeeId !== session.id) return fail(res, "Forbidden", 403);
  const message = clean((req.body || {}).message);
  if (!message) return fail(res, "Message required");
  const id = genId("MSG");
  run("INSERT INTO consultation_messages (id,consultationId,authorId,authorRole,message,createdAt) VALUES (?,?,?,?,?,?)",
    [id, row.id, session.id, session.role, message, new Date().toISOString()]);
  const nextStatus = row.status === "Closed" ? "Open" : row.status;
  run("UPDATE consultations SET status=?,updatedAt=? WHERE id=?", [nextStatus, new Date().toISOString(), row.id]);
  audit(req, "Consultation response added", "consultations", row.id, {});
  ok(res, get("SELECT * FROM consultation_messages WHERE id=?", [id]));
});

app.put("/hr-ally/consultations/:id", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  const row = get("SELECT * FROM consultations WHERE id=?", [req.params.id]);
  if (!row) return fail(res, "Not found", 404);
  const body = req.body || {};
  const allowedStatus = ["Open", "Under Review", "In Progress", "Resolved", "Closed"];
  if (!isAdminRole(session.role)) {
    if (row.employeeId !== session.id) return fail(res, "Forbidden", 403);
    const status = body.status === "Closed" ? "Closed" : row.status;
    run("UPDATE consultations SET status=?,updatedAt=? WHERE id=?", [status, new Date().toISOString(), row.id]);
  } else {
    const status = validateChoice(body.status || row.status, allowedStatus, row.status);
    const assignedTo = body.assignedTo ?? row.assignedTo;
    const priority = validateChoice(body.priority || row.priority, ["Low", "Medium", "High", "Critical"], row.priority);
    run("UPDATE consultations SET status=?,assignedTo=?,priority=?,updatedAt=? WHERE id=?", [status, assignedTo, priority, new Date().toISOString(), row.id]);
    audit(req, "Consultation updated", "consultations", row.id, { status, assignedTo, priority });
    if (status === "Resolved") audit(req, "Consultation resolved", "consultations", row.id, {});
  }
  ok(res, get("SELECT * FROM consultations WHERE id=?", [row.id]));
});

app.get("/hr-ally/documents", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  const empId = req.query.employeeId || session.id;
  if (!isAdminRole(session.role) && empId !== session.id) return fail(res, "Forbidden", 403);
  const rows = isAdminRole(session.role) && !req.query.employeeId
    ? all("SELECT d.id,d.employeeId,d.type,d.fileName,d.mimeType,d.status,d.reviewedBy,d.uploadedAt,d.reviewedAt,d.notes,e.name employeeName FROM employee_documents d LEFT JOIN employees e ON e.id=d.employeeId ORDER BY uploadedAt DESC LIMIT 500")
    : all("SELECT id,employeeId,type,fileName,mimeType,status,reviewedBy,uploadedAt,reviewedAt,notes FROM employee_documents WHERE employeeId=? ORDER BY uploadedAt DESC", [empId]);
  ok(res, rows);
});

app.post("/hr-ally/documents", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  const body = req.body || {};
  const employeeId = isAdminRole(session.role) && body.employeeId ? body.employeeId : session.id;
  const missing = requireFields(body, ["type", "fileName", "content"]);
  if (missing.length) return fail(res, `${missing.join(", ")} required`);
  const type = validateChoice(body.type, ["Resume", "Certificates", "ID Documents", "Offer Letters", "PAN", "Aadhaar", "Offer Letter", "Experience Letters"], "Resume");
  const id = genUniqueId("employee_documents", "DOC");
  run("INSERT INTO employee_documents (id,employeeId,type,fileName,mimeType,content,status,uploadedAt) VALUES (?,?,?,?,?,?,?,?)",
    [id, employeeId, type, clean(body.fileName), clean(body.mimeType), body.content, "Pending Review", new Date().toISOString()]);
  audit(req, "Employee document uploaded", "employee_documents", id, { type });
  ok(res, get("SELECT id,employeeId,type,fileName,mimeType,status,uploadedAt FROM employee_documents WHERE id=?", [id]));
});

app.get("/hr-ally/documents/:id/download", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  const row = get("SELECT * FROM employee_documents WHERE id=?", [req.params.id]);
  if (!row) return fail(res, "Not found", 404);
  if (!isAdminRole(session.role) && row.employeeId !== session.id) return fail(res, "Forbidden", 403);
  const base64 = String(row.content || "").split(",").pop();
  res.setHeader("Content-Type", row.mimeType || "application/octet-stream");
  res.setHeader("Content-Disposition", `attachment; filename="${String(row.fileName).replace(/"/g, "")}"`);
  res.send(Buffer.from(base64, "base64"));
});

app.put("/hr-ally/documents/:id", (req, res) => {
  const session = requireHrAllyAdmin(req, res);
  if (!session) return;
  const row = get("SELECT * FROM employee_documents WHERE id=?", [req.params.id]);
  if (!row) return fail(res, "Not found", 404);
  const status = validateChoice((req.body || {}).status || row.status, ["Pending Review", "Approved", "Needs Update", "Rejected"], row.status);
  run("UPDATE employee_documents SET status=?,reviewedBy=?,reviewedAt=?,notes=? WHERE id=?",
    [status, session.id, new Date().toISOString(), (req.body || {}).notes ?? row.notes, row.id]);
  audit(req, "Employee document reviewed", "employee_documents", row.id, { status });
  ok(res, get("SELECT id,employeeId,type,fileName,mimeType,status,reviewedBy,uploadedAt,reviewedAt,notes FROM employee_documents WHERE id=?", [row.id]));
});

app.get("/hr-ally/leave-balances", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  const year = clean(req.query.year) || String(new Date().getFullYear());
  const empId = req.query.employeeId || session.id;
  if (!isAdminRole(session.role) && empId !== session.id) return fail(res, "Forbidden", 403);
  const employees = isAdminRole(session.role) && !req.query.employeeId ? all("SELECT id FROM employees WHERE status!='Inactive'") : [{ id: empId }];
  employees.forEach((emp) => ensureLeaveBalances(emp.id, year));
  const rows = isAdminRole(session.role) && !req.query.employeeId
    ? all("SELECT b.*, e.name employeeName FROM leave_balances b LEFT JOIN employees e ON e.id=b.employeeId WHERE year=? ORDER BY e.name,type", [year])
    : all("SELECT * FROM leave_balances WHERE employeeId=? AND year=? ORDER BY type", [empId, year]);
  ok(res, rows);
});

app.put("/hr-ally/leave-balances/:id", (req, res) => {
  if (!requireHrAllyAdmin(req, res)) return;
  const row = get("SELECT * FROM leave_balances WHERE id=?", [req.params.id]);
  if (!row) return fail(res, "Not found", 404);
  const allocated = numberOr((req.body || {}).allocated, row.allocated);
  const used = numberOr((req.body || {}).used, row.used);
  if (used > allocated) return fail(res, 'Used cannot exceed allocated', 400);
  run("UPDATE leave_balances SET allocated=?,used=?,remaining=? WHERE id=?", [allocated, used, Math.max(0, allocated - used), row.id]);
  audit(req, "Leave balance updated", "leave_balances", row.id, { allocated, used });
  ok(res, get("SELECT * FROM leave_balances WHERE id=?", [row.id]));
});

app.get("/hr-ally/employees/:id/timeline", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  if (!isAdminRole(session.role) && session.id !== req.params.id) return fail(res, "Forbidden", 403);
  ok(res, all("SELECT * FROM employee_timeline WHERE employeeId=? ORDER BY eventDate DESC, createdAt DESC LIMIT 200", [req.params.id]));
});

app.post("/hr-ally/employees/:id/timeline", (req, res) => {
  if (!requireHrAllyAdmin(req, res)) return;
  const emp = get("SELECT id FROM employees WHERE id=?", [req.params.id]);
  if (!emp) return fail(res, "Employee not found", 404);
  const body = req.body || {};
  if (!hasText(body.title)) return fail(res, "Title required");
  addTimeline(emp.id, body.eventType || "Employee History", clean(body.title), clean(body.details), body.eventDate || todayStr());
  audit(req, "Employee timeline updated", "employee_timeline", emp.id, { title: body.title });
  ok(res, all("SELECT * FROM employee_timeline WHERE employeeId=? ORDER BY eventDate DESC, createdAt DESC LIMIT 200", [emp.id]));
});

app.get("/hr-ally/audit-logs", (req, res) => {
  if (!requireHrAllySuperadmin(req, res)) return;
  const limit = Math.min(Number(req.query.limit) || 500, 1000);
  ok(res, all("SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT ?", [limit]).map((row) => ({ ...row, details: parseJson(row.details, {}) })));
});

app.get("/hr-ally/performance", (_req, res) => {
  const session = requireHrAllyAuth(_req, res);
  if (!session) return;
  const rows = isAdminRole(session.role)
    ? all("SELECT * FROM performance ORDER BY createdAt DESC LIMIT 500")
    : all("SELECT * FROM performance WHERE empId=? ORDER BY createdAt DESC LIMIT 100", [session.id]);
  ok(res, rows.map((r) => ({ ...r, ratings: parseJson(r.ratings, {}) })));
});
app.post("/hr-ally/performance", (req, res) => {
  if (!requireHrAllyAdmin(req, res)) return;
  const body = req.body || {};
  if (!hasText(body.empId)) return fail(res, "empId required");
  const emp = get("SELECT id FROM employees WHERE id=?", [body.empId]);
  if (!emp) return fail(res, "Employee not found", 404);
  const ratings = body.ratings || {};
  if (typeof ratings !== "object" || Array.isArray(ratings)) return fail(res, "ratings must be an object");
  const vals = Object.values(ratings).map(Number).filter(Boolean);
  const overall = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : 0;
  const rowId = genId("REV");
  run("INSERT INTO performance (id,cycle,empId,name,managerId,ratings,overall,status,feedback,createdAt) VALUES (?,?,?,?,?,?,?,?,?,?)",
    [rowId, body.cycle || "", body.empId || "", body.name || "", body.managerId || "", JSON.stringify(ratings), overall, "Submitted", body.feedback || "", todayStr()]);
  const row = get("SELECT * FROM performance WHERE id=?", [rowId]);
  ok(res, { ...row, ratings: parseJson(row.ratings, {}) });
});
app.get("/hr-ally/performance/employee/:empId", (req, res) => {
  const session = requireHrAllyAuth(req, res);
  if (!session) return;
  if (!isAdminRole(session.role) && session.id !== req.params.empId) return fail(res, "Forbidden", 403);
  ok(res, all("SELECT * FROM performance WHERE empId=? ORDER BY createdAt DESC LIMIT 100", [req.params.empId]).map((r) => ({ ...r, ratings: parseJson(r.ratings, {}) })));
});
app.put("/hr-ally/performance/:id", (req, res) => {
  if (!requireHrAllyAdmin(req, res)) return;
  const row = get("SELECT * FROM performance WHERE id=?", [req.params.id]);
  if (!row) return fail(res, "Not found", 404);
  const body = req.body || {};
  if (body.ratings && (typeof body.ratings !== "object" || Array.isArray(body.ratings))) return fail(res, "ratings must be an object");
  const ratings = body.ratings ? JSON.stringify(body.ratings) : row.ratings;
  const parsedRatings = parseJson(ratings, {});
  const vals = Object.values(parsedRatings).map(Number).filter((value) => !Number.isNaN(value));
  const overall = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : 0;
  run("UPDATE performance SET cycle=?,empId=?,name=?,ratings=?,overall=?,status=?,feedback=? WHERE id=?",
    [body.cycle || row.cycle, body.empId || row.empId, body.name || row.name, ratings, overall, body.status || row.status, body.feedback || row.feedback, req.params.id]);
  const updated = get("SELECT * FROM performance WHERE id=?", [req.params.id]);
  ok(res, { ...updated, ratings: parseJson(updated.ratings, {}) });
});

app.get("/hr-ally/reports/overview", (_req, res) => {
  if (!requireHrAllyAdmin(_req, res)) return;
  const active = all("SELECT * FROM employees WHERE status!='Inactive'");
  const last300 = all("SELECT * FROM attendance ORDER BY date DESC LIMIT 300");
  const attendanceRate = last300.length ? Math.round((last300.filter((r) => ["Present", "Late"].includes(r.status)).length / last300.length) * 100) : 0;
  const currentMonth = monthStr();
  const currentPayroll = all("SELECT netPay FROM payroll WHERE month=?", [currentMonth]).reduce((s, r) => s + r.netPay, 0);
  const openPositions = get("SELECT COUNT(*) as c FROM jobs WHERE status='Open'").c;
  const trendRows = all("SELECT date, status FROM attendance ORDER BY date DESC LIMIT 300").reverse();
  const byDate = {};
  trendRows.forEach((r) => { byDate[r.date] = (byDate[r.date] || 0) + (["Present", "Late"].includes(r.status) ? 1 : 0); });
  const departmentHeadcount = {};
  active.forEach((r) => { departmentHeadcount[r.department] = (departmentHeadcount[r.department] || 0) + 1; });
  const payrollByMonth = {};
  all("SELECT month, netPay FROM payroll ORDER BY month DESC LIMIT 1000").forEach((r) => { payrollByMonth[r.month] = (payrollByMonth[r.month] || 0) + r.netPay; });
  const leaveByType = {};
  all("SELECT type, used FROM leave_balances").forEach((r) => { leaveByType[r.type] = (leaveByType[r.type] || 0) + Number(r.used || 0); });
  const hiringByStage = {};
  all("SELECT status FROM applicants").forEach((r) => { hiringByStage[r.status] = (hiringByStage[r.status] || 0) + 1; });
  const consultationByStatus = {};
  all("SELECT status FROM consultations").forEach((r) => { consultationByStatus[r.status] = (consultationByStatus[r.status] || 0) + 1; });
  const openConsultations = get("SELECT COUNT(*) as c FROM consultations WHERE status NOT IN ('Resolved','Closed')").c;
  const pendingLeaves = get("SELECT COUNT(*) as c FROM leave_balances WHERE remaining < allocated").c;
  const upcomingInterviews = get("SELECT COUNT(*) as c FROM applicants WHERE interviewDate!='' AND status IN ('Interview','Screening')").c;
  ok(res, { totalEmployees: active.length, attendanceRate, payrollThisMonth: currentPayroll, openPositions, attendanceTrend: Object.values(byDate).slice(-30), departmentHeadcount, payrollByMonth, leaveByType, hiringByStage, consultationByStatus, openConsultations, pendingLeaves, upcomingInterviews });
});

app.get("/hr-ally/herally/summary", async (_req, res) => {
  if (!requireHrAllyAdmin(_req, res)) return;
  const base = `http://localhost:${HERALLY_PORT}`;
  try {
    try {
      const [leaves, consults] = await Promise.all([
        fetch(`${base}/leave-requests`).then((r) => r.ok ? r.json() : Promise.reject(new Error("Leave service unavailable"))),
        fetch(`${base}/consult-data`).then((r) => r.ok ? r.json() : Promise.reject(new Error("Consult service unavailable")))
      ]);
      ok(res, {
        pendingLeaves: leaves.filter((item) => (item.status || "Pending") === "Pending").length,
        pendingConsults: consults.filter((item) => (item.status || "Pending") === "Pending").length,
        url: "/herally"
      });
    } catch (_error) {
      try {
        const leaves = JSON.parse(await fs.promises.readFile(path.join(herAllyDir, "leaveRequests.json"), "utf8"));
        const consults = JSON.parse(await fs.promises.readFile(path.join(herAllyDir, "consult.json"), "utf8"));
        ok(res, {
          pendingLeaves: leaves.filter((item) => (item.status || "Pending") === "Pending").length,
          pendingConsults: consults.filter((item) => (item.status || "Pending") === "Pending").length,
          url: "/herally",
          fallback: true
        });
      } catch (_fallbackError) {
        ok(res, { pendingLeaves: 0, pendingConsults: 0, url: "/herally", offline: true });
      }
    }
  } catch (_) {
    ok(res, { pendingLeaves: 0, pendingConsults: 0, offline: true });
  }
});

app.get("/herally", (_req, res) => res.redirect("/herally/start.html"));
app.get("/herally/", (_req, res) => res.redirect("/herally/start.html"));
app.get("/herally/:page", (req, res, next) => {
  const page = path.basename(req.params.page);
  if (!page.includes(".")) return next();
  if (herallyPublicPages.has(page)) return res.sendFile(path.join(herAllyPublicDir, page));
  if (herallyHrPages.has(page)) {
    if (!requireHerAllyHr(req, res)) return;
    return res.sendFile(path.join(herAllyPublicDir, page));
  }
  if (!requireHerAllyEmployee(req, res)) return;
  res.sendFile(path.join(herAllyPublicDir, page));
});

app.post("/herally/login", async (req, res, next) => {
  try {
    const text = await herallyApi("/login", req, res);
    if (res.statusCode < 400 && text === "success") {
      const { id, role = "employee" } = req.body || {};
      const token = makeSession("herally", { id, role });
      setSessionCookie(res, "herally_session", token);
    }
    res.send(text);
  } catch (error) {
    next(error);
  }
});
app.post("/herally/logout", (req, res) => {
  const token = parseCookies(req).herally_session;
  if (token) sessions.delete(token);
  clearSessionCookie(res, "herally_session");
  ok(res, { loggedOut: true });
});
app.post("/herally/register", async (req, res, next) => {
  try {
    res.send(await herallyApi("/register", req, res));
  } catch (error) {
    next(error);
  }
});
["profile", "cycle", "leave", "period", "seen", "consult"].forEach((route) => {
  app.post(`/herally/${route}`, async (req, res, next) => {
    try {
      if (!herallySession(req)) return fail(res, "Authentication required", 401);
      res.send(await herallyApi(`/${route}`, req, res));
    } catch (error) {
      next(error);
    }
  });
});
["profile-data", "cycle-data", "leave-history", "period-data", "notifications"].forEach((route) => {
  app.get(`/herally/${route}`, async (req, res, next) => {
    try {
      if (!herallySession(req)) return fail(res, "Authentication required", 401);
      res.send(await herallyApi(`/${route}`, req, res));
    } catch (error) {
      next(error);
    }
  });
});
["leave-requests", "consult-data"].forEach((route) => {
  app.get(`/herally/${route}`, async (req, res, next) => {
    try {
      if (!requireOperationsAccess(req, res)) return;
      res.send(await herallyApi(`/${route}`, req, res));
    } catch (error) {
      next(error);
    }
  });
});
["leave-action", "hr-seen", "consult-action"].forEach((route) => {
  app.post(`/herally/${route}`, async (req, res, next) => {
    try {
      if (!requireOperationsAccess(req, res)) return;
      const text = await herallyApi(`/${route}`, req, res);
      if (route === "leave-action" && res.statusCode < 400) {
        await syncApprovedHerAllyLeave(req.body || {});
        audit(req, "Leave balance updated", "leave_balances", "", { source: "HerAlly", status: req.body?.status });
      }
      res.send(text);
    } catch (error) {
      next(error);
    }
  });
});
app.get("/herally/export-leave", async (req, res, next) => {
  try {
    if (!requireOperationsAccess(req, res)) return;
    res.send(await herallyApi("/export-leave", req, res));
  } catch (error) {
    next(error);
  }
});

app.use("/hr-ally", (_req, res) => fail(res, "Route not found", 404));
app.use("/herally", (_req, res) => fail(res, "HerAlly route not found", 404));

app.use((error, _req, res, _next) => {
  console.error(error);
  if (error.cause?.code === "ECONNREFUSED" || error.message?.includes("fetch failed")) {
    return fail(res, "HerAlly service is currently offline", 503);
  }
  if (error.type === "entity.parse.failed") return fail(res, "Invalid JSON body", 400);
  if (error.code === "ERR_SQLITE_CONSTRAINT" || error.errcode === 1555 || error.errcode === 2067) return fail(res, "Duplicate or invalid record", 409);
  fail(res, "Server error", 500);
});

initDb();
migrateJsonStores();
startHerAlly();
process.on('unhandledRejection', (reason) => console.error('Unhandled rejection:', reason));
process.on('uncaughtException', (err) => { console.error('Uncaught exception:', err); process.exit(1); });
app.listen(PORT, () => console.log(`HR Ally running -> http://localhost:${PORT}`));
