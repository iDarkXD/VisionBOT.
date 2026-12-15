# Política de Privacidad de VisionBOT

**Última actualización:** 12 de diciembre de 2026

Esta Política de Privacidad describe qué datos recopila, procesa y almacena **VisionBOT**, cómo los utilizamos y qué derechos tienes sobre tu información al utilizar el bot de Discord y su panel web (*Dashboard*).

---

## 1. Datos que recopilamos

VisionBOT sigue el principio de minimización de datos y únicamente procesa la información necesaria para operar sus funcionalidades:

### A. Autenticación web (Discord OAuth2)
Cuando inicias sesión en el panel web de VisionBOT mediante Discord OAuth2 (ámbitos `identify` y `guilds`), accedemos a:
- Tu **ID de usuario de Discord**, nombre de usuario y hash de avatar.
- La **lista de servidores** a los que perteneces y tus permisos administrativos en ellos, exclusivamente para verificar en tiempo real (*Zero-Trust*) si puedes gestionar un servidor.
- El token de acceso de Discord se mantiene cifrado únicamente del lado del servidor en la cookie de sesión y nunca se expone al navegador del cliente; para la comunicación con la API interna se emite un JWT temporal de corta duración.

### B. Datos de estructura y configuración del servidor (PostgreSQL)
Para los servidores donde se añade VisionBOT, almacenamos:
- **Metadatos del servidor:** ID del servidor (`guild_id`), nombre, hash del icono y configuración de módulos dinámicos (por ejemplo, ajustes de moderación y logs).
- **Respaldos de estructura (*Snapshots*):** definiciones de roles, categorías, canales, posiciones y sobrescrituras de permisos, junto con el tipo de snapshot, etiqueta, fecha de creación y el ID de usuario de Discord que lo generó. **Los snapshots no almacenan mensajes ni listas de miembros.**
- **Mapeo de identificadores de recursos:** relación entre IDs originales y recreados de roles, categorías y canales para habilitar restauraciones (*rollbacks*) seguras.

### C. Registros de auditoría (*Audit Logs*) y módulos opcionales
- **Operaciones de infraestructura:** despliegues, restauraciones (*rollbacks*), estado de ejecución y el ID del administrador que inició la acción.
- **Módulo de moderación (opcional, desactivado por defecto):** si un administrador lo habilita, el bot evalúa mensajes entrantes en memoria para detectar palabras bloqueadas, invitaciones o spam de menciones. Si ocurre una infracción o se ejecuta un *timeout*, se registra el ID del usuario implicado, el canal, la regla activada y la acción tomada.
- **Módulo de auditoría de eventos (opcional, desactivado por defecto):** si un administrador habilita explícitamente el registro de eventos del servidor (`logs`), pueden registrarse altas/bajas de miembros, creación/eliminación de canales o roles y —solo si `track_messages` está activado— fragmentos recortados (máximo 300 caracteres) de mensajes editados o eliminados junto con el ID de su autor y canal.

### D. Datos efímeros en caché y colas (Redis)
Utilizamos Redis de forma temporal para:
- Colas de trabajos de reconciliación y eventos de progreso en tiempo real por WebSocket.
- Contadores temporales de control de límites de tasa (*rate guard*) por canal (expiran automáticamente tras 600 segundos).

## 2. Qué datos NO recopilamos

- No recopilamos contraseñas, correos electrónicos privados de Discord, direcciones postales ni información de pago.
- No vendemos, alquilamos ni compartimos datos de usuarios o servidores con terceros con fines publicitarios o comerciales.
- No leemos ni almacenamos mensajes directos (DM) ni el historial general de mensajes de canales, salvo los casos explícitamente habilitados por un administrador en los módulos de moderación o auditoría descritos arriba.

## 3. Cómo utilizamos los datos

Utilizamos la información recopilada únicamente para:
1. Autenticar a los administradores y validar permisos y jerarquía de roles antes de aplicar cambios.
2. Guardar, visualizar, desplegar y restaurar la estructura de servidores de Discord.
3. Ejecutar reglas de moderación y registros de auditoría configurados por el servidor.
4. Garantizar la estabilidad, prevención de abusos y diagnóstico técnico del servicio.

## 4. Retención y eliminación de datos

- Los datos de configuración, snapshots y registros de auditoría se conservan mientras VisionBOT permanezca activo en el servidor o hasta que un propietario/administrador autorizado solicite su eliminación.
- Los datos temporales en Redis expiran automáticamente en pocos minutos o tras completarse el trabajo de despliegue.
- **Cómo solicitar la eliminación de datos:** puedes retirar a VisionBOT de tu servidor en cualquier momento y solicitar la eliminación completa de los registros asociados a tu servidor (`guild_id`) o a tu usuario (`user_id`) escribiendo al correo de contacto indicado abajo. Las solicitudes verificadas se atenderán en un plazo máximo de 30 días.

## 5. Seguridad

Aplicamos medidas técnicas de seguridad que incluyen verificación de permisos en tiempo real contra la API de Discord, validación estricta de esquemas, tokens de sesión firmados y cifrados, y aislamiento de secretos del lado del servidor.

## 6. Terceros y cumplimiento con Discord

VisionBOT interactúa con la API de **Discord Inc.** para prestar sus servicios. El tratamiento de datos dentro de la plataforma Discord se rige adicionalmente por la [Política de Privacidad de Discord](https://discord.com/privacy).

## 7. Cambios a esta política

Podemos actualizar esta Política de Privacidad cuando cambien las funcionalidades del bot o los requisitos legales. Publicaremos la versión vigente en esta misma URL indicando la fecha de última actualización.

## 8. Contacto

Para consultas de privacidad o solicitudes de acceso y eliminación de datos:

- **Correo de contacto:** `soporte@visionbot.app` *(reemplaza por tu correo oficial de soporte)*
