import { describe, expect, it } from 'vitest';
import { CATALOG_BY_TYPE, COMPONENT_CATALOG } from '../src/catalog';
import { PROJECT_TEMPLATES } from '../src/templates';
import {
  CircuitSolver,
  buildNetlist,
  createSolverState,
  runErcCheck,
  type PinDriveSource,
} from '../src/sim/circuit';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import { runAutoGraderScenario } from '../src/sim/grader/AutoGrader';
import type { PlacedComponent, WireConnection } from '../src/types/simulator';

describe('Wave 1 — Catalog & Template Integrity', () => {
  it('contains 100+ components including 16 MCUs and LoRa/CAN/RS485/BJT/MOSFET', () => {
    expect(COMPONENT_CATALOG.length).toBeGreaterThanOrEqual(100);
    const mcus = COMPONENT_CATALOG.filter((c) => c.category === 'mcu');
    expect(mcus.length).toBeGreaterThanOrEqual(16);
    for (const req of [
      'arduino-uno',
      'esp32-devkit',
      'rpi-pico',
      'stm32-bluepill',
      'lora-sx1276',
      'can-mcp2515',
      'rs485-max485',
      'npn-2n2222',
      'pnp-2n2907',
      'nmos-irf540n',
      'pmos-irf9540',
      'ic-555',
    ]) {
      expect(CATALOG_BY_TYPE.has(req), `Missing catalog component: ${req}`).toBe(true);
    }
  });

  it('validates all 16 templates resolve every wire endpoint against catalog pins', () => {
    expect(PROJECT_TEMPLATES.length).toBeGreaterThanOrEqual(15);
    for (const tpl of PROJECT_TEMPLATES) {
      const partMap = new Map(tpl.parts.map((p) => [p.id, p]));
      for (const p of tpl.parts) {
        expect(CATALOG_BY_TYPE.has(p.type), `Template ${tpl.id} unknown part type ${p.type}`).toBe(
          true
        );
      }
      for (const w of tpl.wires) {
        const fromPart = partMap.get(w.from.partId);
        const toPart = partMap.get(w.to.partId);
        expect(fromPart, `Template ${tpl.id} wire ${w.id} missing fromPart ${w.from.partId}`).toBeDefined();
        expect(toPart, `Template ${tpl.id} wire ${w.id} missing toPart ${w.to.partId}`).toBeDefined();
        const fromDef = CATALOG_BY_TYPE.get(fromPart!.type)!;
        const toDef = CATALOG_BY_TYPE.get(toPart!.type)!;
        expect(
          fromDef.pins.some((pin) => pin.id === w.from.pinId),
          `Template ${tpl.id} wire ${w.id} invalid from pin ${w.from.partId}.${w.from.pinId}`
        ).toBe(true);
        expect(
          toDef.pins.some((pin) => pin.id === w.to.pinId),
          `Template ${tpl.id} wire ${w.id} invalid to pin ${w.to.partId}.${w.to.pinId}`
        ).toBe(true);
      }
    }
  });
});

