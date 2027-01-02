# R8 — Raíz de composición — Plan maestro

Fecha: 2026-12-20 · Commit base: `6d8f781` · Estado del documento: **R8.0 y las decisiones D1–D7 aprobadas por el usuario (2026-12-21), con las salvaguardas arquitectónicas discutidas. R8.1–R8.5 hechas y aprobadas** (ver la tabla); las demás tareas siguen sin iniciar y no se empieza ninguna sin aprobación explícita.

Evidencia y razonamiento: `docs/audits/2026-12-20-r8-0-auditoria-game-application.md` (las referencias `§` de este plan apuntan a ese documento). Estado vivo entre sesiones: `docs/superpowers/plans/2026-12-20-r8-traspaso.md`. Plantilla de informe de tarea: `docs/superpowers/plans/r8-tareas/_plantilla.md`.

> **Para quien ejecute una tarea:** lee este plan y el traspaso **antes de hacer nada**. Al terminar, actualiza el estado de la tabla de abajo, crea el informe de tarea y reescribe el traspaso (§8). No empieces la tarea siguiente sin aprobación explícita del usuario.

## Estado de las tareas

| Tarea | Título | Estado |
|---|---|---|
| R8.0 | Auditoría y plan | ✅ Hecha (2026-12-20) y **aprobada** (commit local `ec03967`, sin push) |
| R8.1 | Banco de caracterización determinista (sin cambios de código de producción) | ✅ Hecha (2026-12-24), aprobada por el usuario; commit local independiente autorizado por el usuario el 2026-12-25 (sin push; el hash está en `git log`). Informe: `r8-tareas/R8.1-banco-de-caracterizacion.md` |
| R8.2 | Borrar los espejos de oro muertos | ✅ Hecha (2026-12-26), aprobada por el usuario; commit local (sin push). Informe: `r8-tareas/R8.2-espejos-de-oro.md` |
| R8.3 | `SFX` → `platform/SoundEffects.ts` | ✅ Hecha y aprobada (2026-12-31), probada por el usuario en Android; commit local (sin push). Informe: `r8-tareas/R8.3-efectos-de-sonido.md` |
| R8.4 | Diagnóstico (1/2): observación y muestreo → `dev/` | ✅ Hecha y aprobada (2027-01-01); commit local `4084f8a` (sin push). Informe: `r8-tareas/R8.4-diagnostico-observacion.md` |
| R8.5 | Diagnóstico (2/2): escenarios → `dev/` | ✅ Implementada, verificada y aprobada (2027-01-02); commit local `e2e1c4e` (sin push). Informe: `r8-tareas/R8.5-diagnostico-escenarios.md` |
| R8.6 | Retroalimentación sensorial → `app/BattleFeedback.ts` | ⬜ No iniciada |
| R8.7 | Propiedad de los recursos de render → `app/PresentationStack.ts` y `dispose()` completo | ⬜ No iniciada |
| R8.8 | Higiene del estado por partida y orden del fotograma explícito (dentro de `GameApplication`) | ⬜ No iniciada |
| R8.9 | Cierre: verificación completa, rendimiento, revisión independiente y documentación | ⬜ No iniciada |

## 1. Objetivo

El objetivo original (auditoría de 2026-11-14, R8): «Composición final: simplificar la aplicación principal. Dejar `GameApplication` como punto de conexión entre ECS, render, UI y controles». Tras R8.0 se concreta así:

