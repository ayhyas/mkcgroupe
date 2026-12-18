require("dotenv").config();
const cloudinary = require("cloudinary").v2;
const express = require("express"),
  mongoose = require("mongoose"),
  bcrypt = require("bcryptjs"),
  jwt = require("jsonwebtoken"),
  fs = require("fs"),
  path = require("path");

const {
  MONGODB_URI,
  JWT_SECRET,
  ADMIN_NAME = "admin",
  ADMIN_PASSWORD,
  PORT = 3000,
  CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_API_KEY,
  CLOUDINARY_API_SECRET,
} = process.env;

if (
  !MONGODB_URI ||
  !JWT_SECRET ||
  !ADMIN_PASSWORD ||
  !CLOUDINARY_CLOUD_NAME ||
  !CLOUDINARY_API_KEY ||
  !CLOUDINARY_API_SECRET
) {
  console.error("Missing required environment variables");
  process.exit(1);
}

cloudinary.config({
  cloud_name: CLOUDINARY_CLOUD_NAME,
  api_key: CLOUDINARY_API_KEY,
  api_secret: CLOUDINARY_API_SECRET,
});

const ASSETS = path.join(__dirname, "assets");
for (const d of ["sprites", "maps"])
  fs.mkdirSync(path.join(ASSETS, d), { recursive: true });

/* ====================== MODELS ====================== */
const oid = (ref, extra = {}) => ({
  type: mongoose.Schema.Types.ObjectId,
  ref,
  ...extra,
});
const STAT = ["present", "absent", "late", "excused"];

const User = mongoose.model(
  "User",
  new mongoose.Schema(
    {
      fullName: { type: String, required: true, trim: true },
      key: {
        type: String,
        unique: true,
        required: true,
        lowercase: true,
        index: true,
      },
      hash: { type: String, required: true },
      role: {
        type: String,
        enum: ["student", "teacher", "staff", "admin"],
        default: "student",
        index: true,
      },
      progress: { type: Object, default: {} },
      lastSeen: Date,
      phone: String,
      email: String,
      parentName: String,
      parentPhone: String,
      hourlyRate: { type: Number, default: 0, min: 0 },
      active: { type: Boolean, default: true },
    },
    { minimize: false, timestamps: true },
  ),
);

const Course = mongoose.model(
  "Course",
  new mongoose.Schema(
    {
      title: { type: String, required: true },
      description: String,
      fee: { type: Number, default: 0, min: 0 },
      billing: {
        type: String,
        enum: ["monthly", "course", "both"],
        default: "course",
      },
      durationMonths: { type: Number, default: 1 },
      active: { type: Boolean, default: true },
    },
    { timestamps: true },
  ),
);

const Enrollment = mongoose.model(
  "Enrollment",
  new mongoose.Schema(
    {
      student: oid("User", { required: true, index: true }),
      course: oid("Course", { required: true }),
      billing: { type: String, enum: ["monthly", "course"], required: true },
      startDate: { type: Date, required: true },
      endDate: Date,
      agreedFee: { type: Number, required: true, min: 0 },
      status: {
        type: String,
        enum: ["pending", "active", "suspended", "completed", "cancelled"],
        default: "active",
        index: true,
      },
      notes: String,
    },
    { timestamps: true },
  ),
);

const Attendance = mongoose.model(
  "Attendance",
  new mongoose.Schema(
    {
      student: oid("User", { required: true, index: true }),
      course: oid("Course"),
      date: { type: String, required: true, index: true },
      status: { type: String, enum: STAT, required: true },
      source: { type: String, enum: ["manual", "session"], default: "manual" },
      checkIn: Date,
      checkOut: Date,
      durationMinutes: { type: Number, default: 0 },
      note: String,
      markedBy: oid("User"),
      // absence follow-up
      parentContacted: { type: Boolean, default: false },
      contactedAt: Date,
      parentNote: String,
      recapDate: Date,
      recapNote: String,
      followUpDone: { type: Boolean, default: false },
    },
    { timestamps: true },
  ),
);
Attendance.schema.index(
  { student: 1, date: 1, course: 1 },
  { unique: true, sparse: true },
);

const ActivitySession = mongoose.model(
  "ActivitySession",
  new mongoose.Schema(
    {
      user: oid("User", { required: true, index: true }),
      startedAt: { type: Date, default: Date.now },
      lastHeartbeat: { type: Date, default: Date.now },
      endedAt: Date,
      durationMinutes: { type: Number, default: 0 },
      status: {
        type: String,
        enum: ["active", "closed"],
        default: "active",
        index: true,
      },
    },
    { timestamps: true },
  ),
);

const Payment = mongoose.model(
  "Payment",
  new mongoose.Schema(
    {
      student: oid("User", { required: true, index: true }),
      enrollment: oid("Enrollment"),
      amount: { type: Number, required: true, min: 0.01 },
      date: { type: Date, default: Date.now },
      method: {
        type: String,
        enum: ["cash", "bank_transfer", "card", "other"],
        default: "cash",
      },
      reference: String,
      note: String,
      receivedBy: oid("User"),
    },
    { timestamps: true },
  ),
);

const TeacherAttendance = mongoose.model(
  "TeacherAttendance",
  new mongoose.Schema(
    {
      teacher: oid("User", { required: true, index: true }),
      date: { type: String, required: true, index: true },
      status: { type: String, enum: STAT, required: true },
      hours: { type: Number, default: 0, min: 0 },
      note: String,
      markedBy: oid("User"),
    },
    { timestamps: true },
  ),
);
TeacherAttendance.schema.index({ teacher: 1, date: 1 }, { unique: true });

const TeacherPayment = mongoose.model(
  "TeacherPayment",
  new mongoose.Schema(
    {
      teacher: oid("User", { required: true, index: true }),
      amount: { type: Number, required: true, min: 0.01 },
      hours: { type: Number, default: 0 },
      period: String,
      date: { type: Date, default: Date.now },
      method: {
        type: String,
        enum: ["cash", "bank_transfer", "other"],
        default: "bank_transfer",
      },
      note: String,
      paidBy: oid("User"),
    },
    { timestamps: true },
  ),
);

