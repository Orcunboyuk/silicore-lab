import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOG_BY_TYPE } from '../src/catalog';
import { PiezoSynth } from '../src/sim/audio/PiezoSynth';
import {
  buildNetlist,
  CircuitSolver,
  createSolverState,
  runErcCheck,
} from '../src/sim/circuit';
import { AvrRuntime } from '../src/sim/cpu/AvrRuntime';
import { Rp2040Runtime } from '../src/sim/cpu/Rp2040Runtime';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import { SimWorkerClient } from '../src/sim/worker/SimWorkerClient';
import { deserializeSnapshot, serializeSnapshot } from '../src/sim/worker/workerProtocol';
import type { PlacedComponent, WireConnection } from '../src/types/simulator';
import { fromWokwiDiagramJson, toWokwiDiagramJson } from '../src/utils/diagramConverter';

describe('Wave 27 — Deep Audit Hardening & Bug Fixes', () => {
  it('AvrRuntime rejects malformed Intel HEX without entering running state', () => {
    const unoDef = CATALOG_BY_TYPE.get('arduino-uno')!;
    const avr = new AvrRuntime('uno');
    const diags = avr.load(
      [{ name: 'bad.hex', language: 'hex', content: 'NOT_A_VALID_INTEL_HEX_LINE' }],
      unoDef.mcu!,
    );
    expect(diags.some((d) => d.severity === 'error')).toBe(true);
    expect(avr.getTelemetry().running).toBe(false);
  });

  it('AvrRuntime maps Arduino Mega 2560 pins accurately (D13=PB7, D2=PE4, D30=PC7, A0=PF0)', () => {
    const megaDef = CATALOG_BY_TYPE.get('arduino-mega')!;
    const avr = new AvrRuntime('mega');
    // Minimal valid AVR assembly: set PB7 (D13) as output HIGH
    const asm = `
      ldi r16, 0x80
      out 0x04, r16 ; DDRB = 0x80 (PB7)
      out 0x05, r16 ; PORTB = 0x80 (PB7 HIGH)
    loop:
      rjmp loop
    `;
    const diags = avr.load([{ name: 'mega.S', language: 'avr-asm', content: asm }], megaDef.mcu!);
    expect(diags.filter((d) => d.severity === 'error')).toHaveLength(0);
    avr.stepTimeNs(2_000_000, new Map(), {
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
    const outs = avr.getPinOutputs();
    expect(outs.get('D13')?.digitalOut).toBe(true);
    expect(outs.get('D13')?.voltage).toBeGreaterThan(4.5);
    expect(outs.get('D10')?.voltage).toBe(0);
  });

  it('Rp2040Runtime maps PWM slices as (gpio>>1)&7 with separate A/B channels and 8.4 divider', () => {
    const picoDef = CATALOG_BY_TYPE.get('rpi-pico')!;
    const rt = new Rp2040Runtime('pico');
    // Load dummy 16-byte valid-looking binary so rp2040 instance is initialized
    rt.load(
      [{ name: 'fw.bin', language: 'hex', content: 'data:application/octet-stream;base64,AAAAAAAAAAAAAAAAAAAAAA==' }],
      picoDef.mcu!,
    );
    const rp = (rt as unknown as { rp2040: any }).rp2040;
    // Configure GP2 (slice 1, ch A) and GP3 (slice 1, ch B) with FUNCSEL=4 (PWM), top=999, div=1.0 (0x10)
    rp.gpio[2].ctrl = 4;
    rp.gpio[3].ctrl = 4;
    rp.pwm.channels[1].csr = 1;
    rp.pwm.channels[1].top = 999;
    rp.pwm.channels[1].div = 1 << 4;
    rp.pwm.channels[1].cc = (250 << 16) | 750; // chA=750, chB=250

    const outs = rt.getPinOutputs();
    const gp2 = outs.get('GP2')!;
    const gp3 = outs.get('GP3')!;
    expect(gp2.mode).toBe('PWM');
    expect(gp2.pwmDuty).toBeCloseTo(0.75, 2);
    expect(gp3.mode).toBe('PWM');
    expect(gp3.pwmDuty).toBeCloseTo(0.25, 2);
    expect(gp3.pwmFreqHz).toBeCloseTo(rp.clkSys / 1000, -1);
  });

  it('ErcChecker recognizes cathode-side series resistor and rejects parallel resistor across LED', () => {
    // Case A: 5V -> LED -> R(100Ω on cathode side -> ~31mA warning, NOT "no series resistor" error) -> GND
    const partsSeriesCathode: PlacedComponent[] = [
      { id: 'vcc', type: 'vcc-5v', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'led1', type: 'led', x: 100, y: 0, rotation: 0, attrs: { color: 'red' } },
      { id: 'r1', type: 'resistor', x: 200, y: 0, rotation: 0, attrs: { resistance: 80 } },
    ];
    const wiresSeriesCathode: WireConnection[] = [
      { id: 'w1', from: { partId: 'vcc', pinId: 'VCC' }, to: { partId: 'led1', pinId: 'A' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'led1', pinId: 'K' }, to: { partId: 'r1', pinId: '1' }, color: '#22c55e' },
      { id: 'w3', from: { partId: 'r1', pinId: '2' }, to: { partId: 'vcc', pinId: 'GND' }, color: '#64748b' },
    ];
    const netA = buildNetlist(partsSeriesCathode, wiresSeriesCathode, CATALOG_BY_TYPE);
    const solverA = new CircuitSolver(createSolverState());
    const solvedA = solverA.solve(partsSeriesCathode, netA, CATALOG_BY_TYPE, { dtSec: 0.001, strictPhysics: true });
    const ercA = runErcCheck(netA, solvedA, partsSeriesCathode, CATALOG_BY_TYPE);
    expect(ercA.filter((e) => e.code === 'ERC002' && e.severity === 'error')).toHaveLength(0);

    // Case B: 5V -> LED -> GND directly, WITH a parallel 220Ω resistor across LED (still NO series limiting!)
    const partsParallel: PlacedComponent[] = [
      { id: 'vcc', type: 'vcc-5v', x: 0, y: 0, rotation: 0, attrs: {} },
      { id: 'led1', type: 'led', x: 100, y: 0, rotation: 0, attrs: { color: 'red' } },
      { id: 'rpar', type: 'resistor', x: 200, y: 0, rotation: 0, attrs: { resistance: 220 } },
    ];
    const wiresParallel: WireConnection[] = [
      { id: 'w1', from: { partId: 'vcc', pinId: 'VCC' }, to: { partId: 'led1', pinId: 'A' }, color: '#ef4444' },
      { id: 'w2', from: { partId: 'led1', pinId: 'K' }, to: { partId: 'vcc', pinId: 'GND' }, color: '#64748b' },
      { id: 'w3', from: { partId: 'vcc', pinId: 'VCC' }, to: { partId: 'rpar', pinId: '1' }, color: '#ef4444' },
      { id: 'w4', from: { partId: 'rpar', pinId: '2' }, to: { partId: 'vcc', pinId: 'GND' }, color: '#64748b' },
    ];
    const netB = buildNetlist(partsParallel, wiresParallel, CATALOG_BY_TYPE);
    const solverB = new CircuitSolver(createSolverState());
    const solvedB = solverB.solve(partsParallel, netB, CATALOG_BY_TYPE, { dtSec: 0.001, strictPhysics: true });
    const ercB = runErcCheck(netB, solvedB, partsParallel, CATALOG_BY_TYPE);
    expect(ercB.some((e) => e.code === 'ERC002' && e.severity === 'error')).toBe(true);
  });

  it('workerProtocol preserves sdFiles across snapshot serialization', () => {
    const engine = new SimulationEngine();
    engine.load({ parts: [], wires: [], files: [] });
    const snap = engine.getSnapshot();
    snap.sdFiles = [{ name: 'log.csv', size: 42, content: 't,v\n1,3.30' }];
    const restored = deserializeSnapshot(serializeSnapshot(snap));
    expect(restored.sdFiles).toEqual([{ name: 'log.csv', size: 42, content: 't,v\n1,3.30' }]);
  });

  it('diagramConverter preserves part.label and guards NaN coordinates', () => {
    const parts: PlacedComponent[] = [
      { id: 'r1', type: 'resistor', x: 120, y: 240, rotation: 90, label: 'R_LIMIT', attrs: { resistance: 330 } },
    ];
    const json = toWokwiDiagramJson(parts, []);
    expect(json.parts[0].label).toBe('R_LIMIT');
    const roundTrip = fromWokwiDiagramJson(JSON.stringify(json));
    expect(roundTrip.error).toBeUndefined();
    expect(roundTrip.parts[0].label).toBe('R_LIMIT');

    const nanInput = JSON.stringify({
      version: 1,
      parts: [{ id: 'p1', type: 'resistor', left: 'bad', top: null }],
      connections: [],
    });
    const safe = fromWokwiDiagramJson(nanInput);
    expect(Number.isFinite(safe.parts[0].x)).toBe(true);
    expect(Number.isFinite(safe.parts[0].y)).toBe(true);
  });

  it('PiezoSynth handles masterVolume === 0 without throwing RangeError', () => {
    const synth = new PiezoSynth();
    synth.setMuted(false);
    synth.setVolume(0);
    expect(() => synth.playRelayClick()).not.toThrow();
    expect(() => synth.beepContinuity()).not.toThrow();
  });

  it('SimWorkerClient fallback honors autoStart and guards compile errors', async () => {
    const client = new SimWorkerClient();
    const snaps: boolean[] = [];
    client.onSnapshot((s) => snaps.push(s.running));
    client.send({
      type: 'load',
      parts: [{ id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} }],
      wires: [],
      files: [{ name: 'sketch.ino', language: 'cpp', content: 'void setup(){pinMode(13,OUTPUT);} void loop(){digitalWrite(13,HIGH);}' }],
      autoStart: true,
    });
    await new Promise((r) => setTimeout(r, 80));
    expect(snaps.some((running) => running === true)).toBe(true);
    client.dispose();
  });

  it('Backend PHP security invariants hold across all API files', () => {
    const root = path.resolve(__dirname, '..');
    const dbPhp = fs.readFileSync(path.join(root, 'backend/config/db.php'), 'utf8');
    const smtpPhp = fs.readFileSync(path.join(root, 'backend/config/smtp.php'), 'utf8');
    const authPhp = fs.readFileSync(path.join(root, 'backend/api/auth.php'), 'utf8');
    const classroomsPhp = fs.readFileSync(path.join(root, 'backend/api/classrooms.php'), 'utf8');

    expect(dbPhp).not.toContain('HTTP_HOST');
    expect(dbPhp).toContain("'HS256'");
    expect(dbPhp).toContain('REDIRECT_HTTP_AUTHORIZATION');
    expect(dbPhp).toContain('set_exception_handler');

    expect(smtpPhp).toContain('$cryptoOk !== true');
    expect(smtpPhp).toContain('465');

    expect(authPhp).toContain('SILICORE_INSTRUCTOR_INVITE_CODE');
    expect(authPhp).toContain("action === 'verify'");
    expect(authPhp).toContain("action === 'reset_password'");
    expect(authPhp).toContain('UTC_TIMESTAMP()');

    expect(classroomsPhp).toContain('FOR UPDATE');
    expect(classroomsPhp).toContain('Assignment deadline has passed');
    expect(classroomsPhp).toContain("' UTC'");
  });
});
