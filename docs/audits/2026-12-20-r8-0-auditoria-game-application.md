# R8.0 — Auditoría arquitectónica de `GameApplication.ts`

Fecha: 2026-12-20 · Commit base: `6d8f781` · Tipo: **solo investigación y planificación (sin cambios de código)** · Plan resultante: `docs/superpowers/plans/2026-12-20-r8-plan-maestro.md` · Traspaso: `docs/superpowers/plans/2026-12-20-r8-traspaso.md`

Convención de etiquetas: **[H]** = hecho comprobado en el código o con una herramienta (se indica cómo); **[I]** = interpretación arquitectónica; **[R]** = recomendación. Nada marcado [H] se ha tomado de memoria ni de documentación sin cotejarlo con el código.

Esta auditoría **no sustituye** a `docs/audits/2026-11-14-auditoria-responsabilidades.md` (registro histórico del commit `6985747`): la completa con el estado tras R1–R7 y el escudo defensivo.

---

## 1. Línea base real

### 1.1 Repositorio [H]

| Dato | Valor |
|---|---|
| `HEAD` | `6d8f781` «chore: refresh Graphify code graph» (sobre `ea67fd2` «feat: implement defensive shield») |
| Rama / árbol | `main`, árbol de trabajo **limpio** (`git status --short` vacío antes y después de toda la investigación) |
| Grafo de Graphify | Construido sobre `ea67fd2`. `git diff --stat ea67fd2 HEAD -- web/ package.json` está **vacío**: el código fuente es idéntico, solo cambió `graphify-out/`. El grafo es válido para este análisis. No se ejecutó `graphify update .` |
| `GameApplication.ts` | **1.984 líneas**, 93.655 bytes (confirmado con `wc -l`; coincide con la cifra del encargo) |
| Módulos de producción en `web/src` | 97 `.ts` (sin pruebas) y 75 ficheros `.test.ts` |

