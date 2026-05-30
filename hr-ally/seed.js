// Portfolio demo reset. Run with: node seed.js
const { DatabaseSync } = require("node:sqlite");
const bcrypt = require("bcrypt");
const fs = require("fs");
const path = require("path");

const db = new DatabaseSync(path.join(__dirname, "hr-ally.db"));
const today = new Date().toISOString().slice(0, 10);
const year = String(new Date().getFullYear());
const hash = bcrypt.hashSync("admin123", 10);

db.exec(`
  PRAGMA foreign_keys = ON;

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
  CREATE TABLE IF NOT EXISTS departments (id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, headId TEXT, head TEXT, budget REAL DEFAULT 0, description TEXT);
  CREATE TABLE IF NOT EXISTS attendance (id TEXT PRIMARY KEY, empId TEXT NOT NULL, name TEXT, department TEXT, date TEXT NOT NULL, clockIn TEXT DEFAULT '', clockOut TEXT DEFAULT '', hours REAL DEFAULT 0, status TEXT DEFAULT 'Absent');
  CREATE TABLE IF NOT EXISTS payroll (id TEXT PRIMARY KEY, empId TEXT NOT NULL, name TEXT, month TEXT NOT NULL, basic REAL DEFAULT 0, hra REAL DEFAULT 0, travel REAL DEFAULT 0, pfDeduction REAL DEFAULT 0, taxDeduction REAL DEFAULT 0, netPay REAL DEFAULT 0, status TEXT DEFAULT 'Pending', paidOn TEXT DEFAULT '');
  CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, title TEXT NOT NULL, department TEXT NOT NULL, type TEXT DEFAULT 'Full-time', location TEXT, description TEXT, status TEXT DEFAULT 'Open', postedDate TEXT, deadline TEXT);
  CREATE TABLE IF NOT EXISTS applicants (id TEXT PRIMARY KEY, jobId TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT, status TEXT DEFAULT 'Applied', resumeLink TEXT DEFAULT '', interviewDate TEXT DEFAULT '', mode TEXT DEFAULT '', notes TEXT DEFAULT '', appliedOn TEXT);
  CREATE TABLE IF NOT EXISTS performance (id TEXT PRIMARY KEY, cycle TEXT, empId TEXT NOT NULL, name TEXT, managerId TEXT, ratings TEXT DEFAULT '{}', overall REAL DEFAULT 0, status TEXT DEFAULT 'Submitted', feedback TEXT DEFAULT '', createdAt TEXT);
  CREATE TABLE IF NOT EXISTS announcements (id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, priority TEXT DEFAULT 'Normal', target TEXT DEFAULT 'All', department TEXT DEFAULT '', pinned INTEGER DEFAULT 0, archived INTEGER DEFAULT 0, createdAt TEXT, readBy TEXT DEFAULT '[]');
  CREATE TABLE IF NOT EXISTS assets (id TEXT PRIMARY KEY, empId TEXT DEFAULT '', type TEXT NOT NULL, name TEXT NOT NULL, status TEXT DEFAULT 'Available', assignedOn TEXT DEFAULT '');
  CREATE TABLE IF NOT EXISTS consultations (id TEXT PRIMARY KEY, employeeId TEXT NOT NULL, subject TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL, status TEXT DEFAULT 'Open', assignedTo TEXT DEFAULT '', priority TEXT DEFAULT 'Medium', createdAt TEXT, updatedAt TEXT);
  CREATE TABLE IF NOT EXISTS consultation_messages (id TEXT PRIMARY KEY, consultationId TEXT NOT NULL, authorId TEXT NOT NULL, authorRole TEXT, message TEXT NOT NULL, createdAt TEXT);
  CREATE TABLE IF NOT EXISTS employee_documents (id TEXT PRIMARY KEY, employeeId TEXT NOT NULL, type TEXT NOT NULL, fileName TEXT NOT NULL, mimeType TEXT DEFAULT '', content TEXT NOT NULL, status TEXT DEFAULT 'Pending Review', reviewedBy TEXT DEFAULT '', uploadedAt TEXT, reviewedAt TEXT DEFAULT '', notes TEXT DEFAULT '');
  CREATE TABLE IF NOT EXISTS password_resets (id TEXT PRIMARY KEY, employeeId TEXT NOT NULL, tokenHash TEXT NOT NULL, otpHash TEXT NOT NULL, expiresAt INTEGER NOT NULL, usedAt INTEGER DEFAULT 0, createdAt INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS audit_logs (id TEXT PRIMARY KEY, userId TEXT DEFAULT '', userName TEXT DEFAULT '', action TEXT NOT NULL, entity TEXT DEFAULT '', entityId TEXT DEFAULT '', details TEXT DEFAULT '{}', timestamp TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS leave_balances (id TEXT PRIMARY KEY, employeeId TEXT NOT NULL, type TEXT NOT NULL, allocated REAL DEFAULT 0, used REAL DEFAULT 0, remaining REAL DEFAULT 0, year TEXT NOT NULL, UNIQUE(employeeId, type, year));
  CREATE TABLE IF NOT EXISTS employee_timeline (id TEXT PRIMARY KEY, employeeId TEXT NOT NULL, eventType TEXT NOT NULL, title TEXT NOT NULL, details TEXT DEFAULT '', eventDate TEXT NOT NULL, createdAt TEXT NOT NULL);
`);

