# DESIGN.md — SILICORE LAB Visual System

## Surface Mode
**Operate** — Precision electronic design automation (EDA) and benchtop test equipment workbench. Information density, crisp coordinate precision, and category-fluent instrument layouts outrank decorative flourishes.

## Color Tokens
- `--bg-canvas`: `#0b0f14` (Matte black FR-4 solder mask workspace; light drafting mode `#f3f5f8`)
- `--bg-surface`: `#12171f` (Bench instrument enclosure)
- `--bg-well`: `#080b0f` (Recessed oscilloscope / terminal / memory grid well)
- `--border-hairline`: `#26303d` (1px crisp instrument bezel border)
- `--accent-copper`: `#f59e0b` (Active Run/Build state, selected component pin highlight)
- `--accent-signal`: `#22c55e` (Logic HIGH, clean ERC pass)
- `--accent-cyan`: `#38bdf8` (I2C/SPI/UART bus traces)
- `--accent-danger`: `#ef4444` (Short circuit, overcurrent burnout, compile error)

## Typography
- UI Controls & Labels: System sans stack (`IBM Plex Sans`, `Segoe UI`, `system-ui`, `sans-serif`) with zero external font CDNs.
- Measurements, Pinouts, Registers & Code: `JetBrains Mono`, `Cascadia Mono`, `Consolas`, `ui-monospace`, `monospace` with `font-variant-numeric: tabular-nums`.

## Component Craft Rules
- All PCB boards, ICs, sensors, displays, resistors, LEDs, servos, breadboards, and lab scopes use authentic custom SVG geometry and HTML5 `<canvas>` pixel/waveform rendering.
- Zero emoji icons, zero glowing neon borders, zero glassmorphism blurs, zero decorative gradients.
- Transitions limited to crisp 120–180ms state feedback (`prefers-reduced-motion` respected).
