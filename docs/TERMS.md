# Condiciones del Servicio de VisionBOT

**Última actualización:** 12 de diciembre de 2026

Al añadir **VisionBOT** a un servidor de Discord, utilizar sus comandos o iniciar sesión en su panel web (*Dashboard*), aceptas cumplir estas Condiciones del Servicio. Si no estás de acuerdo con alguno de estos términos, debes dejar de utilizar el bot y retirarlo de tu servidor.

---

## 1. Descripción del servicio

**VisionBOT** es una herramienta de gestión declarativa (*Infrastructure-as-Code*) y administración para servidores de Discord. Sus funcionalidades principales incluyen:

- Captura y versionado de estructuras de servidor (*snapshots*) de roles, categorías, canales y sobrescrituras de permisos.
- Despliegue y reconciliación automatizada de cambios estructurales y restauración (*rollback*) a estados anteriores.
- Módulos configurables de moderación automática y registro de auditoría (*logs*) activados de forma explícita por los administradores del servidor.
- Panel web autenticado mediante Discord OAuth2 con verificación de permisos en tiempo real (*Zero-Trust*).

## 2. Requisitos de uso y elegibilidad

- Debes cumplir los [Términos de Servicio de Discord](https://discord.com/terms) y las [Directivas de la Comunidad de Discord](https://discord.com/guidelines).
- Para gestionar un servidor desde el panel web o ejecutar comandos administrativos de VisionBOT, debes contar con los permisos correspondientes de Discord (`Administrator`, `Manage Guild` o `Moderate Members`, según la acción).
- Eres responsable de configurar correctamente la jerarquía de roles y los permisos otorgados a VisionBOT en tu servidor.

## 3. Uso aceptable

Te comprometes a **no** utilizar VisionBOT para:

- Infringir los Términos de Servicio, Directivas de la Comunidad o la Política de Desarrolladores de Discord.
- Realizar ataques de denegación de servicio, abuso de límites de tasa (*rate limits*), automatización maliciosa o destrucción no autorizada de servidores (*nuking* / *raiding*).
- Intentar eludir controles de acceso, validación de permisos o medidas de seguridad de la API, WebSockets o el panel web.
- Almacenar o distribuir contenido ilegal mediante nombres de canales, tópicos, roles o registros del servidor.

Nos reservamos el derecho de restringir o revocar el acceso de cualquier usuario o servidor que incumpla estas normas.

## 4. Cambios estructurales y respaldos (*Snapshots*)

VisionBOT genera respaldos automáticos previos al despliegue (*pre-deploy snapshots*) y aplica salvaguardas de jerarquía de roles y protección contra borrados accidentales. No obstante:

- Los cambios estructurales ejecutados por un administrador autorizado (como eliminar canales, modificar roles o alterar permisos) son responsabilidad exclusiva de dicho administrador y del propietario del servidor.
- Discord no permite restaurar el historial de mensajes de un canal una vez eliminado. VisionBOT únicamente reconstruye la estructura (roles, categorías, canales y permisos).

## 5. Disponibilidad y modificaciones del servicio

- VisionBOT se ofrece **"tal cual"** (*as is*) y **"según disponibilidad"** (*as available*), sin garantía de funcionamiento ininterrumpido o libre de errores.
- Podemos actualizar, modificar, suspender temporalmente o discontinuar funcionalidades del bot o del panel web por motivos técnicos, de seguridad o cambios en la API de Discord.

## 6. Limitación de responsabilidad

En la máxima medida permitida por la ley aplicable, los desarrolladores y operadores de VisionBOT no serán responsables por daños indirectos, incidentales, pérdida de datos, pérdida de mensajes o interrupciones de servidores de Discord derivadas del uso o imposibilidad de uso del servicio, ni por cambios realizados por usuarios autorizados de tu servidor.

## 7. Propiedad intelectual

El código fuente, diseño, marca y documentación de VisionBOT pertenecen a sus respectivos autores y titulares. VisionBOT no está afiliado, respaldado ni patrocinado por Discord Inc.

## 8. Modificaciones de estas condiciones

Podemos actualizar estas Condiciones del Servicio periódicamente. La fecha de «Última actualización» al inicio del documento indicará cuándo se realizó la última revisión. El uso continuado del servicio tras los cambios implica su aceptación.

## 9. Contacto

Si tienes preguntas sobre estas Condiciones del Servicio o deseas reportar un uso indebido, puedes escribirnos a:

- **Correo de contacto:** `soporte@visionbot.app` *(reemplaza por tu correo oficial de soporte)*
