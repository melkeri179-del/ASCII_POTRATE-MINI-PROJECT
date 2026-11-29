export interface AudioReactiveMetrics {
  volume: number; // 0..1 smoothed overall RMS level
  bass: number; // 0..1 low-frequency energy
  peak: number; // 0..1 transient spike above baseline
}

const ZERO_METRICS: AudioReactiveMetrics = { volume: 0, bass: 0, peak: 0 };

export class SoundReactiveController {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private stream: MediaStream | null = null;
  private timeData: Uint8Array<ArrayBuffer> | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private smoothedVolume = 0;
  private smoothedBass = 0;
  private baselineVolume = 0;

  async start(): Promise<void> {
    if (this.stream) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Microphone capture is not supported in this browser.');
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error('Web Audio API is not supported in this browser.');
    }

    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.72;

    const source = ctx.createMediaStreamSource(stream);
    // Connect source -> analyser ONLY (never to destination to prevent feedback)
    source.connect(analyser);

    this.stream = stream;
    this.ctx = ctx;
    this.analyser = analyser;
    this.source = source;
    this.timeData = new Uint8Array(new ArrayBuffer(analyser.fftSize));
    this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    this.smoothedVolume = 0;
    this.smoothedBass = 0;
    this.baselineVolume = 0;
  }

  sample(sensitivity = 1.2): AudioReactiveMetrics {
    if (!this.analyser || !this.timeData || !this.freqData) {
      return ZERO_METRICS;
    }

    this.analyser.getByteTimeDomainData(this.timeData);
    let sumSq = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      const norm = (this.timeData[i] - 128) / 128;
      sumSq += norm * norm;
    }
    const rms = Math.sqrt(sumSq / this.timeData.length);
    const scaledVol = Math.min(1, rms * 3.8 * sensitivity);

    this.analyser.getByteFrequencyData(this.freqData);
    let bassSum = 0;
    const bassBins = Math.min(10, this.freqData.length);
    for (let i = 0; i < bassBins; i++) {
      bassSum += this.freqData[i];
    }
    const rawBass = Math.min(1, (bassSum / (bassBins * 255)) * 1.45 * sensitivity);

    // Fast attack, smooth decay
    this.smoothedVolume +=
      (scaledVol - this.smoothedVolume) * (scaledVol > this.smoothedVolume ? 0.38 : 0.14);
    this.smoothedBass +=
      (rawBass - this.smoothedBass) * (rawBass > this.smoothedBass ? 0.42 : 0.16);

    this.baselineVolume += (this.smoothedVolume - this.baselineVolume) * 0.04;
    const peak = Math.max(
      0,
      Math.min(1, (this.smoothedVolume - this.baselineVolume) * 2.4)
    );

    return {
      volume: this.smoothedVolume,
      bass: this.smoothedBass,
      peak,
    };
  }

  stop(): void {
    if (this.source) {
      try {
        this.source.disconnect();
      } catch {
        // ignore disconnect errors
      }
      this.source = null;
    }
    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // ignore disconnect errors
      }
      this.analyser = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.timeData = null;
    this.freqData = null;
    this.smoothedVolume = 0;
    this.smoothedBass = 0;
    this.baselineVolume = 0;
  }
}
