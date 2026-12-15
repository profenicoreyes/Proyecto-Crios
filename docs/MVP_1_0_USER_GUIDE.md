# CRIOS MVP 1.0 — guía breve de uso

## 1. Requisitos

- Servir la raíz del repositorio mediante HTTP local, GitHub Pages o un servidor estático equivalente.
- Usar un navegador de escritorio moderno. La aceptación final se ejecutó en Microsoft Edge 151.
- Permitir `localStorage`, porque las publicaciones, sesiones y el progreso se conservan localmente.
- Mantener el dispositivo en orientación horizontal cuando CRIOS muestre el aviso de rotación.

No se recomienda abrir los HTML directamente mediante `file://`.

## 2. Preparar y publicar una campaña

1. Abrir `studio/index.html`.
2. Revisar el banco de misiones.
3. Agregar las misiones deseadas al Campaign Draft.
4. Ordenarlas y completar los datos de campaña necesarios.
5. Verificar que el resumen y la validación no indiquen bloqueos.
6. Publicar el Draft.
7. Activar la publicación creada.

Publicar crea una versión inmutable. Publicar no activa automáticamente.

## 3. Abrir la campaña en CRIOS

Con una publicación activa y persistida, Studio muestra **Abrir campaña en CRIOS**.

1. Presionar ese acceso.
2. Confirmar que se abre CRIOS en modo `published`.
3. Completar nombre, personaje y grupo.
4. Confirmar la identidad.
5. Presionar **Continuar campaña**.

Una referencia publicada inválida, desactivada, corrupta o incompatible se bloquea. No existe fallback silencioso hacia `legacy`.

## 4. Completar el recorrido

1. En el mapa, abrir la misión disponible.
2. Resolverla y confirmar el resultado.
3. Volver al mapa.
4. Repetir el proceso hasta completar las cuatro misiones.
5. Abrir el protocolo final cuando quede habilitado.
6. Completar el procedimiento final.
7. Continuar hacia créditos.

El progreso del recorrido publicado se guarda en el navegador.

## 5. Recargar y reanudar

Al recargar:

- la aplicación vuelve a solicitar la confirmación de identidad;
- mantiene la publicación y el identificador de sesión válidos;
- conserva las misiones resueltas;
- conserva la finalización cuando la campaña ya fue completada.

## 6. Comenzar una sesión nueva

Desde los controles finales puede iniciarse una sesión nueva.

La nueva sesión:

- usa un identificador diferente;
- comienza con progreso 0/4;
- mantiene disponible la publicación;
- no conserva la identidad ni el resultado final de la sesión anterior.

## 7. Bloqueos frecuentes

### No aparece “Abrir campaña en CRIOS”

Comprobar que:

- la campaña fue publicada;
- la publicación fue activada;
- la persistencia local está disponible;
- la publicación activa sigue siendo coherente.

### CRIOS solicita girar el dispositivo

Cambiar a orientación horizontal. El recorrido angosto aceptado utiliza esa orientación.

### La publicación no abre

Volver a Studio y revisar el estado de publicación, activación y persistencia. Los datos corruptos o incompatibles se bloquean deliberadamente y no se sustituyen de forma automática.

### Se necesita conservar una campaña entre equipos

El MVP no sincroniza datos entre dispositivos. La persistencia es local al navegador utilizado.

## 8. Alcance de esta guía

Esta guía cubre el recorrido feliz aceptado de CRIOS MVP 1.0. No documenta como capacidades cerradas:

- backend o cuentas;
- colaboración multiusuario;
- sincronización remota;
- compatibilidad universal con dispositivos y navegadores;
- escenarios publicados específicos de rollback posterior a Progress, respuesta incorrecta y game over, que conservan evidencia parcial.

## 9. Servidor de Apps Script: mantenimiento docente (diciembre 2026)

Las secciones anteriores describen el recorrido local de MVP 1.0. Desde entonces CRIOS suma salas en vivo, consola de mando y guardado de resultados en la planilla de Google mediante Apps Script. Esta sección resume lo que conviene saber para usarlo en clase.

### Actualizar el servidor

1. Abrir el proyecto de Apps Script vinculado a la planilla.
2. Reemplazar el contenido de `Code.gs`, `LiveRoomBackend.gs`, `LiveRoomGameStateBackend.gs` y `PublicationBackend.gs` por los de `backend/google-apps-script/` de la rama publicada.
3. **Implementar → Gestionar implementaciones → Editar → Nueva versión → Implementar.** La URL del servidor no cambia.