1. `GameApplication.ts` conserva **solo** construcción y cableado, ciclo de vida y estado por partida, orden del fotograma y enrutado de acciones/entrada (§8 de la auditoría). **No** se convierte en una fachada vacía ni se reparte su ciclo de vida.
2. Salen de él las **implementaciones especializadas**: síntesis de audio, herramientas de desarrollo y traducción de resultados a efectos sensoriales; y la **propiedad de los recursos de render** gana un único dueño.
3. **Comportamiento del juego sin cambios** (R8 es una refactorización, no una fase de funcionalidad). Los únicos cambios declarados están en §3 (D3 y D4) y ninguno afecta a la partida en producción.
4. **Criterio de éxito (no es un número de líneas):** ninguna implementación especializada en la raíz; propiedad de recursos completa; orden del fotograma explícito y documentado en el propio fichero; sin regresión observable; sin código de desarrollo en el paquete de producción. Estimación orientativa del tamaño final: ≈ 900–950 líneas (de 1.984) [inferencia, no compromiso].

## 2. Arquitectura propuesta (pendiente de aprobación)

```
web/src/
  GameApplication.ts            raíz de composición (≈ 900–950 líneas tras R8)
  main.ts                       sin cambios
  platform/
    SoundEffects.ts             R8.3  createSoundEffects(): síntesis Web Audio (hoja sin dependencias del cierre)
  dev/
    GameDiagnostics.ts          R8.4  muestreo por fotograma, lectura, entorno, entidades, recursos, consistencia
    diagnosticsScenarios.ts     R8.5  escenarios de estrés/partida/combate/recompensas y mutadores
    diagnosticsStartup.ts       R8.5  ?scenario= y blur=0
  app/                          NUEVA carpeta (decisión D2): módulos que unen dominio + render + audio
    BattleFeedback.ts           R8.6  resultados del dominio → sonido, hápticos, temblor, explosiones, avisos
    PresentationStack.ts        R8.7  crea, limpia por partida y libera TODOS los objetos de render
  app/*.test.ts, platform/SoundEffects.test.ts, dev/*.test.ts   pruebas de Node con dobles
tools/r8-harness/               R8.1  banco de caracterización (decisión D1)
```

**Qué se queda en `GameApplication`:** `initApp`/cableado, `startNewGame`, pausa, salir, `teardownMatch`, fin de partida, `animate` y sus fases, `commandContext`, `renderHud`, `bindActions`, `onPointer*`, integración de la IA y de los desbloqueos.

**Fronteras (se conservan):** `game/**` no importa `three`, `rendering/`, `ui/` ni `platform/`; los ficheros planos de `rendering/` no usan `window`/`document`; `app/`, `platform/` y `dev/` **no** son importados por `game/**` ni `rendering/**`; solo `GameApplication.ts` importa `app/*`; `main.ts` sigue siendo el único importador de `GameApplication.ts`. R8.6 añade una prueba de frontera para `app/` (siguiendo la convención de R6).

Cada módulo recibe sus colaboradores por **parámetros explícitos** (puertos mínimos, no un contexto global): nada de bus de eventos, contenedor de dependencias, clase base ni «Manager».

## 3. Decisiones (D1–D7 **aprobadas** por el usuario el 2026-12-21, con las salvaguardas arquitectónicas discutidas)

| Id | Decisión | Propuesta | Si se rechaza |
|---|---|---|---|
| D1 | ¿Versionar el banco de caracterización en `tools/r8-harness/` (Python + Playwright globales, **sin tocar `package.json`**)? | Sí (los guiones de T5 se perdieron al estar en `~/t5-work`) | Se guarda fuera del repo con su README en `docs/`; la red de seguridad sigue siendo la misma, pero se reconstruye si la máquina se limpia |
| D2 | ¿Nueva carpeta `web/src/app/` + prueba de frontera? | Sí: hoy no hay lugar permitido para módulos que unan dominio, render y audio (§3.3) | R8.6 y R8.7 se colocan junto a `GameApplication.ts` en `web/src/` |
| D3 | R8.2 borra los espejos de oro. La métrica **de desarrollo** `playerGold` pasa a `null` sin simulación (hoy devuelve un valor obsoleto) | Sí | Se conserva el espejo (y el anfitrión del diagnóstico mantiene 2 miembros más) |
| D4 | R8.7 hace que `dispose()` libere **todo** (vista, proyectiles, soldados del menú, terreno, contexto de audio, temporizador de 700 ms). `dispose()` **no se ejecuta en producción** (`main.ts` descarta el valor devuelto) | Sí | Se deja como está y se documenta |
| D5 | Política de commits | **Sin commit hasta que el usuario apruebe el informe de cada tarea**; entonces un commit local por tarea, `git add` con rutas explícitas (nunca `-A`), sin push, sin `graphify-out/` ni cambios ajenos. `graphify update .` tras cada tarea con código (`AGENTS.md` §16), sin commitear `graphify-out/` hasta un único commit de refresco al cierre | Se ajusta a lo que indique |
| D6 | Idioma de los documentos | Español, como el resto de `docs/` | — |
| D7 | Comprobaciones en dispositivo físico (las hace el usuario): audio tras R8.3 y sesión completa en R8.9 | Se piden explícitamente; **no se afirmará validación en dispositivo sin ellas** | Se documenta como no validado |

