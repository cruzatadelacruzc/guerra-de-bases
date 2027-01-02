import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import type { TestContext } from 'node:test';

import { NO_BACKDROP_BLUR_CSS } from './backdropBlur.ts';
import { parseDiagnosticsOptions } from './diagnosticsOptions.ts';
import { runDiagnosticsStartup } from './diagnosticsStartup.ts';
import type { DiagnosticsStartupPorts, StartupApi } from './diagnosticsStartup.ts';

/** Fake `window` and `document`, the only browser globals the startup uses. */
function fakeBrowser(t: TestContext) {
    const timeouts: Array<{ run: () => void; ms: number }> = [];
    const styles: Array<{ textContent: string }> = [];
    Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { setTimeout: (run: () => void, ms: number) => { timeouts.push({ run, ms }); } }
    });
    Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: {
            createElement: () => ({ dataset: {}, textContent: '' }),
            head: { appendChild: (style: { textContent: string }) => { styles.push(style); } }
        }
    });
    const info = mock.method(console, 'info', () => {});
    t.after(() => {
        Reflect.deleteProperty(globalThis, 'window');
        Reflect.deleteProperty(globalThis, 'document');
        info.mock.restore();
    });
    return {
        styles,
        info,
        delays: () => timeouts.map((timeout) => timeout.ms),
        async fire(): Promise<void> {
            for (const timeout of timeouts.splice(0)) timeout.run();
            await new Promise<void>((resolve) => { setImmediate(resolve); });
        }
    };
}

function createPorts(search: string | null) {
    const shown: Array<[string, unknown]> = [];
    const calls: string[] = [];
    const reading: Record<string, number | null> = { sampleCount: 12, playerNexusHealth: 900 };
    let overlays = 0;
    const api: StartupApi = {
        async runCombatScenario() { calls.push('combat'); return reading; },
        async runMatchScenario() { calls.push('match'); return reading; },
        environment: () => ({ rendererPixelRatio: 1.5, drawingBuffer: '10x20', gpuRenderer: 'Fake GPU' })
    };
    const state: { api: StartupApi | undefined } = { api };
    const ports: DiagnosticsStartupPorts = {
        options: search === null ? null : parseDiagnosticsOptions(search),
        ensureOverlay: () => {
            overlays++;
            return {
                showMessage: (message) => { shown.push(['message', message]); },
                showResult: (lines) => { shown.push(['result', lines]); }
            };
        },
        api: () => state.api
    };
    return { ports, shown, calls, state, reading, overlays: () => overlays };
}

function resultLines(shown: Array<[string, unknown]>): string[] {
    const lines = shown.at(-1)?.[1];
    assert.ok(Array.isArray(lines));
    return lines.map(String);
}

test('blur=0 injects the stylesheet that removes the backdrop blur', (t) => {
    const browser = fakeBrowser(t);
    runDiagnosticsStartup(createPorts('?diagnostics=1&blur=0').ports);
    assert.deepEqual(browser.styles.map((style) => style.textContent), [NO_BACKDROP_BLUR_CSS]);
});

test('without switches nothing is injected, shown or scheduled', (t) => {
    const browser = fakeBrowser(t);
    for (const search of [null, '?diagnostics=1']) {
        const harness = createPorts(search);
        runDiagnosticsStartup(harness.ports);
        assert.equal(harness.overlays(), 0);
    }
    assert.deepEqual(browser.styles, []);
    assert.deepEqual(browser.delays(), []);
});

test('scenario=combat announces itself, runs after 1 s and shows the result', async (t) => {
    const browser = fakeBrowser(t);
    const { ports, shown, calls } = createPorts('?diagnostics=1&scenario=combat&smoke=0');
    runDiagnosticsStartup(ports);
    assert.deepEqual(shown, [['message', 'Midiendo combate… no toques la pantalla (unos 40 s)']]);
    assert.deepEqual(browser.delays(), [1000]);
    assert.deepEqual(calls, []);
    await browser.fire();
    assert.deepEqual(calls, ['combat']);
    assert.deepEqual(resultLines(shown).slice(0, 3), [
        'RESULTADO · combate · 12 fotogramas',
        'Ajustes: dpr por defecto → renderer 1.5 (10x20) · ondas sí · humo no · desenfoque sí · barras sí',
        'GPU: Fake GPU'
    ]);
    assert.ok(!resultLines(shown).some((line) => line.startsWith('Nexo del jugador')));
    assert.equal(browser.info.mock.calls[0]?.arguments[0], '[diagnostics] result');
});

test('scenario=match adds the player Nexus health, or says the match ended', async (t) => {
    const browser = fakeBrowser(t);
    const harness = createPorts('?diagnostics=1&scenario=match');
    runDiagnosticsStartup(harness.ports);
    await browser.fire();
    assert.deepEqual(harness.calls, ['match']);
    assert.equal(resultLines(harness.shown)[3], 'Nexo del jugador al final: 900');
    harness.reading.playerNexusHealth = null;
    runDiagnosticsStartup(harness.ports);
    await browser.fire();
    assert.equal(resultLines(harness.shown)[3], 'Nexo del jugador al final: partida terminada');
});

test('a failing scenario is reported on the panel', async (t) => {
    const browser = fakeBrowser(t);
    const failures: Array<[unknown, string]> = [[new Error('sin WebGL'), 'sin WebGL'], ['texto', 'texto']];
    for (const [thrown, message] of failures) {
        const { ports, shown, state } = createPorts('?diagnostics=1&scenario=combat');
        assert.ok(state.api);
        state.api.runCombatScenario = () => Promise.reject(thrown);
        runDiagnosticsStartup(ports);
        await browser.fire();
        assert.deepEqual(resultLines(shown), [`El escenario falló: ${message}`]);
    }
});

test('the API is looked up when the scenario starts, and a missing one does nothing', async (t) => {
    const browser = fakeBrowser(t);
    const { ports, shown, calls, state } = createPorts('?diagnostics=1&scenario=combat');
    runDiagnosticsStartup(ports);
    state.api = undefined;
    await browser.fire();
    assert.deepEqual(calls, []);
    assert.equal(shown.length, 1);
});
