# G1294 – Cobalt Capstan

A 2D physics-based industrial puzzle arcade game built from scratch with HTML5 Canvas, CSS3, and modular ES6 JavaScript.

Deep beneath the Earth's crust, the G1294 cobalt haulage network has collapsed. Playing as a mining engineer, you must rig **cobalt-alloy capstan mechanisms**, crank **discrete ratchet tension**, and bank **heavy cargo barges** off **angled bumper walls** through shifting underground currents, unstable catwalks, and magnetic ore tremors to restore all four mining sectors.

---

## Key Mechanics

- **Two-Node & Multi-Node Capstans**: Connect mechanical anchor chains between capstan winches, relay sheaves, and heavy cargo barges. Interlocked arrays require specific engagement sequences, and operating a capstan on-site grants a **×1.2 manual crank boost**.
- **Ratchet-Driven Chain Tension & Stress**: Wind (`R`) or slacken (`Q`) discrete ratchet notches to build spring-damper tension, then snap-release (`F`) the pawl to launch barges with momentum. Chains pinched by rock or overloaded during magnetic surges accumulate stress and can snap.
- **Indirect Angled Bumper Rebounds & Trajectory Predictor**: Solid rock bulkheads block direct paths. Barge deliveries require banking off calibrated angled bumper deflectors (`click` to cycle angles or `drag` to fine-tune), assisted by a live ballistic & rebound trajectory predictor, and multi-barge sectors model elastic barge-to-barge collisions.
- **Environmental Hazards**:
  - **Shifting Underground Currents** with cycle countdowns and directional warning states
  - **Magnetic Ore Tremors** with charge-up telegraphs and radial/swirl field forces
  - **Unstable Engineer Catwalks**, **Collapsing Rock Chutes**, **Moving Hydraulic Barriers**, and **Abyssal Sumps**
- **Procedural Web Audio Synthesizer**: Real-time underground ambience, ratchet clicks, chain tension acoustics, metallic bumper rebounds, magnetic warning pulses, and victory fanfare—zero external audio assets required.
- **Full Offline Mode & PWA Support**: Includes a Service Worker (`sw.js`) and Web App Manifest (`manifest.webmanifest`) that cache all game assets locally, plus an **Offline-First Mode** toggle and live connection/cache indicator in Settings.
- **Selectable Visual Themes & High-Contrast Mode**: Switch between **Cobalt Deep**, **Amber Foundry**, **Emerald Brine**, and **Crimson Core** (`T` or Settings/Menu switcher), plus an optional **High-Contrast HUD** toggle.
- **Interactive Visual Clue System**: Open 3-step tactical clues (`H`) with progress dots, live canvas target halos, suggested chain-route arcs, bumper target angle ghosts, and ratchet readiness prompts.

---

## Controls

| Input | Action |
|---|---|
| `A` / `D` or `←` / `→` | Move engineer left / right |
| `Space` | Jump |
| `E` | Rig / select nearby capstan mechanism |
| `Click / Drag` (Mouse or Touch) | Connect chains from capstan (through optional relay) to barge, or aim adjustable bumpers |
| `Tab` / `Shift+Tab` | Cycle active capstan node or adjustable bumper deflector |
| `[` / `]` | Rotate selected adjustable bumper angle via keyboard |
| `R` / `Q` or `Mouse Wheel` | Wind ratchet (+1 tension) / Slacken ratchet (-1 tension) |
| `F` | Unlatch active chain pawl for momentum launch |
| `H` | Show / hide progressive tactical clue & visual canvas overlays |
| `T` | Cycle visual mine theme (`Cobalt`, `Amber`, `Emerald`, `Crimson`) |
| `?` | Toggle quick-controls keyboard cheat sheet |
| `B` | Emergency barge recall |
| `M` | Toggle mute |
| `Esc` | Pause / resume |

---

## The Four Sectors

1. **Sector 01 – The First Capstan** *(Medium)*  
   Upper Cobalt Gallery featuring a two-node capstan, central bulkhead, beginner-friendly tutorial callouts, and an adjustable rebound deflector.
2. **Sector 02 – The Shifting Veins** *(Hard)*  
   Dual-chamber mineral brine facility introducing shifting underground currents, an oscillating rail-mounted bumper, relay routing, and magnetic ore tremors.
3. **Sector 03 – The Fractured Deep Mine** *(Very Hard)*  
   Multi-barge haulage puzzle with an interlocked 4-node capstan array, unstable collapsing engineer catwalks, falling rock chutes, and twin magnetic anomalies.
4. **Sector 04 – The Cobalt Core** *(Expert)*  
   Final restoration mission around the dormant Central Cobalt Core reactor housing—simultaneously routing two ultra-heavy barges past moving hydraulic barriers, rapid currents, dual magnetic tremors, and a 4-bumper deflector array, culminating in a full network reactivation sequence.

---

## Local Execution

Because the project uses native ES Modules (`<script type="module">`), serve the directory over a local HTTP server:

```bash
# Option 1: Python 3
python3 -m http.server 8080

# Option 2: Node.js
npx serve .
```

Then open `http://localhost:8080` in any modern desktop or touch browser.

### Automated Physics Verification

```bash
npm run check
npm test
```

---

## Project Architecture

```text
g1294-cobalt-capstan/
├── index.html                   # Single-screen viewport, HUD & modal screens
├── styles.css                   # Obsidian/cobalt/amber industrial UI styling
├── manifest.webmanifest         # PWA manifest for standalone offline play
├── sw.js                        # Service Worker asset cache
├── package.json                 # Node test & syntax verification scripts
├── README.md                    # Project documentation
├── .gitignore                   # Standard exclusions
├── .github/workflows/ci.yml     # GitHub Actions syntax & physics CI
├── assets/
│   └── icon.svg                 # Vector app emblem
├── tests/
│   ├── physics.test.mjs         # Deterministic 4-sector & physics test suite
│   └── themes-clues.test.mjs    # Theme palette & visual clue target tests
└── src/
    ├── main.js                  # Game loop, input orchestration, HUD & persistence
    ├── themes/
    │   └── themes.js            # Cobalt, Amber, Emerald & Crimson visual themes
    ├── audio/
    │   └── SoundEngine.js       # Procedural Web Audio API synthesizer
    ├── engine/
    │   └── ParticleSystem.js    # Sparks, dust, shockwave rings & floating telemetry
    ├── entities/
    │   ├── Engineer.js          # Platformer physics & character animation states
    │   └── CapstanManager.js    # Chain rigging, relay routing, ratchet & interlocks
    ├── levels/
    │   └── levels.js            # Configurations for Sectors 01–04
    ├── physics/
    │   ├── Vector2.js           # 2D vector & segment collision math
    │   └── PhysicsEngine.js     # Fixed-timestep barge, chain, bumper & hazard sim
    └── render/
        └── Renderer.js          # Multi-layer 2D Canvas visuals & animations
```
