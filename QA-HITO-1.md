# Evaluación de QA del Hito 1

**Fecha** · 8 de diciembre de 2026  
**Estado** · Validación local aprobada. Compuerta de calidad abierta.

Este informe documenta la evaluación del núcleo del bot y del motor de reconciliación del [Hito 1](PLANNER.md#hito-1-base-infraestructura-local-núcleo-del-bot-y-motor-dag).

## Verificaciones

| Verificación | Resultado |
| --- | --- |
| `pytest` | 25 pruebas aprobadas en Python 3.14 con `discord.py` 2.4.0 y 2.7.1. |
| `ruff check` y `ruff format --check` | Aprobados. |
| Arranque local del bot | `AutoShardedBot` cargó los cogs de estructura y administración. La prueba simuló la sincronización de comandos. |
| Conexión al servidor de pruebas de Discord | El bot completó el arranque y capturó un snapshot con 2 roles, 2 categorías y 3 canales. La captura se hizo mediante el código del bot, sin registrar comandos en Discord durante la prueba. |
| Reaplicación del snapshot en el servidor de pruebas | El reconciliador completó la ejecución con 0 solicitudes de escritura, 0 errores y 0 advertencias. |
| Configuración de Docker Compose | Se verificó la estructura del YAML, incluidos los puertos locales, los volúmenes y los controles de salud. El arranque de PostgreSQL y Redis queda pendiente porque Docker no estaba disponible en el entorno de QA. |

La suite cubre validación de esquemas, serialización de snapshots, orden de las seis fases, resolución de referencias temporales, protección de borrado, jerarquía y permisos de roles, manejo de errores de Discord y omisión selectiva de cambios por el controlador de frecuencia. [Pruebas del backend](backend/tests/)

## Hallazgos corregidos

- El nombre interno del grupo de administración impedía cargar el cog durante el arranque. [Cog de administración](backend/app/bot/cogs/admin.py)
- La creación de canales Stage enviaba un argumento incompatible con `discord.py`. Los permisos de roles recién creados también podían depender de que el Gateway ya hubiera actualizado la caché. [Reconciliador](backend/app/bot/core/reconciler.py)
- Una referencia de permisos sin resolver podía dejar que el bot aplicara un cambio omitiendo ese permiso. Ahora el cambio afectado falla y se omite la purga si las fases previas registraron errores. [Reconciliador](backend/app/bot/core/reconciler.py)
- `/apply_snapshot` ahora vuelve a consultar al miembro de Discord antes de reconciliar. El motor comprueba los permisos que el actor puede conceder y limita los movimientos de roles según la jerarquía del bot y del actor. [Cog de estructura](backend/app/bot/cogs/structure.py), [reconciliador](backend/app/bot/core/reconciler.py)
- Los puertos de PostgreSQL y Redis se publican en `127.0.0.1`. [Docker Compose](docker-compose.yml)

## Pendientes de la compuerta

1. Ejecutar `/snapshot` y `/apply_snapshot` desde Discord con un cambio controlado en el servidor de pruebas. Verificar el cambio y restaurar el estado inicial al terminar.
2. Corregir y verificar el reintento de planes con recursos nuevos. Reaplicar un snapshot con IDs reales ya pasó la prueba. Reenviar el plan original con `temp_id` puede duplicar recursos, porque los IDs asignados viven en el resultado de una sola ejecución. Para el diseño de persistencia del Hito 2, comprobar también el caso en el que el primer intento creó un recurso y falló antes de completar el trabajo.
3. Levantar PostgreSQL y Redis con Docker Compose y confirmar que ambos servicios alcanzan un estado saludable.

## Repetir las verificaciones locales

Desde `backend/`, con las dependencias de desarrollo instaladas.

```powershell
uv run ruff check .
uv run ruff format --check .
uv run pytest
```

La evaluación original ejecutó Ruff y pytest desde un entorno virtual temporal.
