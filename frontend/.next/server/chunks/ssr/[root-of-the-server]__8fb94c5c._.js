module.exports = [
"[project]/.next-internal/server/app/dashboard/[guildId]/page/actions.js [app-rsc] (server actions loader, ecmascript)", ((__turbopack_context__, module, exports) => {

}),
"[project]/src/app/layout.tsx [app-rsc] (ecmascript, Next.js Server Component)", ((__turbopack_context__) => {

__turbopack_context__.n(__turbopack_context__.i("[project]/src/app/layout.tsx [app-rsc] (ecmascript)"));
}),
"[externals]/crypto [external] (crypto, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("crypto", () => require("crypto"));

module.exports = mod;
}),
"[project]/src/lib/auth.ts [app-rsc] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "auth",
    ()=>auth,
    "getServerDiscordAccessToken",
    ()=>getServerDiscordAccessToken,
    "handlers",
    ()=>handlers,
    "signIn",
    ()=>signIn,
    "signOut",
    ()=>signOut
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2d$auth$2f$index$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__$3c$locals$3e$__ = __turbopack_context__.i("[project]/node_modules/next-auth/index.js [app-rsc] (ecmascript) <locals>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2d$auth$2f$providers$2f$discord$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__$3c$locals$3e$__ = __turbopack_context__.i("[project]/node_modules/next-auth/providers/discord.js [app-rsc] (ecmascript) <locals>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f40$auth$2f$core$2f$providers$2f$discord$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/@auth/core/providers/discord.js [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2d$auth$2f$jwt$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__$3c$locals$3e$__ = __turbopack_context__.i("[project]/node_modules/next-auth/jwt.js [app-rsc] (ecmascript) <locals>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f40$auth$2f$core$2f$jwt$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/@auth/core/jwt.js [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$headers$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/headers.js [app-rsc] (ecmascript)");
;
;
;
;
const INTERNAL_API_URL = process.env.INTERNAL_API_URL || ("TURBOPACK compile-time value", "http://127.0.0.1:18080") || "http://localhost:8000";
function authSecret() {
    const secret = process.env.AUTH_SECRET;
    if (!secret || secret.trim().length < 32 || secret.startsWith("replace_with_")) {
        throw new Error("Configure AUTH_SECRET with a strong, environment-specific key.");
    }
    return secret;
}
async function exchangeDiscordTokenForBackendJwt(discordAccessToken) {
    try {
        const response = await fetch(`${INTERNAL_API_URL}/auth/discord/session`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                discord_access_token: discordAccessToken
            }),
            cache: "no-store"
        });
        if (!response.ok) {
            return null;
        }
        const data = await response.json();
        return {
            token: data.access_token,
            expiresAt: Date.now() + Math.max(60, data.expires_in - 30) * 1000
        };
    } catch  {
        return null;
    }
}
const { handlers, auth, signIn, signOut } = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2d$auth$2f$index$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__$3c$locals$3e$__["default"])(()=>({
        secret: authSecret(),
        providers: [
            (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f40$auth$2f$core$2f$providers$2f$discord$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["default"])({
                clientId: process.env.AUTH_DISCORD_ID ?? process.env.DISCORD_CLIENT_ID ?? "",
                clientSecret: process.env.AUTH_DISCORD_SECRET ?? process.env.DISCORD_CLIENT_SECRET ?? "",
                checks: [
                    "pkce",
                    "state"
                ],
                authorization: {
                    params: {
                        scope: "identify guilds"
                    }
                }
            })
        ],
        pages: {
            signIn: "/login"
        },
        session: {
            strategy: "jwt"
        },
        callbacks: {
            async jwt ({ token, account, profile }) {
                if (account?.access_token) {
                    token.discordAccessToken = account.access_token;
                    if (profile && typeof profile === "object" && "id" in profile) {
                        token.discordUserId = String(profile.id);
                    }
                    token.backendToken = undefined;
                    token.backendTokenExpiresAt = undefined;
                }
                if (typeof token.discordAccessToken === "string" && (!token.backendTokenExpiresAt || Date.now() >= token.backendTokenExpiresAt)) {
                    const refreshed = await exchangeDiscordTokenForBackendJwt(token.discordAccessToken);
                    if (refreshed) {
                        token.backendToken = refreshed.token;
                        token.backendTokenExpiresAt = refreshed.expiresAt;
                    } else {
                        token.backendToken = undefined;
                        token.backendTokenExpiresAt = undefined;
                    }
                }
                return token;
            },
            async session ({ session, token }) {
                // Never expose discordAccessToken to client-side session; only pass short-lived VisionBOT JWT.
                session.backendToken = typeof token.backendToken === "string" ? token.backendToken : undefined;
                session.discordUserId = typeof token.discordUserId === "string" ? token.discordUserId : undefined;
                return session;
            }
        }
    }));
