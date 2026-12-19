# Escudo defensivo — traspaso para terminar la tarea

Documento de traspaso. Quien lo lea **no tiene el contexto de la sesión anterior**: aquí está todo lo necesario para terminar el trabajo sin repetir investigación. Escrito el 2026-12-06; estado de tareas actualizado el 2026-12-15 tras T5 (validación técnica) y T6.

## Estado de las tareas

| Tarea | Estado |
|---|---|
| T1 Arreglar el test que fallaba | ✅ Hecha |
| T2 Completar los escenarios integrados | ✅ Hecha |
| T3 Huecos de tests unitarios | ✅ Hecha (comprobada contra los tests existentes el 2026-12-13; ver «Resultado de T3») |
| T4 Experimentos de IA con el código real | ✅ Hecha, con una excepción: **`C2` (dificultades tal como se entregan, con su propia economía) no se repitió con el asesor final**; ver «T4 — cierre» |
| T5 Build, rendimiento y comprobación manual | ✅ **Validación técnica satisfactoria** (automática y navegador, 2026-12-15). ✅ **Validación funcional cualitativa en teléfono real** (usuario). ⏳ **Mediciones de rendimiento en el dispositivo: PENDIENTES.** Ver «T5 — cierre» e informe `2026-12-15-escudo-defensivo-t5-informe.md` |
| T6 Registrar el trabajo de IA diferido | ✅ Hecha y **aprobada por el usuario** (2026-12-15); ver «Resultado de T6» |
| T7 Revisión final del código | ✅ Hecha (2026-12-16). Los 2 hallazgos menores se corrigieron con aprobación del usuario; ver «Resultado de T7» y «Correcciones de T7» |
| T8 Informe final | ✅ Entregado (2026-12-16), pendiente de revisión del usuario: `2026-12-16-escudo-defensivo-t8-informe.md` |

Siguiente paso: el usuario revisa el informe de T8 y decide sobre el commit. Aviso (2026-12-16): no se encontraron `~/shield-proto` ni `~/t5-work`; las referencias a esas rutas en este documento ya no sirven. Sin commit ni push.

## 0. Cómo usar este documento

1. Lee las secciones 1 y 2 (qué se pidió y qué no se puede hacer).
2. Lee la 3 (estado real) y comprueba que coincide con lo que ves: `git status`, `npm run typecheck`, `npm test`.
3. Haz las tareas de la sección 5 **en orden**. Cada una tiene criterio de aceptación.
4. Al terminar, escribe el informe de la sección 8.

Reglas del repositorio: lee `AGENTS.md` y `CLAUDE.md` en la raíz antes de tocar nada.

## 1. Qué se pidió (lo aprobado)

Rediseño de la recompensa `defensive_shield`: de «−50 % de daño al Nexo durante 10 s» a **una cúpula de protección total** centrada en el Nexo.

| Parámetro | Valor |
|---|---|
| Radio / diámetro | 12 / 24 unidades de mundo |
| Duración | 5 s, en el reloj de simulación (nunca en el de renderizado) |
| Coste base | 14 CP y 220 de oro |
| Enfriamiento global de recompensas | 15 s (sin cambios) |
| Multiplicador de oro por dificultad | **se conserva**: Fácil 0,9 / Normal 1,0 / Difícil 1,15 (`rewardCostMultiplier`). El efecto del escudo es idéntico para todas las dificultades y facciones |

Reglas mientras el escudo está activo:

- El Nexo está protegido de ataques hostiles **lanzados desde fuera**.
- Estructuras aliadas cuya **huella toca o solapa** el círculo: protegidas. Soldados aliados: protegidos si su **centro** está dentro del círculo (cerrado).
- Los aliados entran y salen libres; sus proyectiles cruzan la cúpula en ambos sentidos.
- Enemigos que ya estaban **dentro al activarse** (infiltrados): siguen dentro, pueden luchar y dañar lo de dentro (el escudo no los neutraliza). Si salen, **no pueden reentrar** en esa activación.
- Enemigos fuera: **no pueden entrar** (barrera de movimiento, sin pathfinding nuevo).
- No se puede construir nada cuya huella toque o solape el círculo (jugador e IA, misma validación). Vender sigue permitido. Al expirar todo vuelve a la normalidad.
- **Interceptación visual obligatoria para todo tipo de ataque**: proyectiles normales, obuses de artillería (arco 3D real) y bombas/aviones. Nada puede atravesar visualmente la cúpula y «golpear sin daño».
  - Proyectiles: se destruyen en el punto de contacto con la cúpula; ondulación en la superficie; sin explosión pesada en el objetivo.
  - Obuses: intersección exacta del arco 3D con el hemisferio.
  - Aviones: el avión sigue su vuelo; si entra en la cúpula con bombas a bordo, **la carga se desarma en el punto de entrada**; las bombas ya soltadas se comprueban durante la caída contra la superficie 3D.
- Salvaguarda de daño única y consciente del origen: ningún ataque externo daña a lo protegido por ningún camino; un ataque lanzado por un infiltrado dentro **sí** hace daño.

Selección de objetivos:

- Las tropas siguen eligiendo objetivo con normalidad (pueden apuntar a estructuras protegidas).
- Las recompensas ofensivas **no** apuntan a lo que no pueden dañar. Si todos los candidatos están protegidos, la recompensa se rechaza **sin cobrar** (ni CP, ni oro, ni enfriamiento).

IA del escudo (sustituye al umbral fijo de vida del Nexo): activar de forma proactiva cuando una oleada supera lo que hay para defender y no hay oro o tiempo para reforzar, eligiendo el **momento** (el escudo dura solo 5 s). La baja vida del Nexo es solo un factor de emergencia. Sin recomendaciones automáticas al jugador humano.

## 2. Restricciones (no negociables)

- **NO hacer commit ni push.** No resetear ni sobrescribir cambios previos del working tree.
- `graphify-out/GRAPH_REPORT.md` y `graphify-out/graph.json` **ya estaban modificados antes de empezar**: no tocarlos. `AGENTS.md` pide `graphify update .` tras cambiar código; eso reescribiría esos dos archivos. **No lo ejecutes sin preguntar al usuario**; menciónalo en el informe.
- No cambiar generación de CP, ingresos de oro, daño de combate, estadísticas de unidades ni costes de otras recompensas.
- **Trabajo de IA diferido (NO implementar, solo registrar; ver tarea T6):**
  1. Construcción de torretas de emergencia ante oleadas.
  2. Optimización general de construcción y producción de la IA.
  3. Planificador económico general.
  4. Rediseño general de estrategia/postura de la IA.
- La IA solo puede reservar oro/CP para el escudo y comparar acciones defensivas que **ya existen**; no crea comportamientos nuevos de construcción o producción.
- La IA no tiene información oculta; usa el snapshot (compatible con la futura niebla de guerra). Debe conservar determinismo y el orden de sorteos aleatorios existente.

## 3. Estado actual (verificado el 2026-12-13, tras cerrar T4)

