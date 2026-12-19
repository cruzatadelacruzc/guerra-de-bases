# Escudo defensivo · T8 · Informe final

Fecha: 2026-12-16. **Sin commit ni push.** Definición de tareas y contexto: `2026-12-06-escudo-defensivo-traspaso.md`. Detalle de build y rendimiento: `2026-12-15-escudo-defensivo-t5-informe.md`.

Marcas usadas: **[V]** verificado hoy sobre este árbol · **[R]** registrado en tareas anteriores, no repetido hoy · **[P]** medición de prototipo · **[S]** supuesto. Las recomendaciones van al final.

## 1. Comportamiento implementado [R, cubierto por la suite V]

`defensive_shield` pasa de «−50 % de daño al Nexo durante 10 s» a una cúpula de protección total centrada en el Nexo: radio 12, 5 s en el reloj de simulación, 14 CP, 220 de oro base (×0,9 / 1,0 / 1,15 según dificultad), enfriamiento global de 15 s.

- Protege el Nexo, las estructuras cuya huella toca el círculo y los soldados cuyo centro está dentro, frente a ataques lanzados desde fuera.
- Los aliados entran, salen y disparan libremente. Los enemigos de fuera no pueden entrar.
- Los infiltrados (dentro al activarse) siguen luchando y, si salen, no reentran en esa activación.
- No se puede construir bajo la cúpula. Vender sigue permitido.
- Proyectiles, obuses y bombas se interceptan en la superficie; la carga del avión que entra se desarma.
- Las recompensas ofensivas no apuntan a lo protegido; sin objetivos válidos se rechazan sin cobrar.
- La IA lo activa según amenaza, defensas, oro, CP y refuerzos, con reserva de oro acotada (máx. 8 s, veto de 10 s, tolerancia de duda 0 s). El jugador no recibe recomendaciones.

## 2. Archivos y módulos cambiados

[V] 43 archivos seguidos en `web/` (+1745 / −350), 2 de ellos borrados (`rendering/ballisticArc.ts` y su test, movidos a `game/ballistics.ts`), más archivos nuevos sin seguimiento. Sin contar este informe, `git status` tiene 65 entradas, incluidas la documentación y `graphify-out`.

| Área | Cambios principales |
|---|---|
| Dominio nuevo | `game/ballistics.ts`, `game/shieldGeometry.ts`, `game/ecs/shieldHooks.ts` |
| Política y partida | `match/shield.ts` (reescrito), `MatchState`, `rewardExecution`, `strikeState` |
| ECS y comandos | `components`, `systems`, `BattleSimulation`, `placement`, `structureCommands`, `rewardCommand`, `rewardSystem` |
| IA | `shieldAdvisor.ts` (nuevo), `enemyAi`, `enemyAiProfile`, `aiSnapshot`, `EnemyAiController` |
| Ejecutores y app | `aiMatchRunner`, `matchHarness`, `GameApplication` |
| Vista y textos | `ShieldRippleView`, `ShieldFeedback`, `shieldStyle`, `BattlefieldView`, `RewardEffectsView`, `rewardPresentation`, `unlocks.json` |
| Documentación | `README.md`, auditoría 2026-11-14 (nota), especificación de la IA (sección 11), traspaso e informes |

## 3. Arquitectura y dependencias

- [R] Una sola política (`ShieldPolicy`) compartida por `GameApplication`, `aiMatchRunner` y `MatchHarness`; una sola regla de protección (`protectingShield`).
- [R] El ECS consulta la interfaz `SimulationShield` y no conoce el estado de partida. `createShield` sustituye a `modifyDamage`.
- [R] La balística pasa de la capa de render al dominio, compartida por lógica y vista.
- [R] `BattleSimulation` lleva un reloj por paso fijo; los infiltrados viven en `MatchState`, por activación.
- [V] Sin dependencias nuevas: `package.json` y `package-lock.json` no cambian.

## 4. Tests [V]

- `npm test`: **662/662** (línea base antes del escudo: 535 [R]).
- `shieldIntegration.test.ts`: 22/22.
- `git diff --check`: limpio.
- Sin referencias en `web/src` a `applyFactionShield`, `modifyDamage`, `shieldHealthThreshold`, `applyShieldReduction`, `shellOrigin` ni `distanceToZoneCentre`.

## 5. Typecheck y build [V]

- `npm run typecheck`: sin errores.
- `npm run build`: OK en 5,61 s. JS 726,55 kB (gzip 196,03 kB). Único aviso: chunk > 500 kB, anterior al escudo [R].

