export class PiezoSynth {
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private muted = false;
  private activeFreq = 0;
  private isPlaying = false;

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (mute) {
      this.stopTone();
    }
  }

  public isMuted(): boolean {
    return this.muted;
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

  public updateTone(freqHz: number, active: boolean): void {
    if (this.muted || !active || freqHz < 20 || freqHz > 18000) {
      this.stopTone();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.osc || !this.gain || !this.isPlaying) {
      this.osc = ctx.createOscillator();
      this.gain = ctx.createGain();
      this.osc.type = 'square';
      this.osc.frequency.setValueAtTime(freqHz, ctx.currentTime);
      this.gain.gain.setValueAtTime(0.035, ctx.currentTime);
      this.osc.connect(this.gain);
      this.gain.connect(ctx.destination);
      this.osc.start();
      this.isPlaying = true;
      this.activeFreq = freqHz;
    } else if (Math.abs(freqHz - this.activeFreq) > 1) {
      this.osc.frequency.setTargetAtTime(freqHz, ctx.currentTime, 0.008);
      this.activeFreq = freqHz;
    }
  }

  public stopTone(): void {
    if (this.osc && this.isPlaying) {
      try {
        this.osc.stop();
        this.osc.disconnect();
      } catch {
        // ignore already stopped
      }
    }
    if (this.gain) {
      try {
        this.gain.disconnect();
      } catch {
        // ignore
      }
    }
    this.osc = null;
    this.gain = null;
    this.isPlaying = false;
    this.activeFreq = 0;
  }

  public beepContinuity(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2150, ctx.currentTime);
    gain.gain.setValueAtTime(0.04, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
  }
}
