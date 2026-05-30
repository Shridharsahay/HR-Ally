const express = require("express");
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcrypt");
const nodemailer = require("nodemailer");

const loadEnvFile = () => {
    const envPath = path.join(__dirname, ".env");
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

const requestedPort = Number(process.env.PORT) || 3000;
const hrAllyServer = path.join(__dirname, "hr-ally", "server.js");
if (!process.env.HERALLY_STANDALONE && fs.existsSync(hrAllyServer)) {
    process.env.HRALLY_STARTED_FROM_ROOT = "1";
    require(hrAllyServer);
    return;
}

const app = express();
const PORT = requestedPort;
const SALT_ROUNDS = 10;
const employeeCodes = ["SHIVANIRAI", "COMPANY01", "SEEDHEMAUT", "HERALLY1"];
const hrCodes = [...employeeCodes, "ADMIN1", "ADMIN2"];
const hrUsers = process.env.HR_ID && process.env.HR_PASS
    ? [{ id: process.env.HR_ID, pass: bcrypt.hashSync(process.env.HR_PASS, SALT_ROUNDS), role: "hr" }]
    : [];
const fileStore = {
    users: path.join(__dirname, "users.json"),
    legacyLeave: path.join(__dirname, "data.json"),
    leaveRequests: path.join(__dirname, "leaveRequests.json"),
    leaveHistory: path.join(__dirname, "leaveHistory.json"),
    notifications: path.join(__dirname, "notifications.json"),
    period: path.join(__dirname, "period.json"),
    consult: path.join(__dirname, "consult.json")
};

app.use(express.json());
app.use((req, _res, next) => {
    if (req.url === "/herally" || req.url.startsWith("/herally/")) {
        req.url = req.url.slice("/herally".length) || "/";
    }
    next();
});

const readJson = async (filePath, fallback = []) => {
    try {
        const content = await fs.promises.readFile(filePath, "utf8");
        return JSON.parse(content);
    } catch (error) {
        if (error.code === "ENOENT") {
            return fallback;
        }

        throw error;
    }
};

const writeJson = async (filePath, data) => {
    await fs.promises.writeFile(filePath, JSON.stringify(data, null, 2));
};

const createEntryId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const ensureEntryId = (item) => {
    if (!item.entryId) {
        item.entryId = createEntryId();
    }

    return item;
};

const findEntry = (items, body = {}) => {
    if (body.entryId) {
        return items.findIndex((item) => item.entryId === body.entryId);
    }

    return Number.isInteger(body.index) ? body.index : -1;
};

const matchPassword = async (user, password) => {
    if (!user || !password) {
        return false;
    }

    if (user.pass && user.pass.startsWith("$2")) {
        return bcrypt.compare(password, user.pass);
    }

    return user.pass === password;
};

const normalizeCycleLengthValue = (value, fallback = 28) => {
    const parsed = Number.parseInt(value, 10);

    if (!Number.isInteger(parsed) || parsed < 15 || parsed > 60) {
        return String(fallback);
    }

    return String(parsed);
};

const sanitizeProfile = (user = {}) => ({
    id: user.id || "",
    role: user.role || "employee",
    name: user.name || "",
    empid: user.empid || "",
    department: user.department || "",
    email: user.email || "",
    phone: user.phone || "",
    profileImage: user.profileImage || "",
    cycleStart: user.cycleStart || "",
    cycleLength: user.cycleLength ? normalizeCycleLengthValue(user.cycleLength) : ""
});

const buildLeaveRecord = (body = {}) => ensureEntryId({
    ...body,
    leaveType: body.leaveType === "Short" ? "Short" : "Regular",
    status: "Pending",
    user: body.user || body.name || "employee"
});

const normalizeList = async (filePath) => {
    const items = (await readJson(filePath, [])).map(ensureEntryId);
    await writeJson(filePath, items);
    return items;
};

const migrateLegacyLeaveData = async () => {
    const legacyItems = (await readJson(fileStore.legacyLeave, [])).map(ensureEntryId);
    if (!legacyItems.length) {
        return;
    }

    const leaveRequests = await normalizeList(fileStore.leaveRequests);
    const leaveHistory = await normalizeList(fileStore.leaveHistory);
    const requestIds = new Set(leaveRequests.map((item) => item.entryId));
    const historyIds = new Set(leaveHistory.map((item) => item.entryId));
    let didChange = false;

    legacyItems.forEach((item) => {
        if (!historyIds.has(item.entryId)) {
            leaveHistory.push({ ...item });
            historyIds.add(item.entryId);
            didChange = true;
        }

        if ((item.status || "Pending") === "Pending" && !requestIds.has(item.entryId)) {
            leaveRequests.push({ ...item, status: "Pending" });
            requestIds.add(item.entryId);
            didChange = true;
        }
    });

    if (didChange) {
        await writeJson(fileStore.leaveRequests, leaveRequests);
        await writeJson(fileStore.leaveHistory, leaveHistory);
    }
};

const sendLeaveMail = async (data) => {
    try {
        if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
            console.warn("Skipping leave mail: GMAIL_USER and GMAIL_APP_PASSWORD are not configured.");
            return;
        }

        const transporter = nodemailer.createTransport({
            service: "gmail",
            auth: {
                user: process.env.GMAIL_USER,
                pass: process.env.GMAIL_APP_PASSWORD
            }
        });

        const mailOptions = {
            from: process.env.GMAIL_USER,
            to: "herally984@gmail.com",
            subject: `Leave Notification - ${data.name} - ${data.date}`,
            html: `
<p>Dear HR Team,</p>

<p>This is an automated notification to inform you that 
<strong>${data.name}</strong> will be on leave on the following date:</p>

<p>
<strong>Date of Leave:</strong> ${data.date} <br/>
<strong>Reason:</strong> ${data.reason}
</p>

<p>
<strong>Email:</strong> ${data.email || "Not Provided"} <br/>
<strong>Phone:</strong> ${data.phone || "Not Provided"}
</p>

<p>Best regards,</p>

<p>
${data.name}<br/>
HerAlly Employee
</p>
`
        };

        await transporter.sendMail(mailOptions);
    } catch (err) {
        console.log("Mail error", err);
    }
};

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "public", "start.html"));
});

