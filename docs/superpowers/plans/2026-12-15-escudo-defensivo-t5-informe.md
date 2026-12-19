# Escudo defensivo · T5 · Informe (build, rendimiento y verificación manual)

Fecha: 2026-12-15 · Estado: **T5: validación técnica satisfactoria (automática y navegador). Validación funcional cualitativa en teléfono real: realizada por el usuario. Mediciones de rendimiento en el dispositivo: PENDIENTES.** · T6 hecha y aprobada · T7 en curso · T8 **no iniciada**.
Sin commit ni push. Definición de T6–T8 y contexto de diseño: `2026-12-06-escudo-defensivo-traspaso.md`.

## Estado del repositorio al cerrar T5

- Rama con `HEAD` = `54d242d`; 61 entradas en `git status`, todo sin commitear (T1–T4 más `graphify-out`).
- Huellas para comprobar que nada cambió desde T5:
  - `graphify-out/GRAPH_REPORT.md` sha256 `e4f6a80900ec333de68ada1b279e30fbd9c969912d64e11901945a3f08fb2f25`
  - `graphify-out/graph.json` sha256 `3da21770c06a2b7ba609d13034de66faad2516a11fd4a368b9af801c8da5e06b`
  - `git diff | sha256sum` = `f6274064110c1938016f58cf8c63df77a39113e6373803e6113cedfb222cfdbd`
- T5 no modificó código. `dist/` (ignorado por git) contiene ahora el build con escudo.