Hasta publicar la nueva versión, los alumnos siguen usando la anterior.

### Resultados de los alumnos

- Cada partida se escribe en **Hoja 1** y en la hoja **GRUPO - …** de su grupo. Si una sesión se actualiza, se reescribe su misma fila.
- El guardado de resultados ya no espera detrás del tráfico de las salas en vivo: usa su propio turno.
- Si aun así el servidor está muy ocupado, el envío no se pierde: queda en la hoja **CRIOS_RESULTADOS_PENDIENTES** y se pasa a su hoja el siguiente guardado. Esa hoja normalmente está vacía; no hace falta tocarla.
- Si al final de la clase quedan filas en **CRIOS_RESULTADOS_PENDIENTES**, ejecutar a mano la función `procesarResultadosPendientes` desde el editor de Apps Script.

### Limpieza diaria (opcional)

Las salas vencidas y sus registros se acumulan en las hojas `CRIOS_SALAS`, `CRIOS_SALA_PRESENCIAS`, `CRIOS_SALA_ESTADO`, `CRIOS_SALA_INICIOS` y `CRIOS_SALA_SOLICITUDES`. Con muchas filas, cada llamada del servidor se vuelve más lenta.

- Para activar la limpieza automática, ejecutar una vez `instalarLimpiezaDiariaLiveRoom` desde el editor. Queda programada todos los días cerca de las 3 de la mañana.
- La limpieza saca de las hojas activas las salas vencidas hace más de 24 horas, sus presencias, estado e inicio, y las solicitudes de más de 24 horas. **No borra nada**: cada fila quitada se copia antes a una hoja `CRIOS_ARCHIVO_<hoja>` (por ejemplo `CRIOS_ARCHIVO_CRIOS_SALAS`), con una columna extra `ARCHIVED_AT`. Para deshacer, se copian esas filas de vuelta a su hoja (sin la última columna). No toca publicaciones ni resultados de alumnos.
- Para limpiar en el momento, ejecutar `limpiezaDiariaLiveRoom`. Si hay una clase en curso y el servidor está ocupado, la limpieza se saltea sin bloquear a nadie.

### Sala de espera (partidas en vivo)

Para que no entren todos al mismo tiempo, cada partida en vivo empieza en una sala de espera:

1. El docente crea la partida y comparte el enlace o el QR desde la consola de mando.
2. Cada alumno abre el enlace, escribe su nombre, elige el grupo y toca **Continuar campaña**. Queda en la pantalla “Esperando que el docente inicie la partida…”.
3. En la consola, el panel **Sala de espera** muestra cuántos estudiantes están conectados. **Actualizar lista** vuelve a consultar al momento (la lista también se actualiza sola cada minuto).
4. Cuando están todos, el docente toca **Iniciar juego**. Los alumnos en espera entran al mapa en pocos segundos (como mucho, unos 30 segundos si la señal en tiempo real no llega).
5. Quien llegue tarde entra directo, sin esperar. Iniciar dos veces no hace nada nuevo: se conserva la primera hora de inicio.

La consola muestra por ahora la cantidad y un identificador interno de cada participante, no el nombre que escribió el alumno.

Si el servidor todavía no tiene la sala de espera (una versión anterior de Apps Script), la consola lo avisa y los alumnos entran directo, como antes. La hora de inicio de cada sala se guarda en la hoja `CRIOS_SALA_INICIOS`, que la limpieza diaria archiva junto con la sala.

### Qué esperar en clase

- La primera vez que se abre una campaña el servidor la verifica completa; después la sirve desde caché durante 6 horas.
- El juego carga sus scripts en 5 paquetes en lugar de 59 archivos, y la conexión en vivo (Firebase) solo se descarga al entrar a una sala.
- El latido de cada alumno (cada 2 minutos) solo actualiza su hora de última conexión; la sala se renueva como máximo una vez por minuto y el latido ya no agrega filas a `CRIOS_SALA_SOLICITUDES`.
- Apps Script tiene una demora propia de varios segundos por llamada. Antes de una clase grande, conviene una prueba corta con 2 o 3 dispositivos.
