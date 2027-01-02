/**
 * Development-only switches applied when the application starts: `blur=0` and `?scenario=`.
 *
 * It knows nothing about the game: it gets the parsed options, the result panel and the part of
 * `window.__gameDiagnostics` that runs and describes a scenario.
 */
import { disableBackdropBlur } from './backdropBlur.ts';
import { formatDiagnosticsResult } from './DiagnosticsOverlay.ts';
import type { DiagnosticsOverlay } from './DiagnosticsOverlay.ts';
import type { DiagnosticsOptions } from './diagnosticsOptions.ts';
import type { GameDiagnostics } from './GameDiagnostics.ts';

export type StartupApi = Pick<GameDiagnostics, 'runCombatScenario' | 'runMatchScenario' | 'environment'>;

export interface DiagnosticsStartupPorts {
    readonly options: DiagnosticsOptions | null;
    ensureOverlay(): Pick<DiagnosticsOverlay, 'showMessage' | 'showResult'>;
    /** Looked up when the scenario starts, not when it is scheduled. */
    api(): StartupApi | undefined;
}

export function runDiagnosticsStartup(ports: DiagnosticsStartupPorts): void {
    const options = ports.options;
    if (options && !options.blur) disableBackdropBlur(document);
    const scenario = options?.scenario;
    if (options && scenario) {
        // `?scenario=` runs a scenario on load and leaves its result on screen, so a
        // phone can be measured without a debugging console.
        const overlay = ports.ensureOverlay();
        const scenarioName = scenario === 'combat' ? 'combate' : 'partida (Normal)';
        overlay.showMessage(`Midiendo ${scenarioName}… no toques la pantalla (unos 40 s)`);
        const runScenario = async () => {
            const api = ports.api();
            if (!api) return;
            const reading = scenario === 'combat'
                ? await api.runCombatScenario()
                : await api.runMatchScenario();
            const environment = api.environment();
            const heading = [
                `RESULTADO · ${scenarioName} · ${reading.sampleCount ?? 0} fotogramas`,
                `Ajustes: dpr ${options.maxPixelRatio ?? 'por defecto'} → renderer `
                    + `${environment.rendererPixelRatio} (${environment.drawingBuffer}) · `
                    + `ondas ${options.shockwaves ? 'sí' : 'no'} · humo ${options.smoke ? 'sí' : 'no'} · `
                    + `desenfoque ${options.blur ? 'sí' : 'no'} · barras ${options.bars ? 'sí' : 'no'}`,
                `GPU: ${environment.gpuRenderer}`
            ];
            if (scenario === 'match') {
                heading.push(`Nexo del jugador al final: ${reading.playerNexusHealth ?? 'partida terminada'}`);
            }
            overlay.showResult(formatDiagnosticsResult(heading, reading));
            console.info('[diagnostics] result', JSON.stringify({ options, environment, reading }));
        };
        window.setTimeout(() => {
            runScenario().catch((error: unknown) => {
                overlay.showResult([`El escenario falló: ${error instanceof Error ? error.message : String(error)}`]);
            });
        }, 1000);
    }
}
