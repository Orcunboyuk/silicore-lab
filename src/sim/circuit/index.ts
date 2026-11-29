/**
 * SILICORE LAB — Circuit physics layer.
 *
 * Public surface of `src/sim/circuit`:
 *   - buildNetlist / NetlistResult          topology + breadboard busbars
 *   - CircuitSolver / solveCircuit          MNA DC + Newton-Raphson solver
 *   - runErcCheck                           electrical rules check
 *   - stepDiscreteLogicAndTimers            555, gates, shift registers,
 *                                           transistors, relays, level shifters
 */

export {
  buildNetlist,
  breadboardGroupKey,
  breadboardPinList,
  isBreadboardType,
  resolvePartPins,
  getPartPins,
  findPin,
  pickPin,
  pinKey,
  splitPinKey,
  getPinNet,
  normalizePinName,
  attrBool,
  attrNumber,
  attrString,
  clamp,
  getCatalogDef,
} from './NetlistBuilder';

export type { NetlistResult, ResolvedPin, ComponentCatalog } from './NetlistBuilder';

export {
  CircuitSolver,
  solveCircuit,
  createSolverState,
} from './CircuitSolver';

export type {
  PinDriveSource,
  SolverPersistentState,
  CircuitSolveResult,
  CircuitSolveOptions,
} from './CircuitSolver';

export { runErcCheck } from './ErcChecker';

export { stepDiscreteLogicAndTimers } from './LogicAndTimerPhysics';