## 4. Reglas globales (valen para todas las tareas)

- Leer `CLAUDE.md` y `AGENTS.md` (ya cargado `@AGENTS.md`), este plan y el traspaso antes de tocar nada. Usar las herramientas **Filesystem** y **Desktop Commander** para el repositorio (preferencia fijada por el usuario).
- TypeScript estricto, sin `any`, sin `!`, sin dependencias nuevas, sin `.js` en `web/src/`.
- **Una tarea = una responsabilidad coherente.** Si durante una tarea aparece algo fuera de alcance, se **registra** en el informe y no se hace.
- **Traslado literal primero:** en tareas de extracción, el código se mueve **sin reescribirlo** y se comprueba con `git diff --color-moved=zebra`; cualquier cambio de lógica va en el informe como cambio declarado (no hay ninguno previsto salvo D3 y D4).
- **No cambian:** orden del fotograma, momento del `renderHud()` respecto a la resolución de muertes, orden `unidades → efectos → estructuras`, orden de creación en la escena, firmas y forma de `window.__gameDiagnostics`, `game/**`, `HudPresenter`, `GameUI`, `MapCameraController`, desbloqueos, mecanismos de fin de partida (§10.8 de la auditoría).
- No ejecutar `graphify update .` hasta terminar el código de la tarea; no reescribir `graphify-out/` a mano.
- Respetar el estado previo del árbol: no revertir cambios ajenos. Si el árbol no está limpio al empezar, **parar y preguntar**.

## 5. Verificación estándar (V-std)

Todas las tareas con código la ejecutan y anotan resultados en su informe. **Línea base a igualar o mejorar:**

| Paso | Comando | Base (6d8f781) |
|---|---|---|
| Tipado | `npm run typecheck` | 0 errores |
| Pruebas | `npm test` | 662/662 (R8 solo puede **aumentar** el total; ninguna prueba existente se modifica sin justificarlo) |
| Compilación | `npm run build` | OK; JS 726,55 kB (196,03 kB gzip); CSS 62,31 kB |
| Código de desarrollo fuera de producción | `grep -l "__gameDiagnostics\|runCombatScenario\|runStressScenario\|prepareRewardScenario\|MetricRing\|DiagnosticsOverlay\|checkVisualConsistency" dist/assets/*.js` | **0 ficheros** |
| Traslado literal | `git diff --color-moved=zebra` | solo traslado y cableado |
| Formato | `git diff --check` | limpio |
| Banco de caracterización | `cd tools/r8-harness && nohup python3 -u r8h.py check --jobs 3 > ~/.cache/r8-harness/check.log 2>&1 &` (≈ 8–11 min; leer el registro) | `IDENTICAL` en 6 escenarios × 6 categorías, salvo cambios declarados. **No vigila** el orden IA↔simulación ni escudo↔ataques |
| Fronteras | pruebas `*Boundary.test.ts` | en verde |

