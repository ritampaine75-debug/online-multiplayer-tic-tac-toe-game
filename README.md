# XO Live

![Build Status](https://img.shields.io/badge/build-passing-34d399?style=flat-square)
![License](https://img.shields.io/badge/license-MIT-38bdf8?style=flat-square)
![Firebase](https://img.shields.io/badge/Firebase-Realtime%20Database-f59e0b?style=flat-square)
![Deploy](https://img.shields.io/badge/deploy-Vercel-0f172a?style=flat-square)

A dark glassmorphism online multiplayer Tic Tac Toe web game powered by **Firebase Realtime Database** and **Anonymous Authentication**. Real players only — no bots, no simulated opponents, and no local pass-and-play mode.

---

## Features

- **Real-time online multiplayer** synced instantaneously via Firebase Realtime Database (`onValue` + atomic `runTransaction` updates).
- **Shareable invite links (`?room=CODE`)** with one-tap share/copy (`navigator.share` with clipboard fallback) and automatic room join after sign-in/username setup.
- **Online players & match requests** listing real online players from `presence` with live status (`lobby` / `searching` / `in-game`), challenge requests, countdown expiry, cancel, decline, and atomic accept-to-start flow.
- **Live leaderboard** tracking each player's wins, losses, and draws in `leaderboard/{uid}` with once-per-round `lastGameId` protection, top 10 ranking (`#1` gold, `#2` silver, `#3` bronze), and a pinned current-player row outside the top 10.
- **Random matchmaking** queue (`matchmaking/waiting`) with stale-slot cleanup and automatic host detection.
- **Private 4-digit rooms** with collision retry, one-tap copy, and clear error states for invalid, full, offline, or self-owned rooms.
- **First-time username onboarding** persisted in `localStorage` (1–16 characters) and editable from the home screen.
- **Live presence & disconnect handling** using `.info/connected`, `onDisconnect` hooks, periodic heartbeats, and an `"Opponent disconnected"` banner.
- **Two-player rematch flow** requiring mutual acceptance, alternating the starting player automatically while preserving scores.
- **Synthesized WebAudio sound effects** (moves, win/loss/draw chimes, notifications, copy ticks) with a persistent mute toggle — zero external audio files.
- **Dark glassmorphism UI** with ambient blurred orbs, neon SVG X/O marks, winning-line highlight animation, accessible labels, reduced-motion support, and mobile-first responsive layout.

---

## Screenshots

> Add your screenshots to a `docs/` folder and update the links below.

| Home Lobby | Live Match | Win State |
| --- | --- | --- |
| _Coming soon (`docs/home.png`)_ | _Coming soon (`docs/game.png`)_ | _Coming soon (`docs/win.png`)_ |

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8
- **Styling**: Tailwind CSS v4 (frosted-glass panels, compositor-only animations)
- **Icons**: Lucide React + custom neon SVG marks
- **Audio**: Native Web Audio API synthesizer
- **Backend / Realtime**: Firebase Anonymous Auth & Firebase Realtime Database (Spark free plan)

---

## How to Play

1. **Set a username** (1–16 characters) on your first visit. It is saved automatically in your browser.
2. **Choose a mode**:
   - **Find random player**: Joins an open waiting opponent immediately or creates a matchmaking room and waits until a real player connects.
   - **Create room**: Generates a unique 4-digit room code and a shareable `?room=CODE` invite link. You play as **X**.
   - **Join room / Invite link**: Enter a friend's 4-digit room code or open their `?room=CODE` link to auto-join as **O** (or rejoin your own seat).
   - **Online players / Challenge**: Send a live match request to any player marked **In lobby**. They receive an Accept/Decline prompt with a 60-second timer; the match starts only after they accept.
3. **Play in real time**: Moves are committed atomically via Firebase transactions. Both players see turns, online/offline indicators, scoreboard updates, and the winning line highlight without refreshing.
4. **Leaderboard & rematch**: Every finished round updates each player's `leaderboard/{uid}` record once (guarded by `lastGameId`). Accept **Rematch** to alternate starters while keeping scores, or **Leave room** to notify the opponent and clean up.

---

## Local Setup

### Prerequisites

- Node.js 20+ and npm

### Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in two browser profiles or devices to test real-time multiplayer.

### Type-Check & Build

```bash
npm run lint
npm run build
npm run preview
```

---

## Firebase Setup

This project is already configured to use an existing Firebase project on the **free Spark plan** (no billing required):

- **Project ID**: `tic-tac-toe-multiplayer-e1a0a`
- **Authentication**: Anonymous sign-in enabled (**Authentication → Sign-in method → Anonymous**)
- **Realtime Database**: Created in region **`asia-southeast1`**
  `https://tic-tac-toe-multiplayer-e1a0a-default-rtdb.asia-southeast1.firebasedatabase.app`

### Publish `database.rules.json`

1. Open the [Firebase Console](https://console.firebase.google.com/) and select `tic-tac-toe-multiplayer-e1a0a`.
2. Go to **Build → Realtime Database → Rules**.
3. Paste the contents of [`database.rules.json`](./database.rules.json) into the rules editor.
4. Click **Publish**.

Or deploy via the Firebase CLI:

```bash
npm install -g firebase-tools
firebase login
firebase deploy --only database --project tic-tac-toe-multiplayer-e1a0a
```

### Environment & Configuration Note

The client Firebase configuration inside `src/lib/firebase.ts` is the standard **public** Firebase web app configuration (safe to commit to client-side repositories). Security is enforced by Firebase Authentication and `database.rules.json`, not by hiding the web config. No secrets, admin SDK keys, or billing credentials are used anywhere in this repository.

---

## Vercel Deployment

1. Push this repository to GitHub.
2. In [Vercel](https://vercel.com/), click **Add New → Project** and import your repository.
3. Configure the build settings:
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. Click **Deploy** (no environment variables are required for the client web app).
5. After deployment, add your Vercel domain (e.g. `your-app.vercel.app`) to **Firebase Console → Authentication → Settings → Authorized domains** if prompted.

---

## Project Structure

```text
├── database.rules.json        # Firebase Realtime Database security rules
├── index.html                 # Entry HTML, meta tags, theme color, fonts
├── LICENSE                    # MIT License
├── package.json               # Scripts and dependencies
├── README.md                  # Documentation
├── vite.config.ts             # Vite configuration
└── src/
    ├── App.tsx                # Auth, presence, room listeners, screen routing
    ├── index.css              # Tailwind v4 theme, glass surfaces, animations
    ├── main.tsx               # React root mount
    ├── types/
    │   └── game.ts            # RTDB schema & UI TypeScript types
    ├── lib/
    │   ├── firebase.ts           # Firebase App, Auth, and RTDB setup
    │   ├── gameLogic.ts          # Win/draw detection, ranking, invite URL & validation
    │   ├── roomService.ts        # Primed transactions, rooms, leaderboard & match requests
    │   ├── shareInvite.ts        # Web Share API + clipboard invite link helper
    │   ├── sound.ts              # WebAudio sound synthesizer
    │   └── storage.ts            # localStorage helpers (username & sound toggle)
    └── components/
        ├── GameView.tsx          # Live board, memoized cells, invite link, rematch
        ├── HomeView.tsx          # Lobby actions, online players & leaderboard
        ├── LeaderboardPanel.tsx  # Live top 10 leaderboard + pinned player rank
        ├── MarkIcons.tsx         # Memoized neon SVG X/O marks and badges
        ├── MatchRequestBanner.tsx# Incoming challenge modal & outgoing status banner
        ├── OnlinePlayersPanel.tsx# Live presence list with Challenge buttons
        ├── TopHeader.tsx         # Wordmark and sound toggle
        ├── UsernameGate.tsx      # First-time username gate & edit modal
        └── WaitingView.tsx       # Matchmaking search, code & invite link card
```

---

## Security Rules Summary

`database.rules.json` enforces authenticated-only access across the exact Realtime Database schema:

- **`presence` / `presence/{uid}`**: Readable by authenticated users (for listing online players); writable only by its owner (`auth.uid == $uid`); validates `name` (1–16 chars), `online` (boolean), `lastSeen` (number), optional `uid` matching `$uid`, and optional `status` (`"lobby" | "searching" | "in-game"`).
- **`leaderboard/{uid}`**: Readable by authenticated users; writable only by its owner (`auth.uid == $uid`); validates `name` (1–16 chars), non-negative `wins`, `losses`, `draws`, numeric `updatedAt`, and string `lastGameId`.
- **`matchRequests/{toUid}/{reqId}`**: Recipient can read inbox (`auth.uid == $toUid`); sender can read their own request (`data.fromUid == auth.uid`); sender/recipient can write; validates `fromUid`, `fromName`, `toUid`, `toName`, `status` (`"pending" | "accepted" | "declined" | "cancelled"`), optional 4-digit `roomCode`, `createdAt`, and `expiresAt`.
- **`matchmaking/waiting`**: Readable and writable by authenticated users; validates `uid == auth.uid`, `name` (1–16 chars), 4-digit `roomCode`, and numeric `createdAt`.
- **`rooms/{4-digit-code}`**: Readable by authenticated users; writable only when creating a non-existent room, when the writer is a current participant (`players/X/uid` or `players/O/uid`), or when joining as `O` into a room without `O`. Validates `code`, `mode`, `status`, 9-character `board` (`^[-XO]{9}$`), `turn`, `winner`, `winningLine`, `scores`, `rematch`, and timestamps.

---

## License

Licensed under the [MIT License](./LICENSE). Copyright © 2026 XO Live contributors.
