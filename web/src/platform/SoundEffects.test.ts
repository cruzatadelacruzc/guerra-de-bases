import assert from 'node:assert/strict';
import test from 'node:test';
import type { TestContext } from 'node:test';
import { createSoundEffects } from './SoundEffects.ts';

/** Records every node, parameter automation and transport call as one line of text. */
function createRecorder(initialState: 'running' | 'suspended' = 'running') {
  const log: string[] = [];
  const contexts: FakeAudioContext[] = [];

  function param(name: string) {
    return {
      set value(value: number) { log.push(`${name}=${value}`); },
      setValueAtTime(value: number, at: number) { log.push(`${name} set ${value} @${at}`); },
      linearRampToValueAtTime(value: number, at: number) { log.push(`${name} lin ${value} @${at}`); },
      exponentialRampToValueAtTime(value: number, at: number) { log.push(`${name} exp ${value} @${at}`); }
    };
  }

  function node(name: string) {
    return {
      connect(target: { name: string }) { log.push(`${name}>${target.name}`); },
      start(at?: number) { log.push(`${name} start ${at ?? 'now'}`); },
      stop(at: number) { log.push(`${name} stop ${at}`); },
      name
    };
  }

  class FakeAudioContext {
    state: string = initialState;
    currentTime = 10;
    sampleRate = 100;
    destination = node('out');
    resumeCalls = 0;
    suspendCalls = 0;

    constructor() { contexts.push(this); }
    resume() { this.resumeCalls++; this.state = 'running'; return Promise.resolve(); }
    suspend() { this.suspendCalls++; this.state = 'suspended'; return Promise.resolve(); }
    createOscillator() {
      return {
        ...node('osc'),
        set type(value: string) { log.push(`osc type ${value}`); },
        frequency: param('osc.freq')
      };
    }
    createGain() { return { ...node('gain'), gain: param('gain') }; }
    createBiquadFilter() {
      return {
        ...node('filter'),
        set type(value: string) { log.push(`filter type ${value}`); },
        frequency: param('filter.freq'),
        Q: param('filter.q')
      };
    }
    createBufferSource() {
      return {
        ...node('noise'),
        set buffer(value: { length: number }) { log.push(`noise buffer ${value.length}`); },
        set loop(value: boolean) { log.push(`noise loop ${value}`); }
      };
    }
    createBuffer(_channels: number, length: number) {
      const data = new Float32Array(length);
      log.push(`buffer ${length}`);
      return { length, getChannelData: () => data };
    }
  }

  return { log, contexts, FakeAudioContext };
}

function stubWindow(t: TestContext, value: object) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { value, configurable: true });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else Reflect.deleteProperty(globalThis, 'window');
  });
}

function setup(t: TestContext) {
  const recorder = createRecorder();
  stubWindow(t, { AudioContext: recorder.FakeAudioContext });
  const sfx = createSoundEffects();
  sfx.init();
  return { ...recorder, sfx };
}

test('the audio context is created lazily, once', (t) => {
  const { contexts, FakeAudioContext } = createRecorder();
  stubWindow(t, { AudioContext: FakeAudioContext });
  const sfx = createSoundEffects();
  assert.equal(contexts.length, 0);
  sfx.init();
  sfx.init();
  assert.equal(contexts.length, 1);
  assert.equal(contexts[0]?.resumeCalls, 0);
});

test('init falls back to the webkit context and resumes it when suspended', (t) => {
  const { contexts, FakeAudioContext } = createRecorder('suspended');
  stubWindow(t, { webkitAudioContext: FakeAudioContext });
  createSoundEffects().init();
  assert.equal(contexts[0]?.resumeCalls, 1);
});

test('a rejected resume in init is reported, not thrown', async (t) => {
  const { FakeAudioContext } = createRecorder('suspended');
  const failure = new Error('blocked');
  class RejectingContext extends FakeAudioContext {
    override resume() { return Promise.reject(failure); }
  }
  stubWindow(t, { AudioContext: RejectingContext });
  const warn = t.mock.method(console, 'warn', () => {});
  createSoundEffects().init();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(warn.mock.calls[0]?.arguments, ['No se pudo reanudar el audio.', failure]);
});

test('every method is a no-op without an audio context', (t) => {
  stubWindow(t, {});
  const sfx = createSoundEffects();
  sfx.init();
  sfx.playBuild();
  sfx.playRifleShot();
  sfx.playHeavyCannon();
  sfx.playCinematicExplosion(true);
  sfx.playShellWhistle(2);
  sfx.playJetFlyby(3);
  sfx.playAirRaidSiren();
  sfx.suspend();
  sfx.resume();
  assert.equal(sfx.ctx, null);
  assert.equal(sfx.getNoiseBuffer(0.8), null);
});

test('suspend and resume only act from the matching state', (t) => {
  const { sfx, contexts } = setup(t);
  const context = contexts[0];
  assert.ok(context);
  sfx.resume();
  assert.equal(context.resumeCalls, 0);
  sfx.suspend();
  sfx.suspend();
  assert.equal(context.suspendCalls, 1);
  sfx.resume();
  assert.equal(context.resumeCalls, 1);
});