## 6. Artillería y bombardeo integrados, ambas direcciones [V]

Con comandos reales de recompensa. «IA → jugador»: la IA ataca el escudo del humano. «Jugador → IA»: la IA levanta su escudo por decisión propia.

| Escenario | IA → jugador | Jugador → IA |
|---|---|---|
| Artillería lanzada antes del escudo: detenida en la cúpula | ✔ | ✔ |
| Artillería lanzada con el escudo activo: solo apunta a lo descubierto | ✔ | ✔ |
| Bombardeo lanzado antes del escudo | ✔ | ✔ |
| Bombardeo lanzado con el escudo activo | ✔ | ✔ |
| Sin objetivos descubiertos: no se lanza ni se cobra | ✔ | ✔ |
| Explosión parcial, expiración, activación a mitad de vuelo | ✔ | ✔ |
| Bombas ya soltadas dentro del volumen y carga desarmada | ✔ | ✔ |

[R] Límite: en navegador solo se comprobó que los ataques propios no regresan; la interceptación de obuses y bombas no se reprodujo allí. En teléfono el usuario la dio por correcta en una revisión cualitativa, sin registro por escenario.

## 7. IA y gestión de recursos

**Prototipo de diseño [P]** (IA Normal, 50 semillas, sin escudo → R12/5 s, supervivencia del Nexo en s): IA típica 73,1 → 78,3; 6 torretas frontales 75,5 → 78,4; anillo apretado 51,8 → 55,7; economía primero 43,8 → 62,0; torretas adelantadas 74,1 → 75,1; anillo mixto 60,8 → 102,8. No es el código del juego.

**Código real [R]**, semillas de validación 301–350, 6 diseños defensivos [S], un solo tipo de atacante [S] (Difícil):

| Dificultad | Cambio de la tolerancia de duda (3 → 0 s) | Frente a no tener escudo |
|---|---|---|
| Difícil | +1,84 s [+1,05; +2,80] | +1,83 s [+0,60; +2,88] |
| Normal | +0,99 s [+0,55; +1,46] | +2,14 s [+1,27; +3,09] |
| Fácil | +0,05 s [−0,03; +0,15] | −0,14 s [−1,34; +0,74] |

- **El beneficio medido del escudo en manos de la IA es pequeño:** unos 2 s de supervivencia en Normal y Difícil, nada apreciable en Fácil.
- Sin reserva de oro la IA no lo activa nunca. Mientras reserva y no le llega para escudo más un fusilero, salta el turno entero.
- Radio 12 / 5 s se mantiene (semillas 401–430): 15/5 empeora cerca de 1 s; 12/6 y 15/6 quedan en el ruido.
- Celdas peores que sin escudo: Difícil `humanA` −4,56 s; Fácil `humanA` −5,68 s; Fácil `humanB` −1,47 s.

## 8. Rendimiento [R, T5]

- Navegador (escritorio y móvil emulado): tiempo de fotograma equivalente a `HEAD`; la variación entre ejecuciones supera la diferencia entre versiones (portátil con carga 3–8).
- Node: decisión de la IA p95 ≤ 0,17 ms; paso de simulación con escudo activo y muchas intercepciones 0,16–0,23 ms, dentro del ruido.
- Bundle: JS +20,24 kB (+2,9 %), gzip +6,94 kB (+3,7 %).
- **No hay mediciones en dispositivo real.** El teléfono solo tuvo validación funcional cualitativa.

## 9. Limitaciones y casos sin probar

- **Los bancos de experimentos ya no están.** [V] No encontré `~/shield-proto` (prototipo, banco de T4, `TRASPASO-PRUEBAS.md`, `INFORME-FRONT6.md`) ni `~/t5-work` buscando en `/home`, `/tmp` y la carpeta `Dev`. Las cifras de las secciones 7 y 8 vienen de los documentos del repo y hoy no se pueden reproducir.
- El traspaso no conserva el desglose pedido en T4 (bajas, daño absorbido, activaciones tardías o innecesarias, oro y CP gastados).
- `C2` (cada dificultad con su economía real) no se repitió con el asesor final, así que no queda demostrado cómo se comparan Difícil y Normal tal como se entregan.
- `GameApplication` no se puede ejecutar en tests; su cableado se verificó con typecheck, build, lectura del código y navegador.
- Rendimiento en dispositivo, sesión de 10 minutos (memoria y temperatura) y APK: pendientes.
- O1: en móvil vertical la cúpula rebasa los lados de la pantalla; sin corregir.
- O2: un pico de IA de 22,8 ms sin reproducir ni atribuir.

