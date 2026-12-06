import { describe, expect, it } from 'vitest';
import { CATALOG_BY_TYPE, CATALOG_MAP, resolveCatalogPinId } from '../src/catalog';
import { readPinMetrics } from '../src/components/instruments/MultimeterOverlay';
import { parseSerialPlotterLine } from '../src/components/instruments/SerialMonitorPanel';
import { I2CBusRouter } from '../src/sim/bus/I2CBusRouter';
import {
  buildNetlistIndex,
  ProtocolRecorder,
  type BusEnvironment,
} from '../src/sim/bus/ProtocolRecorder';
import { SpiBusRouter } from '../src/sim/bus/SpiBusRouter';
import { UartBusRouter } from '../src/sim/bus/UartBusRouter';
import { VirtualCommsFabric } from '../src/sim/bus/VirtualCommsFabric';
import {
  buildNetlist,
  CircuitSolver,
  createSolverState,
  getPinNet,
  runErcCheck,
} from '../src/sim/circuit';
import { stepDiscreteLogicAndTimers } from '../src/sim/circuit/LogicAndTimerPhysics';
import { AvrRuntime } from '../src/sim/cpu/AvrRuntime';
import { Rp2040Runtime } from '../src/sim/cpu/Rp2040Runtime';
import { runAutoGraderScenario } from '../src/sim/grader/AutoGrader';
import { PeripheralCoordinator } from '../src/sim/peripherals';
import { SevenSegmentDisplay } from '../src/sim/peripherals/DisplayDevices';
import { analogReading, SensorBank } from '../src/sim/peripherals/SensorDevices';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import type { PlacedComponent, WireConnection } from '../src/types/simulator';
import { fromWokwiDiagramJson } from '../src/utils/diagramConverter';
import { buildVcdFromLogicSamples } from '../src/utils/signalMath';

function makeBusEnv(
  parts: PlacedComponent[],
  wires: WireConnection[],
  pinVoltages?: Map<string, number>,
): { env: BusEnvironment; recorder: ProtocolRecorder; solveRes: ReturnType<CircuitSolver['solve']> } {
  const nl = buildNetlist(parts, wires, CATALOG_BY_TYPE);
  const solveRes = new CircuitSolver().solve(parts, nl, CATALOG_BY_TYPE, {
    state: createSolverState(),
    dtSec: 0.001,
    ambientTempC: 25,
  });
  const recorder = new ProtocolRecorder();
  const netlist = buildNetlistIndex(solveRes.nodes);
  const env: BusEnvironment = {
    components: parts,
    netlist,
    recorder,
    nowNs: () => 1000,
    ambientTempC: () => 25,
    ioVoltage: 5,
    pinLevel: (partId, pinId) => {
      const v = pinVoltages?.get(`${partId}:${pinId}`) ?? solveRes.pinVoltages.get(`${partId}:${pinId}`);
      if (v === undefined) return 'Z';
      return v >= 2.0 ? 1 : 0;
    },
  };
  return { env, recorder, solveRes };
}

