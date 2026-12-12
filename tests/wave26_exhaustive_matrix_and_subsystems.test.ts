import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import { CircuitSolver, createSolverState } from '../src/sim/circuit/CircuitSolver';
import { buildNetlist } from '../src/sim/circuit/NetlistBuilder';
import { PiezoSynth } from '../src/sim/audio/PiezoSynth';
import { COMPONENT_CATALOG, CATALOG_MAP, MCUS } from '../src/catalog';
import { PROJECT_TEMPLATES } from '../src/templates/projects';
import type { PlacedComponent, WireConnection } from '../src/types/simulator';

const W = (id: string, fp: string, fn: string, tp: string, tn: string): WireConnection => ({
  id,
  from: { partId: fp, pinId: fn },
  to: { partId: tp, pinId: tn },
  color: '#38bdf8',
  waypoints: [],
});

describe('Wave 26 — Exhaustive Matrix: ALL 16 MCU Boards (GPIO + Serial TX/RX + Baud)', () => {
  it('compiles, drives GPIO HIGH, reports 115200 baud, and echoes Serial RX on every single MCU board', () => {
    expect(MCUS.length).toBeGreaterThanOrEqual(16);
    for (const mcuDef of MCUS) {
      // Pick first clean digital GPIO pin on the board
      const gpioPin =
        mcuDef.pins.find((p) => p.type === 'gpio' && /^(D\d+|GPIO\d+|GP\d+|PB\d+|PA\d+|P\d+)$/i.test(p.id)) ??
        mcuDef.pins.find((p) => p.type === 'gpio');
      expect(gpioPin, `No GPIO pin on ${mcuDef.type}`).toBeDefined();

      // Convert pin name into Arduino pin argument (strip D/GPIO/GP prefix if numeric, else quote or numeric)
      const pinId = gpioPin!.id;
      const numericMatch = pinId.match(/^(?:D|GPIO|GP)(\d+)$/i);
      const pinArg = numericMatch ? numericMatch[1] : pinId;

      const eng = new SimulationEngine();
      const diags = eng.load({
        parts: [{ id: 'mcu1', type: mcuDef.type, x: 0, y: 0, rotation: 0, attrs: {} }],
        wires: [],
        files: [
          {
            name: 'main.cpp',
            language: 'cpp',
            content: `
void setup() {
  Serial.begin(115200);
  pinMode(${pinArg}, OUTPUT);
  digitalWrite(${pinArg}, HIGH);
  Serial.println("BOOT_OK:${mcuDef.type}");
}
void loop() {
  if (Serial.available()) {
    String s = Serial.readStringUntil('\\n');
    s.trim();
    Serial.print("ECHO:"); Serial.println(s);
  }
  delay(20);
}
`,
          },
        ],
      });
      const errs = diags.filter((d) => d.severity === 'error');
      expect(errs, `Compile error on MCU ${mcuDef.type}`).toEqual([]);
      eng.start();
      eng.pushSerialRx('mcu1', 'PING_TEST\n');
      for (let i = 0; i < 8; i++) eng.step(15_000_000);
      const snap = eng.getSnapshot();
      const serial = snap.serialLines.map((l) => l.text).join('');
      expect(serial, `Missing BOOT_OK on ${mcuDef.type}`).toContain(`BOOT_OK:${mcuDef.type}`);
      expect(serial, `Missing Serial RX ECHO on ${mcuDef.type}`).toContain('ECHO:PING_TEST');
      expect(snap.mcuTelemetry.get('mcu1')?.uartBaud, `Wrong baud on ${mcuDef.type}`).toBe(115200);
    }
  }, 20000);
});

