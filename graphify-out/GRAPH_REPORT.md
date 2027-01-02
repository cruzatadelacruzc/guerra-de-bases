# Graph Report - Guerra de bases  (2027-01-01)

## Corpus Check
- 234 files · ~280,843 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 2443 nodes · 5825 edges · 136 communities (121 shown, 15 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 100 edges (avg confidence: 0.72)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ffe81576`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- R8.4 — Diagnóstico (1/2): observación y muestreo — Informe
- strikeScenarios.ts
- CombatEffects
- DeathResolver
- MapCameraController.ts
- dependencies
- SoundEffects
- legacyRewardTimeline.test.ts
- actionBarLayout.ts
- GameHud
- R7 — HUD de combate — diseño
- UnlockManager
- hudFixture.ts
- shield.ts
- rewardSystem.ts
- MapCameraController
- GameUI
- rewardCommand.ts
- InstancedSoldierRenderer
- systems.ts
- BattlefieldView
- aiExecutor.comparison.test.ts
- rewardExecution.ts: scheduleStrike / advanceStrikes / clearStrikes
- enemyAi.ts
- R4 - Comandos compartidos: construir, vender, entrenar y activar recompensas - diseno
- legacyRewardTimeline.ts
- R8.0 — Auditoría arquitectónica de `GameApplication.ts`
- BattlefieldView.test.ts
- GameFrameLoop
- AGENTS.md Project Engineering Guidelines
- Typed ECS World (game/ecs)
- Enemy AI, Orders and Fog Design Spec
- compilerOptions
- Mobile Performance Requirements
- Menu inicial, acordeon de Recompensas y pantalla final - diseno
- ProjectilePool
- HudPresenter.ts
- computeMaxViewDistance
- RewardEffectsView.ts
- Rendering Engine Independence
- r8h.py
- R6 — Separación de la presentación — diseño
- Entity
- DevServer
- DeathResolver.resolve / resolveDeaths
- GameInputActions
- HapticFeedback.ts
- Shared Game Commands (game/commands)
- MetricRing
- 5. Diseño
- UnlockService
- ScrollCues
- MatchState.ts
- DiagnosticsOverlay.ts
- diagnosticsOptions.ts
- ThreeRenderCoordinator.ts
- rewardExecution.comparison.test.ts
- Review Focus
- Fases de implementacion 0a-11
- rewardExecution.test.ts
- constructionBoundary.test.ts
- rewardExecutionBoundary.test.ts
- testUtilitiesBoundary.test.ts
- shieldAdvisor.test.ts
- clampViewToBounds
- setNexusHealth (dev diagnostic)
- contracts.ts
- Review Focus
- 6. Arquitectura
- ActionBar
- shieldParity.test.ts
- Compact Game Over Battle Report
- PlacementGhost
- Recorder
- GameSession
- .update
- BattlefieldView.ts
- presentationBoundary.test.ts
- strikeState.ts
- enemyAi.test.ts
- aiMatchRunner.strikes.test.ts
- README_UNLOCKS Rewards and Unlocks
- enemyAiProfile.ts
- rules
- battlefieldMeshes.test.ts
- 15. Informe de entrega (2026-11-28)
- 5. Tareas pendientes (en orden)
- RewardButtons.ts
- GameUI.ts
- 3. Estado actual (verificado en el código, commit `25946ef`)
- post-commit
- 4. Enfoques considerados
- Strike Timeline (scheduleStrike / advanceStrikes)
- devDependencies
- 7. Pruebas
- GameApplication.ts
- rewardExecution.ts
- shieldAdvisor.ts
- Escudo defensivo · T8 · Informe final
- shieldIntegration.test.ts
- Escudo defensivo · T5 · Informe (build, rendimiento y verificación manual)
- DecisionClock
- post-checkout
- WorldReader
- 6. Tareas
- nexusDamageAlert.ts
- cameraShake.ts
- backdropBlur.ts
- Game
- FakeAudioContext
- R8 — Banco de caracterización determinista
- R8.1 — Banco de caracterización determinista — Informe
- CombatEffects.ts
- InstancedSoldierRenderer.ts
- R8 — Traspaso acumulado
- R8.3 — `SFX` → `platform/SoundEffects.ts` — Informe
- HudPresenter
- R8.N — <título de la tarea> — Informe
- disposeObjectResources
- FactionStrip.ts
- StrikeAim
- Match Layer (game/match)
- battlefieldScene.ts
- require-graphify.sh
- scripts
- Remote
- oxlint-tsgolint
- typescript
- HealthBar
- R8.2 — Borrar los espejos de oro muertos — Informe
- Data-oriented ECS Architecture
- package.json

## God Nodes (most connected - your core abstractions)
1. `Entity` - 123 edges
2. `Faction` - 89 edges
3. `COMPONENTS` - 50 edges
4. `World` - 49 edges
5. `MapCameraController` - 46 edges
6. `Position` - 41 edges
7. `BattlefieldView` - 40 edges
8. `BattleSimulation` - 38 edges
9. `CombatEffects` - 37 edges
10. `MatchState` - 33 edges

## Surprising Connections (you probably didn't know these)
- `Bombardment Reward (airstrike_temp)` --conceptually_related_to--> `Strike Timeline (scheduleStrike / advanceStrikes)`  [AMBIGUOUS]
  README_UNLOCKS.md → README.md
- `DecisionClock` --semantically_similar_to--> `Fixed-step Simulation with Accumulator`  [INFERRED] [semantically similar]
  README.md → AGENTS.md
- `GameSession / GameFrameLoop / GameInputController` --implements--> `Fixed-step Simulation with Accumulator`  [INFERRED]
  README.md → AGENTS.md
- `R4 Shared Commands` --implements--> `Shared Game Commands (game/commands)`  [INFERRED]
  docs/audits/2026-11-14-auditoria-responsabilidades.md → README.md
- `Bounded Combat Effect Pools` --semantically_similar_to--> `Non-shared Health Bar and Tank/Building Meshes`  [INFERRED] [semantically similar]
  README.md → docs/performance/2026-11-14-referencia-rendimiento.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **R0-R8 Refactor Roadmap Phases** — docs_audits_2026_11_14_auditoria_responsabilidades_r0, docs_audits_2026_11_14_auditoria_responsabilidades_r1, docs_audits_2026_11_14_auditoria_responsabilidades_r2, docs_audits_2026_11_14_auditoria_responsabilidades_r3, docs_audits_2026_11_14_auditoria_responsabilidades_r4, docs_audits_2026_11_14_auditoria_responsabilidades_r5, docs_audits_2026_11_14_auditoria_responsabilidades_r6, docs_audits_2026_11_14_auditoria_responsabilidades_r7, docs_audits_2026_11_14_auditoria_responsabilidades_r8 [EXTRACTED 1.00]
- **Commands Shared by Player and AI** — readme_game_commands, readme_buildstructure, readme_sellstructure, readme_trainunit, readme_activatereward, readme_executeenemyturn [EXTRACTED 1.00]
- **Reward Strike Pipeline (activate, schedule, advance, draw)** — readme_activatereward, readme_reward_execution, readme_matchstate, readme_rewardeffectsview, readme_deathresolver [INFERRED 0.85]
- **Legacy Transcription + Differential Comparison Pattern** — docs_superpowers_plans_2026_11_14_r3_capa_de_partida_legacydeathreference, docs_superpowers_plans_2026_11_14_r3_capa_de_partida_differential_test, docs_superpowers_plans_2026_11_20_r4_comandos_compartidos_legacy_strategy, docs_superpowers_plans_2026_11_20_r4_comandos_compartidos_aimatchrunner, docs_superpowers_plans_2026_11_20_r5_recompensas_en_el_reloj_de_juego_legacy_reward_timeline, docs_superpowers_plans_2026_11_20_r5_recompensas_en_el_reloj_de_juego_strike_scenarios [INFERRED 0.85]
- **Shared Game Commands for Player and AI (R4)** — docs_superpowers_plans_2026_11_20_r4_comandos_compartidos_commandcontext, docs_superpowers_plans_2026_11_20_r4_comandos_compartidos_placement, docs_superpowers_plans_2026_11_20_r4_comandos_compartidos_structurecommands, docs_superpowers_plans_2026_11_20_r4_comandos_compartidos_trainunit, docs_superpowers_plans_2026_11_20_r4_comandos_compartidos_activatereward, docs_superpowers_plans_2026_11_20_r4_comandos_compartidos_executeenemyturn [EXTRACTED 1.00]
- **Domain Strike Execution Pipeline (R5)** — docs_superpowers_plans_2026_11_20_r4_comandos_compartidos_activatereward, docs_superpowers_plans_2026_11_20_r5_recompensas_en_el_reloj_de_juego_schedulestrike, docs_superpowers_plans_2026_11_20_r5_recompensas_en_el_reloj_de_juego_strike_timeline, docs_superpowers_plans_2026_11_20_r5_recompensas_en_el_reloj_de_juego_advancestrikes, docs_superpowers_plans_2026_11_20_r5_recompensas_en_el_reloj_de_juego_strikeevent, docs_superpowers_plans_2026_11_20_r5_recompensas_en_el_reloj_de_juego_reward_effects_view [EXTRACTED 1.00]
- **Extraccion de reglas de GameApplication al dominio sin Three.js (R3-R5)** — docs_superpowers_specs_2026_11_14_r3_capa_de_partida_design_death_resolver, docs_superpowers_specs_2026_11_20_r4_comandos_compartidos_design_structure_commands, docs_superpowers_specs_2026_11_20_r4_comandos_compartidos_design_reward_command, docs_superpowers_specs_2026_11_20_r4_comandos_compartidos_design_shield, docs_superpowers_specs_2026_11_20_r5_recompensas_en_el_reloj_de_juego_design_reward_execution, docs_superpowers_specs_2026_11_14_ia_enemiga_ordenes_niebla_design_gameapplication [INFERRED 0.85]
- **Patron de referencia heredada + comparacion determinista antes de tocar produccion** — docs_superpowers_specs_2026_11_14_r3_capa_de_partida_design_legacy_death_reference, docs_superpowers_specs_2026_11_20_r4_comandos_compartidos_design_legacy_enemy_executor, docs_superpowers_specs_2026_11_20_r5_recompensas_en_el_reloj_de_juego_design_legacy_reward_timeline, docs_superpowers_specs_2026_11_20_r5_recompensas_en_el_reloj_de_juego_design_reward_comparison [INFERRED 0.85]
- **Pruebas de frontera de modulos y bundle** — docs_superpowers_specs_2026_11_20_r4_comandos_compartidos_design_construction_boundary_test, docs_superpowers_specs_2026_11_20_r5_recompensas_en_el_reloj_de_juego_design_reward_execution_boundary_test, docs_superpowers_specs_2026_11_20_r5_recompensas_en_el_reloj_de_juego_design_test_utilities_boundary_test, docs_superpowers_specs_2026_11_20_r4_comandos_compartidos_design_place_diagnostic_structure [INFERRED 0.85]

## Communities (136 total, 15 thin omitted)

### Community 0 - "R8.4 — Diagnóstico (1/2): observación y muestreo — Informe"
Cohesion: 0.13
Nodes (14): 1. Alcance, 2. Investigación, 3. Implementación, 4. Ficheros cambiados, 5. Decisiones y motivo, 6. Verificación, 7. Problemas abiertos y observaciones, 8. Para el siguiente agente (+6 more)

### Community 1 - "strikeScenarios.ts"
Cohesion: 0.14
Nodes (27): activate(), addBuilding(), addUnit(), AI_HEADING, createStrikeWorld(), livingHealth(), livingTargets(), pausedSixty() (+19 more)

### Community 3 - "DeathResolver"
Cohesion: 0.05
Nodes (55): decideEnemyTurn, DecisionClock, Double updateEnemyAI Execution Fix, EnemyAiCommand (build / train / activateReward), EnemyAiController, EnemyAiProfile / ENEMY_AI_PROFILES, EnemyAiSnapshot, executeEnemyAiTurn / buildEnemyAiSnapshot (GameApplication, R2) (+47 more)

### Community 4 - "MapCameraController.ts"
Cohesion: 0.06
Nodes (44): ActionFrame, AZIMUTH_RANGE, DragGesture, FitDistanceOptions, FOCUS_FAR_DISTANCE, FOCUS_NEAR_DISTANCE, FOCUS_TOGGLE_THRESHOLD, FocusAnimation (+36 more)

### Community 5 - "dependencies"
Cohesion: 0.13
Nodes (15): @capacitor/android, @capacitor/app, @capacitor/core, @capacitor/haptics, @fontsource/orbitron, @fontsource/rajdhani, dependencies, @capacitor/android (+7 more)

### Community 6 - "SoundEffects"
Cohesion: 0.11
Nodes (8): AudioWindow, createSoundEffects(), SoundEffects, createRecorder(), RejectingContext, setup(), stubWindow(), toneEffects

### Community 7 - "legacyRewardTimeline.test.ts"
Cohesion: 0.27
Nodes (10): activateAt(), AI_HEADING, AIM, assertAirStrike(), DIFFICULTIES, firstFrameReaching(), frameEndSeconds(), run() (+2 more)

### Community 8 - "actionBarLayout.ts"
Cohesion: 0.16
Nodes (16): ActionBarLayout, BAR_GAP, CATEGORY_WIDTH, DIVIDER_WIDTH, EVERY_GROUP_FOLDED, expandedWidth(), fixedBarWidth(), foldedWidth() (+8 more)

### Community 9 - "GameHud"
Cohesion: 0.09
Nodes (12): browserScheduler, CountUpAnimator, CountUpTarget, countValueAt(), easeOutCubic(), formatClockDuration(), FrameScheduler, parseClockDuration() (+4 more)

### Community 10 - "R7 — HUD de combate — diseño"
Cohesion: 0.18
Nodes (10): 10. Fuera de alcance, 11. Riesgos de regresión, 12. Orden de trabajo (para el plan), 13. Decisiones del autor (a revisar por el usuario), 14. Lo que queda para quien implemente, 1. Intención, 2. Decisiones del usuario (2026-11-22), 8. Rendimiento (+2 more)

### Community 11 - "UnlockManager"
Cohesion: 0.06
Nodes (22): README Guerra de Bases, web/index.html Document Shell, #app Root Container, PWA Manifest and Icons, createGameDiagnostics(), DiagnosticsObservation, GameDiagnostics, ActiveTemporaryUnlock (+14 more)

### Community 12 - "hudFixture.ts"
Cohesion: 0.08
Nodes (19): actions, bar, barracks, calls, controls, enemyStrip, fakeActions, hint (+11 more)

### Community 13 - "shield.ts"
Cohesion: 0.09
Nodes (33): readShieldSituation(), unitOf(), DamageResult, applyImpact(), ShieldFrameWindow, ActiveShield, activeShieldOf(), activeShieldZones() (+25 more)

### Community 14 - "rewardSystem.ts"
Cohesion: 0.09
Nodes (29): AIR_STRIKE_BOMB_OFFSETS, AIR_STRIKE_RUN_HALF_LENGTH, AIR_STRIKE_SPEED, ARTILLERY_IMPACT_OFFSETS, ARTILLERY_LAUNCH_DELAY_SECONDS, ARTILLERY_SALVO_INTERVAL_SECONDS, artilleryStrikeDurationSeconds(), countStrikeHits() (+21 more)

### Community 15 - "MapCameraController"
Cohesion: 0.12
Nodes (4): angleDelta(), focusDistanceFor(), MapCameraController, zoomTowardPoint()

### Community 16 - "GameUI"
Cohesion: 0.10
Nodes (5): GameActions, MissionSettings, GameUI, isGroup(), actionHint()

### Community 17 - "rewardCommand.ts"
Cohesion: 0.09
Nodes (48): buildEnemyAiSnapshot(), EnemyCommandOutcome, executeEnemyTurn(), enemyBarracks(), checkMatchPlaying(), CommandContext, CommandResult, MatchNotPlaying (+40 more)

### Community 19 - "systems.ts"
Cohesion: 0.11
Nodes (24): overlapsOwnStructure(), BattleSimulation, SIMULATION_PHASES, SimulationPhase, SimulationProfiler, ComponentName, SoldierKind, SimulationShield (+16 more)

### Community 21 - "aiExecutor.comparison.test.ts"
Cohesion: 0.17
Nodes (11): BASELINE, CONTROL, CURRENT, CURRENT_STRATEGY, DIFFICULTIES, AiTurnRecord, enemyStructures(), isAlive() (+3 more)

### Community 22 - "rewardExecution.ts: scheduleStrike / advanceStrikes / clearStrikes"
Cohesion: 0.16
Nodes (20): Acoplamiento: dano de recompensas aplicado por el efecto visual, matchHarness.ts (utilidad de pruebas), Decision 1: procesar muertes por fotograma (no en el paso fijo), legacyEnemyExecutor.ts + comparacion con semilla fija, R5 - Recompensas independientes de las animaciones - diseno, aiMatchRunner opcion strikes (por defecto apagada), applyRewardDamage (match/shield.ts), Opcion A: avance por fotograma con gameplayClockMs (+12 more)

### Community 23 - "enemyAi.ts"
Cohesion: 0.17
Nodes (19): BUILD_ORDER, decideEnemyTurn(), EnemyAiSnapshot, EnemyAiStatus, EnemyAiTargets, EnemyAiTurn, IdleFactory, REWARD_OPTIONS (+11 more)

### Community 24 - "R4 - Comandos compartidos: construir, vender, entrenar y activar recompensas - diseno"
Cohesion: 0.24
Nodes (15): MatchState (CP, rachas, contadores, outcome), R4 - Comandos compartidos: construir, vender, entrenar y activar recompensas - diseno, Atomicidad: validar todo antes de la primera escritura, Enfoque C descartado: bus de comandos en el paso fijo, CommandContext + checkMatchPlaying, executeEnemyAiTurn / executeEnemyTurn, GameSession (MENU, PLAYING, PAUSED, MATCH_ENDING, GAMEOVER), Opcion A: mismos comandos y validacion para jugador e IA (+7 more)

### Community 25 - "legacyRewardTimeline.ts"
Cohesion: 0.25
Nodes (7): AirStrikeBomb, AirStrikeEffect, ArtilleryEffect, ArtilleryImpact, lerp(), AIR_STRIKE_EFFECTIVE_RADIUS, ARTILLERY_IMPACT_RADIUS

### Community 26 - "R8.0 — Auditoría arquitectónica de `GameApplication.ts`"
Cohesion: 0.05
Nodes (37): 10.1 ¿Qué responsabilidades están realmente mezcladas?, 10.2 ¿Qué ya está bien separado y no se debe tocar?, 10.3 ¿Qué extracciones dan más beneficio?, 10.4 ¿Qué extracciones crearían abstracción innecesaria o fragmentación?, 10.5 ¿Qué está fuertemente acoplado por estado compartido, orden de inicialización o ciclo de vida?, 10.6 Principales riesgos de tocar esta clase, 10.7 ¿Organizaría la aplicación de otra forma que la dirección propuesta?, 10.8 Qué evitar explícitamente durante R8 (+29 more)

### Community 27 - "BattlefieldView.test.ts"
Cohesion: 0.09
Nodes (14): advanceUntilProduced(), instancedBatch(), kill(), produce(), setup(), soldierBody(), soldierHealthFill(), createBattlefieldTestView() (+6 more)

### Community 28 - "GameFrameLoop"
Cohesion: 0.14
Nodes (5): browserScheduler, FrameScheduler, FrameTiming, GameFrameLoop, TestScheduler

### Community 29 - "AGENTS.md Project Engineering Guidelines"
Cohesion: 0.18
Nodes (17): AGENTS.md Project Engineering Guidelines, Definition of Done, Performance Monitoring and Device Testing, TypeScript-only Application Source, CLAUDE.md (imports AGENTS.md), Responsibilities Audit of GameApplication.ts (2026-11-14), R0 Performance Panel and Baseline, Performance Reference of Current Version (R0) (+9 more)

### Community 30 - "Typed ECS World (game/ecs)"
Cohesion: 0.20
Nodes (11): Fixed-step Simulation with Accumulator, Enemy AI Executed Twice per Frame, BattleSimulation (1/30 s fixed step), createGameRuntime (monolithic closure), Duplicated Values and Rules, R1 Behaviorless Leaves (structures table, SFX, meshes), R2 AI Phase 1 (pure decision, single call), Target Search is Most Expensive ECS System (+3 more)

### Community 31 - "Enemy AI, Orders and Fog Design Spec"
Cohesion: 0.14
Nodes (19): Enemy AI, Orders and Fog Design Spec, Maquina de posturas Desarrollar / Defender / Presionar, EnemyAiSnapshot / aiSnapshot.ts, Criterios de aprobacion por dificultad (Wilson 95 %, 200 partidas), Ordenes globales Mantener posicion / Atacar, Dificultad como calidad de decision, Doble llamada de la IA por fotograma, EnemyAi: decideEnemyTurn (funcion pura) + EnemyAiController (+11 more)

### Community 32 - "compilerOptions"
Cohesion: 0.13
Nodes (14): node, web/src/**/*.ts, compilerOptions, allowImportingTsExtensions, module, moduleResolution, noEmit, noUnusedLocals (+6 more)

### Community 33 - "Mobile Performance Requirements"
Cohesion: 0.20
Nodes (14): Capacitor Lifecycle Conventions, Fewer than 100 Draw Calls Target, InstancedMesh and Object Pooling, Mobile Performance Requirements, R6 BattlefieldView (Entity-indexed visuals), backdrop-filter Blur over WebGL Canvas, Galaxy A05 Bottleneck Experiment (dpr, shockwaves, smoke, blur, bars), Samsung Galaxy A05 Preliminary Readings (+6 more)

### Community 34 - "Menu inicial, acordeon de Recompensas y pantalla final - diseno"
Cohesion: 0.17
Nodes (15): Menu inicial, acordeon de Recompensas y pantalla final - diseno, Animacion de conteo del informe (requestAnimationFrame, ease-out 1.1 s), createRewardIcon (web/src/ui/rewardPresentation.ts), Sustituir capas de CSS superpuestas por un bloque unico por pantalla, DESPLEGAR UNIDADES siempre visible, Pantalla final: INFORME DE BATALLA, GameHud.showGameOver, getStrikePattern (impactos y bombas por dificultad) (+7 more)

### Community 35 - "ProjectilePool"
Cohesion: 0.18
Nodes (3): ProjectileKey, ProjectilePool, ProjectileView

### Community 36 - "HudPresenter.ts"
Cohesion: 0.12
Nodes (24): RewardId, ChipRefs, sameGroups(), STATE_CLASSES, TileRefs, ACTION_CATALOG, ACTION_GROUP_ICON, ACTION_GROUP_LABEL (+16 more)

### Community 37 - "computeMaxViewDistance"
Cohesion: 0.38
Nodes (4): baseAzimuthFor(), computeMaxViewDistance(), elevationForDistance(), viewDirection()

### Community 38 - "RewardEffectsView.ts"
Cohesion: 0.08
Nodes (27): AIR_STRIKE_CRUISE_HEIGHT, AIR_STRIKE_FLIGHT_ARC_HEIGHT, aircraftHeight(), ArcPoint, ARTILLERY_MUZZLE_HEIGHT, ARTILLERY_MUZZLE_SPACING, ballisticPoint(), BOMB_DROP_OFFSET (+19 more)

### Community 39 - "Rendering Engine Independence"
Cohesion: 0.22
Nodes (10): Babylon.js Migration Candidate, Rendering Adapter, Rendering Engine Independence, Three.js (initial rendering engine), Module Boundary Rules, R0-R8 Refactor Roadmap, Run-to-run Timing Variance Lesson, Per-phase Comparisons R1-R5 (+2 more)

### Community 40 - "r8h.py"
Cohesion: 0.18
Nodes (30): Namespace, archive_revision(), category_verdicts(), cmd_check(), cmd_determinism(), cmd_list(), cmd_mutate(), cmd_record() (+22 more)

### Community 41 - "R6 — Separación de la presentación — diseño"
Cohesion: 0.05
Nodes (43): 10. Riesgos, 11. Para el plan (lo deja abierto el diseño), 12. Decisiones aprobadas por el usuario (2026-11-21), 13.1 Commits, 13.2 Pruebas y comprobaciones, 13.3 Navegador (§6.2 y comprobaciones añadidas por las revisiones), 13.4 Recursos, 13.5 Medición (+35 more)

### Community 42 - "Entity"
Cohesion: 0.10
Nodes (28): AiRunRewardMetrics, AiRunState, ExecutedCommand, EnemyAiCommand, StrikeProtectionContext, BuildingKind, Entity, Faction (+20 more)

### Community 43 - "DevServer"
Cohesion: 0.11
Nodes (14): browser_script(), DevServer, free_port(), Path, R8 characterization harness: driver library. Runs the REAL application…, `vite dev` for a repository root (the repo itself, or an isolated copy)., hud_frames(), main() (+6 more)

### Community 44 - "DeathResolver.resolve / resolveDeaths"
Cohesion: 0.18
Nodes (13): BattleSimulation (paso fijo 1/30 s), R3 - Capa de partida: muertes, puntos de combate, rachas y resultado - diseno, beginMatchEnding / hqExplodingSequence, Reglas de CP: soldado 1, tanque 3, torreta 4, generador 4, barraca 6, Nexo 0, DeathResolver.resolve / resolveDeaths, Caida simultanea de ambos Nexos = derrota, ECS como unica fuente de verdad de vida y ciclo de vida, legacyDeathReference.ts + prueba diferencial (temporal) (+5 more)

### Community 45 - "GameInputActions"
Cohesion: 0.12
Nodes (5): exceedsTapTolerance(), GameInputActions, GameInputController, isDoubleTap(), TapSample

### Community 46 - "HapticFeedback.ts"
Cohesion: 0.18
Nodes (11): createHapticFeedback(), createPlatformVibrate(), HapticFeedback, HapticFeedbackOptions, NEXUS_ALERT_PULSE_GAP_MS, NEXUS_ALERT_PULSE_MS, NEXUS_DESTROYED_DURATION_MS, STRIKE_IMPACT_DURATION_MS (+3 more)

### Community 47 - "Shared Game Commands (game/commands)"
Cohesion: 0.18
Nodes (12): R8 Composition Root, Barracks Single-order Production Queue, buildStructure, decideEnemyTurn (pure AI decision), Enemy AI Module (game/ai), executeEnemyTurn, Shared Game Commands (game/commands), GameApplication.ts (match composition) (+4 more)

### Community 48 - "MetricRing"
Cohesion: 0.22
Nodes (3): MetricRing, MetricSummary, Series

### Community 49 - "5. Diseño"
Cohesion: 0.18
Nodes (11): 5.1 Franja superior, 5.2 Vocabulario de estados, 5.3 Barra de acciones B+, 5.4.1 Botón «atrás» de Android (decisión del usuario), 5.4 Modos: la barra se transforma, 5.5 Venta en dos pasos, 5.6 Recompensas, 5.7 Resalte de estructura (único cambio en `rendering/`) (+3 more)

### Community 51 - "ScrollCues"
Cohesion: 0.27
Nodes (4): getScrollCueState(), ScrollCues, ScrollCueState, ScrollMetrics

### Community 52 - "MatchState.ts"
Cohesion: 0.18
Nodes (11): contextWith(), emptyBattle(), createInitialBattle(), resolverSetup(), createMatchState(), FactionRewardState, spendCombatPoints(), createStrikeTimeline() (+3 more)

### Community 53 - "DiagnosticsOverlay.ts"
Cohesion: 0.21
Nodes (8): count(), DiagnosticsOverlay, DiagnosticsReading, factionLine(), formatDiagnosticsLines(), formatDiagnosticsResult(), thousands(), value()

### Community 54 - "diagnosticsOptions.ts"
Cohesion: 0.43
Nodes (5): DiagnosticsOptions, DiagnosticsScenario, parseDiagnosticsOptions(), readPixelRatio(), readScenario()

### Community 55 - "ThreeRenderCoordinator.ts"
Cohesion: 0.21
Nodes (4): CombatEffectsOptions, RenderCoordinatorOptions, resolvePixelRatio(), ThreeRenderCoordinator

### Community 56 - "rewardExecution.comparison.test.ts"
Cohesion: 0.12
Nodes (20): StrikeImpactRecord, aggregate(), attacked(), byEntity(), compare(), compareIdentity(), forEveryRun(), identity() (+12 more)

### Community 57 - "Review Focus"
Cohesion: 0.12
Nodes (15): Dependencias entre tareas, Después de la Tarea 10: revisión independiente, Global Constraints, R7 — HUD de combate — Plan de implementación, Review Focus, Task 10: Verificación, medición, critique y entrega (§7, §8, §12 T11), Task 1: Dominio — reembolso exportado y productor por unidad (§6.8), Task 2: `InteractionMode` y cancelaciones (§5.4, §5.4.1, §6.3) (+7 more)

### Community 58 - "Fases de implementacion 0a-11"
Cohesion: 0.40
Nodes (6): Fases de implementacion 0a-11, Panel de rendimiento ?diagnostics=1 (fase 0b), Auditoria de responsabilidades (fase 0a), constructionBoundary.test.ts, createBuildableStructure (primitiva ECS en initialBattle.ts), placeDiagnosticStructure (dev/diagnosticStructures.ts, solo desarrollo)

### Community 59 - "rewardExecution.test.ts"
Cohesion: 0.13
Nodes (9): activate(), AirStrike, ArtilleryStrike, ENEMY_AIM, gameplayClock(), PLAYER_AIM, update(), DELTA_SEQUENCES (+1 more)

### Community 60 - "constructionBoundary.test.ts"
Cohesion: 0.40
Nodes (3): ALLOWED, SOURCE_ROOT, TEST_UTILITIES

### Community 62 - "testUtilitiesBoundary.test.ts"
Cohesion: 0.50
Nodes (4): reachableModules(), relativeSpecifiers(), SOURCE_ROOT, TEST_UTILITIES

### Community 63 - "shieldAdvisor.test.ts"
Cohesion: 0.11
Nodes (20): createShieldMemory(), RESERVE_BAN_SECONDS, RESERVE_MAX_SECONDS, ShieldAdvice, ShieldUnit, advise(), AiState, attackingExposed() (+12 more)

### Community 64 - "clampViewToBounds"
Cohesion: 0.33
Nodes (5): axisCorrection(), clampViewToBounds(), measureViewBox(), assertViewInsideMap(), viewBoxOf()

### Community 70 - "contracts.ts"
Cohesion: 0.09
Nodes (7): BuildingType, Difficulty, GameOverSummary, GameUiPort, RewardId, UnitType, UnlockView

### Community 71 - "Review Focus"
Cohesion: 0.13
Nodes (14): Dependencias entre tareas, Después de la Tarea 8: revisión independiente, Global Constraints, R6 — Separación de la presentación — Plan de implementación, Resumen para quien ejecuta (detalle en el diseño), Review Focus, Task 1: `WorldReader` y prueba de límites (solo tipos y pruebas), Task 2: Fábricas de mallas, barras de vida y restos (movimiento literal) (+6 more)

### Community 72 - "6. Arquitectura"
Cohesion: 0.22
Nodes (9): 6.1 Presentador del HUD, 6.2 Catálogo de presentación, 6.3 `InteractionMode`, 6.4 Componentes DOM, 6.5 `GameUiPort`, 6.6 CSS, 6.7 Dependencias, 6.8 Cambios en el dominio (+1 more)

### Community 73 - "ActionBar"
Cohesion: 0.25
Nodes (6): ActionBar, controlKey(), element(), labelledButton(), producerChip(), HudView

### Community 74 - "shieldParity.test.ts"
Cohesion: 0.11
Nodes (19): playAi(), Bases, GAME_AI, NEXUS_Z, OTHER, Outcome, playAiRunner(), playGameLoop() (+11 more)

### Community 75 - "Compact Game Over Battle Report"
Cohesion: 0.25
Nodes (11): Plan: Menú inicial, acordeón de Recompensas y pantalla final, parseClockDuration / formatClockDuration, Compact Game Over Battle Report, CountUpAnimator, Main-menu and Game-over CSS Extraction, getRewardFacts, prefers-reduced-motion Handling, Golden Rewards Accordion (RECOMPENSAS DE COMBATE) (+3 more)

### Community 77 - "Recorder"
Cohesion: 0.22
Nodes (22): AssertionError, build(), expect(), press_action(), R8 characterization harness: scenarios. Every scenario drives the REAL…, The AI plays alone against an idle player: economy, build order, first…, The player builds, trains and sells through the real pointer and HUD paths,…, Artillery and air strike (success), then the two refusal paths. (+14 more)

### Community 79 - ".update"
Cohesion: 0.22
Nodes (4): computeFitDistance(), easeFocus(), measureActionFrame(), advance()

### Community 80 - "BattlefieldView.ts"
Cohesion: 0.08
Nodes (29): countEntities(), createEntityCensus(), createFactionCensus(), EntityCensus, FactionCensus, resetFactionCensus(), DiagnosticsHost, PerformanceWithMemory (+21 more)

### Community 81 - "presentationBoundary.test.ts"
Cohesion: 0.14
Nodes (14): DOM_EXCEPTIONS, ENTITY_VIEWS, EXTRA_PRESENTATION_MODULES, gameFiles, gameUrl, ImportRecord, isForbiddenForEntityView(), isForbiddenForGame() (+6 more)

### Community 82 - "strikeState.ts"
Cohesion: 0.09
Nodes (18): ripplesShown(), ShieldAbsorption, ShieldDamage, Interception, ArtilleryShellState, BombState, StrikeTimeline, DomePoint (+10 more)

### Community 83 - "enemyAi.test.ts"
Cohesion: 0.22
Nodes (9): aboutToNeedTheShield(), decide(), FACTORY, NORMAL, SHORT_FOR_THE_SHIELD, situationFacing(), TARGETS, TARGETS_MET (+1 more)

### Community 84 - "aiMatchRunner.strikes.test.ts"
Cohesion: 0.24
Nodes (8): CURRENT_STRATEGY, setup(), targets, createBase(), createSoldier(), createSoldierFactory(), createStructure(), SOLDIER_PRODUCTION

### Community 85 - "README_UNLOCKS Rewards and Unlocks"
Cohesion: 0.38
Nodes (7): Unlock System Has No Effect, README_UNLOCKS Rewards and Unlocks, Bombardment Reward (airstrike_temp), Helicopter Support Reward, UnlockManager, unlocks.json Definitions, Veteran Armor Unlock

### Community 86 - "enemyAiProfile.ts"
Cohesion: 0.20
Nodes (7): BuildZone, CountRange, ENEMY_AI_PROFILES, SHARED_BUILD_CHANCE, SHARED_BUILD_ZONES, SHARED, ShieldAiParams

### Community 87 - "rules"
Cohesion: 0.12
Nodes (17): categories, correctness, options, typeAware, plugins, rules, no-debugger, no-restricted-properties (+9 more)

### Community 88 - "battlefieldMeshes.test.ts"
Cohesion: 0.19
Nodes (14): createBarracksMesh(), createGeneratorMesh(), createHQMesh(), createNexusShieldVisual(), createTurretMesh(), instantiateBuildingMesh(), SHIELD_DOME_OPACITY, assertMaterial() (+6 more)

### Community 89 - "15. Informe de entrega (2026-11-28)"
Cohesion: 0.25
Nodes (8): 15.1 Qué cambió respecto al diseño aprobado, 15.2 Paso 1: recorrido en el navegador (móvil emulado 390×844 táctil; después 844×390), 15.3 Paso 2: medidas automáticas, 15.4 Paso 3: rendimiento, 15.5 Paso 4: crítica de Impeccable, 15.6 Paso 5: dispositivo real, 15.7 Limitaciones y hallazgos para registrar (no corregidos aquí), 15. Informe de entrega (2026-11-28)

### Community 90 - "5. Tareas pendientes (en orden)"
Cohesion: 0.07
Nodes (26): 0. Cómo usar este documento, 1. Qué se pidió (lo aprobado), 2. Restricciones (no negociables), 3.1 Herramientas: avisos importantes, 3.2 Arquitectura implementada (módulos nuevos y cambios), 3.3 Decisiones de diseño ya tomadas (no reabrir sin motivo), 3.4 Cobertura de tests existente, 3. Estado actual (verificado el 2026-12-13, tras cerrar T4) (+18 more)

### Community 91 - "RewardButtons.ts"
Cohesion: 0.14
Nodes (12): ActionHint, formatSeconds(), compactAmount(), rewardHint(), rewardPill(), RewardButtonState, RewardButtonView, accessibleLabel() (+4 more)

### Community 92 - "GameUI.ts"
Cohesion: 0.14
Nodes (19): getRewardDefinitionForDifficulty(), getStrikePattern(), UnitPresentation, createRewardIcon(), getRewardCategory(), getRewardFacts(), ICON_PATHS, RewardFact (+11 more)

### Community 93 - "3. Estado actual (verificado en el código, commit `25946ef`)"
Cohesion: 0.40
Nodes (5): 3.1 Componentes y comunicación, 3.2 Problemas de usabilidad (medidos con Playwright y dos critiques de Impeccable), 3.3 Lecciones de la maqueta B+ (critique del prototipo), 3.4 Problemas técnicos, 3. Estado actual (verificado en el código, commit `25946ef`)

### Community 94 - "post-commit"
Cohesion: 0.40
Nodes (4): post-commit script, GRAPHIFY_CHANGED, GRAPHIFY_REBUILD_LOG, PYTHONHASHSEED

### Community 95 - "4. Enfoques considerados"
Cohesion: 0.50
Nodes (4): 4.1 Navegación inferior, 4.2 Presentación de los modos, 4.3 Venta, 4. Enfoques considerados

### Community 96 - "Strike Timeline (scheduleStrike / advanceStrikes)"
Cohesion: 0.40
Nodes (6): R5 Reward Execution on Game Clock, Reward Damage Tied to Visual Animation, activateReward, legacyRewardTimeline Reference Tests, MatchState, Strike Timeline (scheduleStrike / advanceStrikes)

### Community 97 - "devDependencies"
Cohesion: 0.11
Nodes (19): autoprefixer, @capacitor/cli, husky, oxlint, devDependencies, autoprefixer, @capacitor/cli, husky (+11 more)

### Community 98 - "7. Pruebas"
Cohesion: 0.50
Nodes (4): 7.1 Node (`tsx --test`), 7.2 Navegador, 7.3 Dispositivo real, 7. Pruebas

### Community 99 - "GameApplication.ts"
Cohesion: 0.07
Nodes (48): placeDiagnosticStructure(), AiRunMetrics, BUILD_ZONE, PlacementRejection, RewardRejection, BuildableStructureKind, NEXUS_HEALTH, STRUCTURE_CLEARANCE (+40 more)

### Community 100 - "rewardExecution.ts"
Cohesion: 0.11
Nodes (30): apexHeightFor(), bombPoint(), muzzleOrigin(), advanceStrikes(), bombAlongTrack(), compareDue(), FALLBACK_DAMAGE, interceptAlongArc() (+22 more)

### Community 101 - "shieldAdvisor.ts"
Cohesion: 0.20
Nodes (25): adviseShield(), adviseSimple(), benefitAt(), centroid(), clearReservation(), combatStrength(), CP_PRESERVE_MARGIN, defenseHolds() (+17 more)

### Community 102 - "Escudo defensivo · T8 · Informe final"
Cohesion: 0.13
Nodes (14): 10. Trabajo diferido: no implementado [R, T7], 1. Comportamiento implementado [R, cubierto por la suite V], 2. Archivos y módulos cambiados, 3. Arquitectura y dependencias, 4. Tests [V], 5. Typecheck y build [V], 6. Artillería y bombardeo integrados, ambas direcciones [V], 7. IA y gestión de recursos (+6 more)

### Community 103 - "shieldIntegration.test.ts"
Cohesion: 0.08
Nodes (21): AirStrike, Arena, baseOf(), castAirStrike(), CENTRE, contextOf(), eventsOf(), FIRST_STRIKE (+13 more)

### Community 104 - "Escudo defensivo · T5 · Informe (build, rendimiento y verificación manual)"
Cohesion: 0.17
Nodes (11): Bundle (frente a HEAD, construido aparte con `git archive`), Escudo defensivo · T5 · Informe (build, rendimiento y verificación manual), Estado del repositorio al cerrar T5, Observaciones y problemas abiertos (no corregidos, fuera de alcance), Para continuar en otra sesión, Pendiente en dispositivo: mediciones de rendimiento (requieren al usuario), Pruebas por escenario (A = automática, N = navegador, D = medición o registro por escenario en dispositivo real), Rendimiento (batería R7: combate 4 barracas/bando, 10 s + 30 s, 2 ejecuciones, `HEAD` y árbol de trabajo alternados en la misma sesión) (+3 more)

### Community 106 - "post-checkout"
Cohesion: 0.50
Nodes (3): post-checkout script, GRAPHIFY_REBUILD_LOG, PYTHONHASHSEED

### Community 107 - "WorldReader"
Cohesion: 0.27
Nodes (3): writesThroughAReaderDoNotCompile(), WorldReader, createTankMesh()

### Community 108 - "6. Tareas"
Cohesion: 0.10
Nodes (19): 1. Objetivo, 2. Arquitectura propuesta (pendiente de aprobación), 3. Decisiones (D1–D7 **aprobadas** por el usuario el 2026-12-21, con las salvaguardas arquitectónicas discutidas), 4. Reglas globales (valen para todas las tareas), 5. Verificación estándar (V-std), 6. Tareas, 7. Dependencias entre tareas, 8. Protocolo de documentación al terminar CADA tarea (+11 more)

### Community 109 - "nexusDamageAlert.ts"
Cohesion: 0.33
Nodes (3): createNexusDamageAlert(), NEXUS_DAMAGE_ALERT_COOLDOWN_MS, NexusDamageAlert

### Community 112 - "Game"
Cohesion: 0.20
Nodes (6): Game, Polls from Python (page timers are virtual) while stepping a few frames per try., A page reload (vite re-optimizing dependencies) would silently restart the…, A real mouse click on the centre of an element (no Playwright actionability…, A real mouse click on the canvas at the screen position of a ground point., One browser session on the real app. Time only moves when `step` is called.

### Community 113 - "FakeAudioContext"
Cohesion: 0.12
Nodes (3): FakeAudioContext, LoggingResizeObserver, VirtualResizeObserver

### Community 114 - "R8 — Banco de caracterización determinista"
Cohesion: 0.13
Nodes (14): 10. Ficheros, 1. Requisitos, 2. Cómo funciona, 3. Comandos, 4. Trazas, línea base y qué es un fallo, 5. `--rev` y `--root`, 6.1 Resultados (`python3 r8h.py mutate --jobs 3`, 2026-12-24), 6.2 Las dos no detectadas: ¿punto ciego o sin efecto? (+6 more)

### Community 115 - "R8.1 — Banco de caracterización determinista — Informe"
Cohesion: 0.14
Nodes (13): 10. Para el siguiente agente, 1. Alcance, 2. Qué se hizo, por sesión, 3. Diagnóstico de la planificación del HUD (resuelto, sin alternativa), 4. Línea base: la primera se descartó, la vigente es la segunda, 5. Mutaciones, 6. `--rev` y `--root`, 7. Ficheros (+5 more)

### Community 116 - "CombatEffects.ts"
Cohesion: 0.18
Nodes (9): BurningEmitter, CombatEffectStats, FadingLight, ParticleBatch, ParticleKind, ParticleState, ParticleVisual, ShockwaveBatch (+1 more)

### Community 117 - "InstancedSoldierRenderer.ts"
Cohesion: 0.18
Nodes (8): Batch, FactionBatches, IDENTITY_QUATERNION, removeSlot(), SoldierState, UNIT_SCALE, Y_AXIS, ZERO_SCALE

### Community 118 - "R8 — Traspaso acumulado"
Cohesion: 0.15
Nodes (12): 0. Cómo usar este documento, 1. Estado actual (verificado el 2027-01-01), 2. R8.1: lo que existe y cómo usarlo, 3. Decisiones tomadas (no reabrir sin un motivo nuevo y medido), 4. Riesgos conocidos, 5. Problemas y observaciones abiertos (fuera de R8; no corregir), 6. Instrucciones para el siguiente agente, 7. Trampas ya encontradas (ahórrate el tiempo) (+4 more)

### Community 119 - "R8.3 — `SFX` → `platform/SoundEffects.ts` — Informe"
Cohesion: 0.33
Nodes (5): Alcance e implementación, Ficheros, Problemas abiertos, R8.3 — `SFX` → `platform/SoundEffects.ts` — Informe, Verificación

### Community 120 - "HudPresenter"
Cohesion: 0.14
Nodes (11): InteractionEvent, InteractionMode, nextInteractionMode(), NO_INTERACTION, SELLING, confirming, pick, placingGenerator (+3 more)

### Community 121 - "R8.N — <título de la tarea> — Informe"
Cohesion: 0.20
Nodes (9): 1. Alcance, 2. Investigación, 3. Implementación, 4. Ficheros cambiados, 5. Decisiones y motivo, 6. Verificación (resultados reales, no «debería»), 7. Problemas abiertos y observaciones, 8. Para el siguiente agente (+1 more)

### Community 122 - "disposeObjectResources"
Cohesion: 0.23
Nodes (4): disposeObjectResources(), BattlefieldRemains, MAX_BATTLEFIELD_REMAINS, at

### Community 123 - "FactionStrip.ts"
Cohesion: 0.36
Nodes (6): frame(), FactionStrip, SIDE_NAME, formatGold(), formatPercent(), FactionSummaryView

### Community 124 - "StrikeAim"
Cohesion: 0.22
Nodes (4): ScenarioStep, StrikeDriver, ScoredAim, StrikeAim

### Community 125 - "Match Layer (game/match)"
Cohesion: 0.40
Nodes (6): Deaths Processed in Visual Sync Loop, R3 Match Layer (deaths, CP, streaks, outcome), R4 Shared Commands, DeathResolver, Match Layer (game/match), Nexus Shield Rule (shield.ts)

### Community 126 - "battlefieldScene.ts"
Cohesion: 0.19
Nodes (5): createSoldierMesh(), BattlefieldTerrain, createBattlefieldTerrain(), MenuSoldiers, createTerrainGrid()

### Community 128 - "scripts"
Cohesion: 0.15
Nodes (13): scripts, android:add, android:build, android:open, android:sync, build, check, dev (+5 more)

### Community 129 - "Remote"
Cohesion: 0.40
Nodes (4): Just enough of a DevServer for a worker process that only knows the URL., Remote, run_scenario(), summarize()

### Community 133 - "R8.2 — Borrar los espejos de oro muertos — Informe"
Cohesion: 0.20
Nodes (9): 1. Alcance, 2. Comprobaciones previas, 3. Implementación, 4. Ficheros cambiados, 5. Decisiones, 6. Verificación (automática), 7. Pendiente de decisión del usuario, 8. Para el siguiente agente (+1 more)

### Community 134 - "Data-oriented ECS Architecture"
Cohesion: 0.40
Nodes (5): Data-oriented ECS Architecture, Streak System Separated from Rewards, UI and ECS Boundary, GameUiPort, R7 GamePresenter (change-controlled UI)

### Community 136 - "package.json"
Cohesion: 0.40
Nodes (4): name, private, type, version

## Ambiguous Edges - Review These
- `Strike Timeline (scheduleStrike / advanceStrikes)` → `Bombardment Reward (airstrike_temp)`  [AMBIGUOUS]
  README_UNLOCKS.md · relation: conceptually_related_to

## Knowledge Gaps
- **602 isolated node(s):** `Estado de las tareas`, `1. Objetivo`, `2. Arquitectura propuesta (pendiente de aprobación)`, `3. Decisiones (D1–D7 **aprobadas** por el usuario el 2026-12-21, con las salvaguardas arquitectónicas discutidas)`, `4. Reglas globales (valen para todas las tareas)` (+597 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **15 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **What is the exact relationship between `Strike Timeline (scheduleStrike / advanceStrikes)` and `Bombardment Reward (airstrike_temp)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **Why does `README Guerra de Bases` connect `UnlockManager` to `README_UNLOCKS Rewards and Unlocks`, `AGENTS.md Project Engineering Guidelines`, `Typed ECS World (game/ecs)`?**
  _High betweenness centrality (0.165) - this node is a cross-community bridge._
- **Why does `Performance Reference of Current Version (R0)` connect `AGENTS.md Project Engineering Guidelines` to `UnlockManager`, `Enemy AI, Orders and Fog Design Spec`?**
  _High betweenness centrality (0.110) - this node is a cross-community bridge._
- **What connects `Estado de las tareas`, `1. Objetivo`, `2. Arquitectura propuesta (pendiente de aprobación)` to the rest of the system?**
  _602 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `R8.4 — Diagnóstico (1/2): observación y muestreo — Informe` be split into smaller, more focused modules?**
  _Cohesion score 0.13333333333333333 - nodes in this community are weakly interconnected._
- **Should `strikeScenarios.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.13793103448275862 - nodes in this community are weakly interconnected._
- **Should `DeathResolver` be split into smaller, more focused modules?**
  _Cohesion score 0.052525252525252523 - nodes in this community are weakly interconnected._