[
  "consultation_messages",
  "consultations",
  "employee_documents",
  "password_resets",
  "audit_logs",
  "leave_balances",
  "employee_timeline",
  "performance",
  "payroll",
  "attendance",
  "applicants",
  "jobs",
  "assets",
  "announcements",
  "departments",
  "employees"
].forEach((table) => db.prepare(`DELETE FROM ${table}`).run());

const employees = [
  ["EMP-SUPERADMIN", "DH001", "Aarav Mehta", "Human Resources", "Superadmin", "aarav.mehta@datahat.tech", "9876500001", "2024-01-08", "1988-02-14", 180000, "superadmin", "Active", "", "", today, "admin", hash],
  ["EMP-HR", "DH002", "Neha Iyer", "Human Resources", "HR Manager", "neha.iyer@datahat.tech", "9876500002", "2024-02-12", "1990-08-19", 120000, "admin", "Active", "", "EMP-SUPERADMIN", today, "hr.manager", hash],
  ["EMP-RAHUL", "DH003", "Rahul Sharma", "Engineering", "Software Engineer", "rahul.sharma@datahat.tech", "9876500003", "2024-05-20", "1997-03-11", 85000, "employee", "Active", "", "EMP-HR", today, "rahul.sharma", hash],
  ["EMP-PRIYA", "DH004", "Priya Verma", "Engineering", "Frontend Engineer", "priya.verma@datahat.tech", "9876500004", "2024-06-03", "1998-07-24", 82000, "employee", "Active", "", "EMP-HR", today, "priya.verma", hash]
];

const insertEmployee = db.prepare(`
  INSERT INTO employees (id,empid,name,department,designation,email,phone,joinDate,birthDate,salary,role,status,profileImage,managerId,createdAt,username,passwordHash)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
`);
employees.forEach((row) => insertEmployee.run(...row));

db.prepare("INSERT INTO departments (id,name,headId,head,budget,description) VALUES (?,?,?,?,?,?)")
  .run("DEP-HR", "Human Resources", "EMP-HR", "Neha Iyer", 4000000, "People operations, employee support, and workplace policy.");
db.prepare("INSERT INTO departments (id,name,headId,head,budget,description) VALUES (?,?,?,?,?,?)")
  .run("DEP-ENG", "Engineering", "EMP-RAHUL", "Rahul Sharma", 2500000, "Product engineering and platform delivery.");