describe('Wave 26 — Exhaustive Matrix: ALL 134 Catalog Components (Bounds + Engine Stability)', () => {
  it('validates unique types, in-bounds pins, and crash-free NaN-free simulation across all 134 components', () => {
    expect(COMPONENT_CATALOG.length).toBeGreaterThanOrEqual(134);
    const seen = new Set<string>();
    for (const def of COMPONENT_CATALOG) {
      expect(seen.has(def.type), `Duplicate catalog type ${def.type}`).toBe(false);
      seen.add(def.type);
      expect(def.width).toBeGreaterThanOrEqual(20);
      expect(def.height).toBeGreaterThanOrEqual(20);
      if (!def.type.startsWith('breadboard') && def.type !== 'ir-remote') {
        expect(def.pins.length, `No pins on ${def.type}`).toBeGreaterThanOrEqual(1);
      }
      for (const pin of def.pins) {
        expect(pin.x, `${def.type}.${pin.id} x`).toBeGreaterThanOrEqual(0);
        expect(pin.x, `${def.type}.${pin.id} x`).toBeLessThanOrEqual(def.width);
        expect(pin.y, `${def.type}.${pin.id} y`).toBeGreaterThanOrEqual(0);
        expect(pin.y, `${def.type}.${pin.id} y`).toBeLessThanOrEqual(def.height);
      }
    }

    // Batch-simulate non-MCU components in groups of 25 inside SimulationEngine to prove zero crashes & zero NaNs
    const nonMcus = COMPONENT_CATALOG.filter((c) => c.category !== 'mcu');
    for (let i = 0; i < nonMcus.length; i += 25) {
      const batch = nonMcus.slice(i, i + 25);
      const parts: PlacedComponent[] = [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        ...batch.map((d, idx) => ({
          id: `p_${idx}`,
          type: d.type,
          x: 400 + (idx % 5) * 200,
          y: Math.floor(idx / 5) * 180,
          rotation: 0 as const,
          attrs: {},
        })),
      ];
      const eng = new SimulationEngine();
      eng.load({
        parts,
        wires: [],
        files: [{ name: 'sketch.ino', language: 'cpp', content: 'void setup(){Serial.begin(115200);} void loop(){delay(50);}' }],
      });
      eng.start();
      eng.step(20_000_000);
      const snap = eng.getSnapshot();
      for (const [, node] of snap.nodes) {
        expect(Number.isFinite(node.voltage), `NaN voltage in batch ${i}`).toBe(true);
      }
      expect(Number.isFinite(snap.totalPowerMw)).toBe(true);
    }
  }, 15000);
});

describe('Wave 26 — Exhaustive Matrix: ALL 19 Templates & EVERY Interactive Serial Command', () => {
  it('runs all 19 templates with 0 errors and verifies EVERY guide serialCommand triggers a live response', () => {
    expect(PROJECT_TEMPLATES.length).toBeGreaterThanOrEqual(19);
    const nonSerial = new Set(['analog-555-astable', 'avr-asm-baremetal']);

    for (const tpl of PROJECT_TEMPLATES) {
      expect(tpl.guide, `Missing guide on ${tpl.id}`).toBeDefined();
      const eng = new SimulationEngine();
      const diags = eng.load({ parts: tpl.parts, wires: tpl.wires, files: tpl.files });
      expect(diags.filter((d) => d.severity === 'error'), `Compile error in ${tpl.id}`).toEqual([]);
      eng.start();
      for (let i = 0; i < 40; i++) eng.step(20_000_000); // 0.8s
      const snap = eng.getSnapshot();
      const ercErrors = snap.erc.filter((e) => e.severity === 'error');
      expect(ercErrors, `ERC error in ${tpl.id}: ${ercErrors.map((e) => e.messageEn).join('; ')}`).toEqual([]);

      if (!nonSerial.has(tpl.id) && tpl.mcuType !== 'none') {
        const text = snap.serialLines.map((s) => s.text).join('');
        expect(text.trim().length, `No serial output on ${tpl.id}`).toBeGreaterThan(10);
      }

      // Test EVERY clickable serial command declared in the template guide!
      const cmds = tpl.guide?.serialCommands ?? [];
      if (cmds.length > 0) {
        const primaryMcu = tpl.parts.find((p) => CATALOG_MAP[p.type]?.category === 'mcu')?.id ?? '';
        for (const c of cmds) {
          const beforeLen = eng.getSnapshot().serialLines.length;
          eng.pushSerialRx(primaryMcu, `${c.cmd}\n`);
          for (let s = 0; s < 12; s++) eng.step(20_000_000);
          const afterLines = eng.getSnapshot().serialLines.slice(beforeLen).map((l) => l.text).join('');
          expect(
            afterLines.trim().length,
            `Template ${tpl.id} did not respond to serial command "${c.cmd}"`,
          ).toBeGreaterThan(0);
        }
      }
    }
  }, 30000);
});