app.use(express.static("public"));

app.post("/register", async (req, res) => {
    try {
        const { id, pass, ref, role = "employee", name, empid, department, email, phone } = req.body || {};
        const validCodes = role === "hr" ? hrCodes : employeeCodes;

        if (!id || !pass || !ref) {
            return res.status(400).send("Please fill all required fields");
        }

        if (!validCodes.includes(ref)) {
            return res.status(400).send("Invalid Referral Code");
        }

        const users = await readJson(fileStore.users, []);
        const exists = users.some((user) => user.id === id && user.role === role);

        if (exists) {
            return res.status(400).send("User already exists");
        }

        const hashedPassword = await bcrypt.hash(pass, SALT_ROUNDS);

        users.push({
            id,
            pass: hashedPassword,
            role,
            name: name || "",
            empid: empid || "",
            department: department || "",
            email: email || "",
            phone: phone || ""
        });

        await writeJson(fileStore.users, users);
        return res.send("Registered Successfully");
    } catch (error) {
        console.log("Register error", error);
        return res.status(500).send("Something went wrong");
    }
});

app.post("/login", async (req, res) => {
    try {
        const { id, pass, role = "employee" } = req.body || {};

        if (!id || !pass) {
            return res.status(400).send("Please fill all required fields");
        }

        if (role === "hr") {
            const hrUser = hrUsers.find((user) => user.id === id);
            const isValidHr = await matchPassword(hrUser, pass);
            return res.send(isValidHr ? "success" : "fail");
        }

        const users = await readJson(fileStore.users, []);
        const user = users.find((item) => item.id === id && item.role === role);
        const isValidUser = await matchPassword(user, pass);

        if (user && isValidUser && user.pass && !user.pass.startsWith("$2")) {
            user.pass = await bcrypt.hash(pass, SALT_ROUNDS);
            await writeJson(fileStore.users, users);
        }

        return res.send(isValidUser ? "success" : "fail");
    } catch (error) {
        console.log("Login error", error);
        return res.status(500).send("Something went wrong");
    }
});

