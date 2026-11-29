export type ComponentCategory =
  | 'mcu'
  | 'sensor'
  | 'display'
  | 'actuator'
  | 'input'
  | 'comm'
  | 'passive'
  | 'power'
  | 'logic';

export type PinType =
  | 'power'
  | 'gnd'
  | 'gpio'
  | 'analog'
  | 'pwm'
  | 'i2c_sda'
  | 'i2c_scl'
  | 'spi_mosi'
  | 'spi_miso'
  | 'spi_sck'
  | 'spi_cs'
  | 'uart_tx'
  | 'uart_rx'
  | 'onewire'
  | 'passive'
  | 'nc';

export interface PinDefinition {
  id: string;
  name: string;
  label?: string;
  x: number;
  y: number;
  type: PinType;
  maxVoltage?: number;
  maxCurrentMa?: number;
  defaultPull?: 'none' | 'up' | 'down';
  aliases?: string[];
  adcChannel?: number;
  pwmCapable?: boolean;
  i2cBus?: number;
  spiBus?: number;
  uartBus?: number;
}

export interface InteractiveControlDef {
  key: string;
  labelTr: string;
  labelEn: string;
  kind: 'slider' | 'toggle' | 'select' | 'button' | 'color' | 'xy' | 'text';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  defaultValue: number | string | boolean;
  options?: { value: string; label: string }[];
}

export type McuArch =
  | 'avr'
  | 'arm-m0'
  | 'arm-m3'
  | 'arm-m4'
  | 'arm-m7'
  | 'xtensa-lx6'
  | 'xtensa-lx7'
  | 'riscv32'
  | 'pic8'
  | 'mcs51';

export type CodeLanguage = 'cpp' | 'micropython' | 'avr-asm' | 'hex';

export interface McuSpecs {
  arch: McuArch;
  familyLabel: string;
  clockHz: number;
  flashBytes: number;
  sramBytes: number;
  eepromBytes: number;
  ioVoltage: number;
  adcBits: number;
  adcVref: number;
  pwmBits: number;
  maxPinCurrentMa: number;
  maxTotalCurrentMa: number;
  activeCurrentMa: number;
  sleepCurrentUa: number;
  executionEngine: 'avr8js' | 'rp2040js' | 'cpp-vm' | 'micropython-vm';
  supportedLanguages: CodeLanguage[];
  defaultI2c: { sda: string; scl: string };
  defaultSpi: { mosi: string; miso: string; sck: string; cs: string };
  defaultUart: { tx: string; rx: string };
  pinAliases: Record<string, string>;
}

export interface ElectricalSpecs {
  nominalVoltage: number;
  maxVoltage: number;
  typicalCurrentMa: number;
  forwardVoltage?: number;
  resistanceOhm?: number;
  capacitanceF?: number;
  i2cDefaultAddr?: number;
  spiMode?: number;
  baudRate?: number;
}

export interface ComponentSponsorInfo {
  vendor: string;
  partNumber: string;
  datasheetUrl?: string;
  purchaseUrl?: string;
  noteTr?: string;
  noteEn?: string;
}

export interface ComponentDefinition {
  type: string;
  name: string;
  shortName: string;
  category: ComponentCategory;
  descriptionTr: string;
  descriptionEn: string;
  width: number;
  height: number;
  pins: PinDefinition[];
  controls: InteractiveControlDef[];
  defaultAttrs: Record<string, string | number | boolean>;
  mcu?: McuSpecs;
  electrical?: ElectricalSpecs;
  sponsor?: ComponentSponsorInfo;
  tags: string[];
  svgKind: string;
  datasheetSummary?: string;
}