const AuditLog = mongoose.model(
  "AuditLog",
  new mongoose.Schema(
    {
      actor: oid("User"),
      action: String,
      entity: String,
      entityId: String,
      details: Object,
    },
    { timestamps: true },
  ),
);

const Level = mongoose.model(
  "Level",
  new mongoose.Schema(
    {
      title: String,
      goal: String,
      starter: String,
      ref: String,
      map: [String],
      bg: String,
      order: Number,
      cfg: Object,
    },
    { minimize: false },
  ),
);
const Meta = mongoose.model(
  "Meta",
  new mongoose.Schema({ k: String, v: Boolean }),
);

const SpriteAsset = mongoose.model(
  "SpriteAsset",
  new mongoose.Schema(
    {
      ent: { type: String, required: true },
      state: { type: String, required: true },
      frames: [
        {
          url: { type: String, required: true },
          publicId: { type: String, required: true },
        },
      ],
    },
    { timestamps: true },
  ),
);
SpriteAsset.schema.index({ ent: 1, state: 1 }, { unique: true });

const SpriteConfig = mongoose.model(
  "SpriteConfig",
  new mongoose.Schema(
    {
      key: { type: String, unique: true, default: "main" },
      config: { type: mongoose.Schema.Types.Mixed, default: {} },
    },
    { minimize: false },
  ),
);

/* ====================== APP SETUP ====================== */
const app = express();
app.disable("x-powered-by");
app.use((q, r, n) => {
  r.setHeader("X-Content-Type-Options", "nosniff");
  r.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  r.setHeader("X-Frame-Options", "DENY");
  n();
});
app.use(express.json({ limit: "20mb" }));
app.get("/health", (q, r) => r.json({ ok: true, service: "CodeQuest" }));