db.prepare("INSERT INTO jobs (id,title,department,type,location,description,status,postedDate,deadline) VALUES (?,?,?,?,?,?,?,?,?)")
  .run("JOB-FE-001", "Frontend Developer Intern", "Engineering", "Internship", "Bengaluru / Remote", "Build responsive dashboard features for the HRMS demo platform.", "Open", today, today);

db.prepare("INSERT INTO announcements (id,title,body,priority,target,department,pinned,archived,createdAt,readBy) VALUES (?,?,?,?,?,?,?,?,?,?)")
  .run("ANN-WELCOME", "Welcome to the HRMS platform.", "DataHat Technologies is using this workspace to manage people operations, payroll, documents, and employee support.", "Normal", "All", "", 1, 0, today, "[]");

db.prepare("INSERT INTO attendance (id,empId,name,department,date,clockIn,clockOut,hours,status) VALUES (?,?,?,?,?,?,?,?,?)")
  .run("ATT-RAHUL-TODAY", "EMP-RAHUL", "Rahul Sharma", "Engineering", today, "09:20", "", 0, "Present");

const leaveTypes = [
  ["Annual Leave", 18],
  ["Casual Leave", 7],
  ["Sick Leave", 10]
];
employees.forEach(([id]) => {
  leaveTypes.forEach(([type, allocated]) => {
    db.prepare("INSERT INTO leave_balances (id,employeeId,type,allocated,used,remaining,year) VALUES (?,?,?,?,?,?,?)")
      .run(`LVB-${id}-${type.replace(/\s+/g, "-").toUpperCase()}`, id, type, allocated, 0, allocated, year);
  });
  db.prepare("INSERT INTO employee_timeline (id,employeeId,eventType,title,details,eventDate,createdAt) VALUES (?,?,?,?,?,?,?)")
    .run(`TIM-${id}-JOIN`, id, "Joined", "Employee joined DataHat Technologies", "", today, today);
});

const dataDir = path.join(__dirname, "data");
if (fs.existsSync(dataDir)) {
  const snapshots = {
    employees: employees.map(([id, empid, name, department, designation, email, phone, joinDate, birthDate, salary, role, status, profileImage, managerId, createdAt, username]) => ({ id, empid, name, department, designation, email, phone, joinDate, birthDate, salary, role, status, profileImage, managerId, createdAt, username })),
    departments: [
      { id: "DEP-HR", name: "Human Resources", headId: "EMP-HR", head: "Neha Iyer", budget: 4000000, description: "People operations, employee support, and workplace policy." },
      { id: "DEP-ENG", name: "Engineering", headId: "EMP-RAHUL", head: "Rahul Sharma", budget: 2500000, description: "Product engineering and platform delivery." }
    ],
    attendance: [{ id: "ATT-RAHUL-TODAY", empId: "EMP-RAHUL", name: "Rahul Sharma", department: "Engineering", date: today, clockIn: "09:20", clockOut: "", hours: 0, status: "Present" }],
    payroll: [],
    jobs: [{ id: "JOB-FE-001", title: "Frontend Developer Intern", department: "Engineering", type: "Internship", location: "Bengaluru / Remote", description: "Build responsive dashboard features for the HRMS demo platform.", status: "Open", postedDate: today, deadline: today }],
    applicants: [],
    performance: [],
    announcements: [{ id: "ANN-WELCOME", title: "Welcome to the HRMS platform.", body: "DataHat Technologies is using this workspace to manage people operations, payroll, documents, and employee support.", priority: "Normal", target: "All", department: "", pinned: true, archived: false, createdAt: today, readBy: [] }],
    assets: []
  };
  Object.entries(snapshots).forEach(([name, rows]) => fs.writeFileSync(path.join(dataDir, `${name}.json`), JSON.stringify(rows, null, 2)));
}

console.log("DataHat Technologies demo data prepared.");
console.log("Superadmin: admin / admin123");
console.log("Admin: hr.manager / admin123");
console.log("Employees: rahul.sharma / admin123, priya.verma / admin123");