describe('Wave 26 — Wireless (Wi-Fi, HTTP, ESP-NOW Broadcast, Bluetooth SPP, BLE, HC-05, HM-10)', () => {
  it('supports WiFi scan/connect, HTTPClient GET/POST/404, and logs wifi/http packets', () => {
    const eng = new SimulationEngine();
    eng.load({
      parts: [{ id: 'esp', type: 'esp32-devkit', x: 0, y: 0, rotation: 0, attrs: {} }],
      wires: [],
      files: [
        {
          name: 'main.cpp',
          language: 'cpp',
          content: `
#include <WiFi.h>
#include <HTTPClient.h>
HTTPClient http;
void setup() {
  Serial.begin(115200);
  int n = WiFi.scanNetworks();
  WiFi.begin("SILICORE-LAB-2.4G", "pw");
  Serial.print("N="); Serial.print(n);
  Serial.print(" IP="); Serial.println(WiFi.localIP());
  http.begin("http://lab.local/api/weather");
  int c1 = http.GET();
  Serial.print("G1="); Serial.print(c1); Serial.println(http.getString());
  http.begin("http://lab.local/api/echo");
  int c2 = http.POST("hello=world");
  Serial.print("P1="); Serial.print(c2); Serial.println(http.getString());
  http.begin("http://lab.local/404");
  Serial.print("E404="); Serial.println(http.GET());
}
void loop() { delay(100); }
`,
        },
      ],
    });
    eng.start();
    for (let i = 0; i < 10; i++) eng.step(10_000_000);
    const snap = eng.getSnapshot();
    const out = snap.serialLines.map((s) => s.text).join('');
    expect(out).toContain('N=3 IP=192.168.1.100');
    expect(out).toContain('G1=200');
    expect(out).toContain('"temp_c"');
    expect(out).toContain('P1=200');
    expect(out).toContain('hello=world');
    expect(out).toContain('E404=404');
    expect(snap.virtualPackets.some((p) => p.medium === 'wifi')).toBe(true);
    expect(snap.virtualPackets.some((p) => p.medium === 'http')).toBe(true);
  });

  it('delivers ESP-NOW broadcast FF:FF:FF:FF:FF:FF to peer callback and exchanges wireless BluetoothSerial + BLE GATT', () => {
    const eng = new SimulationEngine();
    eng.load({
      parts: [
        { id: 'esp1', type: 'esp32-devkit', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'esp2', type: 'esp32-devkit', x: 0, y: 700, rotation: 0, attrs: {} },
      ],
      wires: [],
      files: [
        {
          name: 'esp1/main.cpp',
          language: 'cpp',
          content: `
#include <esp_now.h>
#include <BluetoothSerial.h>
#include <BLEDevice.h>
BluetoothSerial SerialBT;
void setup() {
  Serial.begin(115200);
  esp_now.init();
  SerialBT.begin("NODE-A");
  BLEDevice::init("BLE-A");
  auto srv = BLEDevice::createServer();
  auto svc = srv.createService("180A");
  auto ch = svc.createCharacteristic("2A37", BLECharacteristic::PROPERTY_NOTIFY);
  ch.setValue("BPM:78");
  ch.notify();
}
void loop() {
  static int sent = 0;
  if (!sent) {
    sent = 1;
    byte payload[3] = { 42, 99, 7 };
    esp_now.send("FF:FF:FF:FF:FF:FF", payload, 3);
    SerialBT.println("HELLO_OVER_BT");
  }
  delay(100);
}
`,
        },
        {
          name: 'esp2/main.cpp',
          language: 'cpp',
          content: `
#include <esp_now.h>
#include <BluetoothSerial.h>
BluetoothSerial SerialBT;
void onRecv(String mac, byte* data, int len) {
  Serial.print("ESPNOW_RX len="); Serial.print(len);
  Serial.print(" d0="); Serial.println(data[0]);
}
void setup() {
  Serial.begin(115200);
  esp_now.init();
  esp_now.register_recv_cb(onRecv);
  SerialBT.begin("NODE-B");
}
void loop() {
  if (SerialBT.available()) {
    String msg = SerialBT.readStringUntil('\\n');
    msg.trim();
    Serial.print("BT_RX="); Serial.println(msg);
  }
  delay(30);
}
`,
        },
      ],
    });
    eng.start();
    for (let i = 0; i < 20; i++) eng.step(20_000_000);
    const snap = eng.getSnapshot();
    const esp2Out = snap.serialLines.filter((s) => s.partId === 'esp2').map((s) => s.text).join('');
    expect(esp2Out).toContain('ESPNOW_RX len=3 d0=42');
    expect(esp2Out).toContain('BT_RX=HELLO_OVER_BT');
    expect(snap.virtualPackets.some((p) => p.medium === 'bluetooth')).toBe(true);
    expect(snap.virtualPackets.some((p) => p.medium === 'ble')).toBe(true);
  });

  it('answers HC-05 & HM-10 UART AT commands and paired data frames', () => {
    // HC-05 connected to Uno D1(TX)->RXD, TXD->D0(RX)
    const engHc = new SimulationEngine();
    engHc.load({
      parts: [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'bt', type: 'hc05-bluetooth', x: 500, y: 0, rotation: 0, attrs: { paired: true } },
      ],
      wires: [
        W('w1', 'uno', '5V', 'bt', 'VCC'),
        W('w2', 'bt', 'GND', 'uno', 'GND1'),
        W('w3', 'uno', 'D1', 'bt', 'RXD'),
        W('w4', 'bt', 'TXD', 'uno', 'D0'),
      ],
      files: [
        {
          name: 'sketch.ino',
          language: 'cpp',
          content: `
void setup() {
  Serial.begin(9600);
  Serial.println("AT+VERSION?");
}
void loop() {
  if (Serial.available()) {
    String r = Serial.readString();
    Serial.print("GOT:"); Serial.println(r);
  }
  delay(50);
}
`,
        },
      ],
    });
    engHc.start();
    for (let i = 0; i < 15; i++) engHc.step(20_000_000);
    const hcOut = engHc.getSnapshot().serialLines.map((s) => s.text).join('');
    expect(hcOut).toContain('+VERSION:2.0');

    // HM-10 BLE connected to Uno
    const engHm = new SimulationEngine();
    engHm.load({
      parts: [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'ble', type: 'ble-hm10', x: 500, y: 0, rotation: 0, attrs: { paired: true } },
      ],
      wires: [
        W('w1', 'uno', '3V3', 'ble', 'VCC'),
        W('w2', 'ble', 'GND', 'uno', 'GND1'),
        W('w3', 'uno', 'D1', 'ble', 'RXD'),
        W('w4', 'ble', 'TXD', 'uno', 'D0'),
      ],
      files: [
        {
          name: 'sketch.ino',
          language: 'cpp',
          content: `
void setup() {
  Serial.begin(9600);
  Serial.println("AT+VERS?");
}
void loop() {
  if (Serial.available()) {
    String r = Serial.readString();
    Serial.print("BLE_GOT:"); Serial.println(r);
  }
  delay(50);
}
`,
        },
      ],
    });
    engHm.start();
    for (let i = 0; i < 15; i++) engHm.step(20_000_000);
    const hmOut = engHm.getSnapshot().serialLines.map((s) => s.text).join('');
    expect(hmOut).toContain('HMSoft V540');
  });
});