- `npm run typecheck`: **0 errores**.
- `npm test`: **662 tests, 662 pasan, 0 fallan**. Línea base antes de empezar: 535 pasaban. `web/src/dev/shieldIntegration.test.ts`: 22/22; `web/src/game/ai/shieldAdvisor.test.ts`: 22/22.
- `git diff --check` (archivos seguidos): limpio. Nada está en el área de preparación (`staged`); sin commit ni push.
- **Actualización 2026-12-15 (T5):** `npm run typecheck` 0 errores, `npm test` 662/662 y `npm run build` OK (7,25 s) sobre este mismo árbol; T5 no modificó código. Rendimiento medido solo en navegador (escritorio y móvil emulado) y en Node, no en dispositivo físico. Detalle en «T5 — cierre».

### 3.1 Herramientas: avisos importantes

- `create_file` (herramienta del contenedor del asistente) escribe **en el contenedor, no en la máquina del usuario**. Para crear archivos en el repo usa `mcp__Filesystem__write_file` o un heredoc con Desktop Commander.
- Un test suelto: `npx tsx --test web/src/ruta/archivo.test.ts`. `node --import tsx --test` no recoge bien los archivos. Suite: `npm test`.
- `/tmp` se vacía si la máquina se reinicia. Los experimentos desechables están en `~/shield-proto` (fuera del repo).

### 3.2 Arquitectura implementada (módulos nuevos y cambios)

Módulos **nuevos**:

| Archivo | Responsabilidad |
|---|---|
| `web/src/game/ballistics.ts` (+test) | Antes `rendering/ballisticArc.ts`: matemática balística pura, ahora en `game/`. Añade constantes de vuelo de strikes (`muzzleOrigin`, `aircraftHeight`, `bombReleaseHeight`, `bombPoint`) que dominio y vista comparten |
| `web/src/game/shieldGeometry.ts` (+test) | Geometría pura: disco cerrado, huella-toca-círculo, hemisferio, `segmentDomeEntry`, `firstDomeEntryAlong` (muestreo + bisección), `nearestDomeSurfacePoint`, `resolveBoundaryMove` (deslizamiento tangencial **proyectado**, separación `R + 0.01`) |
| `web/src/game/ecs/shieldHooks.ts` | Interfaz `SimulationShield` (`resolveDamage`, `interceptProjectile`, `constrainStep`) que el ECS usa sin conocer el estado de partida |
| `web/src/game/ai/shieldAdvisor.ts` (+test) | Decisión de la IA: `adviseShield`, `combatStrength` (Σdps·Σvida), reserva de oro acotada, preservación de CP |
| `web/src/rendering/ShieldRippleView.ts` (+test) | Pool fijo de 8 ondas reutilizables |
| `web/src/rendering/ShieldFeedback.ts` | Traduce eventos de dominio a ondas y quita la explosión de impactos absorbidos |
| `web/src/rendering/shieldStyle.ts` | Colores de facción del escudo |
| `web/src/game/commands/shieldCommands.test.ts`, `web/src/game/match/shieldStrikes.test.ts`, `web/src/dev/shieldIntegration.test.ts` | Tests (ver 3.4) |

Cambios **principales** en archivos existentes:

- `game/match/shield.ts` (reescrito): `ShieldPolicy` / `createShieldPolicy(world, match, bases)` (la política compartida), `activeShieldOf`, `lastShieldOf`, `activeShieldZones`, `protectingShield` (**la única regla de protección**), `isProtectedFromStrike`, `applyRewardDamage`, `registerInfiltrators`, `pruneInfiltrators`, `shieldStateKey`.
- `game/match/MatchState.ts`: nuevo `shieldInfiltrators: Record<Faction, Set<Entity>>` (estado por activación; una partida nueva empieza vacío porque `World.clear()` reutiliza ids).
- `game/rewardSystem.ts`: escudo = `radius: 12`, `durationSeconds: 5`; se eliminó `reduction` y `applyShieldReduction`.
- `game/ecs/components.ts`: `Projectile` ahora lleva `origin` y `ownerFaction`.
- `game/ecs/systems.ts`: interceptación por tramo, salvaguarda en el impacto (`absorbed`), barrera en `runMovementSystem`.
- `game/ecs/BattleSimulation.ts`: opción `createShield` (reemplaza `modifyDamage`), reloj de simulación por paso fijo (`clockMs`, `setClockMs`), `drainShieldInterceptions()`.
- `game/match/rewardExecution.ts` + `strikeState.ts`: interceptación 3D de obuses, bombas y desarme de carga; eventos `intercepted`, `payload-disarmed`, `absorbed`; los obuses guardan origen y ápice al lanzarse. `advanceStrikes` **ya no recibe `difficulty`**.
- `game/commands/placement.ts` + `structureCommands.ts`: rechazo `shielded-area`, revalidación al confirmar.
- `game/commands/rewardCommand.ts`: `rewardTargetCandidates(world, faction, protection?)` excluye lo protegido; activar el escudo llama a `registerInfiltrators`.
- IA: `aiSnapshot.ts` (nuevo campo `shield` con la situación), `enemyAi.ts` (decisión del escudo primero; reservar todo el oro **no consume sorteos** (si queda por encima del precio lo bastante para un fusilero, ese sobrante se gasta con normalidad)), `enemyAiProfile.ts` (`shieldHealthThreshold` → `shield: ShieldAiParams` por dificultad), `EnemyAiController.ts` (memoria de reserva).
- Runners: `aiMatchRunner.ts` y `matchHarness.ts` usan la **misma** política (corrige el hueco de `modifyDamage` que tenía `aiMatchRunner`). `aiMatchRunner` admite además `onFrame`, `onStrikeEvents`, `onShieldEvents`.
- `GameApplication.ts`: `createShield`, sincroniza el reloj antes de `advance`, `ShieldFeedback`, validación de colocación con zonas, aviso `shielded-area`, refresco del preview al cambiar el escudo (`shieldStateKey`).
- Vista: cúpula = **hemisferio** del radio de jugabilidad, sin pulso de escala (solo respira la opacidad); `RewardEffectsView` lee origen/ápice del estado del obús (ya no hay `shellOrigin`).
- Textos/UI actualizados: `rewardPresentation.ts` (muestra radio y duración), `unlocks.json`, toast de activación.

### 3.3 Decisiones de diseño ya tomadas (no reabrir sin motivo)

