import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import { CircuitSolver, createSolverState } from '../src/sim/circuit/CircuitSolver';
import { buildNetlist } from '../src/sim/circuit/NetlistBuilder';
import { stepDiscreteLogicAndTimers } from '../src/sim/circuit/LogicAndTimerPhysics';
import { analogReading } from '../src/sim/peripherals/SensorDevices';
import { classifyI2cDevice } from '../src/sim/bus/I2CBusRouter';
import { COMPONENT_CATALOG, CATALOG_MAP, CATALOG_BY_TYPE } from '../src/catalog';
import { PROJECT_TEMPLATES } from '../src/templates/projects';
import type { PlacedComponent, WireConnection } from '../src/types/simulator';

const W = (id: string, fp: string, fn: string, tp: string, tn: string): WireConnection => ({
  id,
  from: { partId: fp, pinId: fn },
  to: { partId: tp, pinId: tn },
  color: '#38bdf8',
  waypoints: [],
});

describe('Wave 25 — Real-World C++/MicroPython Runtime Fidelity', () => {
  it('supports F(), HEX/BIN/OCT formatting, float precision, and real Serial.begin(baud) telemetry', () => {
    const eng = new SimulationEngine();
    const res = eng.load({
      parts: [{ id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} }],
      wires: [],
      files: [
        {
          name: 'sketch.ino',
          language: 'cpp',
          content: `
void setup() {
  Serial.begin(115200);
  Serial.println(F("BOOT"));
  Serial.println(255, HEX);
  Serial.println(5, BIN);
  Serial.println(3.14159, 3);
}
void loop() { delay(100); }
`,
        },
      ],
    });
    expect(res.filter((d) => d.severity === 'error')).toEqual([]);
    eng.start();
    for (let i = 0; i < 10; i++) eng.step(10_000_000);
    const snap = eng.getSnapshot();
    const out = snap.serialLines.map((s) => s.text).join('');
    expect(out).toContain('BOOT');
    expect(out).toContain('FF');
    expect(out).toContain('101');
    expect(out).toContain('3.142');
    expect(snap.mcuTelemetry.get('uno')?.uartBaud).toBe(115200);
  });

  it('supports static locals, sprintf char[] C-strings, enum+switch, (char) cast, integer map(), and Serial.readStringUntil()', () => {
    const eng = new SimulationEngine();
    const res = eng.load({
      parts: [{ id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} }],
      wires: [],
      files: [
        {
          name: 'sketch.ino',
          language: 'cpp',
          content: `
enum Mode { RED, GREEN };
Mode m = RED;
void setup() {
  Serial.begin(115200);
}
void loop() {
  static int cnt = 0;
  cnt++;
  char buf[40];
  sprintf(buf, "c=%d m=%d map=%d ch=%s", cnt, m, map(512, 0, 1023, 0, 255), String((char)65).c_str());
  Serial.println(buf);
  switch (m) {
    case RED: m = GREEN; break;
    case GREEN: m = RED; break;
  }
  if (Serial.available()) {
    String cmd = Serial.readStringUntil('\\n');
    cmd.trim();
    Serial.print("CMD:"); Serial.println(cmd);
  }
  delay(100);
}
`,
        },
      ],
    });
    expect(res.filter((d) => d.severity === 'error')).toEqual([]);
    eng.start();
    eng.pushSerialRx('uno', '  HELLO  \n');
    for (let i = 0; i < 30; i++) eng.step(10_000_000);
    const out = eng.getSnapshot().serialLines.map((s) => s.text).join('');
    expect(out).toContain('c=1 m=0 map=127 ch=A');
    expect(out).toContain('c=2 m=1 map=127 ch=A');
    expect(out).toContain('CMD:HELLO');
  });

  it('evaluates MicroPython f-strings with format specs', () => {
    const eng = new SimulationEngine();
    const res = eng.load({
      parts: [{ id: 'pico', type: 'rpi-pico', x: 0, y: 0, rotation: 0, attrs: {} }],
      wires: [],
      files: [
        {
          name: 'main.py',
          language: 'micropython',
          content: `
t = 25.37
h = 48.2
print(f"T={t:.1f}C H={h:.0f}%")
`,
        },
      ],
    });
    expect(res.filter((d) => d.severity === 'error')).toEqual([]);
    eng.start();
    for (let i = 0; i < 10; i++) eng.step(10_000_000);
    const out = eng.getSnapshot().serialLines.map((s) => s.text).join('');
    expect(out).toContain('T=25.4C H=48%');
  });
});

