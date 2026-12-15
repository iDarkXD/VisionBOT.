# Evitar un `XACK` prematuro tras un `503` de Discord

**Estado · Implementado y verificado en pruebas.** Se probó con PostgreSQL y Redis reales y Discord simulado. La prueba mantiene el mensaje pendiente tras un `503`, descarta un homónimo y entradas de auditoría sin autoría verificable, y confirma el trabajo cuando aparece el ID correcto. Un `403` definitivo termina con un resultado de error y limpia la intención. Redis procesa trabajos nuevos mientras otro espera su próximo intento. [Regresiones de integración](backend/tests/test_hito2_integration.py)

El `HTTPClient` de `discord.py` emite un solo `POST` de creación ante un `502` o un corte de conexión simulado. En ambos casos el reconciliador conserva la intención. [Regresión del cliente HTTP](backend/tests/test_reconciler.py)

## Fallo exacto

1. El worker registra en Redis la intención de crear un recurso, identificada por `job_id`, tipo y `temp_id`.
2. Discord crea el recurso, pero el worker recibe un `503` antes de conocer su ID. En ese punto, la creación pudo haberse aplicado.
3. El reconciliador registra un error y devuelve un resultado de fallo. La intención sigue en Redis. Como `process_reconcile_job()` termina normalmente, el consumidor ejecuta `XACK`.
4. El grupo de consumidores deja de tener ese mensaje pendiente. Otro consumidor ya no puede retomarlo por la vía normal, aunque falte relacionar el recurso creado con el trabajo.

El punto de corrección está en el manejo de errores de `_create_role()`, `_create_category()` y `_create_channel()`. El bucle ya sabe reintentar `CreationRecoveryPendingError` sin confirmar el mensaje. [Reconciliador](backend/app/bot/core/reconciler.py#L682), [consumidor y reintento](backend/app/bot/client.py#L574)

## Cambio propuesto

| Resultado de la llamada de creación | Acción del worker |
| --- | --- |
| Discord devuelve el recurso con su ID | Guardar la relación en PostgreSQL si es un rollback, escribir el checkpoint en Redis y limpiar la intención. |
| Discord devuelve un rechazo definitivo, como `400`, `403` o `404` | Limpiar la intención de esa creación y registrar el error de reconciliación. |
| La creación devuelve un `5xx` o se pierde la respuesta después de enviar la petición | Conservar la intención y lanzar `CreationRecoveryPendingError`. Dejar el mensaje pendiente y evitar otro `create_*` mientras el resultado siga siendo incierto. |

1. En las tres funciones de creación, limita el manejo de este caso a la llamada que muta Discord. Conserva la validación previa de categorías y permisos en su ruta actual. Un error local antes de enviar la solicitud tiene un resultado conocido.
2. Cuando ya existe una intención guardada y la respuesta de Discord es incierta, propaga `CreationRecoveryPendingError` con el `job_id`, tipo y `temp_id`. Para el `503`, encadena la excepción original con `raise ... from exc`. Al propagarla, el worker omite las fases restantes, el evento terminal y `XACK`. El bucle existente reintenta el mismo trabajo.
3. En el reintento, conserva el `job_id` original y primero usa el checkpoint de Redis, si ya está guardado. Si solo existe la intención, busca evidencia de la creación con el marcador del trabajo en el Audit Log. Al confirmar el ID, usa el `_checkpoint()` existente para guardar el linaje del rollback, registrar el ID en Redis y limpiar la intención. Después de que termine el trabajo, persiste la auditoría, publica el evento terminal y permite `XACK`. [Checkpoint actual](backend/app/bot/client.py#L426)
4. Mientras el resultado sea incierto, mantén la intención durante toda la vida del mensaje pendiente. Hoy la clave expira a las 24 horas. Ajusta la retención para que una intención sin resolver no desaparezca y convierta el próximo reintento en una creación nueva. Si la identidad sigue sin confirmarse, conserva el trabajo para revisión operativa. [Persistencia de la intención](backend/app/bot/client.py#L263)

### Cómo confirmar la identidad del recurso

Para el `503`, una entrada del Audit Log con el marcador exacto y el ID del bot como autor permite atribuir la creación al trabajo. Comprueba también el tipo de recurso y el ID devuelto. El historial puede tardar en aparecer. Si falta esa evidencia, una coincidencia única por nombre, tipo y categoría sirve para localizar un candidato. Otro actor pudo haber creado ese homónimo después del inventario inicial, así que el candidato por sí solo no autoriza a guardar su ID ni a aplicar cambios sobre él. [Recuperación por diferencia](backend/app/bot/core/reconciler.py#L213)

## Prueba de regresión

Extiende la [prueba del segundo consumidor](backend/tests/test_hito2_integration.py#L152) con este caso. El escenario debe simular un resultado incierto del POST, en lugar de simular un fallo de PostgreSQL al guardar un ID que Discord ya devolvió.

1. Con Redis y PostgreSQL de pruebas, encola un rollback que cree un canal. En el mock de `create_text_channel()`, comprueba que exista la intención, crea el canal simulado con ID `300` y entonces lanza un `discord.HTTPException` con estado `503`.
2. En el primer intento, comprueba que se propague `CreationRecoveryPendingError`, que el mensaje aparezca en `XPENDING`, que se conserve la intención y que todavía no exista checkpoint ni evento terminal.
3. Retoma el mismo mensaje con un segundo consumidor. Primero oculta la entrada de auditoría y devuelve únicamente un homónimo en el listado. Comprueba que siga pendiente, que el homónimo no quede registrado como el recurso del trabajo y que el método de creación siga teniendo una sola invocación.
4. Expón el registro de auditoría verificable para el ID `300`. Comprueba que el segundo consumidor guarde ese ID en el linaje y en el checkpoint, elimine la intención, publique el resultado final y confirme el mensaje. La creación debe seguir habiéndose llamado una sola vez.
5. Añade un control con `403` antes de que se cree el recurso. Debe limpiar la intención y terminar con el error correspondiente, sin mantener el mensaje en un bucle de recuperación.

Actualiza también la variante `live_diff` de la prueba existente para que un candidato encontrado solo por inventario quede pendiente hasta que se confirme su identidad.

Para ejecutar Alembic, configura `DATABASE_URL` con una base desechable. Para pytest, usa las variables de PostgreSQL y Redis documentadas en la [guía de QA](QA-HITO-2.md#repetir-la-validación).

```powershell
Set-Location .\backend
uv run alembic upgrade head
uv run ruff check .
uv run ruff format --check .
uv run pytest -q
```

El criterio de cierre es que el `503` preserve el mensaje pendiente hasta que se confirme el ID correcto, sin duplicar el recurso ni adoptar un homónimo.

Las pruebas simulan la excepción que recibe el reconciliador desde `discord.py`. Queda fuera de esa cobertura la repetición de solicitudes dentro del cliente HTTP de `discord.py` para otros estados como `500`, `502` o `504`.
