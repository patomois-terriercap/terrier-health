# Cortex Health · Fase 1A

Esta prueba manual comprueba la presencia de registros en Google Health. No identifica el dispositivo de origen ni evalúa la salud. No se ejecuta al abrir el dashboard. No cambia permisos ni almacena mediciones.

## Prueba local

Con Node 24, ejecutar `node --experimental-strip-types --test tests/health-coverage.test.mjs`. En el entorno de desarrollo con dependencias instaladas ejecutar también `npm run typecheck`, `npm run lint` y `npm run build`.

## Validación de la cuenta

Con la rama en un entorno privado configurado, iniciar sesión en Terrier Health y ejecutar una sola vez en la consola del navegador desde ese mismo sitio.

```js
const response = await fetch("/api/health-coverage", {
  method: "POST", headers: { "X-Terrier-Check": "coverage" }
})
const result = await response.json()
console.table(result.rows ?? [result])
```

Se esperan 39 filas, incluidas las siete integraciones existentes. Revisar los últimos 14 días completos en Santiago y las fechas UTC separadas para SpO₂ diaria. Cada ejecución realiza una solicitud a Terrier y hasta 39 consultas de datos a Google, en tandas de tres. No hay llamadas a modelos. Límite de 25 segundos para la consulta de métricas. El token se obtiene mediante la conexión existente.

- present indica que se recibió el campo esperado. En un agregado puede incluir ceros. Comprobar después el origen y los valores antes de usarlo en el score.
- empty solo indica que no hubo registros en la ventana. Para peso y otras series esporádicas revisar un intervalo mayor en la siguiente etapa.
- inconclusive o invalid requieren revisar el formato y la paginación.
- http_400 requiere revisar filtros. http_403 requiere revisar permisos o restricciones de la cuenta. http_401 y http_429 detienen las tandas restantes.
- skipped, timeout y failed indican pruebas pendientes. No convertir a cero ni generar alertas.

El catálogo se limita a los tres permisos de lectura solicitados en google-oauth.ts. Nutrición, hidratación, mindfulness, ECG y notificaciones de ritmo irregular requieren una revisión independiente de permisos. No registrar tokens ni respuestas crudas.

## Siguiente etapa

Validar datos diarios y unidades de HRV, frecuencia no REM, respiración, oxígeno, variación térmica y VO₂ máx. Contrastar con Fitbit en fechas concretas. Mantener separados los datos registrados manualmente, las estimaciones y las mediciones. Usar resúmenes diarios para la vista principal y muestras detalladas bajo demanda. El dashboard nuevo leerá históricos sincronizados en Firestore cuando esté lista la fase 2. Conservar el acceso por el portal y la conexión con Google.

Referencias de Google
- https://developers.google.com/health/data-types
- https://developers.google.com/health/reference/rest/v4/users.dataTypes.dataPoints/list