app.get("/profile-data", async (req, res) => {
    try {
        const { user, role = "employee" } = req.query || {};

        if (!user) {
            return res.status(400).json({ message: "User is required" });
        }

        const users = await readJson(fileStore.users, []);
        const record = users.find((item) => item.id === user && item.role === role);

        if (!record) {
            return res.status(404).json({ message: "User not found" });
        }

        return res.json(sanitizeProfile(record));
    } catch (error) {
        console.log("Profile data error", error);
        return res.status(500).json({ message: "Something went wrong" });
    }
});

app.post("/profile", async (req, res) => {
    try {
        const { user, role = "employee", name, empid, department, email, phone, profileImage } = req.body || {};

        if (!user) {
            return res.status(400).send("User is required");
        }

        const users = await readJson(fileStore.users, []);
        const targetIndex = users.findIndex((item) => item.id === user && item.role === role);

        if (targetIndex < 0) {
            return res.status(404).send("User not found");
        }

        users[targetIndex] = {
            ...users[targetIndex],
            name: name || "",
            empid: empid || "",
            department: department || "",
            email: email || "",
            phone: phone || "",
            profileImage: profileImage || users[targetIndex].profileImage || ""
        };

        await writeJson(fileStore.users, users);
        return res.json(sanitizeProfile(users[targetIndex]));
    } catch (error) {
        console.log("Profile save error", error);
        return res.status(500).send("Something went wrong");
    }
});

app.get("/cycle-data", async (req, res) => {
    try {
        const { user, role = "employee" } = req.query || {};

        if (!user) {
            return res.status(400).json({ message: "User is required" });
        }

        const users = await readJson(fileStore.users, []);
        const record = users.find((item) => item.id === user && item.role === role);

        if (!record) {
            return res.status(404).json({ message: "User not found" });
        }

        return res.json({
            cycleStart: record.cycleStart || "",
            cycleLength: record.cycleLength ? normalizeCycleLengthValue(record.cycleLength) : ""
        });
    } catch (error) {
        console.log("Cycle data error", error);
        return res.status(500).json({ message: "Something went wrong" });
    }
});

app.post("/cycle", async (req, res) => {
    try {
        const { user, role = "employee", cycleStart, cycleLength } = req.body || {};

        if (!user) {
            return res.status(400).send("User is required");
        }

        if (!cycleStart) {
            return res.status(400).send("Cycle start is required");
        }

        const normalizedCycleLength = normalizeCycleLengthValue(cycleLength);

        if (String(cycleLength || "") !== "" && normalizedCycleLength !== String(Number.parseInt(cycleLength, 10))) {
            return res.status(400).send("Cycle length must be a whole number between 15 and 60");
        }

        const users = await readJson(fileStore.users, []);
        const targetIndex = users.findIndex((item) => item.id === user && item.role === role);

        if (targetIndex < 0) {
            return res.status(404).send("User not found");
        }

        users[targetIndex] = {
            ...users[targetIndex],
            cycleStart,
            cycleLength: normalizedCycleLength
        };

        await writeJson(fileStore.users, users);
        return res.json({
            cycleStart: users[targetIndex].cycleStart,
            cycleLength: users[targetIndex].cycleLength
        });
    } catch (error) {
        console.log("Cycle save error", error);
        return res.status(500).send("Something went wrong");
    }
});

