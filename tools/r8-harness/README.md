# R8 — Banco de caracterización determinista

`tools/r8-harness/` ejecuta **el juego real** (`web/src/main.ts` → `createGameRuntime`) en Chrome sin interfaz, sobre un mundo virtual y reproducible, y graba lo que el juego hace. Sirve para responder, antes y después de cada tarea de R8, a una pregunta que ni `tsc` ni las 662 pruebas pueden responder: **¿ha cambiado algo observable al refactorizar `GameApplication.ts`?** (Ninguna prueba ejecuta `createGameRuntime`; ver `docs/audits/2026-12-20-r8-0-auditoria-game-application.md` §6.1 y §11.)

No modifica nada de `web/`, no añade dependencias y no toca `package.json`. Está pensado para uso local de desarrollo, no para CI (WebGL por software: ≈ 45–60 ms por fotograma).

## 1. Requisitos

Sin instalar nada nuevo:

| Requisito | Comprobado con |
|---|---|
| Python ≥ 3.10 (solo biblioteca estándar + Playwright) | `python3 --version` (3.10) |
| Playwright para Python, ya instalado globalmente | `python3 -c "import playwright"` |
| Google Chrome en `/usr/bin/google-chrome` (155.0.8059.39 en las trazas base); otra ruta con `R8_CHROME=/ruta/chrome` | `google-chrome --version` |
| Dependencias del repositorio instaladas (`node_modules/`; se usa `npx vite`) | `npm install` ya hecho |
| Un puerto libre en `127.0.0.1` (se elige solo) | — |

Cada ejecución arranca su propio `vite dev` (y lo detiene al terminar). No hace falta tener el juego abierto.

## 2. Cómo funciona

`init.js` se inyecta con `page.add_init_script` **antes** que cualquier script de la página. Sustituye, todo gobernado por **un único reloj virtual** que solo avanza cuando el ejecutor llama a `__r8.step(n)` (1/60 s por fotograma):

- `Math.random` (generador sembrado, semilla 12345), `performance.now`, `Date.now`;
- `requestAnimationFrame`/`cancelAnimationFrame`, `setTimeout`/`setInterval` y sus `clear*`;
- `AudioContext` (grafo falso que **registra** cada llamada y escritura de propiedad; `sampleRate` 48000);
- `navigator.vibrate` (registra);
- **`ResizeObserver`** (ver §8: es lo que hacía el HUD no determinista).

Y registra en `__r8.events`, en orden, `[fotograma, ms virtuales, tipo, carga]`: `a` (audio), `v` (vibración), `dom` (cambios del HUD, aviso, pista, alerta del Nexo, menú y modales), `canvas` (hash del buffer WebGL, leído en la misma tarea que lo pinta), `mark` (etiquetas de los puntos de control) y `err` (excepciones).

El ejecutor (`core.py`) lleva el juego con **clics reales de ratón** (HUD y lienzo), lee el estado con la API de diagnóstico propia del juego (`window.__gameDiagnostics`, solo `DEV` con `?diagnostics=1`) y en cada punto de control guarda: economía, CP, vida, censo por tipo y bando, recursos de escena y contadores de ciclo de vida. Las métricas de tiempo (ms, fps, memoria) se excluyen a propósito.

## 3. Comandos

Desde `tools/r8-harness/`:

```bash
python3 r8h.py list                                          # escenarios disponibles
python3 r8h.py record      --out DIR [--rev SHA|--root DIR] [--scenarios a,b] [--jobs N]
python3 r8h.py determinism            [--rev SHA|--root DIR] [--scenarios a,b] [--jobs N]
python3 r8h.py check       [--baseline DIR] [--rev SHA|--root DIR] [--scenarios a,b] [--jobs N]
python3 r8h.py mutate      [--mutations a,b] [--scenarios a,b] [--jobs N] [--baseline DIR]
python3 diagnose_scheduling.py 12                            # evidencia del §8 (R8_RESIZE_OBSERVER=real|virtual)
python3 frame_trace.py MUTATION_ID [--scenarios a,b] [--jobs N]   # comparación fotograma a fotograma (§6.2)
```

- `--jobs N` ejecuta N escenarios a la vez (cada uno es un navegador). **Con `--jobs 3` una pasada de los seis escenarios tarda ≈ 8–11 min.** Las llamadas largas deben lanzarse en segundo plano (`nohup … &`) y consultarse con el registro.
- Salida y código de retorno: `0` todo idéntico; `1` hay diferencias; el `mutate` usa además `2` (el control ya difiere), `3` (el repositorio cambió).