for (const operation of [
  { method: 'suspend', state: 'running', message: 'No se pudo suspender el audio.' },
  { method: 'resume', state: 'suspended', message: 'No se pudo reanudar el audio.' }
] as const) {
  test(`a rejected ${operation.method} is reported, not thrown`, async (t) => {
    const { contexts, FakeAudioContext } = createRecorder();
    const failure = new Error('blocked');
    class RejectingContext extends FakeAudioContext {
      override suspend() { return Promise.reject(failure); }
      override resume() { return Promise.reject(failure); }
    }
    stubWindow(t, { AudioContext: RejectingContext });
    const warn = t.mock.method(console, 'warn', () => {});
    const sfx = createSoundEffects();
    sfx.init();
    const context = contexts[0];
    assert.ok(context);
    context.state = operation.state;
    sfx[operation.method]();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(warn.mock.callCount(), 1);
    assert.deepEqual(warn.mock.calls[0]?.arguments, [operation.message, failure]);
  });
}

test('noise buffers are cached by duration and filled within range', (t) => {
  const { sfx } = setup(t);
  const short = sfx.getNoiseBuffer(0.8);
  assert.equal(sfx.getNoiseBuffer(0.8), short);
  assert.notEqual(sfx.getNoiseBuffer(3.8), short);
  assert.deepEqual([...sfx.noiseBuffers.keys()], [0.8, 3.8]);
  assert.ok(short);
  const samples = short.getChannelData(0);
  assert.ok(samples.some((sample) => sample !== 0));
  assert.ok(samples.every((sample) => sample >= -1 && sample <= 1));
});

const toneEffects = [
  { name: 'playBuild', type: 'sine', from: 440, to: 880, volume: 0.2, seconds: 0.15 },
  { name: 'playRifleShot', type: 'sawtooth', from: 320, to: 50, volume: 0.12, seconds: 0.08 },
  { name: 'playHeavyCannon', type: 'triangle', from: 150, to: 25, volume: 0.35, seconds: 0.28 }
] as const;

for (const effect of toneEffects) {
  test(`${effect.name} plays its tone sweep`, (t) => {
    const { sfx, log } = setup(t);
    sfx[effect.name]();
    const end = 10 + effect.seconds;
    assert.deepEqual(log, [
      `osc type ${effect.type}`,
      `osc.freq set ${effect.from} @10`,
      `osc.freq exp ${effect.to} @${end}`,
      `gain set ${effect.volume} @10`,
      `gain exp 0.01 @${end}`,
      'osc>gain',
      'gain>out',
      'osc start now',
      `osc stop ${end}`
    ]);
  });
}

for (const blast of [
  { nuclear: true, seconds: 3.8, samples: 380, cutoff: 700, volume: 0.85 },
  { nuclear: false, seconds: 0.8, samples: 80, cutoff: 850, volume: 0.35 }
]) {
  test(`cinematic explosion (nuclear: ${blast.nuclear}) filters decaying noise`, (t) => {
    const { sfx, log } = setup(t);
    sfx.playCinematicExplosion(blast.nuclear);
    const end = 10 + blast.seconds;
    assert.deepEqual(log, [
      `buffer ${blast.samples}`,
      `noise buffer ${blast.samples}`,
      'filter type lowpass',
      `filter.freq set ${blast.cutoff} @10`,
      `filter.freq exp 20 @${end}`,
      `gain set ${blast.volume} @10`,
      `gain exp 0.01 @${end}`,
      'noise>filter',
      'filter>gain',
      'gain>out',
      'noise start now'
    ]);
  });
}

test('shell whistle falls over the last stretch of the flight', (t) => {
  const { sfx, log } = setup(t);
  sfx.playShellWhistle(2);
  assert.deepEqual(log, [
    'osc type sine',
    `osc.freq set 1800 @${12 - 1.2}`,
    'osc.freq exp 350 @12',
    `gain set 0.001 @${12 - 1.2}`,
    `gain exp 0.06 @${12 - 1.2 + 0.1}`,
    `gain set 0.06 @${12 - 0.05}`,
    'gain exp 0.001 @12',
    'osc>gain',
    'gain>out',
    `osc start ${12 - 1.2}`,
    'osc stop 12'
  ]);
});

test('jet flyby loops filtered noise and swells halfway', (t) => {
  const { sfx, log } = setup(t);
  sfx.playJetFlyby(3);
  assert.deepEqual(log, [
    'buffer 80',
    'noise buffer 80',
    'noise loop true',
    'filter type bandpass',
    'filter.q=0.8',
    'filter.freq set 900 @10',
    'filter.freq exp 250 @13',
    'gain set 0.001 @10',
    'gain exp 0.22 @11.5',
    'gain exp 0.001 @13',
    'noise>filter',
    'filter>gain',
    'gain>out',
    'noise start 10',
    'noise stop 13'
  ]);
});

test('air raid siren sweeps twice', (t) => {
  const { sfx, log } = setup(t);
  sfx.playAirRaidSiren();
  const end = 10 + 1.2 * 2;
  assert.deepEqual(log, [
    'osc type sawtooth',
    'osc.freq set 400 @10',
    `osc.freq lin 850 @${10 + 1.2 / 2}`,
    `osc.freq lin 400 @${10 + 1.2}`,
    `osc.freq lin 850 @${10 + 1.2 * 1.5}`,
    `osc.freq lin 400 @${end}`,
    'filter type lowpass',
    'filter.freq=1200',
    'gain set 0.001 @10',
    `gain exp 0.1 @${10 + 0.15}`,
    `gain set 0.1 @${end - 0.3}`,
    `gain exp 0.001 @${end}`,
    'osc>filter',
    'filter>gain',
    'gain>out',
    'osc start 10',
    `osc stop ${end}`
  ]);
});