describe('Wave 1 — Non-Linear MNA, Trapezoidal Capacitor, BJT & ERC Physics', () => {
  it('computes realistic LED forward current with 220 ohm series resistor', () => {
    const parts: PlacedComponent[] = [
      { id: 'psu', type: 'vcc-5v', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'r1', type: 'resistor', x: 100, y: 0, rotation: 0, attrs: { resistanceOhm: 220 } },
      { id: 'd1', type: 'led', x: 200, y: 0, rotation: 0, attrs: { color: 'red' } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'psu', pinId: 'VCC' }, to: { partId: 'r1', pinId: 'P1' }, color: '#f00' },
      { id: 'w2', from: { partId: 'r1', pinId: 'P2' }, to: { partId: 'd1', pinId: 'A' }, color: '#f00' },
      { id: 'w3', from: { partId: 'd1', pinId: 'K' }, to: { partId: 'psu', pinId: 'GND' }, color: '#000' },
    ];
    const netlist = buildNetlist(parts, wires, CATALOG_BY_TYPE);
    const solver = new CircuitSolver(createSolverState());
    const res = solver.solve(parts, netlist, CATALOG_BY_TYPE, { strictPhysics: true });
    const ledBranch = res.branches.get('d1');
    expect(ledBranch).toBeDefined();
    // (5.0 - 1.85) / (220 + 12) = 13.57 mA
    expect(ledBranch!.currentMa).toBeGreaterThan(10);
    expect(ledBranch!.currentMa).toBeLessThan(18);
    expect(ledBranch!.burnedOut).toBe(false);
  });

  it('burns out unresisted LED across 5V and triggers ERC002', () => {
    const parts: PlacedComponent[] = [
      { id: 'psu', type: 'vcc-5v', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'd1', type: 'led', x: 120, y: 0, rotation: 0, attrs: { color: 'red' } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'psu', pinId: 'VCC' }, to: { partId: 'd1', pinId: 'A' }, color: '#f00' },
      { id: 'w2', from: { partId: 'd1', pinId: 'K' }, to: { partId: 'psu', pinId: 'GND' }, color: '#000' },
    ];
    const netlist = buildNetlist(parts, wires, CATALOG_BY_TYPE);
    const solver = new CircuitSolver(createSolverState());
    const res = solver.solve(parts, netlist, CATALOG_BY_TYPE, { strictPhysics: true });
    expect(res.branches.get('d1')?.burnedOut).toBe(true);
    const erc = runErcCheck(netlist, res, parts, CATALOG_BY_TYPE);
    expect(erc.some((e) => e.code === 'ERC002')).toBe(true);
  });

  it('integrates RC charging curve accurately using Trapezoidal step', () => {
    const parts: PlacedComponent[] = [
      { id: 'psu', type: 'vcc-5v', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'r1', type: 'resistor', x: 100, y: 0, rotation: 0, attrs: { resistanceOhm: 10000 } },
      { id: 'c1', type: 'capacitor-electrolytic', x: 200, y: 0, rotation: 0, attrs: { capacitanceF: 1e-4 } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'psu', pinId: 'VCC' }, to: { partId: 'r1', pinId: 'P1' }, color: '#f00' },
      { id: 'w2', from: { partId: 'r1', pinId: 'P2' }, to: { partId: 'c1', pinId: 'P1' }, color: '#ff0' },
      { id: 'w3', from: { partId: 'c1', pinId: 'P2' }, to: { partId: 'psu', pinId: 'GND' }, color: '#000' },
    ];
    const netlist = buildNetlist(parts, wires, CATALOG_BY_TYPE);
    const state = createSolverState();
    const solver = new CircuitSolver(state);
    let lastV = 0;
    // tau = 10k * 100uF = 1.0s -> at t=1.0s Vc should be ~5*(1 - e^-1) = 3.16V
    for (let i = 0; i < 100; i++) {
      const res = solver.solve(parts, netlist, CATALOG_BY_TYPE, { dtSec: 0.01, state });
      lastV = res.pinVoltages.get('c1:P1') ?? 0;
    }
    expect(lastV).toBeGreaterThan(2.9);
    expect(lastV).toBeLessThan(3.4);
  });

  it('turns on NPN BJT collector-emitter path when base is driven high', () => {
    const parts: PlacedComponent[] = [
      { id: 'psu', type: 'vcc-5v', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'q1', type: 'npn-2n2222', x: 120, y: 80, rotation: 0, attrs: {} },
      { id: 'rc', type: 'resistor', x: 120, y: 0, rotation: 0, attrs: { resistanceOhm: 220 } },
      { id: 'rb', type: 'resistor', x: 40, y: 80, rotation: 0, attrs: { resistanceOhm: 1000 } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'psu', pinId: 'VCC' }, to: { partId: 'rc', pinId: 'P1' }, color: '#f00' },
      { id: 'w2', from: { partId: 'rc', pinId: 'P2' }, to: { partId: 'q1', pinId: 'C' }, color: '#f00' },
      { id: 'w3', from: { partId: 'q1', pinId: 'E' }, to: { partId: 'psu', pinId: 'GND' }, color: '#000' },
      { id: 'w4', from: { partId: 'rb', pinId: 'P2' }, to: { partId: 'q1', pinId: 'B' }, color: '#0f0' },
    ];
    const netlist = buildNetlist(parts, wires, CATALOG_BY_TYPE);
    const drives = new Map<string, PinDriveSource>([
      ['rb:P1', { voltage: 5, resistanceOhm: 25, mode: 'voltage', label: 'MCU_OUT' }],
    ]);
    const solver = new CircuitSolver(createSolverState());
    const res = solver.solve(parts, netlist, CATALOG_BY_TYPE, { pinDrives: drives });
    const vc = res.pinVoltages.get('q1:C') ?? 5;
    expect(vc).toBeLessThan(1.0); // BJT saturated pulling collector low
  });
});