### Escenarios

| Escenario | Fotogramas | Qué ejercita (comprobado en las trazas base) |
|---|---:|---|
| `s1-idle-ai` | 1419 | La IA juega sola contra un jugador inactivo: economía, orden de construcción, primera producción |
| `s2-build-train-sell` | 1239 | El jugador construye generador y barracas, entrena, vende (ratón real en HUD y lienzo) bajo fuego de la IA; 403 llamadas de audio, 34 osciladores |
| `s3-rewards` | 1137 | Artillería y bombardeo aéreo cobrados, y las dos negativas (oro insuficiente, sin objetivo); 7 vibraciones |
| `s4-shield` | 482 | Escudo: activación, construcción **rechazada** dentro de la cúpula, expiración, misma construcción aceptada |
| `s5-match-end` | 1390 | Victoria, volver al menú, partida nueva, golpe al Nexo, derrota, reinicio: tres partidas en una página; 6 vibraciones (alerta del Nexo) |
| `s6-pause-lifecycle` | 629 | Pausa/reanudar, app inactiva/activa, botón atrás, reinicio desde pausa, salir al menú |

Cada escenario **comprueba que sus acciones surtieron efecto** (p. ej. que el generador existe tras construirlo); si no, falla con `ScenarioError` en vez de grabar una traza vacía.

## 4. Trazas, línea base y qué es un fallo

Una traza (`baseline/<escenario>.json`) contiene `frames`, `virtual_ms`, `errors`, `checkpoints` (estado por punto de control) y `events`. `baseline/meta.json` guarda el entorno (Chrome, tamaño del lienzo, semilla) y la **fuente exacta**: `rev`, hash del árbol `web/` y modo de servicio.

`determinism` y `check` informan por **categoría**, para no mezclar causas:

| Categoría | Qué compara |
|---|---|
| `simulation` | puntos de control: economía, CP, vida, censo, entidades, recursos de escena, contadores de ciclo de vida, nº de fotogramas |
| `audio` | cada llamada y escritura de propiedad en el grafo de audio falso |
| `vibration` | llamadas a `navigator.vibrate` |
| `hud-dom` | cada cambio del HUD, avisos, pista, alerta del Nexo, menú y modales (contenido, clase, estilo) |
| `canvas` | hashes del buffer WebGL |
| `errors` | excepciones en callbacks o temporizadores, errores de página y de consola |

**Un fallo** es cualquier diferencia en cualquier categoría: `IDENTICAL` solo si todas coinciden exactamente. Ejemplo real (`check` del árbol de trabajo en `ec03967` contra la línea base de `6d8f781`, que comparten el mismo árbol `web/` `9c04849c…`):

```text
baseline source: web tree 9c04849c5471bb0e8bd0d9b06936cc5d18a9026c (rev 6d8f781626c88b0d0fa57d817f66322756ca9d6d)
current  source: web tree 9c04849c5471bb0e8bd0d9b06936cc5d18a9026c (rev ec03967cd60d3645d2aa84705bbfcf9aa629bc3b, working tree)
IDENTICAL  s1-idle-ai
    simulation ok | audio ok | vibration ok | hud-dom ok | canvas ok | errors ok
…(los seis escenarios iguales)
```

Cuando difiere, imprime la categoría (`DIFF`), el primer punto de control o evento distinto y su contexto. **Una refactorización que preserve el comportamiento debe dar `IDENTICAL`** salvo cambios declarados en el informe de la tarea (p. ej. R8.2 declara `playerGold` → `null`).

**Cuándo regrabar la línea base:** nunca para «hacer pasar» una tarea. Solo si cambia el código de producción *a propósito* y el usuario aprueba el cambio declarado; en ese caso se regraba desde un commit aprobado (`--rev`), y se documenta el motivo en el informe. Una línea base ya versionada **no se sobrescribe** sin dejarlo escrito.

La línea base actual se grabó con `python3 r8h.py record --rev 6d8f781 --out baseline --jobs 3` (commit `6d8f781`). Su `meta.json` identifica la fuente con: `rev` (`6d8f781626c88b0d0fa57d817f66322756ca9d6d`), `tree` (hash git del árbol `web/`, `9c04849c5471bb0e8bd0d9b06936cc5d18a9026c`), `web_sha256` (hash de contenido de `web/`, `6ed242ba2bea0ba260fff350b09d06dda2fb56ae21e91d7bd98c0f6a73a9a708`) y `mode: "git archive"`. El campo `web_sha256` se añadió **después** de grabarla (la línea base se grabó antes de que existiera ese campo): se calculó desde un `git archive` de `6d8f781`, se comprobó que coincide con el del árbol de trabajo y con el del directorio de la prueba de `--root`, y los seis ficheros de traza **no se modificaron** (SHA-256 idéntico antes y después).