## Validación automática

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` | 0 errores |
| `npm test` | 662/662 (126 en las suites del escudo) |
| `npm run build` | OK, 7,25 s, 106 módulos (HEAD: 101) |

Único aviso del build: chunk > 500 kB. Es anterior al escudo (`HEAD` lo da igual).

## Bundle (frente a HEAD, construido aparte con `git archive`)

| | HEAD | Con escudo | Δ |
|---|---:|---:|---:|
| JS | 706,31 kB | 726,55 kB | +20,24 kB (+2,9 %) |
| JS gzip | 189,09 kB | 196,03 kB | +6,94 kB (+3,7 %) |
| CSS | 62,31 kB | 62,31 kB | 0 |

Un solo chunk, sin code-splitting (heredado). `__gameDiagnostics` no existe en producción: el rendimiento solo se mide en `dev`.

## Pruebas por escenario (A = automática, N = navegador, D = medición o registro por escenario en dispositivo real)

D **no se hizo en ningún escenario** (la revisión funcional cualitativa del usuario en teléfono es global y se recoge en su propia sección, sin registro por escenario). N = Chrome 155 headless sobre la GPU integrada, escritorio y móvil emulado, 0 errores de consola en todas.

| Escenario | A | N |
|---|---|---|
| Activación y expiración | ✔ | ✔ −14 CP, −220 de oro, 4,65 s restantes a 0,3 s del clic, expira en 0, segundo clic en enfriamiento rechazado sin cobro; ratón y toque |
| Nexo, estructuras, soldados | ✔ | Nexo ✔: bajo ataque real de la IA en Pesadilla la vida se mantuvo en 1104 durante los 5 s (19 muestras, 16 entidades enemigas); sin escudo perdía ~50 HP/s; al expirar el daño se reanudó. Estructuras y soldados solo A |
| Infiltración y movimiento | ✔ | No observable (no hay getter de posiciones) |
| Construcción | ✔ | ✔ dentro de la cúpula se rechaza con aviso y sin cobro; fuera se construye; el mismo punto vale tras expirar; igual con toque |
| Proyectil normal | ✔ | ✔ 0–2 proyectiles en vuelo con escudo frente a 3–6 sin él, sin pérdida de vida |
| Obús y bombas | ✔ (~20 tests, ambos bandos) | Solo regresión de los ataques propios: idéntica a `HEAD`. Intercepción no reproducible en navegador |
| Escudo del jugador | ✔ | ✔ |
| Escudo de la IA | ✔ (la IA lo levanta sola en Normal y Pesadilla) | No hay gancho para forzarlo |

Otras comprobaciones de navegador: el ecuador de la cúpula coincide con el radio 12; tras 10 activaciones bajo ataque no hay fugas (geometrías 31, escena 60/76, efectos 5/11, texturas 1 constantes; memoria JS 15–20 MB sin tendencia; consistencia ECS/visual correcta); build de producción sirviendo 40 s de partida real en escritorio y móvil emulado sin errores.

## Rendimiento (batería R7: combate 4 barracas/bando, 10 s + 30 s, 2 ejecuciones, `HEAD` y árbol de trabajo alternados en la misma sesión)

Carga del portátil 3–8 (R7: 2–3). La variación entre ejecuciones de una misma versión supera la diferencia entre versiones, por lo que la comparación válida es contra `HEAD` de la misma sesión; R0 y R7 son orientativas.

| Combate | R0 | R7 | HEAD hoy | Con escudo |
|---|---|---|---|---|
| Escritorio · fotograma (ms) | 28,65 / 28,77 | 26,99 / 28,06 | 30,1 / 26,7 | 26,3 / 29,7 |
| Escritorio · simulación (ms) | 0,551 / 0,506 | 0,530 / 0,533 | 0,567 / 0,466 | 0,452 / 0,589 |
| Móvil emulado · fotograma (ms) | 29,0 / 37,7 | 19,8 / 19,4 | 21,2 / 22,7 | 20,7 / 21,4 |
| Móvil emulado · simulación (ms) | 0,522 / 0,861 | 0,288 / 0,341 | 0,343 / 0,468 | 0,403 / 0,406 |

- Partida contra la IA: fotogramas equivalentes a `HEAD`. Coste de IA por fotograma 0,009–0,014 → 0,020–0,046 ms. Un pico de 22,8 ms en una ejecución (carga ~8) no se reproduce en Node ni se puede atribuir.
- Microbench en Node: decisión de la IA con asesor de escudo p95 ≤ 0,17 ms, máx. < 0,8 ms (~1,4 decisiones/s). Paso de simulación: sin coste medible con política inactiva; con escudo activo y 439 intercepciones en 7 s, 0,16–0,23 ms/paso, dentro del ruido.
- Combate real con el escudo a mitad de medición: fotograma sin cambio (29,7 vs 31,6 ms escritorio; 22,8 vs 22,0 móvil); simulación +0,06 a +0,27 ms con solo 4 muestras con escudo: indicativo, no concluyente.

## Validación funcional cualitativa en teléfono real (usuario) — realizada

- El usuario comunicó que, en un teléfono real, la IA activó su escudo en partida real y que el resto de la guía manual (activación y expiración, cúpula, protección y movimiento, construcción táctil, estabilidad y sensación de rendimiento) se veía correcto.
- Es una validación **funcional y cualitativa**: no se registró dispositivo, escenario, cifras ni capturas.
- **Esto no es una medición de rendimiento.** Las mediciones de rendimiento en el dispositivo siguen **PENDIENTES** (ver el último apartado de comprobaciones). Las cifras de este informe son de navegador y Node; no se debe citar rendimiento como medido o verificado en dispositivo real.

## Observaciones y problemas abiertos (no corregidos, fuera de alcance)

1. Doc-comment huérfano en `web/src/GameApplication.ts:1235` («Refills the reused shield flags…») pegado sobre otro; no precede a ninguna función. Cosmético, para T7.
2. **Observación O1 · cúpula recortada en vertical.** En móvil vertical con el zoom por defecto la cúpula rebasa los bordes laterales de la pantalla. No se corrigió; falta decidir si es un defecto y confirmarlo en un dispositivo físico.
3. Aviso de chunk > 500 kB heredado.
4. **Observación O2 · pico de IA sin explicar.** Pico de 22,8 ms en una ejecución del navegador (carga ~8) sin atribuir: no se reprodujo en Node y no hay evidencia a favor ni en contra de que tenga relación con el escudo. Repetir con el portátil en reposo.

## Pendiente en dispositivo: mediciones de rendimiento (requieren al usuario)

1. Identificar el dispositivo (modelo y sistema) y fijar un escenario de combate representativo. No se generó el APK.
2. Fotogramas (FPS y tiempo de fotograma) en combate con y sin escudo en ese dispositivo.
3. Sesión sostenida de al menos 10 minutos: memoria y comportamiento térmico (`AGENTS.md` §7.1).
4. Confirmar O1 (cúpula recortada en vertical) en pantalla real.

Los puntos funcionales de la guía manual (escudo de la IA en partida real, obús y bombardeo propios contra la cúpula enemiga, infiltración y movimiento, construcción táctil y vista previa, legibilidad en pantallas pequeñas) los dio por correctos el usuario en su revisión cualitativa. Si se quiere un registro por escenario, hay que repetirlos anotando dispositivo y resultado; hasta entonces no hay registro, solo la revisión cualitativa.

## Reproducción

Los scripts de T5 (Playwright en Python, banco de Node) estaban en `~/t5-work`, fuera del repositorio y no versionados. Método: `NODE_ENV=development npm run dev` con `?diagnostics=1&overlay=0`; Chrome del sistema con `--enable-gpu --ignore-gpu-blocklist --use-angle=vulkan --enable-features=Vulkan`; perfiles escritorio 1280×720 y móvil 412×915 DPR 2,625 táctil; `runCombatScenario({ barracksPerSide: 4, warmupSeconds: 10, durationSeconds: 30 })`. Comparar contra un `git archive HEAD` construido aparte. Ver `docs/performance/2026-11-14-referencia-rendimiento.md`.

## Para continuar en otra sesión

T6 está hecha y aprobada por el usuario; T7 está autorizada y **T8 no debe iniciarse hasta que el usuario revise los resultados de T7**. Leer `CLAUDE.md`, el traspaso `2026-12-06-escudo-defensivo-traspaso.md` (define T7–T8 y recoge el estado de T5 y T6) y este informe, y verificar las huellas de arriba. Tras T6 cambiaron solo documentación (`README.md`, la auditoría de 2026-11-14, la especificación de la IA, el traspaso y este informe), así que el hash de `git diff` ya no coincide con el de arriba; el del resto de archivos seguidos sí. Conservar `graphify-out`; no commitear ni empujar sin orden.
