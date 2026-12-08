# Evaluación de QA del Hito 4

**Fecha** · 8 de diciembre de 2026  
**Estado** · Validación local del dashboard, del backend y del empaquetado estático. Compuerta abierta por el rollback estructural y la verificación integral en Discord.

## Resultados

| Verificación | Resultado |
| --- | --- |
| Frontend | Aprobaron el build de Next.js 15, TypeScript y ESLint. El servidor `standalone` respondió `200` en `/login` y al servir un archivo JavaScript. El bundle incluyó las URLs públicas de HTTP y WebSocket configuradas al compilar. |
| Dependencias | La instalación limpia con `npm ci` y la auditoría de producción terminaron con cero vulnerabilidades detectadas. Se conservó Next.js 15 con PostCSS 8.5.34. |
| Navegador | Cuatro pruebas en Edge cubren la redirección de autenticación, `state` y PKCE en la salida a Discord, la renovación del JWT, el editor, el arrastre de canales, la precisión de los IDs y permisos, la telemetría y la solicitud de rollback. Se utilizaron sesiones y respuestas de prueba. |
| Backend | 73 pruebas aprobadas con PostgreSQL y Redis de pruebas. Ruff aprobó lint y formato. |
| Contenedores | Docker Compose validó el perfil `app` y el orden de arranque. Ambos Dockerfiles usan varias etapas y un usuario sin privilegios para ejecución. El entorno de QA carecía de un daemon Docker, por lo que queda pendiente construir y ejecutar las imágenes. |

## Cambios de QA

- La consola espera una señal explícita de cierre del worker. El worker la publica tras guardar la auditoría. Las advertencias de una fase ya no disparan la recarga del árbol. El editor mantiene el borrador cuando un trabajo termina con errores y permite reconectar al flujo si se corta la conexión. [Consola](frontend/src/components/DeployConsole.tsx), [editor](frontend/src/components/GuildWorkspace.tsx), [worker](backend/app/bot/client.py)
- El selector de servidores usa el JWT renovado por Auth.js. El permiso de Discord queda en la sesión cifrada del servidor y el navegador recibe el JWT de VisionBOT que necesita para la API y el WebSocket. Se probaron la salida OAuth con `state` y PKCE y la representación del texto del snapshot sin interpretarlo como HTML. [Autenticación](frontend/src/lib/auth.ts), [pruebas de navegador](frontend/e2e/dashboard.spec.ts), [referencia de Auth.js](https://authjs.dev/reference/core/providers#checks)
- Se fijaron las dependencias de frontend en el lockfile, incluido PostCSS, para usar `npm ci` en el build de Docker. Se mantuvo Next.js 15. [Dependencias](frontend/package.json), [lockfile](frontend/package-lock.json)
- Compose ejecuta Alembic antes de iniciar la API y el bot. Las URLs públicas que utiliza el navegador entran al build de Next.js. El contenedor del frontend recibe únicamente la configuración de Auth.js y la dirección interna de la API que necesita. [Definición de Compose](docker-compose.yml)

## Pendientes de la compuerta

1. Completar la restauración estructural del [Hito 3](QA-HITO-3.md#pendientes-de-la-compuerta). El navegador encola el snapshot seleccionado. La API aún no reconstruye los recursos borrados desde la captura ni retira los que se añadieron después.
2. Construir y levantar el perfil `app` con Docker. En el servidor de pruebas, recorrer OAuth real, despliegue reversible, progreso, auditoría y restauración.
3. Completar la recuperación de trabajos descrita en el [Hito 2](QA-HITO-2.md#pendientes-de-la-compuerta), incluido el intervalo entre una mutación de Discord y su registro en Redis.

## Repetir la validación

Desde `frontend/` con Node.js 22. Si ya tienes un navegador Chromium instalado, puedes indicar su ejecutable mediante `VISIONBOT_QA_BROWSER`.

```powershell
npm ci
npm run lint
npm run typecheck
npm run build
npx playwright install chromium
npm test
npm audit --omit=dev
```

Desde la raíz, con las variables reales en `.env`, ejecuta `docker compose --profile app up --build` para comprobar las imágenes. Si cambian las URLs públicas del dashboard, vuelve a construir el frontend para actualizar el código que se ejecuta en el navegador.