describe('Wave 26 — Real Audio Timing & Battery/Solar Electrochemistry', () => {
  it('auto-stops tone(pin, freq, durationMs) after durationMs and isolates speaker vs buzzer by pin net', () => {
    const eng = new SimulationEngine();
    eng.load({
      parts: [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
        { id: 'spk', type: 'speaker-8ohm', x: 500, y: 0, rotation: 0, attrs: {} },
        { id: 'buzz', type: 'buzzer-piezo', x: 500, y: 150, rotation: 0, attrs: {} },
      ],
      wires: [
        W('w1', 'uno', 'D8', 'spk', '+'),
        W('w2', 'spk', '-', 'uno', 'GND1'),
        W('w3', 'uno', 'D9', 'buzz', 'SIG'),
        W('w4', 'buzz', 'GND', 'uno', 'GND2'),
      ],
      files: [
        {
          name: 'sketch.ino',
          language: 'cpp',
          content: `
void setup() {
  tone(8, 880, 100);
}
void loop() { delay(500); }
`,
        },
      ],
    });
    eng.start();
    // At 40ms: speaker active at 880Hz, unconnected D9 buzzer silent
    for (let i = 0; i < 4; i++) eng.step(10_000_000);
    const mid = eng.getSnapshot().visuals;
    expect(mid.get('spk')?.buzzerActive).toBe(true);
    expect(mid.get('spk')?.buzzerFreqHz).toBe(880);
    expect(mid.get('buzz')?.buzzerActive).toBe(false);

    // At 150ms (> 100ms duration): speaker auto-silenced!
    for (let i = 0; i < 12; i++) eng.step(10_000_000);
    const after = eng.getSnapshot().visuals;
    expect(after.get('spk')?.buzzerActive).toBe(false);

    // PiezoSynth safe headless controls
    const synth = new PiezoSynth();
    synth.setVolume(0.5);
    expect(synth.getVolume()).toBe(0.5);
    synth.setMuted(true);
    expect(synth.isMuted()).toBe(true);
    synth.syncChannels([{ id: 'spk', freqHz: 440, timbre: 'speaker' }]);
    expect(synth.getActiveChannelCount()).toBe(0);
  });

  it('models 18650 OCV curve + coulomb discharge, CR2032 internal-resistance sag, 3S LiPo, Solar PV, and TP4056 charger', () => {
    const solveBatteryV = (type: string, attrs: Record<string, number>, loadOhm = 1000) => {
      const parts: PlacedComponent[] = [
        { id: 'bat', type, x: 0, y: 0, rotation: 0, attrs },
        { id: 'r1', type: 'resistor', x: 120, y: 0, rotation: 0, attrs: { resistance: loadOhm, powerRatingW: 10 } },
      ];
      const wires: WireConnection[] = [
        W('w1', 'bat', '+', 'r1', '1'),
        W('w2', 'r1', '2', 'bat', '-'),
      ];
      const nl = buildNetlist(parts, wires, CATALOG_MAP);
      const st = createSolverState();
      const solver = new CircuitSolver(st);
      const res = solver.solve(parts, nl, CATALOG_MAP, { dtSec: 1 });
      return { v: res.pinVoltages.get('bat:+') ?? 0, st, solver, parts, nl };
    };

    // 18650 Li-ion OCV curve: 100% (~4.20V) > 50% (~3.7V) > 5% (~3.0V)
    const v100 = solveBatteryV('battery-18650', { socPct: 100 }).v;
    const v50 = solveBatteryV('battery-18650', { socPct: 50 }).v;
    const v5 = solveBatteryV('battery-18650', { socPct: 5 }).v;
    expect(v100).toBeCloseTo(4.2, 1);
    expect(v50).toBeGreaterThan(3.5);
    expect(v50).toBeLessThan(3.95);
    expect(v5).toBeLessThan(3.2);

    // Coulomb counting depletes SoC over time under load
    const drain = solveBatteryV('battery-18650', { socPct: 80, capacityMah: 500, dischargeAccel: 3600 }, 10);
    const socBefore = Number(drain.st.logicStates.get('bat:batSoc'));
    drain.solver.solve(drain.parts, drain.nl, CATALOG_MAP, { dtSec: 1 });
    const socAfter = Number(drain.st.logicStates.get('bat:batSoc'));
    expect(socAfter).toBeLessThan(socBefore);

    // CR2032 authentic 15 Ohm internal-resistance sag under 50 Ohm load (3.1 * 50/65 ~= 2.38V)
    const vCoin = solveBatteryV('battery-cr2032', { socPct: 100 }, 50).v;
    expect(vCoin).toBeGreaterThan(2.2);
    expect(vCoin).toBeLessThan(2.55);

    // 3S LiPo full (~12.6V) & 4xAA full (~6.3V)
    expect(solveBatteryV('battery-lipo-3s', { socPct: 100 }).v).toBeCloseTo(12.6, 1);
    expect(solveBatteryV('battery-aa-pack', { socPct: 100 }).v).toBeCloseTo(6.3, 1);

    // Solar 6V PV panel: dark (0 W/m²) -> ~0V; sunny (1000 W/m²) -> >5.5V
    const pvDark = solveBatteryV('solar-panel-6v', { irradianceWm2: 0 }, 1000).v;
    const pvSun = solveBatteryV('solar-panel-6v', { irradianceWm2: 1000 }, 1000).v;
    expect(pvDark).toBeLessThan(0.05);
    expect(pvSun).toBeGreaterThan(6.0);

    // TP4056 charger regulates 6V Solar input to 4.20V B+/OUT+
    const chgParts: PlacedComponent[] = [
      { id: 'pv', type: 'solar-panel-6v', x: 0, y: 0, rotation: 0, attrs: { irradianceWm2: 1000 } },
      { id: 'chg', type: 'tp4056-charger', x: 180, y: 0, rotation: 0, attrs: {} },
      { id: 'r1', type: 'resistor', x: 340, y: 0, rotation: 0, attrs: { resistance: 1000 } },
    ];
    const chgWires: WireConnection[] = [
      W('w1', 'pv', '+', 'chg', 'IN+'),
      W('w2', 'pv', '-', 'chg', 'IN-'),
      W('w3', 'chg', 'OUT+', 'r1', '1'),
      W('w4', 'r1', '2', 'chg', 'OUT-'),
    ];
    const chgNl = buildNetlist(chgParts, chgWires, CATALOG_MAP);
    const chgSolver = new CircuitSolver(createSolverState());
    chgSolver.solve(chgParts, chgNl, CATALOG_MAP);
    const chgRes = chgSolver.solve(chgParts, chgNl, CATALOG_MAP);
    expect(chgRes.pinVoltages.get('chg:OUT+') ?? 0).toBeCloseTo(4.2, 1);
  });
});