Rendimiento (solo R8.4, R8.7, R8.9 o si algo toca el bucle caliente): batería de R7/T5 (`runCombatScenario({ barracksPerSide: 4, warmupSeconds: 10, durationSeconds: 30 })`, escritorio y móvil emulado, 2 ejecuciones) **A/B contra `HEAD` en la misma sesión** (la variación entre ejecuciones supera la diferencia entre versiones, T5). Un pico aislado no es un fallo si no se reproduce.

---

## 6. Tareas

Cada tarea es independiente de revisar y verificable; se ejecuta en **una sesión**. El orden va de menor a mayor riesgo y cada paso reduce el anfitrión del siguiente.

### R8.1 — Banco de caracterización determinista — ✅ HECHA (aprobada)

Informe completo y evidencias: `docs/superpowers/plans/r8-tareas/R8.1-banco-de-caracterizacion.md`. Manual: `tools/r8-harness/README.md`.

**Objetivo:** la red de seguridad que no existía (auditoría §6.1, §10.6): ejecutar el juego **real** (`main.ts → createGameRuntime`) de forma reproducible y comparar efectos observables antes y después de cada tarea. **No modifica `web/`.**

**Qué se construyó** (en `tools/r8-harness/`, sin dependencias nuevas, `package.json` intacto):
- `init.js` (navegador): reloj virtual único que gobierna `Math.random` (sembrado), `performance.now`, `Date.now`, `requestAnimationFrame` (avance manual), `setTimeout`/`setInterval` y **`ResizeObserver`** (virtual); grabadoras de `AudioContext`, `navigator.vibrate`, cambios del HUD/avisos/modales y hash del buffer WebGL. *(No se usó el reloj falso de Playwright: no es determinista con este juego.)*
- `core.py` + `scenarios.py`: servidor de desarrollo, sesión de navegador, clics reales; seis escenarios S1–S6 que comprueban que sus acciones surtieron efecto.
- `r8h.py`: `list`, `record`, `determinism`, `check` (con `--rev SHA` y `--root DIR`) y `mutate`; informe por categorías (simulación, audio, vibración, HUD/DOM, lienzo, errores).
- `mutations.py`, `diagnose_scheduling.py`, `frame_trace.py`, `baseline/` (6 trazas + `meta.json`).

**Resultados frente a los criterios originales:**
1. *Dos ejecuciones idénticas:* cumplido. Dos pasadas S1–S6 idénticas; y la línea base corregida (`--rev 6d8f781`) frente al árbol de trabajo `ec03967` y frente a un `check` final con el código final: `IDENTICAL`, 6 × 6.
2. *Sensibilidad por mutación:* control idéntico; **3 de 5 mutaciones detectadas** (vibración del Nexo, temblor nuclear, tono de construcción) y **2 no detectadas** (orden IA↔simulación, orden escudo↔ataques). Una comparación fotograma a fotograma demostró que esas dos **no tienen efecto observable** en los escenarios (idénticas en ≈ 4.300 fotogramas); no se forzó su detección. Quedan como puntos ciegos documentados.
3. *`git diff --stat -- web/ package.json package-lock.json` vacío:* cumplido (comprobado también contra `graphify-out/`).
4. *README:* escrito en español con comandos reales y límites.
5. *Lecciones aplicadas:* y ampliadas (reloj falso de Playwright insuficiente; `ResizeObserver`; fuentes 403; reinicios).

**Descubrimientos que cambian el plan:**
- El HUD tenía una dependencia de planificación del navegador (`ResizeObserver` de `ActionBar`); controlada dentro del banco (no se usó la alternativa de comparar solo en puntos de control).
- La primera línea base se descartó por un 403 de fuentes en la copia aislada; el banco aborta ahora si una fuente falla.
- El banco **no** protege el orden IA↔simulación ni escudo↔ataques: se revisan a mano en R8.8 y donde se toquen.

**Pendiente de decisión del usuario:** qué hacer con la modificación previa de `AGENTS.md` (ajena a R8). R8.1 quedó revisada y R8.2 autorizada.

