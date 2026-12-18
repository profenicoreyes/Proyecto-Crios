# CRIOS Roadmap

## Propósito

Este roadmap ordena el trabajo confirmado y separa estado implementado de capacidades futuras. El estado técnico se demuestra con código, pruebas, contratos, documentación versionada y checkpoints cerrados; una entrada futura no constituye una garantía disponible.

## Trabajo terminado

- Studio base, banco de cuatro misiones, Campaign Draft, selector de escenario Antártida y resumen de campaña.
- Dominio modular de Release, Session, Runtime, Navigation y PlayerState integrado con compatibilidad legacy.
- Núcleo de publicación remota inmutable: cada publicación se identifica por `campaignId + publicationId`, los enlaces antiguos siguen resolviendo su snapshot exacto y el flujo normal ya no depende de activación mutable.
- Publicación remota create-only sin clave docente en el flujo normal de Studio, con `publicationId` generado por servidor, validación estricta, límite de 512 KiB, límite de 30 publicaciones nuevas por 60 segundos y tope de 5000 publicaciones almacenadas.
- Contrato de `missionSpecs`, resolución de publicación ejecutable y materialización de misiones.
- Bootstrap de Runtime en modos explícitos `legacy` y `published`, con `legacy` como valor predeterminado cuando no existe una entrada published explícita.
- Trazabilidad acotada y contratos experimentales para observar el flujo sin convertir trazas en estado de dominio.
- A2-006J / RT-007 cerrado con evidencia de disponibilidad degradada, recuperación y orden temporal.
- A2-006K / RT-006 cerrado con síntesis, comparación y matriz de contradicciones de la evidencia RT-001 a RT-007.
- A2-011 cerrado con núcleo puro de Game Flow, adaptador legacy, primera integración real, rollback atómico y corrección de acceso a campaña en pantallas angostas.
- A2-012 / RT-008 cerrado con falsación de la garantía documental global `DC-030`.
- Integración operativa inicial de `published` cerrada con selección explícita en Runtime, acceso desde Studio, runner E2E durable y correcciones de reanudación de sesión.
- A2-013 cerrado con extracción incremental de Evaluation, Progress y decisión de navegación de misión, más contratos inmutables de PlayerStateResult y RuntimeResult integrados en Game Flow.
- A2-014 cerrado con preservación de identidad y escenario published, desacople de misiones ejecutables respecto del registro legacy, constructor canónico de lanzamiento, entrada visible para publicaciones persistidas y auditoría final de regresión.
- A2-015 cerrado con caracterización y estabilización de las dependencias de composición de RuntimeCore, conservando su API pública y compatibilidad legacy.
- A2-016 cerrado con caracterización y estabilización de las dependencias de composición de NavigationCore, conservando su API pública, registro clásico y compatibilidad legacy.
- A2-017 aceptado funcional y visualmente como CRIOS MVP 1.0, con recorrido `published` completo, 417/417 comprobaciones agregadas y revisión manual aprobada.
- A3-003B7 cerrado funcionalmente: identidad estable de campaña, enlace directo a snapshots inmutables, retiro del flujo mutable de activación y publicación anónima create-only validada localmente y contra el backend desplegado.
- A4-001 a A4-004 cerrados funcionalmente: sesión remota efímera asociada a una publicación inmutable, flujo visible de host y jugadores, consola de mando, presencia autorizada y señales Firebase realtime con Apps Script como fuente autoritativa.

## Cierres recientes

### A2-006K / RT-006 — síntesis y contradicciones

- Commit de cierre: `0c839e05e1cf219a7b17dbc0c03fda8d33e17eff`.
- Resultado técnico cerrado: `PASS`, 63/63 comprobaciones.
- Integridad de fuentes y ejecución: `PASS`.
- La matriz preserva dos afirmaciones contradichas y distingue contradicción, coincidencia finita, evidencia insuficiente e indeterminación.

RT-006 organiza evidencia cerrada. No convierte una muestra finita en garantía universal.

### A2-011 — primera integración de Game Flow

- Estado funcional final: `11ed7d81fe5ef36955761c180b43bf7b4c146503`.
- Game Flow conserva el orden: resultado de evaluación → PlayerState → Progress → reconstrucción de Runtime → Navigation → decisión declarativa.
- La integración legacy incluye rollback atómico ante fallos posteriores a la mutación de progreso.
- La evidencia de cierre combina regresión, pruebas focales, sintaxis, smoke funcional y validación real del acceso a campaña en pantalla angosta.

A2-011 integra un primer borde real sin declarar completada la extracción total de Evaluation, Progress ni de toda la orquestación legacy.

### A2-012 / RT-008 — falsación de garantía global

- Commit de cierre: `17f70e495801ec215874871bff9749dcd48dd888`.
- Runner mínimo: 39/39 comprobaciones aprobadas.
- Claim evaluado: `DC-030`.
- Clasificación: `CONTRADICTED`.
- Veredicto: `GLOBAL_DOCUMENTATION_GUARANTEE_FALSIFIED`.
- Contraejemplos preservados: `RT-001 / DC-013` y `RT-006 / DC-028`.
- Coincidencias finitas preservadas: RT-002, RT-003, RT-004, RT-005 y RT-007.
- La validación usa únicamente evidencia cerrada: no reabre runners anteriores, no carga producción, no escribe storage y no realiza red externa.

La conclusión es acotada: declarar completa una documentación no garantiza por sí solo el comportamiento real en todas las corridas. No implica que toda la documentación sea incorrecta ni que las coincidencias observadas carezcan de valor.

### Integración operativa inicial de `published`

La integración queda cerrada en cinco commits funcionales:

- `5fd690318767b52c3e1251dcdf5545ec9c82927b` — `feat(runtime): add published launch contract`.
- `55052895b3caef98d60494939ae102e16a8bb886` — `feat(runtime): integrate published launch selection`.
- `3bbc2ace5567e14a068aa26254109a10d4a1dde1` — `feat(studio): add published runtime launch entry`.
- `b875c862b1e4db71eff3ff10034086fcb9898b3f` — `test(runtime): add published launch operational e2e`.
- `56ee4ec5148916dbef2dd89e098b54e1996380a6` — `fix(runtime): guard published session resume`.

El contrato operativo conserva estas decisiones:

