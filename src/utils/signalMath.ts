import type { LogicSample, OscilloscopeSample } from '../types/simulator';

export interface SignalMetrics {
  minV: number;
  maxV: number;
  vpp: number;
  avgV: number;
  freqHz: number;
  dutyPct: number;
}

export interface FftBin {
  freqHz: number;
  magnitudeDb: number;
  linearAmp: number;
}

/**
 * Pure iterative radix-2 Cooley-Tukey FFT on real-valued voltage samples.
 * Pads or slices input to a power of 2 in [16..1024].
 */
export function computeScopeFft(
  samples: OscilloscopeSample[],
  channelIndex: 0 | 1 | 2 | 3,
): { bins: FftBin[]; sampleRateHz: number; dominantFreqHz: number } {
  if (samples.length < 16) {
    return { bins: [], sampleRateHz: 0, dominantFreqHz: 0 };
  }

  let n = 1;
  while (n * 2 <= Math.min(512, samples.length)) {
    n *= 2;
  }
  const slice = samples.slice(samples.length - n);
  const dtNs =
    slice.length > 1
      ? Math.max(1, (slice[slice.length - 1].timeNs - slice[0].timeNs) / (slice.length - 1))
      : 1_000_000;
  const sampleRateHz = 1e9 / dtNs;

  // Remove DC bias and apply Hann window to avoid spectral leakage
  let mean = 0;
  for (let i = 0; i < n; i++) {
    mean += slice[i].ch[channelIndex] ?? 0;
  }
  mean /= n;

  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
    re[i] = ((slice[i].ch[channelIndex] ?? 0) - mean) * hann;
  }

  // Bit-reversal permutation
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  // Butterfly stages
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = (-2 * Math.PI) / size;
    for (let i = 0; i < n; i += size) {
      for (let k = 0; k < half; k++) {
        const ang = step * k;
        const wr = Math.cos(ang);
        const wi = Math.sin(ang);
        const evenIdx = i + k;
        const oddIdx = evenIdx + half;
        const tr = wr * re[oddIdx] - wi * im[oddIdx];
        const ti = wr * im[oddIdx] + wi * re[oddIdx];
        re[oddIdx] = re[evenIdx] - tr;
        im[oddIdx] = im[evenIdx] - ti;
        re[evenIdx] += tr;
        im[evenIdx] += ti;
      }
    }
  }

  const bins: FftBin[] = [];
  let maxAmp = 0;
  let dominantFreqHz = 0;
  const halfBins = n >> 1;
  for (let k = 1; k < halfBins; k++) {
    const mag = (2 * Math.hypot(re[k], im[k])) / n;
    const db = 20 * Math.log10(Math.max(mag, 1e-5));
    const freqHz = (k * sampleRateHz) / n;
    bins.push({ freqHz, magnitudeDb: Math.max(-96, db), linearAmp: mag });
    if (mag > maxAmp) {
      maxAmp = mag;
      dominantFreqHz = freqHz;
    }
  }

  return { bins, sampleRateHz, dominantFreqHz: maxAmp > 0.02 ? dominantFreqHz : 0 };
}

export function measureScopeChannel(
  samples: OscilloscopeSample[],
  channelIndex: 0 | 1 | 2 | 3,
): SignalMetrics {
  if (samples.length === 0) {
    return { minV: 0, maxV: 0, vpp: 0, avgV: 0, freqHz: 0, dutyPct: 0 };
  }
  let minV = Infinity;
  let maxV = -Infinity;
  let sum = 0;
  for (const s of samples) {
    const v = s.ch[channelIndex] ?? 0;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
    sum += v;
  }
  const avgV = sum / samples.length;
  const vpp = maxV - minV;
  if (vpp < 0.15 || samples.length < 4) {
    return { minV, maxV, vpp, avgV, freqHz: 0, dutyPct: minV > 1.5 ? 100 : 0 };
  }

  const mid = (minV + maxV) * 0.5;
  let highCount = 0;
  const risingTimesNs: number[] = [];
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i].ch[channelIndex] ?? 0;
    if (v >= mid) highCount++;
    if (i > 0) {
      const prev = samples[i - 1].ch[channelIndex] ?? 0;
      if (prev < mid && v >= mid) {
        risingTimesNs.push(samples[i].timeNs);
      }
    }
  }

  let freqHz = 0;
  if (risingTimesNs.length >= 2) {
    const totalPeriodNs =
      (risingTimesNs[risingTimesNs.length - 1] - risingTimesNs[0]) /
      (risingTimesNs.length - 1);
    if (totalPeriodNs > 0) freqHz = 1e9 / totalPeriodNs;
  }

  return {
    minV,
    maxV,
    vpp,
    avgV,
    freqHz,
    dutyPct: (highCount / samples.length) * 100,
  };
}

export function buildVcdFromLogicSamples(
  samples: LogicSample[],
  channelLabels: string[],
): string {
  const chCount = Math.min(16, Math.max(1, channelLabels.length));
  const lines: string[] = [
    '$date SILICORE LAB VCD Export $end',
    '$version SILICORE LAB 1.0 $end',
    '$timescale 1ns $end',
    '$scope module logic $end',
  ];
  for (let i = 0; i < chCount; i++) {
    const safeName = (channelLabels[i] || `CH${i}`).replace(/[^a-zA-Z0-9_]/g, '_');
    const sym = String.fromCharCode(33 + i);
    lines.push(`$var wire 1 ${sym} ${safeName} $end`);
  }
  lines.push('$upscope $end', '$enddefinitions $end');

  if (samples.length === 0) {
    lines.push('$dumpvars');
    for (let i = 0; i < chCount; i++) {
      lines.push(`0${String.fromCharCode(33 + i)}`);
    }
    lines.push('$end');
    return lines.join('\n');
  }

  let lastMask = -1;
  for (let idx = 0; idx < samples.length; idx++) {
    const s = samples[idx];
    if (idx === 0) {
      lines.push(`#${Math.round(s.timeNs)}`, '$dumpvars');
      for (let c = 0; c < chCount; c++) {
        lines.push(`${(s.channels >> c) & 1}${String.fromCharCode(33 + c)}`);
      }
      lines.push('$end');
      lastMask = s.channels;
      continue;
    }
    const diff = s.channels ^ lastMask;
    if (diff === 0) continue;
    lines.push(`#${Math.round(s.timeNs)}`);
    for (let c = 0; c < chCount; c++) {
      if ((diff >> c) & 1) {
        lines.push(`${(s.channels >> c) & 1}${String.fromCharCode(33 + c)}`);
      }
    }
    lastMask = s.channels;
  }
  return lines.join('\n');
}