### R8.2 — Borrar los espejos de oro muertos

**Objetivo:** eliminar estado que nadie consume (§7.3) para que el anfitrión del diagnóstico sea más pequeño.

**Alcance:** en `GameApplication.ts`, borrar `gold`, `enemyGold`, `getEconomyEntity` (si solo lo usa `getFactionGold`), el respaldo de `getFactionGold`, `syncGoldMirrors` y sus 5 llamadas, y la asignación `gold = playerEconomy.gold` del escenario de recompensas. La métrica de desarrollo `playerGold` lee el ECS cuando hay simulación y devuelve `null` si no (D3).

**Fuera de alcance:** cualquier otro cambio, `HudPresenter` (ya lee el ECS), comandos.

**Prerrequisitos:** R8.1 (para comparar trazas) y D3.

**Criterios de aceptación.** `grep -n "enemyGold\|syncGoldMirrors" web/src/GameApplication.ts` sin resultados; el HUD muestra el mismo oro en las trazas S1–S3; trazas **idénticas** salvo la métrica de desarrollo `playerGold` (declarada: aparecerá en la categoría `simulation` de los puntos de control posteriores al fin de partida y exige acordar con el usuario cómo regrabar la línea base, con el motivo documentado); V-std.

**Pruebas:** las existentes + comprobación de que ninguna prueba importaba esos nombres. No se esperan pruebas nuevas.

**Riesgos:** muy bajos (se confirma con `grep` que no hay más lectores).

### R8.3 — `SFX` → `platform/SoundEffects.ts`

**Objetivo:** sacar la síntesis de audio (169 líneas + el tipo `SoundEffects`) de la aplicación.

**Alcance:** `createSoundEffects(): SoundEffects` con el **mismo conjunto de métodos y la misma semántica** (inicialización perezosa en `startNewGame`, `suspend`/`resume`, caché de ruido por duración); `GameApplication` crea `const sfx = createSoundEffects()` y conserva **los mismos puntos de llamada**. `SoundEffects.test.ts` con un `AudioContext` de registro: nodos y parámetros por efecto, `init` perezoso y sin contexto (no-op), `suspend/resume` con estados, caché de ruido.

**Fuera de alcance:** cambiar la síntesis, volumen, ajustes de sonido, cerrar el contexto (eso es R8.7/D4).

**Prerrequisitos:** R8.1 (registro de audio del banco), R8.2 (orden).

**Criterios de aceptación.** `grep -n "AudioContext\|createOscillator" web/src/GameApplication.ts` sin resultados; `git diff --color-moved` muestra solo traslado; el **registro de audio del banco es idéntico** en S1–S6; V-std; peso del paquete ± 0,1 kB. **Comprobación en teléfono (D7, la hace el usuario):** el primer sonido tras pulsar «Empezar» suena en Android (política de reproducción automática).

**Riesgos:** bajos; el único realista es mover `init()` fuera de la cadena del gesto del usuario (no se mueve).

### R8.4 — Diagnóstico (1/2): observación y muestreo → `dev/GameDiagnostics.ts`

**Objetivo:** sacar de la aplicación el muestreo por fotograma y la lectura (≈ 330 líneas netas), conservando la **eliminación en producción**.

**Alcance.** Mover: el tipo `GameDiagnostics` y `declare global`, el estado de muestreo (anillo, contadores de IA/simulación/efectos, fases, fotograma previo, desbordamientos), `resetDiagnosticsFrame`/`recordDiagnosticsFrame`, `readDiagnostics`, `environment`, `entities`, `readResources`, `lifecycleCounts`, `screenPointFor`, `assertConsistency`, la superposición y el monitor de consistencia visual (`runVisualConsistencyCheck` y su estado; **se ejecuta en todo `DEV`, no solo con `?diagnostics=1`: conservarlo**). La aplicación llama a **ganchos** (`diagnostics?.…`) y entrega un **anfitrión de solo lectura** (≈ 12 captadores: sesión, simulación, vista, renderer, escena, efectos, pool, estado de partida, reloj, entidades de escenario, cámara).

