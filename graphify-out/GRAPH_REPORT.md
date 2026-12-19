# Graph Report - Guerra de bases  (2026-12-19)

## Corpus Check
- 203 files · ~243,914 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 2121 nodes · 5343 edges · 112 communities (99 shown, 13 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 85 edges (avg confidence: 0.76)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ea67fd2e`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- aiMatchRunner.ts
- strikeScenarios.ts
- CombatEffects
- DeathResolver
- MapCameraController.ts
- scripts
- strikeState.ts
- legacyRewardTimeline.test.ts
- ActionBar.ts
- GameHud.ts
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
- visualConsistency.ts
- rewardExecution.ts: scheduleStrike / advanceStrikes / clearStrikes
- enemyAi.ts
- R4 - Comandos compartidos: construir, vender, entrenar y activar recompensas - diseno
- legacyRewardTimeline.ts
- GameFrameLoop
- BattlefieldView.test.ts
- GameApplication.ts
- Enemy AI, Orders and Fog Design Spec
- createGameRuntime (monolithic closure)
- EnemyAi: decideEnemyTurn (funcion pura) + EnemyAiController
- compilerOptions
- Mobile Performance Requirements
- Menu inicial, acordeon de Recompensas y pantalla final - diseno
- createGameRuntime
- hudView.ts
- computeMaxViewDistance
- shieldStrikes.test.ts
- Rendering Engine Independence
- battlefieldScene.ts
- R6 — Separación de la presentación — diseño
- Entity
- HudPresenter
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
- CombatEffects.ts
- rewardExecution.comparison.test.ts
- Review Focus
- Fases de implementacion 0a-11
- rewardExecution.test.ts
- constructionBoundary.test.ts
- rewardExecutionBoundary.test.ts
- testUtilitiesBoundary.test.ts
- GameActions
- clampViewToBounds
- setNexusHealth (dev diagnostic)
- GameUiPort
- Review Focus
- 6. Arquitectura
- ActionBar
- shieldIntegration.test.ts
- Compact Game Over Battle Report
- shieldAdvisor.ts
- backdropBlur.ts
- GameSession
- .update
- initialBattle.ts
- presentationBoundary.test.ts
- DomePoint
- SoundEffects
- BattlefieldView.ts
- README_UNLOCKS Rewards and Unlocks
- nexusDamageAlert.ts
- components.ts
- battlefieldMeshes.test.ts
- 15. Informe de entrega (2026-11-28)
- 5. Tareas pendientes (en orden)
- RewardButtons.ts
- GameUI.ts
- 3. Estado actual (verificado en el código, commit `25946ef`)
- BattlefieldRemains
- 4. Enfoques considerados
- Match Layer (game/match)
- Typed ECS World (game/ecs)
- 7. Pruebas
- aiMatchRunner.strikes.test.ts
- rewardExecution.ts
- adviseShield
- Escudo defensivo · T8 · Informe final
- enemyAiProfile.ts
- Escudo defensivo · T5 · Informe (build, rendimiento y verificación manual)
- EnemyAiController.ts
- R5 - Recompensas independientes de las animaciones - diseno
- FactionStrip.ts
- .#moveTwoFinger
- BattleSimulation.test.ts
- ProjectilePool
- entityCensus.ts

## God Nodes (most connected - your core abstractions)
1. `Entity` - 121 edges
2. `Faction` - 89 edges
3. `World` - 49 edges
4. `COMPONENTS` - 48 edges
5. `MapCameraController` - 46 edges
6. `Position` - 41 edges
7. `BattlefieldView` - 39 edges
8. `CombatEffects` - 37 edges
9. `BattleSimulation` - 36 edges
10. `GameUI` - 33 edges

## Surprising Connections (you probably didn't know these)
- `Bombardment Reward (airstrike_temp)` --conceptually_related_to--> `Strike Timeline (scheduleStrike / advanceStrikes)`  [AMBIGUOUS]
  README_UNLOCKS.md → README.md
- `DecisionClock` --semantically_similar_to--> `Fixed-step Simulation with Accumulator`  [INFERRED] [semantically similar]
  README.md → AGENTS.md
- `Bounded Combat Effect Pools` --semantically_similar_to--> `Non-shared Health Bar and Tank/Building Meshes`  [INFERRED] [semantically similar]
  README.md → docs/performance/2026-11-14-referencia-rendimiento.md
- `Module Boundary Rules` --implements--> `Rendering Engine Independence`  [INFERRED]
  docs/audits/2026-11-14-auditoria-responsabilidades.md → AGENTS.md
- `BattleSimulation (1/30 s fixed step)` --implements--> `Fixed-step Simulation with Accumulator`  [INFERRED]
  docs/audits/2026-11-14-auditoria-responsabilidades.md → AGENTS.md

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

## Communities (112 total, 13 thin omitted)

### Community 0 - "aiMatchRunner.ts"
Cohesion: 0.07
Nodes (37): playAi(), Bases, GAME_AI, NEXUS_Z, OTHER, Outcome, playAiRunner(), playGameLoop() (+29 more)

### Community 1 - "strikeScenarios.ts"
Cohesion: 0.14
Nodes (25): seededRng(), activate(), addBuilding(), addUnit(), AI_HEADING, jitter(), pausedSixty(), s1() (+17 more)

### Community 3 - "DeathResolver"
Cohesion: 0.05
Nodes (55): decideEnemyTurn, DecisionClock, Double updateEnemyAI Execution Fix, EnemyAiCommand (build / train / activateReward), EnemyAiController, EnemyAiProfile / ENEMY_AI_PROFILES, EnemyAiSnapshot, executeEnemyAiTurn / buildEnemyAiSnapshot (GameApplication, R2) (+47 more)

### Community 4 - "MapCameraController.ts"
Cohesion: 0.06
Nodes (44): ActionFrame, AZIMUTH_RANGE, DragGesture, FitDistanceOptions, FOCUS_FAR_DISTANCE, FOCUS_NEAR_DISTANCE, FOCUS_TOGGLE_THRESHOLD, FocusAnimation (+36 more)

### Community 5 - "scripts"
Cohesion: 0.04
Nodes (46): autoprefixer, @capacitor/android, @capacitor/app, @capacitor/cli, @capacitor/core, @capacitor/haptics, @fontsource/orbitron, @fontsource/rajdhani (+38 more)

### Community 6 - "strikeState.ts"
Cohesion: 0.12
Nodes (12): FactionRewardState, DueImpact, ActiveStrike, ArtilleryShellState, BombState, StrikeBase, StrikeHit, StrikeTimeline (+4 more)

### Community 7 - "legacyRewardTimeline.test.ts"
Cohesion: 0.23
Nodes (11): activateAt(), AI_HEADING, AIM, assertAirStrike(), DIFFICULTIES, firstFrameReaching(), frameEndSeconds(), run() (+3 more)

### Community 8 - "ActionBar.ts"
Cohesion: 0.12
Nodes (24): ChipRefs, sameGroups(), STATE_CLASSES, TileRefs, ActionBarLayout, BAR_GAP, CATEGORY_WIDTH, DIVIDER_WIDTH (+16 more)

### Community 9 - "GameHud.ts"
Cohesion: 0.09
Nodes (13): GameOverSummary, browserScheduler, CountUpAnimator, CountUpTarget, countValueAt(), easeOutCubic(), formatClockDuration(), FrameScheduler (+5 more)

### Community 10 - "R7 — HUD de combate — diseño"
Cohesion: 0.18
Nodes (10): 10. Fuera de alcance, 11. Riesgos de regresión, 12. Orden de trabajo (para el plan), 13. Decisiones del autor (a revisar por el usuario), 14. Lo que queda para quien implemente, 1. Intención, 2. Decisiones del usuario (2026-11-22), 8. Rendimiento (+2 more)

### Community 11 - "UnlockManager"
Cohesion: 0.10
Nodes (18): README Guerra de Bases, web/index.html Document Shell, #app Root Container, PWA Manifest and Icons, ActiveTemporaryUnlock, EventListener, isCustomCondition(), isRecord() (+10 more)

### Community 12 - "hudFixture.ts"
Cohesion: 0.08
Nodes (19): actions, bar, barracks, calls, controls, enemyStrip, fakeActions, hint (+11 more)

### Community 13 - "shield.ts"
Cohesion: 0.08
Nodes (39): ShieldDamage, DamageResult, applyImpact(), activeShieldOf(), activeShieldZones(), applyRewardDamage(), Bases, isCovered() (+31 more)

### Community 14 - "rewardSystem.ts"
Cohesion: 0.09
Nodes (28): AIR_STRIKE_BOMB_OFFSETS, AIR_STRIKE_RUN_HALF_LENGTH, AIR_STRIKE_SPEED, ARTILLERY_IMPACT_OFFSETS, ARTILLERY_LAUNCH_DELAY_SECONDS, ARTILLERY_SALVO_INTERVAL_SECONDS, artilleryStrikeDurationSeconds(), countStrikeHits() (+20 more)

### Community 17 - "rewardCommand.ts"
Cohesion: 0.09
Nodes (44): EnemyCommandOutcome, executeEnemyTurn(), enemyBarracks(), checkMatchPlaying(), CommandContext, CommandResult, MatchNotPlaying, CommandStateSnapshot (+36 more)

### Community 18 - "InstancedSoldierRenderer"
Cohesion: 0.11
Nodes (8): Batch, FactionBatches, IDENTITY_QUATERNION, InstancedSoldierRenderer, removeSlot(), UNIT_SCALE, Y_AXIS, ZERO_SCALE

### Community 19 - "systems.ts"
Cohesion: 0.10
Nodes (28): IdleFactory, BattleSimulation, ComponentName, FACTIONS, Position, ShieldAbsorption, ShieldInterception, SimulationShield (+20 more)

### Community 20 - "BattlefieldView"
Cohesion: 0.09
Nodes (5): writesThroughAReaderDoNotCompile(), WorldReader, MatchEvent, BattlefieldView, ProjectileView

### Community 21 - "visualConsistency.ts"
Cohesion: 0.29
Nodes (8): CATEGORIES, checkVisualConsistency(), ConsistencyReport, ConsistencyView, describeInconsistencies(), isConsistent(), assertConsistent(), VisualKind

### Community 22 - "rewardExecution.ts: scheduleStrike / advanceStrikes / clearStrikes"
Cohesion: 0.18
Nodes (13): getStrikePattern (impactos y bombas por dificultad), Criterios de aprobacion por dificultad (Wilson 95 %, 200 partidas), Banco de partidas sin graficos (tsx), Acoplamiento: dano de recompensas aplicado por el efecto visual, Decision 1: procesar muertes por fotograma (no en el paso fijo), Tiempos heredados: artilleria 2.9/3.6/4.3 s, avion 5.2 s, caida de bomba 0.72 s, radio 12, Opcion A: avance por fotograma con gameplayClockMs, Enfoque A1: replica fotograma a fotograma de la aritmetica heredada (+5 more)

### Community 23 - "enemyAi.ts"
Cohesion: 0.13
Nodes (20): BUILD_ORDER, decideEnemyTurn(), EnemyAiSnapshot, EnemyAiStatus, EnemyAiTurn, REWARD_OPTIONS, aboutToNeedTheShield(), decide() (+12 more)

### Community 24 - "R4 - Comandos compartidos: construir, vender, entrenar y activar recompensas - diseno"
Cohesion: 0.22
Nodes (16): EnemyAiSnapshot / aiSnapshot.ts, GameCommand / gameCommands.ts (comandos compartidos jugador e IA), selectStrikeAim, validatePlacement (zona espejada y distancia minima 3.8), R4 - Comandos compartidos: construir, vender, entrenar y activar recompensas - diseno, Atomicidad: validar todo antes de la primera escritura, Enfoque C descartado: bus de comandos en el paso fijo, CommandContext + checkMatchPlaying (+8 more)

### Community 25 - "legacyRewardTimeline.ts"
Cohesion: 0.11
Nodes (13): ENEMY_BASE_POSITION, PLAYER_BASE_POSITION, AirStrikeBomb, AirStrikeEffect, ArtilleryEffect, ArtilleryImpact, LegacyRewardTimeline, lerp() (+5 more)

### Community 26 - "GameFrameLoop"
Cohesion: 0.13
Nodes (5): browserScheduler, FrameScheduler, FrameTiming, GameFrameLoop, TestScheduler

### Community 27 - "BattlefieldView.test.ts"
Cohesion: 0.09
Nodes (17): ExplosionCue, advanceUntilProduced(), Harness, instancedBatch(), kill(), produce(), setup(), soldierBody() (+9 more)

### Community 28 - "GameApplication.ts"
Cohesion: 0.15
Nodes (16): RewardRejection, InteractionEvent, InteractionMode, nextInteractionMode(), NO_INTERACTION, SELLING, confirming, pick (+8 more)

### Community 29 - "Enemy AI, Orders and Fog Design Spec"
Cohesion: 0.15
Nodes (22): AGENTS.md Project Engineering Guidelines, Definition of Done, Performance Monitoring and Device Testing, TypeScript-only Application Source, CLAUDE.md (imports AGENTS.md), Responsibilities Audit of GameApplication.ts (2026-11-14), R0 Performance Panel and Baseline, Performance Reference of Current Version (R0) (+14 more)

### Community 30 - "createGameRuntime (monolithic closure)"
Cohesion: 0.16
Nodes (14): Fixed-step Simulation with Accumulator, Enemy AI Executed Twice per Frame, createGameRuntime (monolithic closure), Duplicated Values and Rules, R1 Behaviorless Leaves (structures table, SFX, meshes), R2 AI Phase 1 (pure decision, single call), R8 Composition Root, decideEnemyTurn (pure AI decision) (+6 more)

### Community 31 - "EnemyAi: decideEnemyTurn (funcion pura) + EnemyAiController"
Cohesion: 0.17
Nodes (13): Maquina de posturas Desarrollar / Defender / Presionar, Ordenes globales Mantener posicion / Atacar, BattleSimulation (paso fijo 1/30 s), Dificultad como calidad de decision, Doble llamada de la IA por fotograma, EnemyAi: decideEnemyTurn (funcion pura) + EnemyAiController, enemyAiProfile.ts (parametros por dificultad), rng inyectado con semilla (sin dependencias) (+5 more)

### Community 32 - "compilerOptions"
Cohesion: 0.13
Nodes (14): node, web/src/**/*.ts, compilerOptions, allowImportingTsExtensions, module, moduleResolution, noEmit, noUnusedLocals (+6 more)

### Community 33 - "Mobile Performance Requirements"
Cohesion: 0.20
Nodes (14): Capacitor Lifecycle Conventions, Fewer than 100 Draw Calls Target, InstancedMesh and Object Pooling, Mobile Performance Requirements, R6 BattlefieldView (Entity-indexed visuals), backdrop-filter Blur over WebGL Canvas, Galaxy A05 Bottleneck Experiment (dpr, shockwaves, smoke, blur, bars), Samsung Galaxy A05 Preliminary Readings (+6 more)

### Community 34 - "Menu inicial, acordeon de Recompensas y pantalla final - diseno"
Cohesion: 0.23
Nodes (12): Menu inicial, acordeon de Recompensas y pantalla final - diseno, Animacion de conteo del informe (requestAnimationFrame, ease-out 1.1 s), createRewardIcon (web/src/ui/rewardPresentation.ts), Sustituir capas de CSS superpuestas por un bloque unico por pantalla, DESPLEGAR UNIDADES siempre visible, Pantalla final: INFORME DE BATALLA, GameHud.showGameOver, prefers-reduced-motion (+4 more)

### Community 35 - "createGameRuntime"
Cohesion: 0.09
Nodes (6): DiagnosticsOverlay, placeDiagnosticStructure(), createGameRuntime(), GameDiagnostics, createPlatformVibrate(), LifecycleCounts

### Community 36 - "hudView.ts"
Cohesion: 0.20
Nodes (12): ActionPresentation, structurePresentation, compactAmount(), rewardPill(), BARRACKS, GENERATOR, RIFLEMAN, TURRET (+4 more)

### Community 37 - "computeMaxViewDistance"
Cohesion: 0.38
Nodes (4): baseAzimuthFor(), computeMaxViewDistance(), elevationForDistance(), viewDirection()

### Community 38 - "shieldStrikes.test.ts"
Cohesion: 0.08
Nodes (30): AIR_STRIKE_CRUISE_HEIGHT, AIR_STRIKE_FLIGHT_ARC_HEIGHT, apexHeightFor(), ArcPoint, ARTILLERY_MUZZLE_HEIGHT, ARTILLERY_MUZZLE_SPACING, ballisticPoint(), BOMB_DROP_OFFSET (+22 more)

### Community 39 - "Rendering Engine Independence"
Cohesion: 0.18
Nodes (12): Babylon.js Migration Candidate, Rendering Adapter, Rendering Engine Independence, Three.js (initial rendering engine), Module Boundary Rules, R5 Reward Execution on Game Clock, R0-R8 Refactor Roadmap, Reward Damage Tied to Visual Animation (+4 more)

### Community 40 - "battlefieldScene.ts"
Cohesion: 0.20
Nodes (4): BattlefieldTerrain, createBattlefieldTerrain(), MenuSoldiers, createTerrainGrid()

### Community 41 - "R6 — Separación de la presentación — diseño"
Cohesion: 0.05
Nodes (43): 10. Riesgos, 11. Para el plan (lo deja abierto el diseño), 12. Decisiones aprobadas por el usuario (2026-11-21), 13.1 Commits, 13.2 Pruebas y comprobaciones, 13.3 Navegador (§6.2 y comprobaciones añadidas por las revisiones), 13.4 Recursos, 13.5 Medición (+35 more)

### Community 42 - "Entity"
Cohesion: 0.12
Nodes (24): AiRunMetrics, AiRunState, StrikeProtectionContext, Entity, Faction, SoldierKind, World, DeathResolver (+16 more)

### Community 44 - "DeathResolver.resolve / resolveDeaths"
Cohesion: 0.17
Nodes (12): beginMatchEnding / hqExplodingSequence, Reglas de CP: soldado 1, tanque 3, torreta 4, generador 4, barraca 6, Nexo 0, DeathResolver.resolve / resolveDeaths, Caida simultanea de ambos Nexos = derrota, ECS como unica fuente de verdad de vida y ciclo de vida, MatchEvent (unitDied, structureDestroyed) / DeathResolution, matchHarness.ts (utilidad de pruebas), Resultado terminal informado una sola vez (outcomeIsNew) (+4 more)

### Community 45 - "GameInputActions"
Cohesion: 0.12
Nodes (5): exceedsTapTolerance(), GameInputActions, GameInputController, isDoubleTap(), TapSample

### Community 46 - "HapticFeedback.ts"
Cohesion: 0.20
Nodes (10): createHapticFeedback(), HapticFeedback, HapticFeedbackOptions, NEXUS_ALERT_PULSE_GAP_MS, NEXUS_ALERT_PULSE_MS, NEXUS_DESTROYED_DURATION_MS, STRIKE_IMPACT_DURATION_MS, STRIKE_IMPACT_MIN_INTERVAL_MS (+2 more)

### Community 47 - "Shared Game Commands (game/commands)"
Cohesion: 0.33
Nodes (6): R4 Shared Commands, buildStructure, Shared Game Commands (game/commands), Mirrored Placement Zone Rules, sellStructure (70% refund), Nexus Shield Rule (shield.ts)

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
Cohesion: 0.26
Nodes (7): contextWith(), emptyBattle(), createInitialBattle(), resolverSetup(), createMatchState(), spendCombatPoints(), createStrikeTimeline()

### Community 53 - "DiagnosticsOverlay.ts"
Cohesion: 0.47
Nodes (7): count(), DiagnosticsReading, factionLine(), formatDiagnosticsLines(), formatDiagnosticsResult(), thousands(), value()

### Community 54 - "diagnosticsOptions.ts"
Cohesion: 0.43
Nodes (5): DiagnosticsOptions, DiagnosticsScenario, parseDiagnosticsOptions(), readPixelRatio(), readScenario()

### Community 55 - "CombatEffects.ts"
Cohesion: 0.10
Nodes (13): BurningEmitter, CombatEffectsOptions, CombatEffectStats, FadingLight, ParticleBatch, ParticleKind, ParticleState, ParticleVisual (+5 more)

### Community 56 - "rewardExecution.comparison.test.ts"
Cohesion: 0.16
Nodes (17): aggregate(), attacked(), byEntity(), compare(), compareIdentity(), forEveryRun(), identity(), keyOf() (+9 more)

### Community 57 - "Review Focus"
Cohesion: 0.12
Nodes (15): Dependencias entre tareas, Después de la Tarea 10: revisión independiente, Global Constraints, R7 — HUD de combate — Plan de implementación, Review Focus, Task 10: Verificación, medición, critique y entrega (§7, §8, §12 T11), Task 1: Dominio — reembolso exportado y productor por unidad (§6.8), Task 2: `InteractionMode` y cancelaciones (§5.4, §5.4.1, §6.3) (+7 more)

### Community 58 - "Fases de implementacion 0a-11"
Cohesion: 0.40
Nodes (6): Fases de implementacion 0a-11, Panel de rendimiento ?diagnostics=1 (fase 0b), Auditoria de responsabilidades (fase 0a), constructionBoundary.test.ts, createBuildableStructure (primitiva ECS en initialBattle.ts), placeDiagnosticStructure (dev/diagnosticStructures.ts, solo desarrollo)

### Community 59 - "rewardExecution.test.ts"
Cohesion: 0.12
Nodes (12): StrikeImpactRecord, Run, AirStrike, ArtilleryStrike, ENEMY_AIM, gameplayClock(), PLAYER_AIM, update() (+4 more)

### Community 60 - "constructionBoundary.test.ts"
Cohesion: 0.40
Nodes (3): ALLOWED, SOURCE_ROOT, TEST_UTILITIES

### Community 62 - "testUtilitiesBoundary.test.ts"
Cohesion: 0.50
Nodes (4): reachableModules(), relativeSpecifiers(), SOURCE_ROOT, TEST_UTILITIES

### Community 63 - "GameActions"
Cohesion: 0.20
Nodes (3): GameActions, isGroup(), actionHint()

### Community 64 - "clampViewToBounds"
Cohesion: 0.33
Nodes (5): axisCorrection(), clampViewToBounds(), measureViewBox(), assertViewInsideMap(), viewBoxOf()

### Community 71 - "Review Focus"
Cohesion: 0.13
Nodes (14): Dependencias entre tareas, Después de la Tarea 8: revisión independiente, Global Constraints, R6 — Separación de la presentación — Plan de implementación, Resumen para quien ejecuta (detalle en el diseño), Review Focus, Task 1: `WorldReader` y prueba de límites (solo tipos y pruebas), Task 2: Fábricas de mallas, barras de vida y restos (movimiento literal) (+6 more)

### Community 72 - "6. Arquitectura"
Cohesion: 0.22
Nodes (9): 6.1 Presentador del HUD, 6.2 Catálogo de presentación, 6.3 `InteractionMode`, 6.4 Componentes DOM, 6.5 `GameUiPort`, 6.6 CSS, 6.7 Dependencias, 6.8 Cambios en el dominio (+1 more)

### Community 73 - "ActionBar"
Cohesion: 0.23
Nodes (7): ActionBar, controlKey(), element(), labelledButton(), modeText(), producerChip(), HudView

### Community 74 - "shieldIntegration.test.ts"
Cohesion: 0.09
Nodes (19): AirStrike, Arena, baseOf(), castAirStrike(), CENTRE, contextOf(), eventsOf(), FIRST_STRIKE (+11 more)

### Community 75 - "Compact Game Over Battle Report"
Cohesion: 0.25
Nodes (11): Plan: Menú inicial, acordeón de Recompensas y pantalla final, parseClockDuration / formatClockDuration, Compact Game Over Battle Report, CountUpAnimator, Main-menu and Game-over CSS Extraction, getRewardFacts, prefers-reduced-motion Handling, Golden Rewards Accordion (RECOMPENSAS DE COMBATE) (+3 more)

### Community 76 - "shieldAdvisor.ts"
Cohesion: 0.11
Nodes (26): CP_PRESERVE_MARGIN, createShieldMemory(), NO_SHIELD_ADVICE, planHolds(), Prepared, RESERVE_BAN_SECONDS, RESERVE_DOUBT_SECONDS, RESERVE_MAX_SECONDS (+18 more)

### Community 79 - ".update"
Cohesion: 0.22
Nodes (4): computeFitDistance(), easeFocus(), measureActionFrame(), advance()

### Community 80 - "initialBattle.ts"
Cohesion: 0.11
Nodes (24): BASELINE, CONTROL, CURRENT, CURRENT_STRATEGY, DIFFICULTIES, enemyStructures(), isAlive(), LEGACY_STRATEGY (+16 more)

### Community 81 - "presentationBoundary.test.ts"
Cohesion: 0.14
Nodes (14): DOM_EXCEPTIONS, ENTITY_VIEWS, EXTRA_PRESENTATION_MODULES, gameFiles, gameUrl, ImportRecord, isForbiddenForEntityView(), isForbiddenForGame() (+6 more)

### Community 82 - "DomePoint"
Cohesion: 0.12
Nodes (13): ripplesShown(), Interception, DomePoint, ImpactLike, RippleSource, ShieldFeedback, ShieldStop, STRIKE_EVENTS_WITH_RIPPLE (+5 more)

### Community 84 - "BattlefieldView.ts"
Cohesion: 0.14
Nodes (12): SHIELD_DOME_OPACITY, BattlefieldViewOptions, EntityVisual, FACTION_ORDER, FactionVisualStats, RemovalCause, RiflemanVisual, TankVisual (+4 more)

### Community 85 - "README_UNLOCKS Rewards and Unlocks"
Cohesion: 0.38
Nodes (7): Unlock System Has No Effect, README_UNLOCKS Rewards and Unlocks, Bombardment Reward (airstrike_temp), Helicopter Support Reward, UnlockManager, unlocks.json Definitions, Veteran Armor Unlock

### Community 86 - "nexusDamageAlert.ts"
Cohesion: 0.33
Nodes (3): createNexusDamageAlert(), NEXUS_DAMAGE_ALERT_COOLDOWN_MS, NexusDamageAlert

### Community 87 - "components.ts"
Cohesion: 0.11
Nodes (20): COMBAT_QUERY, COMBAT_RANGE_FACTOR, aim(), collect(), visitCombatPositions(), Building, Collider, ComponentData (+12 more)

### Community 88 - "battlefieldMeshes.test.ts"
Cohesion: 0.10
Nodes (18): createBarracksMesh(), createGeneratorMesh(), createHQMesh(), createNexusShieldVisual(), createSoldierMesh(), createTankMesh(), createTurretMesh(), disposeObjectResources() (+10 more)

### Community 89 - "15. Informe de entrega (2026-11-28)"
Cohesion: 0.25
Nodes (8): 15.1 Qué cambió respecto al diseño aprobado, 15.2 Paso 1: recorrido en el navegador (móvil emulado 390×844 táctil; después 844×390), 15.3 Paso 2: medidas automáticas, 15.4 Paso 3: rendimiento, 15.5 Paso 4: crítica de Impeccable, 15.6 Paso 5: dispositivo real, 15.7 Limitaciones y hallazgos para registrar (no corregidos aquí), 15. Informe de entrega (2026-11-28)

### Community 90 - "5. Tareas pendientes (en orden)"
Cohesion: 0.07
Nodes (26): 0. Cómo usar este documento, 1. Qué se pidió (lo aprobado), 2. Restricciones (no negociables), 3.1 Herramientas: avisos importantes, 3.2 Arquitectura implementada (módulos nuevos y cambios), 3.3 Decisiones de diseño ya tomadas (no reabrir sin motivo), 3.4 Cobertura de tests existente, 3. Estado actual (verificado el 2026-12-13, tras cerrar T4) (+18 more)

### Community 91 - "RewardButtons.ts"
Cohesion: 0.15
Nodes (9): ActionHint, rewardHint(), RewardButtonState, RewardButtonView, accessibleLabel(), ButtonRefs, isRewardId(), RewardButtons (+1 more)

### Community 92 - "GameUI.ts"
Cohesion: 0.11
Nodes (25): getRewardDefinitionForDifficulty(), getStrikePattern(), REWARD_DEFINITIONS, BuildingType, Difficulty, MissionSettings, RewardId, UnitType (+17 more)

### Community 93 - "3. Estado actual (verificado en el código, commit `25946ef`)"
Cohesion: 0.40
Nodes (5): 3.1 Componentes y comunicación, 3.2 Problemas de usabilidad (medidos con Playwright y dos critiques de Impeccable), 3.3 Lecciones de la maqueta B+ (critique del prototipo), 3.4 Problemas técnicos, 3. Estado actual (verificado en el código, commit `25946ef`)

### Community 94 - "BattlefieldRemains"
Cohesion: 0.23
Nodes (3): BattlefieldRemains, MAX_BATTLEFIELD_REMAINS, at

### Community 95 - "4. Enfoques considerados"
Cohesion: 0.50
Nodes (4): 4.1 Navegación inferior, 4.2 Presentación de los modos, 4.3 Venta, 4. Enfoques considerados

### Community 96 - "Match Layer (game/match)"
Cohesion: 0.36
Nodes (8): Deaths Processed in Visual Sync Loop, R3 Match Layer (deaths, CP, streaks, outcome), activateReward, DeathResolver, legacyRewardTimeline Reference Tests, Match Layer (game/match), MatchState, Strike Timeline (scheduleStrike / advanceStrikes)

### Community 97 - "Typed ECS World (game/ecs)"
Cohesion: 0.20
Nodes (10): Data-oriented ECS Architecture, Streak System Separated from Rewards, UI and ECS Boundary, BattleSimulation (1/30 s fixed step), GameUiPort, R7 GamePresenter (change-controlled UI), Target Search is Most Expensive ECS System, Barracks Single-order Production Queue (+2 more)

### Community 98 - "7. Pruebas"
Cohesion: 0.50
Nodes (4): 7.1 Node (`tsx --test`), 7.2 Navegador, 7.3 Dispositivo real, 7. Pruebas

### Community 99 - "aiMatchRunner.strikes.test.ts"
Cohesion: 0.17
Nodes (13): consistent(), origin, scene(), viewOf(), CURRENT_STRATEGY, setup(), targets, createBase() (+5 more)

### Community 100 - "rewardExecution.ts"
Cohesion: 0.21
Nodes (18): aircraftHeight(), bombPoint(), bombReleaseHeight(), advanceStrikes(), bombAlongTrack(), compareDue(), FALLBACK_DAMAGE, interceptAlongArc() (+10 more)

### Community 101 - "adviseShield"
Cohesion: 0.24
Nodes (18): adviseShield(), adviseSimple(), benefitAt(), centroid(), clearReservation(), combatStrength(), defenseHolds(), distance() (+10 more)

### Community 102 - "Escudo defensivo · T8 · Informe final"
Cohesion: 0.13
Nodes (14): 10. Trabajo diferido: no implementado [R, T7], 1. Comportamiento implementado [R, cubierto por la suite V], 2. Archivos y módulos cambiados, 3. Arquitectura y dependencias, 4. Tests [V], 5. Typecheck y build [V], 6. Artillería y bombardeo integrados, ambas direcciones [V], 7. IA y gestión de recursos (+6 more)

### Community 103 - "enemyAiProfile.ts"
Cohesion: 0.19
Nodes (9): BuildZone, CountRange, ENEMY_AI_PROFILES, EnemyAiProfile, SHARED_BUILD_CHANCE, SHARED_BUILD_ZONES, SHARED, ShieldAiParams (+1 more)

### Community 104 - "Escudo defensivo · T5 · Informe (build, rendimiento y verificación manual)"
Cohesion: 0.17
Nodes (11): Bundle (frente a HEAD, construido aparte con `git archive`), Escudo defensivo · T5 · Informe (build, rendimiento y verificación manual), Estado del repositorio al cerrar T5, Observaciones y problemas abiertos (no corregidos, fuera de alcance), Para continuar en otra sesión, Pendiente en dispositivo: mediciones de rendimiento (requieren al usuario), Pruebas por escenario (A = automática, N = navegador, D = medición o registro por escenario en dispositivo real), Rendimiento (batería R7: combate 4 barracas/bando, 10 s + 30 s, 2 ejecuciones, `HEAD` y árbol de trabajo alternados en la misma sesión) (+3 more)

### Community 105 - "EnemyAiController.ts"
Cohesion: 0.29
Nodes (6): DecisionClock, countDecisions(), EnemyAiTargets, Rng, rollEnemyAiTargets(), EnemyAiController

### Community 106 - "R5 - Recompensas independientes de las animaciones - diseno"
Cohesion: 0.25
Nodes (11): GameApplication.ts / createGameRuntime, MatchState (CP, rachas, contadores, outcome), applyFactionShield (match/shield.ts): unico camino del escudo, R5 - Recompensas independientes de las animaciones - diseno, applyRewardDamage (match/shield.ts), GameFrameLoop (delta limitado a 0.1 s), legacyRewardTimeline.ts (referencia heredada), Comparacion referencia-dominio: 14 escenarios x 6 secuencias de delta = 84 casos (+3 more)

### Community 107 - "FactionStrip.ts"
Cohesion: 0.33
Nodes (7): frame(), FactionStrip, SIDE_NAME, formatGold(), formatPercent(), formatSeconds(), FactionSummaryView

### Community 109 - "BattleSimulation.test.ts"
Cohesion: 0.29
Nodes (3): SIMULATION_PHASES, SimulationPhase, SimulationProfiler

### Community 111 - "entityCensus.ts"
Cohesion: 0.38
Nodes (6): countEntities(), createEntityCensus(), createFactionCensus(), EntityCensus, FactionCensus, resetFactionCensus()

## Ambiguous Edges - Review These
- `Strike Timeline (scheduleStrike / advanceStrikes)` → `Bombardment Reward (airstrike_temp)`  [AMBIGUOUS]
  README_UNLOCKS.md · relation: conceptually_related_to

## Knowledge Gaps
- **473 isolated node(s):** `name`, `version`, `private`, `type`, `dev` (+468 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **13 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **What is the exact relationship between `Strike Timeline (scheduleStrike / advanceStrikes)` and `Bombardment Reward (airstrike_temp)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **Why does `README Guerra de Bases` connect `UnlockManager` to `Typed ECS World (game/ecs)`, `README_UNLOCKS Rewards and Unlocks`, `Enemy AI, Orders and Fog Design Spec`?**
  _High betweenness centrality (0.149) - this node is a cross-community bridge._
- **Why does `Performance Reference of Current Version (R0)` connect `Enemy AI, Orders and Fog Design Spec` to `UnlockManager`?**
  _High betweenness centrality (0.116) - this node is a cross-community bridge._
- **What connects `name`, `version`, `private` to the rest of the system?**
  _473 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `aiMatchRunner.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07402031930333818 - nodes in this community are weakly interconnected._
- **Should `strikeScenarios.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.14245014245014245 - nodes in this community are weakly interconnected._
- **Should `DeathResolver` be split into smaller, more focused modules?**
  _Cohesion score 0.052525252525252523 - nodes in this community are weakly interconnected._