async function getServerDiscordAccessToken() {
    const cookieStore = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$headers$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["cookies"])();
    const cookieHeader = cookieStore.getAll().map((c)=>`${c.name}=${c.value}`).join("; ");
    const req = new Request("http://localhost", {
        headers: {
            cookie: cookieHeader
        }
    });
    const secureCookie = (process.env.AUTH_URL ?? process.env.NEXTAUTH_URL)?.startsWith("https://");
    const jwtPayload = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f40$auth$2f$core$2f$jwt$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["getToken"])({
        req,
        secret: authSecret(),
        secureCookie
    });
    return typeof jwtPayload?.discordAccessToken === "string" ? jwtPayload.discordAccessToken : null;
}
}),
"[project]/src/lib/api.ts [app-rsc] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "ApiClientError",
    ()=>ApiClientError,
    "buildWsProtocols",
    ()=>buildWsProtocols,
    "deployGuildTree",
    ()=>deployGuildTree,
    "fetchGuildSnapshots",
    ()=>fetchGuildSnapshots,
    "fetchGuildTree",
    ()=>fetchGuildTree,
    "fetchManageableGuilds",
    ()=>fetchManageableGuilds,
    "getWsBaseUrl",
    ()=>getWsBaseUrl,
    "rollbackGuildSnapshot",
    ()=>rollbackGuildSnapshot
]);
function getApiBaseUrl() {
    if ("TURBOPACK compile-time truthy", 1) {
        return process.env.INTERNAL_API_URL ?? ("TURBOPACK compile-time value", "http://127.0.0.1:18080") ?? "http://localhost:8000";
    }
    //TURBOPACK unreachable
    ;
}
function getWsBaseUrl() {
    const configured = ("TURBOPACK compile-time value", "ws://127.0.0.1:18080");
    if ("TURBOPACK compile-time truthy", 1) {
        return configured.replace(/\/$/, "");
    }
    //TURBOPACK unreachable
    ;
    const apiUrl = undefined;
}
function buildWsProtocols(backendToken) {
    return [
        "visionbot",
        `bearer.${backendToken}`
    ];
}
class ApiClientError extends Error {
    status;
    constructor(status, message){
        super(message);
        this.status = status;
    }
}
async function apiFetch(path, options) {
    const response = await fetch(`${getApiBaseUrl()}${path}`, {
        method: options.method ?? "GET",
        headers: {
            Authorization: `Bearer ${options.backendToken}`,
            ...options.body !== undefined ? {
                "Content-Type": "application/json"
            } : {},
            ...options.extraHeaders
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        cache: "no-store"
    });
    if (!response.ok) {
        let detail = `Request failed with status ${response.status}`;
        try {
            const parsed = await response.json();
            if (typeof parsed.detail === "string") {
                detail = parsed.detail;
            } else if (Array.isArray(parsed.detail)) {
                const messages = parsed.detail.slice(0, 3).flatMap((issue)=>{
                    if (!issue || typeof issue !== "object" || !("msg" in issue) || typeof issue.msg !== "string") return [];
                    const path = "loc" in issue && Array.isArray(issue.loc) ? issue.loc.join(".") : "";
                    return [
                        path ? `${path}: ${issue.msg}` : issue.msg
                    ];
                });
                if (messages.length) detail = messages.join("; ");
            }
        } catch  {
        // Keep default HTTP status message
        }
        throw new ApiClientError(response.status, detail);
    }
    return await response.json();
}
async function fetchManageableGuilds(backendToken, discordAccessToken) {
    return apiFetch("/auth/guilds", {
        backendToken,
        extraHeaders: {
            "X-Discord-Access-Token": discordAccessToken
        }
    });
}
async function fetchGuildTree(guildId, backendToken) {
    return apiFetch(`/guilds/${encodeURIComponent(guildId)}/tree`, {
        backendToken
    });
}
async function fetchGuildSnapshots(guildId, backendToken) {
    return apiFetch(`/guilds/${encodeURIComponent(guildId)}/snapshots`, {
        backendToken
    });
}
async function deployGuildTree(guildId, plan, backendToken, label) {
    return apiFetch(`/guilds/${encodeURIComponent(guildId)}/deploy`, {
        method: "POST",
        backendToken,
        body: {
            plan,
            ...label ? {
                label
            } : {}
        }
    });
}
async function rollbackGuildSnapshot(guildId, snapshotId, backendToken, label) {
    return apiFetch(`/guilds/${encodeURIComponent(guildId)}/rollback/${encodeURIComponent(snapshotId)}`, {
        method: "POST",
        backendToken,
        body: label ? {
            label
        } : {}
    });
}
}),
"[project]/src/components/GuildWorkspace.tsx [app-rsc] (client reference proxy) <module evaluation>", ((__turbopack_context__) => {
"use strict";

// This file is generated by next-core EcmascriptClientReferenceModule.
__turbopack_context__.s([
    "GuildWorkspace",
    ()=>GuildWorkspace
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$server$2d$dom$2d$turbopack$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/server/route-modules/app-page/vendored/rsc/react-server-dom-turbopack-server.js [app-rsc] (ecmascript)");
;
const GuildWorkspace = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$server$2d$dom$2d$turbopack$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["registerClientReference"])(function() {
    throw new Error("Attempted to call GuildWorkspace() from the server but GuildWorkspace is on the client. It's not possible to invoke a client function from the server, it can only be rendered as a Component or passed to props of a Client Component.");
}, "[project]/src/components/GuildWorkspace.tsx <module evaluation>", "GuildWorkspace");
}),
"[project]/src/components/GuildWorkspace.tsx [app-rsc] (client reference proxy)", ((__turbopack_context__) => {
"use strict";

// This file is generated by next-core EcmascriptClientReferenceModule.
__turbopack_context__.s([
    "GuildWorkspace",
    ()=>GuildWorkspace
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$server$2d$dom$2d$turbopack$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/server/route-modules/app-page/vendored/rsc/react-server-dom-turbopack-server.js [app-rsc] (ecmascript)");
;
const GuildWorkspace = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$server$2d$dom$2d$turbopack$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["registerClientReference"])(function() {
    throw new Error("Attempted to call GuildWorkspace() from the server but GuildWorkspace is on the client. It's not possible to invoke a client function from the server, it can only be rendered as a Component or passed to props of a Client Component.");
}, "[project]/src/components/GuildWorkspace.tsx", "GuildWorkspace");
}),
"[project]/src/components/GuildWorkspace.tsx [app-rsc] (ecmascript)", ((__turbopack_context__) => {
"use strict";

var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$components$2f$GuildWorkspace$2e$tsx__$5b$app$2d$rsc$5d$__$28$client__reference__proxy$29$__$3c$module__evaluation$3e$__ = __turbopack_context__.i("[project]/src/components/GuildWorkspace.tsx [app-rsc] (client reference proxy) <module evaluation>");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$components$2f$GuildWorkspace$2e$tsx__$5b$app$2d$rsc$5d$__$28$client__reference__proxy$29$__ = __turbopack_context__.i("[project]/src/components/GuildWorkspace.tsx [app-rsc] (client reference proxy)");
;
__turbopack_context__.n(__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$components$2f$GuildWorkspace$2e$tsx__$5b$app$2d$rsc$5d$__$28$client__reference__proxy$29$__);
}),
"[project]/src/app/dashboard/[guildId]/page.tsx [app-rsc] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "default",
    ()=>GuildDashboardPage
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/server/route-modules/app-page/vendored/rsc/react-jsx-dev-runtime.js [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$app$2d$dir$2f$link$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/client/app-dir/link.js [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$api$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__$3c$locals$3e$__ = __turbopack_context__.i("[project]/node_modules/next/dist/api/navigation.react-server.js [app-rsc] (ecmascript) <locals>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/client/components/navigation.react-server.js [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$arrow$2d$left$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__$3c$export__default__as__ArrowLeft$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/arrow-left.js [app-rsc] (ecmascript) <export default as ArrowLeft>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$triangle$2d$alert$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__$3c$export__default__as__AlertTriangle$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/triangle-alert.js [app-rsc] (ecmascript) <export default as AlertTriangle>");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$auth$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/auth.ts [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$api$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/api.ts [app-rsc] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$components$2f$GuildWorkspace$2e$tsx__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/components/GuildWorkspace.tsx [app-rsc] (ecmascript)");
;
;
;
;
;
;
;
const SNOWFLAKE_RE = /^\d{15,22}$/;
async function GuildDashboardPage({ params }) {
    const { guildId } = await params;
    const session = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$auth$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["auth"])();
    if (!session?.backendToken) {
        (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["redirect"])("/login");
    }
    if (!SNOWFLAKE_RE.test(guildId)) {
        (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$components$2f$navigation$2e$react$2d$server$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["redirect"])("/dashboard");
    }
    try {
        const [tree, snapshots] = await Promise.all([
            (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$api$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["fetchGuildTree"])(guildId, session.backendToken),
            (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$api$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["fetchGuildSnapshots"])(guildId, session.backendToken)
        ]);
        return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$components$2f$GuildWorkspace$2e$tsx__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["GuildWorkspace"], {
            initialTree: tree,
            initialSnapshots: snapshots,
            backendToken: session.backendToken
        }, void 0, false, {
            fileName: "[project]/src/app/dashboard/[guildId]/page.tsx",
            lineNumber: 33,
            columnNumber: 7
        }, this);
    } catch (err) {
        const message = err instanceof __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$api$2e$ts__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["ApiClientError"] ? err.message : "Unable to load guild structure. Ensure VisionBOT is invited to this server.";
        return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["jsxDEV"])("main", {
            className: "mx-auto max-w-2xl px-6 py-16",
            children: [
                /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$app$2d$dir$2f$link$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["default"], {
                    href: "/dashboard",
                    className: "mb-6 inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white",
                    children: [
                        /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$arrow$2d$left$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__$3c$export__default__as__ArrowLeft$3e$__["ArrowLeft"], {
                            className: "h-3.5 w-3.5"
                        }, void 0, false, {
                            fileName: "[project]/src/app/dashboard/[guildId]/page.tsx",
                            lineNumber: 51,
                            columnNumber: 11
                        }, this),
                        "Back to server selector"
                    ]
                }, void 0, true, {
                    fileName: "[project]/src/app/dashboard/[guildId]/page.tsx",
                    lineNumber: 47,
                    columnNumber: 9
                }, this),
                /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                    className: "rounded-xl border border-amber-500/40 bg-amber-950/20 p-6",
                    children: [
                        /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                            className: "flex items-center gap-2 text-amber-300",
                            children: [
                                /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$triangle$2d$alert$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__$3c$export__default__as__AlertTriangle$3e$__["AlertTriangle"], {
                                    className: "h-5 w-5"
                                }, void 0, false, {
                                    fileName: "[project]/src/app/dashboard/[guildId]/page.tsx",
                                    lineNumber: 56,
                                    columnNumber: 13
                                }, this),
                                /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["jsxDEV"])("h1", {
                                    className: "text-base font-semibold",
                                    children: [
                                        "Cannot open server ",
                                        guildId
                                    ]
                                }, void 0, true, {
                                    fileName: "[project]/src/app/dashboard/[guildId]/page.tsx",
                                    lineNumber: 57,
                                    columnNumber: 13
                                }, this)
                            ]
                        }, void 0, true, {
                            fileName: "[project]/src/app/dashboard/[guildId]/page.tsx",
                            lineNumber: 55,
                            columnNumber: 11
                        }, this),
                        /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$server$2f$route$2d$modules$2f$app$2d$page$2f$vendored$2f$rsc$2f$react$2d$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$rsc$5d$__$28$ecmascript$29$__["jsxDEV"])("p", {
                            className: "mt-2 text-sm text-slate-300",
                            children: message
                        }, void 0, false, {
                            fileName: "[project]/src/app/dashboard/[guildId]/page.tsx",
                            lineNumber: 59,
                            columnNumber: 11
                        }, this)
                    ]
                }, void 0, true, {
                    fileName: "[project]/src/app/dashboard/[guildId]/page.tsx",
                    lineNumber: 54,
                    columnNumber: 9
                }, this)
            ]
        }, void 0, true, {
            fileName: "[project]/src/app/dashboard/[guildId]/page.tsx",
            lineNumber: 46,
            columnNumber: 7
        }, this);
    }
}
}),
"[project]/src/app/dashboard/[guildId]/page.tsx [app-rsc] (ecmascript, Next.js Server Component)", ((__turbopack_context__) => {

__turbopack_context__.n(__turbopack_context__.i("[project]/src/app/dashboard/[guildId]/page.tsx [app-rsc] (ecmascript)"));
}),
"[externals]/next/dist/shared/lib/no-fallback-error.external.js [external] (next/dist/shared/lib/no-fallback-error.external.js, cjs)", ((__turbopack_context__, module, exports) => {

const mod = __turbopack_context__.x("next/dist/shared/lib/no-fallback-error.external.js", () => require("next/dist/shared/lib/no-fallback-error.external.js"));

module.exports = mod;
}),
];

//# sourceMappingURL=%5Broot-of-the-server%5D__8fb94c5c._.js.map