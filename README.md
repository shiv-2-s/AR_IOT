# CircuitSpace AR — Collaborative IoT Hardware Learning Platform

A web-based collaborative Augmented Reality (AR) and interactive 3D classroom platform for teaching IoT hardware components in real time.

## Supported Hardware Boards
- **Arduino Uno R3** — ATmega328P DIP microcontroller, USB-B, DC barrel jack, 5V regulator, ICSP, 16 MHz crystal, built-in LED L, 14 digital pins, 6 analog pins, power rail, and rear solder layer.
- **ESP32 DevKit V1** — ESP-WROOM-32 RF module, 2.4 GHz PCB antenna, Micro-USB/CP2102 bridge, 3.3V regulator, EN & BOOT buttons, blue LED, 30 perimeter GPIO/ADC/DAC/power pins, and rear pinout layer.
- **Raspberry Pi 4 Model B** — BCM2711 SoC, LPDDR4 RAM, Wi-Fi/BT shield, USB-C power, dual Micro-HDMI, Gigabit Ethernet, USB 3.0 & 2.0 stacks, CSI/DSI connectors, interactive 40-pin GPIO header highlights, and underside MicroSD slot.

## Key Features
- **Teacher Studio**: Host live sessions, generate 6-character session codes & scannable QR codes, switch hardware models, rotate/zoom/highlight pins, enable **Teacher Spotlight** (dims surrounding parts), trigger synchronized **Power Flow / LED Blink / Pin Scan** animations, monitor Guided vs. Exploration student counts, send announcements, launch live **Quick Knowledge Checks**, and end sessions.
- **Student Classroom (Dual Interaction Modes)**:
  - **Guided Mode (Default)**: Synchronized read-only view following the teacher's rotations, zoom, pin selections, spotlight, and animations.
  - **Exploration Mode**: Independent local 3D/AR rotation, zoom, and pin inspection without affecting the teacher or classmates, while still receiving announcements and quizzes.
  - **Return to Teacher Demo**: Immediately discards local exploration changes and snaps to the teacher's latest state while preserving the student's local AR placement.
- **AR Camera Mode & Digital 3D Viewer Toggle**: Switch anytime between live webcam AR (with a downloadable/printable **Tracking Card** detector + local "Place in View" anchor) and the Digital 3D Studio Viewer.
- **Self-Learning Lab**: Students can explore all boards, pin libraries, simulations, and practice quizzes independently without joining a session.

## Getting Started

```bash
npm install
npm run dev
```

- Frontend Dev Server: `http://localhost:5173`
- Backend Socket.IO / Express Server: `http://localhost:3001`

### Production Build
```bash
npm run build
npm start
```

## Cloud Hosting (Vercel, Hugging Face Spaces, Railway, Render)
Live Teacher ↔ Student classrooms support two automatic modes:

1. **Vercel (Zero Backend / No Credit Card):** Deploy directly to Vercel (`vercel.json` included). When no Socket.IO backend is attached, the app automatically switches to **WebRTC P2P Live Sync** (`src/lib/p2pClassroom.ts` via PeerJS), letting Teachers host sessions directly from their browser and Students join using the 6-character code or QR code!
2. **Full-Stack Node.js + Socket.IO Server:** Deploy with Docker (`Dockerfile`, ideal for free **Hugging Face Spaces** with no credit card), **Railway** (`railway.toml`), or **Render** (`render.yaml`). Or attach a backend URL to Vercel via `VITE_SOCKET_URL`.