- `published` solo se selecciona mediante una solicitud explícita; `legacy` continúa como modo predeterminado.
- No existe fallback silencioso desde una referencia published inválida. La recuperación legacy requiere `source=legacy`.
- Studio muestra `Abrir campaña en CRIOS` únicamente para una publicación activa y persistida.
- Desactivar la publicación bloquea los enlaces anteriores y limpia sus atributos y metadatos; reactivarla restaura el enlace.
- Las referencias corruptas, publicaciones incompatibles y documentos persistentes corruptos se bloquean sin sustitución automática.
- La selección mantiene aislamiento entre sesiones, campañas y publicaciones, y una sesión published conserva la publicación fijada.
- Una recarga published vuelve a solicitar confirmación de identidad antes de reconstruir la publicación, mantiene el mismo `idSesion` y conserva el progreso resuelto.
- Una entrada explícita `source=legacy` no reutiliza visualmente ni persiste como legacy una sesión published anterior; crea una sesión legacy nueva.

La evidencia acumulada registra:

- contrato de lanzamiento: 44/44;
- selección en Runtime: 49/49;
- acceso desde Studio: 49/49;
- runner E2E operativo inicial: 112/112;
- runner E2E ampliado tras la auditoría: 136/136;
- cero errores de página, consola o promesas en los resultados funcionales cerrados.

Las pérdidas de `pageId` del navegador integrado de VS Code y la salida vacía de `msedge --dump-dom` fueron fallos del controlador o del entorno, no fallos funcionales del producto. No se usan como evidencia negativa ni justifican nuevos cambios de producción.

### A2-013 — contratos de dominio y resultados inmutables en Game Flow

La extracción incremental queda cerrada en doce commits locales:

- `d957f535ea2a31f4684b6270dc0152b4dd67f16b` y `58878946faf80a2a753deb856811d892acd0c204` — contrato e integración de Evaluation.
- `4f94a84987e012c04561a519b88dc6555e02ba4e` y `1ab865116325702d7d19d55016e7447e8c71ff9e` — contrato e integración de Progress.
- `1b8cac12f476e7a38222963107deb8db11384450` y `f154762511b66fded0135ac38cf698c220dbfa4e` — contrato e integración de la decisión de navegación de misión.
- `bb96a9f215a32174c87d8de1fa29c6bbb3b841c1`, `99f89d43a232c92b9623064e2134d329f9404ed0` y `c661698d3da0d1301ab37854d6f5fc6294c0bb94` — caracterización, contrato inmutable e integración de PlayerStateResult.
- `d1f54ba8069e5ea7bad1fc2ed5c661138b1fcf06`, `e9ca1ae0a675ac08895e0ff2e9b9d66d03a7e192` y `28ab938c1432c613fd7e3228a44296f4584cf5cf` — caracterización de RuntimeCore, contrato inmutable RuntimeResult e integración en Game Flow.

El cierre preserva estas fronteras:

- Game Flow mantiene el orden PlayerState → Progress → Runtime → Navigation y valida resultados mediante contratos canónicos.
- El adaptador legacy crea snapshots inmutables para PlayerStateResult y RuntimeResult antes de continuar el flujo.
- Navigation recibe el RuntimeResult validado completo; Runtime se reconstruye una sola vez por ejecución.
- `js/crios.js`, `js/runtime/runtime-core.js` y `js/navigation/navigation-core.js` no fueron modificados por la integración final de RuntimeResult.
- RuntimeCore y NavigationCore conservan por ahora su composición legacy mediante `window.CRIOS_DOMAIN`.
- Transacción, rollback, persistencia local, sincronización remota, DOM, audio y cambio visual continúan fuera de los contratos puros y siguen perteneciendo a `js/crios.js`.

La evidencia de cierre registra:

- EvaluationModel: 18/18;
- ProgressModel: 24/24;
- MissionNavigationModel: 22/22;
- PlayerStateService: 13/13;
- PlayerStateResultModel: 20/20;
- RuntimeCore: 25/25;
- RuntimeResultModel: 28/28;
- Game Flow Core: 28/28;
- adaptador legacy: 19/19;
- integración real de navegador: 24/24, sin errores de página, consola, requests fallidos ni requests externos.

El respaldo `Proyecto-Crios-28ab938c1432c613-main.bundle` fue verificado contra `main` en `28ab938c1432c613fd7e3228a44296f4584cf5cf`; su SHA-256 es `e20bac242baf9153b8e3f117f28d2546bc0905695521e809b8877c716be57e4c`. El parche externo de integración fue eliminado únicamente después de verificar ese respaldo.

A2-013 no declara finalizada la extracción de toda la orquestación legacy. Cierra los contratos enumerados y deja explícitamente fuera las fronteras de efectos y ownership todavía alojadas en `js/crios.js`.

### A2-014 — expansión operativa del dominio published

La expansión queda cerrada en seis commits locales:

- `51b1fed6f00b2e61ccba872717e12d0594f8ae50` — `test(publication): characterize published domain bridge`.
- `471d24e6f5bccb3a753a983dcdb4f268e86e8617` — `fix(publication): preserve published identity and scenario`.
- `1e06511f1f4448508d54e3e710ea2fbb7963da59` — `fix(publication): decouple executable missions from legacy registry`.
- `48dd9fc88d9d8e6c5fcf23ab0012e99e71e6af89` — `fix(studio): use canonical published launch builder`.
- `c535664505264051c6ae6a8cc21c0e852fb0bb7b` — `feat(runtime): expose persisted published entries`.
- `73ba7c25bbb40f6c9c99d8393e617c48eb1e3f0e` — `test(legacy): wait for harness readiness`.

El cierre preserva estas fronteras:

- La identidad, el escenario, la campaña, la publicación, la versión y el `contentHash` published permanecen coherentes durante lanzamiento, reanudación y recarga.
- Las misiones ejecutables published se resuelven desde el contenido publicado validado y no dependen del registro legacy global.
- Studio y Runtime construyen enlaces published mediante el contrato canónico de lanzamiento.
- `index.html` ofrece entradas visibles únicamente para referencias activas y publicaciones persistidas coherentes.
- Una entrada published explícita no es interferida por la nueva superficie y no existe fallback silencioso hacia legacy.
- El arranque sin parámetros continúa en modo legacy no explícito.
- Publicaciones desactivadas, corruptas o incompatibles permanecen bloqueadas.
- El ajuste final de Game Flow modificó únicamente el readiness del arnés legacy; producción permaneció intacta.

La auditoría final de navegador registra:

- 17 suites ejecutadas;
- 1345/1345 comprobaciones aprobadas;
- cero errores funcionales pendientes;
- telemetría y cleanup limpios en la validación final;
- Game Flow First Legacy Integration: 24/24;
- Published Launch Operational E2E: 136/136;
- Published Entry Surface: 11/11;
- Published Domain Bridge Characterization: 63/63.

Runtime Degraded Availability aprobó 96/96 en 358,038 segundos. La evidencia confirma que el límite externo anterior de 180 segundos era insuficiente para el peor caso observado; no indica un defecto de producción.