### 1.2 Verificación (ejecutada en esta sesión sobre el árbol limpio) [H]

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` | 0 errores (1,6 s) |
| `npm test` | **662 / 662** pasan, 0 fallos (≈ 17 s) |
| `npm run build` | OK en 5,1 s. JS `index-*.js` **726,55 kB** (196,03 kB gzip); CSS 62,31 kB. Un solo chunk; el aviso «chunk > 500 kB» es heredado |
| Diagnóstico en producción | Las cadenas `__gameDiagnostics`, `runCombatScenario`, `runStressScenario`, `prepareRewardScenario`, `MetricRing`, `DiagnosticsOverlay` y `checkVisualConsistency` **no aparecen** en `dist/assets/*.js`: el código de desarrollo se elimina hoy del paquete de producción. **R8 debe conservarlo** (§10.3) |
| Ciclos de importación | Recorrido de los 97 módulos de producción (solo importaciones de valor): **0 ciclos** |
| Importadores de `GameApplication.ts` | Solo `main.ts` (también lo confirma Graphify: 1 arista entrante) |

Mediciones de rendimiento de referencia ya existentes (no se repitieron aquí): `docs/performance/2026-11-14-referencia-rendimiento.md` (R0 y §8.7 R7) y la tabla de `docs/superpowers/plans/2026-12-15-escudo-defensivo-t5-informe.md`. **Pendiente desde T5:** las mediciones de rendimiento en dispositivo físico (el usuario solo hizo una validación funcional cualitativa).

---

## 2. Qué es `GameApplication.ts` hoy

### 2.1 Forma [H]

- **No es una clase.** Exporta una única función, `createGameRuntime(ui, unlocks)` (líneas 171–1982), y toda la aplicación vive dentro de **un cierre**. Lo que el encargo llama «métodos» son 57 funciones anidadas más un objeto (`SFX`) y un bloque de diagnóstico, que comparten estado por cierre.
- Antes de la función: 75 líneas de importaciones y ≈ 95 de tipos (`GameDiagnostics` 45 líneas, `SoundEffects`, `UnlockService`, `declare global`).
- Dentro del cierre: **76 declaraciones** (52 `let` y 24 `const`) y **59 regiones** (57 funciones + `SFX` + el bloque de diagnóstico). La auditoría de 2026-11-14 contó 61 `let` y 37 `const` en 2.974 líneas.
- **46 módulos importados por valor** (+ los tipos). Distribución: `dev` 7, `game/*` 25, `platform` 1, `rendering` 10, `ui` 3 (`HudPresenter`, `actionCatalog`, `hudFormat`) [H, recorrido de importaciones].
- `main.ts` **descarta el valor devuelto** por `createGameRuntime(gameUi, unlocks)`: `dispose()` y `state` no los usa nadie en producción [H].

### 2.2 Reparto de líneas por región [H, de los rangos de línea; cifras aproximadas]

| Región | Líneas | Rango aprox. | ¿Código de aplicación? |
|---|---:|---|---|
| Importaciones | 75 | 1–75 | — |
| Tipos y contratos (`GameDiagnostics` 45, `SoundEffects` 16, `UnlockService` 18, resto) | 95 | 76–170 | parcial |
| **`SFX` (síntesis Web Audio)** | **169** | 191–359 | **No**: implementación especializada |
| Declaración de estado del cierre (incl. 37 de diagnóstico) | 89 | 361–449 | sí |
| `initEngine` (construcción del render, vistas, entrada) | 84 | 455–538 | composición |
| Ciclo de vida: `startNewGame`, `resetGame`, `togglePause`, `exitToMainMenu`, `teardownMatch` | 124 | 540–664 | orquestación |
| HUD y comandos: `renderHud`, `dropVanishedSaleTarget`, espejos de oro, `commandContext` | 56 | 666–722 | orquestación |
| Modo de interacción, venta, colocación, gestos de puntero | ≈ 195 | 726–921 | orquestación + pegamento de gestos |
| `trainUnit` | 48 | 923–970 | orquestación |
| IA: `representEnemyTurn`, `updateEnemyAI` | 25 | 972–996 | orquestación |
| Retroalimentación de explosiones, `advanceBattleSimulation`, `updateCombat` | 96 | 998–1095 | fotograma |
| Recompensas: ataques, cinemáticas, activación, escudo (presentación) | 152 | 1097–1248 | presentación de resultados |
| Desbloqueos de UI | 12 | 1250–1261 | pegamento |
| Fin de partida (`beginMatchEnding`…`endGame`) | 70 | 1263–1332 | ciclo de vida |
| Ayudantes de diagnóstico (`runEnemyAIUpdate`, `reset/recordDiagnosticsFrame`, comprobación visual) | 95 | 1334–1428 | **No**: herramienta de desarrollo |
| `animate` (orden del fotograma) | 47 | 1430–1476 | **raíz de composición** |
| **Bloque `window.__gameDiagnostics` y escenarios** | **452** | 1478–1929 | **No**: herramienta de desarrollo |
| `initApp`, enlace de la UI, `dispose`, API pública | 51 | 1931–1982 | **raíz de composición** |

**Hecho clave [H]:** `SFX` (169 + 16 de tipos) y el diagnóstico (452 + 95 + 45 + 37 de estado + ≈ 30 líneas de guardas dispersas ≈ 650) suman **≈ 840 líneas, ≈ 42 % del fichero**, y **ninguna es lógica de aplicación**: una es síntesis de audio y la otra es herramienta de desarrollo que se elimina del paquete. Lo que queda (≈ 1.100 líneas) es orquestación que, en su mayor parte, **es** el trabajo de una raíz de composición.

---

## 3. Mapa de dependencias

### 3.1 Estructura de importación [H]

```
main.ts ──► GameApplication.ts (createGameRuntime)
              │  puerto: ui/contracts.ts (GameUiPort, solo tipos) + 3 importaciones directas de ui/hud/*
              │  servicio: UnlockService (interfaz local; implementa game/unlocks/UnlockManager)
              ├─► game/ecs/*        BattleSimulation, componentes, initialBattle, systems, combatFocus
              ├─► game/match/*      MatchState, DeathResolver, rewardExecution, shield, unlockEvents
              ├─► game/commands/*   build/sell/train/activateReward, placement, rewardCommand
              ├─► game/ai/*         EnemyAiController, perfil, snapshot, executeEnemyTurn
              ├─► game/{GameSession, GameFrameLoop, GameInputController, InteractionMode, nexusDamageAlert, rewardSystem}
              ├─► platform/HapticFeedback
              ├─► rendering/*       ThreeRenderCoordinator, BattlefieldView, ProjectileView, PlacementGhost,
              │                     RewardEffectsView, ShieldFeedback, ShieldRippleView, battlefieldScene,
              │                     cameraShake, strikeCinematics
              ├─► ui/hud/*          HudPresenter, actionCatalog, hudFormat
              └─► dev/*             DiagnosticsOverlay, MetricRing, diagnosticsOptions, entityCensus, backdropBlur,
                                    visualConsistency, diagnosticStructures
```

Graphify confirma el abanico de salida de `GameApplication.ts` (157 aristas) y el de entrada (1, desde `main.ts`). **Límite de la herramienta [H]:** Graphify trabaja por fichero y símbolo; no ve las funciones anidadas ni el estado compartido por cierre. Por eso `createGameRuntime` aparece como un único nodo de grado 22. El acoplamiento por estado (§5) se midió leyendo el código con un script de solo lectura.

### 3.2 Módulos ya extraídos: nombres y responsabilidades verificados [H]

| Módulo | Líneas | Responsabilidad real (verificada leyendo el fichero) | ¿Tocar en R8? |
|---|---:|---|---|
| `game/GameSession.ts` | 39 | Máquina de estados MENU/PLAYING/PAUSED/MATCH_ENDING/GAMEOVER | No |
| `game/GameFrameLoop.ts` | 72 | `requestAnimationFrame`, delta ≤ 0,1 s, `resetDelta` | No |
| `game/GameInputController.ts` | 116 | Escucha de puntero/teclado/atrás nativo/visibilidad + funciones puras `exceedsTapTolerance`, `isDoubleTap` | No |
| `game/InteractionMode.ts` | 66 | Transiciones puras de colocar/vender/confirmar | No |
| `game/commands/*` | 403 | Construir, vender, entrenar, activar recompensa (validación y gasto) | No |
| `game/match/*` (DeathResolver, rewardExecution, shield…) | 2.017 | Muertes, CP, rachas, resultado, ataques programados, escudo | No |
| `game/ai/*` | 1.391 | Decisión, snapshot, ejecución, asesor del escudo | No |
| `rendering/BattlefieldView.ts` | 479 | Registro de visuales por `Entity`; sincroniza unidades, estructuras y escudos desde el ECS; devuelve `ExplosionCue` | No |
| `rendering/ProjectileView.ts` | 90 | Dibuja proyectiles desde el ECS (solo lectura) | No |
| `rendering/PlacementGhost.ts` | 90 | Fantasma de colocación, raycast al terreno y límites de la zona | No |
| `rendering/HealthBar.ts` | 52 | Barra de vida 3D (la crea `BattlefieldView`; `GameApplication` no la usa) | No |
| `rendering/battlefieldScene.ts` | 95 | `createBattlefieldTerrain` (con `dispose()`) y `MenuSoldiers` | No |
| `rendering/ThreeRenderCoordinator.ts` | 143 | Escena, cámara, renderer, luces, controles, pools, `dispose()` | No |
| `rendering/ShieldFeedback.ts`, `ShieldRippleView.ts`, `RewardEffectsView.ts` | 68/99/244 | Ondas de la cúpula y dibujo de ataques (leen dominio, no deciden) | No |
| `ui/hud/HudPresenter.ts` | 286 | Lee ECS + `MatchState` y rellena un `HudView` reutilizable | No |
| `platform/HapticFeedback.ts` | 81 | Vibración con Capacitor | No (solo se sigue usando) |

**La lista del encargo era correcta y no exhaustiva:** además de las cinco citadas existen `ShieldFeedback`, `ShieldRippleView`, `RewardEffectsView`, `HudPresenter`, `GameSession`, `GameFrameLoop`, `GameInputController` e `InteractionMode`. **`GameApplication.ts` ya no importa `HealthBar`** (lo hace `BattlefieldView`).

### 3.3 Fronteras que hay que respetar [H, de las pruebas de frontera]

- `game/**` **no** importa `three`, `rendering/`, `ui/` ni `platform/` (`presentationBoundary.test.ts`). Todo lo que se extraiga y toque `three`, el audio o los hápticos **no puede vivir en `game/`**.
- Los ficheros planos de `rendering/` **no** usan `document`, `window` ni `navigator` (salvo `MapCameraController.ts` y `ThreeRenderCoordinator.ts`), no importan módulos que muten el ECS por valor y **nunca** importan `World`. Un módulo que toque `window` o mute el ECS **no puede vivir en `rendering/`**.
- Las vistas de entidad (`BattlefieldView`, `ProjectileView`, `BattlefieldRemains`) no importan `platform/`, audio ni `MapCameraController`.
- `main.ts` no debe alcanzar utilidades de prueba (`testUtilitiesBoundary.test.ts` recorre el grafo desde `main.ts` y exige que `GameApplication.ts` siga en él).
- **Consecuencia [I]:** los módulos de «pegamento» que conectan dominio + render + audio no tienen hoy un lugar permitido salvo junto a `GameApplication.ts`. Hace falta una carpeta nueva (`app/`, propuesta en §9) y, siguiendo la convención del repositorio (R6), una prueba de frontera para ella.

---

## 4. Inventario de responsabilidades

Clasificación: **O** = orquestación (llama a módulos ya especializados), **E** = implementación especializada, **M** = mixta.

| # | Responsabilidad | Qué hace hoy [H] | Estado propio | Depende de | ¿Quién depende? | Tipo | ¿Ya separada? | Dificultad |
|---|---|---|---|---|---|:-:|---|---|
| 1 | Audio sintetizado (`SFX`) | Osciladores/ruido Web Audio para construir, disparar, explosión, silbido, jet, sirena; `init/suspend/resume` | `ctx`, `noiseBuffers` (propio, nada del cierre) | `window` | 15 puntos de llamada en el cierre | **E** | No | **Muy baja** (hoja pura) |
| 2 | Diagnóstico y escenarios de desarrollo | Muestreo por fotograma, `window.__gameDiagnostics` (15 operaciones), escenarios de estrés/partida/combate/recompensas, `?scenario=` | 25 variables propias + lectura de ≈ 12 del cierre | casi todo el cierre | HERRAMIENTAS externas (documentos de rendimiento, T5) | **E** (solo DEV) | No | **Media** (host de lectura + pocos mutadores) |
| 3 | Retroalimentación sensorial de resultados (explosiones, ataques, activación de recompensas, temblor) | Traduce `ExplosionCue`, `StrikeEvent` y resultados de comandos en sonido, hápticos, temblor, explosiones y avisos | `cameraShake` (compartido con fin de partida) | SFX, hápticos, `combatEffects`, cámara, `shieldFeedback` | `updateCombat`, `advanceBattleSimulation`, IA, comandos | **M** (sin estado propio salvo el temblor) | No (el sonido+temblor de explosión está **duplicado** en dos funciones) | Baja–media |
| 4 | Construcción del render y propiedad de sus recursos | `initEngine` crea coordinador, vistas, terreno, fantasma, soldados del menú; `teardownMatch` limpia 4 de ellos; `dispose()` libera solo algunos | ≈ 14 `let` asignados tarde | `ThreeRenderCoordinator` + 8 vistas | todo el cierre | **O** + ciclo de vida | Parcial (las vistas sí; **su ciclo de vida no**) | Media (orden de creación en la escena) |
| 5 | Ciclo de vida de aplicación y partida | `initApp`, `startNewGame`, pausa, salir, `teardownMatch`, fin de partida (temporizadores) | `session`, `frameLoop`, temporizadores, `stats`, banderas del fin | todo | UI, entrada, fotograma | **O** | La máquina de estados sí (`GameSession`) | Alta (toca todo) |
| 6 | Orden del fotograma | `animate` y sus fases (`advanceBattleSimulation`, `advanceRewardStrikes`, `updateCombat`) | `gameplayClockMs`, `lastShieldKey`, `lastPlayerNexusHealth` | ECS, vistas, HUD | — | **O** (es el trabajo de la raíz) | n/a | n/a |
| 7 | Entrada del jugador (gestos, colocar, vender) | `onPointer*`, modo de interacción, fantasma, selección de estructura | `interaction`, `pendingGesture`, `lastFocusTap`, `raycaster`, `mouse` | `InteractionMode`, comandos, `PlacementGhost`, vista, UI, SFX | UI (acciones), HUD (`mode`) | **O** (la lógica pura ya está fuera) | Sí en lo especializado | Media (≈ 12 colaboradores) |
| 8 | Comandos del jugador y su acuse (`trainUnit`, `confirmSale`, construir) | Llama al comando, sincroniza espejo de oro, SFX, aviso, `invalidateRewards` | — | comandos, UI, SFX | UI | **O** | Sí (comandos en `game/commands`) | — |
| 9 | Integración de la IA | Llama a `EnemyAiController`, ejecuta el turno y representa lo aceptado | `enemyAi`, `enemyAIEnabled` | `game/ai`, vista | fotograma | **O** (25 líneas) | Sí | — |
| 10 | HUD y UI | `renderHud` + `hudInput` + avisos; `updateUnlockUI`; enlace de `GameUiPort` | `hudInput`, `hudPresenter` | `HudPresenter`, `GameUiPort` | fotograma, comandos | **O** | Sí (R7) | — |
| 11 | Espejos de oro | `gold`/`enemyGold` + `syncGoldMirrors` | 2 variables | ECS | solo `getFactionGold` | **muerto** (ver §7.3) | — | Muy baja |
| 12 | Desbloqueos | Suscripciones y 6 llamadas a `recordEvent` | `unlockSubscriptions` | `UnlockService` | — | **O** | Sí | **No tocar** (§10.2) |

---

## 5. Acoplamiento por estado compartido [H, script de solo lectura sobre el cierre]

Nº de regiones (de 59) que **referencian** cada variable del cierre (declaración excluida):

| Variable | Regiones | Comentario |
|---|---:|---|
| `battleSimulation` | **21** | ancla de todo lo «por partida»; es `null` fuera de partida y 21 sitios lo comprueban |
| `session` | 16 | consulta de fase en entrada, fotograma, diagnóstico |
| `battlefieldView` | 13 | |
| `gameplayClockMs` | 12 | reloj de juego; `commandContext`, fotograma, colocación |
| `matchState` | 11 | |
| `camera` | 10 | temblor, cinemáticas, picking |
| `interaction` | 9 | entrada + HUD |
| `hudPresenter` | 9 | `invalidateRewards()` tras cada comando |
| `combatEffects` | 8 | |
| `cameraController`, `frameLoop`, `diagnosticsEnabled` | 7 / 6 / 6 | |
| `cameraShake` | 5 | compartida entre explosiones, `updateCombat` y fin de partida |

**Lectura [I]:**

1. El estado **realmente central** son cinco variables (`battleSimulation`, `matchState`, `gameplayClockMs`, `session`, `battlefieldView`). Casi todo lo demás tiene 1–3 usuarios.
2. **El bloque de diagnóstico aporta una parte grande de las menciones** de las variables centrales: 18 de las 55 de `battleSimulation`, 10 de 29 de `battlefieldView`, 9 de 24 de `matchState` y 12 de 19 de `renderer`; además es **una** de las 21 regiones que usan `battleSimulation` (20 funciones con nombre + ese bloque). Sacarlo no solo quita líneas: **reduce el acoplamiento aparente de la aplicación**.
3. **Casi todo el estado por partida cuelga de `battleSimulation`** (null/no null). No hay un objeto «partida activa»; se reparte en: `matchState`, `enemyAi`, `shieldPolicy`, `hudInput`, `stats`, `gameplayClockMs`, `lastPlayerNexusHealth`, `lastShieldKey`, `aiDifficulty`, `cameraShake`, `hqExplodingSequence`, `hqExplodeTimer`, `pendingVictoryState`, `rewardScenarioEntities`, `matchEndTimeout`. Se reinicia en dos sitios (`startNewGame` y `teardownMatch`) sin una lista única.

---

## 6. Orden del fotograma (observado) [H, leyendo `animate`]

Estado `PLAYING`, en este orden exacto:

1. `gameplayClockMs += delta·1000`
2. `cameraController.update(delta)`
3. `runEnemyAIUpdate(delta)` — la IA decide y ejecuta **antes** de avanzar la simulación
4. `advanceBattleSimulation`: `setClockMs(reloj − delta)` → `advance(delta)` → `shieldPolicy.tick` → `drainGeneratedIncome` → proyectiles disparados + SFX de disparo → unidades producidas → ondas de interceptación → impactos (explosiones pesadas) → `projectileView.sync`
5. `advanceRewardStrikes`: `advanceStrikes` (dominio) → ondas/sonido/hápticos de los eventos → `rewardEffectsView.sync`
6. `battlefieldView.syncShields`
7. `refreshPlacementOnShieldChange`
8. `updateCombat`: temblor de cámara → alerta del Nexo (aviso, destello, háptico) → **`renderHud()`** → `deathResolver.resolve` (dominio) → eventos de desbloqueo → `deathsResolved('units')` + señales de explosión → `syncUnitsAndTurrets` → `combatEffects.update` + `shieldRippleView.update` → `deathsResolved('structures')` + señales → `syncStructures` → si el resultado es nuevo, `beginMatchEnding`
9. (solo DEV) `runVisualConsistencyCheck`
10. `renderCoordinator.render(time)` — **en todos los estados**, también `PAUSED`, `GAMEOVER` y `MENU` (en `MENU` la cámara orbita; en `MATCH_ENDING` solo corre `updateMatchEnding`)

Detalles que condicionan cualquier refactor y no deben cambiar [H]:

- **El HUD se pinta antes de resolver las muertes del mismo fotograma** (el comentario del código lo justifica: el aviso crítico del Nexo conserva su propio porcentaje).
- El orden `unidades → efectos → estructuras` de la presentación está fijado por R6 y replicado en `BattlefieldView.test.ts`.
- La presentación (3, 4, 5, 8) está **intercalada** con pasos de dominio: `drain*` de colas, `advanceStrikes`, `resolve`. Una función «solo dominio» que avance un fotograma obligaría a **reordenar** la presentación respecto al dominio (§10.2).

### 6.1 Copias escritas a mano del orden del fotograma [H]

| Copia | Qué reproduce | ¿Prueba a `GameApplication`? |
|---|---|---|
| `dev/shieldParity.test.ts` → `playGameLoop` | La parte de dominio del fotograma (reloj, `setClockMs`, `advance`, `tick`, `resolve`) | **No**: su comentario lo dice («GameApplication itself needs a DOM and WebGL») |
| `game/ai/aiMatchRunner.ts` | Banco de partidas: reloj → IA → `setClockMs` → `advance` → `tick` → `advanceStrikes` → `resolve` | No (y difiere: no hay presentación) |
| `rendering/BattlefieldView.test.ts` → `presentationFrame` | La parte de presentación de `updateCombat` | No |
| `game/match/strikeScenarios.ts` | Bucle propio de ataques | No |

**Consecuencia [I]:** hay **al menos cuatro** copias manuales del orden y **ninguna** vigila al original. Si `animate` cambia de orden, ninguna prueba falla. Los 662 tests protegen los módulos, **no la composición**.

---

## 7. Ciclo de vida, orden de inicialización y limpieza

### 7.1 Orden de inicialización [H]

`initApp` → `initEngine` (crea `ThreeRenderCoordinator`; asigna 14 variables declaradas con `let`; crea `GameInputController` y `attach()`; `menuSoldiers.show()`) → `ui.bindActions` → suscripciones a desbloqueos → `updateUnlockUI` → `new GameFrameLoop(animate)` → `start()`.

- Las funciones del cierre que `initEngine` instala como callbacks usan `frameLoop?.` (opcional) porque `frameLoop` **se asigna después**: dependencia de orden resuelta con `?.`, no con estructura.
- `shieldFeedback` recibe `nexusPosition`, una función que lee `battleSimulation` perezosamente; `setAutoZoomSource` también lee `battleSimulation?.world` perezosamente. Ambas dependen de un **cierre sobre estado futuro**.
- El **orden de creación en la escena** (coordinador → `MenuSoldiers` → `BattlefieldView` → `RewardEffectsView` → `ShieldRippleView` → terreno → `PlacementGhost`) determina el orden de `scene.children`, y por tanto el empate de ordenación del render. **Cualquier extracción de `initEngine` debe conservarlo** [I].

### 7.2 Limpieza y propiedad de recursos [H]

| Recurso | Quién lo crea | Quién lo libera hoy |
|---|---|---|
| `ThreeRenderCoordinator` (renderer, pools, controles, `resize`) | `initEngine` | `dispose()` ✔ |
| `PlacementGhost`, `RewardEffectsView`, `ShieldRippleView` | `initEngine` / modo colocar | `dispose()` ✔ |
| `BattlefieldView` | `initEngine` | `clear()` al desmontar partida; **`dispose()` del runtime no la limpia** ✘ |
| `ProjectileView` | `initEngine` | `clear()` al desmontar; **no en `dispose()`** ✘ |
| `MenuSoldiers` | `initEngine` | `clear()` al empezar partida; **no en `dispose()`** ✘ |
| Terreno (`BattlefieldTerrain.dispose()`) | `initEngine` | **nadie lo llama jamás** (ni siquiera en `dispose()`) ✘ |
| `AudioContext` de `SFX` | primer `SFX.init()` | **nadie** (no hay cierre) ✘ |
| `setTimeout(updateUnlockUI, 700)` de `startNewGame` | `startNewGame` | **no se guarda ni se limpia** ✘ |
| `matchEndTimeout` | `beginMatchEnding` | `teardownMatch` ✔ |
| `window.__gameDiagnostics`, `setInterval` del alimentador de combate | diagnóstico (DEV) | el alimentador sí (`finally`); la propiedad global no |

**Matiz importante [H]:** como `main.ts` no conserva el valor devuelto, `dispose()` **no se ejecuta nunca en producción**. Que esté incompleto no tiene hoy efecto observable; importaría con recarga en caliente, pruebas o una futura salida a otra pantalla. Es un pendiente heredado de R6 («para R8: el `dispose()` del runtime también debería limpiar la vista, los soldados del menú y el terreno») y una cuestión de la regla de `AGENTS.md` §7.5 sobre recursos.

### 7.3 Estado muerto o dudoso [H]

- **Espejos `gold` / `enemyGold`:** se **escriben** en `startNewGame` y `syncGoldMirrors` (5 llamadas), y se **leen** solo en `getFactionGold` como respaldo cuando no hay simulación. `getFactionGold` se lee desde `syncGoldMirrors` (se alimenta a sí misma) y desde la métrica de desarrollo `playerGold`. El HUD lee el ECS (`HudPresenter`). Es decir: **en producción nadie consume el espejo**; solo la métrica de desarrollo `playerGold`, y con un valor obsoleto tras terminar la partida (se actualiza solo al ejecutar comandos).
- **`enemyAIEnabled`** no se restablece en `startNewGame` (solo lo altera el diagnóstico; ya registrado en la auditoría de 2026-11-14 §9).
- **Dos mecanismos de fin de partida** (temporizador de 4 s en `updateMatchEnding` y `setTimeout` de 5 s): conocido y documentado; **no unificar en R8** (cambia tiempos de juego).
- **`render()` en todos los estados**, incluida la pausa: contrario a la preferencia de `AGENTS.md` §7.2 («evitar renderizar de forma continua con el juego en pausa»). Observación previa a R8; **no corregir aquí**.

---

## 8. Qué debe quedarse en `GameApplication`

[R] La raíz de composición debe conservar, porque **es** conexión y no implementación:

1. **La construcción y el cableado** de colaboradores, en un orden legible (`initApp`, `initEngine` o su sustituto).
2. **Las transiciones de ciclo de vida** (`startNewGame`, pausa, salir, `teardownMatch`, fin de partida) y la propiedad del estado **por partida**.
3. **El orden del fotograma** (`animate` y sus fases), con el orden documentado en el propio fichero.
4. **El enrutado** de acciones de la UI y eventos de entrada hacia comandos y modos (`bindActions`, `onPointer*`, `dispatchInteraction`).
5. **El contexto de comandos** (`commandContext`: sesión, reloj, dificultad) y el pegamento HUD (`renderHud`).
6. **La integración de la IA** (25 líneas) y de los **desbloqueos** (sin cambios, §10.2).

Lo que debe **dejar** de estar ahí son las **implementaciones especializadas** (audio, herramientas de desarrollo, traducción de resultados a efectos sensoriales) y la **propiedad dispersa de recursos de render**. Una raíz bien hecha de este juego medirá del orden de **900–1.000 líneas** [I, estimación]; reducirla a unos cientos obligaría a mover pegamento a módulos cuyo único contenido sería una interfaz de anfitrión (§10.4).

---

## 9. Qué se puede extraer (resumen ordenado por beneficio / riesgo)

| Candidato | Líneas movidas | Beneficio | Riesgo | Veredicto |
|---|---:|---|---|---|
| `SFX` → `platform/SoundEffects.ts` | ≈ 185 | Alto en claridad; acoplamiento 0 | Muy bajo | **Hacer** |
| Diagnóstico → `dev/` (observación y muestreo, luego escenarios) | ≈ 650 | El mayor: −33 % de líneas, −acoplamiento aparente | Medio (solo DEV; hay que conservar la eliminación en producción) | **Hacer, en dos tareas** |
| Retroalimentación sensorial → `app/BattleFeedback.ts` | ≈ 150 | Medio; elimina duplicación; añade pruebas de ramas hoy sin prueba | Bajo–medio | **Hacer** |
| Construcción/limpieza del render → `app/PresentationStack.ts` | ≈ 100 | Medio–alto: orden de inicialización explícito, `dispose` completo, −14 `let` tardíos | Medio (orden de escena) | **Hacer** |
| Espejos de oro (borrar) | ≈ 25 | Bajo, pero reduce el anfitrión del diagnóstico | Muy bajo | **Hacer (pequeña, temprana)** |
| Higiene por partida, nombres de fases del fotograma, tipo `Faction` | ± 0 | Legibilidad | Bajo–medio | **Hacer (dentro de `GameApplication`)** |
| Controlador de puntero y colocación | ≈ 190 | Bajo: gran parte es pegamento | Medio (≈ 12 colaboradores) | **No ahora** (§10.4) |
| «Partida activa» (`ActiveMatch`) como objeto único | — | Medio en teoría | **Alto** (toca ≈ 30 regiones) | **No** (§10.4) |
| Módulos «IA», «UI», «ECS»… por categoría | 25–50 c/u | Ninguno | Bajo | **No** (fragmentación) |
| Función de fotograma solo de dominio compartida con el banco y las pruebas | — | Alto en teoría (una sola verdad del orden) | **Alto** (reordena presentación) | **No en R8**; candidata futura con evidencia (§10.4) |

---

## 10. Opinión arquitectónica independiente

### 10.1 ¿Qué responsabilidades están realmente mezcladas?

1. **Audio y diagnóstico dentro de la aplicación** (§2.2): ≈ 42 % del fichero no es de aplicación.
2. **Retroalimentación sensorial mezclada con la orquestación del fotograma** y con lógica duplicada (`createCinematicExplosion` / `playExplosionFeedback` repiten sonido + temblor).
3. **Construcción de recursos de render mezclada con su ciclo de vida disperso** (creación en `initEngine`, limpieza en `teardownMatch`, liberación parcial en `dispose`).
4. **`updateCombat`** combina temblor, alerta del Nexo, HUD, **resolución de muertes (dominio)** y sincronización de presentación: el nombre no dice lo que hace.
5. **Estado por partida sin dueño único** (§5.3).

### 10.2 ¿Qué ya está bien separado y no se debe tocar?

`GameSession`, `GameFrameLoop`, `GameInputController`, `InteractionMode`, comandos, `game/match`, `game/ai`, `BattlefieldView`/`ProjectileView`/`PlacementGhost`, `ThreeRenderCoordinator`, `HudPresenter` y los ficheros de UI (R7). **Tampoco** el sistema de desbloqueos (decisión de producto pendiente, auditoría 2026-11-14 §4.6), el temblor dentro de `MapCameraController` (aplazado en R6 por cambiar la cámara) ni los dos mecanismos de fin de partida.

### 10.3 ¿Qué extracciones dan más beneficio?

En este orden: **diagnóstico** (mayor reducción de tamaño y de acoplamiento aparente), **`SFX`** (la más barata y limpia), **propiedad de los recursos de render** (resuelve los puntos que el encargo señala: orden de inicialización, limpieza, propiedad) y **retroalimentación sensorial** (elimina duplicación y abre pruebas).
Condición no negociable del diagnóstico: el código de desarrollo debe seguir **desapareciendo del paquete de producción** (comprobar con las cadenas de §1.2 tras cada tarea).

### 10.4 ¿Qué extracciones crearían abstracción innecesaria o fragmentación?

- **Controlador de puntero/colocación:** la parte *especializada* (clasificar tap/arrastre/doble toque) ya está fuera como funciones puras; lo que queda son ≈ 35 líneas de estado de gesto y el resto es «modo → comando → acuse». Moverlo exigiría un anfitrión de ≈ 12 miembros (sesión, cámara, vista, comandos, avisos, sonido, estadísticas, desbloqueos, HUD…). Sería **pegamento reubicado**, no encapsulación. Reevaluar en el cierre (R8.9) con el tamaño real que tenga la raíz.
- **`ActiveMatch` / `MatchController` / contexto de juego único:** reescribe el modelo de estado de ≈ 30 regiones a la vez. El beneficio (propiedad explícita) se logra con mucho menos riesgo con la higiene de R8.8: lista única de reinicio, espejo muerto fuera, fases nombradas. Lo desaconsejo para R8.
- **Módulos por categoría** («UI», «IA», «ECS», «Input»): son 12–45 líneas de llamadas; no tienen estado ni reglas propias.
- **Bus de eventos genérico, contenedor de dependencias, clases base:** `AGENTS.md` §2.1 y §8.4 lo desaconsejan, y la auditoría de 2026-11-14 §6 ya lo descartó explícitamente.
- **Convertir el cierre en una clase:** solo cambiaría `x` por `this.x`; sin beneficio y con riesgo de enlazado de `this` en callbacks.
- **Una única función de «un fotograma de dominio»** compartida por el juego, el banco de IA y las pruebas: atractiva (una sola verdad), pero la presentación está intercalada con el dominio (§6). Unificarla **reordena** efectos. No es un refactor que preserve el comportamiento sin una evidencia que hoy no existe. Registrada como idea futura, **fuera de R8**.

### 10.5 ¿Qué está fuertemente acoplado por estado compartido, orden de inicialización o ciclo de vida?

- Las **cinco variables centrales** (§5) y todo lo que cuelga de `battleSimulation`.
- **`cameraShake`**, compartida entre tres funciones y el fin de partida; en una explosión nuclear se **asigna** 4,5 y en las demás se toma el **máximo**: la semántica debe conservarse al mover.
- **`interaction`**, escrita por la entrada y leída por el HUD (`hudInput.mode`).
- El **orden de creación en la escena** y el uso de `frameLoop?.` por asignación tardía (§7.1).
- **Reinicio de partida repartido** en `startNewGame` + `teardownMatch`.

### 10.6 Principales riesgos de tocar esta clase

1. **No hay ninguna prueba que ejecute `createGameRuntime`** [H]: ni una. Una refactorización «verde» (tipado + 662 pruebas) puede aun así alterar el orden del fotograma, un sonido, un háptico, el orden de dibujado o la limpieza, sin que nada falle.
2. El orden del fotograma está **copiado en cuatro sitios** que no vigilan al original (§6.1).
3. El **orden de creación en la escena** puede cambiar sutilmente el dibujado.
4. **Eliminación del código de desarrollo en producción:** una importación mal puesta lo arrastraría al paquete.
5. **Mobile/audio:** `AudioContext` debe seguir creándose en la cadena del gesto del usuario (`SFX.init()` dentro de `startNewGame`); un cambio de sitio de esa llamada puede dejar el audio mudo en iOS/Android. No es comprobable en el portátil.
6. Rendimiento: las guardas de diagnóstico están en bucles calientes.

### 10.7 ¿Organizaría la aplicación de otra forma que la dirección propuesta?

Sí, en cuatro puntos:

1. **Primero la red de seguridad, después las extracciones.** R6 descartó probar el cableado en Node («abstracción innecesaria») y se apoyó en Playwright. Es razonable, pero hoy Playwright era manual y los guiones de T5 se perdieron (`~/t5-work`). Propongo (R8.1) un **banco de caracterización determinista y versionado** (§11) **antes** de mover una sola línea. Lo he probado (§11.2): con un `requestAnimationFrame` manual y un `Math.random` sembrado, **dos ejecuciones dan trazas idénticas**.
2. **Quitar primero lo que no es aplicación** (audio, diagnóstico) en vez de repartir por categorías de responsabilidad: es lo que de verdad infla el fichero y lo que tiene menos acoplamiento con la lógica.
3. **Extraer por propiedad de recursos, no por «tipo de código»** (el render: quién crea, quién limpia, quién libera) en vez de crear «gestores».
4. **No fijar un tamaño objetivo bajo.** El criterio de éxito debe ser: ninguna implementación especializada en la raíz, propiedad de recursos completa, orden del fotograma explícito y documentado, y ninguna regresión observable. Mi estimación es ≈ 900–950 líneas.

### 10.8 Qué evitar explícitamente durante R8

- Cambiar el **orden del fotograma**, cuándo se pinta el HUD respecto a la resolución de muertes, o el orden `unidades → efectos → estructuras`.
- Mover la resolución de muertes al paso fijo ni tocar los dos mecanismos de fin de partida.
- Tocar `game/**`, `HudPresenter`, `GameUI`, `MapCameraController` o el sistema de desbloqueos.
- Crear un bus de eventos, un contenedor de inyección, una clase base, un «Manager» o un `ActiveMatch`.
- Renombrar o cambiar la forma de `window.__gameDiagnostics` (la usan los procedimientos de medición).
- «Optimizar» rendimiento o corregir observaciones previas (cúpula recortada en vertical O1, pico de IA O2, render en pausa, `chunk > 500 kB`).
- Declarar un cambio como «preserva el comportamiento» solo porque compila o pasan las 662 pruebas.

---

## 11. Pruebas, cobertura y estrategia de validación

### 11.1 Cobertura actual [H]

- **75 ficheros de prueba, 662 pruebas.** Cubren módulos extraídos: ECS, comandos, `game/match`, IA, vistas (`BattlefieldView`, `ProjectileView`, `PlacementGhost`, `RewardEffectsView`…), `HudPresenter`, `GameSession`, `GameFrameLoop`, la parte pura de `GameInputController`, `InteractionMode`, `HapticFeedback`, el diagnóstico (`MetricRing`, `DiagnosticsOverlay`, opciones, censo, consistencia visual) y las **fronteras** (`presentationBoundary`, `testUtilitiesBoundary`, …).
- **Sin ninguna prueba:** `GameApplication.ts` (ni siquiera importable en Node para ejecutarse: necesita `window`/WebGL), `SFX`, el cableado de hápticos, los manejadores de puntero, el ciclo de vida, el fin de partida, el orden del fotograma, `window.__gameDiagnostics`.
- **Rendimiento:** referencias R0/R7 y el informe T5 (navegador y Node). **Dispositivo físico: pendiente.**

### 11.2 Viabilidad del banco de caracterización [H, prueba de concepto fuera del repositorio]

Experimento realizado en esta sesión (solo lectura; `vite dev` en un puerto temporal, ya detenido; guiones en `/tmp`, **no** en el repositorio):

| Intento | Resultado |
|---|---|
| Reloj falso de Playwright (`page.clock.install` + `run_for`) | **No determinista**: dos ejecuciones dieron `playerGold` 216,99… y 215,67… y distinto número de fotogramas (la entrega de `rAF` se entrelaza con el render real) |
| `requestAnimationFrame` sustituido por un avance manual (`__step(n)`) + `Math.random` sembrado, con el juego real en `?diagnostics=1` | **Determinista**: dos ejecuciones de 300 fotogramas dieron trazas **idénticas** (entidades, oro fraccionario `224,8333…`, vida del Nexo, construcciones de la IA) en 17 s por ejecución con WebGL por software (SwiftShader, 480×270) |

**Lecciones para quien lo construya** (también en el traspaso): `wait_for_function` de Playwright sondea con `rAF` por defecto y se cuelga si `rAF` es manual → usar `polling=100`; `page.evaluate("window.__p = promesa")` **espera** la promesa → terminar la expresión con `; 0`; el reloj falso de Playwright no basta; los temporizadores (`setTimeout`/`setInterval`: fin de partida a 5 s, 700 ms de desbloqueos, alimentador del escenario de combate) también hay que controlarlos; evaluar cientos de fotogramas en una sola llamada hace que el navegador se ahogue (lotes de ≈ 20).

**Qué cubriría [I]:** efectos observables de principio a fin con el juego real: censo de entidades, oro/CP/vida cada N fotogramas, texto del HUD, avisos, registro de llamadas a `AudioContext` y a `navigator.vibrate`, `renderer.info`, geometrías/texturas tras varias partidas, huella de capturas del lienzo. **Qué no cubriría:** GPU real, móvil, rendimiento, forma de onda del audio, y el orden *interno* entre dos pasos que no cambie nada observable.

### 11.3 Estrategia por tipo de cambio

| Cambio | Evidencia mínima exigida |
|---|---|
| Traslado literal de código (`SFX`, diagnóstico) | `git diff --color-moved` mostrando solo traslado + tipado + banco de caracterización idéntico + eliminación en producción comprobada |
| Cambio que toca producción (retroalimentación, render) | Lo anterior + pruebas de Node con dobles de las ramas hoy sin prueba + huella de capturas |
| Cambio en bucle caliente (guardas de diagnóstico) | Lo anterior + batería de rendimiento A/B en la **misma sesión** (T5 demostró que la variación entre ejecuciones supera la diferencia entre versiones) |
| Audio / táctil / orientación | Comprobación en teléfono: **la hace el usuario**; no se afirmará validado sin ella |

### 11.4 Huecos que quedarán abiertos aunque todo salga bien

- Sin validación en **dispositivo físico** (audio en iOS/Android, gestos, orientación, 10 minutos de sesión).
- El banco usa **WebGL por software**: las huellas de captura solo valen para el mismo Chrome y las mismas opciones; se comparan antes/después **en la misma máquina y sesión**.
- Orden interno entre pasos sin efecto observable.

---

## 12. Pendientes heredados: qué absorbe R8 y qué no

| Pendiente (origen) | Decisión |
|---|---|
| `dispose()` sin limpiar vista, soldados del menú y terreno (R6 §13.7) | **R8.7** |
| Sonido y temblor de explosión duplicados (R6 §13.7) | **R8.6** |
| Lista de categorías de consistencia duplicada (R6 §13.7) | **R8.4** (si es trivial; ver plan) |
| `stats()` asigna memoria en cada fotograma en modo diagnóstico (R6) | **No** (comportamiento de `CombatEffects`/`ProjectilePool`; solo DEV) |
| Espejos `gold`/`enemyGold` (R7/R8) | **R8.2** |
| Extraer `SFX` y hápticos (R1 lo aplazó) | `SFX`: **R8.3**. Hápticos: ya extraídos; solo cambia quién los llama |
| `enemyAIEnabled` no se restablece (auditoría §9) | Solo DEV: **R8.5** lo hace explícito si procede; no cambia producción |
| Dos mecanismos de fin de partida; duración con reloj real; desbloqueos; `render()` en pausa; O1; O2; chunk > 500 kB | **Fuera de R8** |

---

## 13. Limitaciones de esta auditoría

- No se ejecutó el juego con GPU real ni en dispositivo; las cifras de rendimiento citadas son las de documentos anteriores.
- El experimento de determinismo (§11.2) prueba que **es posible**, no que cubra todo: los escenarios completos (combate, recompensas, fin de partida con temporizadores) se construyen en R8.1.
- Las líneas y el reparto por región son aproximados (± 3); los totales de §2.2 son sumas de esos rangos.
- Las estimaciones de tamaño final (≈ 900–950 líneas) son **[I]**, no medidas.
- Graphify no distingue funciones anidadas ni estado de cierre (§3.1): el análisis de acoplamiento se hizo con un script y lectura directa.
