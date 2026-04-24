# Sam's App Factory

Elite builder with phone preview, project library, QR output, and local APK trigger.

## Quick Start

**Requirements:** Node.js 18 or newer

```bash
# 1. Install dependencies (one time only)
npm install

# 2. Start the server
npm start
```

Then open **http://localhost:3000** in your browser.

---

## What It Does

| Feature | How it works |
|---------|-------------|
| Drop files | Drag index.html, images, JS into the upload zone |
| Phone preview | Renders your app inside a phone frame instantly |
| Save projects | Saved to your browser's local storage (IndexedDB) |
| Build APK | Packages your files into a ZIP download + generates a QR code |
| QR code | Scan with any phone — downloads the full ZIP or opens the live web app |
| Open Live App | Hosted on this server, accessible from any device on your network |

---

## Build a Real APK (Optional)

By default, **Build APK** creates a ZIP of your project files.

To get an actual installable Android APK, install one of these tools:

### Option A — Bubblewrap (easiest, for PWAs)
```bash
npm install -g @bubblewrap/cli
bubblewrap
```

### Option B — Capacitor + Android Studio
```bash
npm install -g @capacitor/cli
# Also install Android Studio and set ANDROID_HOME
```

The server auto-detects which tool is available and uses it automatically.

---

## Custom Port

```bash
PORT=8080 npm start
```

---

## Network Access

To access from another device (phone, tablet) on the same Wi-Fi:

```
http://<your-computer-ip>:3000
```

Find your IP with `ipconfig` (Windows) or `ifconfig` (Mac/Linux).

---

## File Structure

```
sams-app-factory/
├── www/            Built React app (do not edit)
├── projects/       Uploaded project files (auto-created)
├── server.js       Main server
├── package.json    Dependencies
└── README.md       This file
```
