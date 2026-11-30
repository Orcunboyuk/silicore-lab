import { describe, expect, it } from 'vitest';
import { formatOhms } from '../src/components/instruments/MultimeterOverlay';
import { ldrResistance, thermistorResistance } from '../src/sim/peripherals/SensorDevices';
import { SimulationEngine } from '../src/sim/SimulationEngine';
import type { PlacedComponent, ProjectFile } from '../src/types/simulator';

describe('Wave 10 — DMM Formatting, Sensor Resistance Models & EEPROM', () => {
  it('formats DMM resistance values cleanly across OL, BEEP, Ω, kΩ and MΩ', () => {
    expect(formatOhms(null)).toBe('OL');
    expect(formatOhms(0)).toBe('0.0 Ω (BEEP)');
    expect(formatOhms(220)).toBe('220.0 Ω');
    expect(formatOhms(4700)).toBe('4.70 kΩ');
    expect(formatOhms(2_200_000)).toBe('2.20 MΩ');
  });

  it('models inverse LDR lux and NTC thermistor curves accurately', () => {
    expect(ldrResistance(10)).toBeGreaterThan(ldrResistance(1000));
    expect(thermistorResistance(10)).toBeGreaterThan(thermistorResistance(60));
  });

  it('persists bytes across EEPROM.write, EEPROM.update, and EEPROM.read', () => {
    const parts: PlacedComponent[] = [
      { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rotation: 0, attrs: {} },
    ];
    const files: ProjectFile[] = [
      {
        name: 'sketch.ino',
        language: 'cpp',
        content: `
#include <EEPROM.h>

void setup() {
  Serial.begin(115200);
  EEPROM.write(0, 42);
  EEPROM.update(1, 99);
  EEPROM.update(1, 99);
  Serial.print("EE:");
  Serial.print(EEPROM.read(0));
  Serial.print(",");
  Serial.println(EEPROM.read(1));
}
void loop() {}
`,
      },
    ];
    const engine = new SimulationEngine();
    const diags = engine.load({ parts, wires: [], files });
    expect(diags.filter((d) => d.severity === 'error')).toEqual([]);
    engine.start();
    engine.step(50_000_000);
    const out = engine.getSnapshot().serialLines.map((l) => l.text).join('');
    expect(out).toContain('EE:42,99');
  });
});