**Guarda de producción (obligatoria):** `const diagnostics = import.meta.env.DEV ? createGameDiagnostics(host) : undefined` de forma que el compilador pueda eliminar **todo** el módulo. Las cadenas de V-std deben dar 0 ficheros.

**Fuera de alcance:** los escenarios (R8.5), cambiar nombres o forma de `window.__gameDiagnostics`, el coste de `stats()` (§12).

**Prerrequisitos:** R8.1, R8.3.

**Criterios de aceptación.** Ficheros de V-std; el conjunto de claves de `read()` y de `window.__gameDiagnostics` **idéntico** al base; valores no temporales idénticos en el banco (dev); superposición con `overlay=1` operativa; peso del paquete de producción **sin cambios** (±0,05 kB); batería de rendimiento A/B (las guardas están en el bucle caliente); `GameApplication.ts` ya no contiene variables `diagnostics*` salvo el asa `diagnostics` y las llamadas a ganchos.

**Pruebas:** nuevas con un anfitrión de dobles: anillo/ventanas, `reset`, consistencia, no-op sin opciones.

**Riesgos:** medio. Arrastrar el módulo a producción (comprobado con `grep`); cambiar el momento de una medición.

### R8.5 — Diagnóstico (2/2): escenarios → `dev/diagnosticsScenarios.ts` y `dev/diagnosticsStartup.ts`

**Cambios aprobados al implementar (2027-01-02):** dos módulos (el arranque `?scenario=`/`blur=0` no conoce el juego) y anfitrión de 12 miembros. El banco no ejecuta `runCombatScenario` ni `runStressScenario`: sus censos se comprobaron con una sonda A/B aparte. Resultado y límites en el informe.

**Objetivo:** mover los escenarios y los mutadores de desarrollo (≈ 300 líneas).

**Alcance.** `runStressScenario`, `runMatchScenario`, `runCombatScenario`, `prepareRewardScenario`, `setNexusHealth`, `setHealth`, `setEnemyAiEnabled`, ayudantes de colocación/descarte de estructuras de escenario y el ejecutor de `?scenario=`. **Anfitrión de mutación mínimo** (≈ 8 miembros): `startNewGame(settings)`, `setEnemyAiEnabled`, `invalidateRewards`, `rewardEffectsView.clear`, `syncShields` + estado del escudo, estado de partida, reloj. El ejecutor `?scenario=` sigue arrancando igual.

**Fuera de alcance:** cambiar escenarios o sus resultados; añadir operaciones.

**Prerrequisitos:** R8.4.

**Criterios de aceptación.** Mismo conjunto de operaciones y firmas; `runCombatScenario`, `runStressScenario`, `prepareRewardScenario` dan **el mismo censo** en el banco; V-std; producción sin cambios; `GameApplication.ts` sin escenarios. `enemyAIEnabled` se restablece **solo si ya ocurre** hoy; no se cambia (§7.3).

**Riesgos:** medio–bajo (solo DEV); anfitrión de mutación demasiado grande: si pasa de ≈ 10 miembros, parar y consultar.

### R8.6 — Retroalimentación sensorial → `app/BattleFeedback.ts`

**Objetivo:** traducir resultados del dominio a efectos (sonido, hápticos, temblor, explosiones, avisos) en **un** módulo, eliminando la duplicación de explosiones (§10.1).

