# Guerra de Bases

Juego de estrategia 3D web empaquetable como aplicación Android con Capacitor. El original `index .html` se conserva como referencia; la versión de la aplicación vive en `web/`.

## Requisitos

- Node.js `^20.19` o `>=22.12`
- Git, [uv](https://docs.astral.sh/uv/) y Graphify 0.9.31 (obligatorio para desarrollar; ver [Entorno de desarrollo](#entorno-de-desarrollo))
- JDK 17
- Android Studio con Android SDK instalado y `ANDROID_HOME` o `ANDROID_SDK_ROOT` configurado

## Entorno de desarrollo

Graphify es un requisito de desarrollo, no una dependencia del juego. Los hooks de Git se gestionan con Husky y viven en `.husky/`. En un clon nuevo:

```sh
git clone <repositorio> && cd <directorio>
uv tool install "graphifyy==0.9.31"
npm ci --include=dev          # "prepare" activa Husky
graphify hook install         # configura el merge driver de graph.json
```

Comprobaciones:

```sh
graphify hook status                     # post-commit y post-checkout: installed
git config --get core.hooksPath          # .husky/_
git config --get merge.graphify.driver   # debe mostrar un comando
git status --short                       # sin cambios
graphify query "GameFrameLoop"
graphify update .                        # revisar git status después
```

- `--include=dev` es necesario cuando el entorno define `NODE_ENV=production` (por ejemplo, la terminal de Desktop Commander). Sin las dependencias de desarrollo, `prepare` falla a propósito.
- `npm ci --ignore-scripts` no activa Husky. En ese caso, ejecutar `npm run prepare`.
- `core.hooksPath` y el merge driver son configuración local de cada clon; `.husky/`, `scripts/` y `.gitattributes` están versionados.
- Los hooks antiguos de `.git/hooks/` quedan inactivos mientras `core.hooksPath` apunte a `.husky/_`.

### Qué hacen los hooks

| Hook | Acción | Si falta Graphify o su versión es otra |
|---|---|---|
| `pre-commit` | Comprueba Graphify, el merge driver y los hooks; ejecuta lint y typecheck | Rechaza el commit |
| `post-commit` | Lanza la actualización del grafo | Avisa; el commit ya está creado |
| `post-checkout` | Igual, al cambiar de rama | Avisa y termina correctamente |

La actualización del grafo se ejecuta en segundo plano: que el hook la lance no significa que haya terminado bien. El resultado queda en `~/.cache/graphify-rebuild.log`; `graphify update .` la ejecuta en primer plano. `GRAPHIFY_SKIP_HOOK=1` omite solo la actualización del grafo, nunca lint ni typecheck.

Los clientes gráficos de Git pueden no tener `graphify` o `node` en el `PATH`; se añade en `~/.config/husky/init.sh`.

### Reinstalar o actualizar los hooks de Graphify

`graphify hook uninstall` quita los bloques de Graphify, el merge driver y su línea de `.gitattributes`. Al reinstalar, Graphify escribe la ruta local de Python, que no debe versionarse:

```sh
graphify hook install
sed -i "s/^_PINNED=.*/_PINNED=''/" .husky/post-commit .husky/post-checkout
git diff .husky .gitattributes
```

`pre-commit` rechaza el commit si queda una ruta en `_PINNED`. Cambiar la versión de Graphify es una tarea aparte: actualizar `scripts/require-graphify.sh`, reinstalar los hooks y repetir las comprobaciones.

## Ejecutar y compilar la web

```sh
npm ci --include=dev
npm run dev
npm run build
```

Las dependencias de Three.js, OrbitControls, las fuentes y el CSS se incluyen en el paquete; la partida no necesita descargar recursos de CDN.

La shell web incluye `site.webmanifest` y los iconos para navegadores, instalación PWA en Android y pantalla de inicio de iOS. Los recursos se sirven desde `web/public/`; la aplicación aún no incluye un service worker ni funcionamiento offline.

## Arquitectura del juego

La partida arranca con dos Nexos opuestos y sin soldados gratuitos. El Nexo es el centro de mando y determina la derrota cuando es destruido; no produce unidades. Las Barracas son fábricas con una cola de una orden: cada solicitud explícita del jugador o de la IA produce una sola unidad, descuenta el oro al aceptarse y avanza con el tiempo de simulación (2 s para fusileros y 5 s para tanques). El ECS rechaza fábricas ocupadas, destruidas o de otra facción, y órdenes sin recursos suficientes. No hay producción automática ni despliegues gratuitos. La interfaz muestra el oro disponible, las Barracas libres y el progreso de cada orden.

- `web/src/game/ecs/` contiene el mundo ECS tipado y la autoridad del estado de gameplay: tipo, facción, posición y salud de edificios; monederos de facción; ingresos de Nexos y Generadores; validación y progreso de órdenes de Barracas; creación de unidades; configuración, cooldown y objetivo de armas; y estado, movimiento, daño e impacto de proyectiles. El paso fijo actualiza targeting, movimiento, armas, producción, recursos y proyectiles en ese orden. Los módulos de gameplay no importan Three.js.
- `web/src/game/ai/` contiene la IA enemiga, sin Three.js ni UI:
  - `enemyAiProfile.ts`: parámetros de decisión por dificultad;
  - `DecisionClock.ts`: una decisión como máximo por fotograma, con el tiempo de juego;
  - `enemyAi.ts`: `decideEnemyTurn`, una decisión pura sobre un resumen de la partida, con azar inyectable, que devuelve órdenes y el estado para el HUD;
  - `EnemyAiController.ts`: une las tres piezas en cada partida;
  - `aiSnapshot.ts`: el resumen que lee la IA, construido desde el ECS y `MatchState`;
  - `executeEnemyTurn.ts`: ejecuta cada orden con los mismos comandos que el jugador (`game/commands/`) y devuelve su resultado. La IA no reacciona a los rechazos.

  `GameApplication.ts` solo representa lo aceptado (visual del edificio, efecto de la recompensa) y muestra el estado en el HUD.
- `web/src/game/commands/` contiene los comandos de juego que comparten el jugador y la IA, sin Three.js, DOM ni UI:
  - `CommandContext.ts`: lo que lee un comando (mundo, bases, `MatchState`, la fase de la sesión como dato, dificultad y reloj de juego) y `checkMatchPlaying`: solo se acepta con la sesión en `PLAYING` y sin resultado terminal;
  - `placement.ts`: zona de construcción espejada por facción (5 ≤ |z| ≤ 73 en la mitad propia, |x| ≤ 53) y distancia mínima de 3,8 a cualquier estructura propia, Nexo incluido;
  - `structureCommands.ts`: `buildStructure` (el único camino de juego que crea estructuras) y `sellStructure` (reembolso del 70 %);
  - `trainCommand.ts`: `trainUnit` sobre `requestUnitProduction`, y las consultas de Barracas vivas y libres;
  - `rewardCommand.ts`: `activateReward` valida, apunta, cobra CP y oro, fija la recarga de 15 s y el escudo, y programa el ataque en `MatchState.strikes`. El ataque aéreo exige el rumbo del llamador: el de la cámara para el jugador y `{x: -1, z: 0}` para la IA.

  Cada comando lo valida todo antes de su primera escritura: un rechazo no cambia el mundo, el oro, los CP, las órdenes ni las recargas. Una prueba de frontera impide crear estructuras fuera de `buildStructure` y de la utilidad de desarrollo `web/src/dev/diagnosticStructures.ts`, que solo usan los escenarios de diagnóstico y no llega al build de producción.
- `web/src/game/match/` contiene las reglas de la partida que dependen de las muertes, sin Three.js, DOM ni UI:
  - `MatchState.ts`: puntos de combate y rachas por facción, unidades destruidas y perdidas, el resultado, y la recarga y el escudo de cada facción;
  - `shield.ts`: la política del escudo defensivo (`createShieldPolicy`) y la única regla de protección. El escudo es una cúpula de radio 12 centrada en el Nexo que dura 5 s en el reloj de simulación: protege al Nexo, a las estructuras cuya huella toca el círculo y a los soldados cuyo centro está dentro frente a ataques lanzados desde fuera (proyectiles, obuses y bombas); los enemigos que ya estaban dentro al activarse siguen luchando. La artillería y el ataque aéreo no apuntan a lo protegido;
  - `DeathResolver.ts`: una vez por fotograma busca en el ECS las unidades y estructuras con vida ≤ 0, puntúa cada muerte una sola vez, borra la entidad, devuelve eventos ordenados y detecta victoria o derrota (si caen ambos Nexos a la vez, derrota). El resultado es terminal: después no se procesa nada más;
  - `matchEvents.ts` y `unlockEvents.ts`: los eventos de muerte y su traducción a los eventos de desbloqueo;
  - `strikeState.ts`, `strikeTargets.ts` y `rewardExecution.ts`: la artillería y el ataque aéreo sobre el reloj de juego. `scheduleStrike` fija al activar los puntos de impacto, el rumbo, el daño y el radio; `advanceStrikes` avanza cada ataque una vez por fotograma, solo en `PLAYING`, entre la simulación y las muertes, y aplica el daño de cada impacto en el mismo fotograma que antes de R5 a los objetivos de ese momento. No hace nada con la partida terminada, y una partida nueva empieza sin ataques porque viven en `MatchState.strikes`. Devuelve eventos (`shell-launched`, `bomb-released`, `impact`, `strike-finished`) solo para la presentación.

  El ECS sigue siendo la única fuente de verdad de la vida y la existencia de las entidades. `GameApplication.ts` solo representa los eventos: explosiones, restos, sonido, quitar los visuales, desbloqueos y la secuencia de fin.

  Las pruebas comparan la ejecución del dominio con una referencia heredada (`legacyRewardTimeline.ts`, transcripción de la versión anterior) en 14 escenarios y 6 secuencias de delta. Esa referencia y las demás utilidades de prueba (`strikeScenarios.ts`, `matchHarness.ts`, `legacyEnemyExecutor.ts`, `aiMatchRunner.ts`, `commandTestState.ts`) no llegan al build: una prueba recorre las importaciones desde `main.ts` y falla si alcanza alguna.
- `web/src/game/definitions/structures.ts` es la única fuente del coste y la vida de Generadores, Barracas y Torretas, y de la vida del Nexo. La usan el ECS, la construcción y venta del jugador, la IA enemiga y la interfaz (botones y etiquetas de coste).
- `web/src/rendering/` contiene adaptadores Three.js: los fusileros compatibles comparten geometría/materiales mediante `InstancedMesh`; las mallas de proyectiles se reutilizan en un pool; los efectos visuales también reutilizan recursos con límites de actividad y ciclos de vida finitos. `RewardEffectsView.ts` dibuja los proyectiles, el avión y las bombas de los ataques leyendo solo `MatchState.strikes`: no aplica daño, no recibe la cámara y libera las mallas de cada ataque al terminar o al desmontar la partida. Desde R6, la presentación del campo de batalla vive aquí y no en `GameApplication.ts`:
  - `BattlefieldView.ts`: el registro de visuales por `Entity` de cada edificio, Nexo, tanque y fusilero. Cada camino del ciclo de vida le avisa exactamente una vez (construir, producir, morir, vender, descartar en diagnóstico y limpiar al terminar la partida); registrar dos veces la misma entidad lanza un error. Sincroniza posiciones, barras de vida, torretas y escudos desde el ECS, elige el edificio propio que se toca en modo vender (nunca el Nexo) y devuelve las explosiones de cada muerte como datos (`ExplosionCue`): el audio, los hápticos y el temblor siguen en `GameApplication`;
  - `ProjectileView.ts`: los visuales de los proyectiles sobre `ProjectilePool`; el tipo de disparo se lee del ECS (`soldierKind`);
  - `PlacementGhost.ts`: el fantasma de construcción y el raycast al terreno. Es dueño de sus recursos y los libera al cancelar, al cambiar de edificio, al construir y al desmontar;
  - `battlefieldMeshes.ts`, `HealthBar.ts` y `BattlefieldRemains.ts`: las fábricas de mallas, las barras de vida 3D y las ruinas, chatarra y cadáveres (como mucho 64, en orden de llegada);
  - `battlefieldScene.ts` (terreno y soldados del menú) y `strikeCinematics.ts` (planos de cámara de los ataques, funciones puras).

  La presentación lee el ECS a través de `game/ecs/WorldReader.ts`, un tipo de solo lectura, y nunca lo escribe: no importa `World` ni los módulos que lo modifican. Lo vigila `rendering/presentationBoundary.test.ts`, y una prueba de `BattlefieldView` congela todos los componentes y ejecuta cada operación. En desarrollo, `web/src/dev/visualConsistency.ts` compara el registro con el ECS una vez por segundo de juego y avisa por consola de cualquier diferencia; no existe en el build de producción.
- `web/index.html` es el shell del documento; `web/src/main.ts` crea las dependencias de UI y desbloqueos y arranca la aplicación.
- `web/src/GameApplication.ts` compone una partida: conecta los comandos de UI, las órdenes de la IA enemiga (que decide en `web/src/game/ai/`), los eventos de la partida (que se deciden en `web/src/game/match/`), el ECS y los adaptadores visuales. Reparte cada evento a la vista que corresponde y dispara el audio (sintetizado en `web/src/platform/SoundEffects.ts`) y conserva los hápticos, el temblor de cámara, la UI y el diagnóstico. Ninguna parte de la presentación determina targeting, cooldowns, vuelo de proyectiles ni daño. La UI no accede al almacenamiento interno del ECS.
- `web/src/game/GameSession.ts`, `GameFrameLoop.ts` y `GameInputController.ts` separan transiciones de partida, scheduling con delta acotado y ciclo de vida idempotente de listeners.
- `web/src/ui/hud/` contiene el HUD de combate (R7), sin reglas de juego:
  - `HudPresenter.ts` y `hudView.ts`: una vez por fotograma de juego, el presentador lee el dominio (oro, CP, vida del Nexo, recompensas, producción y modo) y rellena un `HudView` reutilizado; la interfaz solo lo dibuja. Los estados de recompensas y acciones salen del dominio, no de la interfaz;
  - `actionCatalog.ts`, `hudFormat.ts` y `hudMessages.ts`: el catálogo de acciones, los formateadores y los textos de modo, avisos y pastillas de recompensa;
  - `FactionStrip.ts`, `ActionBar.ts`, `ActionHint.ts` y `RewardButtons.ts`: la franja superior con los dos Nexos, la barra de acciones (grupos Construir y Ejército, Vender y la línea de modo), el aviso junto a un control y los tres botones de recompensa. Crean sus nodos una vez y solo escriben lo que cambia;
  - `actionBarLayout.ts`: decide por el ancho medido de la barra (no por la orientación) qué grupos se muestran abiertos y cuáles se pliegan a su icono; `web/src/game/InteractionMode.ts` es la máquina de estados de colocar, vender y confirmar la venta;
  - `web/hud-fixture.html` y `web/src/dev/hudFixture.ts`: una página solo de desarrollo para probar el HUD con el catálogo completo sin tocar el juego.
- `web/src/rendering/ThreeRenderCoordinator.ts` posee la escena, cámara, renderer, controles y recursos visuales de Three.js; sincroniza soldados instanciados y delega efectos y proyectiles a los módulos existentes.
- La UI del jugador y la estrategia de la IA envían órdenes unitarias a la misma API ECS, que valida facción, disponibilidad y recursos y los deduce al aceptar. La simulación actualiza el progreso y crea la entidad del soldado al completar; la aplicación solo enlaza el evento de finalización con las visuales existentes. El saldo ECS también es la autoridad para construcción, ingresos y reembolsos.

Se conserva el ECS propio en lugar de migrar a bitECS. Para el alcance actual (decenas de unidades), el ECS compacto con componentes tipados y consultas reutilizables cubre las necesidades sin añadir una dependencia ni resolver un problema que no era el cuello de botella observado. El coste dominante era la representación: cada fusilero y sus barras generaban objetos y draw calls independientes. La instanciación ataca esa causa directamente; cambiar de ECS por sí solo no habría optimizado el rendering.

## Diagnóstico y medición de rendimiento

El benchmark usa Chromium headless en el contenedor, con la misma configuración antes y después y escenarios de 2, 15, 30 y 60 fusileros. Los promedios posteriores tienen solo 5–7 muestras por escenario. El intervalo entre frames registrado fue de aproximadamente 371–527 ms incluso con pocos soldados, por lo que el scheduler del navegador headless no ofrece una medida fiable de FPS o frame time de un dispositivo. La comparación de abajo sirve para el coste interno medido y los draw calls, no para afirmar una tasa real de FPS. No se probó en teléfonos o tablets.

| Soldados | Draw calls antes → después | Render antes → después (ms) | Gameplay antes → después (ms) |
|---:|---:|---:|---:|
| 2  | 36 → 21.7   | 11.1 → 3.23 | 6.4 → 3.96 |
| 15 | 164 → 54    | 17.5 → 6.52 | 7.3 → 7.40 |
| 30 | 359 → 86    | 19.2 → 7.42 | 12.1 → 15.74 |
| 60 | 609 → 124.7  | 51.2 → 5.90 | 44.4 → 17.08 |

La reducción de draw calls fue aproximadamente del 40 %, 67 %, 76 % y 80 %, respectivamente; el tiempo de render medido también bajó en los cuatro escenarios. El gameplay medido no mejoró de forma uniforme: aumentó ligeramente a 15 unidades y más visiblemente a 30, aunque bajó a 60. Por tanto, estos datos respaldan la mejora del cuello de botella de rendering, pero no demuestran que todos los escenarios alcancen 60 FPS (16,7 ms) o 30 FPS (33,3 ms). El aviso de Vite sobre el tamaño del bundle es independiente de este problema de ejecución.

### Regresión de congelaciones por efectos de combate

La inspección y la reproducción en Chromium headless localizaron la causa en los efectos: cada explosión creaba muchos meshes, geometrías y materiales para partículas; los emisores seguían produciendo humo sin límite de vida, y los restos podían acumularse. La búsqueda de objetivos de las torretas también asignaba listas temporales de forma repetida, pero no fue el factor dominante.

Los efectos usan ahora lotes `InstancedMesh`, geometrías y materiales compartidos, pools acotados y ciclos de vida finitos. Los límites son 512 slots de partículas, 12 emisores, 32 ondas de choque, 8 luces y 128 proyectiles activos; los restos de escena se limitan a 64 grupos. La instrumentación ligera está disponible solo en desarrollo con `?diagnostics=1`, mediante `window.__gameDiagnostics.read()` y `runStressScenario()`.

Comparación del mismo escenario de estrés (10 soldados, 3 torretas y 6 explosiones separadas por 500 ms):

| Medida | Antes | Después |
|---|---:|---:|
| Muestras | 11 | 12 |
| Intervalo medio entre frames (no fiable como FPS) | 4451,8 ms | 2027,8 ms |
| Trabajo medio medido | 1582,6 ms | 168,1 ms |
| Render medio medido | 1562,6 ms | 156,1 ms |
| Draw calls medios | 455 | 51,9 |
| Geometrías registradas | 920 | 131 |
| Máximo de objetos en escena | 630 | 51 |
| Máximo de partículas activas | 403 | 488 (pool acotado a 512 slots) |
| Emisores activos máximos | 35 | 12 |
| Heap observado | 27,6 MB | 11,9 MB |

Una prueba posterior más intensa (30 explosiones separadas por 250 ms) terminó sin errores de JavaScript: trabajo medio medido 50,16 ms, render 46,0 ms, 51,2 draw calls, 131 geometrías, máximo de 52 objetos en escena, 475 partículas, 12 emisores y 10 proyectiles. Chromium headless produjo intervalos de frame muy irregulares; sus valores de FPS no representan el rendimiento de un navegador normal ni de un dispositivo. No se probaron móviles y no se afirma que se alcancen 30 o 60 FPS. Sí se observó que los recursos y objetos permanecen acotados y que el coste de render y los draw calls bajaron frente al escenario comparable.

Smoke test de navegador: después de 13 segundos sin Barraca del jugador, había cero soldados propios y el entrenamiento estaba deshabilitado; al construir una Barraca con oro suficiente, el botón se habilitó y una orden manual descontó el coste y creó un soldado. No hubo errores de consola ni excepciones de página.

El bundle principal de producción mide 594,94 kB (154,41 kB gzip), por encima del umbral de aviso de 500 kB de Vite. El baseline era 679,45 kB (178,06 kB gzip): tree-shaking al importar directamente los módulos Three.js usados, en vez de exponer su namespace completo en `window`, redujo el bundle aproximadamente un 12,4 % (13,3 % gzip), pero no elimina el aviso. No se añadió división de código: la escena 3D es necesaria al iniciar la partida, y reducir este bundle no explica ni corrige el coste de render en tiempo de ejecución.

### Panel de diagnóstico (`?diagnostics=1`)

Solo existe en desarrollo (`npm run dev`). En el build de producción, Vite elimina el panel, los escenarios y el almacén de métricas. Al abrir el juego con `?diagnostics=1` aparece un panel separado del HUD, arriba a la izquierda. Al tocarlo alterna entre el panel completo y la línea de FPS. Con `&overlay=0` el panel no se crea, pero la API de consola sigue disponible; es lo recomendable para medir.

El panel resume unos dos segundos recientes y muestra:

- FPS y tiempo por fotograma;
- reparto del trabajo de CPU: simulación (con pasos fijos por fotograma), IA, efectos, resto del gameplay y render;
- tiempo de cada sistema ECS: consultas, objetivos, movimiento, armas, producción, recursos y proyectiles;
- llamadas y decisiones de la IA;
- draw calls, triángulos, geometrías y texturas;
- entidades por tipo y facción;
- partículas, emisores y memoria JS (cuando el navegador la expone).

`read()` incluye además `visualInconsistencies`, el número de diferencias que encontró la última comprobación automática del registro de visuales.

API de consola, en `window.__gameDiagnostics`:

| Método | Uso |
|---|---|
| `read(latest?)` | Resume los últimos `latest` fotogramas, o todos los guardados (hasta 3.600). Conserva las claves anteriores y añade las nuevas |
| `reset()` | Vacía las muestras para medir solo lo que sigue |
| `environment()` | GPU, WebGL, pixel ratio, viewport, antialias, sombras y tipo de puntero |
| `runMatchScenario({ difficulty, warmupSeconds, durationSeconds })` | Partida real contra la IA, con el jugador inactivo (25 s por defecto: en Normal, un jugador inactivo suele perder hacia los 35-40 s) |
| `runCombatScenario({ barracksPerSide, warmupSeconds, durationSeconds })` | Combate simétrico guionizado: IA desactivada, oro ilimitado y producción continua de 3 soldados por cada tanque |
| `runStressScenario(count, intervalMs)` | Escenario de estrés de explosiones existente |
| `prepareRewardScenario(mode)` | Escenario de recompensas existente |
| `setNexusHealth(faction, value)` | Escribe solo la vida ECS de un Nexo. Con `0`, la resolución normal de muertes del siguiente fotograma produce la victoria (`'enemy'`) o la derrota (`'player'`) |
| `setHealth(entity, value)` | Escribe solo la vida ECS de cualquier entidad con vida. Nunca la quita: con `0`, la quita la resolución normal de muertes del siguiente fotograma |
| `setEnemyAiEnabled(enabled)` | Activa o desactiva la IA enemiga (los escenarios la desactivan y una partida nueva no la reactiva) |
| `entities({ faction, kind })` | Lista las entidades de la partida, filtradas por facción y tipo (`hq`, `generator`, `barracks`, `turret`, `rifleman`, `tank`) |
| `assertConsistency()` | Lanza un error si el registro de visuales y el ECS no coinciden. Se llama entre fotogramas; en el menú, el registro debe estar vacío |
| `lifecycleCounts()` | Contadores acumulados de la página por camino del ciclo de vida: `built`, `produced`, `unitDied`, `structureDestroyed`, `sold`, `discarded` y `clears` |
| `screenPointFor(x, z)` | Coordenadas de pantalla (píxeles CSS) del punto del suelo `(x, 0, z)` con la cámara actual, para tocar el canvas en pruebas |
| `readResources()` | Geometrías y texturas de `renderer.info.memory`, geometrías y materiales únicos colgados de la escena y recursos de los efectos. `renderer.info` cuenta una geometría desde que se dibuja por primera vez |

Parámetros de experimento, solo junto a `?diagnostics=1`. No cambian nada sin el parámetro:

| Parámetro | Efecto |
|---|---|
| `dpr=<0.25-3>` | Sustituye el límite del pixel ratio del renderer (por defecto 1,5 en táctil y 2 en escritorio), sin superar nunca el del dispositivo |
| `shockwaves=0` | Las explosiones no crean ondas de choque |
| `smoke=0` | Los incendios mantienen llamas y luz, pero no echan humo |
| `blur=0` | Quita el desenfoque (`backdrop-filter`) de los paneles de la interfaz sobre el canvas. Se aplica con una hoja de estilo inyectada solo en diagnóstico; los estilos del juego no cambian |
| `bars=0` | Oculta las barras de vida individuales de tanques, edificios y Nexos (las de los soldados ya van instanciadas). La vida del juego no cambia; solo se dejan de dibujar |
| `scenario=combat` o `scenario=match` | Ejecuta ese escenario al cargar, sin panel en vivo, y deja el resultado fijo en pantalla con la configuración usada. Pensado para medir en un teléfono sin consola. El resultado también se escribe en la consola |

Por ejemplo, `?diagnostics=1&scenario=combat&dpr=0.75&smoke=0`.

Notas de medición:

- `renderMs` es el tiempo de CPU para enviar el fotograma, no el tiempo de GPU.
- El tiempo por sistema ECS añade algunas lecturas de reloj por paso fijo dentro de `simulationMs`.
- Sin el parámetro, la simulación no paga más que una comprobación vacía por fase.

La medición de referencia de la versión actual está en [docs/performance/2026-11-14-referencia-rendimiento.md](./docs/performance/2026-11-14-referencia-rendimiento.md).

## Desarrollo y pruebas

```sh
npm run dev
npm run check     # typecheck, lint y tests
npm run build
```

El sistema de recompensas y las instrucciones para probar desbloqueos manualmente están en [README_UNLOCKS.md](./README_UNLOCKS.md).

## Crear y sincronizar Android

```sh
npm run android:add
npm run android:sync
npm run android:open
```

`android:add` se ejecuta una sola vez. Para generar un APK de depuración desde un entorno con Android SDK:

```sh
npm run android:build
```

El teléfono vibra con cada impacto de las recompensas Ataque de área y Ataque aéreo (de ambos bandos) y con un pulso largo cuando explota un Nexus. En la app nativa se usa `@capacitor/haptics` (servicio `Vibrator` de Android, permiso `VIBRATE` añadido por el plugin al sincronizar); en el navegador se usa `navigator.vibrate` si existe. Si el dispositivo no tiene motor de vibración o el sistema la tiene desactivada, simplemente no vibra.

Cuando tu Nexus recibe daño aparece un borde rojo pulsante, el aviso «¡NEXUS BAJO ATAQUE!» y una doble vibración corta (como mucho una vez cada 6 s de juego). Los ataques tienen sonidos generados con Web Audio, sin archivos: silbido de los proyectiles de artillería antes del impacto, motor del avión en el Ataque aéreo y una sirena antiaérea cuando el enemigo lanza un ataque. Al pausar, el audio se congela y se reanuda sincronizado con la partida.

La interfaz admite orientación vertical y horizontal; en teléfonos se recomienda girar el dispositivo a horizontal. La cámara responde a gestos de uno y dos dedos mediante OrbitControls. Los botones de construcción, reclutamiento, pausa y menús usan áreas táctiles ampliadas.