El respaldo vigente es `Proyecto-Crios-73ba7c25bbb40f6c-main.bundle`, verificado contra `main` en `73ba7c25bbb40f6c9c99d8393e617c48eb1e3f0e`; su SHA-256 es `111b0905d773c481d62b25642a2fa497864eb3b324ee89676afcf4f1d091fc2c` y su tamaño es 2817189 bytes. El bundle anterior de A2-014 fue eliminado únicamente después de verificar este respaldo.

A2-014 no declara `published` como modo principal ni elimina el camino legacy. Cierra la expansión enumerada y conserva esas decisiones como trabajo futuro sujeto a nueva evidencia y arquitectura.

### A2-015 — estabilidad de composición de RuntimeCore

El tramo queda cerrado en dos commits locales:

- `ea3889612d3c7e325fedee9a11c92ab249ed216e` — `test(runtime): characterize composition boundary`.
- `e37b2b0180a41ad79cb60afe738376a5bf3ac444` — `fix(runtime): preserve composition dependencies`.

El cierre preserva estas fronteras:

- RuntimeCore captura una vez, durante su composición, las referencias activas de validación y clonación que necesita.
- Reemplazar posteriormente contratos dentro de `window.CRIOS_DOMAIN` ya no modifica el comportamiento del RuntimeCore previamente registrado.
- La API pública permanece limitada a `createRuntime` y `validateRuntime`, sin cambios de contrato.
- El wrapper clásico, el registro global y la compatibilidad legacy se conservan; este tramo no extrae una factoría pura ni elimina `window.CRIOS_DOMAIN`.
- NavigationCore, Game Flow y los efectos de DOM, storage, red, audio, navegación y timers permanecen fuera del cambio productivo.

La validación de cierre sobre el commit limpio registra:

- RuntimeCore: 26/26;
- Published Launch Operational E2E: 136/136;
- Game Flow First Legacy Integration: 24/24;
- total relacionado: 186/186;
- cero errores de página, consola o promesas;
- telemetría y cleanup limpios, sin frames residuales;
- árbol de trabajo limpio, staging vacío y ausencia de archivos sin seguimiento o eliminados.

A2-015 no declara eliminada la composición legacy ni extiende el cambio a NavigationCore. Cierra únicamente la lectura dinámica tardía de dependencias dentro de RuntimeCore y deja cualquier extracción adicional sujeta a nueva caracterización.

### A2-016 — estabilidad de composición de NavigationCore

El tramo queda cerrado en dos commits locales:

- `bd5b3c583f8fec8cab55a8e425c52ea13117dd2c` — `test(navigation): characterize composition boundary`.
- `a4c72531260b918fc2f6297395dd69b148aab6af` — `fix(navigation): preserve composition dependencies`.

El cierre preserva estas fronteras:

- NavigationCore captura una vez, durante su composición, las referencias activas de ReleaseValidator, RuntimeCore y ReleaseModel que necesita.
- Reemplazar posteriormente esos contratos dentro de `window.CRIOS_DOMAIN` ya no modifica el comportamiento del NavigationCore previamente registrado.
- La API pública permanece limitada a `createNavigation`, `validateNavigation`, `getCurrentMission`, `hasNextMission`, `getNextMission` e `isFinished`, sin cambios de contrato.
- El wrapper clásico, `window.__CRIOS_REGISTER_DOMAIN_MODULE__`, el registro en `window.CRIOS_DOMAIN` y la compatibilidad legacy se conservan.
- Este tramo no extrae una factoría pura, no elimina el registro global y no traslada efectos de DOM, storage, red, audio, navegación de página ni timers.

La validación de cierre sobre el commit limpio registra:

- NavigationCore: 8/8;
- Published Domain Bridge: 63/63;
- Runtime Local State Coherence: 46/46;
- Game Flow First Legacy Integration: 24/24;
- total relacionado: 141/141;
- cero errores de página, consola o promesas no controladas;
- cero advertencias y cero frames residuales;
- cleanup de localStorage, sessionStorage y frames confirmado;
- árbol de trabajo limpio, staging vacío y ausencia de archivos sin seguimiento o eliminados.

A2-016 no declara eliminada la composición legacy ni convierte NavigationCore en una factoría pura. Cierra únicamente la lectura dinámica tardía de sus dependencias y mantiene fuera del cambio la ampliación funcional de navegación y los efectos de aplicación.


### A2-017 — aceptación de CRIOS MVP 1.0

El tramo establece y valida el primer MVP cerrado del recorrido `published`.

Commits principales:

- `f4399e1d819306a4f861aad37ff8527243171add` — `docs(mvp): define CRIOS 1.0 acceptance contract`.
- `8f8d154ccb5ec1aad12a4e2aa4ddd411a167f8a2` — `docs(mvp): map CRIOS 1.0 coverage`.
- `99ce2f790c409cbac748ea0b2e636f03cdb9c99c` — `test(mvp): characterize full published flow`.
- `c5aa8d496204fad5306fd8e4fb7c4f42de2b209d` — `docs(mvp): record full-flow evidence`.
- `bc94b846d1504bafee60e3a73a8c44d04d4f6310` — `test(mvp): characterize visual acceptance`.
- `a01a89f71fb7a8063ac3994011b798459416a6a0` — `fix(mvp): complete visual acceptance`.

El recorrido aceptado cubre:

- creación y publicación desde Studio;
- activación y apertura explícita de la publicación;
- identidad y sesión;
- ejecución secuencial de `energy`, `greenhouse`, `ice` y `hangar`;
- Evaluation, PlayerState, Progress, Runtime, Navigation y decisión de Game Flow;
- recarga intermedia;
- protocolo final y créditos;
- recarga de una campaña completada;
- cierre y creación de una sesión nueva sin residuos de identidad, progreso ni finalización.

La evidencia final registra:

- regresiones de arquitectura y compatibilidad: 141/141;
- NavigationCore: 8/8;
- Published Domain Bridge: 63/63;
- Runtime Local State Coherence: 46/46;
- Game Flow First Legacy Integration: 24/24;
- recorrido MVP publicado: 110/110;
- aceptación visual: 166/166;
- revisión visual manual: aprobada;
- total agregado: 417/417;
- errores de página, consola, warnings y promesas no controladas: 0;
- árbol limpio después de la validación.

La aceptación visual corrigió ocho defectos confirmados relacionados con acceso desde Studio, controles fuera del viewport, composición de identidad y entrada, clasificación publicada, aviso de orientación, protocolo final y acciones de créditos.

A2-017 no declara `published` como modo predeterminado, no elimina legacy y no agrega backend, sincronización, cuentas ni colaboración. Los escenarios publicados específicos de rollback posterior a Progress, respuesta incorrecta y game over conservan cobertura parcial y quedan como trabajo posterior no bloqueante.