app.post("/leave", async (req, res) => {
    try {
        const leaveRequest = buildLeaveRecord(req.body);
        const leaveRequests = await readJson(fileStore.leaveRequests, []);
        const leaveHistory = await readJson(fileStore.leaveHistory, []);

        leaveRequests.push(leaveRequest);
        leaveHistory.push({ ...leaveRequest });

        await writeJson(fileStore.leaveRequests, leaveRequests);
        await writeJson(fileStore.leaveHistory, leaveHistory);
        sendLeaveMail(leaveRequest);
        return res.send("Leave Submitted");
    } catch (error) {
        console.log("Leave error", error);
        return res.status(500).send("Something went wrong");
    }
});

app.get("/leave-requests", async (req, res) => {
    try {
        const leaveRequests = await normalizeList(fileStore.leaveRequests);
        const pendingRequests = leaveRequests.filter((item) => (item.status || "Pending") === "Pending");
        return res.json(pendingRequests);
    } catch (error) {
        console.log("Leave requests error", error);
        return res.status(500).json([]);
    }
});

app.get("/leave-history", async (req, res) => {
    try {
        const history = await normalizeList(fileStore.leaveHistory);
        return res.json(history);
    } catch (error) {
        console.log("Leave history error", error);
        return res.status(500).json([]);
    }
});

app.post("/leave-action", async (req, res) => {
    try {
        const nextStatus = req.body.status === "Approved" ? "Approved" : req.body.status === "Rejected" ? "Rejected" : "";
        if (!nextStatus) {
            return res.status(400).send("Invalid leave status");
        }

        const leaveRequests = await normalizeList(fileStore.leaveRequests);
        const targetIndex = findEntry(leaveRequests, req.body);

        if (targetIndex < 0 || !leaveRequests[targetIndex]) {
            return res.status(400).send("Request not found");
        }

        const item = {
            ...leaveRequests[targetIndex],
            status: nextStatus
        };

        leaveRequests[targetIndex] = item;
        await writeJson(fileStore.leaveRequests, leaveRequests);

        const leaveHistory = await normalizeList(fileStore.leaveHistory);
        const historyIndex = leaveHistory.findIndex((entry) => entry.entryId === item.entryId);

        if (historyIndex >= 0) {
            leaveHistory[historyIndex] = {
                ...leaveHistory[historyIndex],
                ...item,
                status: nextStatus
            };
        } else {
            leaveHistory.push({
                ...item,
                status: nextStatus
            });
        }

        await writeJson(fileStore.leaveHistory, leaveHistory);

        const notify = (await readJson(fileStore.notifications, [])).map(ensureEntryId);
        notify.push(ensureEntryId({
            user: item.user,
            reason: "Leave " + nextStatus
        }));

        await writeJson(fileStore.notifications, notify);
        return res.send("Done");
    } catch (error) {
        console.log("Leave action error", error);
        return res.status(500).send("Something went wrong");
    }
});

