import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileText, Layers, ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
  title: "Política de Privacidad | VisionBOT",
  description:
    "Política de Privacidad de VisionBOT: qué datos recopila, cómo se almacenan y cómo solicitar su eliminación.",
};

const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "soporte@visionbot.app";

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-surface-950 px-6 py-12 text-slate-200">
      <div className="mx-auto max-w-3xl">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 text-sm text-slate-400 transition hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver al inicio
          </Link>

          <Link
            href="/terms"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-surface-900 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:text-white"
          >
            <FileText className="h-3.5 w-3.5 text-brand-400" />
            Condiciones del Servicio
          </Link>
        </div>

        <article className="rounded-2xl border border-slate-800 bg-surface-900 p-8 shadow-2xl sm:p-10">
          <header className="mb-8 border-b border-slate-800 pb-6">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-emerald-400">
                  <Layers className="h-3.5 w-3.5" />
                  VisionBOT Legal
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Política de Privacidad
                </h1>
              </div>
            </div>
            <p className="text-xs text-slate-400">Última actualización: 12 de diciembre de 2026</p>
          </header>

          <div className="space-y-7 text-sm leading-relaxed text-slate-300">
            <p>
              Esta Política de Privacidad describe qué datos recopila, procesa y almacena{" "}
              <strong className="text-white">VisionBOT</strong>, cómo los utilizamos y qué derechos
              tienes sobre tu información al utilizar el bot de Discord y su panel web (
              <em>Dashboard</em>).
            </p>

            <section className="space-y-3">
              <h2 className="text-base font-semibold text-white">1. Datos que recopilamos</h2>
              <p>
                VisionBOT sigue el principio de minimización de datos y únicamente procesa la
                información estrictamente necesaria para operar sus funcionalidades:
              </p>

              <div className="space-y-2 rounded-xl border border-slate-800/80 bg-surface-950/60 p-4">
                <h3 className="text-sm font-semibold text-white">
                  A. Autenticación web (Discord OAuth2)
                </h3>
                <p className="text-xs text-slate-300">
                  Al iniciar sesión mediante Discord OAuth2 (ámbitos{" "}
                  <code className="rounded bg-surface-900 px-1.5 py-0.5 text-slate-200">
                    identify
                  </code>{" "}
                  y{" "}
                  <code className="rounded bg-surface-900 px-1.5 py-0.5 text-slate-200">
                    guilds
                  </code>
                  ), accedemos a tu ID de usuario de Discord, nombre de usuario, hash de avatar y la
                  lista de servidores donde tienes permisos administrativos para verificación en
                  tiempo real (<em>Zero-Trust</em>). El token de acceso de Discord permanece cifrado
                  en el servidor y nunca se expone al navegador del cliente.
                </p>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-800/80 bg-surface-950/60 p-4">
                <h3 className="text-sm font-semibold text-white">
                  B. Estructura y configuración del servidor (PostgreSQL)
                </h3>
                <ul className="list-disc space-y-1 pl-5 text-xs text-slate-300">
                  <li>
                    <strong>Metadatos del servidor:</strong> ID del servidor (
                    <code className="rounded bg-surface-900 px-1 py-0.5">guild_id</code>), nombre,
                    hash del icono y ajustes de módulos dinámicos.
                  </li>
                  <li>
                    <strong>Respaldos (Snapshots):</strong> definiciones de roles, categorías,
                    canales, posiciones y permisos, junto con etiqueta, fecha e ID del administrador
                    que lo generó. <strong>No almacenan mensajes ni listas de miembros.</strong>
                  </li>
                  <li>
                    <strong>Mapeo de recursos:</strong> relación entre IDs originales y recreados de
                    roles, categorías y canales para restauraciones seguras.
                  </li>
                </ul>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-800/80 bg-surface-950/60 p-4">
                <h3 className="text-sm font-semibold text-white">
                  C. Registros de auditoría y módulos opcionales
                </h3>
                <ul className="list-disc space-y-1 pl-5 text-xs text-slate-300">
                  <li>
                    <strong>Infraestructura:</strong> despliegues, restauraciones, estado y el ID
                    del administrador que inició la acción.
                  </li>
                  <li>
                    <strong>Moderación automática (opcional, desactivada por defecto):</strong> si
                    un administrador la activa, evalúa mensajes en memoria contra reglas
                    configuradas y registra únicamente los eventos de infracción o{" "}
                    <em>timeouts</em> aplicados.
                  </li>
                  <li>
                    <strong>Auditoría de eventos (opcional, desactivada por defecto):</strong> si un
                    administrador la habilita, puede registrar altas/bajas de miembros, cambios de
                    canales/roles y —únicamente si{" "}
                    <code className="rounded bg-surface-900 px-1 py-0.5">track_messages</code> está
                    activado— vistas previas recortadas (máximo 300 caracteres) de mensajes editados
                    o eliminados junto con el ID del autor y canal.
                  </li>
                </ul>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-800/80 bg-surface-950/60 p-4">
                <h3 className="text-sm font-semibold text-white">
                  D. Datos efímeros en caché y colas (Redis)
                </h3>
                <p className="text-xs text-slate-300">
                  Se utilizan de forma temporal para colas de despliegue, progreso en tiempo real
                  por WebSocket y contadores de protección contra límites de tasa (expiran
                  automáticamente a los 600 segundos).
                </p>
              </div>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-semibold text-white">2. Qué datos NO recopilamos</h2>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  No recopilamos contraseñas, correos electrónicos privados de Discord, direcciones
                  postales ni información de pago.
                </li>
                <li>
                  No vendemos, alquilamos ni compartimos datos con terceros con fines publicitarios
                  o comerciales.
                </li>
                <li>
                  No leemos ni almacenamos mensajes directos (DM) ni el historial general de
                  mensajes, salvo lo habilitado explícitamente por un administrador en los módulos
                  opcionales descritos.
                </li>
              </ul>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-semibold text-white">3. Uso de la información</h2>
              <p>
                Los datos se utilizan exclusivamente para autenticar administradores, verificar
                permisos y jerarquía de roles, guardar/desplegar/restaurar estructuras de servidor,
                ejecutar módulos de moderación o auditoría configurados y mantener la estabilidad y
                seguridad del servicio.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-semibold text-white">
                4. Retención y eliminación de datos
              </h2>
              <p>
                Conservamos los datos de configuración, snapshots y registros de auditoría mientras
                VisionBOT permanezca activo en el servidor o hasta que se solicite su eliminación.
                Puedes retirar el bot de tu servidor en cualquier momento y solicitar el borrado
                completo de los datos asociados a tu servidor (
                <code className="rounded bg-surface-950 px-1.5 py-0.5 text-xs">guild_id</code>) o a
                tu usuario (
                <code className="rounded bg-surface-950 px-1.5 py-0.5 text-xs">user_id</code>)
                escribiendo al correo de contacto indicado abajo. Las solicitudes verificadas se
                atenderán en un plazo máximo de 30 días.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-semibold text-white">5. Seguridad y terceros</h2>
              <p>
                Implementamos verificación de permisos en tiempo real contra la API de Discord,
                validación estricta de esquemas, cookies de sesión cifradas y aislamiento de
                secretos en el servidor. El tratamiento de datos dentro de la plataforma Discord se
                rige adicionalmente por la{" "}
                <a
                  href="https://discord.com/privacy"
                  target="_blank"
                  rel="noreferrer"
                  className="text-brand-400 underline hover:text-brand-300"
                >
                  Política de Privacidad de Discord
                </a>
                .
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-semibold text-white">6. Cambios a esta política</h2>
              <p>
                Podemos actualizar esta Política de Privacidad cuando cambien las funcionalidades
                del bot o los requisitos legales. La versión vigente estará siempre disponible en
                esta URL con la fecha de última actualización.
              </p>
            </section>

            <section className="space-y-2.5 border-t border-slate-800 pt-6">
              <h2 className="text-base font-semibold text-white">7. Contacto</h2>
              <p>
                Para consultas de privacidad o solicitudes de acceso y eliminación de datos,
                escríbenos a{" "}
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="font-medium text-brand-400 underline hover:text-brand-300"
                >
                  {CONTACT_EMAIL}
                </a>
                .
              </p>
            </section>
          </div>
        </article>
      </div>
    </main>
  );
}