### A3-003B7 — publicación remota inmutable y flujo sin clave docente

El refactor de publicación queda cerrado funcionalmente en cuatro fronteras progresivas:

- `A3-003B7A` asigna identidad propia y estable a cada campaña nueva de Studio.
- `A3-003B7B` desacopla la lectura Runtime del puntero mutable de publicación activa: un enlace `campaignId + publicationId` resuelve siempre el snapshot inmutable exacto.
- `A3-003B7C` retira Activar, Desactivar y Volver a esta versión del flujo normal de Studio y del contrato remoto; las operaciones mutables quedan fuera del camino soportado.
- `A3-003B7D` elimina la clave docente del flujo normal de publicación y deja el backend remoto en modo create-only para publicaciones nuevas.

El cierre preserva estas decisiones:

- cada Publish crea una publicación inmutable nueva con `publicationId` generado por servidor;
- publicar una versión posterior no invalida enlaces anteriores;
- el Runtime lee directamente la publicación solicitada y no depende de una referencia activa;
- Studio publica sin prompt de clave docente y envía únicamente el request de publicación;
- el backend no expone overwrite, activate ni deactivate como operaciones remotas soportadas;
- la publicación anónima conserva validación de esquema y contenido, límite de 524288 bytes, límite de 30 publicaciones nuevas por 60 segundos y tope de 5000 publicaciones almacenadas;
- los replays idempotentes no consumen el cupo de escrituras nuevas;
- la publicación desplegada fue validada con smoke real sin `writeToken`, `publicationId` generado por servidor, lectura inmutable directa y rechazo de operaciones mutables;
- Studio fue validado manualmente publicando sin clave, abriendo el enlace generado y recargando la misma publicación con éxito.

Evidencia principal del cierre:

- B7D1 local: 1208/1208 comprobaciones Node y backend focal 114/114;
- B7D1 smoke remoto: PASS;
- B7D2 local: 1147/1147 comprobaciones Node;
- browserless: 399/399;
- B7D2 smoke manual de Studio: PASS;
- commit funcional: `1dfb205f729b5b538cc47e059e5e955175cd6efa` — `feat(publication): enable anonymous immutable publishing`;
- bundle vigente: `Proyecto-Crios-1dfb205f729b5b53-main.bundle`, SHA-256 `c096befece526ff4cd8e1d7a1dd33082f631e5b84902c7b78aa73a70714f8fab`, 3032479 bytes.

El código legacy de activación que ya no se compone ni se alcanza desde el flujo normal queda como limpieza técnica diferida. No forma parte del comportamiento soportado y su eliminación física no bloquea el cierre funcional.

La publicación inmutable es persistente. El requisito de expiración por inactividad pertenece a una futura entidad efímera de sesión/sala y no debe borrar ni invalidar publicaciones.

### A4-001 a A4-004 — LiveRoom, consola y presencia realtime

La primera frontera operativa de LiveRoom queda cerrada en cuatro checkpoints locales:

- `ef3cd0947c661f35fba9dc90ef653aaa16e1b49c` — `feat(live-room): establish remote session foundation`;
- `0bc229250121b476a0530d68cfb0453a7f96b975` — `feat(live-room): connect host and player flow`;
- `21359faafa4afa5533e949010a5123884acf943a` — `feat(live-room): add host command console and presence`;
- `719b7fb05c6f7cb277543e4e50836918b8357b4f` — `feat(live-room): add Firebase realtime presence signals`.

El cierre preserva estas decisiones:

- la publicación de campaña continúa siendo inmutable y persistente; la room es una entidad efímera separada;
- Apps Script LiveRoom conserva la autoridad de creación, acceso, roster, heartbeat y expiración;
- host y jugadores usan identidades internas y capabilities que no se exponen en enlaces públicos;
- la consola de mando es una superficie separada de Studio, recupera el contexto local autorizado y ofrece presencia, participantes y Compartir;
- Firebase Realtime Database transporta únicamente señales mínimas de invalidación `presence-change`; no almacena roster, capabilities CRIOS, progreso, respuestas, resultados ni `sessionData`;
- el candidato local posterior ajusta el polling autorizado de roster a 30 segundos como fallback, conservando señales reactivas y una sola lectura en vuelo;
- una room expira después de más de 10 minutos sin actividad válida, sin afectar la publicación de origen.

La evidencia de cierre registra:

- 29 suites Node, 2037/2037 comprobaciones aprobadas;
- regresión browserless, 399/399 aprobadas;
- Anonymous Authentication y reglas RTDB validadas contra el proyecto real `crios-e1b83`;
- rechazo de lectura no autenticada, escritura bajo otro UID, campos extra y tipos de señal inválidos;
- smoke real host/jugador con sincronizaciones observadas de 1,65 s, 4,84 s y 3,5 s, todas bajo el umbral de 8 s;
- bundle `Proyecto-Crios-719b7fb05c6f7cb2-main.bundle`, SHA-256 `05ebc82d6258756fe75e82ad913b5e9151c20e18a148844a2fc63020ca707367`, 3163169 bytes, verificado contra `main`.

Este cierre no sincroniza progreso, respuestas, resultados ni estado pedagógico entre dispositivos. Tampoco interpreta el cierre abrupto de una pestaña como desconexión autoritativa inmediata.

## Trabajo posterior

Con LiveRoom, la consola y la presencia realtime cerrados, la sincronización cooperativa de progreso dentro de una misma room ya cuenta con backend, cliente, post-commit, proyección de juego, señal de invalidación, reconciliación acotada y lectura agregada de consola publicados en `main` el 2026-09-03. El cierre documental de esta publicación se registra sin asignar identificador definitivo de etapa.

Este roadmap no le asigna todavía un identificador de tramo. La decisión de arquitectura separada delimita qué estado es compartido, quién puede escribirlo, qué fuente es autoritativa y qué datos quedan expresamente fuera. La presencia realtime cerrada en A4-004 no se amplía implícitamente a datos pedagógicos.

La decisión aceptada se documenta en [`architecture/GAME_STATE_PROGRESS_SYNC_ARCHITECTURE.md`](architecture/GAME_STATE_PROGRESS_SYNC_ARCHITECTURE.md). El tramo de implementación por verificaciones incrementales conserva su carácter sin numeración definitiva, aun después de la publicación acumulada.

El perfil de timeout, heartbeat, presencia, polling, single-flight, invalidación de respuestas tardías y gate de foco/visibilidad de 30 segundos se documenta en [`architecture/LIVE_ROOM_NETWORK_RESILIENCE.md`](architecture/LIVE_ROOM_NETWORK_RESILIENCE.md). Se mantiene como candidato sin numerar y conserva separados la presencia derivada de cinco minutos, el lease de sala de diez minutos y la sincronización de progreso.

