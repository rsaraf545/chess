# Local Chess

Two-player chess over WiFi. One machine runs the server; both players connect via their own browser.

## Requirements

Node.js 18+

## Setup

```bash
cd chess
npm install
node server.js
```

The server prints a local network URL and a QR code on startup.
Scan the QR code or type the URL in any browser on the same WiFi network.

## Pages

| URL | Description |
|---|---|
| `/` | Lobby — enter names, pick time control, start game |
| `/game.html` | Live game board |
| `/history.html` | Past game results |

## Features

- Real-time two-player chess (Socket.io)
- 5 / 10 / 15 / 30 minute time controls
- Full chess rules (chess.js): castling, en passant, promotion, stalemate, 50-move rule, threefold repetition
- Board orientation flips — each player sees their pieces at the bottom
- Captured pieces display with material advantage
- 60-second reconnection grace period (refresh mid-game and resume)
- Game history saved to `data/games.json`
- Responsive — works on desktop and phone

## Game data

Saved to `data/games.json`. Delete this file to clear history.
