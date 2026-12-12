/**
 * ErcChecker — Electrical Rules Check.
 *
 * Runs after the MNA solve and reports real electrical problems with bilingual
 * messages (Turkish + English).
 *
 *   ERC001  short circuit (V+ to GND < 1 ohm / > 1.2 A)
 *   ERC002  LED without current limiting resistor / overcurrent
 *   ERC003  voltage domain mismatch (5 V on a 3.3 V pin)
 *   ERC004  floating input pin on an active MCU / logic IC
 *   ERC005  missing common ground between MCU and external supply
 *   ERC006  two outputs driving the same net with opposite levels
 *   ERC007  reversed polarized capacitor / reversed LED
 *   ERC008  component overcurrent, overpower or thermal overload / burnout
 *   ERC009  USB / power rail or MCU current budget exceeded
 */

import type { ComponentDefinition } from '../../types/catalog';
import type { ErcDiagnostic, PlacedComponent } from '../../types/simulator';
import type { CircuitSolveResult } from './CircuitSolver';
import {
  attrBool,
  findPin,
  getCatalogDef,
  getPartPins,
  isBreadboardType,
  pinKey,
  type ComponentCatalog,
  type NetlistResult,
  type ResolvedPin,
} from './NetlistBuilder';

const POWER_TYPE = /^(vcc-|battery|bench-psu|power-supply|vcc$)/i;
const MCU_TYPE = /^(arduino|raspberry-pi|rpi-pico|pico|esp32|esp8266|stm32|teensy|atmega|attiny|pic|mcs51|8051|mcu)/i;
const LOGIC_TYPE = /^(ic-|74hc|74ls|cd40)/i;
const LED_TYPE = /^(led|led-rgb|led-)/i;

interface Ctx {
  netlist: NetlistResult;
  result: CircuitSolveResult;
  parts: PlacedComponent[];
  catalogMap: ComponentCatalog;
  out: ErcDiagnostic[];
  seq: number;
}

function emit(
  ctx: Ctx,
  code: string,
  severity: ErcDiagnostic['severity'],
  messageTr: string,
  messageEn: string,
  partIds: string[],
  netId?: string,
): void {
  ctx.seq += 1;
  const diagnostic: ErcDiagnostic = {
    id: `${code}_${ctx.seq}`,
    severity,
    code,
    messageTr,
    messageEn,
    partIds,
  };
  if (netId) diagnostic.netId = netId;
  ctx.out.push(diagnostic);
}

export function runErcCheck(
  netlist: NetlistResult,
  solveResult: CircuitSolveResult,
  parts: PlacedComponent[],
  catalogMap: ComponentCatalog,
): ErcDiagnostic[] {
  const ctx: Ctx = { netlist, result: solveResult, parts, catalogMap, out: [], seq: 0 };
  const partMap = new Map(parts.map((p) => [p.id, p]));

  checkShorts(ctx);
  checkLeds(ctx, partMap);
  checkVoltageDomains(ctx);
  checkFloatingInputs(ctx);
  checkCommonGround(ctx, partMap);
  checkOutputConflicts(ctx);
  checkPolarity(ctx, partMap);
  checkOvercurrentAndThermal(ctx, partMap);
  checkPowerBudgets(ctx);

  return ctx.out;
}

/* -------------------------------------------------------------------------- */
/* ERC001 — short circuit                                                     */
/* -------------------------------------------------------------------------- */