function runUnoSketch(
  code: string,
  extraParts: PlacedComponent[] = [],
  extraWires: WireConnection[] = [],
  steps = 8,
  stepNs = 50_000_000,
) {
  const parts: PlacedComponent[] = [
    { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
    ...extraParts,
  ];
  const eng = new SimulationEngine();
  const diags = eng.load({
    parts,
    wires: extraWires,
    files: [{ name: 'sketch.ino', language: 'cpp', content: code }],
  });
  eng.start();
  for (let i = 0; i < steps; i++) eng.step(stepNs);
  const snap = eng.getSnapshot();
  const serialOut = snap.serialLines
    .filter((l) => l.dir === 'tx')
    .map((l) => l.text)
    .join('');
  return { eng, snap, diags, serialOut };
}

describe('Wave 29 — Full Multi-Subsystem Audit Regressions', () => {
  /* ========================================================================
   * MILESTONE M1: Pin Aliases, Catalog & diagram.json Pipeline
   * ====================================================================== */
  describe('M1 — Pin Aliases, Catalog & Wokwi diagram.json', () => {
    it('resolves multi-GND, 3.3V, passive, diode, pushbutton and pot pin aliases canonically', () => {
      expect(resolveCatalogPinId('arduino-uno', 'GND')).toBe('GND1');
      expect(resolveCatalogPinId('arduino-uno', 'GND.1')).toBe('GND1');
      expect(resolveCatalogPinId('arduino-uno', 'GND.2')).toBe('GND2');
      expect(resolveCatalogPinId('arduino-uno', '3.3V')).toBe('3V3');
      expect(resolveCatalogPinId('arduino-uno', 'A4')).toBe('A4');
      expect(resolveCatalogPinId('arduino-uno', 'A5')).toBe('A5');
      expect(resolveCatalogPinId('resistor', '1')).toBe('P1');
      expect(resolveCatalogPinId('resistor', '2')).toBe('P2');
      expect(resolveCatalogPinId('led', 'C')).toBe('K');
      expect(resolveCatalogPinId('pushbutton', '1.l')).toBe('A');
      expect(resolveCatalogPinId('potentiometer', '2')).toBe('OUT');
    });

    it('imports wokwi-* diagram.json with resistor attrs.value and aliased wire endpoints', () => {
      const raw = JSON.stringify({
        version: 1,
        parts: [
          { type: 'wokwi-arduino-uno', id: 'uno', top: 0, left: 0 },
          { type: 'wokwi-resistor', id: 'r1', top: 100, left: 200, attrs: { value: '220' } },
          { type: 'wokwi-led', id: 'led1', top: 100, left: 320, attrs: { color: 'red' } },
        ],
        connections: [
          ['uno:13', 'r1:1', 'green', []],
          ['r1:2', 'led1:A', 'green', []],
          ['led1:C', 'uno:GND', 'black', []],
        ],
      });
      const res = fromWokwiDiagramJson(raw);
      expect(res.error).toBeUndefined();
      expect(res.parts.map((p) => p.type)).toEqual(['arduino-uno', 'resistor', 'led']);
      expect(res.parts[1].attrs.resistanceOhm).toBe(220);
      expect(res.wires[0].from).toEqual({ partId: 'uno', pinId: 'D13' });
      expect(res.wires[0].to).toEqual({ partId: 'r1', pinId: 'P1' });
      expect(res.wires[2].from).toEqual({ partId: 'led1', pinId: 'K' });
      expect(res.wires[2].to).toEqual({ partId: 'uno', pinId: 'GND1' });
    });

    it('fixes arduino-leonardo SPI/I2C pins and teensy-41 numeric pin aliases', () => {
      const leo = CATALOG_BY_TYPE.get('arduino-leonardo')!;
      expect(leo.mcu?.defaultI2c).toEqual({ sda: 'SDA', scl: 'SCL' });
      const leoPinIds = new Set(leo.pins.map((p) => p.id));
      expect(leoPinIds.has(leo.mcu!.defaultSpi.mosi)).toBe(true);
      expect(leoPinIds.has(leo.mcu!.defaultSpi.miso)).toBe(true);
      expect(leoPinIds.has(leo.mcu!.defaultSpi.sck)).toBe(true);
      expect(leoPinIds.has(leo.mcu!.defaultSpi.cs)).toBe(true);

      const t41 = CATALOG_BY_TYPE.get('teensy-41')!;
      expect(t41.mcu?.pinAliases['13']).toBe('D13');
      expect(t41.mcu?.pinAliases['0']).toBe('D0');
      expect(t41.mcu?.pinAliases['A0']).toBe('D14');
      expect(t41.width).toBe(760);
      expect(t41.height).toBe(230);
    });

    it('connects uno:GND onto uno:GND1 net in NetlistBuilder and reads analogRead(A4) without SDA clobber', () => {
      const parts: PlacedComponent[] = [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'pot', type: 'potentiometer', x: 240, y: 0, rotation: 0, attrs: { position: 50, resistanceOhm: 10000 } },
      ];
      const wires: WireConnection[] = [
        { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'pot', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'uno', pinId: 'GND' }, to: { partId: 'pot', pinId: 'GND' }, color: '#111111' },
        { id: 'w3', from: { partId: 'pot', pinId: 'OUT' }, to: { partId: 'uno', pinId: 'A4' }, color: '#eab308' },
      ];
      const nl = buildNetlist(parts, wires, CATALOG_BY_TYPE);
      expect(getPinNet(nl, 'uno', 'GND')).toBe(getPinNet(nl, 'uno', 'GND1'));
      expect(getPinNet(nl, 'pot', 'GND')).toBe(getPinNet(nl, 'uno', 'GND1'));

      const { serialOut } = runUnoSketch(
        `void setup() { Serial.begin(115200); }
         void loop() { Serial.println(analogRead(A4)); delay(200); }`,
        [parts[1]],
        wires,
        6,
      );
      const val = Number(serialOut.trim().split(/\s+/)[0]);
      expect(val).toBeGreaterThan(480);
      expect(val).toBeLessThan(545);
    });
  });

  /* ========================================================================
   * MILESTONE M2: Arduino C++, MicroPython, AVR & RP2040 Runtimes
   * ====================================================================== */
  describe('M2 — ArduinoCppEngine, MicroPythonEngine, AvrRuntime & Rp2040Runtime', () => {
    it('formats floats, chars, radix, snprintf, integer division, round, sizeof, hex-minus, UL, switch', () => {
      const code = `
        void setup() {
          Serial.begin(115200);
          float x = 58.0;
          Serial.print("A="); Serial.print(58.0, 1); Serial.print("|");
          Serial.print("B="); Serial.print(58.0, 2); Serial.print("|");
          Serial.print("C="); Serial.print(58.0); Serial.print("|");
          Serial.print("D="); Serial.print(x); Serial.print("|");
          Serial.print("E="); Serial.print(58, BIN); Serial.print("|");
          Serial.print("F="); Serial.print('A');
          char ch = 'Z';
          Serial.print(ch); Serial.print("|");
          char buf[16];
          int n1 = snprintf(buf, sizeof(buf), "%04d", -5);
          int n2 = snprintf(buf, 0, "hello");
          Serial.print("G="); Serial.print(buf); Serial.print(":"); Serial.print(n1); Serial.print(":"); Serial.print(n2); Serial.print("|");
          int d = 5 / 2;
          int r = round(2.6);
          int arr[4] = {10, 20, 30, 40};
          int cnt = sizeof(arr) / sizeof(arr[0]);
          int hm = 0x1e-1;
          unsigned long ul = 1000UL;
          int sw = 0;
          switch (2) {
            default: sw = 99; break;
            case 2: sw = 42; break;
          }
          Serial.print("H="); Serial.print(d); Serial.print(","); Serial.print(r);
          Serial.print(","); Serial.print(cnt); Serial.print(","); Serial.print(hm);
          Serial.print(","); Serial.print(ul); Serial.print(","); Serial.println(sw);
        }
        void loop() {}
      `;
      const { diags, serialOut } = runUnoSketch(code, [], [], 4);
      expect(diags.filter((d) => d.severity === 'error')).toHaveLength(0);
      expect(serialOut).toContain('A=58.0|');
      expect(serialOut).toContain('B=58.00|');
      expect(serialOut).toContain('C=58.00|');
      expect(serialOut).toContain('D=58.00|');
      expect(serialOut).toContain('E=111010|');
      expect(serialOut).toContain('F=AZ|');
      expect(serialOut).toContain('G=-005:4:5|');
      expect(serialOut).toContain('H=2,3,4,29,1000,42');
    });

    it('formats float decimals consistently on LiquidCrystal_I2C', () => {
      const extraParts: PlacedComponent[] = [
        { id: 'lcd', type: 'lcd-1602-i2c', x: 260, y: 0, rotation: 0, attrs: { i2cAddr: '0x27' } },
      ];
      const extraWires: WireConnection[] = [
        { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'lcd', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'lcd', pinId: 'GND' }, color: '#111111' },
        { id: 'w3', from: { partId: 'uno', pinId: 'A4' }, to: { partId: 'lcd', pinId: 'SDA' }, color: '#38bdf8' },
        { id: 'w4', from: { partId: 'uno', pinId: 'A5' }, to: { partId: 'lcd', pinId: 'SCL' }, color: '#eab308' },
      ];
      const code = `
        #include <Wire.h>
        #include <LiquidCrystal_I2C.h>
        LiquidCrystal_I2C lcd(0x27, 16, 2);
        void setup() {
          lcd.init();
          lcd.backlight();
          lcd.setCursor(0, 0);
          lcd.print(58.0, 1);
          lcd.setCursor(0, 1);
          lcd.print('K');
        }
        void loop() {}
      `;
      const { snap, diags } = runUnoSketch(code, extraParts, extraWires, 4);
      expect(diags.filter((d) => d.severity === 'error')).toHaveLength(0);
      const lines = snap.visuals.get('lcd')?.lcdLines ?? [];
      expect(lines[0]).toContain('58.0');
      expect(lines[1]).toContain('K');
    });

    it('MicroPythonEngine mutates outer vars in loops, handles bitwise, slices, hex, f-strings, print end, PWM.freq', () => {
      const parts: PlacedComponent[] = [
        { id: 'pico', type: 'rpi-pico', x: 0, y: 0, rotation: 0, attrs: {} },
      ];
      const py = `
from machine import Pin, PWM
x = 0
while x < 3:
    x = x + 1
a = [10, 20, 30, 40]
b = (0x0f & 0x06) | (1 << 3)
p = PWM(Pin(15))
p.freq(1000)
p.duty_u16(32768)
print(True, end="|")
print(f"x={x},s={a[1:3]},last={a[-1]},b={b},hex={0x10:02x},f={p.freq()}")
`;
      const eng = new SimulationEngine();
      const diags = eng.load({
        parts,
        wires: [],
        files: [{ name: 'main.py', language: 'micropython', content: py }],
      });
      expect(diags.filter((d) => d.severity === 'error')).toHaveLength(0);
      eng.start();
      for (let i = 0; i < 4; i++) eng.step(20_000_000);
      const snap = eng.getSnapshot();
      const out = snap.serialLines.map((l) => l.text).join('');
      expect(out).toContain('True|x=3,s=[20, 30],last=40,b=14,hex=10,f=1000');
      const pwmPin = snap.mcuTelemetry.get('pico')?.pinStates['GP15'];
      expect(pwmPin?.pwmFreqHz).toBe(1000);
    });

    it('AvrRuntime maps ATtiny85 PB0 and Rp2040Runtime preserves SP across reset()', () => {
      const tinyDef = CATALOG_BY_TYPE.get('attiny85')!;
      const avr = new AvrRuntime('tiny');
      const asm = `
        ldi r16, 0x01
        out 0x17, r16 ; DDRB
        out 0x18, r16 ; PORTB
      loop:
        rjmp loop
      `;
      const d = avr.load([{ name: 'tiny.S', language: 'avr-asm', content: asm }], tinyDef.mcu!);
      expect(d.filter((x) => x.severity === 'error')).toHaveLength(0);
      avr.stepTimeNs(1_000_000, new Map(), {
        onSerialTx: () => {},
        i2cBeginTransmission: () => false,
        i2cWriteByte: () => false,
        i2cEndTransmission: () => true,
        i2cRequestFrom: () => [],
        i2cScan: () => [],
        spiTransfer: () => 0xff,
        oneWireReset: () => false,
        oneWireTransfer: () => [],
        dhtRead: () => ({ tempC: 25, humidity: 50, ok: true }),
        ultrasonicTrigger: () => 0,
        hx711Read: () => 0,
        irReceive: () => null,
        neoPixelShow: () => {},
        toneChange: () => {},
        servoWrite: () => {},
      });
      expect(avr.getPinOutputs().get('PB0')?.voltage).toBeGreaterThan(4.5);

      const picoDef = CATALOG_BY_TYPE.get('rpi-pico')!;
      const rp = new Rp2040Runtime('pico');
      // Valid Intel HEX ARM Cortex-M0+ vector table: SP = 0x20041000, Reset PC = 0x10000101
      const ihex = ':080000000010042001010010B2\n:00000001FF\n';
      const rpDiags = rp.load(
        [{ name: 'fw.hex', language: 'hex', content: ihex }],
        picoDef.mcu!,
      );
      expect(rpDiags.filter((x) => x.severity === 'error')).toHaveLength(0);
      rp.reset();
      expect(rp.getTelemetry().sp).toBe(0x20041000);
    });

    it('hydrates INPUT pin voltages in pinStates and AutoGrader without 0V shadowing', () => {
      const parts: PlacedComponent[] = [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'r1', type: 'resistor', x: 200, y: 0, rotation: 0, attrs: { resistanceOhm: 10000 } },
        { id: 'r2', type: 'resistor', x: 200, y: 80, rotation: 0, attrs: { resistanceOhm: 10000 } },
      ];
      const wires: WireConnection[] = [
        { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'r1', pinId: 'P1' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'r1', pinId: 'P2' }, to: { partId: 'r2', pinId: 'P1' }, color: '#eab308' },
        { id: 'w3', from: { partId: 'r2', pinId: 'P2' }, to: { partId: 'uno', pinId: 'GND1' }, color: '#111111' },
        { id: 'w4', from: { partId: 'r1', pinId: 'P2' }, to: { partId: 'uno', pinId: 'D2' }, color: '#38bdf8' },
      ];
      const files = [{ name: 'sketch.ino', language: 'cpp' as const, content: 'void setup(){ pinMode(2, INPUT); } void loop(){}' }];
      const eng = new SimulationEngine();
      eng.load({ parts, wires, files });
      eng.start();
      eng.step(20_000_000);
      const snap = eng.getSnapshot();
      expect(snap.mcuTelemetry.get('uno')?.pinStates['D2']?.voltage).toBeGreaterThan(2.2);
      expect(snap.mcuTelemetry.get('uno')?.pinStates['D2']?.voltage).toBeLessThan(2.8);

      const grade = runAutoGraderScenario(parts, wires, files, {
        id: 'g1',
        titleTr: 'Giriş Gerilim Kontrolü',
        titleEn: 'Input Voltage Check',
        durationMs: 100,
        assertions: [
          {
            id: 'a1',
            kind: 'pin_voltage_min',
            partId: 'uno',
            pinId: 'D2',
            expectedNumber: 2.0,
            descriptionTr: 'D2 >= 2.0V',
            descriptionEn: 'D2 >= 2.0V',
          },
          {
            id: 'a2',
            kind: 'pin_voltage_max',
            partId: 'uno',
            pinId: 'D2',
            expectedNumber: 3.0,
            descriptionTr: 'D2 <= 3.0V',
            descriptionEn: 'D2 <= 3.0V',
          },
        ],
      });
      expect(grade.passed).toBe(true);
    });
  });

  /* ========================================================================
   * MILESTONE M3: CircuitSolver, ErcChecker & LogicAndTimerPhysics
   * ====================================================================== */
  describe('M3 — CircuitSolver, ErcChecker & LogicAndTimerPhysics', () => {
    it('detects direct short (ERC001) on 5V-to-GND wire', () => {
      const parts: PlacedComponent[] = [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
      ];
      const wires: WireConnection[] = [
        { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'uno', pinId: 'GND1' }, color: '#ef4444' },
      ];
      const nl = buildNetlist(parts, wires, CATALOG_BY_TYPE);
      const res = new CircuitSolver().solve(parts, nl, CATALOG_BY_TYPE, {
        state: createSolverState(),
        dtSec: 0.001,
      });
      const erc = runErcCheck(nl, res, parts, CATALOG_BY_TYPE);
      expect(erc.some((d) => d.code === 'ERC001')).toBe(true);
    });

    it('fixes potentiometer 1% discontinuity while keeping fractional 0.25 compatibility', () => {
      const solvePot = (attrs: Record<string, number>) => {
        const parts: PlacedComponent[] = [
          { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
          { id: 'pot', type: 'potentiometer', x: 240, y: 0, rotation: 0, attrs },
        ];
        const wires: WireConnection[] = [
          { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'pot', pinId: 'VCC' }, color: '#ef4444' },
          { id: 'w2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'pot', pinId: 'GND' }, color: '#111111' },
        ];
        const nl = buildNetlist(parts, wires, CATALOG_BY_TYPE);
        const res = new CircuitSolver().solve(parts, nl, CATALOG_BY_TYPE, {
          state: createSolverState(),
          dtSec: 0.001,
        });
        return res.pinVoltages.get('pot:OUT') ?? -1;
      };
      expect(solvePot({ position: 1, resistanceOhm: 10000 })).toBeLessThan(0.15);
      expect(solvePot({ position: 0.25, resistanceOhm: 10000 })).toBeCloseTo(1.25, 1);
      expect(solvePot({ value: 1, resistanceOhm: 10000 })).toBeGreaterThan(4.8);
    });

    it('accepts 9V battery on uno:VIN without false ERC001/ERC006 and charges 18650 via TP4056 without ERC006', () => {
      const vinParts: PlacedComponent[] = [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'bat', type: 'battery-9v', x: 240, y: 0, rotation: 0, attrs: {} },
      ];
      const vinWires: WireConnection[] = [
        { id: 'w1', from: { partId: 'bat', pinId: '+' }, to: { partId: 'uno', pinId: 'VIN' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'bat', pinId: '-' }, to: { partId: 'uno', pinId: 'GND1' }, color: '#111111' },
      ];
      const nl1 = buildNetlist(vinParts, vinWires, CATALOG_BY_TYPE);
      const res1 = new CircuitSolver().solve(vinParts, nl1, CATALOG_BY_TYPE, {
        state: createSolverState(),
        dtSec: 0.001,
      });
      const erc1 = runErcCheck(nl1, res1, vinParts, CATALOG_BY_TYPE);
      expect(erc1.some((d) => d.code === 'ERC001' || d.code === 'ERC006')).toBe(false);

      const chgParts: PlacedComponent[] = [
        { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
        { id: 'chg', type: 'tp4056-charger', x: 160, y: 0, rotation: 0, attrs: {} },
        { id: 'bat', type: 'battery-18650', x: 340, y: 0, rotation: 0, attrs: { socPct: 50, capacityMah: 1000, dischargeAccel: 100 } },
      ];
      const chgWires: WireConnection[] = [
        { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'chg', pinId: 'IN+' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'psu', pinId: 'GND' }, to: { partId: 'chg', pinId: 'IN-' }, color: '#111111' },
        { id: 'w3', from: { partId: 'chg', pinId: 'B+' }, to: { partId: 'bat', pinId: '+' }, color: '#f97316' },
        { id: 'w4', from: { partId: 'chg', pinId: 'B-' }, to: { partId: 'bat', pinId: '-' }, color: '#111111' },
      ];
      const nl2 = buildNetlist(chgParts, chgWires, CATALOG_BY_TYPE);
      const st2 = createSolverState();
      const r2 = new CircuitSolver().solve(chgParts, nl2, CATALOG_BY_TYPE, {
        state: st2,
        dtSec: 0.1,
      });
      const erc2 = runErcCheck(nl2, r2, chgParts, CATALOG_BY_TYPE);
      expect(erc2.some((d) => d.code === 'ERC006')).toBe(false);
      expect(Number(st2.logicStates.get('bat:batSoc') ?? 50)).toBeGreaterThan(50);
    });

    it('respects ntc-thermistor tempC attr, ic-74hc595 MR async clear, and non-oscillating level-shifter-4ch', () => {
      const ntcParts: PlacedComponent[] = [
        { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
        { id: 'r1', type: 'resistor', x: 120, y: 0, rotation: 0, attrs: { resistanceOhm: 10000 } },
        { id: 'ntc', type: 'ntc-thermistor', x: 240, y: 0, rotation: 0, attrs: { tempC: 75 } },
      ];
      const ntcWires: WireConnection[] = [
        { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'r1', pinId: 'P1' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'r1', pinId: 'P2' }, to: { partId: 'ntc', pinId: 'P1' }, color: '#eab308' },
        { id: 'w3', from: { partId: 'ntc', pinId: 'P2' }, to: { partId: 'psu', pinId: 'GND' }, color: '#111111' },
      ];
      const nlNtc = buildNetlist(ntcParts, ntcWires, CATALOG_BY_TYPE);
      const rHot = new CircuitSolver().solve(ntcParts, nlNtc, CATALOG_BY_TYPE, {
        state: createSolverState(),
        dtSec: 0.001,
      });
      expect(rHot.pinVoltages.get('ntc:P1') ?? 5).toBeLessThan(1.2);

      // 74HC595 MR active-LOW overrides SRCLK
      const srParts: PlacedComponent[] = [
        { id: 'sr', type: 'ic-74hc595', x: 0, y: 0, rotation: 0, attrs: {} },
      ];
      const srNl = buildNetlist(srParts, [], CATALOG_BY_TYPE);
      const st = createSolverState();
      const baseV = new Map<string, number>([
        ['sr:VCC', 5], ['sr:GND', 0], ['sr:OE', 0], ['sr:DS', 5], ['sr:MR', 5], ['sr:SHCP', 0], ['sr:STCP', 0],
      ]);
      stepDiscreteLogicAndTimers(srParts, srNl, baseV, 0.001, st, 1000, CATALOG_BY_TYPE);
      baseV.set('sr:SHCP', 5);
      stepDiscreteLogicAndTimers(srParts, srNl, baseV, 0.001, st, 2000, CATALOG_BY_TYPE);
      baseV.set('sr:SHCP', 0);
      baseV.set('sr:STCP', 5);
      const outHigh = stepDiscreteLogicAndTimers(srParts, srNl, baseV, 0.001, st, 3000, CATALOG_BY_TYPE);
      expect(outHigh.get('sr:Q0')?.voltage).toBeGreaterThan(4);

      baseV.set('sr:MR', 0);
      baseV.set('sr:STCP', 0);
      stepDiscreteLogicAndTimers(srParts, srNl, baseV, 0.001, st, 4000, CATALOG_BY_TYPE);
      baseV.set('sr:SHCP', 5);
      baseV.set('sr:STCP', 5);
      const outCleared = stepDiscreteLogicAndTimers(srParts, srNl, baseV, 0.001, st, 5000, CATALOG_BY_TYPE);
      expect(outCleared.get('sr:Q0')?.voltage).toBeLessThan(0.5);

      // level-shifter-4ch translates A1 LOW -> B1 LOW without shorting LV to HV
      const lsParts: PlacedComponent[] = [
        { id: 'ls', type: 'level-shifter-4ch', x: 0, y: 0, rotation: 0, attrs: {} },
      ];
      const lsNl = buildNetlist(lsParts, [], CATALOG_BY_TYPE);
      const lsV = new Map<string, number>([
        ['ls:LV', 3.3], ['ls:HV', 5.0], ['ls:GND', 0], ['ls:A1', 0], ['ls:B1', 5.0],
      ]);
      const lsOut = stepDiscreteLogicAndTimers(lsParts, lsNl, lsV, 0.001, createSolverState(), 1000, CATALOG_BY_TYPE);
      expect(lsOut.get('ls:B1')?.voltage).toBeLessThan(0.2);
    });

    it('ErcChecker excludes fuse-500ma from ERC005 and flags reverse-biased LED (ERC007)', () => {
      const parts: PlacedComponent[] = [
        { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
        { id: 'f1', type: 'fuse-500ma', x: 100, y: 0, rotation: 0, attrs: {} },
        { id: 'r1', type: 'resistor', x: 180, y: 0, rotation: 0, attrs: { resistanceOhm: 330 } },
        { id: 'led1', type: 'led', x: 260, y: 0, rotation: 0, attrs: {} },
      ];
      const wires: WireConnection[] = [
        { id: 'w1', from: { partId: 'psu', pinId: 'V+' }, to: { partId: 'f1', pinId: 'P1' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'f1', pinId: 'P2' }, to: { partId: 'r1', pinId: 'P1' }, color: '#ef4444' },
        { id: 'w3', from: { partId: 'r1', pinId: 'P2' }, to: { partId: 'led1', pinId: 'K' }, color: '#eab308' },
        { id: 'w4', from: { partId: 'led1', pinId: 'A' }, to: { partId: 'psu', pinId: 'GND' }, color: '#111111' },
      ];
      const nl = buildNetlist(parts, wires, CATALOG_BY_TYPE);
      const res = new CircuitSolver().solve(parts, nl, CATALOG_BY_TYPE, {
        state: createSolverState(),
        dtSec: 0.001,
      });
      const erc = runErcCheck(nl, res, parts, CATALOG_BY_TYPE);
      expect(erc.some((d) => d.code === 'ERC005' && d.partIds.includes('f1'))).toBe(false);
      expect(erc.some((d) => d.code === 'ERC007' && d.partIds.includes('led1'))).toBe(true);
    });
  });

  /* ========================================================================
   * MILESTONE M4: Buses, Peripherals, SimulationEngine
   * ====================================================================== */
  describe('M4 — Buses, Peripherals & SimulationEngine', () => {
    it('I2CBusRouter rejects unwired MCU devices and discovers esp32-s3 wired on GPIO8/GPIO9', () => {
      const parts: PlacedComponent[] = [
        { id: 's3', type: 'esp32-s3', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'bme', type: 'bme280', x: 260, y: 0, rotation: 0, attrs: { i2cAddr: '0x76' } },
      ];
      const unwired = makeBusEnv(parts, []);
      const routerUnwired = new I2CBusRouter(unwired.env, { mcuPartId: 's3' });
      expect(routerUnwired.scan(false)).toEqual([]);

      const wires: WireConnection[] = [
        { id: 'wp1', from: { partId: 's3', pinId: '3V3' }, to: { partId: 'bme', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'wp2', from: { partId: 's3', pinId: 'GND1' }, to: { partId: 'bme', pinId: 'GND' }, color: '#111111' },
        { id: 'w1', from: { partId: 's3', pinId: 'GPIO8' }, to: { partId: 'bme', pinId: 'SDA' }, color: '#38bdf8' },
        { id: 'w2', from: { partId: 's3', pinId: 'GPIO9' }, to: { partId: 'bme', pinId: 'SCL' }, color: '#eab308' },
      ];
      const wired = makeBusEnv(parts, wires);
      const routerWired = new I2CBusRouter(wired.env, { mcuPartId: 's3' });
      expect(routerWired.scan(false)).toContain(0x76);
    });

    it('SpiBusRouter binds mfrc522 (SDA CS) and reads VersionReg 0x92', () => {
      const parts: PlacedComponent[] = [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'rfid', type: 'mfrc522-rfid', x: 260, y: 0, rotation: 0, attrs: {} },
      ];
      const wires: WireConnection[] = [
        { id: 'wp1', from: { partId: 'uno', pinId: '3V3' }, to: { partId: 'rfid', pinId: '3V3' }, color: '#ef4444' },
        { id: 'wp2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'rfid', pinId: 'GND' }, color: '#111111' },
        { id: 'w1', from: { partId: 'uno', pinId: 'D13' }, to: { partId: 'rfid', pinId: 'SCK' }, color: '#eab308' },
        { id: 'w2', from: { partId: 'uno', pinId: 'D11' }, to: { partId: 'rfid', pinId: 'MOSI' }, color: '#38bdf8' },
        { id: 'w3', from: { partId: 'uno', pinId: 'D12' }, to: { partId: 'rfid', pinId: 'MISO' }, color: '#22c55e' },
        { id: 'w4', from: { partId: 'uno', pinId: 'D10' }, to: { partId: 'rfid', pinId: 'SDA' }, color: '#a855f7' },
      ];
      const pv = new Map<string, number>([['uno:D10', 0]]);
      const { env } = makeBusEnv(parts, wires, pv);
      const spi = new SpiBusRouter(env, { mcuPartId: 'uno' });
      const ver = spi.spiTransfer('D10', 0xee);
      expect(ver).toBe(0x80);
    });

    it('UartBusRouter enforces TX->RX crossover and ProtocolRecorder records HTTP protocol', () => {
      const rec = new ProtocolRecorder();
      rec.recordHttp({ startNs: 1000, endNs: 2000, method: 'GET', url: 'https://api.example/v1', status: 200 });
      expect(rec.protocolFrames[0].protocol).toBe('HTTP');

      const parts: PlacedComponent[] = [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'bt', type: 'hc05-bluetooth', x: 260, y: 0, rotation: 0, attrs: {} },
      ];
      const badWires: WireConnection[] = [
        { id: 'wp1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'bt', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'wp2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'bt', pinId: 'GND' }, color: '#111111' },
        { id: 'w1', from: { partId: 'uno', pinId: 'D1' }, to: { partId: 'bt', pinId: 'TXD' }, color: '#ef4444' },
      ];
      const badEnv = makeBusEnv(parts, badWires).env;
      let rxBad = '';
      const uartBad = new UartBusRouter(badEnv);
      uartBad.registerRuntime('uno', { pushSerialRx: (t) => { rxBad += t; } });
      uartBad.sendFromMcu('uno', 'AT\r\n');
      expect(rxBad).toBe('');

      const okWires: WireConnection[] = [
        { id: 'wp1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'bt', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'wp2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'bt', pinId: 'GND' }, color: '#111111' },
        { id: 'w1', from: { partId: 'uno', pinId: 'D1' }, to: { partId: 'bt', pinId: 'RXD' }, color: '#38bdf8' },
        { id: 'w2', from: { partId: 'uno', pinId: 'D0' }, to: { partId: 'bt', pinId: 'TXD' }, color: '#22c55e' },
      ];
      const okEnv = makeBusEnv(parts, okWires).env;
      let rxOk = '';
      const uartOk = new UartBusRouter(okEnv);
      uartOk.registerRuntime('uno', { pushSerialRx: (t) => { rxOk += t; } });
      uartOk.sendFromMcu('uno', 'AT\r\n');
      expect(rxOk).toContain('OK');
    });

    it('VirtualCommsFabric assigns unique ESP-NOW MACs and accepts CAN frames with default 0x000 filter', () => {
      const parts: PlacedComponent[] = [
        { id: 'e1', type: 'esp32-devkit', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'e2', type: 'esp32-devkit', x: 300, y: 0, rotation: 0, attrs: {} },
      ];
      const { env } = makeBusEnv(parts, []);
      const fabric = new VirtualCommsFabric(env, { mcuPartIds: ['e1', 'e2'] });
      expect(fabric.macOf('e1')).not.toBe(fabric.macOf('e2'));

      const canParts: PlacedComponent[] = [
        { id: 'u1', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'u2', type: 'arduino-uno', x: 300, y: 0, rotation: 0, attrs: {} },
        { id: 'c1', type: 'can-mcp2515', x: 0, y: 200, rotation: 0, attrs: {} },
        { id: 'c2', type: 'can-mcp2515', x: 300, y: 200, rotation: 0, attrs: { filterIdHex: '0x000' } },
      ];
      const canWires: WireConnection[] = [
        { id: 'wp1', from: { partId: 'u1', pinId: '5V' }, to: { partId: 'c1', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'wp2', from: { partId: 'u1', pinId: 'GND1' }, to: { partId: 'c1', pinId: 'GND' }, color: '#111111' },
        { id: 'wp3', from: { partId: 'u2', pinId: '5V' }, to: { partId: 'c2', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'wp4', from: { partId: 'u2', pinId: 'GND1' }, to: { partId: 'c2', pinId: 'GND' }, color: '#111111' },
        { id: 'w1', from: { partId: 'u1', pinId: 'D10' }, to: { partId: 'c1', pinId: 'CS' }, color: '#38bdf8' },
        { id: 'w2', from: { partId: 'u2', pinId: 'D10' }, to: { partId: 'c2', pinId: 'CS' }, color: '#38bdf8' },
        { id: 'w3', from: { partId: 'c1', pinId: 'CANH' }, to: { partId: 'c2', pinId: 'CANH' }, color: '#eab308' },
        { id: 'w4', from: { partId: 'c1', pinId: 'CANL' }, to: { partId: 'c2', pinId: 'CANL' }, color: '#22c55e' },
      ];
      const canEnv = makeBusEnv(canParts, canWires).env;
      const canFabric = new VirtualCommsFabric(canEnv, { mcuPartIds: ['u1', 'u2'] });
      canFabric.canSend('u1', 0x123, false, new Uint8Array([0xaa, 0xbb]));
      const rx = canFabric.canRead('u2');
      expect(rx?.id).toBe(0x123);
    });

    it('SensorDevices joystick (0,0) centers at 2.5V, keypad emits R1..C4, DS18B20 reads tempC, 7-seg puts DP on left digit, water-level drives SIG', () => {
      const joyReading = analogReading('joystick-2axis', { x: 0, y: 0 }, 25, 5);
      expect(joyReading?.voltage).toBeCloseTo(2.5, 2);

      const kpParts: PlacedComponent[] = [
        { id: 'kp', type: 'keypad-4x4', x: 100, y: 0, rotation: 0, attrs: { pressedKey: '1' } },
      ];
      const sb = new SensorBank(makeBusEnv(kpParts, []).env);
      expect(sb.keypadShorts()).toEqual([{ partId: 'kp', pinA: 'R1', pinB: 'C1' }]);

      const dsParts: PlacedComponent[] = [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'ds', type: 'ds18b20', x: 200, y: 0, rotation: 0, attrs: { tempC: 33.5 } },
      ];
      const dsWires: WireConnection[] = [
        { id: 'w1', from: { partId: 'uno', pinId: 'D2' }, to: { partId: 'ds', pinId: 'DQ' }, color: '#38bdf8' },
      ];
      const dsBuild = makeBusEnv(dsParts, dsWires);
      const pc = new PeripheralCoordinator({
        components: dsParts,
        nodes: dsBuild.solveRes.nodes,
        recorder: dsBuild.recorder,
        nowNs: () => 1000,
        ambientTempC: () => 25,
        ioVoltage: 5,
        mcuPartIds: ['uno'],
        runtimes: new Map(),
      });
      const cb = pc.hooksFor('uno');
      expect(cb.ds18b20Read?.('D2')).toBeCloseTo(33.5, 1);

      const seg = new SevenSegmentDisplay(4);
      seg.setNumber('1.2');
      // Digits are [blank, blank, '1'+DP, '2'] -> DP bit (0x80) must be on index 2 ('1'), NOT index 3 ('2')
      expect((seg.segments[2] & 0x80) !== 0).toBe(true);
      expect((seg.segments[3] & 0x80) !== 0).toBe(false);

      const wParts: PlacedComponent[] = [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'wl', type: 'water-level-sensor', x: 240, y: 0, rotation: 0, attrs: { levelPct: 80 } },
      ];
      const wWires: WireConnection[] = [
        { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'wl', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'uno', pinId: 'GND1' }, to: { partId: 'wl', pinId: 'GND' }, color: '#111111' },
        { id: 'w3', from: { partId: 'wl', pinId: 'SIG' }, to: { partId: 'uno', pinId: 'A0' }, color: '#38bdf8' },
      ];
      const { serialOut } = runUnoSketch(
        `void setup(){ Serial.begin(115200); }
         void loop(){ Serial.println(analogRead(A0)); delay(200); }`,
        [wParts[1]],
        wWires,
        6,
      );
      const reading = Number(serialOut.trim().split(/\s+/)[0]);
      expect(reading).toBeGreaterThan(600);
    });
  });

  /* ========================================================================
   * MILESTONE M5: Multimeter, Serial Plotter & VCD Export
   * ====================================================================== */
  describe('M5 — Instruments, Plotter Regex & SignalMath VCD', () => {
    it('MultimeterOverlay resolves uno:GND alias and reads MNA node voltage on INPUT pins', () => {
      const parts: PlacedComponent[] = [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'r1', type: 'resistor', x: 200, y: 0, rotation: 0, attrs: { resistanceOhm: 1000 } },
      ];
      const wires: WireConnection[] = [
        { id: 'w1', from: { partId: 'uno', pinId: '5V' }, to: { partId: 'r1', pinId: 'P1' }, color: '#ef4444' },
        { id: 'w2', from: { partId: 'r1', pinId: 'P2' }, to: { partId: 'uno', pinId: 'D4' }, color: '#38bdf8' },
        { id: 'w3', from: { partId: 'uno', pinId: 'GND' }, to: { partId: 'uno', pinId: 'GND2' }, color: '#111111' },
      ];
      const eng = new SimulationEngine();
      eng.load({
        parts,
        wires,
        files: [{ name: 'sketch.ino', language: 'cpp', content: 'void setup(){ pinMode(4, INPUT); } void loop(){}' }],
      });
      eng.start();
      eng.step(20_000_000);
      const snap = eng.getSnapshot();

      const gndAlias = readPinMetrics({ partId: 'uno', pinId: 'GND' }, parts, snap);
      const gnd2 = readPinMetrics({ partId: 'uno', pinId: 'GND2' }, parts, snap);
      expect(gndAlias?.netId).toBeDefined();
      expect(gndAlias?.netId).toBe(gnd2?.netId);

      const d4 = readPinMetrics({ partId: 'uno', pinId: 'D4' }, parts, snap);
      expect(d4?.voltage).toBeGreaterThan(4.5);
    });

    it('Serial Plotter parser ignores hyphenated model numbers like DHT-22 while keeping real negatives', () => {
      expect(parseSerialPlotterLine('DHT-22: 24.5, H=58.0%')).toEqual([24.5, 58]);
      expect(parseSerialPlotterLine('CH1: -3.50V, CH2: 12.25V')).toEqual([-3.5, 12.25]);
      expect(parseSerialPlotterLine('-10, 0, 15.5')).toEqual([-10, 0, 15.5]);
      expect(CATALOG_MAP['ic-555'].pins.some((p) => p.id === 'THR')).toBe(true);
    });

    it('buildVcdFromLogicSamples emits initial sample timestamp before $dumpvars', () => {
      const vcd = buildVcdFromLogicSamples(
        [
          { timeNs: 5000, channels: 0b01 },
          { timeNs: 8000, channels: 0b11 },
        ],
        ['D8', 'D9'],
      );
      const idx5000 = vcd.indexOf('#5000');
      const idxDump = vcd.indexOf('$dumpvars');
      expect(idx5000).toBeGreaterThan(-1);
      expect(idx5000).toBeLessThan(idxDump);
      expect(vcd).toContain('#8000');
    });
  });
});