La arquitectura general en [ARCHITECTURE.md](ARCHITECTURE.md) conserva alcance histórico posterior a A2-006J y apunta explícitamente a este roadmap para el estado posterior. La frontera de lectura Firebase, su riesgo residual y los gates de publicación quedan registrados en [architecture/LIVE_ROOM_FIREBASE_SIGNAL_METADATA_SECURITY.md](architecture/LIVE_ROOM_FIREBASE_SIGNAL_METADATA_SECURITY.md).

El contrato físico queda registrado en [`architecture/GAME_STATE_PROGRESS_SYNC_BACKEND.md`](architecture/GAME_STATE_PROGRESS_SYNC_BACKEND.md), la frontera del cliente en [`architecture/GAME_STATE_PROGRESS_SYNC_CLIENT.md`](architecture/GAME_STATE_PROGRESS_SYNC_CLIENT.md), la composición del juego en [`architecture/GAME_STATE_PROGRESS_SYNC_RUNTIME.md`](architecture/GAME_STATE_PROGRESS_SYNC_RUNTIME.md) y la política de invalidación/lectura agregada en [`architecture/GAME_STATE_PROGRESS_SYNC_RECONCILIATION.md`](architecture/GAME_STATE_PROGRESS_SYNC_RECONCILIATION.md). La regresión Node aprobó 38/38 suites y 3038/3038 comprobaciones. Los tres smokes de progreso aprobaron 89/89 y el smoke adicional de foreground/focus aprobó 36/36, para 125/125 comprobaciones locales de navegador. La evidencia remota parcial previa se conserva en [`evidence/GAME_STATE_PROGRESS_SYNC_REMOTE_EVIDENCE_2026-08-31.md`](evidence/GAME_STATE_PROGRESS_SYNC_REMOTE_EVIDENCE_2026-08-31.md) y el cierre de publicación del 2026-09-03 se registra en [`evidence/GAME_STATE_PROGRESS_SYNC_DEPLOYMENT_EVIDENCE_2026-09-03.md`](evidence/GAME_STATE_PROGRESS_SYNC_DEPLOYMENT_EVIDENCE_2026-09-03.md).

También permanecen como decisiones independientes:

- definir, si se prioriza, una semántica autoritativa de desconexión abrupta distinta de la expiración por heartbeat;
- mantener como limpieza técnica independiente la eliminación física de archivos legacy de activación ya inalcanzables;
- evaluar, solo con nueva evidencia, si RuntimeCore o NavigationCore deben avanzar desde captura estable hacia factorías puras sin registro global;
- ampliar Studio con nuevos handlers, tipos de misión, escenarios y taxonomías.

### Rendimiento y robustez del servidor (diciembre 2026)

Trabajo sin identificador de etapa, entregado en ramas que se aplican en orden sobre `main`:

1. `fix/live-room-lock-and-player-retry` (`76f9556`): el turno de las salas (`LockService`) se toma dentro de `try`; si el servidor está ocupado responde un `SERVER_ERROR` reintentable en lugar de una página de error. El jugador reintenta y el ingreso a la sala es idempotente.
2. `perf/live-room-lockless-reads` (`ebc04dd`): las lecturas (`GET`, `GET_ROSTER`, estado de juego) no toman el turno, y el orden de misiones queda en caché 6 horas.
3. `perf/server-and-load-improvements` (`70c35cc`):
	- el trabajo puro (hashes, lectura de la publicación al crear sala, orden de misiones al completar) se hace antes de tomar el turno;
	- caché de 6 horas para publicaciones verificadas;
	- limpieza diaria opcional (`instalarLimpiezaDiariaLiveRoom`) de salas vencidas hace más de 24 horas y de solicitudes viejas;
	- los 59 scripts del juego se cargan en 5 paquetes generados por `tools/build-runtime-bundles.js` (ver `WORKFLOW.md`, sección 7);
	- el SDK de Firebase se descarga solo al conectar una sala.
4. `fix/results-save-lock` (`a9938bc`): el guardado de resultados (`Code.gs`) valida antes de pedir turno, usa el bloqueo del documento (separado del de las salas), espera hasta 25 s y, si no consigue turno, deja el envío en `CRIOS_RESULTADOS_PENDIENTES` para escribirlo en el siguiente guardado. Antes, un `waitLock` vencido descartaba el resultado sin aviso, porque el navegador envía con `no-cors` y no puede reintentar.
5. `perf/light-heartbeat` (`1bf6cff`):
	- el latido (cada 2 minutos por participante) escribe solo `LAST_SEEN_AT` en la fila ya leída de la presencia;
	- la sala se reescribe solo si su última actividad guardada tiene un minuto o más (`CRIOS_LIVE_ROOM_HEARTBEAT_ROOM_TOUCH_MIN_MS`); mientras alguien siga conectado la sala no vence, y si todos se van vence entre 9 y 10 minutos después del último latido en lugar de exactamente 10;
	- los latidos procesados se guardan en `CacheService` (6 h) para responder reintentos, en lugar de agregar una fila por latido a `CRIOS_SALA_SOLICITUDES`; crear sala, unirse y el estado de juego siguen registrándose en la hoja;
	- la limpieza diaria ya no borra: copia cada fila quitada a `CRIOS_ARCHIVO_<hoja>` con `ARCHIVED_AT` antes de sacarla, y si el archivo falla no toca la hoja original.
6. `feat/live-room-waiting-room` (`aa30f74`): Sala de espera: el alumno espera tras ingresar hasta que el docente toca Iniciar juego; operaciones startLiveRoom/getLiveRoomStart, hoja CRIOS_SALA_INICIOS; consola con Actualizar lista, lista cada 60 s y señales de presencia limitadas a 1 lectura cada 15 s. Pendiente: mostrar nombres en la consola.

Medición previa (prueba T1, 6 usuarios): cada llamada a Apps Script tardaba entre 10 y 20 s (p50 12,6 s, p95 19,9 s). La hoja `CRIOS_SALA_SOLICITUDES` tenía 985 filas, casi todas de heartbeat. Hallazgo del 2026-12-15: hasta la versión 13 los resultados de alumnos se atendían en una implementación separada (versión 4, código previo a la modularización) que esperaba el mismo turno de proyecto que las salas, con `waitLock` de 10 s fuera de `try`.

Estado: regresión Node 40/40 suites aprobadas. Falta medir el efecto real con una prueba de clase con 2 o 3 dispositivos. T1 no se corre en la PC del trabajo.