**Línea base descartada:** la primera grabación (también con `--rev 6d8f781`) se descartó y se borró antes de versionarse: la copia aislada no podía leer las fuentes `@fontsource` (vite respondía 403 porque `node_modules` es un enlace fuera de la raíz), así que el HUD se dibujó con tipografía de reserva y no coincidía con el árbol de trabajo (`hud-dom DIFF`, `errors DIFF`). Se corrigió (permiso `server.fs.allow` en las copias aisladas y aborto si una fuente falla; ver §9) y se volvió a grabar. La línea base vigente es la segunda.

## 5. `--rev` y `--root`

Son opciones **distintas**: `--rev` elige una revisión de Git; `--root` elige un directorio que ya existe. No se combinan.

**`--rev SHA`** sirve una **copia aislada de ese commit** creada con `git archive` en un directorio temporal (con su propia caché de vite y `node_modules` enlazado). **No** hace `checkout`, `worktree`, `stash` ni `reset`, no dispara ningún gancho de Git y no toca tu rama ni tu árbol de trabajo. Registra en `meta.json` el `rev` completo, el hash del árbol `web/` y `web_sha256`. Limitación: usa el `node_modules` actual, así que un commit con otras dependencias no es comparable.
*Verificado:* la línea base vigente se grabó con `--rev 6d8f781` estando `HEAD` en `ec03967` (otro commit), y el árbol de trabajo de `ec03967` dio `IDENTICAL` en los seis escenarios y las seis categorías (los dos commits tienen el mismo árbol `web/`).

**`--root DIR`** sirve un directorio existente con la disposición del repositorio (`web/`, `node_modules/` —puede ser un enlace— y `vite.config.js`). Es de **solo lectura** para el banco: la caché de vite y el empaquetado de la configuración van a un directorio temporal (`r8-rootcfg-*`, se borra al terminar), con un `vite.r8.config.js` que importa el de `DIR` por ruta absoluta. En `meta.json` registra `mode: "--root"`, la ruta `root` y `web_sha256`; `tree`/`rev` solo existen si `DIR` tiene `.git`.
*Verificado (2026-12-24)* con un directorio fuera del repositorio (`~/.cache/r8-harness/root-fixture`: `git archive HEAD` + `node_modules` enlazado), con instantánea de rutas, tamaños y fechas antes y después:

