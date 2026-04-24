#!/usr/bin/env node
/**
 * Sam's App Factory — Standalone Server
 * Serves the built React app + handles project upload/download/serve + APK build.
 *
 * Usage:
 *   node server.js
 *   PORT=8080 node server.js   (optional custom port)
 */

const express    = require("express");
const multer     = require("multer");
const path       = require("path");
const fs         = require("fs");
const archiver   = require("archiver");
const { execSync, exec } = require("child_process");

const app  = express();
const PORT = process.env.PORT || 3000;

const PROJECTS_DIR = path.join(__dirname, "projects");
const WWW_DIR      = path.join(__dirname, "www");

if (!fs.existsSync(PROJECTS_DIR)) fs.mkdirSync(PROJECTS_DIR, { recursive: true });

// ── CORS for dev use ──────────────────────────────────────────────────────────
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") { res.sendStatus(204); return; }
  next();
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ── Detect build tools ────────────────────────────────────────────────────────
function detectMode() {
  try { execSync("bubblewrap --version", { stdio: "pipe" }); return "bubblewrap"; } catch {}
  try { execSync("cap --version",        { stdio: "pipe" }); return "capacitor";  } catch {}
  return "zip-only";
}
const BUILD_MODE = detectMode();
console.log(`Build mode: ${BUILD_MODE}`);

// ── Multer ────────────────────────────────────────────────────────────────────
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 * 1024 * 1024 } });

function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// ── API: project upload ───────────────────────────────────────────────────────
app.post("/api/app-factory/upload", upload.array("files"), (req, res) => {
  try {
    const files = req.files;
    if (!files || !files.length) { res.status(400).json({ error: "No files" }); return; }
    const projectId = req.body.projectId || genId();
    const name      = req.body.name || "Untitled App";
    const dir       = path.join(PROJECTS_DIR, projectId);
    fs.mkdirSync(dir, { recursive: true });
    for (const f of files) {
      const dest = path.join(dir, f.originalname);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, f.buffer);
    }
    fs.writeFileSync(path.join(dir, "__meta.json"), JSON.stringify({ id: projectId, name, createdAt: new Date().toISOString() }));
    res.json({ projectId, name });
  } catch (e) { res.status(500).json({ error: String(e) }); }
});

// ── API: list projects ────────────────────────────────────────────────────────
app.get("/api/app-factory/projects", (_req, res) => {
  try {
    const projects = fs.readdirSync(PROJECTS_DIR)
      .map(id => {
        const m = path.join(PROJECTS_DIR, id, "__meta.json");
        try { return JSON.parse(fs.readFileSync(m, "utf8")); } catch { return null; }
      })
      .filter(Boolean);
    res.json(projects);
  } catch { res.json([]); }
});

// ── API: serve project files ──────────────────────────────────────────────────
app.get("/api/app-factory/serve/:projectId/*", (req, res) => {
  const projectId = req.params.projectId;
  const filePath  = req.params[0] || "index.html";
  const dir       = path.join(PROJECTS_DIR, projectId);
  if (!fs.existsSync(dir)) { res.status(404).send("Project not found"); return; }
  const safe = path.join(dir, filePath.replace(/\.\./g, ""));
  if (!fs.existsSync(safe) || fs.statSync(safe).isDirectory()) {
    const idx = path.join(dir, "index.html");
    if (fs.existsSync(idx)) { res.sendFile(idx); return; }
    res.status(404).send("Not found"); return;
  }
  res.sendFile(safe);
});

// ── API: download project as ZIP ──────────────────────────────────────────────
app.get("/api/app-factory/download/:projectId", (req, res) => {
  const dir  = path.join(PROJECTS_DIR, req.params.projectId);
  if (!fs.existsSync(dir)) { res.status(404).json({ error: "Not found" }); return; }
  let name = req.params.projectId;
  try { name = JSON.parse(fs.readFileSync(path.join(dir, "__meta.json"), "utf8")).name || name; } catch {}
  const safeName = name.replace(/[^a-z0-9]/gi, "_");
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="${safeName}.zip"`);
  const arc = archiver("zip", { zlib: { level: 9 } });
  arc.pipe(res);
  arc.glob("**/*", { cwd: dir, ignore: ["__meta.json"] });
  arc.finalize();
});

// ── API: delete project ───────────────────────────────────────────────────────
app.delete("/api/app-factory/projects/:projectId", (req, res) => {
  const dir = path.join(PROJECTS_DIR, req.params.projectId);
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true });
  res.json({ ok: true });
});

// ── APK build server (port 3000 compat) ──────────────────────────────────────
app.get("/status", (_req, res) => res.json({ status: "online", mode: BUILD_MODE }));

app.post("/build", upload.fields([{ name: "files" }, { name: "icon" }]), (req, res) => {
  const appName  = (req.body.appName || "MyApp").replace(/[^a-z0-9_-]/gi, "_");
  const outDir   = path.join(PROJECTS_DIR, "_apk_builds", appName);
  fs.mkdirSync(outDir, { recursive: true });

  const files    = (req.files["files"]  || []);
  const iconFile = (req.files["icon"]   || [])[0];
  for (const f of files)  fs.writeFileSync(path.join(outDir, f.originalname), f.buffer);
  if (iconFile)           fs.writeFileSync(path.join(outDir, iconFile.originalname), iconFile.buffer);

  if (BUILD_MODE === "bubblewrap") {
    exec(`cd "${outDir}" && bubblewrap build --manifest index.html`, (err, stdout, stderr) => {
      if (err) {
        console.error(stderr);
        res.status(500).json({ error: "Bubblewrap build failed", detail: stderr });
      } else {
        res.json({ message: "APK built with Bubblewrap", downloadUrl: `http://localhost:${PORT}/api/app-factory/download/apk_${appName}` });
      }
    });
    return;
  }

  // Fallback: zip everything up
  const zipPath = path.join(PROJECTS_DIR, `${appName}_build.zip`);
  const output  = fs.createWriteStream(zipPath);
  const arc     = archiver("zip", { zlib: { level: 9 } });
  arc.pipe(output);
  arc.glob("**/*", { cwd: outDir });
  arc.finalize();
  output.on("close", () => {
    res.json({
      message: `Files packaged (mode: ${BUILD_MODE}). Download the ZIP and use Android Studio or Bubblewrap to build the APK.`,
      downloadUrl: `http://localhost:${PORT}/builds/${appName}_build.zip`,
    });
  });
});

app.get("/builds/:file", (req, res) => {
  const f = path.join(PROJECTS_DIR, req.params.file);
  if (!fs.existsSync(f)) { res.status(404).send("Not found"); return; }
  res.download(f);
});

// ── Static files (React app) ──────────────────────────────────────────────────
app.use(express.static(WWW_DIR));
app.get("*", (_req, res) => res.sendFile(path.join(WWW_DIR, "index.html")));

app.listen(PORT, () => {
  console.log(`\n╔══════════════════════════════════════╗`);
  console.log(`║   Sam's App Factory                  ║`);
  console.log(`║   http://localhost:${PORT}               ║`);
  console.log(`║   Build mode: ${BUILD_MODE.padEnd(22)}║`);
  console.log(`╚══════════════════════════════════════╝\n`);
});
