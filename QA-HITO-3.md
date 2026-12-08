# Evaluación de QA del Hito 3

**Fecha** · 8 de diciembre de 2026  
**Estado** · Validación local del despliegue aprobada. Compuerta abierta por la restauración incompleta y la prueba pendiente contra Discord.

## Resultados

| Verificación | Resultado |
| --- | --- |
| Backend | 71 pruebas aprobadas, incluidas 5 de integración con PostgreSQL 16.16 y Redis 7.4.11. La suite pasó con FastAPI 0.115.0 y 0.165.2, PyJWT 2.9.0 y 2.15.1, y `discord.py` 2.4.0 y 2.7.1. Se observaron advertencias de obsolescencia de las dependencias. |
| Calidad | `ruff check` y `ruff format --check` aprobados. |
| OAuth2 y JWT | La suite verifica la identidad del usuario y la aplicación dueña del permiso OAuth, rechaza el cruce de identidades al listar servidores y comprueba firma, emisor y expiración del JWT. |
| Despliegue | El flujo HTTP devuelve `202` después de guardar el snapshot `pre_deploy` y encolar el trabajo. Si falla PostgreSQL, no se intenta encolar. Si falla Redis, se devuelve `503` y se conserva el respaldo que ya se guardó. |
| Rollback y aislamiento | Un ID de snapshot de otro servidor devuelve `404` y no crea un trabajo. Un snapshot válido del mismo servidor se encola con su ID y con un respaldo nuevo. La prueba verifica el encolado; la restauración completa queda pendiente. |
| WebSocket | El worker consumió un trabajo real de Redis Streams y el socket autenticado recibió el progreso por Pub/Sub. Al reconectar, se recuperó el último evento. Se probaron el aislamiento por servidor y trabajo, la expiración del JWT y el cierre de la suscripción. |

Los servicios de PostgreSQL y Redis fueron instancias temporales. El transporte HTTP y WebSocket se ejercitó contra la aplicación ASGI. Las respuestas REST de Discord y las operaciones del servidor de Discord se simularon.

## Correcciones y contrato para el dashboard

- La API requiere un `JWT_SECRET_KEY` propio y rechaza valores de ejemplo o claves demasiado cortas. El intercambio OAuth verifica que el permiso fue emitido para la aplicación configurada y el listado de servidores exige que el usuario de Discord coincida con el JWT. [Autenticación](backend/app/api/routes/auth.py), [validación del JWT](backend/app/api/security.py), [documentación de Discord OAuth2](https://docs.discord.com/developers/topics/oauth2#get-current-authorization-information)
- Las comprobaciones de jerarquía reconocen a `@everyone` por el ID real del servidor. Se rechazan los planes que falsifican esa condición, intentan borrar el rol por defecto o conceden permisos de rol o canal que el actor no posee. [Validación de permisos](backend/app/api/discord_rest.py)
- Los IDs de Discord y las máscaras de permisos se devuelven como **cadenas decimales** para conservar su precisión en JavaScript. Los modelos siguen aceptando los enteros de snapshots y trabajos anteriores. El dashboard debe conservar los IDs como cadenas y usar `BigInt` si modifica máscaras. [Esquemas JSON](backend/app/schemas/structure.py)
- El WebSocket acepta `Authorization: Bearer <JWT>` o los subprotocolos `visionbot` y `bearer.<JWT>` para el navegador. Verifica el origen si está presente, vincula el trabajo al servidor y cierra la sesión al expirar el JWT. El último evento se guarda temporalmente en Redis, con una retención de 24 horas. [WebSocket](backend/app/api/routes/ws.py), [publicación del worker](backend/app/bot/client.py)

## Pendientes de la compuerta

1. Completar el rollback ante cambios estructurales. El trabajo actual reaplica los IDs del snapshot. Le falta recrear roles, categorías o canales borrados desde la captura y resolver los IDs nuevos y sus referencias. Tampoco retira los recursos creados después del snapshot.
2. Verificar el intercambio OAuth y un despliegue reversible en el servidor de pruebas de Discord, incluidos el respaldo previo y el progreso en el navegador. El frontend debe verificar el estado de OAuth al recibir la redirección.
3. Resolver los [pendientes del Hito 2](QA-HITO-2.md#pendientes-de-la-compuerta) para completar la recuperación de trabajos ante caídas. La autenticación HTTP y la entrega de progreso probadas aquí no eliminan la posibilidad de duplicar recursos entre la mutación en Discord y su registro en Redis.

## Repetir la validación

Desde `backend/`, configura las variables de [PostgreSQL y Redis de pruebas](QA-HITO-2.md#repetir-la-validación). La suite usa una clave JWT de prueba propia.

```powershell
uv run ruff check .
uv run ruff format --check .
uv run pytest
```