- Radio **12** y no 15: el fusilero ataca el Nexo desde 14 u, así que con R=12 los atacantes quedan siempre fuera (no hay infiltrados al activar) y la barrera casi nunca se activa. Con R=15 aparecen infiltrados y el frente de torretas gana mucho. Con recursos reales (CP y oro) la diferencia 12 vs 15 fue ≤ 2 s de supervivencia del Nexo (dentro del ruido).
- Duración 5 s (6 s dio +0,2–1,9 s).
- Estructuras por **huella** y soldados por **centro**; la construcción rechaza la misma huella (una sola regla).
- Deslizamiento **proyectado** en la barrera (no el deslizamiento completo del colisionador): con el completo, o hay 19,7 inversiones/s, o las unidades dan vueltas a la cúpula.
- Carga del avión: se desarma al **entrar** en la cúpula; el 51 % de las bombas con destino dentro se sueltan *dentro del volumen* de la cúpula (el avión cruza a 8 u de altura y la cúpula mide 12), por eso la regla de origen no sirve para los strikes: los strikes se consideran siempre externos.
- Los strikes se comprueban por tramo de frame con la **ventana** en la que el escudo estuvo activo (`lastShieldOf`), así que activarse a mitad de vuelo o expirar a mitad de vuelo se resuelve bien.
- Un obús ya dentro de la cúpula al activarse se elimina donde está; la onda se dibuja donde su trayectoria cruzó la superficie.
- IA: modelo de beneficio (daño absorbido + 0,5·bajas − pérdida por infiltrados) frente al valor de las alternativas reales (fusilero 50 oro/2 s, tanque 180 oro/5 s, torreta 125 oro instantánea **solo** si la zona de torretas de la IA alcanza a la oleada). Parámetros (`enemyAiProfile.ts`): Fácil = regla simple y emergencia 0,3; Normal = cuadrícula 1 s, `minBenefit` 300, factor 1,0, llegada redondeada a 1 s; Difícil = cuadrícula 0,5 s, `minBenefit` 200, factor 0,8, predice infiltrados, llegada exacta, cuenta ingreso de la espera. Reserva de oro (revisada tras T4, ver «T4 — hallazgos y correcciones»): máx. 8 s y veto de 10 s; se reserva solo el precio del escudo y el oro por encima se gasta; empieza cuando la necesidad prevista está a ≤ 3 s, el oro se puede reunir en ≤ 8 s con el ingreso que seguirá existiendo y el escudo seguiría valiendo la pena al levantarlo tan tarde; una reserva en curso aguanta una sola decisión dudosa (`RESERVE_DOUBT_SECONDS = 0`) y se suelta en la siguiente, o antes si la amenaza termina claramente o falta CP. La predicción de objetivo sigue a cada unidad hasta su activo más cercano y lo que cae. CP: no se gasta en una ofensiva si dejaría < 14 CP cuando hay amenaza creíble y se está a ≤ 5 CP del coste.
- Estimador de fuerza `S = Σdps · Σvida`: validado en 48 combates reales (`shieldAdvisor.test.ts`): ≥ 85 % de aciertos, ≥ 95 % cuando uno va claramente por delante, mejor que contar unidades y no peor que la vida sola. Franjas calibradas: S ≥ 1,25 el lado gana (~90 %); S ≤ 0,8 pierde.

### 3.4 Cobertura de tests existente

- Geometría y balística (`shieldGeometry.test.ts`, `ballistics.test.ts`).
- Política y protección (`match/shield.test.ts`): estructuras/soldados/Nexo, expiración, interceptación de proyectiles, fuego amigo, infiltrados, en vuelo al activar, impacto sin cruzar, tiro cruzando, barrera, ciclo de vida de infiltrados, parity de facciones, `shieldStateKey`.
- Strikes (`match/shieldStrikes.test.ts`): obuses 3D, aviones/bombas, explosión parcial, expiración, activación a mitad de vuelo; ambas facciones.
- Comandos (`commands/shieldCommands.test.ts`): rechazo sin cobrar con todo protegido, cobro y enfriamiento una sola vez, `shielded-area`, vender permitido, invariante «producción enemiga no puede aparecer dentro».
- IA (`ai/shieldAdvisor.test.ts`, `enemyAi.test.ts`): amenaza, defensa suficiente, llegada lejana/cercana, sin oro/CP, refuerzos, infiltrados, emergencia, reserva, CP, Fácil/Difícil, determinismo, validación del estimador.
- Visual (`ShieldRippleView.test.ts`, tests de `BattlefieldView`/`battlefieldMeshes`/`RewardEffectsView`).
- Integrados IA↔jugador (`dev/shieldIntegration.test.ts`, 22 tests): ver matriz en T2.

## 4. Datos de los experimentos (para el informe final)

Fuente: prototipo desechable en `~/shield-proto` (`harness2.mts`, `fights.mts`, `strikes.mts`, `straddle.mts`, `barrier.mts`, `infil.mts` y sus `*.txt`). **No es el código del juego**: sirvió para decidir el diseño. Resultados clave (ya comunicados al usuario):

- Supervivencia del Nexo con la IA Normal, 50 semillas de validación: sin escudo vs R12/5 s → IA típica 73,1 → 78,3; 6 torretas frontales 75,5 → 78,4; anillo apretado 51,8 → 55,7; economía primero 43,8 → 62,0; torretas adelantadas 74,1 → 75,1; anillo mixto 60,8 → 102,8. R15 y 6 s: ≤ +2,2 s de diferencia, dentro del ruido (error estándar 2–8 s).
- La IA activa 0,1–1,1 veces por partida. Con recursos ilimitados el efecto del frente de torretas era ~10× mayor: **es una cota superior**, no el resultado esperado.
- Interceptación 3D de obuses: todos los impactos dentro del círculo se interceptan; un 23 % de los cruces «horizontales» eran obuses que vuelan **por encima** de la cúpula; el punto 3D de entrada está a mediana 8,4 u de altura. Bombas: el 51 % de las que caen dentro se sueltan dentro del volumen de la cúpula.
- Barrera: R=12 casi no se activa; con R=15 y deslizamiento completo hay 19,7 inversiones/s o vueltas; proyectado: 0 inversiones y 0 entradas.

Los experimentos de la **tarea T4** deben repetirse con el código real del repo (el prototipo no sustituye la medición final).

## 5. Tareas pendientes (en orden)

### T1 — Arreglar el único test que falla ✅ HECHA

Archivo: `web/src/dev/shieldIntegration.test.ts`, test «`… a shield that expires before the shell arrives does not stop it, and one that rises around it does`» (se ejecuta una vez por bando atacante).

- **Causa:** no era un fallo del código del juego, sino del escenario del test. Los 3 desplazamientos de impacto de la salva (`ARTILLERY_IMPACT_OFFSETS`) **no son simétricos entre bandos**, así que con el objetivo a 14 u del centro ningún obús del lado `player` caía dentro de la cúpula.
- **Corrección:** el objetivo descubierto pasa a `zc - 13.5` (justo fuera de la cúpula bajo la regla de huella). Desde ahí, el obús #1 cae dentro de la cúpula para ambos bandos. Además se vio que, contra el escudo de la IA (`defender === 'enemy'`), el obús #0 **aterriza fuera pero su arco 3D cruza la cúpula**, y también se intercepta: por eso el test espera `[0, 1]` contra el escudo enemigo y `[1]` contra el del jugador, y comprueba el daño exacto de los obuses no interceptados (`salvo.damagePerImpact`).
- **Verificación:** `npx tsx --test --test-name-pattern="shield that expires before the shell arrives" web/src/dev/shieldIntegration.test.ts` → 2/2; archivo completo 18/18; `npm test` 629/629; typecheck 0 errores.
- El test sigue comprobando lo importante: un escudo levantado con obuses ya en el aire detiene los que cruzan la cúpula, y solo ellos.

### T2 — Completar y endurecer los escenarios integrados (sección 6 del encargo) ✅ HECHA

Requisito del usuario: **no se da la tarea por completa solo con tests unitarios ni geometría**; hay que probar ambas direcciones con comandos de recompensa reales.

Matriz actual en `shieldIntegration.test.ts` (usa `runAiMatch` con la IA real y `activateReward` real para el humano; y una clase `Arena` para casos controlados):