app.get("/export-leave", async (req, res) => {
    try {
        const data = await normalizeList(fileStore.leaveHistory);
        const headers = ["Name", "Employee ID", "Department", "Leave Type", "Date", "Reason", "Status"];
        const rows = data.map(item => [
            item.name || "",
            item.empid || "",
            item.department || "",
            item.leaveType || "Regular",
            item.date || "",
            (item.reason || "").replace(/,/g, ";"),
            item.status || "Pending"
        ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(","));
        const csv = [headers.join(","), ...rows].join("\n");
        res.setHeader("Content-Type", "text/csv");
        res.setHeader("Content-Disposition", `attachment; filename="leave-history-${Date.now()}.csv"`);
        return res.send(csv);
    } catch (error) {
        console.log("Export error", error);
        return res.status(500).send("Export failed");
    }
});

app.post("/period", async (req, res) => {
    try {
        const data = await readJson(fileStore.period, []);
        data.push(ensureEntryId({
            ...req.body,
            user: req.body.user || req.body.name || "employee"
        }));

        await writeJson(fileStore.period, data);
        return res.send("Support Sent");
    } catch (error) {
        console.log("Period error", error);
        return res.status(500).send("Something went wrong");
    }
});

app.get("/period-data", async (req, res) => {
    try {
        const data = (await readJson(fileStore.period, [])).map(ensureEntryId);
        await writeJson(fileStore.period, data);
        return res.json(data);
    } catch (error) {
        console.log("Period data error", error);
        return res.status(500).json([]);
    }
});

app.post("/hr-seen", async (req, res) => {
    try {
        const data = (await readJson(fileStore.period, [])).map(ensureEntryId);
        const targetIndex = findEntry(data, req.body);

        if (targetIndex < 0 || !data[targetIndex]) {
            return res.status(400).send("Update not found");
        }

        data.splice(targetIndex, 1);
        await writeJson(fileStore.period, data);
        return res.send("Seen");
    } catch (error) {
        console.log("HR seen error", error);
        return res.status(500).send("Something went wrong");
    }
});

app.get("/notifications", async (req, res) => {
    try {
        const data = (await readJson(fileStore.notifications, [])).map(ensureEntryId);
        await writeJson(fileStore.notifications, data);
        return res.json(data);
    } catch (error) {
        console.log("Notifications error", error);
        return res.status(500).json([]);
    }
});

app.post("/seen", async (req, res) => {
    try {
        const data = (await readJson(fileStore.notifications, [])).map(ensureEntryId);
        const targetIndex = findEntry(data, req.body);

        if (targetIndex < 0 || !data[targetIndex]) {
            return res.status(400).send("Notification not found");
        }

        data.splice(targetIndex, 1);
        await writeJson(fileStore.notifications, data);
        return res.send("Seen");
    } catch (error) {
        console.log("Notification seen error", error);
        return res.status(500).send("Something went wrong");
    }
});

app.post("/consult", async (req, res) => {
    try {
        const data = await readJson(fileStore.consult, []);
        data.push(ensureEntryId({
            ...req.body,
            status: "Pending",
            user: req.body.user || req.body.name || "employee"
        }));

        await writeJson(fileStore.consult, data);
        return res.send("Consultation Sent");
    } catch (error) {
        console.log("Consult error", error);
        return res.status(500).send("Something went wrong");
    }
});

app.get("/consult-data", async (req, res) => {
    try {
        const data = (await readJson(fileStore.consult, [])).map(ensureEntryId);
        await writeJson(fileStore.consult, data);
        return res.json(data);
    } catch (error) {
        console.log("Consult data error", error);
        return res.status(500).json([]);
    }
});

app.post("/consult-action", async (req, res) => {
    try {
        const data = (await readJson(fileStore.consult, [])).map(ensureEntryId);
        const targetIndex = findEntry(data, req.body);

        if (targetIndex < 0 || !data[targetIndex]) {
            return res.status(400).send("Consultation not found");
        }

        const [item] = data.splice(targetIndex, 1);
        await writeJson(fileStore.consult, data);

        const notify = (await readJson(fileStore.notifications, [])).map(ensureEntryId);

        if (req.body.status === "Accepted" && req.body.doctor) {
            const parts = req.body.doctor.split("|");
            notify.push(ensureEntryId({
                user: item.user,
                reason: "Consultation Approved",
                doctor: parts[0],
                specialization: parts[1],
                contact: parts[2]
            }));
        } else {
            notify.push(ensureEntryId({
                user: item.user,
                reason: "Consultation Rejected"
            }));
        }

        await writeJson(fileStore.notifications, notify);
        return res.send("Done");
    } catch (error) {
        console.log("Consult action error", error);
        return res.status(500).send("Something went wrong");
    }
});

migrateLegacyLeaveData()
    .catch((error) => {
        console.error("Legacy leave migration failed", error);
    })
    .finally(() => {
        app.listen(PORT, () => {
            console.log("HerAlly running on http://localhost:" + PORT);
        });
    });
