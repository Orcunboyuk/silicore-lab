export type AudioTimbre = 'piezo' | 'speaker';

export interface ActiveAudioChannel {
  id: string;
  freqHz: number;
  timbre: AudioTimbre;
}

interface SynthVoice {
  osc: OscillatorNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  freqHz: number;
  timbre: AudioTimbre;
}

export class PiezoSynth {
  private ctx: AudioContext | null = null;
  private voices = new Map<string, SynthVoice>();
  private muted = false;
  private masterVolume = 0.7;

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (mute) {
      this.stopTone();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    if (!this.ctx) return;
    for (const v of this.voices.values()) {
      const target = (v.timbre === 'speaker' ? 0.08 : 0.04) * this.masterVolume;
      v.gain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.01);
    }
  }

  public getVolume(): number {
    return this.masterVolume;
  }

  public getActiveChannelCount(): number {
    return this.voices.size;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /** Synchronize multiple simultaneous piezo buzzers & dynamic speakers. */
  public syncChannels(channels: ActiveAudioChannel[]): void {
    if (this.muted || channels.length === 0) {
      this.stopTone();
      return;
    }
    const valid = channels.filter((c) => Number.isFinite(c.freqHz) && c.freqHz >= 20 && c.freqHz <= 18000);
    if (valid.length === 0) {
      this.stopTone();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;

    const wantedIds = new Set(valid.map((c) => c.id));
    for (const [id, voice] of Array.from(this.voices.entries())) {
      if (!wantedIds.has(id)) {
        this.disposeVoice(voice);
        this.voices.delete(id);
      }
    }

    for (const ch of valid) {
      const existing = this.voices.get(ch.id);
      if (!existing || existing.timbre !== ch.timbre) {
        if (existing) this.disposeVoice(existing);
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        if (ch.timbre === 'speaker') {
          osc.type = 'triangle';
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(3400, ctx.currentTime);
        } else {
          osc.type = 'square';
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(Math.min(6000, Math.max(800, ch.freqHz)), ctx.currentTime);
          filter.Q.setValueAtTime(1.4, ctx.currentTime);
        }
        osc.frequency.setValueAtTime(ch.freqHz, ctx.currentTime);
        const peak = (ch.timbre === 'speaker' ? 0.08 : 0.04) * this.masterVolume;
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(peak, ctx.currentTime + 0.008);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        this.voices.set(ch.id, { osc, filter, gain, freqHz: ch.freqHz, timbre: ch.timbre });
      } else if (Math.abs(ch.freqHz - existing.freqHz) > 1) {
        existing.osc.frequency.setTargetAtTime(ch.freqHz, ctx.currentTime, 0.008);
        if (existing.timbre === 'piezo') {
          existing.filter.frequency.setTargetAtTime(Math.min(6000, Math.max(800, ch.freqHz)), ctx.currentTime, 0.01);
        }
        existing.freqHz = ch.freqHz;
      }
    }
  }

  public updateTone(freqHz: number, active: boolean): void {
    if (!active || freqHz < 20 || freqHz > 18000) {
      this.stopTone();
      return;
    }
    this.syncChannels([{ id: 'default', freqHz, timbre: 'piezo' }]);
  }

  private disposeVoice(v: SynthVoice): void {
    try {
      v.osc.stop();
      v.osc.disconnect();
    } catch {
      // ignore already stopped
    }
    try {
      v.filter.disconnect();
      v.gain.disconnect();
    } catch {
      // ignore
    }
  }

  public stopTone(): void {
    for (const v of this.voices.values()) {
      this.disposeVoice(v);
    }
    this.voices.clear();
  }

  /** Subtle mechanical click when an electromechanical relay toggles. */
  public playRelayClick(): void {
    if (this.muted || this.masterVolume <= 0.001) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1400, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.012);
    const startGain = Math.max(0.001, 0.05 * this.masterVolume);
    gain.gain.setValueAtTime(startGain, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0005, ctx.currentTime + 0.014);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };
    osc.start();
    osc.stop(ctx.currentTime + 0.016);
  }

  public beepContinuity(): void {
    if (this.muted || this.masterVolume <= 0.001) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2150, ctx.currentTime);
    const startGain = Math.max(0.002, 0.04 * this.masterVolume);
    gain.gain.setValueAtTime(startGain, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
  }
}