function checkShorts(ctx: Ctx): void {
  for (const [netId, node] of ctx.result.nodes) {
    if (!node.hasShortCircuit) continue;
    const label = node.name || netId;
    emit(
      ctx,
      'ERC001',
      'error',
      `Kısa devre: "${label}" düğümünde güç ile GND arasında 1 Ω altı yol veya 1200 mA üzeri akım var.`,
      `Short circuit: net "${label}" has a sub-1 Ω path from supply to GND or more than 1200 mA.`,
      node.pins.map((p) => p.partId),
      netId,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* ERC002 — LED current limiting                                             */
/* -------------------------------------------------------------------------- */

function checkLeds(ctx: Ctx, partMap: Map<string, PlacedComponent>): void {
  for (const part of ctx.parts) {
    if (!LED_TYPE.test(part.type)) continue;
    const branch = ctx.result.branches.get(part.id);
    if (!branch) continue;

    const over = branch.currentMa > 30;
    if (!over && !branch.burnedOut) continue;

    const pins = getPartPins(part, ctx.netlist, ctx.catalogMap);
    const anode = findPin(pins, 'a', 'anode', '+') ?? pins[0];
    const cathode = findPin(pins, 'k', 'cathode', '-') ?? pins[1];
    const anodeNet = anode ? ctx.netlist.pinToNet.get(pinKey(part.id, anode.id)) : undefined;
    const cathodeNet = cathode ? ctx.netlist.pinToNet.get(pinKey(part.id, cathode.id)) : undefined;
    const seriesR = hasSeriesResistor(ctx, anodeNet, cathodeNet);

    const ma = branch.currentMa.toFixed(1);
    if (!seriesR) {
      emit(
        ctx,
        'ERC002',
        'error',
        `LED "${part.label ?? part.id}" seri akım sınırlama direnci olmadan bağlı (${ma} mA). LED yanabilir.`,
        `LED "${part.label ?? part.id}" is connected without a series current-limiting resistor (${ma} mA). The LED may burn out.`,
        [part.id],
        anodeNet,
      );
    } else {
      emit(
        ctx,
        'ERC002',
        'warning',
        `LED "${part.label ?? part.id}" aşırı akım çekiyor (${ma} mA). Direnç değerini artırın.`,
        `LED "${part.label ?? part.id}" is drawing too much current (${ma} mA). Increase the resistor value.`,
        [part.id],
        anodeNet,
      );
    }
    void partMap;
  }
}

/** Is there a current-limiting resistor in series on either the anode or cathode side of the LED? */
function hasSeriesResistor(ctx: Ctx, anodeNet?: string, cathodeNet?: string): boolean {
  if (!anodeNet || !cathodeNet) return false;
  const isIntermediateTerminal = (netId: string): boolean => {
    const node = ctx.result.nodes.get(netId);
    if (!node) return false;
    if (node.name === 'GND' || /^GND_\d+$/i.test(node.name) || node.drivenBy.length > 0) return false;
    return true;
  };
  const anodeIsSeriesCandidate = isIntermediateTerminal(anodeNet);
  const cathodeIsSeriesCandidate = isIntermediateTerminal(cathodeNet);
  if (!anodeIsSeriesCandidate && !cathodeIsSeriesCandidate) return false;

  for (const [partId, part] of ctx.netlist.parts) {
    if (!/^resistor/.test(part.type) && part.type !== 'potentiometer' && part.type !== 'slide-pot') continue;
    const pins = getPartPins(part, ctx.netlist, ctx.catalogMap);
    for (let i = 0; i < pins.length; i++) {
      for (let j = i + 1; j < pins.length; j++) {
        const a = ctx.netlist.pinToNet.get(pinKey(partId, pins[i].id));
        const b = ctx.netlist.pinToNet.get(pinKey(partId, pins[j].id));
        if (!a || !b || a === b) continue;
        // A resistor directly spanning anodeNet <-> cathodeNet is in PARALLEL, not series.
        if ((a === anodeNet && b === cathodeNet) || (a === cathodeNet && b === anodeNet)) continue;
        if (anodeIsSeriesCandidate && (a === anodeNet || b === anodeNet)) {
          const other = a === anodeNet ? b : a;
          if ((ctx.netlist.nets.get(other)?.length ?? 0) >= 2) return true;
        }
        if (cathodeIsSeriesCandidate && (a === cathodeNet || b === cathodeNet)) {
          const other = a === cathodeNet ? b : a;
          if ((ctx.netlist.nets.get(other)?.length ?? 0) >= 2) return true;
        }
      }
    }
  }
  return false;
}

/* -------------------------------------------------------------------------- */
/* ERC003 — voltage domain mismatch                                          */
/* -------------------------------------------------------------------------- */

function checkVoltageDomains(ctx: Ctx): void {
  for (const part of ctx.parts) {
    if (isBreadboardType(part.type)) continue;
    const def = getCatalogDef(ctx.catalogMap, part.type);
    const pins = getPartPins(part, ctx.netlist, ctx.catalogMap);
    const mcuLimit = def?.mcu ? def.mcu.ioVoltage * 1.1 : undefined;
    const partMaxV = def?.electrical?.maxVoltage;

    for (const pin of pins) {
      if (pin.type === 'gnd') continue;
      const netId = ctx.netlist.pinToNet.get(pinKey(part.id, pin.id));
      const node = netId ? ctx.result.nodes.get(netId) : undefined;
      if (node?.isFloating) continue;
      const voltage = ctx.result.pinVoltages.get(pinKey(part.id, pin.id));
      if (voltage === undefined) continue;
      const limit =
        pin.maxVoltage ??
        (pin.type === 'power' && /^(vin|vsys|raw)$/i.test(pin.id)
          ? 12
          : pin.type === 'power' && /^(5v|vbus)$/i.test(pin.id)
            ? 5.5
            : pin.type === 'power' && /^3v3$/i.test(pin.id)
              ? 3.6
              : mcuLimit ?? partMaxV);
      if (limit === undefined) continue;
      if (voltage <= limit + 0.2) continue;
      emit(
        ctx,
        'ERC003',
        'error',
        `${part.label ?? part.id} / ${pin.id}: ${voltage.toFixed(2)} V uygulanmış, izin verilen maksimum ${limit.toFixed(2)} V. Gerilim seviyesi uyumsuz.`,
        `${part.label ?? part.id} / ${pin.id}: ${voltage.toFixed(2)} V applied but the maximum rating is ${limit.toFixed(2)} V. Voltage domain mismatch.`,
        [part.id],
        netId,
      );
    }
  }
}

/* -------------------------------------------------------------------------- */
/* ERC004 — floating inputs                                                  */
/* -------------------------------------------------------------------------- */

const PASSIVE_SWITCH_TYPE = /^(pushbutton|slide-switch|dip-switch|reed-switch|toggle-switch)/i;
const ACTIVE_PERIPHERAL_CAT = new Set(['sensor', 'display', 'actuator', 'comm', 'input']);

function checkFloatingInputs(ctx: Ctx): void {
  const partMap = new Map(ctx.parts.map((p) => [p.id, p]));
  for (const part of ctx.parts) {
    if (!MCU_TYPE.test(part.type) && !LOGIC_TYPE.test(part.type)) continue;
    const pins = getPartPins(part, ctx.netlist, ctx.catalogMap);
    for (const pin of pins) {
      if (pin.type !== 'gpio' && pin.type !== 'analog') continue;
      if (/^(vcc|gnd|reset)$/i.test(pin.id)) continue;
      const netId = ctx.netlist.pinToNet.get(pinKey(part.id, pin.id));
      if (!netId) continue;
      const node = ctx.result.nodes.get(netId);
      if (!node || !node.isFloating) continue;
      if (MCU_TYPE.test(part.type) && node.pins.length <= 1) continue;
      const drivenByModule = node.pins.some((ep) => {
        if (ep.partId === part.id) return false;
        const other = partMap.get(ep.partId);
        if (!other || PASSIVE_SWITCH_TYPE.test(other.type)) return false;
        const def = getCatalogDef(ctx.catalogMap, other.type);
        return def ? ACTIVE_PERIPHERAL_CAT.has(def.category) : false;
      });
      if (drivenByModule) continue;
      emit(
        ctx,
        'ERC004',
        'warning',
        `${part.label ?? part.id} / ${pin.id} girişi boşta (floating). Gürültüye açık, pull-up/pull-down veya sürücü bağlayın.`,
        `${part.label ?? part.id} / ${pin.id} input is floating. It is noise sensitive; add a pull-up/pull-down or a driver.`,
        [part.id],
        netId,
      );
    }
  }
}

/* -------------------------------------------------------------------------- */
/* ERC005 — common ground                                                    */
/* -------------------------------------------------------------------------- */

function checkCommonGround(ctx: Ctx, partMap: Map<string, PlacedComponent>): void {
  const mcuGndNets = new Set<string>();
  const mcuParts: PlacedComponent[] = [];

  for (const part of ctx.parts) {
    if (!MCU_TYPE.test(part.type)) continue;
    mcuParts.push(part);
    const pins = getPartPins(part, ctx.netlist, ctx.catalogMap);
    for (const pin of pins) {
      if (pin.type !== 'gnd' && !/gnd|vss/i.test(pin.id)) continue;
      const netId = ctx.netlist.pinToNet.get(pinKey(part.id, pin.id));
      if (netId) mcuGndNets.add(netId);
    }
  }
  if (mcuParts.length === 0) return;

  for (const part of ctx.parts) {
    if (/^fuse/i.test(part.type)) continue;
    const def = getCatalogDef(ctx.catalogMap, part.type);
    const isPower = POWER_TYPE.test(part.type) || def?.category === 'power';
    if (!isPower) continue;
    if (mcuParts.some((m) => m.id === part.id)) continue;

    const pins = getPartPins(part, ctx.netlist, ctx.catalogMap);
    const minus = findPin(pins, '-', 'gnd', 'v-', 'vss', 'negative', 'neg', 'in-', 'b-', 'out-');
    if (!minus) continue;
    const gndNet = ctx.netlist.pinToNet.get(pinKey(part.id, minus.id));
    if (!gndNet) continue;

    if (mcuGndNets.has(gndNet)) continue;

    // Any MCU ground pin on the same net as the supply return?
    const node = ctx.result.nodes.get(gndNet);
    const shared = node?.pins.some(
      (ep) => mcuGndNets.has(ctx.netlist.pinToNet.get(pinKey(ep.partId, ep.pinId)) ?? ''),
    );
    if (shared) continue;

    emit(
      ctx,
      'ERC005',
      'error',
      `"${part.label ?? part.id}" güç kaynağının GND hattı ile MCU GND hattı ortak değil. Ortak toprak bağlantısı kurun.`,
      `The GND of "${part.label ?? part.id}" is not shared with the MCU ground. Connect a common ground.`,
      [part.id, ...mcuParts.map((m) => m.id)],
      gndNet,
    );
  }

  // Multi-MCU single-ended signal common ground check:
  // If two MCUs share a direct signal net (UART/I2C/SPI/GPIO), their GND nets must be tied together.
  if (mcuParts.length >= 2) {
    const mcuGndByPart = new Map<string, Set<string>>();
    const mcuSignalNetsByPart = new Map<string, Set<string>>();
    for (const mcu of mcuParts) {
      const gnds = new Set<string>();
      const sigs = new Set<string>();
      const pins = getPartPins(mcu, ctx.netlist, ctx.catalogMap);
      for (const pin of pins) {
        const netId = ctx.netlist.pinToNet.get(pinKey(mcu.id, pin.id));
        if (!netId) continue;
        if (pin.type === 'gnd' || /gnd|vss/i.test(pin.id)) {
          gnds.add(netId);
        } else if (pin.type !== 'power') {
          sigs.add(netId);
        }
      }
      mcuGndByPart.set(mcu.id, gnds);
      mcuSignalNetsByPart.set(mcu.id, sigs);
    }

    for (let i = 0; i < mcuParts.length; i += 1) {
      for (let j = i + 1; j < mcuParts.length; j += 1) {
        const a = mcuParts[i]!;
        const b = mcuParts[j]!;
        const sigA = mcuSignalNetsByPart.get(a.id);
        const sigB = mcuSignalNetsByPart.get(b.id);
        if (!sigA || !sigB) continue;
        let sharedSignalNet: string | undefined;
        for (const netId of sigA) {
          if (sigB.has(netId)) {
            sharedSignalNet = netId;
            break;
          }
        }
        if (!sharedSignalNet) continue;

        const gndA = mcuGndByPart.get(a.id);
        const gndB = mcuGndByPart.get(b.id);
        let sharedGnd = false;
        if (gndA && gndB) {
          for (const g of gndA) {
            if (gndB.has(g)) {
              sharedGnd = true;
              break;
            }
          }
        }
        if (!sharedGnd) {
          emit(
            ctx,
            'ERC005',
            'error',
            `"${a.label ?? a.id}" ve "${b.label ?? b.id}" sinyal hattı paylaşıyor ancak ortak GND bağlantısı yok. Tek uçlu iletişim (UART/I2C/SPI/GPIO) için GND pinlerini birleştirin.`,
            `"${a.label ?? a.id}" and "${b.label ?? b.id}" share a signal line without a common GND. Tie their GND pins together for single-ended communication.`,
            [a.id, b.id],
            sharedSignalNet,
          );
        }
      }
    }
  }
  void partMap;
}

/* -------------------------------------------------------------------------- */
/* ERC006 — output conflict                                                  */
/* -------------------------------------------------------------------------- */

function checkOutputConflicts(ctx: Ctx): void {
  for (const [netId, node] of ctx.result.nodes) {
    if (!node.hasVoltageConflict) continue;
    const drivers = node.drivenBy.length > 0 ? node.drivenBy : node.pins.map((p) => `${p.partId}:${p.pinId}`);
    emit(
      ctx,
      'ERC006',
      'error',
      `"${node.name}" hattında çakışan çıkışlar var: ${drivers.join(', ')}. İki sürücü farklı seviyeye çekiyor.`,
      `Conflicting outputs on net "${node.name}": ${drivers.join(', ')}. Two drivers force different levels.`,
      node.pins.map((p) => p.partId),
      netId,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* ERC007 — polarity                                                         */
/* -------------------------------------------------------------------------- */

function checkPolarity(ctx: Ctx, partMap: Map<string, PlacedComponent>): void {
  for (const part of ctx.parts) {
    const pins = getPartPins(part, ctx.netlist, ctx.catalogMap);

    if (part.type === 'capacitor-electrolytic') {
      const plus = findPin(pins, '+', '1', 'anode') ?? pins[0];
      const minus = findPin(pins, '-', '2', 'cathode') ?? pins[1];
      if (!plus || !minus) continue;
      const vPlus = ctx.result.pinVoltages.get(pinKey(part.id, plus.id)) ?? 0;
      const vMinus = ctx.result.pinVoltages.get(pinKey(part.id, minus.id)) ?? 0;
      if (vPlus - vMinus < -0.3) {
        const netId = ctx.netlist.pinToNet.get(pinKey(part.id, plus.id));
        emit(
          ctx,
          'ERC007',
          'error',
          `Polarize elektrolitik kapasitör "${part.label ?? part.id}" ters bağlı (${(vPlus - vMinus).toFixed(2)} V). Patlayabilir.`,
          `Polarized electrolytic capacitor "${part.label ?? part.id}" is reversed (${(vPlus - vMinus).toFixed(2)} V). It may explode.`,
          [part.id],
          netId,
        );
      }
      continue;
    }

    if (part.type === 'led' || part.type === 'led-rgb' || part.type === 'led-bargraph') {
      if (attrBool(part.attrs, 'reverse', false)) {
        const netId = ctx.netlist.pinToNet.get(pinKey(part.id, pins[0]?.id ?? 'A'));
        emit(
          ctx,
          'ERC007',
          'warning',
          `LED "${part.label ?? part.id}" ters bağlanmış işaretli.`,
          `LED "${part.label ?? part.id}" is marked as reversed.`,
          [part.id],
          netId,
        );
        continue;
      }
      const pairs: Array<[ResolvedPin, ResolvedPin]> = [];
      if (part.type === 'led') {
        const anode = findPin(pins, 'a', 'anode', '+') ?? pins[0];
        const cathode = findPin(pins, 'k', 'cathode', '-') ?? pins[1];
        if (anode && cathode) pairs.push([anode, cathode]);
      } else if (part.type === 'led-rgb') {
        const commonAnode = attrBool(part.attrs, 'commonAnode', false);
        const common = findPin(pins, 'k', 'cathode', 'common', 'com', '-') ?? pins[pins.length - 1];
        for (const ch of ['r', 'g', 'b']) {
          const p = findPin(pins, ch);
          if (p && common) pairs.push(commonAnode ? [common, p] : [p, common]);
        }
      } else {
        const common = findPin(pins, 'k', 'cathode', 'common', 'com', '-') ?? pins[pins.length - 1];
        for (let i = 1; i <= 10; i++) {
          const p = findPin(pins, `a${i}`, String(i));
          if (p && common) pairs.push([p, common]);
        }
      }
      for (const [anode, cathode] of pairs) {
        const aNet = ctx.netlist.pinToNet.get(pinKey(part.id, anode.id));
        const kNet = ctx.netlist.pinToNet.get(pinKey(part.id, cathode.id));
        if ((aNet && ctx.result.nodes.get(aNet)?.isFloating) || (kNet && ctx.result.nodes.get(kNet)?.isFloating)) continue;
        const vA = ctx.result.pinVoltages.get(pinKey(part.id, anode.id)) ?? 0;
        const vK = ctx.result.pinVoltages.get(pinKey(part.id, cathode.id)) ?? 0;
        if (vA - vK < -4.5) {
          emit(
            ctx,
            'ERC007',
            'warning',
            `LED "${part.label ?? part.id}" üzerinde ${(vA - vK).toFixed(1)} V ters gerilim var; LED ters bağlı olabilir.`,
            `LED "${part.label ?? part.id}" sees ${(vA - vK).toFixed(1)} V reverse voltage; it may be connected backwards.`,
            [part.id],
            aNet,
          );
          break;
        }
      }
    }
  }
  void partMap;
}

/* -------------------------------------------------------------------------- */
/* ERC008 — component overcurrent, overpower & thermal burnout                */
/* -------------------------------------------------------------------------- */

function checkOvercurrentAndThermal(ctx: Ctx, partMap: Map<string, PlacedComponent>): void {
  const alreadyFlaggedLed = new Set(
    ctx.out.filter((d) => d.code === 'ERC002').flatMap((d) => d.partIds),
  );

  for (const [partId, branch] of ctx.result.branches) {
    const part = partMap.get(partId);
    if (!part) continue;
    if (alreadyFlaggedLed.has(partId) && !branch.burnedOut) continue;

    const label = part.label ?? part.id;
    const isResistor = /^resistor/.test(part.type);
    const maxResistorMw = isResistor ? Number(part.attrs?.powerRatingW ?? 0.25) * 1000 : undefined;

    if (branch.burnedOut) {
      emit(
        ctx,
        'ERC008',
        'error',
        `"${label}" termal aşırı yükten yandı (${branch.currentMa.toFixed(1)} mA, ${branch.powerMw.toFixed(0)} mW, ${branch.tempC.toFixed(0)}°C). Seri direnç ekleyin veya daha yüksek güçlü eleman seçin.`,
        `"${label}" burned out from thermal overload (${branch.currentMa.toFixed(1)} mA, ${branch.powerMw.toFixed(0)} mW, ${branch.tempC.toFixed(0)}°C). Add current limiting or a higher-rated part.`,
        [partId],
      );
      continue;
    }

    const overPower = maxResistorMw !== undefined && maxResistorMw > 0 && branch.powerMw > maxResistorMw * 1.15;
    const overTemp = branch.tempC >= 85;

    if (branch.stressed || overPower || overTemp) {
      const severity: ErcDiagnostic['severity'] =
        branch.tempC >= 115 || (maxResistorMw !== undefined && branch.powerMw > maxResistorMw * 1.8)
          ? 'error'
          : 'warning';
      const limitNote = overPower && maxResistorMw ? ` (limit ${maxResistorMw.toFixed(0)} mW)` : '';
      emit(
        ctx,
        'ERC008',
        severity,
        `"${label}" aşırı akım / ısınma uyarısı: ${branch.currentMa.toFixed(1)} mA, ${branch.powerMw.toFixed(0)} mW, ${branch.tempC.toFixed(0)}°C${limitNote}.`,
        `"${label}" overcurrent / thermal warning: ${branch.currentMa.toFixed(1)} mA, ${branch.powerMw.toFixed(0)} mW, ${branch.tempC.toFixed(0)}°C${limitNote}.`,
        [partId],
      );
    }
  }
}

/* -------------------------------------------------------------------------- */
/* ERC009 — USB / power rail & MCU total current budget                       */
/* -------------------------------------------------------------------------- */

function checkPowerBudgets(ctx: Ctx): void {
  const hasExternalPsu = ctx.parts.some((p) => {
    if (!/^(bench-psu|power-supply|battery-9v|battery-12v|battery-lipo)/i.test(p.type)) return false;
    const pins = getPartPins(p, ctx.netlist, ctx.catalogMap);
    const wiredCount = pins.filter((pin) => {
      const netId = ctx.netlist.pinToNet.get(pinKey(p.id, pin.id));
      const netPins = netId ? ctx.netlist.nets.get(netId) : undefined;
      return (netPins?.length ?? 0) > 1;
    }).length;
    return wiredCount >= 2;
  });
  const mcuParts = ctx.parts.filter((p) => MCU_TYPE.test(p.type) && p.attrs?.powered !== false);

  // USB 5V rail budget check (500 mA per powered USB MCU board when powered solely via USB)
  const usbBudgetMa = Math.max(500, mcuParts.length * 500);
  if (mcuParts.length > 0 && !hasExternalPsu && ctx.result.totalCurrentMa > usbBudgetMa) {
    emit(
      ctx,
      'ERC009',
      ctx.result.totalCurrentMa > usbBudgetMa * 1.5 ? 'error' : 'warning',
      `USB 5V güç hattı limiti (${usbBudgetMa} mA) aşıldı: toplam ${ctx.result.totalCurrentMa.toFixed(1)} mA çekiliyor. Motor/röle/yüksek akımlı yükler için harici güç kaynağı kullanın.`,
      `USB 5V rail budget (${usbBudgetMa} mA) exceeded: total draw is ${ctx.result.totalCurrentMa.toFixed(1)} mA. Use an external power supply for motors, relays, or high-current loads.`,
      mcuParts.map((m) => m.id),
    );
  }

  // Per-MCU GPIO pin overcurrent & total VCC/GND package current budget
  for (const mcu of mcuParts) {
    const def = getCatalogDef(ctx.catalogMap, mcu.type);
    const maxPinMa = def?.mcu?.maxPinCurrentMa ?? 40;

    if (ctx.result.mcuPinCurrentsMa) {
      const prefix = `${mcu.id}:`;
      for (const [key, pinMa] of ctx.result.mcuPinCurrentsMa) {
        if (!key.startsWith(prefix)) continue;
        if (pinMa <= maxPinMa) continue;
        const pinId = key.slice(prefix.length);
        const netId = ctx.netlist.pinToNet.get(key);
        emit(
          ctx,
          'ERC008',
          pinMa > maxPinMa * 1.2 ? 'error' : 'warning',
          `MCU "${mcu.label ?? mcu.id}" / ${pinId} pini aşırı akım çekiyor (${pinMa.toFixed(1)} mA > limit ${maxPinMa} mA). Akım sınırlama direnci veya transistör/MOSFET sürücü ekleyin.`,
          `MCU "${mcu.label ?? mcu.id}" / ${pinId} pin overcurrent (${pinMa.toFixed(1)} mA > limit ${maxPinMa} mA). Add a current-limiting resistor or transistor/MOSFET driver.`,
          [mcu.id],
          netId,
        );
      }
    }

    const branch = ctx.result.branches.get(mcu.id);
    const pkgMa = ctx.result.mcuPackageCurrentsMa?.get(mcu.id) ?? branch?.currentMa ?? 0;
    if (pkgMa <= 0) continue;
    const maxMcuMa = Math.max(
      def?.mcu?.maxTotalCurrentMa ?? 200,
      (def?.mcu?.activeCurrentMa ?? 0) * 1.25,
    );
    if (pkgMa > maxMcuMa * 1.05) {
      emit(
        ctx,
        'ERC009',
        'error',
        `MCU "${mcu.label ?? mcu.id}" paket akım limiti (${maxMcuMa.toFixed(0)} mA) aşıldı: ${pkgMa.toFixed(1)} mA. Yükleri transistör/MOSFET veya sürücü üzerinden sürün.`,
        `MCU "${mcu.label ?? mcu.id}" package current limit (${maxMcuMa.toFixed(0)} mA) exceeded: ${pkgMa.toFixed(1)} mA. Drive heavy loads through a transistor, MOSFET, or driver IC.`,
        [mcu.id],
      );
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Re-export for convenience                                                  */
/* -------------------------------------------------------------------------- */

export type { ResolvedPin };
