import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileText, Layers, Shield } from "lucide-react";

export const metadata: Metadata = {
  title: "Condiciones del Servicio | VisionBOT",
  description:
    "Condiciones del Servicio de VisionBOT para el bot de Discord y el panel web de gestión declarativa.",
};

const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "soporte@visionbot.app";

export default function TermsPage() {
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
            href="/privacy"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-surface-900 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:text-white"
          >
            <Shield className="h-3.5 w-3.5 text-emerald-400" />
            Política de Privacidad
          </Link>
        </div>

        <article className="rounded-2xl border border-slate-800 bg-surface-900 p-8 shadow-2xl sm:p-10">
          <header className="mb-8 border-b border-slate-800 pb-6">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500/20 text-brand-400">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-brand-400">
                  <Layers className="h-3.5 w-3.5" />
                  VisionBOT Legal
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Condiciones del Servicio
                </h1>
              </div>
            </div>
            <p className="text-xs text-slate-400">Última actualización: 12 de diciembre de 2026</p>
          </header>

          <div className="space-y-7 text-sm leading-relaxed text-slate-300">
            <p>
              Al añadir <strong className="text-white">VisionBOT</strong> a un servidor de Discord,
              utilizar sus comandos o iniciar sesión en su panel web (<em>Dashboard</em>), aceptas
              cumplir estas Condiciones del Servicio. Si no estás de acuerdo con alguno de estos
              términos, debes dejar de utilizar el bot y retirarlo de tu servidor.
            </p>

            <section className="space-y-2.5">
              <h2 className="text-base font-semibold text-white">1. Descripción del servicio</h2>
              <p>
                VisionBOT es una herramienta de gestión declarativa (
                <em>Infrastructure-as-Code</em>) y administración para servidores de Discord. Sus
                funcionalidades principales incluyen:
              </p>
              <ul className="list-disc space-y-1.5 pl-5 text-slate-300">
                <li>
                  Captura y versionado de estructuras de servidor (<em>snapshots</em>) de roles,
                  categorías, canales y sobrescrituras de permisos.
                </li>
                <li>
                  Despliegue y reconciliación automatizada de cambios estructurales y restauración (
                  <em>rollback</em>) a estados anteriores.
                </li>
                <li>
                  Módulos configurables de moderación automática y registro de auditoría (
                  <em>logs</em>) activados de forma explícita por los administradores del servidor.
                </li>
                <li>
                  Panel web autenticado mediante Discord OAuth2 con verificación de permisos en
                  tiempo real (<em>Zero-Trust</em>).
                </li>
              </ul>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-semibold text-white">
                2. Requisitos de uso y elegibilidad
              </h2>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  Debes cumplir los{" "}
                  <a
                    href="https://discord.com/terms"
                    target="_blank"
                    rel="noreferrer"
                    className="text-brand-400 underline hover:text-brand-300"
                  >
                    Términos de Servicio de Discord
                  </a>{" "}
                  y las{" "}
                  <a
                    href="https://discord.com/guidelines"
                    target="_blank"
                    rel="noreferrer"
                    className="text-brand-400 underline hover:text-brand-300"
                  >
                    Directivas de la Comunidad de Discord
                  </a>
                  .
                </li>
                <li>
                  Para gestionar un servidor desde el panel web o ejecutar comandos administrativos,
                  debes contar con los permisos correspondientes de Discord (
                  <code className="rounded bg-surface-950 px-1.5 py-0.5 text-xs text-slate-200">
                    Administrator
                  </code>
                  ,{" "}
                  <code className="rounded bg-surface-950 px-1.5 py-0.5 text-xs text-slate-200">
                    Manage Guild
                  </code>{" "}
                  o{" "}
                  <code className="rounded bg-surface-950 px-1.5 py-0.5 text-xs text-slate-200">
                    Moderate Members
                  </code>
                  , según la acción).
                </li>
                <li>
                  Eres responsable de configurar adecuadamente la jerarquía de roles y los permisos
                  otorgados a VisionBOT en tu servidor.
                </li>
              </ul>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-semibold text-white">3. Uso aceptable</h2>
              <p>Te comprometes a no utilizar VisionBOT para:</p>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  Infringir los Términos de Servicio, Directivas de la Comunidad o la Política de
                  Desarrolladores de Discord.
                </li>
                <li>
                  Realizar ataques de denegación de servicio, abuso de límites de tasa (
                  <em>rate limits</em>), automatización maliciosa o destrucción no autorizada de
                  servidores (<em>nuking</em> / <em>raiding</em>).
                </li>
                <li>
                  Intentar eludir controles de acceso, validación de permisos o medidas de seguridad
                  de la API, WebSockets o el panel web.
                </li>
                <li>
                  Almacenar o distribuir contenido ilegal mediante nombres de canales, tópicos,
                  roles o registros del servidor.
                </li>
              </ul>
              <p>
                Nos reservamos el derecho de restringir o revocar el acceso de cualquier usuario o
                servidor que incumpla estas normas.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-semibold text-white">
                4. Cambios estructurales y respaldos (Snapshots)
              </h2>
              <p>
                VisionBOT genera respaldos automáticos previos al despliegue y aplica salvaguardas
                de jerarquía de roles y protección contra borrados accidentales. No obstante:
              </p>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  Los cambios estructurales ejecutados por un administrador autorizado son
                  responsabilidad exclusiva de dicho administrador y del propietario del servidor.
                </li>
                <li>
                  Discord no permite restaurar el historial de mensajes de un canal una vez
                  eliminado. VisionBOT únicamente reconstruye la estructura (roles, categorías,
                  canales y permisos).
                </li>
              </ul>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-semibold text-white">
                5. Disponibilidad y modificaciones del servicio
              </h2>
              <p>
                VisionBOT se ofrece «tal cual» (<em>as is</em>) y «según disponibilidad» (
                <em>as available</em>), sin garantía de funcionamiento ininterrumpido o libre de
                errores. Podemos actualizar, modificar, suspender temporalmente o discontinuar
                funcionalidades del bot o del panel web por motivos técnicos, de seguridad o cambios
                en la API de Discord.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-semibold text-white">
                6. Limitación de responsabilidad
              </h2>
              <p>
                En la máxima medida permitida por la ley aplicable, los desarrolladores y operadores
                de VisionBOT no serán responsables por daños indirectos, incidentales, pérdida de
                datos, pérdida de mensajes o interrupciones de servidores de Discord derivadas del
                uso o imposibilidad de uso del servicio, ni por cambios realizados por usuarios
                autorizados de tu servidor.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-semibold text-white">7. Propiedad intelectual</h2>
              <p>
                El código fuente, diseño, marca y documentación de VisionBOT pertenecen a sus
                respectivos autores y titulares. VisionBOT no está afiliado, respaldado ni
                patrocinado por Discord Inc.
              </p>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-base font-semibold text-white">
                8. Modificaciones de estas condiciones
              </h2>
              <p>
                Podemos actualizar estas Condiciones del Servicio periódicamente. La fecha de
                «Última actualización» al inicio de esta página indicará cuándo se realizó la última
                revisión. El uso continuado del servicio tras los cambios implica su aceptación.
              </p>
            </section>

            <section className="space-y-2.5 border-t border-slate-800 pt-6">
              <h2 className="text-base font-semibold text-white">9. Contacto</h2>
              <p>
                Si tienes preguntas sobre estas Condiciones del Servicio o deseas reportar un uso
                indebido, escríbenos a{" "}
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