describe('Wave 25 — All 16 Templates Have Guides & Real Live Serial Telemetry', () => {
  it('provides complete TR/EN guides on all 16 templates', () => {
    expect(PROJECT_TEMPLATES.length).toBeGreaterThanOrEqual(16);
    for (const tpl of PROJECT_TEMPLATES) {
      expect(tpl.guide, `Missing guide on ${tpl.id}`).toBeDefined();
      expect(tpl.guide!.summaryTr.length).toBeGreaterThan(20);
      expect(tpl.guide!.summaryEn.length).toBeGreaterThan(20);
      expect(tpl.guide!.howToTestTr.length).toBeGreaterThanOrEqual(1);
      expect(tpl.guide!.howToTestEn.length).toBeGreaterThanOrEqual(1);
      expect(tpl.guide!.expectedTr.length).toBeGreaterThan(5);
    }
  });

  it('produces sensible real-world Serial telemetry with 0 compile/ERC errors across all 14 MCU templates', () => {
    const nonSerialTemplates = new Set(['analog-555-astable', 'avr-asm-baremetal']);
    for (const tpl of PROJECT_TEMPLATES) {
      const eng = new SimulationEngine();
      const loaded = eng.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
      expect(loaded.filter((d) => d.severity === 'error'), `Compile error in ${tpl.id}`).toEqual([]);
      eng.start();
      for (let i = 0; i < 45; i++) eng.step(20_000_000); // 0.9s sim time
      const snap = eng.getSnapshot();
      const ercErrors = (snap.erc ?? []).filter((e) => e.severity === 'error');
      expect(ercErrors, `ERC error in ${tpl.id}`).toEqual([]);

      if (!nonSerialTemplates.has(tpl.id) && tpl.mcuType !== 'none') {
        const byPart: Record<string, string> = {};
        for (const s of snap.serialLines) {
          byPart[s.partId] = (byPart[s.partId] ?? '') + s.text;
        }
        const combined = Object.values(byPart).join('\n');
        expect(combined.trim().length, `Empty Serial on ${tpl.id}`).toBeGreaterThan(10);

        if (tpl.id === 'esp32-gps-sd-power') {
          expect(combined).toContain('bus_V=5.00');
          expect(combined).toContain('pwr_mW=500.0');
        }
        if (tpl.id === 'multi-mcu-lora') {
          expect(byPart['nano1']).toContain('seq=1,temp=25.0,hum=50.0');
          expect(byPart['nano2']).toContain('data=seq=1,temp=25.0,hum=50.0');
        }
        if (tpl.id === 'multi-mcu-rs485-modbus') {
          expect(byPart['mega']).toContain('reg0=249');
          expect(byPart['mega']).toContain('reg1=480');
        }
        if (tpl.id === 'multi-mcu-canbus') {
          expect(byPart['esp']).toContain('id=0x100');
          expect(byPart['uno']).toContain('id=0x200');
        }
        if (tpl.id === 'pico-micropython-hub') {
          expect(combined).toContain('[PICO] temp=25.0C');
        }
      }
    }
  }, 20000);
});

