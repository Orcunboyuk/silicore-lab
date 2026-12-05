import type { ComponentRuntimeVisual } from '../../types/simulator';

/* ============================================================================
 * SILICORE LAB — Display & indicator device engines
 *
 * Pure pixel / character buffer engines.  The bus routers feed them bytes and
 * the canvas layer renders the `ComponentRuntimeVisual.pixels` RGBA buffer.
 * Everything is deterministic and runs without a DOM.
 * ==========================================================================*/

/* ----------------------------------------------------------------------------
 * Built-in 5x7 bitmap font (row-major, 5 bits per row, bit4 = leftmost).
 * Lower-case letters reuse the upper-case glyphs — real crisp pixels, compact.
 * --------------------------------------------------------------------------*/

export const FONT_5X7: Readonly<Record<string, readonly number[]>> = {
  ' ': [0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b00000],
  '!': [0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00000, 0b00100],
  '"': [0b01010, 0b01010, 0b00000, 0b00000, 0b00000, 0b00000, 0b00000],
  '#': [0b01010, 0b01010, 0b11111, 0b01010, 0b11111, 0b01010, 0b01010],
  '$': [0b00100, 0b01111, 0b10100, 0b01110, 0b00101, 0b11110, 0b00100],
  '%': [0b11001, 0b11010, 0b00010, 0b00100, 0b01000, 0b01011, 0b10011],
  '&': [0b01100, 0b10010, 0b10100, 0b01000, 0b10101, 0b10010, 0b01101],
  "'": [0b00100, 0b00100, 0b00000, 0b00000, 0b00000, 0b00000, 0b00000],
  '(': [0b00010, 0b00100, 0b01000, 0b01000, 0b01000, 0b00100, 0b00010],
  ')': [0b01000, 0b00100, 0b00010, 0b00010, 0b00010, 0b00100, 0b01000],
  '*': [0b00000, 0b10101, 0b01110, 0b11111, 0b01110, 0b10101, 0b00000],
  '+': [0b00000, 0b00100, 0b00100, 0b11111, 0b00100, 0b00100, 0b00000],
  ',': [0b00000, 0b00000, 0b00000, 0b00000, 0b00110, 0b00110, 0b01100],
  '-': [0b00000, 0b00000, 0b00000, 0b11111, 0b00000, 0b00000, 0b00000],
  '.': [0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b00110, 0b00110],
  '/': [0b00001, 0b00010, 0b00010, 0b00100, 0b01000, 0b01000, 0b10000],
  '0': [0b01110, 0b10001, 0b10011, 0b10101, 0b11001, 0b10001, 0b01110],
  '1': [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  '2': [0b01110, 0b10001, 0b00001, 0b00010, 0b00100, 0b01000, 0b11111],
  '3': [0b11111, 0b00010, 0b00100, 0b00010, 0b00001, 0b10001, 0b01110],
  '4': [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
  '5': [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110],
  '6': [0b00110, 0b01000, 0b10000, 0b11110, 0b10001, 0b10001, 0b01110],
  '7': [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
  '8': [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
  '9': [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00010, 0b01100],
  ':': [0b00000, 0b00110, 0b00110, 0b00000, 0b00110, 0b00110, 0b00000],
  ';': [0b00000, 0b00110, 0b00110, 0b00000, 0b00110, 0b00110, 0b01100],
  '<': [0b00010, 0b00100, 0b01000, 0b10000, 0b01000, 0b00100, 0b00010],
  '=': [0b00000, 0b00000, 0b11111, 0b00000, 0b11111, 0b00000, 0b00000],
  '>': [0b01000, 0b00100, 0b00010, 0b00001, 0b00010, 0b00100, 0b01000],
  '?': [0b01110, 0b10001, 0b00001, 0b00010, 0b00100, 0b00000, 0b00100],
  '@': [0b01110, 0b10001, 0b10111, 0b10101, 0b10111, 0b10000, 0b01110],
  'A': [0b01110, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  'B': [0b11110, 0b10001, 0b10001, 0b11110, 0b10001, 0b10001, 0b11110],
  'C': [0b01110, 0b10001, 0b10000, 0b10000, 0b10000, 0b10001, 0b01110],
  'D': [0b11100, 0b10010, 0b10001, 0b10001, 0b10001, 0b10010, 0b11100],
  'E': [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b11111],
  'F': [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b10000],
  'G': [0b01110, 0b10001, 0b10000, 0b10111, 0b10001, 0b10001, 0b01111],
  'H': [0b10001, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  'I': [0b01110, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  'J': [0b00111, 0b00010, 0b00010, 0b00010, 0b00010, 0b10010, 0b01100],
  'K': [0b10001, 0b10010, 0b10100, 0b11000, 0b10100, 0b10010, 0b10001],
  'L': [0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b11111],
  'M': [0b10001, 0b11011, 0b10101, 0b10101, 0b10001, 0b10001, 0b10001],
  'N': [0b10001, 0b11001, 0b10101, 0b10011, 0b10001, 0b10001, 0b10001],
  'O': [0b01110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  'P': [0b11110, 0b10001, 0b10001, 0b11110, 0b10000, 0b10000, 0b10000],
  'Q': [0b01110, 0b10001, 0b10001, 0b10001, 0b10101, 0b10010, 0b01101],
  'R': [0b11110, 0b10001, 0b10001, 0b11110, 0b10100, 0b10010, 0b10001],
  'S': [0b01111, 0b10000, 0b10000, 0b01110, 0b00001, 0b00001, 0b11110],
  'T': [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
  'U': [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  'V': [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01010, 0b00100],
  'W': [0b10001, 0b10001, 0b10001, 0b10101, 0b10101, 0b11011, 0b10001],
  'X': [0b10001, 0b10001, 0b01010, 0b00100, 0b01010, 0b10001, 0b10001],
  'Y': [0b10001, 0b10001, 0b01010, 0b00100, 0b00100, 0b00100, 0b00100],
  'Z': [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b10000, 0b11111],
  '[': [0b01110, 0b01000, 0b01000, 0b01000, 0b01000, 0b01000, 0b01110],
  '\\': [0b10000, 0b01000, 0b01000, 0b00100, 0b00010, 0b00010, 0b00001],
  ']': [0b01110, 0b00010, 0b00010, 0b00010, 0b00010, 0b00010, 0b01110],
  '^': [0b00100, 0b01010, 0b10001, 0b00000, 0b00000, 0b00000, 0b00000],
  '_': [0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b11111],
  '`': [0b01000, 0b00100, 0b00000, 0b00000, 0b00000, 0b00000, 0b00000],
  '{': [0b00010, 0b00100, 0b00100, 0b01000, 0b00100, 0b00100, 0b00010],
  '|': [0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
  '}': [0b01000, 0b00100, 0b00100, 0b00010, 0b00100, 0b00100, 0b01000],
  '~': [0b00000, 0b00000, 0b01000, 0b10101, 0b00010, 0b00000, 0b00000],
};

export const FONT_GLYPH_WIDTH = 5;
export const FONT_GLYPH_HEIGHT = 7;
export const FONT_ADVANCE = 6;

export function glyphFor(ch: string): readonly number[] {
  const key = ch.length === 0 ? ' ' : ch.toUpperCase();
  return FONT_5X7[key] ?? FONT_5X7['?'];
}

export interface PixelSink {
  (x: number, y: number, on: boolean): void;
}

/**
 * Blit text with the built-in 5x7 font.
 * Returns the horizontal advance in pixels.
 */
export function drawText5x7(
  text: string,
  x: number,
  y: number,
  sink: PixelSink,
  scale = 1,
  spacing = 1,
): number {
  let cursor = x;
  for (const ch of text) {
    if (ch === '\n') {
      cursor = x;
      y += (FONT_GLYPH_HEIGHT + spacing) * scale;
      continue;
    }
    const glyph = glyphFor(ch);
    for (let row = 0; row < FONT_GLYPH_HEIGHT; row += 1) {
      const bits = glyph[row];
      for (let col = 0; col < FONT_GLYPH_WIDTH; col += 1) {
        const on = (bits & (1 << (FONT_GLYPH_WIDTH - 1 - col))) !== 0;
        if (!on) continue;
        for (let sy = 0; sy < scale; sy += 1) {
          for (let sx = 0; sx < scale; sx += 1) {
            sink(cursor + col * scale + sx, y + row * scale + sy, true);
          }
        }
      }
    }
    cursor += (FONT_GLYPH_WIDTH + spacing) * scale;
  }
  return cursor - x;
}

export function textWidth5x7(text: string, scale = 1, spacing = 1): number {
  return text.length * (FONT_GLYPH_WIDTH + spacing) * scale;
}

/* ----------------------------------------------------------------------------
 * SSD1306 128x64 monochrome OLED
 * --------------------------------------------------------------------------*/

export class Ssd1306Display {
  readonly width: number;
  readonly height: number;
  readonly pages: number;
  readonly gddram: Uint8Array;

  private col = 0;
  private page = 0;
  private colStart = 0;
  private colEnd = 127;
  private pageStart = 0;
  private pageEnd = 7;
  private addrMode: 0 | 1 | 2 = 2; // 0 horizontal, 1 vertical, 2 page
  displayOn = true;
  invert = false;
  contrast = 0x7f;

  private multiCmd = -1;
  private multiRemaining = 0;
  private argBuf: number[] = [];

  constructor(width = 128, height = 64) {
    this.width = width;
    this.height = height;
    this.pages = Math.max(1, Math.floor(height / 8));
    this.gddram = new Uint8Array(width * this.pages);
    this.colEnd = width - 1;
    this.pageEnd = this.pages - 1;
  }

  reset(): void {
    this.gddram.fill(0);
    this.col = 0;
    this.page = 0;
    this.colStart = 0;
    this.colEnd = this.width - 1;
    this.pageStart = 0;
    this.pageEnd = this.pages - 1;
    this.addrMode = 2;
    this.displayOn = true;
    this.invert = false;
    this.multiCmd = -1;
    this.multiRemaining = 0;
    this.argBuf = [];
  }

  clear(): void {
    this.gddram.fill(0);
  }

  command(byte: number): void {
    const b = byte & 0xff;
    if (this.multiRemaining > 0) {
      this.argBuf.push(b);
      this.multiRemaining -= 1;
      if (this.multiRemaining === 0) {
        this.applyMulti(this.multiCmd, this.argBuf);
        this.multiCmd = -1;
        this.argBuf = [];
      }
      return;
    }

    if (b >= 0x00 && b <= 0x0f) {
      this.col = (this.col & 0xf0) | b;
    } else if (b >= 0x10 && b <= 0x1f) {
      this.col = (this.col & 0x0f) | ((b & 0x0f) << 4);
    } else if (b >= 0x40 && b <= 0x7f) {
      // display start line
    } else if (b >= 0xb0 && b <= 0xb7) {
      this.page = b & 0x07;
    } else {
      switch (b) {
        case 0x20:
          this.beginMulti(b, 1);
          break;
        case 0x21:
          this.beginMulti(b, 2);
          break;
        case 0x22:
          this.beginMulti(b, 2);
          break;
        case 0x81:
          this.beginMulti(b, 1);
          break;
        case 0x8d:
        case 0xa8:
        case 0xd3:
        case 0xd5:
        case 0xd9:
        case 0xda:
        case 0xdb:
          this.beginMulti(b, 1);
          break;
        case 0xa4:
          this.displayOn = true;
          break;
        case 0xa5:
          this.displayOn = false;
          break;
        case 0xa6:
          this.invert = false;
          break;
        case 0xa7:
          this.invert = true;
          break;
        case 0xae:
          this.displayOn = false;
          break;
        case 0xaf:
          this.displayOn = true;
          break;
        default:
          break;
      }
    }
  }

  private beginMulti(cmd: number, count: number): void {
    this.multiCmd = cmd;
    this.multiRemaining = count;
    this.argBuf = [];
  }

  private applyMulti(cmd: number, args: number[]): void {
    switch (cmd) {
      case 0x20:
        this.addrMode = (args[0] & 0x03) as 0 | 1 | 2;
        break;
      case 0x21:
        this.colStart = Math.min(args[0], this.width - 1);
        this.colEnd = Math.min(args[1], this.width - 1);
        this.col = this.colStart;
        break;
      case 0x22:
        this.pageStart = Math.min(args[0], this.pages - 1);
        this.pageEnd = Math.min(args[1], this.pages - 1);
        this.page = this.pageStart;
        break;
      case 0x81:
        this.contrast = args[0] & 0xff;
        break;
      default:
        break;
    }
  }

  data(byte: number): void {
    const b = byte & 0xff;
    if (this.page >= this.pages || this.col >= this.width) return;
    this.gddram[this.page * this.width + this.col] = b;

    if (this.addrMode === 2) {
      // page addressing: column wraps, page fixed
      this.col += 1;
      if (this.col > this.colEnd) this.col = this.colStart;
    } else if (this.addrMode === 0) {
      // horizontal addressing
      this.col += 1;
      if (this.col > this.colEnd) {
        this.col = this.colStart;
        this.page += 1;
        if (this.page > this.pageEnd) this.page = this.pageStart;
      }
    } else {
      // vertical addressing
      this.page += 1;
      if (this.page > this.pageEnd) {
        this.page = this.pageStart;
        this.col += 1;
        if (this.col > this.colEnd) this.col = this.colStart;
      }
    }
  }

  /** Adafruit_GFX keeps a 1024-byte buffer; sync it straight in. */
  syncFromGFXBuffer(buffer: Uint8Array): void {
    const n = Math.min(buffer.length, this.gddram.length);
    for (let i = 0; i < n; i += 1) this.gddram[i] = buffer[i];
  }

  clearBand(row: number): void {
    const page = Math.max(0, Math.min(this.pages - 1, row));
    const base = page * this.width;
    this.gddram.fill(0, base, base + this.width);
  }

  /** High-level text sync (Adafruit_GFX `setCursor/print`). */
  pushText(line: number, text: string): void {
    this.clearBand(line);
    const y = line * 8;
    drawText5x7(text, 0, y, (x, py, on) => {
      if (x < 0 || x >= this.width || py < 0 || py >= this.height) return;
      const page = py >> 3;
      const bit = py & 7;
      const idx = page * this.width + x;
      if (on) this.gddram[idx] |= 1 << bit;
      else this.gddram[idx] &= ~(1 << bit);
    });
  }

  render(): Uint8ClampedArray {
    const { width, height } = this;
    const out = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      const page = y >> 3;
      const bit = 1 << (y & 7);
      for (let x = 0; x < width; x += 1) {
        let on = (this.gddram[page * width + x] & bit) !== 0;
        if (this.invert) on = !on;
        if (!this.displayOn) on = false;
        const i = (y * width + x) * 4;
        const v = on ? 255 : 0;
        out[i] = v;
        out[i + 1] = v;
        out[i + 2] = v;
        out[i + 3] = 255;
      }
    }
    return out;
  }

  visual(partId: string): ComponentRuntimeVisual {
    return {
      partId,
      pixels: this.render(),
      pixelWidth: this.width,
      pixelHeight: this.height,
    };
  }
}

/* ----------------------------------------------------------------------------
 * ILI9341 / ST7789 RGB565 TFT
 * --------------------------------------------------------------------------*/

export class Ili9341Display {
  readonly width: number;
  readonly height: number;
  readonly framebuffer: Uint16Array;

  displayOn = true;
  invert = false;
  sleep = false;
  madctl = 0x00;
  brightness = 0xff;

  private cmd = 0x00;
  private args: number[] = [];
  private winX0 = 0;
  private winY0 = 0;
  private winX1: number;
  private winY1: number;
  private curX = 0;
  private curY = 0;
  private pixelHi = -1;

  constructor(width = 240, height = 320) {
    this.width = width;
    this.height = height;
    this.framebuffer = new Uint16Array(width * height);
    this.winX1 = width - 1;
    this.winY1 = height - 1;
  }

  reset(): void {
    this.framebuffer.fill(0);
    this.displayOn = true;
    this.invert = false;
    this.sleep = false;
    this.madctl = 0x00;
    this.winX0 = 0;
    this.winY0 = 0;
    this.winX1 = this.width - 1;
    this.winY1 = this.height - 1;
    this.curX = 0;
    this.curY = 0;
    this.cmd = 0;
    this.args = [];
    this.pixelHi = -1;
  }

  fill(color: number): void {
    this.framebuffer.fill(color & 0xffff);
  }

  writeCommand(cmd: number): void {
    this.cmd = cmd & 0xff;
    this.args = [];
    this.pixelHi = -1;
    if (this.cmd === 0x01) {
      this.reset();
    } else if (this.cmd === 0x28) {
      this.displayOn = false;
    } else if (this.cmd === 0x29) {
      this.displayOn = true;
    } else if (this.cmd === 0x10) {
      this.sleep = true;
    } else if (this.cmd === 0x11) {
      this.sleep = false;
    } else if (this.cmd === 0x20) {
      this.invert = false;
    } else if (this.cmd === 0x21) {
      this.invert = true;
    } else if (this.cmd === 0x2c) {
      this.curX = this.winX0;
      this.curY = this.winY0;
    }
  }

  writeData(byte: number): void {
    const b = byte & 0xff;
    if (this.cmd === 0x2c) {
      // memory write: 2 bytes per RGB565 pixel, big endian
      if (this.pixelHi < 0) {
        this.pixelHi = b;
        return;
      }
      const color = (this.pixelHi << 8) | b;
      this.pixelHi = -1;
      if (this.curX <= this.winX1 && this.curY <= this.winY1) {
        this.framebuffer[this.curY * this.width + this.curX] = color;
      }
      this.curX += 1;
      if (this.curX > this.winX1) {
        this.curX = this.winX0;
        this.curY += 1;
        if (this.curY > this.winY1) this.curY = this.winY0;
      }
      return;
    }

    this.args.push(b);
    switch (this.cmd) {
      case 0x2a:
        if (this.args.length === 4) {
          this.winX0 = (this.args[0] << 8) | this.args[1];
          this.winX1 = (this.args[2] << 8) | this.args[3];
          this.winX0 = Math.max(0, Math.min(this.width - 1, this.winX0));
          this.winX1 = Math.max(this.winX0, Math.min(this.width - 1, this.winX1));
          this.args = [];
        }
        break;
      case 0x2b:
        if (this.args.length === 4) {
          this.winY0 = (this.args[0] << 8) | this.args[1];
          this.winY1 = (this.args[2] << 8) | this.args[3];
          this.winY0 = Math.max(0, Math.min(this.height - 1, this.winY0));
          this.winY1 = Math.max(this.winY0, Math.min(this.height - 1, this.winY1));
          this.args = [];
        }
        break;
      case 0x36:
        if (this.args.length === 1) {
          this.madctl = this.args[0];
          this.args = [];
        }
        break;
      case 0x51:
        if (this.args.length === 1) {
          this.brightness = this.args[0];
          this.args = [];
        }
        break;
      default:
        if (this.args.length > 8) this.args = [];
        break;
    }
  }

  writeBuffer(bytes: ArrayLike<number>): void {
    for (let i = 0; i < bytes.length; i += 1) this.writeData(bytes[i]);
  }

  drawPixel(x: number, y: number, color: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.framebuffer[y * this.width + x] = color & 0xffff;
  }

  fillRect(x: number, y: number, w: number, h: number, color: number): void {
    const x0 = Math.max(0, x);
    const y0 = Math.max(0, y);
    const x1 = Math.min(this.width, x + w);
    const y1 = Math.min(this.height, y + h);
    for (let py = y0; py < y1; py += 1) {
      this.framebuffer.fill(color & 0xffff, py * this.width + x0, py * this.width + x1);
    }
  }

  drawText(x: number, y: number, text: string, color = 0xffff, scale = 1): number {
    return drawText5x7(text, x, y, (px, py, on) => {
      if (on) this.drawPixel(px, py, color);
    }, scale);
  }

  /** High-level Adafruit_GFX text sync. */
  pushText(line: number, text: string): void {
    const scale = 2;
    const lineHeight = (FONT_GLYPH_HEIGHT + 1) * scale + 2;
    this.fillRect(0, line * lineHeight, this.width, lineHeight, 0x0000);
    this.drawText(2, line * lineHeight + 1, text, 0xffff, scale);
  }

  render(): Uint8ClampedArray {
    const { width, height, framebuffer } = this;
    const out = new Uint8ClampedArray(width * height * 4);
    const gain = this.brightness / 255;
    for (let i = 0; i < framebuffer.length; i += 1) {
      let c = framebuffer[i];
      if (this.invert) c ^= 0xffff;
      let r = ((c >> 11) & 0x1f) * (255 / 31);
      let g = ((c >> 5) & 0x3f) * (255 / 63);
      let b = (c & 0x1f) * (255 / 31);
      if (!this.displayOn || this.sleep) {
        r = 0;
        g = 0;
        b = 0;
      } else {
        r *= gain;
        g *= gain;
        b *= gain;
      }
      const o = i * 4;
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
      out[o + 3] = 255;
    }
    return out;
  }

  visual(partId: string): ComponentRuntimeVisual {
    return {
      partId,
      pixels: this.render(),
      pixelWidth: this.width,
      pixelHeight: this.height,
    };
  }
}

/* ----------------------------------------------------------------------------
 * HD44780 character LCD (16x2 / 20x4) behind a PCF8574 I2C expander
 * --------------------------------------------------------------------------*/

export class Hd44780Display {
  readonly rows: number;
  readonly cols: number;
  readonly cells: string[][];
  readonly rowOffsets: number[];

  backlight = true;
  displayOn = true;
  cursorVisible = false;
  blink = false;
  increment = true;

  private cursorAddr = 0;
  private prevEn = false;
  private highNibble: number | null = null;

  constructor(rows = 2, cols = 16) {
    this.rows = rows;
    this.cols = cols;
    this.cells = Array.from({ length: rows }, () => new Array<string>(cols).fill(' '));
    if (rows === 4 && cols === 20) this.rowOffsets = [0x00, 0x40, 0x14, 0x54];
    else if (rows === 4 && cols === 16) this.rowOffsets = [0x00, 0x40, 0x10, 0x50];
    else if (rows === 2) this.rowOffsets = [0x00, 0x40];
    else this.rowOffsets = [0x00];
  }

  clear(): void {
    for (const row of this.cells) row.fill(' ');
    this.cursorAddr = 0;
  }

  private addrToCell(addr: number): { row: number; col: number } {
    const a = ((addr % 0x80) + 0x80) % 0x80;
    for (let r = 0; r < this.rows; r += 1) {
      const off = this.rowOffsets[r];
      if (a >= off && a < off + this.cols) return { row: r, col: a - off };
    }
    return { row: 0, col: a % this.cols };
  }

  private cellToAddr(row: number, col: number): number {
    const r = Math.max(0, Math.min(this.rows - 1, row));
    return (this.rowOffsets[r] + Math.max(0, Math.min(this.cols - 1, col))) & 0x7f;
  }

  /**
   * Decode one byte written to the PCF8574 port.
   * bit7..4 = D7..D4 nibble, bit3 = backlight, bit2 = EN, bit1 = RW, bit0 = RS.
   * The HD44780 latches on the falling edge of EN; the first nibble is D7..D4
   * (4-bit mode), the second is D3..D0.
   */
  writePcf8574(byte: number): void {
    const b = byte & 0xff;
    this.backlight = (b & 0x08) !== 0;
    const rs = (b & 0x01) !== 0;
    const en = (b & 0x04) !== 0;
    const nibble = (b >> 4) & 0x0f;

    if (en && !this.prevEn) {
      // rising edge — nothing latched yet
    }
    if (!en && this.prevEn) {
      // falling edge — latch nibble
      if (this.highNibble === null) {
        this.highNibble = nibble;
      } else {
        const value = ((this.highNibble << 4) | nibble) & 0xff;
        this.highNibble = null;
        this.processByte(value, rs);
      }
    }
    this.prevEn = en;
  }

  private processByte(value: number, rs: boolean): void {
    if (rs) {
      this.writeChar(value);
      return;
    }
    if (value === 0x01) {
      this.clear();
      return;
    }
    if (value === 0x02) {
      this.cursorAddr = 0;
      return;
    }
    if (value >= 0x04 && value <= 0x07) {
      this.increment = (value & 0x02) !== 0;
      return;
    }
    if (value >= 0x08 && value <= 0x0f) {
      this.displayOn = (value & 0x04) !== 0;
      this.cursorVisible = (value & 0x02) !== 0;
      this.blink = (value & 0x01) !== 0;
      return;
    }
    if (value >= 0x10 && value <= 0x1f) {
      // cursor / display shift — adjust cursor address
      const right = (value & 0x04) !== 0;
      this.cursorAddr = (this.cursorAddr + (right ? 1 : this.cols - 1)) & 0x7f;
      return;
    }
    if (value >= 0x20 && value <= 0x3f) {
      // function set (4/8-bit, lines, font) — geometry is fixed by the part
      return;
    }
    if (value >= 0x40 && value <= 0x7f) {
      // set CGRAM address — custom glyphs unsupported, ignore
      return;
    }
    if (value >= 0x80) {
      this.cursorAddr = value & 0x7f;
      return;
    }
  }

  private writeChar(code: number): void {
    const ch = String.fromCharCode(code & 0xff);
    const { row, col } = this.addrToCell(this.cursorAddr);
    this.cells[row][col] = ch === '\n' ? ' ' : ch;
    this.advanceCursor(row, col);
  }

  private advanceCursor(row: number, col: number): void {
    if (this.increment) {
      let c = col + 1;
      let r = row;
      if (c >= this.cols) {
        c = 0;
        r += 1;
        if (r >= this.rows) r = 0;
      }
      this.cursorAddr = this.cellToAddr(r, c);
    } else {
      let c = col - 1;
      let r = row;
      if (c < 0) {
        c = this.cols - 1;
        r -= 1;
        if (r < 0) r = this.rows - 1;
      }
      this.cursorAddr = this.cellToAddr(r, c);
    }
  }

  /** High-level text sync (LiquidCrystal_I2C `setCursor/print`). */
  pushText(line: number, text: string): void {
    const r = Math.max(0, Math.min(this.rows - 1, line));
    const padded = text.slice(0, this.cols).padEnd(this.cols, ' ');
    for (let c = 0; c < this.cols; c += 1) this.cells[r][c] = padded[c] ?? ' ';
  }

  get cursor(): { row: number; col: number } {
    return this.addrToCell(this.cursorAddr);
  }

  get lines(): string[] {
    return this.cells.map((row) => row.join(''));
  }

  visual(partId: string): ComponentRuntimeVisual {
    return {
      partId,
      lcdLines: this.lines,
      lcdBacklight: this.backlight,
      lcdCursor: this.cursor,
    };
  }
}

/* ----------------------------------------------------------------------------
 * WS2812B NeoPixel strip / ring / matrix
 * --------------------------------------------------------------------------*/

export type NeoPixelLayout = 'strip' | 'ring' | 'matrix';

export class NeoPixelStrip {
  readonly count: number;
  readonly layout: NeoPixelLayout;
  readonly matrixCols: number;
  readonly buffer: Uint8Array;
  brightness = 1;

  constructor(count = 8, layout: NeoPixelLayout = 'strip', matrixCols = 8) {
    this.count = Math.max(1, count);
    this.layout = layout;
    this.matrixCols = Math.max(1, matrixCols);
    this.buffer = new Uint8Array(this.count * 3);
  }

  clear(): void {
    this.buffer.fill(0);
  }

  setPixel(index: number, r: number, g: number, b: number): void {
    if (index < 0 || index >= this.count) return;
    const o = index * 3;
    this.buffer[o] = Math.max(0, Math.min(255, Math.round(r)));
    this.buffer[o + 1] = Math.max(0, Math.min(255, Math.round(g)));
    this.buffer[o + 2] = Math.max(0, Math.min(255, Math.round(b)));
  }

  getPixel(index: number): { r: number; g: number; b: number } {
    const o = Math.max(0, Math.min(this.count - 1, index)) * 3;
    return { r: this.buffer[o], g: this.buffer[o + 1], b: this.buffer[o + 2] };
  }

  setAll(r: number, g: number, b: number): void {
    for (let i = 0; i < this.count; i += 1) this.setPixel(i, r, g, b);
  }

  /** Raw WS2812B GRB stream. */
  writeBytes(bytes: ArrayLike<number>): void {
    const n = Math.min(this.count, Math.floor(bytes.length / 3));
    for (let i = 0; i < n; i += 1) {
      const o = i * 3;
      this.setPixel(i, bytes[o + 1], bytes[o], bytes[o + 2]);
    }
  }

  get pixelWidth(): number {
    if (this.layout === 'matrix') return this.matrixCols;
    return this.count;
  }

  get pixelHeight(): number {
    if (this.layout === 'matrix') return Math.ceil(this.count / this.matrixCols);
    return 1;
  }

  render(): Uint8ClampedArray {
    const w = this.pixelWidth;
    const h = this.pixelHeight;
    const out = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      const o = i * 4;
      if (i < this.count) {
        const p = i * 3;
        out[o] = this.buffer[p] * this.brightness;
        out[o + 1] = this.buffer[p + 1] * this.brightness;
        out[o + 2] = this.buffer[p + 2] * this.brightness;
      }
      out[o + 3] = 255;
    }
    return out;
  }

  visual(partId: string): ComponentRuntimeVisual {
    const leds =
      this.count <= 32
        ? Array.from({ length: this.count }, (_, i) => {
            const p = this.getPixel(i);
            const max = Math.max(p.r, p.g, p.b);
            return {
              color: `rgb(${p.r},${p.g},${p.b})`,
              brightness: Math.min(1, max / 255),
            };
          })
        : undefined;
    return {
      partId,
      pixels: this.render(),
      pixelWidth: this.pixelWidth,
      pixelHeight: this.pixelHeight,
      leds,
    };
  }
}

/* ----------------------------------------------------------------------------
 * 7-segment display (1-digit, 4-digit, TM1637)
 * segment bits: a=0 b=1 c=2 d=3 e=4 f=5 g=6 dp=7
 * --------------------------------------------------------------------------*/

export const SEVEN_SEG_DIGITS: Readonly<Record<string, number>> = {
  '0': 0b00111111,
  '1': 0b00000110,
  '2': 0b01011011,
  '3': 0b01001111,
  '4': 0b01100110,
  '5': 0b01101101,
  '6': 0b01111101,
  '7': 0b00000111,
  '8': 0b01111111,
  '9': 0b01101111,
  A: 0b01110111,
  B: 0b01111100,
  C: 0b00111001,
  D: 0b01011110,
  E: 0b01111001,
  F: 0b01110001,
  '-': 0b01000000,
  ' ': 0b00000000,
};

export class SevenSegmentDisplay {
  readonly digits: number;
  readonly segments: number[];
  brightness = 1;

  constructor(digits = 4) {
    this.digits = Math.max(1, digits);
    this.segments = new Array<number>(this.digits).fill(0);
  }

  clear(): void {
    this.segments.fill(0);
  }

  setDigit(index: number, mask: number): void {
    if (index < 0 || index >= this.digits) return;
    this.segments[index] = mask & 0xff;
  }

  /** Render a numeric string, right aligned, with optional decimal points. */
  setNumber(value: number | string, leadingZeros = false): void {
    const text = typeof value === 'number' ? value.toFixed(0) : value;
    this.clear();
    let pos = this.digits - 1;
    let pendingDp = false;
    for (let i = text.length - 1; i >= 0 && pos >= 0; i -= 1) {
      const ch = text[i];
      if (ch === '.') {
        pendingDp = true;
        continue;
      }
      let mask = SEVEN_SEG_DIGITS[ch.toUpperCase()] ?? 0;
      if (ch === ' ' && !leadingZeros) mask = 0;
      if (pendingDp) {
        mask |= 0b10000000;
        pendingDp = false;
      }
      this.segments[pos] = mask;
      pos -= 1;
    }
  }

  /** TM1637: 0x40 data cmd, 0xC0+addr write, 0x88..0x8F display control. */
  applyTm1637(bytes: ArrayLike<number>): void {
    let addr = 0;
    for (let i = 0; i < bytes.length; i += 1) {
      const b = bytes[i] & 0xff;
      if (b === 0x40 || b === 0x44) continue; // data command
      if (b >= 0xc0 && b <= 0xc7) {
        addr = b - 0xc0;
        continue;
      }
      if (b >= 0x88 && b <= 0x8f) {
        this.brightness = ((b & 0x07) + 1) / 8;
        continue;
      }
      if (b >= 0x80 && b <= 0x87) continue; // display control variants
      this.setDigit(addr, b);
      addr = (addr + 1) % this.digits;
    }
  }

  visual(partId: string): ComponentRuntimeVisual {
    return { partId, segments: [...this.segments] };
  }
}

/* ----------------------------------------------------------------------------
 * MAX7219 8x8 LED matrix (cascadable)
 * --------------------------------------------------------------------------*/

export class Max7219Matrix {
  readonly devices: number;
  /** 8 digit registers per device. */
  readonly regs: Uint8Array;
  intensity = 8;
  decodeMode = 0;
  shutdown = false;

  constructor(devices = 1) {
    this.devices = Math.max(1, devices);
    this.regs = new Uint8Array(this.devices * 8);
  }

  writeRegister(register: number, data: number, deviceIndex = 0): void {
    const dev = Math.max(0, Math.min(this.devices - 1, deviceIndex));
    const reg = register & 0x0f;
    const value = data & 0xff;
    if (reg >= 1 && reg <= 8) {
      this.regs[dev * 8 + (reg - 1)] = value;
    } else if (reg === 0x09) {
      this.decodeMode = value;
    } else if (reg === 0x0a) {
      this.intensity = value & 0x0f;
    } else if (reg === 0x0b) {
      // scan limit
    } else if (reg === 0x0c) {
      this.shutdown = (value & 0x01) === 0;
    }
  }

  /** 16-bit word as sent on the SPI bus: [register, data]. */
  writeWord(word: number, deviceIndex = 0): void {
    this.writeRegister((word >> 8) & 0xff, word & 0xff, deviceIndex);
  }

  clear(): void {
    this.regs.fill(0);
  }

  private rowBits(deviceIndex: number, row: number): number {
    const raw = this.regs[deviceIndex * 8 + row];
    if ((this.decodeMode & 0x0f) !== 0) {
      // BCD decode for digits 1..4
      const codes = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011'];
      const nibble = raw & 0x0f;
      return parseInt(codes[nibble] ?? '0000000', 2);
    }
    return raw;
  }

  render(): Uint8ClampedArray {
    const w = this.devices * 8;
    const h = 8;
    const out = new Uint8ClampedArray(w * h * 4);
    const gain = this.shutdown ? 0 : (this.intensity + 1) / 16;
    for (let dev = 0; dev < this.devices; dev += 1) {
      for (let row = 0; row < 8; row += 1) {
        const bits = this.rowBits(dev, row);
        for (let col = 0; col < 8; col += 1) {
          const on = (bits & (1 << col)) !== 0;
          const x = dev * 8 + col;
          const o = (row * w + x) * 4;
          const v = on ? 255 * gain : 0;
          out[o] = v;
          out[o + 1] = v;
          out[o + 2] = v;
          out[o + 3] = 255;
        }
      }
    }
    return out;
  }

  visual(partId: string): ComponentRuntimeVisual {
    return {
      partId,
      pixels: this.render(),
      pixelWidth: this.devices * 8,
      pixelHeight: 8,
    };
  }
}

/* ----------------------------------------------------------------------------
 * 2.9" e-paper (SSD1680-ish, 128x296 monochrome)
 * --------------------------------------------------------------------------*/

export class EpdDisplay {
  readonly width: number;
  readonly height: number;
  readonly buffer: Uint8Array;
  private cmd = 0;
  private dataMode = false;
  private writeTo = 0x24;
  private ptr = 0;

  constructor(width = 128, height = 296) {
    this.width = width;
    this.height = height;
    this.buffer = new Uint8Array(Math.ceil((width * height) / 8));
  }

  writeCommand(cmd: number): void {
    this.cmd = cmd & 0xff;
    this.dataMode = false;
    if (this.cmd === 0x24 || this.cmd === 0x26) {
      this.writeTo = this.cmd;
      this.ptr = 0;
      this.dataMode = true;
    } else if (this.cmd === 0x10 || this.cmd === 0x13) {
      this.dataMode = true;
    }
  }

  writeData(byte: number): void {
    if (!this.dataMode) return;
    if (this.writeTo === 0x24 && this.ptr < this.buffer.length) {
      this.buffer[this.ptr] = byte & 0xff;
      this.ptr += 1;
    }
  }

  clear(white = true): void {
    this.buffer.fill(white ? 0xff : 0x00);
  }

  render(): Uint8ClampedArray {
    const { width, height } = this;
    const out = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const idx = y * width + x;
        const byte = this.buffer[idx >> 3];
        const on = (byte & (1 << (7 - (idx & 7)))) === 0; // 0 = black
        const o = idx * 4;
        const v = on ? 0 : 255;
        out[o] = v;
        out[o + 1] = v;
        out[o + 2] = v;
        out[o + 3] = 255;
      }
    }
    return out;
  }

  visual(partId: string): ComponentRuntimeVisual {
    return {
      partId,
      pixels: this.render(),
      pixelWidth: this.width,
      pixelHeight: this.height,
    };
  }
}

/* ----------------------------------------------------------------------------
 * 10-segment LED bargraph helper
 * --------------------------------------------------------------------------*/

export function bargraphVisual(
  partId: string,
  value: number,
  segments = 10,
  color = '#39ff88',
): ComponentRuntimeVisual {
  const clamped = Math.max(0, Math.min(1, value));
  const lit = Math.round(clamped * segments);
  return {
    partId,
    leds: Array.from({ length: segments }, (_, i) => ({
      color,
      brightness: i < lit ? 1 : 0.06,
    })),
  };
}