| Escenario | Estado |
|---|---|
| IA artillería (Normal) / bombardeo aéreo (Difícil) contra el escudo del humano: lanzado antes de levantar el escudo | ✔ |
| Lo mismo, lanzado después de levantarlo (solo apunta a lo descubierto) | ✔ |
| Todo cubierto: la IA no lanza y no cobra | ✔ |
| Humano artillería/aéreo contra el escudo de la IA (la IA lo levanta por su propia decisión): lanzado antes | ✔ |
| Humano contra escudo de la IA ya activo: apunta a lo descubierto; rechazo `no-valid-target` sin cobrar | ✔ |
| Explosión que solapa protegidos y no protegidos; varios objetivos en un área | ✔ (`Arena`, ambos bandos) |
| Obuses por encima / rozando la cúpula (barrido de 5 puntos) | ✔ parcial (barrido genérico; el caso «aterriza fuera pero el arco cruza la cúpula» queda cubierto por T1) |
| Escudo que expira antes de la llegada | ✔ |
| Escudo que se levanta con obuses en el aire | ✔ (T1) |
| Avión entra con bombas / bombas soltadas antes de entrar | ✔ |
| Bombas soltadas dentro del volumen de la cúpula, con comandos reales | ✔ (T2) dos tests nuevos por cada dirección de ataque; ver «Resultado de T2» |
| Costes y enfriamiento una sola vez en todas las direcciones | ✔ en los de IA→humano y humano→IA; revisar que cada escenario nuevo lo compruebe |

**Resultado de T2 (2026-12-07).** Cuatro tests nuevos en `shieldIntegration.test.ts` (dos por dirección de ataque, jugador→IA e IA→jugador), todos con los comandos reales `activateReward` de `air_strike` y `defensive_shield`:

1. *Bombas que salieron del avión dentro del volumen de la cúpula antes de levantarse el escudo.* El avión sobrevuela el centro del Nexo (una vez hacia él y otra alejándose). Se juega hasta que **dos bombas se han soltado dentro del volumen** (distancia 3D al centro < 12, calculada con `bombReleaseHeight`) y aún no ha caído ninguna; entonces la defensa activa el escudo. Se comprueba: ninguna explota, la base no pierde vida (y el mismo ataque **sin escudo sí la daña**, como control), toda bomba que estaba cayendo se detiene dentro de la cúpula, lo que seguía a bordo se desarma o se detiene en su caída, cada bomba termina exactamente una vez, onda sobre la superficie en cada parada, ataque cobrado una vez (CP y oro) con un solo enfriamiento global y escudo cobrado una vez con su duración completa.
2. *Escudo ya levantado y avión sobre la cúpula* (barrido de 2 rumbos × 4 objetivos descubiertos pegados al borde). Cada bomba acaba **exactamente una vez**: cae fuera de la cúpula, se detiene en su caída sobre la superficie, o se desarma a bordo; lo cubierto no pierde vida; lo descubierto la pierde si y solo si cayó alguna bomba; las explosiones absorbidas y las paradas dibujan una onda cada una sobre la cúpula correcta. El barrido exige además haber visto los tres desenlaces (desarme, parada en caída, caída fuera), para que no pueda pasar en vacío.

Hechos que descubrió el barrido (útiles para T3 y el informe): con el escudo ya levantado, de las 64 bombas del barrido (2 rumbos × 4 objetivos × 2 bandos × 4 bombas) solo **una** se soltó dentro del volumen (a 11,82 del centro, para un radio de 12: escudo de la IA, objetivo `(0, 13.5)`, rumbo hacia la base) y se detuvo en su caída; el resto o se soltó fuera, o no llegó a soltarse porque el avión que entra en la cúpula desarma antes todo lo que lleva a bordo. Por eso el caso 1 (escudo que se levanta con bombas ya soltadas dentro del volumen) es el que cubre esa fila de forma determinista. Rumbo hacia el Nexo: las bombas se sueltan fuera y alguna se detiene al caer sobre la huella; rumbo alejándose del frente: el avión entra primero y desarma las 4.

Verificación de que los tests no son vacíos (mutaciones temporales, restauradas y comprobadas con `md5sum`): sin interceptación de bombas en caída → fallan 5 tests; sin desarme de carga → fallan 4; sin interceptar lo que ya está dentro al levantarse el escudo → fallan 6 (incluidos los del dominio). Pruebas: `npx tsx --test web/src/dev/shieldIntegration.test.ts` 22/22; `npm test` 633/633; `npm run typecheck` 0 errores.

Aceptación: todas las filas ✔, con aserciones que comprueban **salud, coste, enfriamiento, eventos y ondas** (no solo geometría). Si algún caso no se puede automatizar por una limitación de arquitectura, explícalo y aporta otra prueba de extremo a extremo; no lo declares probado.

Limitación conocida a documentar: `GameApplication.ts` es una clausura monolítica con DOM/WebGL y no se puede ejecutar en tests. Su cableado se verifica con typecheck, `npm run build` y porque los tests alimentan `ShieldFeedback`/`ShieldRippleView` con los mismos eventos. Propón en el informe una **lista de comprobación manual** (ver T5).

### T3 — Huecos de tests de la sección 11 del encargo ✅ HECHA

Revisa y completa lo que falte (muchos ya existen; confírmalo contra `git diff` y los tests):

- Movimiento: entrada aliada, bloqueo, infiltrados, no reentrada, pasos grandes, sin vibración ni vueltas infinitas, limpieza del ciclo de vida. (Existen en `shield.test.ts` y `shieldGeometry.test.ts`; añade un caso con la simulación completa que pruebe «sin vueltas infinitas» durante todo el escudo con un objetivo que obligue a rodear la cúpula, y que el soldado bloqueado queda a `R + 0,01`.)
- Construcción: `shieldCommands.test.ts` cubre huella dentro/solapada/tangente; falta explícitamente «huella totalmente fuera cerca del borde» y «preview confirmado tras expirar» (el segundo ya está parcialmente). No hay forma de ejecutar `GameApplication`; el refresco del preview se prueba con `shieldStateKey`.
- Paridad: añadir un test que ejecute el **mismo escenario** con `GameApplication`-equivalente (política vía `BattleSimulation`), `aiMatchRunner` y `MatchHarness` y compare resultados (salud, eventos de interceptación).
- Determinismo/regresión: confirmar que los tests de orden de sorteos de la IA (`executeEnemyTurn.test.ts`, `enemyAi.test.ts`, comparación con el ejecutor legado) siguen verdes y que reservar oro no consume sorteos. Los tests de línea de tiempo de strikes solo cambian donde se pretendía.

**Resultado de T3 (comprobado el 2026-12-13, sin escribir tests nuevos en esa revisión).** Los cuatro huecos ya estaban cubiertos por tests existentes que pasan (148/148 en los archivos de escudo y de IA; suite 662/662):

