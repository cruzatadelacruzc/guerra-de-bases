interface AudioWindow extends Window {
    webkitAudioContext?: typeof AudioContext;
}

export interface SoundEffects {
    ctx: AudioContext | null;
    noiseBuffers: Map<number, AudioBuffer>;
    init(): void;
    playBuild(): void;
    playRifleShot(): void;
    playHeavyCannon(): void;
    playCinematicExplosion(isNuclear?: boolean): void;
    playShellWhistle(flightSeconds: number): void;
    playJetFlyby(durationSeconds: number): void;
    playAirRaidSiren(): void;
    getNoiseBuffer(durationSeconds: number): AudioBuffer | null;
    suspend(): void;
    resume(): void;
}

export function createSoundEffects(): SoundEffects {
    return {
        ctx: null,
        noiseBuffers: new Map<number, AudioBuffer>(),
        init: function() {
            if (!this.ctx) {
                const AudioContextConstructor = window.AudioContext || (window as AudioWindow).webkitAudioContext;
                if (AudioContextConstructor) this.ctx = new AudioContextConstructor();
            }
            if (this.ctx && this.ctx.state === 'suspended') {
                this.ctx.resume().catch((error: unknown) => {
                    console.warn('No se pudo reanudar el audio.', error);
                });
            }
        },
        playBuild: function() {
            if (!this.ctx) return;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(440, this.ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(880, this.ctx.currentTime + 0.15);
            gain.gain.setValueAtTime(0.2, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.15);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start();
            osc.stop(this.ctx.currentTime + 0.15);
        },
        playRifleShot: function() {
            if (!this.ctx) return;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(320, this.ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(50, this.ctx.currentTime + 0.08);
            gain.gain.setValueAtTime(0.12, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.08);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start();
            osc.stop(this.ctx.currentTime + 0.08);
        },
        playHeavyCannon: function() {
            if (!this.ctx) return;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(150, this.ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(25, this.ctx.currentTime + 0.28);
            gain.gain.setValueAtTime(0.35, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.28);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start();
            osc.stop(this.ctx.currentTime + 0.28);
        },
        getNoiseBuffer: function(durationSeconds: number) {
            if (!this.ctx) return null;
            let buffer = this.noiseBuffers.get(durationSeconds);
            if (!buffer) {
                const bufferSize = this.ctx.sampleRate * durationSeconds;
                buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
                const data = buffer.getChannelData(0);
                for (let i = 0; i < bufferSize; i++) {
                    data[i] = Math.random() * 2 - 1;
                }
                this.noiseBuffers.set(durationSeconds, buffer);
            }
            return buffer;
        },
        playCinematicExplosion: function(isNuclear = false) {
            if (!this.ctx) return;
            const dur = isNuclear ? 3.8 : 0.8;
            const buffer = this.getNoiseBuffer(dur);
            if (!buffer) return;
            const noise = this.ctx.createBufferSource();
            noise.buffer = buffer;

            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(isNuclear ? 700 : 850, this.ctx.currentTime);
            filter.frequency.exponentialRampToValueAtTime(20, this.ctx.currentTime + dur);

            const gain = this.ctx.createGain();
            gain.gain.setValueAtTime(isNuclear ? 0.85 : 0.35, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + dur);

            noise.connect(filter);
            filter.connect(gain);
            gain.connect(this.ctx.destination);
            noise.start();
        },
        /** Falling whistle over the last stretch of a shell's flight, ending on impact. */
        playShellWhistle: function(flightSeconds: number) {
            if (!this.ctx) return;
            const impactAt = this.ctx.currentTime + flightSeconds;
            const startAt = Math.max(this.ctx.currentTime, impactAt - 1.2);
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(1800, startAt);
            osc.frequency.exponentialRampToValueAtTime(350, impactAt);
            gain.gain.setValueAtTime(0.001, startAt);
            gain.gain.exponentialRampToValueAtTime(0.06, startAt + 0.1);
            gain.gain.setValueAtTime(0.06, impactAt - 0.05);
            gain.gain.exponentialRampToValueAtTime(0.001, impactAt);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(startAt);
            osc.stop(impactAt);
        },
        /** Jet roar that swells as the aircraft passes overhead and drops in pitch (doppler). */
        playJetFlyby: function(durationSeconds: number) {
            if (!this.ctx) return;
            const buffer = this.getNoiseBuffer(0.8);
            if (!buffer) return;
            const now = this.ctx.currentTime;
            const end = now + durationSeconds;
            const noise = this.ctx.createBufferSource();
            noise.buffer = buffer;
            noise.loop = true;
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.Q.value = 0.8;
            filter.frequency.setValueAtTime(900, now);
            filter.frequency.exponentialRampToValueAtTime(250, end);
            const gain = this.ctx.createGain();
            gain.gain.setValueAtTime(0.001, now);
            gain.gain.exponentialRampToValueAtTime(0.22, now + durationSeconds / 2);
            gain.gain.exponentialRampToValueAtTime(0.001, end);
            noise.connect(filter);
            filter.connect(gain);
            gain.connect(this.ctx.destination);
            noise.start(now);
            noise.stop(end);
        },
        /** Two rise-and-fall sweeps warning that an enemy strike is incoming. */
        playAirRaidSiren: function() {
            if (!this.ctx) return;
            const now = this.ctx.currentTime;
            const sweep = 1.2;
            const end = now + sweep * 2;
            const osc = this.ctx.createOscillator();
            const filter = this.ctx.createBiquadFilter();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(400, now);
            osc.frequency.linearRampToValueAtTime(850, now + sweep / 2);
            osc.frequency.linearRampToValueAtTime(400, now + sweep);
            osc.frequency.linearRampToValueAtTime(850, now + sweep * 1.5);
            osc.frequency.linearRampToValueAtTime(400, end);
            filter.type = 'lowpass';
            filter.frequency.value = 1200;
            gain.gain.setValueAtTime(0.001, now);
            gain.gain.exponentialRampToValueAtTime(0.1, now + 0.15);
            gain.gain.setValueAtTime(0.1, end - 0.3);
            gain.gain.exponentialRampToValueAtTime(0.001, end);
            osc.connect(filter);
            filter.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now);
            osc.stop(end);
        },
        // Freezing the audio clock keeps scheduled whistles and engines in sync with a paused simulation.
        suspend: function() {
            if (this.ctx && this.ctx.state === 'running') {
                this.ctx.suspend().catch((error: unknown) => {
                    console.warn('No se pudo suspender el audio.', error);
                });
            }
        },
        resume: function() {
            if (this.ctx && this.ctx.state === 'suspended') {
                this.ctx.resume().catch((error: unknown) => {
                    console.warn('No se pudo reanudar el audio.', error);
                });
            }
        }
    };
}