## 10. Trabajo diferido: no implementado [R, T7]

No hay torretas de emergencia, optimización general de construcción o producción, planificador económico ni rediseño de postura. Tampoco órdenes Mantener posición / Atacar, ni un uso estratégico nuevo de artillería y bombardeo. Quedan registrados en la sección 11 de `specs/2026-11-14-ia-enemiga-ordenes-niebla-design.md`.

## graphify

`graphify-out/GRAPH_REPORT.md` y `graph.json` ya estaban modificados antes de empezar y no se tocaron [V: mismas huellas sha256 que en T5]. No se ejecutó `graphify update .` porque los reescribiría, así que el grafo no refleja el código del escudo.

## Recomendaciones (no aplicadas)

1. Antes del commit, decidir si `graphify-out` entra y si se ejecuta `graphify update .`.
2. Medir en el teléfono, con y sin escudo, y confirmar O1.
3. Si se va a seguir ajustando la IA, reconstruir el banco de pruebas en una ruta versionada.

## Anexo: huellas SHA-256 de los 17 archivos nuevos

Las huellas se calcularon el 18 de diciembre de 2026, durante la preparación del commit, sobre los archivos nuevos del escudo. Se verificó que coincidían con los contenidos del índice de git en ese momento. No son una comparación con el estado histórico de T8. Las rutas son relativas a la raíz del repositorio. Este informe no figura en la lista.

```
4b40516c14fa6b80424e7c8efca18399ae4acab22dc8ed78f6d910a12e529aa8  docs/superpowers/plans/2026-12-06-escudo-defensivo-traspaso.md
5b2eabbb5d199cc38e40f6bafc3bd1f18234f06bf0589af6d24e2aa5859e3d48  docs/superpowers/plans/2026-12-15-escudo-defensivo-t5-informe.md
d125ab43abd1e6650f9a7f773f0ecc9ce1c2f80c44e4d23abdaaa1889ad538a8  web/src/dev/shieldIntegration.test.ts
73b6803e3252d10b5719159d857d5db51cfe1511941f1f50dec38c715cd4f74d  web/src/dev/shieldParity.test.ts
86aa7c27881e721aab3502ee0461193145866fe30f0abdb45d2e3423dc8baa46  web/src/game/ai/shieldAdvisor.test.ts
0977a304737c959000e6dde84070dc2425ff0e33b0bbcc1ba8acc8aad023d14e  web/src/game/ai/shieldAdvisor.ts
bb028fc38e4bade82806d26e9c5db7d91b361f1248b6efd6219525e27e013748  web/src/game/ballistics.test.ts
e79cd56fb0b3a73cfc6b38aedf3f7836721431eb2e218890eeb082cb777f52d2  web/src/game/ballistics.ts
c80f079cbebc860c1a1c5b76bc4d55a5439e27130ad5b8fb06a207efb516d966  web/src/game/commands/shieldCommands.test.ts
fd24fbda9b8b8fa2ef2588ab462d88869d9b5b3286c37db96fb62e389a143b83  web/src/game/ecs/shieldHooks.ts
3e2f9b05f6b6a1fddaf8af390a60416b2a1e5275483ac67e6dbea005e2488c28  web/src/game/match/shieldStrikes.test.ts
7aadfaa01cfce2d817cbc8df3e71ec613831b19a555125f3ed301ea0ec01c956  web/src/game/shieldGeometry.test.ts
3af59c11e65a0ee0c425622d0c2f6a6f11da27824edc8e6f0575c517437e3082  web/src/game/shieldGeometry.ts
36942070c64e2434a4f91458b5582521fef3fe80d5a6d22bbe9ed57169a93241  web/src/rendering/ShieldFeedback.ts
9f84dd3521e414c7bcbc80df7cbe49fb8276d27df32a0960e43724b8530348e0  web/src/rendering/ShieldRippleView.test.ts
f46829eefb9208559e80e7f982fd97a331e97dde6e012842d4e9d0cfcf64f5cd  web/src/rendering/ShieldRippleView.ts
a9168a818e07a44034cae6df3b779ab055ef515c8f4b822fe849d4bc72348de7  web/src/rendering/shieldStyle.ts
```

Comprobación: `sha256sum -c` con esta lista desde la raíz del repositorio.