| Comprobación | Resultado |
|---|---|
| `check --root FIX --scenarios s6-pause-lifecycle` con el directorio **sin modificar** | `IDENTICAL`, 6 categorías `ok`; fuente informada: `--root`, ruta del directorio, `web_sha256` `6ed242ba…` (igual al de la línea base) |
| Se cambia **solo en el directorio de prueba** el aviso `¡Construye Barracas para desplegar tropas!` por `¡Construye Barracas (FIXTURE)!` y se ejecuta `record --root FIX` | difiere **solo** `hud-dom` (evento #9, el aviso); el repositorio activo no contiene el cambio, luego se sirvió el directorio elegido |
| `web_sha256` registrado (`b152aa20…`) frente a recalculado desde el disco | coinciden; distinto del hash del repositorio activo |
| Instantánea del directorio tras ejecutar el banco | **idéntica** (no se escribió nada, ni caché ni ficheros nuevos); el directorio temporal de configuración desapareció |
| Rama, `HEAD` y árbol de trabajo del repositorio activo | `main`, `ec03967`, sin cambios por el banco |

## 6. Mutaciones (¿ve el banco un cambio real?)

`mutate` copia el árbol de trabajo (`web/` y los ficheros de configuración) a un directorio temporal **fuera del repositorio**, ejecuta primero el **control sin mutar** (debe ser idéntico a la línea base), aplica cada mutación de `mutations.py` a esa copia, la ejecuta en los escenarios indicados, restaura el fichero y borra la copia. Al final comprueba que `git status` del repositorio real es igual que antes. Una mutación que **no** se detecta se informa como tal, no se oculta. Las mutaciones se definen con un texto exacto que debe aparecer una única vez; si una refactorización mueve ese código, `mutate` avisa («pattern found 0 times») en lugar de pasar en silencio: actualiza `mutations.py`.

### 6.1 Resultados (`python3 r8h.py mutate --jobs 3`, 2026-12-24)

**Control** (copia sin mutar frente a la línea base): idéntico en los 5 escenarios usados (s1–s5). Cierre del registro: `temporary copy removed: True`, `repository status unchanged: True`.

| Mutación | Resultado | Qué lo reveló | Primera diferencia | ¿Regresión de comportamiento significativa? |
|---|---|---|---|---|
| `drop-nexus-haptic` (se quita la vibración «Nexo bajo ataque») | **Detectada** (s5) | categoría `vibration`: 334 eventos en la línea base frente a 332 | evento #213 | Sí: se pierde un aviso háptico al jugador |
| `nuclear-shake` (temblor de la explosión del Nexo 4,5 → 0,5) | **Detectada** (s5) | categoría `canvas` (hash del lienzo) | evento #256 | Sí, de presentación: cambia lo que se ve |
| `build-sound-pitch` (el tono de construir sube a 1760 Hz en vez de 880 Hz) | **Detectada** (s2) | categoría `audio` (parámetro de la rampa de frecuencia) | evento #42 | Sí, de audio |
| `ai-after-simulation` (la IA actúa después de la simulación) | **NO detectada** (s1, s2) | — | — | Sin efecto observable en estos escenarios (§6.2) |
| `shield-sync-before-strikes` (escudo antes de avanzar los ataques) | **NO detectada** (s3, s4) | — | — | Sin efecto observable en estos escenarios (§6.2) |

### 6.2 Las dos no detectadas: ¿punto ciego o sin efecto?

Para no suponerlo, `frame_trace.py` compara **cada fotograma** entre el árbol real y una copia mutada: huella de la simulación (todos los campos deterministas de `read()`), llamadas acumuladas a `Math.random`, franjas de facción del HUD y píxeles del lienzo. Solo observa; no añade aserciones. Es lento (3–5 min por escenario).

| Mutación | Escenarios | Fotogramas comparados | Resultado |
|---|---|---:|---|
| `nuclear-shake` (**control positivo del método**) | s5 | 1390 | lienzo difiere en **67** fotogramas (851–917); `Math.random` desde el 859; **simulación idéntica** (es solo presentación) |
| `ai-after-simulation` | s1 + s2 | 1419 + 1239 | **idéntico en cada fotograma** (4 columnas) |
| `shield-sync-before-strikes` | s3 + s4 | 1137 + 482 | **idéntico en cada fotograma** (4 columnas), incluido el lienzo con la cúpula visible |

**Conclusión:** no es un punto ciego de la granularidad de los puntos de control. En estos escenarios, estos dos cambios de orden **no tienen efecto observable en ningún fotograma**. No se añadió ninguna aserción para forzar la detección. Interpretación [I]: la IA y la simulación comparten marcas de tiempo de reloj de juego (`nowMs`), y `syncShields` solo lee el estado del escudo, que `advanceRewardStrikes` no modifica; por eso el orden entre ambos pares es, en lo observado, irrelevante.

**Puntos ciegos que siguen abiertos** (lo que NO demuestra esta prueba):
- *Orden IA ↔ simulación:* solo importaría si una decisión de la IA depende de algo que la simulación cambia **en ese mismo fotograma** (un umbral de oro, una unidad que muere o llega); S1 y S2 no producen esa coincidencia. **El banco no protege este orden: se revisa a mano en R8.8.**
- *Orden escudo ↔ ataques:* faltan escenarios con un ataque **enemigo** que choque contra una cúpula activa (interceptación, ondas). No hay forma de dar CP a la IA para que active recompensas (§7), así que no se puede ejercitar sin tocar `web/`.

## 7. Qué observa el banco y qué no

**Observa:** simulación completa de extremo a extremo con el juego real (censo, economía, CP, vida, estructuras y unidades), orden y efecto de cada llamada de audio y vibración, cada cambio del HUD y de los avisos, **cada píxel** del lienzo WebGL en los fotogramas marcados, el ciclo de vida de tres partidas seguidas (`lifecycle`, `resources`) y las excepciones.

**No observa:**
- GPU real, móvil real, orientación, tamaños de pantalla distintos de 480×270, táctil real (las pulsaciones son de ratón; los botones fuera de pantalla a este tamaño, como la tarjeta de fin de partida, se activan con `click()` del DOM).
- **Rendimiento** (tiempos de fotograma): no se mide aquí.
- La **forma de onda** del audio (solo las llamadas), ni la vibración real.
- El orden *interno* entre dos pasos que no cambie nada observable.
- El modo de **producción** (`vite build`): el banco usa `vite dev` con `?diagnostics=1` y la API de diagnóstico.
- **No se ejercita la activación de recompensas por la IA** (no hay API de desarrollo para darle CP) ni la interceptación de un ataque enemigo por una cúpula activa.
- El orden entre pasos que no cambian nada en los escenarios (p. ej. IA ↔ simulación, escudo ↔ ataques; ver §6.2).
- Comportamiento de plantillas de IU con `transform` (ver §8).

Las huellas de captura valen solo con el mismo Chrome y WebGL por software (SwiftShader) en la misma máquina; las trazas base llevan anotado el entorno.

## 8. Planificación del HUD (hallazgo de R8.1)

**Síntoma:** con el `ResizeObserver` real del navegador, dos ejecuciones idénticas del mismo escenario daban a veces trazas distintas: el HUD cambiaba un fotograma antes o después y el contenido de un cambio incluía o no la insignia `+N` de la barra de acciones. La simulación **no** variaba.

**Causa:** `ActionBar.ts` (≈ línea 105) usa un `ResizeObserver` solo para anotar el ancho y marcar `layoutDirty`; el siguiente `render` recoloca la barra y reescribe esa insignia. El navegador entrega esas llamadas en su paso de renderizado **real**, fuera del reloj virtual; en qué fotograma virtual caen depende del tiempo real.

**Solución (sin tocar `web/`):** `init.js` sustituye `ResizeObserver` por uno virtual que se entrega en un punto fijo de cada fotograma virtual (después de los callbacks, como hace el navegador). Con él, la comparación **exacta** del HUD se mantiene: **no** se usó la alternativa de comparar solo en puntos de control.

**Evidencia reproducible:**

```bash
R8_RESIZE_OBSERVER=real    python3 diagnose_scheduling.py 12   # 12 ejecuciones → 2 trazas distintas
R8_RESIZE_OBSERVER=virtual python3 diagnose_scheduling.py 12   # 12 ejecuciones → 1 traza
```

(Resultado obtenido: con el observador real, 11 ejecuciones coincidieron y 1 no; la entrega real cayó en el fotograma 109 frente al 69. Con el virtual, 12/12 idénticas.) **Limitación:** el observador virtual calcula el tamaño como `getBoundingClientRect` menos relleno y borde, así que no es exacto para elementos con `transform`, y su cadencia de cambios del HUD es determinista pero no idéntica a la de un navegador real. Sirve para comparar antes/después, no para modelar los tiempos de producción.

## 9. Otras trampas conocidas

- **Fuentes (causa de la línea base descartada, §4):** una copia servida con `node_modules` enlazado necesita permiso de lectura en vite (`server.fs.allow`) o las fuentes `@fontsource` dan 403 y la página se dibuja con otra tipografía; el HUD cambia de tamaño. `r8h.py` lo configura en las copias aisladas y `core.py` **aborta** si alguna fuente falla.
- Pulsaciones normales (sin modo) usan `event.timeStamp` (tiempo real) para el doble toque: los escenarios evitan dos toques seguidos sobre el lienzo sin modo.
- `/tmp` se vacía al reiniciar; los registros de ejecución se guardan mejor en `~/.cache/r8-harness/`.
- Variables de depuración (no cambian el comportamiento de las trazas por defecto): `R8_KEEP_HUD_TEXT=1` (texto completo en los eventos `hud`), `R8_DEBUG_RANDOM=1` (llamadas a `Math.random` por fotograma), `R8_DEBUG_FRAMES=1` y `R8_DEBUG_CANVAS=1` (huella por fotograma; los usa `frame_trace.py`), `R8_RESIZE_OBSERVER=real|virtual`.
- No edites los ficheros del banco mientras haya una ejecución con `--jobs` en marcha (los procesos hijos importan el código al nacer).

## 10. Ficheros

| Fichero | Contenido |
|---|---|
| `init.js` | Mundo virtual y grabadoras (parte del navegador) |
| `core.py` | Servidor de desarrollo, sesión de navegador, clics, instantáneas |
| `scenarios.py` | Los seis escenarios |
| `r8h.py` | Línea de comandos: `list`, `record`, `determinism`, `check`, `mutate` |
| `mutations.py` | Mutaciones deliberadas |
| `diagnose_scheduling.py` | Evidencia del hallazgo del §8 |
| `frame_trace.py` | Comparación fotograma a fotograma de una mutación (§6.2) |
| `baseline/` | Trazas base (`meta.json` + una por escenario) |
