# Arranque local de VisionBOT en Windows

Para el primer arranque, instala el bot en **el servidor de pruebas** y verifica `/snapshot`. Con Docker Compose puedes arrancar solo el bot con PostgreSQL y Redis, o incluir la API y el dashboard. Empieza en la carpeta raíz de VisionBOT, donde está `docker-compose.yml`.

## 1. Prepara Docker

Instala y abre Docker Desktop. Espera a que arranque el motor y comprueba la conexión desde PowerShell. [Instalación de Docker Desktop en Windows](https://docs.docker.com/desktop/setup/install/windows-install/)

```powershell
docker info
docker compose version
```

## 2. Configura Discord

1. Abre el Developer Portal y selecciona la aplicación de VisionBOT. Si aún no existe, créala. En **Bot**, obtén el token vigente. [Discord Developer Portal](https://discord.com/developers/applications)
2. En **Bot → Privileged Gateway Intents**, activa **Server Members Intent** y **Message Content Intent**. VisionBOT solicita ambos al conectarse. [Intents privilegiados de Discord](https://docs.discord.com/developers/events/gateway#privileged-intents)
3. En **Installation**, habilita **Guild Install** y selecciona **Discord Provided Link**. En **Default Install Settings → Guild Install**, agrega los scopes `bot` y `applications.commands`. Abre el enlace, selecciona **Add to server** e instala el bot en tu servidor de pruebas. [Instalación de aplicaciones en Discord](https://docs.discord.com/developers/quick-start/getting-started#install-to-server)
4. Para la verificación inicial, permite que el bot vea los canales de prueba, envíe mensajes y adjunte archivos en el canal donde usarás los comandos. Para aplicar cambios de estructura, agrega **Manage Channels** y **Manage Roles**, y sitúa el rol del bot por encima de los roles que gestionará. Tu cuenta necesita **Manage Server** o **Administrator** para ejecutar `/snapshot` y `/apply_snapshot`. [Permisos y jerarquía de Discord](https://docs.discord.com/developers/topics/permissions#permission-hierarchy)

El bot recibe los comandos por Gateway. Mantén vacío **Interactions Endpoint URL** para esta aplicación.

## 3. Crea el archivo de configuración

```powershell
if (-not (Test-Path -LiteralPath .env)) {
    Copy-Item -LiteralPath .env.example -Destination .env
}
notepad .env
```

Para arrancar **solo el bot**, reemplaza `DISCORD_BOT_TOKEN` por el token vigente. Si quieres usar `/diagnostics` o `/cog`, puedes indicar los IDs de las cuentas autorizadas en `DISCORD_OWNER_IDS`, separados por comas. Conserva los parámetros locales de PostgreSQL y Redis para el primer arranque. [Plantilla de configuración](.env.example)

El archivo `.env` contiene credenciales. Guárdalo localmente e ignóralo en Git antes de hacer un commit. En un clon que todavía no lo ignore, puedes añadir la exclusión local con este comando desde la raíz.

```powershell
Add-Content -LiteralPath (git rev-parse --git-path info/exclude) -Value '/.env'
git check-ignore -- .env
```

## 4. Arranca solo el bot

```powershell
docker compose --profile app config --quiet
docker compose up -d --build bot
docker compose --profile app ps -a
docker compose --profile app logs -f bot
```

Al seleccionar `bot`, Compose arranca sus dependencias PostgreSQL y Redis y ejecuta el servicio `migrate`. La migración debe terminar con código `0`. En los logs del bot, busca el mensaje `VisionBOT ready as` y comprueba que indique al menos un servidor. Puedes salir de la vista de logs con `Ctrl+C`. [Servicios de VisionBOT](docker-compose.yml), [activación de servicios por nombre en Compose](https://docs.docker.com/compose/how-tos/profiles/#auto-starting-profiles-and-dependency-resolution)

### Comprueba el arranque

1. En un canal de pruebas, ejecuta `/snapshot` con tu cuenta administradora. Debe devolverte un archivo JSON y guardar un snapshot manual en PostgreSQL. El comando exporta la estructura del servidor.
2. Si configuraste `DISCORD_OWNER_IDS`, prueba `/diagnostics` para confirmar que el bot ve el servidor y cargó sus módulos.
3. Mantén las pruebas de `/apply_snapshot`, despliegue y rollback en el servidor de pruebas hasta completar las verificaciones de abajo. [Estado antes de operar en un servidor en uso](#estado-antes-de-operar-en-un-servidor-en-uso)

## 5. Opcional · Arranca el dashboard

En el portal de **la misma aplicación** de Discord, agrega `http://localhost:3000/api/auth/callback/discord` a **OAuth2 → Redirects**. Copia el **Application ID** y obtén el **Client Secret**. En `.env`, usa el mismo ID en `DISCORD_CLIENT_ID` y `AUTH_DISCORD_ID`, y el mismo Client Secret en `DISCORD_CLIENT_SECRET` y `AUTH_DISCORD_SECRET`. Conserva `DISCORD_REDIRECT_URI` igual a la URL registrada. [OAuth2 de Discord](https://docs.discord.com/developers/topics/oauth2#authorization-code-grant)

Genera dos secretos distintos de al menos 32 bytes y pega uno en `JWT_SECRET_KEY` y el otro en `AUTH_SECRET`. Si tienes Python, puedes usar este comando. Conserva `JWT_ALGORITHM=HS256` para esta configuración local.

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48)); print(secrets.token_urlsafe(48))"
```

Para las direcciones por defecto, abre el dashboard siempre como `http://localhost:3000`. Los valores de `AUTH_URL` y `CORS_ORIGINS` deben coincidir con ese origen. Si cambias el puerto de la API, actualiza también `NEXT_PUBLIC_API_URL` y `NEXT_PUBLIC_WS_URL` antes de reconstruir el frontend.

```powershell
docker compose --profile app up -d --build
docker compose --profile app ps -a
Invoke-RestMethod http://localhost:8000/health
Start-Process 'http://localhost:3000'
```

La API debe responder con `status: ok`. En el dashboard, inicia sesión con Discord, elige el servidor de pruebas y comprueba que se carguen su estructura y el historial de snapshots. [Comprobación de salud de la API](backend/app/main.py), [configuración del dashboard](frontend/src/lib/auth.ts)

## Alternativa · Ejecuta el bot con Python

Si ya tienes PostgreSQL y Redis accesibles, puedes ejecutar el bot directamente en PowerShell. Instala `uv`, configura en `.env` las conexiones a ambos servicios y confirma que las credenciales de PostgreSQL tengan acceso a la base de VisionBOT. [Instalación de uv](https://docs.astral.sh/uv/getting-started/installation/)

```powershell
Set-Location .\backend
uv venv --python 3.12 .venv
uv pip install --python .\.venv\Scripts\python.exe -r pyproject.toml
& .\.venv\Scripts\python.exe -m alembic upgrade head
if ($LASTEXITCODE -eq 0) {
    & .\.venv\Scripts\python.exe -m app.bot.client
}
```

Si usas servicios publicados por Compose con puertos distintos de los de ejemplo, ajusta `DATABASE_URL` y `REDIS_URL` en `.env`. Ejecuta una sola instancia del bot por token durante la prueba.

## Estado antes de operar en un servidor en uso

El primer arranque y la prueba con `/snapshot` requieren configurar Discord y el entorno. La tabla indica qué se verificó localmente y qué queda pendiente para un servidor en uso.

| Estado | Cambio | Cómo se comprueba |
| --- | --- | --- |
| Verificado en pruebas | **Identidad de recursos en rollback.** PostgreSQL conserva la relación entre el ID original y el recreado para cada servidor. [Pruebas del planificador](backend/tests/test_rollback.py) | Repetir el mismo rollback después de renombrar el canal restaurado debe reutilizar su ID. Un rol sin esa relación queda fuera de la reasignación por nombre. |
| Verificado en pruebas | **Protección al ejecutar la purga.** El worker consulta la configuración vigente de Discord antes de borrar cada canal y detiene la purga si falla la consulta. [Pruebas del reconciliador](backend/tests/test_reconciler.py) | Designar un canal como canal de sistema después de encolar su eliminación debe impedir el borrado. |
| Verificado en pruebas | **Recuperación tras un `503`.** El worker conserva la intención sin expiración y el mensaje pendiente hasta confirmar el ID. Un homónimo o una entrada de auditoría sin autoría verificable deja el trabajo pendiente. Un `403` definitivo limpia la intención y confirma el mensaje con resultado de error. El bot necesita **View Audit Log** para recuperar automáticamente una creación incierta. [Pruebas de recuperación](backend/tests/test_hito2_integration.py) | Se probó con dos consumidores, PostgreSQL y Redis reales y Discord simulado. Queda la verificación del flujo con Discord real. [Solución y criterios de aceptación](SOLUCION-503-RECUPERACION.md) |
| Pendiente | **Validación integral.** Construir las imágenes con Docker Compose y ejecutar el flujo en el servidor de pruebas con OAuth real. [Evaluación del Hito 4](QA-HITO-4.md#pendientes-de-la-compuerta) | Conectar el bot, iniciar sesión en el dashboard, aplicar un cambio reversible y comprobar el respaldo, el progreso y la auditoría. Después, restaurar el snapshot y verificar la estructura. |


## Diagnóstico rápido

| Síntoma | Qué comprobar |
| --- | --- |
| `docker info` falla | Docker Desktop está abierto y el motor ha terminado de iniciar. |
| `4014` o `PrivilegedIntentsRequired` | Activa **Server Members Intent** y **Message Content Intent** en la aplicación correspondiente al token. |
| `LoginFailure` o token inválido | Usa el token vigente de **Bot**. Después de cambiar `.env`, ejecuta de nuevo `docker compose up -d bot` para aplicar el cambio al contenedor. |
| `migrate` no termina con código `0` | Ejecuta `docker compose --profile app logs migrate postgres` y revisa que la base y las credenciales coincidan. Si el volumen ya existía, cambiar la contraseña en `.env` no cambia la contraseña guardada en PostgreSQL. |
| El bot aparece conectado pero `/snapshot` no aparece | Comprueba que la instalación sea en el servidor de pruebas, que incluya `applications.commands` y que el log muestre la sincronización de comandos. |
| `/snapshot` devuelve acceso denegado | Revisa que tu cuenta tenga **Manage Server** o **Administrator** en ese servidor. |
| OAuth falla o vuelve a la página de inicio de sesión | Compara el ID de la aplicación, el Client Secret y la URL de redirección registrada con los valores de `.env`. Revisa también los logs de `api` y `frontend`. |

Para detener solo el bot, usa `docker compose --profile app stop bot`. Para detener el conjunto local y conservar las bases y colas, usa `docker compose --profile app stop`.