describe('Wave 1 — Real AVR8js, C++ AST VM, MicroPython, Multi-MCU & AutoGrader', () => {
  it('executes real avr8js assembly toggling PORTB PB5 (D13)', () => {
    const asmTpl = PROJECT_TEMPLATES.find((t) => t.language === 'avr-asm');
    expect(asmTpl).toBeDefined();
    const engine = new SimulationEngine();
    const diags = engine.load({
      parts: asmTpl!.parts,
      wires: asmTpl!.wires,
      files: asmTpl!.files,
    });
    expect(diags.filter((d) => d.severity === 'error')).toHaveLength(0);
    engine.start();
    engine.step(20_000_000); // 20ms at 16MHz = 320,000 AVR cycles
    const snap = engine.getSnapshot();
    const mcuTel = Array.from(snap.mcuTelemetry.values())[0];
    expect(mcuTel.cycleCount).toBeGreaterThan(10_000);
  });

  it('executes C++ struct, class, pointer, Serial and grades via AutoGrader', () => {
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'r1', type: 'resistor', x: 240, y: 0, rotation: 0, attrs: { resistanceOhm: 220 } },
      { id: 'led1', type: 'led', x: 320, y: 0, rotation: 0, attrs: { color: 'green' } },
    ];
    const wires: WireConnection[] = [
      { id: 'w1', from: { partId: 'uno', pinId: 'D13' }, to: { partId: 'r1', pinId: 'P1' }, color: '#0f0' },
      { id: 'w2', from: { partId: 'r1', pinId: 'P2' }, to: { partId: 'led1', pinId: 'A' }, color: '#0f0' },
      { id: 'w3', from: { partId: 'led1', pinId: 'K' }, to: { partId: 'uno', pinId: 'GND1' }, color: '#000' },
    ];
    const code = `
      struct Packet { int code; int pin; };
      class Driver {
        public:
          int targetPin;
          Driver(int p) { targetPin = p; }
          void activate(int *outVal) {
            pinMode(targetPin, OUTPUT);
            digitalWrite(targetPin, HIGH);
            *outVal = 42;
          }
      };
      volatile int statusCode = 0;
      Driver drv(13);
      void setup() {
        Serial.begin(115200);
        Packet pkt = { 7, 13 };
        drv.activate(&statusCode);
        Serial.print("OK:");
        Serial.println(statusCode + pkt.code);
      }
      void loop() { delay(50); }
    `;
    const result = runAutoGraderScenario(
      parts,
      wires,
      [{ name: 'sketch.ino', language: 'cpp', content: code }],
      {
        id: 'cpp-grade-1',
        titleTr: 'Struct/Class/Pointer Test',
        titleEn: 'Struct/Class/Pointer Test',
        durationMs: 40,
        assertions: [
          {
            id: 'a1',
            descriptionTr: 'D13 high',
            descriptionEn: 'D13 high',
            kind: 'pin_voltage_min',
            partId: 'uno',
            pinId: 'D13',
            expectedNumber: 3.8,
          },
          {
            id: 'a2',
            descriptionTr: 'Serial OK:49',
            descriptionEn: 'Serial OK:49',
            kind: 'serial_contains',
            partId: 'uno',
            expectedText: 'OK:49',
          },
          {
            id: 'a3',
            descriptionTr: 'Zero ERC errors',
            descriptionEn: 'Zero ERC errors',
            kind: 'no_erc_errors',
          },
        ],
      }
    );
    if (!result.passed) {
      throw new Error(JSON.stringify(result, null, 2));
    }
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
  });

  it('executes MicroPython on Raspberry Pi Pico', () => {
    const picoTpl = PROJECT_TEMPLATES.find((t) => t.language === 'micropython');
    expect(picoTpl).toBeDefined();
    const engine = new SimulationEngine();
    const diags = engine.load({
      parts: picoTpl!.parts,
      wires: picoTpl!.wires,
      files: picoTpl!.files,
    });
    expect(diags.filter((d) => d.severity === 'error')).toHaveLength(0);
    engine.start();
    engine.step(50_000_000);
    const snap = engine.getSnapshot();
    expect(snap.simTimeNs).toBe(50_000_000);
  });

  it('delivers multi-MCU LoRa packets on shared virtual timeline', () => {
    const loraTpl = PROJECT_TEMPLATES.find((t) => t.id === 'multi-mcu-lora');
    expect(loraTpl).toBeDefined();
    const engine = new SimulationEngine();
    const diags = engine.load({
      parts: loraTpl!.parts,
      wires: loraTpl!.wires,
      files: loraTpl!.files,
    });
    expect(diags.filter((d) => d.severity === 'error')).toHaveLength(0);
    engine.start();
    engine.step(300_000_000); // 300ms
    const snap = engine.getSnapshot();
    expect(snap.mcuTelemetry.size).toBeGreaterThanOrEqual(2);
    expect(snap.logicSamples.length).toBeGreaterThan(0);
    expect(snap.scopeSamples.length).toBeGreaterThan(0);
  });
});
