# Recordly Mobile

A standalone, zero-build, mobile-first Progressive Web App (PWA) for reframing, zooming, captioning, trimming, and exporting videos directly on phones, tablets, and desktop browsers.

## Features

- **Adaptive layout**: Bottom tab inspector on phones (`100dvh`, safe-area inset padding, `44px` touch targets); side-by-side editor workspace on tablets and desktops.
- **Multiple video sources**:
  - Import any video from your camera roll or files.
  - Record directly from the front or rear camera (`getUserMedia` + `MediaRecorder`).
  - Launch the built-in animated demo clip immediately with one tap.
- **Live Recordly framing**: Curated bundled wallpapers, gradients, solid colors, background blur, padding, corner radius, drop shadow, and inset border presets.
- **Aspect ratios**: `16:9` (YouTube), `9:16` (Reels/TikTok), `1:1` (Square), `4:5` (Portrait), `4:3` (Classic), and `Auto`.
- **Smooth zoom regions & timed captions**: Add zoom-ins at the playhead, tap the preview to pick the focus point, adjust zoom strength, and add timed text captions.
- **Touch-friendly timeline**: Scrub playback and drag start/end trim handles with Pointer Events.
- **On-device export & share**: Renders locally using HTML5 Canvas + `MediaRecorder` (`MP4`/`WebM`) with Web Share API support on mobile devices.
- **Offline PWA**: Includes `manifest.webmanifest` and a service worker (`sw.js`) so you can install it to your home screen.

## Run locally

```bash
npm run mobile:dev
```

Then open `http://localhost:4173` on your browser (or your LAN IP on a phone on the same Wi-Fi network). Note that camera recording and PWA installation require HTTPS on remote origins (`localhost` is treated as secure).

## Deploy

The entire `mobile/` folder is self-contained static HTML/CSS/JS + assets (`~900 KB`). Deploy `mobile/` directly to GitHub Pages, Netlify, Vercel, or Cloudflare Pages with no build step required.