Medición posterior (T1, 5 alumnos + docente, 2026-12-15 noche, PC de casa, v15 en producción). Arnés `_tools\CRIOS-T1-capacity-launcher-v8.mjs` con los cambios en `_tools\CRIOS-T1-v8-patches.txt` (sala de espera: el docente simulado toca "Iniciar juego"; cada alumno ingresa con el grupo `PRUEBA T1` y se registra la respuesta del guardado de resultados). Registros en `_tools\CRIOS-T1-t1-20261215-h1` a `h4`.

| Corrida | Llamadas | p50 | p95 | Máximo | Fallas de red |
| --- | --- | --- | --- | --- | --- |
| Anterior (2026-12-14, `d3`) | 58 | 12,6 s | 19,9 s | 20,6 s | 1 |
| `h2`, 10 min completos, sin pasar por la sala de espera | 132 | 7,0 s | 11,2 s | 16,5 s | 2 |
| `h4`, 10 min, con sala de espera | 151 | 7,8 s | 21,2 s | 30,0 s | 6 (3 cortes a los 30 s) |

- Latido: p50 de 15,3 s a 7,5 s; ingreso a la sala: de 14,8 s a 11,6 s; crear sala sigue entre 13 y 27 s.
- Sala de espera (`h4`): "Iniciar juego" tardó 16 s en confirmarse y los 4 alumnos que esperaban entraron entre 4 y 11 s después. Un alumno simulado nunca llegó a la pantalla de ingreso tras una falla de red al unirse (no diagnosticado; puede ser del arnés).
- Resultados: 24 de 24 envíos respondieron `ok` (`creada` y luego `actualizada`), ninguno `en_cola`, entre 5 y 11 s. Quedaron filas de prueba en la pestaña `GRUPO - PRUEBA T1` y en `Hoja 1` (nombres `PRUEBA T1 player-N …`); se pueden borrar a mano.
- Hallazgo: la consola del docente pidió la lista 41 veces en 10 min (`h2`), más de lo esperado con el intervalo de 60 s, por las señales de presencia (tope 1 cada 15 s).
- Hallazgo: en `h3` un `getLiveRoomStart` devolvió JSON sin el campo `success`; el cliente real lo trata como error y vuelve a consultar, así que el alumno sigue esperando sin quedar trabado.

7. `perf/t1-findings` (`4bd48d1`, `e8f5e6f`), correcciones a partir de T1, solo del lado del navegador (no requieren cambiar Apps Script):
	- el latido de rutina del alumno ya no publica `presence-change`; solo lo hace al entrar, al reconectarse, después de un latido fallido o si pasaron 4 min (`HEARTBEAT_PRESENCE_SIGNAL_AFTER_MS`). Antes cada latido de cada alumno hacía que la consola pidiera la lista;
	- la sala de espera consulta cada 60-75 s (antes 30-35 s); el aviso principal sigue siendo la señal del docente;
	- la lista de grupos (`loadGroups` en `js/crios.js`) se reintenta sola a los 2 y 5 s antes de mostrar Reintentar. Era la causa más probable del alumno que no llegó a ingresar en `h4`;
	- crear sala desde Studio se reintenta a los 2 y 5 s con el mismo pedido (el servidor devuelve la sala ya creada; no se duplica). Sin otra carga, crear sala midió 12, 14, 19 y 28 s, y en `h5` pasó los 30 s y el docente quedaba con error.

Verificación (`h6`, 2026-12-16, con estos cambios): los 5 alumnos ingresaron, esperaron y entraron entre 4 y 8 s después de confirmarse "Iniciar juego"; 10 de 10 guardados de resultados `ok`; la misión del alumno 1 se registró. Lecturas de lista de la consola: 35 → 18; consultas de la sala de espera: 34 → 12; señales de presencia en Firebase: ~30 → 5. Tiempos: p50 7,5 s, p95 18,4 s (antes 7,8 s y 21,2 s). Regresión Node 40/40.

8. `fix/heartbeat-quick-retry` (`46f928f`): si el latido del alumno falla, se reintenta una vez a los 20 s (`HEARTBEAT_RETRY_DELAY_MS`) en lugar de esperar los 2 min del próximo latido. Motivo: en `h7` (2026-12-16, 9:48-9:52 hora de Montevideo) hubo unos 4 minutos en que casi todas las llamadas se cortaban a los 30 s; un alumno encadenó dos latidos fallidos y quedó cerca de figurar desconectado (la presencia dura 5 min). Una medición sin carga justo después dio tiempos normales, así que fue un corte pasajero de la red o de Google. Verificación `h8`: 64 llamadas sin ninguna falla (p50 6,7 s, p95 12,5 s), los 5 alumnos entraron entre 4 y 6 s después de "Iniciar juego" y la misión se registró; la corrida se detuvo a los 2,5 min porque la PC se quedó sin memoria libre. Regresión Node 40/40 (prueba nueva del reintento).

9. `perf/backend-create-join` (`8e14195`, `69730b8`), primer cambio del servidor publicado desde la PC de casa (clasp instalado el 2026-12-16 en `C:\Users\Lenovo\crios-clasp`, con la sesión de Google de Nicolas):
	- crear sala: sin búsqueda de colisión de UUID; la sala y la presencia del docente se agregan al final sin buscar;
	- ingresar: una sola lectura de presencias (antes tres) y la sala se escribe en su fila ya conocida;
	- las respuestas de crear e ingresar también quedan en caché (6 h) para contestar reintentos sin la hoja;
	- la búsqueda del `requestId` en `CRIOS_SALA_SOLICITUDES` (unos 2 s) se hace antes de pedir el candado; adentro solo se mira la caché;
	- encabezados de cada hoja comprobados una vez y recordados 6 h en caché.

Medición paso a paso (versiones 17 a 19, solo en una implementación de prueba aparte `AKfycbzUN9Ws…`, marcada "no usar en clases"): cada acceso a la planilla cuesta 0,5-2 s y la plataforma suma 3,5-4,5 s por llamada que no dependen del código. El candado queda tomado ~3 s al crear sala (antes ~6 s) y ~5,5 s al ingresar (antes ~7,7 s). Comparación alternada sin carga: crear sala 12-21 s en v15 contra 10-13 s en v16.

Verificación `h9` (v20, 2026-12-16, 14:19-14:31 hora de Montevideo, 10 min completos): 122 llamadas, p50 7,5 s, p95 18,1 s; los 5 ingresos al primer intento (p50 10,5 s, antes 11,6 s) y ningún `SERVER_ERROR` por turno ocupado; "Iniciar juego" 12,6 s y los 5 alumnos entraron en menos de 7 s; 10 de 10 resultados `ok`; misión registrada. Las 4 fallas fueron cortes de 30 s en los mismos dos segundos (14:30:47-49) y se recuperaron solas. Crear sala midió 16 s en esta corrida: el piso de la plataforma sigue pesando.

