// Сервер для кликера (бета).
// Хранит данные в файле data.json. Админ-действия требуют токен ADMIN_TOKEN.
const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
app.use(express.json({ limit: "256kb" }));

const DATA_FILE = path.join(__dirname, "data.json");
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "change-me";

// --- Простое хранилище ---
let db = { users: {}, shared: { bans: [], promos: [], uses: {} }, board: {} };
try {
  db = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
} catch (e) {}

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.writeFile(DATA_FILE, JSON.stringify(db), () => {});
  }, 500);
}

function isAdmin(req) {
  return req.get("X-Admin-Token") === ADMIN_TOKEN;
}

// Проверка, что это число и не отрицательное
function safeNum(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

// --- Проверка работы ---
app.get("/", (req, res) => res.json({ ok: true, name: "clicker-server" }));

// --- Личный прогресс игрока ---
app.get("/state/:uid", (req, res) => {
  res.json({ state: db.users[req.params.uid] || null });
});

app.put("/state/:uid", (req, res) => {
  const uid = req.params.uid;
  const st = req.body && typeof req.body === "object" ? req.body : {};
  db.users[uid] = { ...st, updated: Date.now() };
  save();
  res.json({ ok: true });
});

// --- Общие баны ---
app.get("/bans", (req, res) => res.json({ bans: db.shared.bans }));

app.put("/bans", (req, res) => {
  if (!isAdmin(req)) return res.status(403).json({ error: "forbidden" });
  db.shared.bans = Array.isArray(req.body.bans) ? req.body.bans.slice(0, 5000) : [];
  save();
  res.json({ ok: true });
});

// --- Промокоды ---
app.get("/promos", (req, res) => res.json({ promos: db.shared.promos, uses: db.shared.uses }));

app.put("/promos", (req, res) => {
  if (!isAdmin(req)) return res.status(403).json({ error: "forbidden" });
  db.shared.promos = Array.isArray(req.body.promos) ? req.body.promos.slice(0, 1000) : [];
  save();
  res.json({ ok: true });
});

// Активация промокода: проверка на сервере
app.post("/promos/redeem", (req, res) => {
  const { uid, code } = req.body || {};
  const c = String(code || "").trim().toUpperCase();
  const promo = db.shared.promos.find(p => p.code === c);
  if (!promo) return res.status(404).json({ error: "not_found" });

  const user = db.users[uid] || { redeemed: [] };
  user.redeemed = user.redeemed || [];
  if (user.redeemed.includes(c)) return res.status(409).json({ error: "already" });

  const uses = db.shared.uses[c] || 0;
  if (promo.maxUses > 0 && uses >= promo.maxUses) return res.status(410).json({ error: "limit" });

  db.shared.uses[c] = uses + 1;
  user.redeemed.push(c);
  db.users[uid] = user;
  save();
  res.json({ ok: true, promo: { type: promo.type, amount: safeNum(promo.amount, 0) } });
});

// --- Таблица лидеров ---
app.get("/board", (req, res) => {
  const rows = Object.entries(db.board)
    .map(([uid, r]) => ({ uid, ...r }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
  res.json({ rows });
});

app.put("/board/:uid", (req, res) => {
  const b = req.body || {};
  db.board[req.params.uid] = {
    name: String(b.name || "Игрок").slice(0, 20),
    score: safeNum(b.score, 0),
    clicks: safeNum(b.clicks, 0),
    level: safeNum(b.level, 1),
    updated: Date.now()
  };
  save();
  res.json({ ok: true });
});

const PORT = process.env.PORT || 10000;
app.listen(PORT, () => console.log("Сервер запущен на порту " + PORT));