- *Movimiento en simulación completa.* `match/shield.test.ts`: `… charging it for the whole five seconds: nobody gets in, jitters, circles or turns back` (3 formaciones × 2 bandos; un `PathTracer` exige 0 inversiones, arco ≈ 0 y que el soldado bloqueado quede a `R + SHIELD_BOUNDARY_EPSILON` = `R + 0,01`, y que entre en cuanto expira); `a soldier whose way is across the dome goes round it within the five seconds, hugging it, never inside` y `a target behind the dome is reached by going round once; a target dead behind it parks the soldier at the edge` (objetivo que obliga a rodear la cúpula).
- *Construcción.* `commands/shieldCommands.test.ts`: `near the dome's edge, a footprint clear of it may be built and one touching it may not, for every structure, on the axis, the side and the corner` (huella fuera a 0,01 del borde) y `a placement preview made before the shield is refused once confirmed under it, and is valid again the moment it expires` (preview confirmado tras expirar, con `shieldStateKey`).
- *Paridad.* `dev/shieldParity.test.ts`: el mismo escenario con el bucle del juego, `aiMatchRunner` y `MatchHarness` termina igual (`deepEqual` de entidades, interceptaciones, impactos e infiltrados), y no depende de la tasa de fotogramas. Limitación: `GameApplication` no se puede ejecutar sin DOM/WebGL, así que su bucle está reescrito dentro del test con el mismo orden y la misma aritmética de reloj.
- *Determinismo.* `ai/enemyAi.test.ts` (reservar oro no consume sorteos; tras reservar, los sorteos siguen exactamente igual; sin amenaza el turno es el de siempre), `executeEnemyTurn.test.ts`, `aiExecutor.comparison.test.ts` y el test de repetibilidad de `shieldParity.test.ts`.

### T4 — Experimentos de IA con el código real ✅ HECHA (salvo `C2`)

Objetivo: demostrar con el código del repo (no el prototipo) lo que pide el encargo (sección 9 y 8.4):

- Compara Fácil / Normal / Difícil con recursos reales (oro y CP), semillas pareadas y una ventana de validación distinta de la de ajuste (p. ej. ajustar con semillas 1–30, validar con 101–150), contra una IA atacante Difícil.
- Diseños defensivos: IA típica, 6 torretas frontales, anillo apretado, y 2–3 diseños «humanos» razonables (documenta que son supuestos).
- Radio 12 vs 15, 5 s vs 6 s con el modelo de recursos real; confirma que la elección de R=12/5 s se mantiene (si no, informa al usuario antes de cambiar nada).
- Métricas: supervivencia del Nexo, unidades eliminadas, daño absorbido, estructuras y tropas protegidas, número de activaciones, oro y CP gastados, **activaciones tardías** (con infiltrados ≥ 3 o Nexo < 80 %), **activaciones innecesarias** (daño absorbido < 150 y sin bajas), si la IA eligió escudo cuando un refuerzo valía más (comparar contra una variante «solo refuerzos»), CP gastado en ofensivas que impidió un escudo valioso.
- Comprobar: **Difícil no rinde sistemáticamente peor que Normal** y las diferencias son significativas (barrer situaciones; el test `shieldAdvisor.test.ts` ya tiene un barrido básico); Fácil no depende solo del 30 % de vida.
- `runAiMatch` (`web/src/game/ai/aiMatchRunner.ts`) ya ofrece `setup`, `onFrame`, `onStrikeEvents`, `onShieldEvents`. Pon los scripts **fuera del repo** (p. ej. `~/shield-proto`) o, si son útiles, como test acotado y rápido; no añadas experimentos pesados a `npm test` (la suite dura ~15 s).
- Aceptación: tabla de resultados + conclusión honesta (incluye lo que salió mal o no se pudo medir). Si algo contradice el diseño aprobado, **detente y consulta al usuario**.

### T4 — hallazgos y correcciones (2026-12-10)

Con el asesor original, Normal y Difícil activaban el escudo en ≈ 0,1 partidas de cada una (efecto ≈ 0 frente a su gemelo sin escudo). Diagnóstico con trazas del código real: (1) el beneficio solo era positivo cuando la oleada ya disparaba a activos cubiertos, es decir con ventana 0 y sin tiempo para reunir oro; (2) la regla «hueco ≤ 120 y 1,5 s de holgura» solo permitía reservar con ≈ 55 de oro por reunir; (3) la reserva se volvía a decidir en cada paso, con lo que parpadeaba y soltaba el oro. Correcciones (solo asesor y reserva): predicción de objetivo por unidad (más cercano, daño repartido por objetivo, eficiencia 0,5 y desgaste por el fuego propio), tiempo-para-pagar frente a tiempo-hasta-necesidad con ingreso no garantizado, histéresis de la reserva, y gasto del sobrante por encima del precio. Sin cambios de CP (el 98–100 % de los CP que faltaban no se habían generado). Scripts y resultados fuera del repo: `~/shield-proto/real/`; para repetir o ampliar las pruebas lee `~/shield-proto/real/TRASPASO-PRUEBAS.md` (reglas, cómo ejecutar, supuestos del banco, resultados de referencia y pruebas pendientes).

### T4 — cierre: regresión de Difícil `front6` y política de reserva (2026-12-13)

**Problema.** Con el asesor de T4, Difícil en `front6` perdía −4,65 s [−9,09, −0,62] frente a su gemelo sin escudo (cinco semillas: 112, 129, 104, 115, 108 → −174 de −233 s). Se investigó sin tocar el repo (copia instrumentada fuera del repo; paridad 300/300 con los resultados guardados).

**Causa demostrada (no es un valor atípico).**
- Mientras se reserva y el oro no llega al precio más un fusilero, el turno entero se salta: el 98–99 % de los turnos con reserva no entrenan ni construyen nada; los barracones están ociosos el 81 % del tiempo en reserva (21 % fuera). Nada ya encolado se cancela.
- Reservar sin llegar a levantar nunca el escudo cuesta −7,20 s [−8,95, −5,66]; levantarlo recupera +3,16 s. Neto con el asesor anterior (130 semillas × 3 secuencias): −4,04 s [−5,69, −2,43]; ventana fresca 201–250: −4,37 s. El efecto se reproduce con 12 secuencias aleatorias distintas (todas negativas) y entre mitades de secuencias (r = 0,76).
- El 42 % de las reservas acababa por la tolerancia de duda de 3 s (media 4,3 s) sin activar; solo el 9 % por el tope de 8 s. Cambiar el tope (4/12 s) o el veto (5/20 s) no arreglaba nada o recortaba activaciones; lo que pesaba era la duda.
- Sin reservas el escudo no se activa nunca (el oro no llega a 220): no se puede quitar la reserva, solo acortarla.

**Cambio aplicado** (solo asesor): `RESERVE_DOUBT_SECONDS` 3 → 0, igual en Fácil, Normal y Difícil (constante compartida). La primera decisión en que el plan deja de valer la pena aún retiene el oro y la siguiente lo suelta, sea cual sea el ritmo de decisión del nivel (0,35 s Difícil, 0,7 s Normal, 1,25 s Fácil; no es «soltar al instante»). Sin cambios en radio, duración, costes, enfriamiento, tope de 8 s, veto de 10 s, reserva parcial (solo el precio del escudo) ni orden de sorteos. Tests: el test de la duda se reescribió (una decisión, tres niveles) y se añadió uno de parpadeo acotado por tope y veto; el primero falla si se vuelve a poner 3 s.