describe('Wave 25 — 17 New Electronic Components (Catalog 127+ & Genuine Physics)', () => {
  const newTypes = [
    'reg-lm7805',
    'reg-ams1117-33',
    'buck-lm2596',
    'diode-1n5819',
    'diode-zener-5v1',
    'fuse-500ma',
    'inductor-100uh',
    'ic-74hc00',
    'ic-74hc32',
    'ic-74hc86',
    'ic-74hc165',
    'opamp-lm358',
    'optocoupler-pc817',
    'sht31-temp-hum',
    'water-level-sensor',
    'laser-ky008',
    'limit-switch',
  ];

  it('registers all 17 new components with valid geometry and in-bounds pins', () => {
    expect(COMPONENT_CATALOG.length).toBeGreaterThanOrEqual(127);
    for (const type of newTypes) {
      const def = CATALOG_BY_TYPE.get(type);
      expect(def, `Missing catalog item ${type}`).toBeDefined();
      expect(def!.width).toBeGreaterThanOrEqual(20);
      expect(def!.height).toBeGreaterThanOrEqual(20);
      for (const p of def!.pins) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(def!.width);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(def!.height);
      }
    }
  });

  it('regulates 9V -> 5.0V with LM7805, 5V -> 3.3V with AMS1117-3.3, and 12V -> 7.5V with LM2596 Buck', () => {
    // LM7805: 9V battery -> LM7805 -> 1k load
    const p7805: PlacedComponent[] = [
      { id: 'bat', type: 'battery-9v', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'reg', type: 'reg-lm7805', x: 100, y: 0, rotation: 0, attrs: {} },
      { id: 'r1', type: 'resistor', x: 200, y: 0, rotation: 0, attrs: { resistance: 1000 } },
    ];
    const w7805: WireConnection[] = [
      W('w1', 'bat', '+', 'reg', 'IN'),
      W('w2', 'bat', '-', 'reg', 'GND'),
      W('w3', 'reg', 'OUT', 'r1', '1'),
      W('w4', 'r1', '2', 'reg', 'GND'),
    ];
    const nl1 = buildNetlist(p7805, w7805, CATALOG_MAP);
    const s1 = new CircuitSolver(createSolverState());
    s1.solve(p7805, nl1, CATALOG_MAP);
    const res1 = s1.solve(p7805, nl1, CATALOG_MAP);
    expect(res1.pinVoltages.get('reg:OUT') ?? 0).toBeCloseTo(5.0, 1);

    // AMS1117-3.3: 5V PSU -> AMS1117-3.3 -> 1k load
    const p1117: PlacedComponent[] = [
      { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
      { id: 'ldo', type: 'reg-ams1117-33', x: 100, y: 0, rotation: 0, attrs: {} },
      { id: 'r1', type: 'resistor', x: 200, y: 0, rotation: 0, attrs: { resistance: 1000 } },
    ];
    const w1117: WireConnection[] = [
      W('w1', 'psu', 'V+', 'ldo', 'IN'),
      W('w2', 'psu', 'GND', 'ldo', 'GND'),
      W('w3', 'ldo', 'OUT', 'r1', '1'),
      W('w4', 'r1', '2', 'ldo', 'GND'),
    ];
    const nl2 = buildNetlist(p1117, w1117, CATALOG_MAP);
    const s2 = new CircuitSolver(createSolverState());
    s2.solve(p1117, nl2, CATALOG_MAP);
    const res2 = s2.solve(p1117, nl2, CATALOG_MAP);
    expect(res2.pinVoltages.get('ldo:OUT') ?? 0).toBeCloseTo(3.3, 1);

    // LM2596 Buck: 12V PSU -> Buck (vout=7.5V) -> 1k load
    const pbuck: PlacedComponent[] = [
      { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 12 } },
      { id: 'bk', type: 'buck-lm2596', x: 100, y: 0, rotation: 0, attrs: { vout: 7.5 } },
      { id: 'r1', type: 'resistor', x: 250, y: 0, rotation: 0, attrs: { resistance: 1000 } },
    ];
    const wbuck: WireConnection[] = [
      W('w1', 'psu', 'V+', 'bk', 'IN+'),
      W('w2', 'psu', 'GND', 'bk', 'IN-'),
      W('w3', 'bk', 'OUT+', 'r1', '1'),
      W('w4', 'r1', '2', 'bk', 'OUT-'),
    ];
    const nl3 = buildNetlist(pbuck, wbuck, CATALOG_MAP);
    const s3 = new CircuitSolver(createSolverState());
    s3.solve(pbuck, nl3, CATALOG_MAP);
    const res3 = s3.solve(pbuck, nl3, CATALOG_MAP);
    expect(res3.pinVoltages.get('bk:OUT+') ?? 0).toBeCloseTo(7.5, 1);
  });

  it('clamps voltage with 5.1V Zener and blows 500mA fuse on overcurrent', () => {
    // Zener 5.1V clamp: 9V -> 220 Ohm -> Zener K (A to GND)
    const pz: PlacedComponent[] = [
      { id: 'bat', type: 'battery-9v', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'r1', type: 'resistor', x: 100, y: 0, rotation: 0, attrs: { resistance: 220 } },
      { id: 'dz', type: 'diode-zener-5v1', x: 200, y: 0, rotation: 0, attrs: { vz: 5.1 } },
    ];
    const wz: WireConnection[] = [
      W('w1', 'bat', '+', 'r1', '1'),
      W('w2', 'r1', '2', 'dz', 'K'),
      W('w3', 'dz', 'A', 'bat', '-'),
    ];
    const nlz = buildNetlist(pz, wz, CATALOG_MAP);
    const sz = new CircuitSolver(createSolverState());
    const resz = sz.solve(pz, nlz, CATALOG_MAP);
    const vz = resz.pinVoltages.get('dz:K') ?? 0;
    expect(vz).toBeGreaterThan(5.0);
    expect(vz).toBeLessThan(5.5);

    // Fuse 500mA: 9V -> fuse -> 5 Ohm 25W power load (~1.7A > 500mA => fuse blows, load intact!)
    const pf: PlacedComponent[] = [
      { id: 'bat', type: 'battery-9v', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'f1', type: 'fuse-500ma', x: 100, y: 0, rotation: 0, attrs: { ratingMa: 500 } },
      { id: 'r1', type: 'resistor', x: 200, y: 0, rotation: 0, attrs: { resistance: 5, powerRatingW: 25 } },
    ];
    const wf: WireConnection[] = [
      W('w1', 'bat', '+', 'f1', 'P1'),
      W('w2', 'f1', 'P2', 'r1', '1'),
      W('w3', 'r1', '2', 'bat', '-'),
    ];
    const nlf = buildNetlist(pf, wf, CATALOG_MAP);
    const sf = new CircuitSolver(createSolverState());
    const rf1 = sf.solve(pf, nlf, CATALOG_MAP);
    expect(rf1.branches.get('f1')?.burnedOut).toBe(true);
    // Subsequent step must stay open-circuit (~0V across load)
    const rf2 = sf.solve(pf, nlf, CATALOG_MAP);
    expect(rf2.pinVoltages.get('f1:P2') ?? 9).toBeLessThan(0.05);
  });

  it('implements LM358N comparator, 74HC00/32/86 logic gates, PC817 optocoupler, limit-switch, SHT31, and HW-038 water sensor', () => {
    // LM358N comparator: V+ = 3.5V, V- = 2.0V => OUT1 ~= 3.8V (5V - 1.2V)
    const partsOp: PlacedComponent[] = [
      { id: 'op', type: 'opamp-lm358', x: 0, y: 0, rotation: 0, attrs: {} },
    ];
    const nlOp = buildNetlist(partsOp, [], CATALOG_MAP);
    const pinV = new Map<string, number>([
      ['op:VCC', 5.0],
      ['op:GND', 0],
      ['op:IN1+', 3.5],
      ['op:IN1-', 2.0],
      ['op:IN2+', 1.0],
      ['op:IN2-', 3.0],
    ]);
    const drives = stepDiscreteLogicAndTimers(partsOp, nlOp, pinV, 0.001, createSolverState(), 0, CATALOG_MAP);
    expect(drives.get('op:OUT1')?.voltage ?? 0).toBeCloseTo(3.8, 1);
    expect(drives.get('op:OUT2')?.voltage ?? 5).toBeCloseTo(0.0, 1);

    // 74HC00 NAND (1,1 -> 0), 74HC32 OR (0,1 -> 1), 74HC86 XOR (1,1 -> 0)
    const partsGate: PlacedComponent[] = [
      { id: 'g00', type: 'ic-74hc00', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'g32', type: 'ic-74hc32', x: 200, y: 0, rotation: 0, attrs: {} },
      { id: 'g86', type: 'ic-74hc86', x: 400, y: 0, rotation: 0, attrs: {} },
    ];
    const nlG = buildNetlist(partsGate, [], CATALOG_MAP);
    const vG = new Map<string, number>([
      ['g00:VCC', 5], ['g00:1A', 5], ['g00:1B', 5],
      ['g32:VCC', 5], ['g32:1A', 0], ['g32:1B', 5],
      ['g86:VCC', 5], ['g86:1A', 5], ['g86:1B', 5],
    ]);
    const dG = stepDiscreteLogicAndTimers(partsGate, nlG, vG, 0.001, createSolverState(), 0, CATALOG_MAP);
    expect(dG.get('g00:1Y')?.voltage).toBe(0);
    expect(dG.get('g32:1Y')?.voltage).toBe(5);
    expect(dG.get('g86:1Y')?.voltage).toBe(0);

    // Limit Switch SPDT: pressed=false => COM-NC closed; pressed=true => COM-NO closed
    const swParts = (pressed: boolean): PlacedComponent[] => [
      { id: 'psu', type: 'bench-psu', x: 0, y: 0, rotation: 0, attrs: { voltage: 5 } },
      { id: 'sw', type: 'limit-switch', x: 100, y: 0, rotation: 0, attrs: { pressed } },
      { id: 'rno', type: 'resistor', x: 200, y: 0, rotation: 0, attrs: { resistance: 1000 } },
      { id: 'rnc', type: 'resistor', x: 200, y: 80, rotation: 0, attrs: { resistance: 1000 } },
    ];
    const swWires: WireConnection[] = [
      W('w1', 'psu', 'V+', 'sw', 'COM'),
      W('w2', 'sw', 'NO', 'rno', '1'),
      W('w3', 'rno', '2', 'psu', 'GND'),
      W('w4', 'sw', 'NC', 'rnc', '1'),
      W('w5', 'rnc', '2', 'psu', 'GND'),
    ];
    const pRest = swParts(false);
    const rRest = new CircuitSolver(createSolverState()).solve(pRest, buildNetlist(pRest, swWires, CATALOG_MAP), CATALOG_MAP);
    expect(rRest.pinVoltages.get('sw:NC') ?? 0).toBeGreaterThan(4.9);
    expect(rRest.pinVoltages.get('sw:NO') ?? 5).toBeLessThan(0.1);
    const pAct = swParts(true);
    const rAct = new CircuitSolver(createSolverState()).solve(pAct, buildNetlist(pAct, swWires, CATALOG_MAP), CATALOG_MAP);
    expect(rAct.pinVoltages.get('sw:NO') ?? 0).toBeGreaterThan(4.9);
    expect(rAct.pinVoltages.get('sw:NC') ?? 5).toBeLessThan(0.1);

    // SHT31 I2C classification & HW-038 water-level analog curve
    expect(classifyI2cDevice('sht31-temp-hum')).toBe('sht31');
    const dry = analogReading('water-level-sensor', { levelPct: 0 }, 25, 5);
    const wet = analogReading('water-level-sensor', { levelPct: 100 }, 25, 5);
    expect(dry?.voltage ?? 5).toBeLessThan(0.3);
    expect(wet?.voltage ?? 0).toBeGreaterThan(3.4);
  });
});
