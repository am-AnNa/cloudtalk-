// server.js
const fs = require("fs");
const path = require("path");
const express = require("express");
const multer = require("multer");
const http = require("http");
const { WebSocketServer } = require("ws");

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 8080;
const CHAT_HISTORY = path.join(__dirname, "pre_chat.txt");
const UPLOADS_FOLDER = path.join(__dirname, "uploads");

// ensure folders/files
if (!fs.existsSync(UPLOADS_FOLDER)) fs.mkdirSync(UPLOADS_FOLDER, { recursive: true });
if (!fs.existsSync(CHAT_HISTORY)) fs.writeFileSync(CHAT_HISTORY, "", "utf8");

// multer setup for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_FOLDER),
  filename: (req, file, cb) => {
    // generate unique filename to avoid collisions
    const safeName = Date.now() + "-" + file.originalname.replace(/\s+/g, "_");
    cb(null, safeName);
  }
});
const upload = multer({ storage });

// serve static web files
app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(UPLOADS_FOLDER));

// upload endpoint (client uploads with fetch POST)
app.post("/upload", upload.single("file"), (req, res) => {
  if (!req.file) return res.status(400).json({ ok: false, error: "No file" });

  const filename = req.file.filename;
  const original = req.file.originalname;
  const url = `/uploads/${encodeURIComponent(filename)}`;

  // Broadcast from server side (we'll push the message into the websocket loop)
  const sys = {
    type: "file",
    name: req.body.name || "Unknown",
    filename: original,
    storedName: filename,
    url: url,
    timestamp: Date.now(),
    system: true
  };
  broadcastJSON(sys);
  saveHistory(sys);

  res.json({ ok: true, filename, url });
});

// ---------- WebSocket server ----------
const wss = new WebSocketServer({ server });

let clients = new Map(); // ws -> {name, color}
const COLOR_POOL = ["#00bcd4", "#ff5722", "#4caf50", "#9c27b0", "#ffc107", "#e91e63", "#03a9f4", "#8bc34a"];
let availableColors = COLOR_POOL.slice();

function pickColor() {
  if (availableColors.length === 0) availableColors = COLOR_POOL.slice();
  const idx = Math.floor(Math.random() * availableColors.length);
  const col = availableColors[idx];
  availableColors.splice(idx, 1);
  return col;
}

function saveHistory(obj) {
  try {
    fs.appendFileSync(CHAT_HISTORY, JSON.stringify(obj) + "\n");
  } catch (e) {
    console.error("Failed to save chat history:", e);
  }
}

function broadcastJSON(obj) {
  const txt = JSON.stringify(obj);
  for (const ws of wss.clients) {
    if (ws.readyState === ws.OPEN) ws.send(txt);
  }
  // no save here; callers may call saveHistory separately if needed
}

wss.on("connection", (ws, req) => {
  // send previous history to this ws (line by line)
  try {
    const data = fs.readFileSync(CHAT_HISTORY, "utf8");
    if (data && data.trim().length) {
      // send history as a single message: {type: "history", items: [...]}
      const items = data.trim().split("\n").map(line => {
        try { return JSON.parse(line); } catch { return null; }
      }).filter(x => x !== null);
      ws.send(JSON.stringify({ type: "history", items }));
    } else {
      ws.send(JSON.stringify({ type: "history", items: [] }));
    }
  } catch (e) {
    ws.send(JSON.stringify({ type: "history", items: [] }));
  }

  // wait for join message from client to set name
  ws.on("message", (msg) => {
    try {
      const obj = JSON.parse(msg.toString());
      if (obj.type === "join") {
        const name = (obj.name || "Anonymous").trim().substring(0, 50);
        const color = pickColor();
        clients.set(ws, { name, color });

        // announce to everyone
        const sys = { type: "system", message: `${name} joined the chat`, timestamp: Date.now(), system: true };
        broadcastJSON(sys);
        saveHistory(sys);
      }
      else if (obj.type === "msg") {
        const meta = clients.get(ws) || { name: "Anonymous", color: "#ffffff" };
        const message = obj.message || "";
        const out = {
          type: "msg",
          name: meta.name,
          color: meta.color,
          message,
          timestamp: Date.now()
        };
        broadcastJSON(out);
        saveHistory(out);
      }
      else if (obj.type === "download_request") {
        // not needed for web version since uploads are direct links
      }
    } catch (e) {
      console.error("Bad message:", e);
    }
  });

  ws.on("close", () => {
    const meta = clients.get(ws);
    if (meta) {
      const sys = { type: "system", message: `${meta.name} left the chat`, timestamp: Date.now(), system: true };
      broadcastJSON(sys);
      saveHistory(sys);
      // free color
      // push this color back into pool for reuse
      availableColors.push(meta.color);
      clients.delete(ws);
    }
  });

  ws.on("error", (e) => {
    console.error("WS Error", e);
  });
});

// start HTTP + WS server
server.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on 0.0.0.0:${PORT}`);
});
