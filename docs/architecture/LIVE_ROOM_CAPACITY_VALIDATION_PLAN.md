# Plan local de validacion de capacidad para LiveRoom

## Estado

Este documento define solamente T0 local del plan de capacidad aprobado para `LiveRoom`. No asigna un identificador definitivo de roadmap, no ejecuta carga remota y no constituye evidencia de throughput ni de capacidad remota.

T1 a T4 permanecen fuera de alcance de este tramo local y siguen sujetos a aprobacion humana independiente antes de cualquier ejecucion remota.

## Alcance de T0

T0 valida en solo lectura local:

- formulas y oraculos exactos del plan aprobado;
- limites half-open para timers periodicos;
- bloqueo real de red local mediante `fetch` envenenado instalado durante cada simulacion;
- taxonomia separada de Apps Script, Firebase y residuos;
- cupo global unico de recuperacion automatica;
- budget duro de operaciones Apps Script con aborto fail-closed;
- rechazo fail-closed de configuraciones invalidas o superiores a 30 jugadores;
- cardinalidad RTDB maxima `S` por sala;
- ausencia de red real, Firebase real y Apps Script real.

T0 no mide latencia real, lock interno, cuota remota, throughput ni disponibilidad de servicios desplegados.

## Topologia normal modelada

La topologia normal usada por T0 replica el flujo aprobado:

1. Studio crea la sala.
2. Studio realiza un roster inicial.
3. Studio navega a Consola y deja de ejecutar.
4. Consola continua con la misma identidad host.
5. Consola realiza `getLiveRoom` inicial, heartbeat inmediato, roster inicial y game-state read inicial.
6. Cada jugador realiza `getLiveRoom`, `join`, `presence-change` y game-state read inicial, sin heartbeat inmediato.
7. Luego comienzan los timers periodicos y dos recuperaciones `hidden -> visible`, una del host y una de un jugador, ambas con gate libre y sin request en vuelo.
8. Cada tramo contiene exactamente un burst de progreso coalescido a como maximo una lectura autoritativa adicional por suscriptor.

Las recuperaciones `hidden -> visible` se cuentan como `foregroundRecoveries` y no consumen el cupo global de recovery automatico. El `recoveryBudgetState` queda reservado solamente para retry o reconciliacion automatica.

## Parametros aprobados

- `T1`: `N=5`, `D=10`, `B=1`
- `T2`: `N=10`, `D=15`, `B=2`
- `T3`: `N=20`, `D=15`, `B=3`
- `T4`: `N=30`, `D=20`, `B=4`
- `S = N + 1`
- intervalo half-open: `[inicio, fin)`
- `p120 = floor((60D - 1) / 120)`
- `p30 = 2D - 1`
- `p90 = floor((60D - 1) / 90)`

## Presupuestos aprobados

Esperado half-open:

- `heartbeat = 1 + S * p120 + 2`
- `roster = 2 + p30 + 1`
- `gameStateReads = S * (1 + p90) + S + 2`

Techo conservador:

- `heartbeat = 1 + S * ceil(D / 2) + 2`
- `roster = 2 + 2D + 1`
- `gameStateReads = S * (D + 2) + 2`

Totales Apps Script:

- `total = 1 create + S getLiveRoom + N join + heartbeat + roster + gameStateReads + B completions`

Filas persistidas de request:

- `requestRows = 1 create + N joins + heartbeat + B completions`
- `getLiveRoom`, `roster` y `game-state read` no escriben fila de request
- un replay con el mismo `requestId` no debe contarse automaticamente como fila nueva

Firebase:

- `presenceWrites = N + heartbeat`
- `gameStateChangeWrites = B`
- `burstCallbacks = B * S`
- `presenceCallbacksHardLimit = presenceWritesHardLimit * S`
- cardinalidad RTDB maxima por sala: `S` nodos en `liveRoomSignals/{roomId}/{uid}`

## Oraculos exactos

| Tramo | Esperado | Techo | Hard limit | Request rows esperado/techo | Presence writes esperado/techo | Burst callbacks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| T1 | 112 | 143 | 144 | 34 / 40 | 32 / 38 | 6 |
| T2 | 259 | 337 | 338 | 93 / 104 | 90 / 101 | 22 |
| T3 | 460 | 608 | 609 | 174 / 195 | 170 / 191 | 63 |
| T4 | 857 | 1106 | 1107 | 317 / 348 | 312 / 343 | 124 |

## Diseno de seguridad de T0

T0 debe usar:

- reloj virtual;
- frontera half-open validada con al menos un timer exacto en `durationMs` que queda pendiente hasta `durationMs + 1`;
- PRNG determinista con simulacion nominal y simulacion jittered separada;
- jitter determinista;
- clientes falsos;
- transporte realtime falso;
- fan-out falso;
- `fetch` envenenado que falle de inmediato ante cualquier intento de red.

T0 debe abortar automaticamente ante:

- segundo recovery automatico en la misma tranche;
- configuracion incompleta o desconocida;
- valores negativos, fraccionarios o superiores a 30 jugadores;
- cualquier uso de red real.

El presupuesto operativo local debe separar:

- techo total base del tramo;
- hard limit total;
- techo base individual por categoria Apps Script;
- un unico cupo global de recovery automatico, explicito y nunca implicito.

Una operacion normal solo puede consumirse dentro de su techo de categoria y del techo total base. El recovery explicito puede exceder en exactamente uno una unica categoria o registrar una unica `reconciliationAfterUncertainResult`, y solo entonces llegar al hard limit aprobado.

## Residuos previstos

Con reutilizacion de un pool aislado de 31 perfiles Firebase a traves de T1-T4, el maximo acumulado previsto es:

- 4 filas de sala;
- 69 filas de presencia;
- 4 filas de game state;
- hasta 69 nodos RTDB, uno por `uid` y sala;
- filas de request segun conteo observado de `create`, `join`, `heartbeat` y `completion`.

Los contextos `LiveRoom` y las capabilities locales se limpian entre salas. T0 no promete borrar residuos remotos porque no existe una operacion autorizada para ello dentro del contrato actual.

## Evidencia local requerida

Las pruebas T0 deben demostrar al menos:

- que la simulacion independiente coincide con las formulas aprobadas;
- que un timer exactamente en `fin` queda excluido;
- que el mismo timer se ejecuta recien al avanzar mas alla de `fin`;
- que Studio aporta el roster inicial;
- que Consola aporta el heartbeat inicial;
- que jugadores nuevos no hacen heartbeat inmediato;
- que las dos recuperaciones `hidden -> visible` cuentan exactamente una vez cada una;
- que el burst publica `B` senales pero queda coalescido a como maximo una lectura adicional por suscriptor;
- que el single-flight reutiliza la misma operacion concurrente y no libera un slot nuevo con un token viejo;
- que cualquier cambio en las constantes productivas de heartbeat, roster o reconciliacion hace fallar T0 hasta recalcular el plan;
- que no existe red real.