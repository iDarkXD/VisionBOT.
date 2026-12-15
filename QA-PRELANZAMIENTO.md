# Pruebas previas al lanzamiento de VisionBOT

Ejecuta estas pruebas con el Compose local y el servidor de pruebas de Discord antes de desplegar en Oracle Cloud. Usa un canal de texto vacío y desechable llamado `visionbot-qa-<fecha>` para las operaciones de escritura.

## Comprobaciones ejecutadas

| Comprobación | Resultado |
| --- | --- |
| PostgreSQL y Redis en Compose | Ambos saludables. El worker de Redis Streams arrancó. |
| Migración | `migrate` terminó con código `0`. La API ve `0002_resource_id_mappings (head)`. |
| API y dashboard | `/health` respondió `ok` y el dashboard devolvió HTTP `200`. |
| Conexión con Discord | El bot está conectado a un servidor. Discord devuelve los comandos `/snapshot` y `/apply_snapshot` como registrados. |
| Permisos de Discord | El miembro del bot tiene `View Audit Log`, `Manage Channels` y `Manage Roles` a nivel del servidor. Discord aceptó la lectura del Audit Log. |

## Casos por ejecutar en Discord

Antes de probar escrituras, confirma que el dashboard muestra el servidor de pruebas y anota el ID del canal desechable. Usa una cuenta con permiso para administrar el servidor. Guarda los IDs de snapshot y de trabajo con cada resultado.

| Caso | Pasos | Resultado esperado |
| --- | --- | --- |
| OAuth y snapshot | Inicia sesión en `http://localhost:3000`. En Discord ejecuta `/snapshot` tras crear el canal de QA. Abre el historial en el dashboard. | Discord adjunta un JSON que incluye el canal. El dashboard muestra el snapshot del mismo servidor. |
| Despliegue reversible | Cambia solo el tema del canal de QA desde el dashboard y despliega. | Aparece el respaldo previo, el progreso llega a éxito y el tema cambia en Discord. El canal mantiene su ID. |
| Rollback | Restaura el snapshot anterior al cambio. | El tema original vuelve en Discord y el trabajo termina con éxito. |
| Recreación y linaje | Con un snapshot que contiene el canal de QA, borra desde Discord solo ese canal vacío. Restaura el snapshot y anota el ID nuevo. Repite la restauración del mismo snapshot. | El primer rollback recrea el canal. El segundo reutiliza el ID nuevo y sigue habiendo un solo canal de QA. |
| Creación con respuesta perdida | En una instancia local instrumentada del worker, deja que el `POST` de recreación del canal llegue a Discord. Después del éxito de Discord, inyecta una pérdida de respuesta una sola vez y retrasa la lectura de la entrada correspondiente en el Audit Log. Mientras el trabajo espera, encola un segundo cambio reversible. Después habilita la lectura del Audit Log. | El primer trabajo sigue en `XPENDING` con su intención guardada. El segundo avanza. Al quedar visible la entrada, el primero recupera el ID creado por el bot, confirma el mensaje y sigue habiendo un solo canal. |

## Evidencia y cierre

Con los nombres por defecto de Compose, comprueba el estado de la cola y los logs del worker.

```powershell
docker compose exec -T redis redis-cli XPENDING visionbot:reconcile_jobs visionbot_workers
docker compose logs --tail 100 bot
```

Anota por caso el resultado, el ID del trabajo si aplica, el ID del canal antes y después y el estado final de la cola. Elimina solo el canal desechable una vez guardada la evidencia y tras comprobar que sus trabajos terminaron. Usa el mismo ciclo de snapshot, cambio y rollback tras desplegar en Oracle Cloud, todavía contra el servidor de pruebas.

[Guía de arranque](ARRANQUE.md) · [Recuperación de creaciones inciertas](SOLUCION-503-RECUPERACION.md)