Libro aparte para las salas, descartado (medido el 2026-12-16 con la v21 solo en la implementación de prueba): el libro es chico (24 hojas, la más grande con 985 filas) y cada acceso a cualquier hoja tarda ~150 ms, sea grande o chica. Separar las hojas no bajaría los tiempos. Lo que queda es el costo fijo de Apps Script por llamada. La única mejora grande posible sería mover latidos y presencia a Firebase para hacer menos llamadas, y eso es un rediseño.

10. `perf/heartbeat-lockless` (`88b40ed`, `2c7d4e9`), a partir de T2 (simulación de una clase entera):
	- T2 es un simulador liviano sin navegadores (`tools/CRIOS-T2-class-sim.mjs`, copia en `_tools`). Hace las llamadas del juego con los tiempos medidos en T1: el docente crea la sala, pide la lista cada ~33 s, consulta el estado y toca "Iniciar juego"; cada alumno ingresa, guarda resultados con el grupo `PRUEBA T1`, espera y luego manda latidos, consulta el estado y completa una misión. Uso: `node CRIOS-T2-class-sim.mjs --players 25 --minutes 12 --join-window 180 [--rooms-ep <url>] --out <carpeta>`. Registros en `_tools\CRIOS-T2-2026121*`;
	- hallazgo 1 (v20, 25 alumnos entrando en 3 min): cuando los latidos de todos coincidían, la mitad fallaba con `SERVER_ERROR` por esperar el candado. Arreglo (v22): el latido espera el candado 1,5 s y, si no lo consigue, igual registra la presencia en la fila del alumno, sin escribir la sala;
	- hallazgo 2 (v22, 25 alumnos entrando en 30 s): 12 no pudieron ingresar ni con reintentos, porque cada ingreso retenía el candado ~5 s. Arreglo (v23): el ingreso no usa el candado. La presencia y el registro del pedido se agregan con `appendRow` (atómico); la sala solo se toca si pasó más de un minuto; la lista de participantes une filas repetidas del mismo alumno;
	- verificación (v23, implementación de prueba, 25 alumnos entrando en 30 s, 12 min): los 25 ingresaron al primer intento (p50 10,2 s, máx. 14,2 s), "Iniciar juego" anduvo al primer toque, **ningún `SERVER_ERROR`**, 449 llamadas. Las fallas que quedan (unas 50) son cortes de conexión de esta PC (`UND_ERR_CONNECT_TIMEOUT`, en ráfagas de ~20 s) y guardados de resultados que tardan más de 30 s cuando 25 guardan a la vez. El juego real envía los resultados sin esperar respuesta, así que el guardado igual se completa en el servidor;
	- duda abierta: si los cortes de conexión son de la red de casa (el DNS de esta PC falló varias veces el mismo día) o de Google limitando muchas conexiones desde una sola IP, como pasaría en una escuela. Solo se aclara con una prueba real o desde otra red.

11. `fix/join-append-lock` (`c84ecac`, `bb6be99`), 2026-12-18:
	- duda de los cortes, resuelta: se corrió la misma simulación al mismo tiempo desde esta PC y desde GitHub Actions (rama `t2-sim`, flujo `.github/workflows/t2-sim.yml`; 25 alumnos desde una sola IP, como en una escuela). En GitHub no hubo ningún corte de conexión; en casa hubo 18. Un medidor de red (`tools/CRIOS-T2-netwatch.mjs`, conexión a Google y a 1.1.1.1 cada segundo) no registró cortes, pero sí conexiones lentas: la red de casa se satura al abrir muchas conexiones juntas. Google no limita 25 alumnos desde una misma IP;
	- **error grave en v23, ya corregido**: con 50 alumnos ingresando a la vez, dos ingresos sin candado escribieron la misma fila (`appendRow` no es seguro entre ejecuciones simultáneas) y a un alumno se le perdió la presencia: cada latido le respondía `PARTICIPANT_UNAVAILABLE`. Pasó en las dos simulaciones (casa y GitHub). v23 estuvo publicada del 2026-12-17 22:00 al 2026-12-18 00:20 (hora de Montevideo), sin clases;
	- v24: la presencia se agrega con el candado tomado y `SpreadsheetApp.flush()` antes de soltarlo; las lecturas del ingreso siguen afuera. Con 50 alumnos: ninguna fila perdida, pero 20 quedaban afuera tras 4 reintentos;
	- v25 (y cliente 1.8.0): dentro del candado solo queda `appendRow`, `flush` y guardar la respuesta en caché; la hoja se prepara antes y el registro durable del pedido va después. El alumno reintenta el ingreso 6 veces (~45 s), con hasta +50 % de espera al azar;
	- verificación v25 (implementación de prueba, dos clases de 25 entrando en 30 s, 10 min): **50 de 50 ingresaron** (p50 ~20 s contando reintentos), 198 de 198 latidos bien, ninguna fila perdida, "Iniciar juego" bien en las dos salas;
	- resultados: se contaron las filas de todas las simulaciones en `GRUPO - PRUEBA T1` y `Hoja 1`. Están todas (una por alumno que ingresó), aunque el simulador cortó la espera a los 30 s. `CRIOS_RESULTADOS_PENDIENTES` tiene 7 filas en cola que se escriben con el próximo guardado.

#### Registro de publicaciones (para rastrear y deshacer)

Implementaciones de Apps Script (mismo proyecto, URLs fijas):

- salas y publicaciones: `AKfycbwq4tKzIuPfJJ2tOEAHpEhLsg7tmWvPYQ5fJ8jLgo74lo1BT0Fw_eNgtE53VsMb_e33bA` (`publicationEndpoint` en `js/config.js`);
- resultados de alumnos: `AKfycbwnoHvlD8xAtDHhcymZxfrt9TlKSx86F-sAECTfj1Y8mAOYDbtnFCLfKPeUVxzr8bwEyA` (`resultsEndpoint`).

Para volver una implementación a una versión anterior, desde la PC del trabajo o la de casa (en la de casa, anteponer `C:\Users\Lenovo\crios-clasp\node-v24.18.0-win-x64` al PATH; clasp en `C:\Users\<usuario>\crios-clasp`, proyecto en `_tools\appsscript-live`): `clasp redeploy <id> -V <versión> -d "rollback"`. Las versiones de Apps Script no se modifican nunca, así que volver atrás es inmediato. Para volver GitHub Pages atrás: `git revert` del commit en `main` y push (nunca reescribir historia). Cada publicación deja un respaldo `.bundle` en `Backups`.

