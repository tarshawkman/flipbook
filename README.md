# Flipbook

A 100% client-side PDF-to-HTML5 flipbook web app. Everything runs locally in the browser with no backend server, no uploads, and no remote CDN scripts.

## Structure

```text
flipbook/
├── package.json                  # Workspace root & scripts
├── tsconfig.base.json            # Shared strict TypeScript config
├── vercel.json                   # Vercel build/output configuration
├── packages/
│   └── flipbook-core/            # Shared PDF, Flipbook, Storage, Audio & Exporter engine
│       └── src/
│           ├── pdfEngine.ts      # pdfjs-dist with locally bundled worker & windowed rendering
│           ├── storage.ts        # IndexedDB (idb) library, auto-clear policies, storage estimate
│           ├── audio.ts          # Optional synthesized page-turn audio (muted by default)
│           ├── exporter.ts       # Single .html & static .zip bundle exporter (jszip)
│           ├── standalonePlayer.ts # Zero-dependency vanilla JS/CSS player for exports
│           ├── styles.css        # Dark/light minimal theme, toolbar, drawers, modals
│           └── components/       # FlipbookApp, FlipbookViewer (StPageFlip), Drawers, ExportModal
└── web-app/                      # Client-side Vite + React web application
```

## Development

```bash
npm install
npm run dev:web
```

## Build & Typecheck

```bash
npm run typecheck
npm run build:web   # Outputs to web-app/dist/
```

## Deploy to Vercel

This repo includes [vercel.json](vercel.json) preconfigured for the workspace layout:

1. Push the repository to GitHub/GitLab/Bitbucket.
2. Import the repository in [vercel.com/new](https://vercel.com/new).
3. Click **Deploy** (Vercel automatically reads `vercel.json`).

## Keyboard Shortcuts

| Key | Action |
|---|---|
| `←` / `→` (or `PageUp` / `PageDown`) | Previous / Next page |
| `Home` / `End` | First / Last page |
| `+` / `-` | Zoom In / Zoom Out |
| `0` | Reset Zoom |
| `F` (or double-click) | Toggle Zen fullscreen mode |
| `Esc` | Exit fullscreen / close active drawer |
