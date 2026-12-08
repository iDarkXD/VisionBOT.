# Evaluación de QA del Hito 2

**Fecha** · 8 de diciembre de 2026  
**Estado** · Validación local e integración aprobadas. Compuerta abierta por la recuperación incompleta de trabajos y la prueba pendiente en Discord.

## Resultados

| Verificación | Resultado |
| --- | --- |
| Suite de backend | 35 pruebas aprobadas en Python 3.14, incluidas 3 pruebas de integración. Se verificaron `discord.py` 2.4.0 y 2.7.1, SQLAlchemy 2.0.59 y 2.1.10, y el cliente de Redis 5.2.0 y 8.2.0. |
| Calidad | `ruff check` y `ruff format --check` aprobados. Pytest registró advertencias de obsolescencia emitidas por `discord.py` en Python 3.14. |
| PostgreSQL 16.16 | Alembic aplicó la migración, verificó el esquema contra los modelos y revirtió la migración en una base desechable. Se guardaron un snapshot manual y eventos de los módulos de moderación y logs. |
| Redis 7.4.11 | El worker recuperó un mensaje pendiente con la misma identidad de consumidor, publicó progreso por Pub/Sub y confirmó el mensaje tras guardar la auditoría. Un segundo envío con el mismo `job_id` y el checkpoint disponible reutilizó el canal. |
| Límite de cambios de nombre o tópico | Ocho reservas simultáneas para el mismo canal aceptaron dos intentos. Tras vencer la clave, el guard permitió otro intento. El tiempo de expiración de la prueba se acortó para verificar el comportamiento. |
| Discord | Se simularon las interacciones y las respuestas de la API para el Hito 2. La integración usó servicios PostgreSQL y Redis temporales, sin Docker Compose. |

Las instancias de prueba usaron distribuciones para Windows. [PostgreSQL embebido](https://www.npmjs.com/package/%40embedded-postgres/windows-x64), [Redis para Windows](https://github.com/redis-windows/redis-windows/releases)

## Hallazgos corregidos

- `/snapshot` ahora guarda el snapshot manual en PostgreSQL cuando el bot tiene una sesión configurada. Los comandos y cogs insertan el servidor de forma segura ante escrituras simultáneas y conservan la configuración existente. [Comando de snapshot](backend/app/bot/cogs/structure.py), [repositorio](backend/app/db/repository.py)
- El worker dejó de aceptar permisos de la caché tras un fallo al consultar al miembro en Discord. Reintenta errores transitorios de la API y deja pendientes los mensajes cuando falla el acceso a los checkpoints o el guardado de la auditoría. [Worker](backend/app/bot/client.py)
- El guard reserva cada intento de forma atómica antes de enviar el cambio a Discord. Mantiene el contador hasta 600 segundos después de la última reserva aceptada. La reserva también cuenta si la petición a Discord falla, para mantener el límite ante respuestas ambiguas. [Guard de Redis](backend/app/bot/core/rate_guard.py)
- Si un checkpoint apunta a un recurso que falta en la caché, el reconciliador informa un error y evita crearlo de nuevo. El cierre de conexiones intenta liberar PostgreSQL aunque falle el cierre de Redis. [Reconciliador](backend/app/bot/core/reconciler.py), [sesiones](backend/app/db/session.py)

## Pendientes de la compuerta

1. Resolver el caso en que Discord confirma una creación y el proceso falla antes de guardar su ID en Redis. El consumidor puede volver a recibir el trabajo sin ese checkpoint y duplicar el recurso. El checkpoint expira tras 24 horas y se identifica por `job_id`. Un plan reenviado con otro identificador tampoco reutiliza ese registro.
2. Definir la recuperación cuando cambia la identidad del consumidor. Actualmente se recuperan los pendientes del mismo consumidor. Si el error del primer mensaje persiste, puede retrasar los siguientes. Una interrupción entre el guardado de auditoría y la confirmación del mensaje también puede duplicar entradas de auditoría.
3. Completar el flujo mediante Discord en el servidor de pruebas y levantar PostgreSQL y Redis con el Compose del repositorio en un entorno con Docker. La prueba en Discord debe cubrir la activación de los cogs y un trabajo encolado que realice un cambio controlado y reversible.

## Repetir la validación

Desde `backend/`, configura `VISIONBOT_QA_POSTGRES_ADMIN_URL` con la URL `postgresql+asyncpg://` de una instancia de pruebas cuyo usuario pueda crear bases. La suite crea y elimina bases temporales con nombres únicos. Configura `VISIONBOT_QA_REDIS_URL` con la URL de Redis de pruebas. Las pruebas de integración se omiten si sus servicios no están configurados.

```powershell
uv run ruff check .
uv run ruff format --check .
uv run pytest
```