**Validación** (código real del repo; banco en `~/shield-proto/real/f6/`, informe en `~/shield-proto/real/f6/INFORME-FRONT6.md`).
- Paridad: 540/540 partidas (3 dificultades × 6 diseños × semillas 1–30) idénticas entre el código entregado y la variante validada.
- Ventanas usadas en la elección: 1–30, 101–150 y 201–250 (ya vistas). **Reserva de validación nueva: semillas 301–350**, 6 diseños, antes vs después:
  - Difícil: +1,84 s [+1,05, +2,80] (frente al gemelo: −0,01 → +1,83 [+0,60, +2,88]); `front6` con 3 secuencias: −3,57 [−6,35, −1,23] → +1,69 [−0,00, +3,33], mejora +5,27 [+3,26, +7,67].
  - Normal: +0,99 s [+0,55, +1,46] (frente al gemelo +2,14 [+1,27, +3,09]).
  - Fácil: +0,05 s [−0,03, +0,15]: sin cambio (frente al gemelo −0,14 [−1,34, +0,74]).
  - El 76 % de los 900 pares difiere ≤ 0,5 s; 62 mejoran > 5 s y 9 empeoran > 5 s (peor: −31 s, una semilla de Normal `humanC`).
  - Ningún diseño de Normal o Fácil empeora de forma significativa. Difícil `humanA` −0,40 [−1,3, +0,1] (n. s.).
- Parpadeo y cortes de producción (1–30 y 201–250, todos los diseños; `front6` Difícil 130 semillas × 3 secuencias): en Difícil hay más reservas por partida (1,61 → 2,80; el 35 % dura ≤ 1 s y el 23 % de los reinicios ocurre en ≤ 1 s) pero menos tiempo retenido (7,8 → 6,8 s por partida), menos barracones ociosos en reserva (12,2 → 9,0 s) y más unidades/s (0,597 → 0,607); la reserva más larga sigue siendo 8,1 s. Normal: 1,21 → 1,52 reservas por partida sin ninguna de ≤ 1 s. Fácil: sin cambio. Es decir, hay algo de entra-y-sale en Difícil, pero cada uno cuesta uno o dos turnos y el total de producción retenida baja; no se amortiguó más.
- `B` (radio 12/15 × duración 5/6 s con el asesor final, semillas nuevas 401–430, 6 diseños): R = 12 y 5 s se mantienen. 15/5 empeora (Normal −0,81 [−1,29, −0,24], Difícil −1,04 [−1,63, −0,48]); 12/6 y 15/6 quedan dentro del ruido (±0,2).
- Pruebas: `shieldAdvisor.test.ts` 22/22; `npm test` 662/662; `npm run typecheck` 0 errores. `npm run build` no se ha ejecutado (es T5).

**Lo que sigue sin resolver o sin medir.**
- `C2` (dificultades tal como se entregan, con su economía) no se repitió con el asesor final; Normal/Fácil se validaron con la economía Normal del banco.
- Celdas aún negativas frente a no tener escudo, ya presentes antes del cambio: Difícil `humanA` −4,56 s [−10,7, −0,1] y Fácil `humanA` −5,68 s [−12,5, −1,1] (la regla simple de Fácil no se tocó); Fácil `humanB` −1,47 s. En Difícil `front6` el escudo queda en neutro o ligeramente positivo, no en ganancia clara (+1,69, IC con el 0 en el límite).
- Un solo tipo de atacante; una secuencia aleatoria por semilla fuera de `front6`.
- Pendientes de la lista de `TRASPASO-PRUEBAS.md`: 4 (Fácil `humanA`), 5 (robustez del atacante), 7 (`cpBlocked`), 8 (test de escena).
- No se hizo commit ni push.

### T5 — Rendimiento, build y comprobación manual

- Ejecuta `npm run build` y confirma que pasa.
- Rendimiento: lee `docs/performance/2026-11-14-referencia-rendimiento.md` (método y valores de referencia) y mide el coste por paso con el escudo activo vs inactivo (hay perfilador `SimulationProfiler` en `BattleSimulation`). El coste añadido esperado es un test segmento-esfera por proyectil hostil y un test de barrera por soldado enemigo en movimiento, **solo con escudo activo**; con el escudo inactivo debe ser una consulta booleana por llamada. Reporta cifras reales y cualquier regresión.
- Lista de comprobación manual para el usuario (no automatizable): activar el escudo propio y ver cúpula del radio exacto (el ecuador coincide con el área protegida), ondas al recibir fuego, preview de construcción que se pone en rojo al activarse y vuelve al expirar sin mover el ratón, aviso «No se puede construir bajo un escudo activo», artillería y bombardeo enemigos detenidos visiblemente, sin explosión sobre estructuras cubiertas.

### T5 — cierre (2026-12-15)

**Estado: validación técnica satisfactoria (automática y navegador). Validación funcional cualitativa en teléfono real: realizada por el usuario. Mediciones de rendimiento en el dispositivo: PENDIENTES.** Informe completo, con tablas y método: `docs/superpowers/plans/2026-12-15-escudo-defensivo-t5-informe.md`. T5 no modificó código.