| Fecha | Cambio | Commit en `main` | Apps Script | Cómo deshacer |
| --- | --- | --- | --- | --- |
| 2026-12-14 | Turno de salas dentro de `try` y lecturas sin turno (1 y 2) | `ebc04dd` | v12 en salas y publicaciones (pegado a mano); resultados seguía en v4 | — |
| 2026-12-15 | Mejoras 3 y 4; `main` pasa de `9e42410` a `a9938bc` por avance rápido | `a9938bc` | v13 en las dos implementaciones (antes v12 y v4) | `clasp redeploy` a v12 y v4; `git revert 70c35cc..a9938bc` en `main` |
| 2026-12-15 | Latido liviano y limpieza con archivo (5) | `1bf6cff` | v14 en las dos implementaciones (antes v13); disparador diario de limpieza (instalado el 2026-12-15 por Nicolas desde el editor; corre a diario cerca de las 3:00, hora de Montevideo; para quitarlo: editor → Activadores → borrar el de limpiezaDiariaLiveRoom) | `clasp redeploy` a v13 en las dos; borrar el disparador `limpiezaDiariaLiveRoom`; `git revert` del commit; copiar de vuelta filas de `CRIOS_ARCHIVO_*` |
| 2026-12-15 | Sala de espera (6) | `aa30f74` | v15 en las dos implementaciones | `clasp redeploy` a v14 en las dos; `git revert aa30f74` en `main` (la hoja CRIOS_SALA_INICIOS puede quedar, no molesta) |
| 2026-12-16 | Correcciones de T1 (7); `main` pasa de `30fda4d` a `e8f5e6f` por avance rápido | `4bd48d1`, `e8f5e6f` | sin cambios (sigue v15) | `git revert e8f5e6f 4bd48d1` en `main` y push; respaldo previo en `Backups\main-before-t1-fixes-20261216.bundle` |
| 2026-12-18 | Ingreso: filas con candado mínimo, cliente 1.8.0 con más reintentos (11) | `c84ecac`, `bb6be99` | v25 en las dos implementaciones (antes v23); v24 y v26 solo en la implementación de prueba (v26 cuenta filas, solo lectura) | `clasp update-deployment <id> -V 20` en las dos (no volver a v23: pierde filas con ingresos simultáneos); `git revert bb6be99 c84ecac` en `main`; respaldo previo en `Backups\main-before-join-fix-20261218.bundle` |
| 2026-12-17 | Servidor: latido e ingreso sin hacer fila (10) | `88b40ed`, `2c7d4e9` | v23 en las dos implementaciones (antes v20); v21 y v22 solo en la implementación de prueba | `clasp update-deployment <id> -V 20` en las dos; copiar `Backups\appsscript-live-v20-20261217\*.js` a `_tools\appsscript-live`; `git revert 2c7d4e9 88b40ed` en `main`; respaldo previo en `Backups\main-before-backend-v23-20261217.bundle` |
| 2026-12-16 | Servidor: crear e ingresar más livianos (9) | `8e14195`, `69730b8` | v20 en las dos implementaciones (antes v15); v16 a v19 solo en la implementación de prueba | `clasp update-deployment <id> -V 15` en las dos; copiar `Backups\appsscript-live-v15-20261216\*.js` a `_tools\appsscript-live`; `git revert 69730b8 8e14195` en `main`; respaldo previo en `Backups\main-before-backend-v20-20261216.bundle` |
| 2026-12-16 | Reintento rápido del latido (8) | `46f928f` | sin cambios (sigue v15) | `git revert 46f928f` en `main` y push; respaldo previo en `Backups\main-before-heartbeat-retry-20261216.bundle` |

Próximos pasos:

- prueba de clase corta y registro de tiempos;
- retomar T1 en un equipo con más memoria, si se necesita evidencia de carga alta, adaptando antes el arnés a la carga por paquetes si depende de rutas de scripts individuales;
- pasar la presencia de los participantes a Firebase Realtime Database (diseño pendiente): es el cambio que permitiría clases de 30 alumnos sin depender de la latencia de Apps Script.

## Capacidades futuras

Permanecen futuras hasta contar con implementación y evidencia específicas:

- validación de capacidad y estabilidad para cargas altas sostenidas (T1 en pausa desde diciembre 2026) (por ejemplo, cohortes grandes simultáneas) más allá del smoke funcional multi-actor ya aprobado;
- desconexión autoritativa inmediata ante cierre abrupto, si una decisión de arquitectura la prioriza;
- datos pedagógicos, respuestas, resultados y métricas avanzadas en la consola de mando;
- declarar `published` como modo principal cuando una entrada explícita ya no sea necesaria;
- eliminar el camino legacy;
- colaboración multiusuario más allá de la sesión de juego;
- garantías universales de disponibilidad, red, storage o scheduler externo.

## Estado técnico fechado

El 2026-09-03 se publicó por fast-forward en `main` el candidato de sincronización de estado/progreso con commit `9971b46d603090246e2d7e3356ecfd8d5dfaeca2`, manteniendo el tramo sin identificador definitivo de etapa.

Validaciones registradas para este cierre:

- gate externo de presencia versión 10: PASS (versión informada por el operador; comportamiento de cinco minutos verificado externamente contra el endpoint desplegado);
- Firebase real: `presence-change` PASS y `game-state-change` PASS;
- smoke remoto Host + P1 + P2: 25/25 PASS, ingreso tardío PASS, progreso `0/2 -> 1/2 -> 2/2` PASS, señal hacia Host PASS, recuperación de outbox tras falla transitoria PASS;
- regresión Node: 38/38 suites, 3038/3038 comprobaciones;
- navegador local: 125/125 comprobaciones;
- verificación pública post-push en GitHub Pages con cache-busting:
	- Runtime LiveRoom game-state smoke: 39/39 PASS;
	- Host game-state smoke: 25/25 PASS;
	- Live-room foreground smoke: 36/36 PASS;
	- game-state projection smoke: 25/25 PASS.

La evidencia histórica del 2026-08-31 se conserva sin modificaciones en [`evidence/GAME_STATE_PROGRESS_SYNC_REMOTE_EVIDENCE_2026-08-31.md`](evidence/GAME_STATE_PROGRESS_SYNC_REMOTE_EVIDENCE_2026-08-31.md). El cierre documental de esta publicación se registra en [`evidence/GAME_STATE_PROGRESS_SYNC_DEPLOYMENT_EVIDENCE_2026-09-03.md`](evidence/GAME_STATE_PROGRESS_SYNC_DEPLOYMENT_EVIDENCE_2026-09-03.md).