const loginAttempts = new Map();
const loginLimit = (q, r, n) => {
  const key = q.ip || q.socket.remoteAddress,
    now = Date.now(),
    a = (loginAttempts.get(key) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (a.length >= 12)
    return r
      .status(429)
      .json({ error: "Too many login attempts. Try again in 10 minutes." });
  a.push(now);
  loginAttempts.set(key, a);
  n();
};
app.use("/guides", express.static(path.join(__dirname, "guides")));
app.use("/lpc", express.static(path.join(__dirname, "lpc")));
app.use(express.static(path.join(__dirname, "public")));
app.get("/admin", (q, r) =>
  r.sendFile(path.join(__dirname, "public/admin.html")),
);

const wrap = (f) => (q, r, n) =>
  Promise.resolve(f(q, r, n)).catch((e) => {
    if (e.code === 11000)
      return r
        .status(409)
        .json({ error: "A record with these details already exists" });
    if (
      e.name === "ValidationError" ||
      e.name === "CastError" ||
      e.name === "Error"
    )
      return r.status(400).json({ error: e.message });
    console.error(e);
    return r.status(500).json({ error: "An unexpected server error occurred" });
  });
const sign = (u) =>
  jwt.sign({ id: u._id, role: u.role, name: u.fullName }, JWT_SECRET, {
    expiresIn: "30d",
  });
const guard = (role) => (q, r, n) => {
  try {
    q.u = jwt.verify((q.headers.authorization || "").slice(7), JWT_SECRET);
  } catch (e) {
    return r.status(401).json({ error: "Please log in" });
  }
  if (role && !(Array.isArray(role) ? role : [role]).includes(q.u.role))
    return r.status(403).json({ error: "Insufficient permissions" });
  n();
};
const any = guard(),
  adm = guard("admin"),
  staff = guard(["admin", "staff"]),
  educator = guard(["admin", "teacher"]);
const audit = (actor, action, entity, entityId, details = {}) =>
  AuditLog.create({
    actor,
    action,
    entity,
    entityId: String(entityId || ""),
    details,
  }).catch(() => {});
const todayKey = (d = new Date()) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const range = (qs) => ({
  date: {
    $gte: DATE_RE.test(qs.from)
      ? qs.from
      : todayKey(new Date(Date.now() - 30 * 864e5)),
    $lte: DATE_RE.test(qs.to) ? qs.to : todayKey(),
  },
});
const cleanName = (s) =>
  String(s || "")
    .trim()
    .replace(/\s+/g, " ");
const safeUser = (u) => ({
  _id: u._id,
  fullName: u.fullName,
  role: u.role,
  email: u.email || "",
  phone: u.phone || "",
  parentName: u.parentName || "",
  parentPhone: u.parentPhone || "",
  hourlyRate: u.hourlyRate || 0,
  active: u.active !== false,
  createdAt: u.createdAt,
  lastSeen: u.lastSeen,
});

/* ====================== ACCOUNTS ====================== */
app.post(
  "/api/register",
  wrap(async (q, r) => {
    const name = cleanName(q.body.fullName),
      pw = String(q.body.password || "");
    if (name.length < 3 || pw.length < 8)
      throw new Error(
        "Full name (3+ characters) and password (8+ characters) are required",
      );
    if (await User.findOne({ key: name.toLowerCase() }))
      throw new Error("This name is already registered, please log in");
    const u = await User.create({
      fullName: name,
      key: name.toLowerCase(),
      hash: await bcrypt.hash(pw, 10),
      lastSeen: new Date(),
    });
    r.json({ token: sign(u), name: u.fullName, role: u.role });
  }),
);

app.post(
  "/api/login",
  loginLimit,
  wrap(async (q, r) => {
    const u = await User.findOne({
      key: cleanName(q.body.fullName).toLowerCase(),
    });
    if (
      !u ||
      u.active === false ||
      !(await bcrypt.compare(String(q.body.password || ""), u.hash))
    )
      throw new Error("Wrong name or password");
    loginAttempts.delete(q.ip || q.socket.remoteAddress);
    u.lastSeen = new Date();
    await u.save();
    if (u.role === "student") {
      const now = new Date();
      await ActivitySession.updateMany(
        { user: u._id, status: "active" },
        { $set: { status: "closed", endedAt: now, lastHeartbeat: now } },
      );
      const session = await ActivitySession.create({ user: u._id });
      q.sessionId = session._id;
    }
    r.json({
      token: sign(u),
      name: u.fullName,
      role: u.role,
      sessionId: q.sessionId || null,
    });
  }),
);

app.get(
  "/api/me",
  any,
  wrap(async (q, r) => {
    const u = await User.findById(q.u.id).lean();
    if (!u) throw new Error("Account not found");
    const enrollments =
      u.role === "student"
        ? await Enrollment.find({ student: u._id })
            .populate("course", "title")
            .sort({ createdAt: -1 })
            .lean()
        : [];
    r.json({
      name: u.fullName,
      role: u.role,
      progress: u.progress,
      enrollments: enrollments.map((e) => ({
        status: e.status,
        billing: e.billing,
        startDate: e.startDate,
        endDate: e.endDate,
        course: e.course?.title,
      })),
      hasEnrollment: enrollments.length > 0,
      activeEnrollment: enrollments.some(
        (e) => e.status === "active" && (!e.endDate || e.endDate >= new Date()),
      ),
      sessionId: null,
    });
  }),
);

app.post(
  "/api/progress",
  any,
  wrap(async (q, r) => {
    const { levelId, code, completed } = q.body,
      k = "progress." + String(levelId).replace(/[^\w]/g, "");
    const set = {
      lastSeen: new Date(),
      [k + ".code"]: String(code || "").slice(0, 6000),
    };
    if (completed) {
      set[k + ".completed"] = true;
      set[k + ".at"] = new Date();
    }
    await User.updateOne(
      { _id: q.u.id },
      { $set: set, $inc: { [k + ".attempts"]: 1 } },
    );
    r.json({ ok: true });
  }),
);

/* ====================== MANAGEMENT PLATFORM ====================== */
app.get("/dashboard", (q, r) =>
  r.sendFile(path.join(__dirname, "public/dashboard.html")),
);

app.post(
  "/api/session/heartbeat",
  any,
  wrap(async (q, r) => {
    if (q.u.role !== "student") return r.json({ ok: true });
    const s = await ActivitySession.findOne({
      user: q.u.id,
      status: "active",
    }).sort({ startedAt: -1 });
    if (s) {
      s.lastHeartbeat = new Date();
      s.durationMinutes = Math.max(
        0,
        Math.round((s.lastHeartbeat - s.startedAt) / 60000),
      );
      await s.save();
    }
    await User.updateOne({ _id: q.u.id }, { $set: { lastSeen: new Date() } });
    r.json({ ok: true });
  }),
);

app.post(
  "/api/session/end",
  any,
  wrap(async (q, r) => {
    const s = await ActivitySession.findOne({
      user: q.u.id,
      status: "active",
    }).sort({ startedAt: -1 });
    if (s) {
      s.endedAt = new Date();
      s.lastHeartbeat = s.endedAt;
      s.durationMinutes = Math.max(
        0,
        Math.round((s.endedAt - s.startedAt) / 60000),
      );
      s.status = "closed";
      await s.save();
    }
    r.json({ ok: true });
  }),
);

app.get(
  "/api/manage/sessions",
  staff,
  wrap(async (q, r) => {
    const date = DATE_RE.test(q.query.date) ? q.query.date : todayKey();
    const rows = await ActivitySession.find({
      startedAt: {
        $gte: new Date(date + "T00:00:00"),
        $lte: new Date(date + "T23:59:59.999"),
      },
    })
      .populate("user", "fullName")
      .sort({ startedAt: -1 })
      .lean();
    const now = Date.now();
    r.json(
      rows.map((x) => ({
        ...x,
        status:
          x.status === "active" &&
          now - new Date(x.lastHeartbeat).getTime() > 120000
            ? "inactive"
            : x.status,
      })),
    );
  }),
);

app.get(
  "/api/manage/summary",
  staff,
  wrap(async (q, r) => {
    const now = new Date();
    const [
      students,
      teachers,
      courses,
      enrollments,
      payments,
      unpaid,
      present,
      absent,
    ] = await Promise.all([
      User.countDocuments({ role: "student", active: true }),
      User.countDocuments({ role: "teacher", active: true }),
      Course.countDocuments({ active: true }),
      Enrollment.countDocuments({ status: "active" }),
      Payment.aggregate([
        {
          $match: {
            date: { $gte: new Date(now.getFullYear(), now.getMonth(), 1) },
          },
        },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      Enrollment.aggregate([
        { $match: { status: { $in: ["active", "pending"] } } },
        {
          $lookup: {
            from: "payments",
            localField: "_id",
            foreignField: "enrollment",
            as: "p",
          },
        },
        {
          $project: {
            due: {
              $max: [0, { $subtract: ["$agreedFee", { $sum: "$p.amount" }] }],
            },
          },
        },
        { $group: { _id: null, total: { $sum: "$due" } } },
      ]),
      Attendance.countDocuments({ date: todayKey(), status: "present" }),
      Attendance.countDocuments({ date: todayKey(), status: "absent" }),
    ]);
    r.json({
      students,
      teachers,
      courses,
      enrollments,
      revenue: payments[0]?.total || 0,
      outstanding: unpaid[0]?.total || 0,
      presentToday: present,
      absentToday: absent,
    });
  }),
);

/* ---- users ---- */
app.get(
  "/api/manage/users",
  staff,
  wrap(async (q, r) => {
    const role = q.query.role;
    const filter = {
      role: ["student", "teacher", "staff"].includes(role)
        ? role
        : { $in: ["student", "teacher", "staff"] },
    };
    r.json(
      (await User.find(filter).sort({ fullName: 1 }).lean()).map(safeUser),
    );
  }),
);

app.post(
  "/api/manage/users",
  staff,
  wrap(async (q, r) => {
    const b = q.body,
      name = cleanName(b.fullName),
      pw = String(b.password || "");
    if (name.length < 3 || pw.length < 8)
      return r
        .status(400)
        .json({ error: "Name (3+ chars) and password (8+ chars) required" });
    const role = ["student", "teacher", "staff"].includes(b.role)
      ? b.role
      : "student";
    const u = await User.create({
      fullName: name,
      key: name.toLowerCase(),
      hash: await bcrypt.hash(pw, 12),
      role,
      email: String(b.email || ""),
      phone: String(b.phone || ""),
      parentName: String(b.parentName || ""),
      parentPhone: String(b.parentPhone || ""),
      hourlyRate: role === "teacher" ? Math.max(0, +b.hourlyRate || 0) : 0,
    });
    await audit(q.u.id, "create", role, u._id);
    r.status(201).json(safeUser(u));
  }),
);

app.patch(
  "/api/manage/users/:id",
  staff,
  wrap(async (q, r) => {
    const b = q.body,
      patch = {};
    for (const k of ["email", "phone", "parentName", "parentPhone", "active"])
      if (b[k] !== undefined) patch[k] = b[k];
    if (b.fullName !== undefined) {
      patch.fullName = cleanName(b.fullName);
      if (patch.fullName.length < 3)
        throw new Error("Name must be 3+ characters");
      patch.key = patch.fullName.toLowerCase();
    }
    if (b.hourlyRate !== undefined)
      patch.hourlyRate = Math.max(0, +b.hourlyRate || 0);
    if (b.password) {
      if (String(b.password).length < 8)
        throw new Error("Password must be 8+ characters");
      patch.hash = await bcrypt.hash(String(b.password), 12);
    }
    if (
      b.role &&
      q.u.role === "admin" &&
      ["student", "teacher", "staff"].includes(b.role)
    )
      patch.role = b.role;
    const u = await User.findOneAndUpdate(
      { _id: q.params.id, role: { $ne: "admin" } },
      { $set: patch },
      { new: true, runValidators: true },
    );
    if (!u) return r.status(404).json({ error: "User not found" });
    await audit(q.u.id, "update", "user", u._id, { ...patch, hash: undefined });
    r.json(safeUser(u));
  }),
);

/* ---- courses & enrollments ---- */
app.get(
  "/api/manage/courses",
  staff,
  wrap(async (q, r) => r.json(await Course.find().sort({ title: 1 }).lean())),
);
app.post(
  "/api/manage/courses",
  staff,
  wrap(async (q, r) => {
    const b = q.body;
    if (!String(b.title || "").trim())
      return r.status(400).json({ error: "Course title is required" });
    const c = await Course.create({
      title: String(b.title).trim(),
      description: String(b.description || ""),
      fee: Math.max(0, +b.fee || 0),
      billing: ["monthly", "course", "both"].includes(b.billing)
        ? b.billing
        : "course",
      durationMonths: Math.max(1, +b.durationMonths || 1),
    });
    await audit(q.u.id, "create", "course", c._id);
    r.status(201).json(c);
  }),
);

app.get(
  "/api/manage/enrollments",
  staff,
  wrap(async (q, r) =>
    r.json(
      await Enrollment.find()
        .populate("student", "fullName key")
        .populate("course", "title fee")
        .sort({ createdAt: -1 })
        .lean(),
    ),
  ),
);
app.post(
  "/api/manage/enrollments",
  staff,
  wrap(async (q, r) => {
    const b = q.body,
      student = await User.findOne({ _id: b.student, role: "student" }),
      course = await Course.findById(b.course);
    if (!student || !course)
      return r.status(400).json({ error: "Select a valid student and course" });
    const billing = b.billing === "monthly" ? "monthly" : "course",
      start = new Date(b.startDate || Date.now());
    if (Number.isNaN(+start))
      return r.status(400).json({ error: "Invalid start date" });
    const end = b.endDate
      ? new Date(b.endDate)
      : billing === "monthly"
        ? new Date(
            new Date(start).setMonth(
              start.getMonth() + Math.max(1, course.durationMonths || 1),
            ),
          )
        : null;
    const e = await Enrollment.create({
      student: student._id,
      course: course._id,
      billing,
      startDate: start,
      endDate: end,
      agreedFee: Math.max(0, +b.agreedFee || course.fee),
      status: b.status || "active",
      notes: String(b.notes || ""),
    });
    await audit(q.u.id, "create", "enrollment", e._id);
    r.status(201).json(e);
  }),
);

/* ---- student payments ---- */
app.get(
  "/api/manage/payments",
  staff,
  wrap(async (q, r) =>
    r.json(
      await Payment.find()
        .populate("student", "fullName")
        .populate({
          path: "enrollment",
          populate: { path: "course", select: "title" },
        })
        .sort({ date: -1 })
        .limit(500)
        .lean(),
    ),
  ),
);
app.post(
  "/api/manage/payments",
  staff,
  wrap(async (q, r) => {
    const b = q.body,
      amount = +b.amount;
    if (!Number.isFinite(amount) || amount <= 0)
      return r.status(400).json({ error: "Payment amount must be positive" });
    const student = await User.findOne({ _id: b.student, role: "student" });
    if (!student) return r.status(400).json({ error: "Student not found" });
    let enrollment = null;
    if (b.enrollment) {
      enrollment = await Enrollment.findOne({
        _id: b.enrollment,
        student: student._id,
      });
      if (!enrollment)
        return r
          .status(400)
          .json({ error: "Enrollment does not belong to this student" });
    }
    const p = await Payment.create({
      student: student._id,
      enrollment: enrollment ? enrollment._id : null,
      amount,
      date: b.date ? new Date(b.date) : new Date(),
      method: ["cash", "bank_transfer", "card", "other"].includes(b.method)
        ? b.method
        : "cash",
      reference: String(b.reference || ""),
      note: String(b.note || ""),
      receivedBy: q.u.id,
    });
    await audit(q.u.id, "create", "payment", p._id, { amount });
    r.status(201).json(p);
  }),
);

/* ---- student attendance ---- */
app.get(
  "/api/manage/attendance",
  staff,
  wrap(async (q, r) => {
    const filter = {
      date: DATE_RE.test(q.query.date) ? q.query.date : todayKey(),
    };
    if (q.query.course) filter.course = q.query.course;
    r.json(
      await Attendance.find(filter)
        .populate("student", "fullName")
        .populate("course", "title")
        .sort({ createdAt: -1 })
        .lean(),
    );
  }),
);

app.post(
  "/api/manage/attendance/bulk",
  staff,
  wrap(async (q, r) => {
    const b = q.body,
      date = String(b.date || todayKey()),
      course = b.course || null;
    if (!DATE_RE.test(date))
      return r.status(400).json({ error: "Invalid date" });
    if (!Array.isArray(b.records))
      return r.status(400).json({ error: "Attendance records are required" });
    const ops = [];
    for (const x of b.records) {
      if (!mongoose.isValidObjectId(x.student) || !STAT.includes(x.status))
        continue;
      ops.push({
        updateOne: {
          filter: { student: x.student, date, course },
          update: {
            $set: {
              status: x.status,
              source: "manual",
              course,
              markedBy: q.u.id,
              note: String(x.note || ""),
            },
          },
          upsert: true,
        },
      });
    }
    if (ops.length) await Attendance.bulkWrite(ops);
    await audit(q.u.id, "mark", "attendance", date, {
      count: ops.length,
      course,
    });
    r.json({ ok: true, count: ops.length });
  }),
);

app.get(
  "/api/manage/attendance/history",
  staff,
  wrap(async (q, r) => {
    const f = range(q.query);
    if (mongoose.isValidObjectId(q.query.student)) f.student = q.query.student;
    if (mongoose.isValidObjectId(q.query.course)) f.course = q.query.course;
    if (STAT.includes(q.query.status)) f.status = q.query.status;
    r.json(
      await Attendance.find(f)
        .populate("student", "fullName phone parentName parentPhone")
        .populate("course", "title")
        .sort({ date: -1, createdAt: -1 })
        .limit(2000)
        .lean(),
    );
  }),
);

const cnt = (s) => ({ $sum: { $cond: [{ $eq: ["$status", s] }, 1, 0] } });
app.get(
  "/api/manage/attendance/summary",
  staff,
  wrap(async (q, r) => {
    const rows = await Attendance.aggregate([
      { $match: range(q.query) },
      {
        $group: {
          _id: "$student",
          total: { $sum: 1 },
          present: cnt("present"),
          absent: cnt("absent"),
          late: cnt("late"),
          excused: cnt("excused"),
          lastAbsence: {
            $max: { $cond: [{ $eq: ["$status", "absent"] }, "$date", null] },
          },
          openAbsences: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$status", "absent"] },
                    { $ne: ["$followUpDone", true] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "_id",
          foreignField: "_id",
          as: "s",
        },
      },
      { $unwind: "$s" },
      { $sort: { absent: -1, "s.fullName": 1 } },
    ]);
    r.json(
      rows.map(({ s, ...x }) => ({
        ...x,
        fullName: s.fullName,
        phone: s.phone || "",
        parentName: s.parentName || "",
        parentPhone: s.parentPhone || "",
        rate: x.total ? Math.round(((x.present + x.late) / x.total) * 100) : 0,
      })),
    );
  }),
);

/* ---- teacher attendance & payroll ---- */
app.get(
  "/api/manage/teacher-attendance",
  staff,
  wrap(async (q, r) => {
    const f = range(q.query);
    if (mongoose.isValidObjectId(q.query.teacher)) f.teacher = q.query.teacher;
    r.json(
      await TeacherAttendance.find(f)
        .populate("teacher", "fullName hourlyRate")
        .sort({ date: -1 })
        .limit(2000)
        .lean(),
    );
  }),
);
app.post(
  "/api/manage/teacher-attendance",
  staff,
  wrap(async (q, r) => {
    const b = q.body,
      date = String(b.date || todayKey());
    if (
      !mongoose.isValidObjectId(b.teacher) ||
      !STAT.includes(b.status) ||
      !DATE_RE.test(date)
    )
      return r.status(400).json({ error: "Invalid teacher attendance" });
    const t = await User.findOne({ _id: b.teacher, role: "teacher" });
    if (!t) return r.status(400).json({ error: "Teacher not found" });
    const a = await TeacherAttendance.findOneAndUpdate(
      { teacher: t._id, date },
      {
        $set: {
          status: b.status,
          hours: Math.max(0, +b.hours || 0),
          note: String(b.note || ""),
          markedBy: q.u.id,
        },
      },
      { upsert: true, new: true },
    );
    await audit(q.u.id, "mark", "teacherAttendance", a._id);
    r.json(a);
  }),
);

app.get(
  "/api/manage/teacher-payments",
  staff,
  wrap(async (q, r) =>
    r.json(
      await TeacherPayment.find()
        .populate("teacher", "fullName hourlyRate")
        .sort({ date: -1 })
        .limit(500)
        .lean(),
    ),
  ),
);
app.post(
  "/api/manage/teacher-payments",
  staff,
  wrap(async (q, r) => {
    const b = q.body,
      amount = +b.amount;
    if (
      !mongoose.isValidObjectId(b.teacher) ||
      !Number.isFinite(amount) ||
      amount <= 0
    )
      return r
        .status(400)
        .json({ error: "Select a teacher and positive amount" });
    const t = await User.findOne({ _id: b.teacher, role: "teacher" });
    if (!t) return r.status(400).json({ error: "Teacher not found" });
    const p = await TeacherPayment.create({
      teacher: t._id,
      amount,
      hours: Math.max(0, +b.hours || 0),
      period: String(b.period || ""),
      date: b.date ? new Date(b.date) : new Date(),
      method: ["cash", "bank_transfer", "other"].includes(b.method)
        ? b.method
        : "bank_transfer",
      note: String(b.note || ""),
      paidBy: q.u.id,
    });
    await audit(q.u.id, "pay", "teacher", p._id, { amount });
    r.status(201).json(p);
  }),
);

/* ---- generic edit (staff) + delete (admin only), audited ---- */
const crud = (p, Model, fields, fix, canDelete = true) => {
  app.patch(
    `/api/manage/${p}/:id`,
    staff,
    wrap(async (q, r) => {
      const s = {};
      for (const k of fields) if (q.body[k] !== undefined) s[k] = q.body[k];
      if (fix) fix(s);
      const d = await Model.findByIdAndUpdate(
        q.params.id,
        { $set: s },
        { new: true, runValidators: true },
      );
      if (!d) return r.status(404).json({ error: "Record not found" });
      await audit(q.u.id, "update", p, d._id, s);
      r.json(d);
    }),
  );
  if (canDelete)
    app.delete(
      `/api/manage/${p}/:id`,
      adm,
      wrap(async (q, r) => {
        const d = await Model.findByIdAndDelete(q.params.id);
        if (!d) return r.status(404).json({ error: "Record not found" });
        await audit(q.u.id, "delete", p, d._id, d.toObject());
        r.json({ ok: true });
      }),
    );
};
crud(
  "attendance",
  Attendance,
  [
    "status",
    "note",
    "parentContacted",
    "parentNote",
    "recapDate",
    "recapNote",
    "followUpDone",
  ],
  (s) => {
    if (String(s.parentContacted) === "true") s.contactedAt = new Date();
    if (s.recapDate === "") s.recapDate = null;
  },
);
crud("teacher-attendance", TeacherAttendance, [
  "status",
  "hours",
  "note",
  "date",
]);
crud("payments", Payment, ["amount", "date", "method", "reference", "note"]);
crud("teacher-payments", TeacherPayment, [
  "amount",
  "hours",
  "period",
  "date",
  "method",
  "note",
]);
crud(
  "enrollments",
  Enrollment,
  ["status", "billing", "startDate", "endDate", "agreedFee", "notes"],
  (s) => {
    if (s.endDate === "") s.endDate = null;
  },
);
crud(
  "courses",
  Course,
  ["title", "description", "fee", "billing", "durationMonths", "active"],
  null,
  false,
);

/* ---- reports & audit ---- */
app.get(
  "/api/manage/reports",
  staff,
  wrap(async (q, r) => {
    const [students, teachers, enrollments, payments, teacherHours] =
      await Promise.all([
        User.countDocuments({ role: "student" }),
        User.countDocuments({ role: "teacher" }),
        Enrollment.countDocuments({ status: "active" }),
        Payment.aggregate([
          {
            $group: {
              _id: null,
              total: { $sum: "$amount" },
              count: { $sum: 1 },
            },
          },
        ]),
        TeacherAttendance.aggregate([
          {
            $group: {
              _id: "$teacher",
              hours: { $sum: "$hours" },
              absences: {
                $sum: { $cond: [{ $eq: ["$status", "absent"] }, 1, 0] },
              },
            },
          },
          {
            $lookup: {
              from: "users",
              localField: "_id",
              foreignField: "_id",
              as: "teacher",
            },
          },
          { $unwind: { path: "$teacher", preserveNullAndEmptyArrays: true } },
          {
            $project: {
              hours: 1,
              absences: 1,
              "teacher.fullName": 1,
              "teacher.email": 1,
            },
          },
          { $sort: { "teacher.fullName": 1 } },
        ]),
      ]);
    r.json({
      students,
      teachers,
      enrollments,
      payments: payments[0] || { total: 0, count: 0 },
      teacherHours,
    });
  }),
);

app.get(
  "/api/manage/audit",
  adm,
  wrap(async (q, r) =>
    r.json(
      await AuditLog.find()
        .populate("actor", "fullName role")
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
    ),
  ),
);

/* ====================== LEVELS ====================== */
app.get(
  "/api/levels",
  any,
  wrap(async (q, r) => {
    let levels = await Level.find().sort({ order: 1, _id: 1 }).lean();
    if (q.u.role === "student") {
      if (await Enrollment.countDocuments({ student: q.u.id })) {
        const active = await Enrollment.exists({
          student: q.u.id,
          status: "active",
          $or: [{ endDate: null }, { endDate: { $gte: new Date() } }],
        });
        if (!active) levels = [];
      }
    }
    r.json(levels);
  }),
);

const lvl = (b) => {
  const m = Array.isArray(b.map) ? b.map.map(String) : [],
    j = m.join(""),
    cfg = b.cfg && typeof b.cfg == "object" ? b.cfg : null;
  if (
    !m.length ||
    new Set(m.map((x) => x.length)).size > 1 ||
    !/^[.#HGCEB]+$/.test(j)
  )
    throw new Error("Map rows must have equal length");
  if (!cfg && (!j.includes("H") || !j.includes("G")))
    throw new Error("Map needs a hero (H) and a goal (G)");
  return {
    title: String(b.title || "Untitled"),
    goal: String(b.goal || ""),
    starter: String(b.starter || ""),
    ref: String(b.ref || ""),
    map: m,
    bg: String(b.bg || ""),
    order: +b.order || 0,
    cfg,
  };
};
app.post(
  "/api/admin/levels",
  educator,
  wrap(async (q, r) => r.json(await Level.create(lvl(q.body)))),
);
app.put(
  "/api/admin/levels/:id",
  educator,
  wrap(async (q, r) =>
    r.json(
      await Level.findByIdAndUpdate(q.params.id, lvl(q.body), { new: true }),
    ),
  ),
);
app.delete(
  "/api/admin/levels/:id",
  educator,
  wrap(async (q, r) => {
    await Level.findByIdAndDelete(q.params.id);
    r.json({ ok: true });
  }),
);

/* ====================== SPRITES (Cloudinary + MongoDB) ====================== */
const ENT = ["hero", "enemy", "npc"];
const validEnt = (e) =>
  /^(hero|npc|enemy|enemy_[a-z0-9]{2,16})$/.test(String(e));
const validImage = (url) =>
  /^data:image\/(png|jpeg|webp|gif);base64,/.test(url || "");

async function uploadImage(dataUrl, folder) {
  if (!validImage(dataUrl)) throw new Error("Invalid image");
  const result = await cloudinary.uploader.upload(dataUrl, {
    folder,
    resource_type: "image",
    allowed_formats: ["png", "jpg", "jpeg", "webp", "gif"],
  });
  return { url: result.secure_url, publicId: result.public_id };
}

app.get(
  "/api/sprites",
  wrap(async (q, r) => {
    const out = {},
      ents = new Set(ENT),
      sprites = await SpriteAsset.find().lean();
    for (const s of sprites) ents.add(s.ent);
    for (const e of ents) out[e] = {};
    for (const s of sprites) out[s.ent][s.state] = s.frames.map((f) => f.url);
    const config = await SpriteConfig.findOne({ key: "main" }).lean();
    out._cfg = config?.config || {};
    r.json(out);
  }),
);

app.post(
  "/api/admin/sprite-config",
  educator,
  wrap(async (q, r) => {
    const { ent, s, x, y, ms } = q.body;
    if (!validEnt(ent)) throw new Error("Bad request");
    const n = (v, a, b, d) => Math.min(b, Math.max(a, +v || d));
    const values = {
      s: n(s, 0.2, 3, 1),
      x: n(x, -1, 1, 0),
      y: n(y, -1, 1, 0),
      ms: n(ms, 30, 600, 130),
    };
    const config = await SpriteConfig.findOneAndUpdate(
      { key: "main" },
      { $set: { [`config.${ent}`]: values } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    r.json(config.config[ent]);
  }),
);

app.post(
  "/api/admin/sprites",
  educator,
  wrap(async (q, r) => {
    const { ent, state, frames } = q.body;
    if (
      !validEnt(ent) ||
      !/^[a-z_]{2,20}$/.test(state || "") ||
      !Array.isArray(frames) ||
      frames.length > 200
    )
      throw new Error("Invalid sprite request");
    for (const f of frames)
      if (!validImage(f)) throw new Error("Invalid sprite frame");
    const uploaded = [];
    try {
      for (const f of frames)
        uploaded.push(
          await uploadImage(f, `codequest/sprites/${ent}/${state}`),
        );
      await SpriteAsset.findOneAndUpdate(
        { ent, state },
        { $set: { frames: uploaded } },
        { upsert: true, new: true },
      );
    } catch (error) {
      await Promise.allSettled(
        uploaded.map((f) => cloudinary.uploader.destroy(f.publicId)),
      );
      throw error;
    }
    r.json({ ok: true });
  }),
);

app.post(
  "/api/admin/map-image",
  educator,
  wrap(async (q, r) => {
    const result = await uploadImage(q.body.dataUrl, "codequest/maps");
    r.json({ url: result.url });
  }),
);

/* ====================== LPC character parts ====================== */
let CAT = null;
app.get("/api/lpc/catalog", (q, r) => {
  const root = path.join(__dirname, "lpc", "sheet_definitions");
  if (
    !fs.existsSync(root) ||
    !fs.existsSync(path.join(__dirname, "lpc", "spritesheets"))
  )
    return r.json({ missing: true });
  if (!CAT) {
    CAT = [];
    (function walk(d) {
      for (const f of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, f.name);
        if (f.isDirectory()) {
          walk(p);
          continue;
        }
        if (!f.name.endsWith(".json")) continue;
        let j;
        try {
          j = JSON.parse(fs.readFileSync(p, "utf8"));
        } catch (e) {
          continue;
        }
        if (!j.layer_1) continue;
        const layers = [];
        for (let i = 1; i <= 9; i++) {
          const l = j["layer_" + i];
          if (!l) continue;
          const { zPos, ...bt } = l;
          layers.push({ z: zPos ?? 100, bt });
        }
        const id = f.name.slice(0, -5);
        CAT.push({
          id,
          name: j.name || id,
          type: j.type_name || "other",
          layers,
          variants: j.variants || [],
          anims: j.animations || [],
        });
      }
    })(root);
  }
  r.json({ items: CAT });
});

/* ====================== STUDENTS (game admin) ====================== */
app.get(
  "/api/admin/students",
  educator,
  wrap(async (q, r) =>
    r.json(
      await User.find({ role: "student" })
        .select("fullName progress lastSeen createdAt")
        .sort({ fullName: 1 })
        .lean(),
    ),
  ),
);
app.delete(
  "/api/admin/students/:id",
  adm,
  wrap(async (q, r) => {
    await User.deleteOne({ _id: q.params.id, role: "student" });
    r.json({ ok: true });
  }),
);

/* ====================== SEED ====================== */
const R0 =
    "walk_right(n) · walk_left(n) · walk_up(n) · walk_down(n) · print(x)",
  R3 = R0 + " · walk(direction, n) · attack(direction, times) · say(text)",
  R4 = R3 + " · enemy_ahead(direction)",
  R5 = R4 + " · wall_ahead(direction) · jump(direction) · at_goal()";
const SEED = [
  [
    "Walk",
    "Reach the flag 🚩. Each line is one command, run top to bottom: order matters!",
    ["........", ".H......", "........", "......G.", "........"],
    "# Move the hero to the flag\nwalk_right(2)\n",
  ],
  [
    "Variables",
    "A variable stores a value. Use one called steps to collect all 3 coins, then reach the flag.",
    ["........", "........", "H.C.C.CG", "........", "........"],
    "steps = 2\nwalk_right(steps)\n",
  ],
  [
    "Loops",
    "Do not repeat yourself! A for loop repeats lines. Collect every coin and reach the flag.",
    ["########", "HCCCCCCG", "########"],
    "for i in range(7):\n    walk_right(1)\n",
  ],
  [
    "Arguments",
    "Functions take arguments. A dragon 🐉 (3 HP) blocks the way: defeat it, then reach the flag.",
    ["########", "H..B..G#", "########"],
    'walk_right(2)\nattack("right", 3)\n',
  ],
  [
    "Conditions",
    "if / else lets the code decide. Defeat every enemy 👹 on the way to the flag.",
    ["########", "HE..E.EG", "########"],
    "for i in range(12):\n    # if an enemy is ahead: attack. else: walk!\n    walk_right(1)\n",
  ],
  [
    "While + jump",
    "A while loop runs until something becomes true. Use wall_ahead() and jump() to cross the walls.",
    ["........", "H..#..#G", "........"],
    "while not at_goal():\n    walk_right(1)\n",
  ],
  [
    "Functions",
    "Create your own command with def! Three dragons: write smash() once and reuse it.",
    ["########", "HB.B.B.G", "########"],
    'def smash():\n    attack("right", 3)\n    walk_right(2)\n\nsmash()\n',
  ],
  [
    "Lists",
    "A list holds several values. Walk 2 steps along each direction in the list: right, down, right.",
    ["H......", ".......", "....G..", "......."],
    'path = ["right", "down"]\nfor d in path:\n    walk(d, 2)\n',
  ],
  [
    "elif",
    "Enemies and walls! Use if / elif / else: attack enemies, jump walls, otherwise walk.",
    ["########", "HE.#.EG.", "########"],
    'for i in range(12):\n    if enemy_ahead("right"):\n        attack("right")\n    # add elif for walls, else walk\n',
  ],
  [
    "Parameters",
    "Dragons on every side! Write smash(d) with a parameter and call it for each direction, then walk to the flag.",
    [".....", "..B..", ".BHBG", "..B..", "....."],
    'def smash(d):\n    attack(d, 3)\n\nsmash("up")\n',
  ],
  [
    "Boss run",
    "Put it all together: a while loop, if/else and attacks.",
    ["########", "H.B..BEG", "########"],
    "while not at_goal():\n    # attack if an enemy is ahead, else walk\n    walk_right(1)\n",
  ],
];

const wallRows = (w, h, f) =>
  Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x) =>
      x == 0 || y == 0 || x == w - 1 || y == h - 1 || f(x, y) ? "#" : ".",
    ).join(""),
  );
const RALL =
  R5 +
  " · idle(direction) · rest() · talk(direction) · npc_ahead(direction) · set_body(type) · set_skin(color) · set_hair(style, color) · wear_shirt(style, color) · wear_pants(style, color) · wear_shoes(style, color) · wear_hat(style, color) · hold_weapon(style) · change_color(slot, color) · remove(slot) · list_styles(slot) · list_colors(slot)";
const WORLD_SEED = [
  {
    title: "Open world",
    ref: RALL,
    goal: "Explore the village! Talk to Mira (say exactly what she wants to hear), loot items, fight monsters and reach the flag. Change your variables (health, stamina, size, speed, damage, name) and see what happens.",
    starter:
      '# Variables you can change: health, stamina, size, speed, damage, name\nname = "Explorer"\nsize = 1.5\nspeed = 2\n\nwalk_right(2)\nwalk_down(1)\ntalk("right")\nsay("hello")\n',
    bg: "",
    map: wallRows(
      30,
      20,
      (x, y) => (x == 12 && y > 3 && y < 16) || (y == 10 && x > 16 && x < 26),
    ),
    cfg: {
      hero: { x: 2, y: 2, size: 1 },
      goal: { x: 27, y: 17 },
      npcs: [
        {
          x: 5,
          y: 3,
          name: "Mira",
          icon: "👩‍🌾",
          size: 1,
          lines: ["Welcome, traveler!", 'Say hello to me with say("hello").'],
          expect: "hello",
          reply: "Nice to meet you! Take these coins.",
          hint: "Hmm? Try saying exactly: hello",
          reward: 5,
        },
      ],
      items: [
        { x: 8, y: 2, icon: "🪙", kind: "coin", amount: 1, name: "Coin" },
        {
          x: 9,
          y: 6,
          icon: "🧪",
          kind: "health",
          amount: 20,
          name: "Potion",
          opt: true,
        },
        {
          x: 20,
          y: 5,
          icon: "⚡",
          kind: "stamina",
          amount: 15,
          name: "Energy drink",
          opt: true,
        },
        {
          x: 22,
          y: 14,
          icon: "🗝️",
          kind: "item",
          amount: 1,
          name: "Key",
          opt: true,
        },
      ],
      enemies: [
        { x: 15, y: 5, name: "Slime", hp: 3, damage: 5, size: 1, opt: true },
        {
          x: 21,
          y: 12,
          name: "Goblin",
          hp: 5,
          damage: 8,
          size: 1.1,
          opt: true,
        },
      ],
    },
  },
  {
    title: "Design your hero",
    ref: RALL,
    goal: "Make your own character with code! You start already dressed. Open the Character lab to see style names, then use set_hair(), wear_shirt(), wear_pants(), set_skin() and more.",
    starter:
      'set_body("male")\n# set_hair("style", "color")   <- open the Character lab or the PDF guide for style names\n# wear_shirt("style", "color")\nname = "My hero"\nprint("Look at my new style!")\n',
    bg: "",
    map: wallRows(10, 7, () => false),
    cfg: { hero: { x: 4, y: 3, size: 1.4 } },
  },
];

mongoose
  .connect(MONGODB_URI)
  .then(async () => {
    const existingAdmin = await User.findOne({ key: ADMIN_NAME.toLowerCase() });
    if (!existingAdmin)
      await User.create({
        fullName: ADMIN_NAME,
        key: ADMIN_NAME.toLowerCase(),
        hash: await bcrypt.hash(ADMIN_PASSWORD, 12),
        role: "admin",
      });
    else if (existingAdmin.role !== "admin")
      throw new Error(
        "ADMIN_NAME is already used by a non-admin account. Choose a different ADMIN_NAME in .env.",
      );
    if (!(await Level.countDocuments()))
      await Level.insertMany(
        SEED.map(([title, goal, map, starter], i) => ({
          title,
          goal,
          map,
          starter,
          order: i + 1,
          bg: "",
          ref: i < 3 ? R0 : i < 4 ? R3 : i < 5 ? R4 : R5,
        })),
      );
    if (!(await Meta.findOne({ k: "worldSeed" }))) {
      const n = await Level.countDocuments();
      await Level.insertMany(
        WORLD_SEED.map((l, i) => ({ ...l, order: n + i + 1 })),
      );
      await Meta.create({ k: "worldSeed", v: true });
    }
    app.listen(PORT, "0.0.0.0", () =>
      console.log(
        `CodeQuest running: http://localhost:${PORT}  (admin: /admin)`,
      ),
    );
  })
  .catch((e) => {
    console.error("MongoDB connection failed:", e.message);
    process.exit(1);
  });
