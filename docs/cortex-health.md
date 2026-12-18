# Cortex Health · Fase 1B

Esta prueba manual comprueba la presencia de registros en Google Health. No identifica el dispositivo de origen ni evalúa la salud. No se ejecuta al abrir el dashboard. No cambia permisos ni almacena mediciones.

## Prueba local

Con Node 24, ejecutar `node --experimental-strip-types --test tests/health-coverage.test.mjs`. En el entorno de desarrollo con dependencias instaladas ejecutar también `npm run typecheck`, `npm run lint` y `npm run build`.

## Validación de la cuenta

Con la rama desplegada, iniciar sesión en Terrier Health, abrir /diagnostico y pulsar «Comprobar cobertura». Usar «Copiar informe» para recuperar los estados. No se necesitan herramientas de desarrollador.

Se esperan 39 filas, incluidas las siete integraciones existentes. Revisar los últimos 14 días completos en Santiago y las fechas UTC separadas para SpO₂ diaria. Cada ejecución realiza una solicitud a Terrier y 39 consultas iniciales a Google y hasta tres páginas adicionales por serie si hace falta, en tandas de tres. No hay llamadas a modelos. Límite de 25 segundos para la consulta de métricas. El token se obtiene mediante la conexión existente.

- present indica que se recibió el campo esperado. En un agregado puede incluir ceros. Comprobar después el origen y los valores antes de usarlo en el score.
- empty solo indica que no hubo registros en la ventana. El peso utiliza 365 días completos en Santiago. Los campos de sueño se resumen a partir de la primera página con sesiones, sin publicar valores. Las seis series de notificaciones de pulso, sensores de temperatura, velocidad, cadencia, longitud de zancada y oscilación vertical se consultan en v4beta.
- inconclusive o invalid requieren revisar el formato y la paginación.
- http_400 requiere revisar filtros. http_403 requiere revisar permisos o restricciones de la cuenta. http_401 y http_429 detienen las tandas restantes.
- skipped, timeout y failed indican pruebas pendientes. No convertir a cero ni generar alertas.

El catálogo se limita a los tres permisos de lectura solicitados en google-oauth.ts. Nutrición, hidratación, mindfulness, ECG y notificaciones de ritmo irregular requieren una revisión independiente de permisos. No registrar tokens ni respuestas crudas.

## Siguiente etapa

Validar datos diarios y unidades de HRV, frecuencia no REM, respiración, oxígeno, variación térmica y VO₂ máx. Contrastar con Fitbit en fechas concretas. Mantener separados los datos registrados manualmente, las estimaciones y las mediciones. Usar resúmenes diarios para la vista principal y muestras detalladas bajo demanda. El dashboard nuevo leerá históricos sincronizados en Firestore cuando esté lista la fase 2. Conservar el acceso por el portal y la conexión con Google.

Referencias de Google
- https://developers.google.com/health/data-types
- https://developers.google.com/health/reference/rest/v4/users.dataTypes.dataPoints/list

## Arquitectura acordada para la siguiente fase

Cortex programará seis sincronizaciones en America/Santiago a las 07:00, 08:20, 12:00, 16:00, 19:00 y 21:20. Las solicitudes manuales de Terrier y Telegram utilizarán el mismo proceso. Los webhooks quedan pendientes. El diagnóstico de esta rama es independiente y nunca se debe programar como sincronizador.

- Una sola ejecución activa. Agrupar solicitudes concurrentes y consultar cambios desde la última sincronización correcta por serie, con 48 horas de solapamiento. Recuperar intervalos omitidos tras una caída.
- Guardar en Firestore resúmenes diarios y series detalladas por bloques. Actualizar por identificador estable y conservar la procedencia. Distinguir falta de registros, cero y errores de sincronización.
- Servir el dashboard y las consultas de Chazz desde Firestore. Mostrar última sincronización correcta y hora del último dato. Una falla conserva el histórico.
- Mantener los tokens de Google en el servidor que gestiona OAuth. El servicio de sincronización requiere autenticación independiente de la sesión del navegador. Ninguna consulta periódica requiere IA.