**Alcance.** `createBattleFeedback(ports)` con: explosión por muerte (`ExplosionCue`), explosión de impacto cinematográfica, eventos de ataque (`StrikeEvent`), activación de recompensas por bando (avisos, cinemática, sirena), disparos del paso de simulación. Puertos: `sfx`, `haptics`, `combatEffects`, `cameraController`/cámara, `shieldFeedback`, `showToast`, y el **dueño del temblor**. **Semántica a conservar:** en una explosión nuclear el temblor se **asigna** (4,5); en las demás se toma el **máximo**; el orden de llamadas dentro de cada función no cambia. Los acuses de comandos (`playBuild` + aviso) se quedan en la aplicación. Se crea `app/` y su **prueba de frontera** (D2).

**Fuera de alcance:** mover el temblor a `MapCameraController` (R6), cambiar sonidos/avisos/textos, el fin de partida.

**Prerrequisitos:** R8.3 (puerto de audio), D2.

**Criterios de aceptación.** Pruebas nuevas de Node (dobles de `sfx`/`haptics`/`combatEffects`) para: nuclear vs resto, ataque con aviso, activación del jugador **y de la IA** (ramas hoy sin prueba), motivo de fallo; el **registro de audio y vibración del banco idéntico** (S3, S4, S5); huellas de captura idénticas; V-std; sin llamadas `SFX.`/`haptics.` de resultados en `GameApplication.ts`.

**Riesgos:** bajo–medio; reordenar llamadas dentro de una función (no hacerlo); perder la diferencia asignar/máximo.

### R8.7 — Propiedad de los recursos de render → `app/PresentationStack.ts`

**Objetivo:** que **quien crea libera**: construcción en orden explícito, limpieza por partida y `dispose()` completo (§7.1, §7.2).

**Alcance.** `createPresentationStack(coordinator, ports)` crea (**en el mismo orden que hoy**: soldados del menú → `BattlefieldView` → `RewardEffectsView` → `ShieldRippleView` → terreno → fantasma, y el resto como esté en `initEngine`) y devuelve el conjunto de objetos; `clearMatch()` sustituye a las limpiezas de `teardownMatch` (**mismo orden**); `dispose()` libera **todo** (vista, proyectiles, soldados del menú, terreno + lo que ya libera) y la aplicación suma `sfx` (cerrar contexto) y el temporizador de 700 ms (D4). Se eliminan ≈ 14 `let` de asignación tardía. `GameInputController` y sus callbacks se quedan en la aplicación.

**Fuera de alcance:** cambiar la creación del `ThreeRenderCoordinator`, la cámara, el tamaño del lienzo, el bucle de render; llamar a `dispose()` desde `main.ts`.

**Prerrequisitos:** R8.4–R8.6 (el anfitrión del diagnóstico recibe sus objetos del conjunto).

**Criterios de aceptación.** Pruebas nuevas con un coordinador de dobles y `Scene` real: **orden de `scene.children`** igual al registrado antes del cambio (el agente lo anota del código antiguo), `clearMatch` y `dispose` liberan geometrías/materiales (contador de `dispose` a cero de fugas); **huellas de captura idénticas** y `lifecycleCounts`/`readResources` constantes tras 3 partidas en el banco; batería de rendimiento A/B; V-std.

**Riesgos:** medio. El orden de la escena cambia el empate de dibujado (comprobado con capturas); dependencia circular de arranque (`frameLoop` se asigna después: se conserva el `?.`).

### R8.8 — Higiene del estado por partida y orden del fotograma explícito

**Objetivo:** dentro de `GameApplication`, dejar claro el ciclo de vida y el orden (§5.3, §6).

**Alcance.** (1) Una función única de **reinicio del estado por partida** con la lista completa y el **orden actual** (`startNewGame` y `teardownMatch` la usan); (2) `updateCombat` dividida en funciones con nombre (`trackNexusDamage`, `resolveDeaths`, `syncCombatPresentation`…) **sin reordenar nada**, en particular el `renderHud()` antes de resolver muertes; (3) `animate` como secuencia ordenada con comentario de cabecera que documente el orden y **por qué** (§6); (4) tipo `Faction` en lugar de `'player' | 'enemy'`; (5) cabecera del fichero con la máquina de estados del ciclo de vida; (6) actualizar `README.md` (descripción de `GameApplication` y módulos nuevos).

