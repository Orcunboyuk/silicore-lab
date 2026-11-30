# PRODUCT.md — SILICORE LAB

## What SILICORE LAB Is
SILICORE LAB is a browser-native multi-architecture embedded systems, circuit physics, and protocol engineering workbench built to run standalone inside modern browsers (including restricted MEB/FATİH school networks with zero external CDNs).

## Target Users & Workflows
1. **Embedded engineers & makers:** Prototype multi-MCU systems (`Arduino`, `ESP32`, `RP2040`, `STM32`, `Teensy`, `ATtiny85`, `8051`), inspect live `I2C`/`SPI`/`UART`/`LoRa`/`CAN`/`RS-485`/`ESP-NOW`/`MQTT` traffic, and verify timing with a Logic Analyzer and 4-channel Oscilloscope + FFT.
2. **Students & instructors:** Complete hardware/firmware labs on breadboards or bare PCBs, check electrical mistakes via real ERC diagnostics, and run deterministic automated grading tests (`AutoGrader`) inside a Dedicated Web Worker.

## Core Architecture Guarantees
- **Offline / Zero-CDN:** Self-contained font stacks, custom SVG/HTML5 Canvas hardware visuals, local Vite build (`dist/`).
- **Real Simulation Isolation:** All CPU cycles (`avr8js`, `rp2040js`, C++ AST VM, MicroPython VM), MNA nonlinear circuit solving, and waveform capture run inside a Dedicated Web Worker.
- **No AI Cliché Chrome:** Pure physical laboratory aesthetics inspired by KiCad, Saleae Logic, Rigol oscilloscopes, and real FR-4 PCBs.