*Validación automática (verificada):*

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` | 0 errores |
| `npm test` | 662/662 (126 en las suites del escudo) |
| `npm run build` | OK, 7,25 s, 106 módulos (HEAD: 101). Único aviso: chunk > 500 kB, anterior al escudo |
| Bundle JS | 706,31 → 726,55 kB (+20,24 kB, +2,9 %); gzip 189,09 → 196,03 kB (+6,94 kB, +3,7 %); CSS sin cambio |

*Validación en navegador (verificada, sin dispositivo físico):* Chrome 155 headless con GPU integrada, escritorio 1280×720 y móvil emulado 412×915 táctil; 0 errores de consola.
- Comprobado en navegador: activación y expiración con costes y enfriamiento; Nexo sin pérdida de vida durante los 5 s bajo ataque real de la IA (Pesadilla); construcción rechazada dentro de la cúpula sin cobro y permitida fuera, con ratón y toque; proyectiles normales; el ecuador de la cúpula coincide con el radio 12; sin fugas tras 10 activaciones; build de producción sirviendo 40 s de partida sin errores.
- **No comprobado en navegador** (solo con tests automáticos): estructuras y soldados protegidos, infiltración y movimiento, intercepción de obuses y bombas (solo se vio que los ataques propios no regresan respecto a `HEAD`) y escudo de la IA (no hay gancho para forzarlo).

*Rendimiento (orientativo):* comparación válida solo contra `HEAD` en la misma sesión. Fotogramas equivalentes a `HEAD` en escritorio y móvil emulado; la variación entre ejecuciones de una misma versión supera la diferencia entre versiones y el portátil tenía carga 3–8. Con el escudo activo a mitad de medición, la simulación subió +0,06 a +0,27 ms con solo 4 muestras: indicativo, no concluyente. Microbench en Node: decisión de la IA con asesor p95 ≤ 0,17 ms; paso de simulación sin coste medible con la política inactiva.

*Teléfono real: dos cosas distintas.*
- **Validación funcional cualitativa: REALIZADA por el usuario.** En un teléfono real, la IA levantó su escudo en partida real y el resto de la guía manual (activación y expiración, cúpula, protección y movimiento, construcción táctil, estabilidad y sensación de rendimiento) se dio por correcto. Es una revisión cualitativa: no hay registro por escenario ni capturas.
- **Mediciones de rendimiento en el dispositivo: PENDIENTES.** No hay dispositivo identificado, ni escenario, ni cifras de FPS o tiempo de fotograma, ni sesión sostenida de memoria y térmica (lo que exigen `AGENTS.md` §7.1 y §11), y no se generó el APK. **No se debe afirmar que el rendimiento está medido o verificado en dispositivo real**; las cifras de este documento son de navegador y Node. Pendiente: fotogramas en combate con y sin escudo en un dispositivo identificado, y confirmar O1 (cúpula en vertical) en pantalla real.

*Observaciones registradas (no corregidas, no bloquean T6):*
- **O1 · Cúpula recortada en vertical.** En móvil en vertical con el zoom por defecto, la cúpula rebasa los bordes laterales de la pantalla. Se observó y no se corrigió; falta decidir si es un defecto o es aceptable, y confirmarlo en un dispositivo físico.
- **O2 · Pico de IA sin explicar.** En una ejecución del navegador (portátil con carga ~8) apareció un pico de 22,8 ms que no se reprodujo en Node y no se ha atribuido a ninguna causa. No hay evidencia de que tenga relación con el escudo ni de que no la tenga. Repetir con el portátil en reposo.
- Siguen abiertos, ya conocidos: doc-comment huérfano en `web/src/GameApplication.ts` (~línea 1235), para T7; aviso de chunk > 500 kB heredado.

### T6 — Registrar el trabajo de IA diferido ✅ HECHA (2026-12-15)

En un documento de planificación **existente** y apropiado, siguiendo sus convenciones (los planes están en `docs/superpowers/plans/`, las especificaciones en `docs/superpowers/specs/`; el candidato natural es `docs/superpowers/specs/2026-11-14-ia-enemiga-ordenes-niebla-design.md`, que trata de la IA y la niebla; lee su estructura primero y añade una sección «Trabajo futuro» o la equivalente). Registra exactamente los cuatro puntos de la sección 2. **No implementes nada de ello.**

Además: busca referencias obsoletas en `docs/` y `README.md` (`grep -rn -i "reducción\|50 %\|escudo\|applyFactionShield\|modifyDamage\|shieldHealthThreshold" docs README.md`). `docs/audits/2026-11-14-auditoria-responsabilidades.md` menciona `modifyDamage`/«Reducción del escudo» como estado histórico de una auditoría fechada: no la reescribas; si procede, añade una nota breve de que el diseño cambió.

**Resultado de T6 (2026-12-15).** Solo documentación; no se implementó nada de lo diferido y el alcance del escudo no cambió.

- **Dónde se registró:** nueva sección «11. Trabajo futuro diferido» al final de `docs/superpowers/specs/2026-11-14-ia-enemiga-ordenes-niebla-design.md` (el documento de planificación de la IA; sin sección de trabajo futuro previa, no se tocó nada anterior). Se registran, como objetivos futuros y no como tareas actuales, los cinco puntos que pidió el usuario después de T5, que sustituyen a la lista de cuatro de la sección 2 de este documento:
  1. arquitectura estratégica de decisión de la IA, extensible (11.1);
  2. futuras órdenes Mantener posición y Atacar (11.2): ya estaban diseñadas en las secciones 5.1 y 6.7 y en las fases 5-7 de esa especificación; solo se confirma que siguen diferidas;
  3. mejor uso estratégico de la artillería y del bombardeo aéreo (11.3);
  4. estrategia de recuperación económica y militar basada en el escudo (11.4);
  5. investigación futura en teoría de juegos, inspirada en von Neumann (11.5): solo investigación, sin adopción decidida.
- **Los cuatro puntos de la sección 2** (torretas de emergencia, optimización general de construcción y producción, planificador económico general, rediseño general de estrategia/postura) se mantienen como diferidos y figuran en 11.6, relacionados con los objetivos nuevos donde corresponde. El rediseño de estrategia/postura **no se registra aparte**: ya es 11.1 (y §6.5, fase 4 y 11.2), para no duplicarlo.
- **Referencias obsoletas** (grep del encargo en `docs/` y `README.md`):
  - `README.md` describía `shield.ts` con la regla antigua («solo protege al Nexo», reducción de daño). Se corrigió esa línea para describir la cúpula actual.
  - `docs/audits/2026-11-14-auditoria-responsabilidades.md`: no se reescribió; se añadió una nota breve de que el diseño cambió.
  - Se dejan sin tocar, como registro histórico fechado, los planes y especificaciones de menú de recompensas, R2, R4 y R5, que citan `reduction`, `modifyDamage`, `applyFactionShield`, `shieldHealthThreshold` o «−50 %».
  - Las demás menciones del escudo en `docs/` (R3, R6, R7 y la referencia de rendimiento de 2026-11-14) son igualmente registro histórico del diseño anterior (por ejemplo, R6 describe el pulso de escala de la cúpula antigua) y tampoco se modificaron; no se revisaron una a una.
- **Estado de T5 y observaciones:** actualizados en este documento y en el informe de T5 (validación técnica satisfactoria; validación funcional cualitativa en teléfono realizada y mediciones de rendimiento en el dispositivo pendientes; O1 y O2).
- **Conservado:** todos los cambios previos del árbol, incluido `graphify-out` (no se ejecutó `graphify update .`). Sin commit ni push.

### T7 — Revisión final del código

- `git diff` completo: sin código muerto, sin `console.log`, sin comentarios sobrantes, sin referencias a `applyFactionShield`, `modifyDamage`, `shieldHealthThreshold`, `applyShieldReduction`, `reduction`, `shellOrigin` (`grep -rn` en `web/src`).
- Confirma que `legacyRewardTimeline.ts` (fixture de comparación) solo cambió en la firma de `applyRewardDamage` y que las comparaciones nuevo-vs-legado siguen verdes.
- Confirma que el multiplicador de oro por dificultad se aplica igual al jugador y a la IA dentro de una dificultad.
- Confirma que en la partida real `GameApplication` reinicia `lastShieldKey` y crea una política nueva por partida (el estado de infiltrados no sobrevive a un reinicio).
- Confirma que nada diferido (T6) se implementó por accidente: la IA **no** construye torretas de emergencia ni cambia producción.

**Resultado de T7 (2026-12-16).** La revisión en sí fue de solo lectura; las dos correcciones aprobadas después están en «Correcciones de T7», más abajo. Estado: `npm run typecheck` 0 errores; `tsc --noEmit --noUnusedLocals --noUnusedParameters` sin avisos (sin tocar `tsconfig.json`); `npm test` 662/662; `git diff --check` limpio. Los 41 archivos modificados (+2 borrados) y los nuevos son todos del escudo; no hay cambios en `definitions/`, `initialBattle.ts`, estadísticas, ingresos ni costes de otras recompensas.

| Comprobación | Resultado |
|---|---|
| Sin `applyFactionShield`, `modifyDamage`, `shieldHealthThreshold`, `applyShieldReduction`, `shellOrigin` ni `reduction` en `web/src` | ✅ 0 coincidencias. Tampoco quedan importaciones de `rendering/ballisticArc` |
| Sin `console.log` añadido | ✅ El único `console.*` (`console.info` de diagnóstico, `GameApplication.ts:1921`) ya está en `HEAD` |
| Sin TODO/FIXME/`debugger` en archivos tocados | ✅ |
| Comentarios añadidos | ✅ describen el comportamiento actual, sin narrar historia, salvo el huérfano (hallazgo 2) |
| `legacyRewardTimeline.ts` | ✅ solo cambió la llamada a `applyRewardDamage`: se quitó el argumento `difficulty` (1 línea añadida, 2 quitadas). Comparaciones nuevo-vs-legado verdes (`rewardExecution`, `aiExecutor.comparison`, `executeEnemyTurn`: 38/38) |
| Multiplicador de oro por dificultad | ✅ Se aplica en un solo sitio (`getRewardDefinitionForDifficulty`, `rewardSystem.ts:185`), solo en función de la dificultad. `activateReward` usa el mismo `ctx.difficulty` para ambos bandos; el UI y la IA leen la misma función |
| Partida nueva: `lastShieldKey` y política | ✅ `startNewGame` crea `MatchState` nuevo (con `shieldInfiltrators` vacío), pone `lastShieldKey = ''` y crea un `BattleSimulation` nuevo, que construye su `ShieldPolicy` mediante `createShield`. Verificado leyendo el código: `GameApplication` no se puede ejecutar en tests |
| Nada diferido implementado | ✅ El diff de `enemyAi.ts` solo reserva oro/CP para el escudo y compara contra alternativas que ya existían (la torreta solo cuenta si la IA aún construye hacia su objetivo de torretas). No cambian `buildChance`, `tankChance`, objetivos de estructuras, intervalos, ingreso enemigo, `rewardPreference` ni zonas de construcción. Sin torretas de emergencia, planificador económico ni cambios de postura |

*Nota conocida, no es un hallazgo nuevo:* mientras la IA reserva oro para el escudo puede saltarse la producción y la construcción de un turno (documentado y medido en «T4 — cierre»).

*Hallazgos (aplicados después con aprobación del usuario):*
1. **Código muerto, menor.** `distanceToZoneCentre` en `web/src/game/shieldGeometry.ts:35` está exportada y no la usa nadie, ni siquiera los tests. Propuesta: borrar esas 3 líneas.
2. **Comentario huérfano, cosmético.** `web/src/GameApplication.ts:1235` («Refills the reused shield flags…») está apilado sobre el comentario de `refreshPlacementOnShieldChange` y no describe esa función; parece pertenecer a `currentShieldState` (unas líneas más abajo). Propuesta: moverlo.

*Observaciones sin acción propuesta:* `GameApplication` conserva `shieldPolicy` tras terminar la partida (retiene el mundo viejo hasta la siguiente; solo se usa con simulación viva, así que no tiene efecto). `shieldZoneOf`, `activeShieldOf` y `pruneInfiltrators` se exportan pero solo se usan dentro de `shield.ts`.

**Correcciones de T7 (2026-12-16, aprobadas por el usuario).** Solo estas dos, sin refactorizaciones adicionales:
1. Se eliminó `distanceToZoneCentre` de `web/src/game/shieldGeometry.ts` (3 líneas y su línea en blanco). Antes se comprobó que no tenía referencias en `web/`, ni importaciones `import *`, reexportaciones, claves de cadena o accesos por índice; la única mención restante estaba en esta documentación.
2. El comentario «Refills the reused shield flags from the match state; the view only draws them.» pasó a documentar `currentShieldState` en `web/src/GameApplication.ts`, que es la función que rellena esas banderas (`shieldState`) y cuyo resultado solo dibuja `battlefieldView.syncShields`. Quedó un único comentario sobre `refreshPlacementOnShieldChange`.

No se tocaron los exports de `shield.ts`, el ciclo de vida de `shieldPolicy` ni nada más. Verificación posterior: `npm run typecheck` 0 errores, sin avisos de `--noUnusedLocals/--noUnusedParameters`, `npm test` 662/662, `git diff --check` limpio. Solo cambiaron en disco esos dos archivos de código. Sin commit ni push.

### T8 — Informe final al usuario

Exigido por el encargo, en este orden: (1) comportamiento implementado; (2) archivos y módulos cambiados; (3) cambios de arquitectura y dependencias; (4) tests ejecutados y resultados; (5) typecheck y build; (6) resultados de los escenarios integrados de artillería y bombardeo en **ambas** direcciones; (7) resultados de los experimentos de IA y gestión de recursos; (8) rendimiento; (9) limitaciones o casos sin probar; (10) confirmación de que no se implementó lo diferido. Distingue hechos verificados, mediciones de prototipo, supuestos y recomendaciones. Menciona que **no se hizo commit ni push** y que `graphify-out` no se tocó (y por qué no se ejecutó `graphify update .`).

## 6. Trampas ya encontradas (ahórrate el tiempo)

- Un fusilero ataca desde exactamente su alcance (14 u): con R=12 la barrera casi nunca se activa; para probar la barrera con soldados reales usa `range = 0` (como en `match/shield.test.ts`) o un radio mayor.
- La torreta aliada mata a un fusilero atacante enseguida: en tests de interceptación apunta contra un **generador** (sin arma) para que el enemigo siga disparando.
- Los obuses salen de la posición del Nexo atacante; los desplazamientos de impacto de las salvas **no son simétricos entre bandos**, y un obús puede aterrizar fuera del círculo y aun así cruzar la cúpula con su arco 3D (se intercepta). No des por hecho dónde cruza cada obús: imprime `match.strikes.active[0].shells` y los eventos.
- El avión enemigo vuela con rumbo `(-1, 0)`; para el jugador hay que pasar `heading`.
- La IA cuenta con CP de las bajas que provocan sus propias estructuras: no afirmes un CP exacto final en escenarios con combate; usa `rewards.combatPointsSpent` o capturas inmediatas antes/después del comando.
- Una carga que entra pronto en la cúpula desarma **todas** las bombas aún no soltadas, incluso las de objetivos fuera; las ya soltadas caen normalmente y se comprueban durante la caída.
- `World.clear()` reutiliza ids de entidad; el estado de infiltrados vive en `MatchState` precisamente por eso.

## 7. Comandos útiles

```bash
cd "/mnt/D4B873F1B873D10A/Dev/Guerra de bases"
npm run typecheck
npm test
npx tsx --test web/src/dev/shieldIntegration.test.ts
npm run build
git status --short
```

## 8. Criterios de finalización (del encargo)

La tarea está completa **solo** cuando: todas las mecánicas funcionan para ambas facciones; cúpula visible = área protegida; proyectiles, obuses y bombas se interceptan de forma consistente; infiltrados no neutralizados; movimiento y construcción correctos; jugador e IA usan los mismos mecanismos; la IA evalúa amenaza, oro, CP y refuerzos; **las interacciones de artillería y bombardeo entre IA y jugador están verificadas en juego integrado en ambas direcciones**; tests relevantes, typecheck y build pasan; sin regresiones de rendimiento inaceptables; lo diferido sigue sin implementar.