**Fuera de alcance:** un `ActiveMatch`, mover el controlador de puntero, cambiar tiempos o mecanismos de fin de partida.

**Prerrequisitos:** R8.2–R8.7.

**Criterios de aceptación.** Trazas del banco **idénticas** (el banco **no vigila** el orden IA↔simulación ni escudo↔ataques, R8.1: revisarlos a mano); el comentario del orden coincide línea a línea con el código (revisión); `grep -n "'player' | 'enemy'" web/src/GameApplication.ts` sin resultados; V-std.

**Riesgos:** medio–bajo (funciones anidadas; la lista de reinicio debe respetar el orden actual).

### R8.9 — Cierre

**Objetivo:** demostrar que R8 cumple su objetivo y dejarlo documentado.

**Alcance.** V-std completa; banco completo contra las trazas base; batería de rendimiento A/B (escritorio y móvil emulado) frente a `HEAD` y R7/T5; repetición de partidas sin fugas; **revisión independiente** de `6d8f781..HEAD` con foco en fronteras, eliminación de desarrollo en producción, orden del fotograma y propiedad de recursos (como R6/R7); tamaño final de `GameApplication.ts` y reevaluación **con datos** de lo descartado (controlador de puntero, `ActiveMatch`, función de fotograma compartida; §10.4); `docs/performance/…` (§8.x R8), tabla de R8 en la auditoría de 2026-11-14, `README.md`; `graphify update .` y commit de refresco; lista para el usuario de las comprobaciones **en dispositivo físico** (audio, gestos, orientación, sesión de ≥ 10 min y mediciones de rendimiento pendientes desde T5).

**Criterios de aceptación.** Todo lo de V-std en verde; revisión sin hallazgos críticos abiertos; documentos al día; **no se afirma validación en dispositivo sin que el usuario la haga**.

## 7. Dependencias entre tareas

```
R8.1 ──► R8.2 ──► R8.3 ──► R8.4 ──► R8.5 ──► R8.6 ──► R8.7 ──► R8.8 ──► R8.9
              (R8.6 necesita R8.3; R8.5 necesita R8.4; R8.7 adapta el anfitrión de R8.4/R8.5)
```

Ejecución **estrictamente secuencial**: cada tarea se revisa y aprueba antes de empezar la siguiente.

**Por qué este orden:** R8.1 antes de nada porque sin ella no hay forma de saber si una extracción cambió algo (§6.1). R8.2 es la más pequeña y recorta el anfitrión de las tareas siguientes. R8.3 es la hoja con acoplamiento cero y prueba el método con riesgo mínimo. R8.4/R8.5 son las mayores reducciones y solo afectan al desarrollo. R8.6 toca producción pero con ramas pequeñas, sin estado y con pruebas nuevas. R8.7 es la más delicada (orden de escena) y se hace cuando ya hay red de seguridad y menos código a su alrededor. R8.8 es lo único que reordena código dentro de la raíz y va tras todo lo demás. R8.9 cierra.

## 8. Protocolo de documentación al terminar CADA tarea

1. Crear `docs/superpowers/plans/r8-tareas/R8.N-<slug>.md` desde la plantilla: alcance, investigación e implementación, ficheros cambiados, decisiones y motivo, **resultados reales de V-std** (números), problemas abiertos.
2. Actualizar la **tabla de estado** de este plan (y los criterios si cambió algo aprobado).
3. **Reescribir** `docs/superpowers/plans/2026-12-20-r8-traspaso.md`: estado arquitectónico actual, tareas hechas, decisiones que no se reabren, riesgos y problemas abiertos, **instrucciones exactas para el siguiente agente**.
4. Anotar el tamaño actual de `GameApplication.ts` y los resultados de V-std.
5. Detenerse y esperar la revisión. Sin commit hasta la aprobación (D5).
