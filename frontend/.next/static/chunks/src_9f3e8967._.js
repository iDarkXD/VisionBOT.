(globalThis.TURBOPACK || (globalThis.TURBOPACK = [])).push([typeof document === "object" ? document.currentScript : undefined,
"[project]/src/lib/api.ts [app-client] (ecmascript)", ((__turbopack_context__) => {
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
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$build$2f$polyfills$2f$process$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = /*#__PURE__*/ __turbopack_context__.i("[project]/node_modules/next/dist/build/polyfills/process.js [app-client] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f40$swc$2f$helpers$2f$esm$2f$_define_property$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/@swc/helpers/esm/_define_property.js [app-client] (ecmascript)");
;
function getApiBaseUrl() {
    if ("TURBOPACK compile-time falsy", 0) //TURBOPACK unreachable
    {
        var _process_env_INTERNAL_API_URL, _ref;
    }
    var _process_env_NEXT_PUBLIC_API_URL;
    return (_process_env_NEXT_PUBLIC_API_URL = ("TURBOPACK compile-time value", "http://127.0.0.1:18080")) !== null && _process_env_NEXT_PUBLIC_API_URL !== void 0 ? _process_env_NEXT_PUBLIC_API_URL : "http://localhost:8000";
}
function getWsBaseUrl() {
    const configured = ("TURBOPACK compile-time value", "ws://127.0.0.1:18080");
    if ("TURBOPACK compile-time truthy", 1) {
        return configured.replace(/\/$/, "");
    }
    //TURBOPACK unreachable
    ;
    var _process_env_NEXT_PUBLIC_API_URL;
    const apiUrl = undefined;
}
function buildWsProtocols(backendToken) {
    return [
        "visionbot",
        "bearer.".concat(backendToken)
    ];
}
class ApiClientError extends Error {
    constructor(status, message){
        super(message), (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f40$swc$2f$helpers$2f$esm$2f$_define_property$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["_"])(this, "status", void 0);
        this.status = status;
    }
}
async function apiFetch(path, options) {
    var _options_method;
    const response = await fetch("".concat(getApiBaseUrl()).concat(path), {
        method: (_options_method = options.method) !== null && _options_method !== void 0 ? _options_method : "GET",
        headers: {
            Authorization: "Bearer ".concat(options.backendToken),
            ...options.body !== undefined ? {
                "Content-Type": "application/json"
            } : {},
            ...options.extraHeaders
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        cache: "no-store"
    });
    if (!response.ok) {
        let detail = "Request failed with status ".concat(response.status);
        try {
            const parsed = await response.json();
            if (typeof parsed.detail === "string") {
                detail = parsed.detail;
            } else if (Array.isArray(parsed.detail)) {
                const messages = parsed.detail.slice(0, 3).flatMap((issue)=>{
                    if (!issue || typeof issue !== "object" || !("msg" in issue) || typeof issue.msg !== "string") return [];
                    const path = "loc" in issue && Array.isArray(issue.loc) ? issue.loc.join(".") : "";
                    return [
                        path ? "".concat(path, ": ").concat(issue.msg) : issue.msg
                    ];
                });
                if (messages.length) detail = messages.join("; ");
            }
        } catch (e) {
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
    return apiFetch("/guilds/".concat(encodeURIComponent(guildId), "/tree"), {
        backendToken
    });
}
async function fetchGuildSnapshots(guildId, backendToken) {
    return apiFetch("/guilds/".concat(encodeURIComponent(guildId), "/snapshots"), {
        backendToken
    });
}
async function deployGuildTree(guildId, plan, backendToken, label) {
    return apiFetch("/guilds/".concat(encodeURIComponent(guildId), "/deploy"), {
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
    return apiFetch("/guilds/".concat(encodeURIComponent(guildId), "/rollback/").concat(encodeURIComponent(snapshotId)), {
        method: "POST",
        backendToken,
        body: label ? {
            label
        } : {}
    });
}
if (typeof globalThis.$RefreshHelpers$ === 'object' && globalThis.$RefreshHelpers !== null) {
    __turbopack_context__.k.registerExports(__turbopack_context__.m, globalThis.$RefreshHelpers$);
}
}),
"[project]/src/lib/permissions.ts [app-client] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "PERMISSION_FLAGS",
    ()=>PERMISSION_FLAGS,
    "colorIntToHex",
    ()=>colorIntToHex,
    "getOverwriteState",
    ()=>getOverwriteState,
    "hasBit",
    ()=>hasBit,
    "hexToColorInt",
    ()=>hexToColorInt,
    "parseBitmask",
    ()=>parseBitmask,
    "setOverwriteState",
    ()=>setOverwriteState,
    "toggleBit",
    ()=>toggleBit
]);
const PERMISSION_FLAGS = [
    {
        key: "VIEW_CHANNEL",
        label: "View Channels",
        bit: 1n << 10n,
        description: "Allows viewing channels and reading text channels."
    },
    {
        key: "SEND_MESSAGES",
        label: "Send Messages",
        bit: 1n << 11n,
        description: "Allows sending messages in text channels."
    },
    {
        key: "MANAGE_MESSAGES",
        label: "Manage Messages",
        bit: 1n << 13n,
        description: "Allows deleting and pinning messages from others."
    },
    {
        key: "EMBED_LINKS",
        label: "Embed Links",
        bit: 1n << 14n,
        description: "Allows links to show embedded content."
    },
    {
        key: "ATTACH_FILES",
        label: "Attach Files",
        bit: 1n << 15n,
        description: "Allows uploading images and files."
    },
    {
        key: "READ_MESSAGE_HISTORY",
        label: "Read History",
        bit: 1n << 16n,
        description: "Allows reading previous messages."
    },
    {
        key: "CONNECT",
        label: "Connect (Voice)",
        bit: 1n << 20n,
        description: "Allows connecting to voice channels."
    },
    {
        key: "SPEAK",
        label: "Speak (Voice)",
        bit: 1n << 21n,
        description: "Allows speaking in voice channels."
    },
    {
        key: "MANAGE_CHANNELS",
        label: "Manage Channels",
        bit: 1n << 4n,
        description: "Allows creating, editing, and deleting channels."
    },
    {
        key: "MANAGE_ROLES",
        label: "Manage Roles",
        bit: 1n << 28n,
        description: "Allows managing roles below the actor's top role."
    },
    {
        key: "MODERATE_MEMBERS",
        label: "Timeout Members",
        bit: 1n << 40n,
        description: "Allows timing out members in the server."
    },
    {
        key: "ADMINISTRATOR",
        label: "Administrator",
        bit: 1n << 3n,
        description: "Full administrative access across all channels."
    }
];
function parseBitmask(raw) {
    if (raw === null || raw === undefined || raw === "") {
        return 0n;
    }
    try {
        return BigInt(raw);
    } catch (e) {
        return 0n;
    }
}
function hasBit(mask, bit) {
    return (parseBitmask(mask) & bit) === bit;
}
function toggleBit(mask, bit) {
    const current = parseBitmask(mask);
    const next = (current & bit) === bit ? current & ~bit : current | bit;
    return next.toString();
}
function getOverwriteState(allow, deny, bit) {
    if (hasBit(allow, bit)) return "allow";
    if (hasBit(deny, bit)) return "deny";
    return "inherit";
}
function setOverwriteState(allow, deny, bit, nextState) {
    let allowVal = parseBitmask(allow) & ~bit;
    let denyVal = parseBitmask(deny) & ~bit;
    if (nextState === "allow") {
        allowVal |= bit;
    } else if (nextState === "deny") {
        denyVal |= bit;
    }
    return {
        allow: allowVal.toString(),
        deny: denyVal.toString()
    };
}
function colorIntToHex(color) {
    const clamped = Math.max(0, Math.min(0xffffff, Math.trunc(color)));
    return "#".concat(clamped.toString(16).padStart(6, "0"));
}
function hexToColorInt(hex) {
    const cleaned = hex.replace(/^#/, "").trim();
    if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) {
        return 0;
    }
    return Number.parseInt(cleaned, 16);
}
if (typeof globalThis.$RefreshHelpers$ === 'object' && globalThis.$RefreshHelpers !== null) {
    __turbopack_context__.k.registerExports(__turbopack_context__.m, globalThis.$RefreshHelpers$);
}
}),
"[project]/src/components/DeployConsole.tsx [app-client] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "DeployConsole",
    ()=>DeployConsole
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/compiled/react/jsx-dev-runtime.js [app-client] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/compiled/react/index.js [app-client] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$radio$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Radio$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/radio.js [app-client] (ecmascript) <export default as Radio>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$circle$2d$check$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__CheckCircle2$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/circle-check.js [app-client] (ecmascript) <export default as CheckCircle2>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$triangle$2d$alert$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__AlertTriangle$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/triangle-alert.js [app-client] (ecmascript) <export default as AlertTriangle>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$circle$2d$x$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__XCircle$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/circle-x.js [app-client] (ecmascript) <export default as XCircle>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$loader$2d$circle$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Loader2$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/loader-circle.js [app-client] (ecmascript) <export default as Loader2>");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$api$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/api.ts [app-client] (ecmascript)");
;
var _s = __turbopack_context__.k.signature();
"use client";
;
;
;
function DeployConsole(param) {
    let { guildId, jobId, wsPath, backendToken, onJobComplete } = param;
    _s();
    const [events, setEvents] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])([]);
    const [status, setStatus] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])("idle");
    const [errorMessage, setErrorMessage] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])(null);
    const [retry, setRetry] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])(0);
    const [finished, setFinished] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])(false);
    (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useEffect"])({
        "DeployConsole.useEffect": ()=>{
            if (!jobId || !wsPath) {
                setStatus("idle");
                return;
            }
            setEvents([]);
            setFinished(false);
            setErrorMessage(null);
            setStatus("connecting");
            const expectedPath = "/ws/guilds/".concat(encodeURIComponent(guildId), "/jobs/").concat(encodeURIComponent(jobId));
            if (wsPath !== expectedPath) {
                setStatus("error");
                setErrorMessage("The job returned an invalid progress stream.");
                return;
            }
            let socket;
            try {
                socket = new WebSocket("".concat((0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$api$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["getWsBaseUrl"])()).concat(expectedPath), (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$api$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["buildWsProtocols"])(backendToken));
            } catch (e) {
                setStatus("error");
                setErrorMessage("Could not open the progress stream.");
                return;
            }
            let completed = false;
            socket.onopen = ({
                "DeployConsole.useEffect": ()=>{
                    setStatus("connected");
                }
            })["DeployConsole.useEffect"];
            socket.onmessage = ({
                "DeployConsole.useEffect": (messageEvent)=>{
                    try {
                        const parsed = JSON.parse(String(messageEvent.data));
                        if ((parsed === null || parsed === void 0 ? void 0 : parsed.job_id) !== jobId || parsed.guild_id !== guildId || typeof parsed.message !== "string") return;
                        setEvents({
                            "DeployConsole.useEffect": (prev)=>[
                                    ...prev.slice(-199),
                                    parsed
                                ]
                        }["DeployConsole.useEffect"]);
                        if (parsed.terminal === true && !completed) {
                            completed = true;
                            setFinished(true);
                            socket.close(1000, "Job completed");
                            onJobComplete === null || onJobComplete === void 0 ? void 0 : onJobComplete(parsed);
                        }
                    } catch (e) {
                    // Ignore malformed frames
                    }
                }
            })["DeployConsole.useEffect"];
            socket.onerror = ({
                "DeployConsole.useEffect": ()=>{
                    setStatus("error");
                    setErrorMessage("WebSocket stream encountered a connection error.");
                }
            })["DeployConsole.useEffect"];
            socket.onclose = ({
                "DeployConsole.useEffect": (closeEvent)=>{
                    setStatus("closed");
                    if (closeEvent.code === 4401 || closeEvent.code === 4403) {
                        setErrorMessage("Stream rejected (".concat(closeEvent.code, "): ").concat(closeEvent.reason || "Denied"));
                    }
                }
            })["DeployConsole.useEffect"];
            return ({
                "DeployConsole.useEffect": ()=>{
                    socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
                    if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
                        socket.close(1000, "Component unmounted");
                    }
                }
            })["DeployConsole.useEffect"];
        }
    }["DeployConsole.useEffect"], [
        guildId,
        jobId,
        wsPath,
        backendToken,
        onJobComplete,
        retry
    ]);
    return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("section", {
        className: "flex flex-col rounded-xl border border-slate-800 bg-surface-900",
        children: [
            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                className: "flex items-center justify-between border-b border-slate-800 px-4 py-3",
                children: [
                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                        className: "flex items-center gap-2",
                        children: [
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$radio$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Radio$3e$__["Radio"], {
                                className: "h-4 w-4 ".concat(status === "connected" ? "animate-pulse text-emerald-400" : status === "connecting" ? "text-amber-400" : "text-slate-500")
                            }, void 0, false, {
                                fileName: "[project]/src/components/DeployConsole.tsx",
                                lineNumber: 106,
                                columnNumber: 11
                            }, this),
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("h3", {
                                className: "text-xs font-semibold uppercase tracking-wider text-slate-200",
                                children: "Live DAG Telemetry"
                            }, void 0, false, {
                                fileName: "[project]/src/components/DeployConsole.tsx",
                                lineNumber: 115,
                                columnNumber: 11
                            }, this)
                        ]
                    }, void 0, true, {
                        fileName: "[project]/src/components/DeployConsole.tsx",
                        lineNumber: 105,
                        columnNumber: 9
                    }, this),
                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                        className: "font-mono text-[11px] text-slate-400",
                        children: jobId ? "job:".concat(jobId.slice(0, 12)) : "idle"
                    }, void 0, false, {
                        fileName: "[project]/src/components/DeployConsole.tsx",
                        lineNumber: 119,
                        columnNumber: 9
                    }, this)
                ]
            }, void 0, true, {
                fileName: "[project]/src/components/DeployConsole.tsx",
                lineNumber: 104,
                columnNumber: 7
            }, this),
            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                className: "max-h-72 min-h-[160px] space-y-1.5 overflow-y-auto p-3 font-mono text-xs",
                children: [
                    status === "idle" && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("p", {
                        className: "py-8 text-center text-slate-500",
                        children: "Deploy a change or trigger a rollback to stream real-time 6-phase DAG logs."
                    }, void 0, false, {
                        fileName: "[project]/src/components/DeployConsole.tsx",
                        lineNumber: 126,
                        columnNumber: 11
                    }, this),
                    status === "connecting" && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                        className: "flex items-center gap-2 text-amber-300",
                        children: [
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$loader$2d$circle$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Loader2$3e$__["Loader2"], {
                                className: "h-3.5 w-3.5 animate-spin"
                            }, void 0, false, {
                                fileName: "[project]/src/components/DeployConsole.tsx",
                                lineNumber: 133,
                                columnNumber: 13
                            }, this),
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                children: "Connecting to Redis Pub/Sub stream..."
                            }, void 0, false, {
                                fileName: "[project]/src/components/DeployConsole.tsx",
                                lineNumber: 134,
                                columnNumber: 13
                            }, this)
                        ]
                    }, void 0, true, {
                        fileName: "[project]/src/components/DeployConsole.tsx",
                        lineNumber: 132,
                        columnNumber: 11
                    }, this),
                    errorMessage && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                        className: "rounded border border-rose-500/40 bg-rose-950/30 p-2 text-rose-200",
                        children: errorMessage
                    }, void 0, false, {
                        fileName: "[project]/src/components/DeployConsole.tsx",
                        lineNumber: 139,
                        columnNumber: 11
                    }, this),
                    !finished && jobId && (status === "closed" || status === "error") && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("button", {
                        type: "button",
                        className: "rounded border border-slate-700 px-2 py-1 text-slate-200",
                        onClick: ()=>setRetry((value)=>value + 1),
                        children: "Reconnect"
                    }, void 0, false, {
                        fileName: "[project]/src/components/DeployConsole.tsx",
                        lineNumber: 144,
                        columnNumber: 11
                    }, this),
                    events.map((ev, index)=>/*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                            className: "flex items-start gap-2 rounded bg-surface-950/70 px-2.5 py-1.5",
                            children: [
                                /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                    className: "shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300",
                                    children: [
                                        "P",
                                        ev.phase
                                    ]
                                }, void 0, true, {
                                    fileName: "[project]/src/components/DeployConsole.tsx",
                                    lineNumber: 158,
                                    columnNumber: 13
                                }, this),
                                ev.level === "success" && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$circle$2d$check$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__CheckCircle2$3e$__["CheckCircle2"], {
                                    className: "mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400"
                                }, void 0, false, {
                                    fileName: "[project]/src/components/DeployConsole.tsx",
                                    lineNumber: 162,
                                    columnNumber: 15
                                }, this),
                                ev.level === "warning" && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$triangle$2d$alert$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__AlertTriangle$3e$__["AlertTriangle"], {
                                    className: "mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400"
                                }, void 0, false, {
                                    fileName: "[project]/src/components/DeployConsole.tsx",
                                    lineNumber: 165,
                                    columnNumber: 15
                                }, this),
                                ev.level === "error" && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$circle$2d$x$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__XCircle$3e$__["XCircle"], {
                                    className: "mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400"
                                }, void 0, false, {
                                    fileName: "[project]/src/components/DeployConsole.tsx",
                                    lineNumber: 168,
                                    columnNumber: 15
                                }, this),
                                /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                    className: ev.level === "error" ? "text-rose-300" : ev.level === "warning" ? "text-amber-200" : ev.level === "success" ? "text-emerald-300" : "text-slate-300",
                                    children: ev.message
                                }, void 0, false, {
                                    fileName: "[project]/src/components/DeployConsole.tsx",
                                    lineNumber: 170,
                                    columnNumber: 13
                                }, this)
                            ]
                        }, "".concat(ev.timestamp, "-").concat(index), true, {
                            fileName: "[project]/src/components/DeployConsole.tsx",
                            lineNumber: 154,
                            columnNumber: 11
                        }, this))
                ]
            }, void 0, true, {
                fileName: "[project]/src/components/DeployConsole.tsx",
                lineNumber: 124,
                columnNumber: 7
            }, this)
        ]
    }, void 0, true, {
        fileName: "[project]/src/components/DeployConsole.tsx",
        lineNumber: 103,
        columnNumber: 5
    }, this);
}
_s(DeployConsole, "PIJIYy5bPM3JfEQKoy/z0R8t+Pc=");
_c = DeployConsole;
var _c;
__turbopack_context__.k.register(_c, "DeployConsole");
if (typeof globalThis.$RefreshHelpers$ === 'object' && globalThis.$RefreshHelpers !== null) {
    __turbopack_context__.k.registerExports(__turbopack_context__.m, globalThis.$RefreshHelpers$);
}
}),
"[project]/src/components/OverwriteEditor.tsx [app-client] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "OverwriteEditor",
    ()=>OverwriteEditor
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/compiled/react/jsx-dev-runtime.js [app-client] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/compiled/react/index.js [app-client] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$shield$2d$alert$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__ShieldAlert$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/shield-alert.js [app-client] (ecmascript) <export default as ShieldAlert>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$plus$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Plus$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/plus.js [app-client] (ecmascript) <export default as Plus>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$trash$2d$2$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Trash2$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/trash-2.js [app-client] (ecmascript) <export default as Trash2>");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$permissions$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/permissions.ts [app-client] (ecmascript)");
;
var _s = __turbopack_context__.k.signature();
"use client";
;
;
;
function overwriteKey(ow) {
    var _ow_target_id, _ref;
    return "".concat(ow.target_type, ":").concat((_ref = (_ow_target_id = ow.target_id) !== null && _ow_target_id !== void 0 ? _ow_target_id : ow.target_temp_id) !== null && _ref !== void 0 ? _ref : "");
}
function OverwriteEditor(param) {
    let { overwrites, roles, onChange } = param;
    _s();
    const [selectedRoleKey, setSelectedRoleKey] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])("");
    const activeRoles = roles.filter((r)=>!r.delete);
    const existingKeys = new Set(overwrites.map(overwriteKey));
    const availableRoles = activeRoles.filter((role)=>{
        var _role_id, _ref;
        const key = "role:".concat((_ref = (_role_id = role.id) !== null && _role_id !== void 0 ? _role_id : role.temp_id) !== null && _ref !== void 0 ? _ref : "");
        return !existingKeys.has(key);
    });
    const handleAddRoleOverwrite = ()=>{
        const role = activeRoles.find((r)=>{
            var _r_id;
            return ((_r_id = r.id) !== null && _r_id !== void 0 ? _r_id : r.temp_id) === selectedRoleKey;
        });
        if (!role) return;
        const newOverwrite = {
            target_type: "role",
            target_id: role.id,
            target_temp_id: role.id === null ? role.temp_id : null,
            allow: "0",
            deny: "0"
        };
        onChange([
            ...overwrites,
            newOverwrite
        ]);
        setSelectedRoleKey("");
    };
    const handleRemoveOverwrite = (index)=>{
        onChange(overwrites.filter((_, idx)=>idx !== index));
    };
    const handleStateChange = (index, bit, state)=>{
        const updated = overwrites.map((ow, idx)=>{
            if (idx !== index) return ow;
            const next = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$permissions$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["setOverwriteState"])(ow.allow, ow.deny, bit, state);
            return {
                ...ow,
                allow: next.allow,
                deny: next.deny
            };
        });
        onChange(updated);
    };
    const resolveLabel = (ow)=>{
        if (ow.target_type === "member") {
            var _ow_target_id;
            return "Member ".concat((_ow_target_id = ow.target_id) !== null && _ow_target_id !== void 0 ? _ow_target_id : "unknown");
        }
        const role = roles.find((r)=>ow.target_id !== null && r.id === ow.target_id || ow.target_temp_id !== null && r.temp_id === ow.target_temp_id);
        var _ow_target_id1, _ref;
        return role ? "@".concat(role.name) : "Role ".concat((_ref = (_ow_target_id1 = ow.target_id) !== null && _ow_target_id1 !== void 0 ? _ow_target_id1 : ow.target_temp_id) !== null && _ref !== void 0 ? _ref : "unknown");
    };
    return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
        className: "space-y-3",
        children: [
            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                className: "flex items-center justify-between",
                children: /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("h4", {
                    className: "flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400",
                    children: [
                        /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$shield$2d$alert$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__ShieldAlert$3e$__["ShieldAlert"], {
                            className: "h-3.5 w-3.5 text-brand-400"
                        }, void 0, false, {
                            fileName: "[project]/src/components/OverwriteEditor.tsx",
                            lineNumber: 78,
                            columnNumber: 11
                        }, this),
                        "Permission Overwrites (BigInt)"
                    ]
                }, void 0, true, {
                    fileName: "[project]/src/components/OverwriteEditor.tsx",
                    lineNumber: 77,
                    columnNumber: 9
                }, this)
            }, void 0, false, {
                fileName: "[project]/src/components/OverwriteEditor.tsx",
                lineNumber: 76,
                columnNumber: 7
            }, this),
            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                className: "flex gap-2",
                children: [
                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("select", {
                        value: selectedRoleKey,
                        onChange: (e)=>setSelectedRoleKey(e.target.value),
                        className: "flex-1 rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-brand-500 focus:outline-none",
                        children: [
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("option", {
                                value: "",
                                children: "Add role overwrite..."
                            }, void 0, false, {
                                fileName: "[project]/src/components/OverwriteEditor.tsx",
                                lineNumber: 89,
                                columnNumber: 11
                            }, this),
                            availableRoles.map((role)=>{
                                var _role_id, _ref;
                                const key = (_ref = (_role_id = role.id) !== null && _role_id !== void 0 ? _role_id : role.temp_id) !== null && _ref !== void 0 ? _ref : "";
                                return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("option", {
                                    value: key,
                                    children: [
                                        role.name,
                                        " ",
                                        role.id === null ? "(new)" : ""
                                    ]
                                }, key, true, {
                                    fileName: "[project]/src/components/OverwriteEditor.tsx",
                                    lineNumber: 93,
                                    columnNumber: 15
                                }, this);
                            })
                        ]
                    }, void 0, true, {
                        fileName: "[project]/src/components/OverwriteEditor.tsx",
                        lineNumber: 84,
                        columnNumber: 9
                    }, this),
                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("button", {
                        type: "button",
                        onClick: handleAddRoleOverwrite,
                        disabled: !selectedRoleKey,
                        className: "inline-flex items-center gap-1 rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-brand-400 disabled:cursor-not-allowed disabled:opacity-40",
                        children: [
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$plus$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Plus$3e$__["Plus"], {
                                className: "h-3.5 w-3.5"
                            }, void 0, false, {
                                fileName: "[project]/src/components/OverwriteEditor.tsx",
                                lineNumber: 105,
                                columnNumber: 11
                            }, this),
                            "Add"
                        ]
                    }, void 0, true, {
                        fileName: "[project]/src/components/OverwriteEditor.tsx",
                        lineNumber: 99,
                        columnNumber: 9
                    }, this)
                ]
            }, void 0, true, {
                fileName: "[project]/src/components/OverwriteEditor.tsx",
                lineNumber: 83,
                columnNumber: 7
            }, this),
            overwrites.length === 0 ? /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("p", {
                className: "rounded-lg border border-dashed border-slate-800 p-3 text-center text-xs text-slate-500",
                children: "No explicit permission overwrites configured."
            }, void 0, false, {
                fileName: "[project]/src/components/OverwriteEditor.tsx",
                lineNumber: 111,
                columnNumber: 9
            }, this) : /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                className: "space-y-3",
                children: overwrites.map((ow, index)=>/*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                        className: "rounded-lg border border-slate-800 bg-surface-950/80 p-3",
                        children: [
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                className: "mb-2 flex items-center justify-between",
                                children: [
                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                        className: "text-xs font-semibold text-slate-200",
                                        children: resolveLabel(ow)
                                    }, void 0, false, {
                                        fileName: "[project]/src/components/OverwriteEditor.tsx",
                                        lineNumber: 122,
                                        columnNumber: 17
                                    }, this),
                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("button", {
                                        type: "button",
                                        onClick: ()=>handleRemoveOverwrite(index),
                                        className: "text-slate-500 hover:text-rose-400",
                                        title: "Remove overwrite",
                                        children: /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$trash$2d$2$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Trash2$3e$__["Trash2"], {
                                            className: "h-3.5 w-3.5"
                                        }, void 0, false, {
                                            fileName: "[project]/src/components/OverwriteEditor.tsx",
                                            lineNumber: 129,
                                            columnNumber: 19
                                        }, this)
                                    }, void 0, false, {
                                        fileName: "[project]/src/components/OverwriteEditor.tsx",
                                        lineNumber: 123,
                                        columnNumber: 17
                                    }, this)
                                ]
                            }, void 0, true, {
                                fileName: "[project]/src/components/OverwriteEditor.tsx",
                                lineNumber: 121,
                                columnNumber: 15
                            }, this),
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                className: "space-y-1.5",
                                children: __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$permissions$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["PERMISSION_FLAGS"].slice(0, 8).map((flag)=>{
                                    const current = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$permissions$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["getOverwriteState"])(ow.allow, ow.deny, flag.bit);
                                    return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                        className: "flex items-center justify-between gap-2 text-[11px]",
                                        children: [
                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                                className: "text-slate-300",
                                                children: flag.label
                                            }, void 0, false, {
                                                fileName: "[project]/src/components/OverwriteEditor.tsx",
                                                lineNumber: 141,
                                                columnNumber: 23
                                            }, this),
                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                className: "inline-flex overflow-hidden rounded border border-slate-700",
                                                children: [
                                                    "deny",
                                                    "inherit",
                                                    "allow"
                                                ].map((state)=>/*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("button", {
                                                        type: "button",
                                                        onClick: ()=>handleStateChange(index, flag.bit, state),
                                                        className: "px-2 py-0.5 uppercase transition ".concat(current === state ? state === "allow" ? "bg-emerald-600 text-white" : state === "deny" ? "bg-rose-600 text-white" : "bg-slate-600 text-white" : "bg-surface-900 text-slate-400 hover:bg-surface-800"),
                                                        children: state === "inherit" ? "/" : state === "allow" ? "✓" : "✕"
                                                    }, state, false, {
                                                        fileName: "[project]/src/components/OverwriteEditor.tsx",
                                                        lineNumber: 144,
                                                        columnNumber: 27
                                                    }, this))
                                            }, void 0, false, {
                                                fileName: "[project]/src/components/OverwriteEditor.tsx",
                                                lineNumber: 142,
                                                columnNumber: 23
                                            }, this)
                                        ]
                                    }, flag.key, true, {
                                        fileName: "[project]/src/components/OverwriteEditor.tsx",
                                        lineNumber: 137,
                                        columnNumber: 21
                                    }, this);
                                })
                            }, void 0, false, {
                                fileName: "[project]/src/components/OverwriteEditor.tsx",
                                lineNumber: 133,
                                columnNumber: 15
                            }, this)
                        ]
                    }, overwriteKey(ow), true, {
                        fileName: "[project]/src/components/OverwriteEditor.tsx",
                        lineNumber: 117,
                        columnNumber: 13
                    }, this))
            }, void 0, false, {
                fileName: "[project]/src/components/OverwriteEditor.tsx",
                lineNumber: 115,
                columnNumber: 9
            }, this)
        ]
    }, void 0, true, {
        fileName: "[project]/src/components/OverwriteEditor.tsx",
        lineNumber: 75,
        columnNumber: 5
    }, this);
}
_s(OverwriteEditor, "X5TS8/JXpPaUoMNcdXSi5XOBQSs=");
_c = OverwriteEditor;
var _c;
__turbopack_context__.k.register(_c, "OverwriteEditor");
if (typeof globalThis.$RefreshHelpers$ === 'object' && globalThis.$RefreshHelpers !== null) {
    __turbopack_context__.k.registerExports(__turbopack_context__.m, globalThis.$RefreshHelpers$);
}
}),
"[project]/src/components/SnapshotHistory.tsx [app-client] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "SnapshotHistory",
    ()=>SnapshotHistory
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/compiled/react/jsx-dev-runtime.js [app-client] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$history$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__History$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/history.js [app-client] (ecmascript) <export default as History>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$rotate$2d$ccw$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__RotateCcw$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/rotate-ccw.js [app-client] (ecmascript) <export default as RotateCcw>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$loader$2d$circle$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Loader2$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/loader-circle.js [app-client] (ecmascript) <export default as Loader2>");
"use client";
;
;
function SnapshotHistory(param) {
    let { snapshots, disabled, busySnapshotId, onRollback } = param;
    return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("section", {
        className: "rounded-xl border border-slate-800 bg-surface-900",
        children: [
            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                className: "flex items-center justify-between border-b border-slate-800 px-4 py-3",
                children: [
                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                        className: "flex items-center gap-2",
                        children: [
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$history$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__History$3e$__["History"], {
                                className: "h-4 w-4 text-sky-400"
                            }, void 0, false, {
                                fileName: "[project]/src/components/SnapshotHistory.tsx",
                                lineNumber: 23,
                                columnNumber: 11
                            }, this),
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("h3", {
                                className: "text-xs font-semibold uppercase tracking-wider text-slate-200",
                                children: "Snapshots & 1-Click Rollback"
                            }, void 0, false, {
                                fileName: "[project]/src/components/SnapshotHistory.tsx",
                                lineNumber: 24,
                                columnNumber: 11
                            }, this)
                        ]
                    }, void 0, true, {
                        fileName: "[project]/src/components/SnapshotHistory.tsx",
                        lineNumber: 22,
                        columnNumber: 9
                    }, this),
                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                        className: "text-[11px] text-slate-500",
                        children: [
                            snapshots.length,
                            " saved"
                        ]
                    }, void 0, true, {
                        fileName: "[project]/src/components/SnapshotHistory.tsx",
                        lineNumber: 28,
                        columnNumber: 9
                    }, this)
                ]
            }, void 0, true, {
                fileName: "[project]/src/components/SnapshotHistory.tsx",
                lineNumber: 21,
                columnNumber: 7
            }, this),
            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                className: "max-h-64 divide-y divide-slate-800/80 overflow-y-auto",
                children: snapshots.length === 0 ? /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("p", {
                    className: "p-4 text-center text-xs text-slate-500",
                    children: "No snapshots stored yet. Deploying automatically creates a pre_deploy backup."
                }, void 0, false, {
                    fileName: "[project]/src/components/SnapshotHistory.tsx",
                    lineNumber: 33,
                    columnNumber: 11
                }, this) : snapshots.map((snap)=>{
                    const isBusy = busySnapshotId === snap.id;
                    var _snap_label;
                    return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                        className: "flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-surface-800/50",
                        children: [
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                className: "min-w-0",
                                children: [
                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                        className: "flex items-center gap-2",
                                        children: [
                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                                className: "rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium uppercase text-sky-300",
                                                children: snap.kind
                                            }, void 0, false, {
                                                fileName: "[project]/src/components/SnapshotHistory.tsx",
                                                lineNumber: 46,
                                                columnNumber: 21
                                            }, this),
                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                                className: "truncate text-xs font-medium text-slate-200",
                                                children: (_snap_label = snap.label) !== null && _snap_label !== void 0 ? _snap_label : snap.id.slice(0, 8)
                                            }, void 0, false, {
                                                fileName: "[project]/src/components/SnapshotHistory.tsx",
                                                lineNumber: 49,
                                                columnNumber: 21
                                            }, this)
                                        ]
                                    }, void 0, true, {
                                        fileName: "[project]/src/components/SnapshotHistory.tsx",
                                        lineNumber: 45,
                                        columnNumber: 19
                                    }, this),
                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("p", {
                                        className: "mt-0.5 text-[11px] text-slate-500",
                                        children: new Date(snap.created_at).toLocaleString()
                                    }, void 0, false, {
                                        fileName: "[project]/src/components/SnapshotHistory.tsx",
                                        lineNumber: 53,
                                        columnNumber: 19
                                    }, this)
                                ]
                            }, void 0, true, {
                                fileName: "[project]/src/components/SnapshotHistory.tsx",
                                lineNumber: 44,
                                columnNumber: 17
                            }, this),
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("button", {
                                type: "button",
                                disabled: disabled,
                                onClick: ()=>onRollback(snap.id),
                                className: "inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:border-sky-500/60 hover:text-sky-300 disabled:cursor-not-allowed disabled:opacity-40",
                                children: [
                                    isBusy ? /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$loader$2d$circle$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Loader2$3e$__["Loader2"], {
                                        className: "h-3 w-3 animate-spin"
                                    }, void 0, false, {
                                        fileName: "[project]/src/components/SnapshotHistory.tsx",
                                        lineNumber: 65,
                                        columnNumber: 21
                                    }, this) : /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$rotate$2d$ccw$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__RotateCcw$3e$__["RotateCcw"], {
                                        className: "h-3 w-3"
                                    }, void 0, false, {
                                        fileName: "[project]/src/components/SnapshotHistory.tsx",
                                        lineNumber: 67,
                                        columnNumber: 21
                                    }, this),
                                    "Rollback"
                                ]
                            }, void 0, true, {
                                fileName: "[project]/src/components/SnapshotHistory.tsx",
                                lineNumber: 58,
                                columnNumber: 17
                            }, this)
                        ]
                    }, snap.id, true, {
                        fileName: "[project]/src/components/SnapshotHistory.tsx",
                        lineNumber: 40,
                        columnNumber: 15
                    }, this);
                })
            }, void 0, false, {
                fileName: "[project]/src/components/SnapshotHistory.tsx",
                lineNumber: 31,
                columnNumber: 7
            }, this)
        ]
    }, void 0, true, {
        fileName: "[project]/src/components/SnapshotHistory.tsx",
        lineNumber: 20,
        columnNumber: 5
    }, this);
}
_c = SnapshotHistory;
var _c;
__turbopack_context__.k.register(_c, "SnapshotHistory");
if (typeof globalThis.$RefreshHelpers$ === 'object' && globalThis.$RefreshHelpers !== null) {
    __turbopack_context__.k.registerExports(__turbopack_context__.m, globalThis.$RefreshHelpers$);
}
}),
"[project]/src/components/GuildWorkspace.tsx [app-client] (ecmascript)", ((__turbopack_context__) => {
"use strict";

__turbopack_context__.s([
    "GuildWorkspace",
    ()=>GuildWorkspace
]);
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/compiled/react/jsx-dev-runtime.js [app-client] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/compiled/react/index.js [app-client] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$app$2d$dir$2f$link$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/node_modules/next/dist/client/app-dir/link.js [app-client] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$arrow$2d$left$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__ArrowLeft$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/arrow-left.js [app-client] (ecmascript) <export default as ArrowLeft>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$folder$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Folder$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/folder.js [app-client] (ecmascript) <export default as Folder>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$grip$2d$vertical$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__GripVertical$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/grip-vertical.js [app-client] (ecmascript) <export default as GripVertical>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$hash$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Hash$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/hash.js [app-client] (ecmascript) <export default as Hash>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$volume$2d$2$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Volume2$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/volume-2.js [app-client] (ecmascript) <export default as Volume2>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$megaphone$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Megaphone$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/megaphone.js [app-client] (ecmascript) <export default as Megaphone>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$radio$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Radio$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/radio.js [app-client] (ecmascript) <export default as Radio>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$message$2d$square$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__MessageSquare$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/message-square.js [app-client] (ecmascript) <export default as MessageSquare>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$plus$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Plus$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/plus.js [app-client] (ecmascript) <export default as Plus>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$rocket$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Rocket$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/rocket.js [app-client] (ecmascript) <export default as Rocket>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$rotate$2d$ccw$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__RotateCcw$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/rotate-ccw.js [app-client] (ecmascript) <export default as RotateCcw>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$refresh$2d$cw$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__RefreshCw$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/refresh-cw.js [app-client] (ecmascript) <export default as RefreshCw>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$shield$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Shield$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/shield.js [app-client] (ecmascript) <export default as Shield>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$trash$2d$2$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Trash2$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/trash-2.js [app-client] (ecmascript) <export default as Trash2>");
var __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$lock$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Lock$3e$__ = __turbopack_context__.i("[project]/node_modules/lucide-react/dist/esm/icons/lock.js [app-client] (ecmascript) <export default as Lock>");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$api$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/api.ts [app-client] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$permissions$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/lib/permissions.ts [app-client] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$components$2f$DeployConsole$2e$tsx__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/components/DeployConsole.tsx [app-client] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$components$2f$OverwriteEditor$2e$tsx__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/components/OverwriteEditor.tsx [app-client] (ecmascript)");
var __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$components$2f$SnapshotHistory$2e$tsx__$5b$app$2d$client$5d$__$28$ecmascript$29$__ = __turbopack_context__.i("[project]/src/components/SnapshotHistory.tsx [app-client] (ecmascript)");
;
var _s = __turbopack_context__.k.signature();
"use client";
;
;
;
;
;
;
;
;
function nodeKey(node) {
    var _node_id, _ref;
    return (_ref = (_node_id = node.id) !== null && _node_id !== void 0 ? _node_id : node.temp_id) !== null && _ref !== void 0 ? _ref : "";
}
function makeTempId(prefix) {
    const random = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
    return "".concat(prefix, "_").concat(random);
}
function ChannelIcon(param) {
    let { type } = param;
    switch(type){
        case "voice":
            return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$volume$2d$2$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Volume2$3e$__["Volume2"], {
                className: "h-3.5 w-3.5 text-emerald-400"
            }, void 0, false, {
                fileName: "[project]/src/components/GuildWorkspace.tsx",
                lineNumber: 81,
                columnNumber: 14
            }, this);
        case "announcement":
            return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$megaphone$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Megaphone$3e$__["Megaphone"], {
                className: "h-3.5 w-3.5 text-amber-400"
            }, void 0, false, {
                fileName: "[project]/src/components/GuildWorkspace.tsx",
                lineNumber: 83,
                columnNumber: 14
            }, this);
        case "stage":
            return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$radio$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Radio$3e$__["Radio"], {
                className: "h-3.5 w-3.5 text-fuchsia-400"
            }, void 0, false, {
                fileName: "[project]/src/components/GuildWorkspace.tsx",
                lineNumber: 85,
                columnNumber: 14
            }, this);
        case "forum":
            return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$message$2d$square$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__MessageSquare$3e$__["MessageSquare"], {
                className: "h-3.5 w-3.5 text-sky-400"
            }, void 0, false, {
                fileName: "[project]/src/components/GuildWorkspace.tsx",
                lineNumber: 87,
                columnNumber: 14
            }, this);
        default:
            return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$hash$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Hash$3e$__["Hash"], {
                className: "h-3.5 w-3.5 text-slate-400"
            }, void 0, false, {
                fileName: "[project]/src/components/GuildWorkspace.tsx",
                lineNumber: 89,
                columnNumber: 14
            }, this);
    }
}
_c = ChannelIcon;
function GuildWorkspace(param) {
    let { initialTree, initialSnapshots, backendToken } = param;
    _s();
    const [tree, setTree] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])(initialTree);
    const [baseline, setBaseline] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])(initialTree);
    const [snapshots, setSnapshots] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])(initialSnapshots);
    const [selection, setSelection] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])(null);
    const [activeTab, setActiveTab] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])("structure");
    const [dragged, setDragged] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])(null);
    const [deployLabel, setDeployLabel] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])("");
    const [deploying, setDeploying] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])(false);
    const [busySnapshotId, setBusySnapshotId] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])(null);
    const [refreshing, setRefreshing] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])(false);
    const [feedback, setFeedback] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])(null);
    const [activeJob, setActiveJob] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])(null);
    const [awaitingJob, setAwaitingJob] = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useState"])(false);
    const isDirty = JSON.stringify(tree) !== JSON.stringify(baseline);
    const controlsLocked = deploying || busySnapshotId !== null || refreshing || awaitingJob;
    const refreshLiveState = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useCallback"])({
        "GuildWorkspace.useCallback[refreshLiveState]": async ()=>{
            setRefreshing(true);
            try {
                const [latestTree, latestSnapshots] = await Promise.all([
                    (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$api$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["fetchGuildTree"])(tree.guild_id, backendToken),
                    (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$api$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["fetchGuildSnapshots"])(tree.guild_id, backendToken)
                ]);
                setTree(latestTree);
                setBaseline(latestTree);
                setSnapshots(latestSnapshots);
            } catch (err) {
                setFeedback({
                    kind: "error",
                    text: err instanceof __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$api$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["ApiClientError"] ? err.message : "Failed to refresh guild state."
                });
            } finally{
                setRefreshing(false);
            }
        }
    }["GuildWorkspace.useCallback[refreshLiveState]"], [
        tree.guild_id,
        backendToken
    ]);
    const handleJobComplete = (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$index$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["useCallback"])({
        "GuildWorkspace.useCallback[handleJobComplete]": (event)=>{
            setAwaitingJob(false);
            if (event.level === "success") {
                setFeedback({
                    kind: "info",
                    text: event.message
                });
                void refreshLiveState();
            } else {
                setFeedback({
                    kind: "error",
                    text: event.message
                });
            }
        }
    }["GuildWorkspace.useCallback[handleJobComplete]"], [
        refreshLiveState
    ]);
    const handleDeploy = async ()=>{
        setDeploying(true);
        setFeedback(null);
        try {
            const accepted = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$api$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["deployGuildTree"])(tree.guild_id, tree, backendToken, deployLabel.trim() || undefined);
            setActiveJob({
                jobId: accepted.job_id,
                wsUrl: accepted.ws_url
            });
            setAwaitingJob(true);
            setDeployLabel("");
            setFeedback({
                kind: "info",
                text: "Deployment queued (job ".concat(accepted.job_id.slice(0, 10), "). Pre-deploy backup saved.")
            });
        } catch (err) {
            setFeedback({
                kind: "error",
                text: err instanceof __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$api$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["ApiClientError"] ? err.message : "Deployment request failed."
            });
        } finally{
            setDeploying(false);
        }
    };
    const handleRollback = async (snapshotId)=>{
        setBusySnapshotId(snapshotId);
        setFeedback(null);
        try {
            const accepted = await (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$api$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["rollbackGuildSnapshot"])(tree.guild_id, snapshotId, backendToken);
            setActiveJob({
                jobId: accepted.job_id,
                wsUrl: accepted.ws_url
            });
            setAwaitingJob(true);
            setFeedback({
                kind: "info",
                text: "Rollback queued (job ".concat(accepted.job_id.slice(0, 10), "). Streaming live progress.")
            });
        } catch (err) {
            setFeedback({
                kind: "error",
                text: err instanceof __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$api$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["ApiClientError"] ? err.message : "Rollback request failed."
            });
        } finally{
            setBusySnapshotId(null);
        }
    };
    // --- Mutations: Categories ---
    const addCategory = ()=>{
        const tempId = makeTempId("cat");
        const nextPos = tree.categories.length;
        const created = {
            id: null,
            temp_id: tempId,
            name: "New Category",
            position: nextPos,
            overwrites: [],
            protected: false,
            delete: false
        };
        setTree((prev)=>({
                ...prev,
                categories: [
                    ...prev.categories,
                    created
                ]
            }));
        setSelection({
            kind: "category",
            key: tempId
        });
    };
    const updateCategory = (key, updater)=>{
        setTree((prev)=>({
                ...prev,
                categories: prev.categories.map((c)=>nodeKey(c) === key ? updater(c) : c)
            }));
    };
    const dropCategoryOnCategory = (sourceKey, targetKey)=>{
        if (sourceKey === targetKey) return;
        setTree((prev)=>{
            const list = [
                ...prev.categories
            ];
            const fromIdx = list.findIndex((c)=>nodeKey(c) === sourceKey);
            const toIdx = list.findIndex((c)=>nodeKey(c) === targetKey);
            if (fromIdx === -1 || toIdx === -1) return prev;
            const [moved] = list.splice(fromIdx, 1);
            list.splice(toIdx, 0, moved);
            return {
                ...prev,
                categories: list.map((c, idx)=>({
                        ...c,
                        position: idx
                    }))
            };
        });
    };
    // --- Mutations: Channels ---
    const addChannel = (category)=>{
        const tempId = makeTempId("ch");
        var _category_id;
        const created = {
            id: null,
            temp_id: tempId,
            name: "new-channel",
            type: "text",
            position: tree.channels.length,
            category_id: (_category_id = category === null || category === void 0 ? void 0 : category.id) !== null && _category_id !== void 0 ? _category_id : null,
            category_temp_id: category && category.id === null ? category.temp_id : null,
            topic: null,
            nsfw: false,
            slowmode_delay: 0,
            bitrate: null,
            user_limit: null,
            overwrites: [],
            protected: false,
            delete: false
        };
        setTree((prev)=>({
                ...prev,
                channels: [
                    ...prev.channels,
                    created
                ]
            }));
        setSelection({
            kind: "channel",
            key: tempId
        });
    };
    const updateChannel = (key, updater)=>{
        setTree((prev)=>({
                ...prev,
                channels: prev.channels.map((ch)=>nodeKey(ch) === key ? updater(ch) : ch)
            }));
    };
    const dropChannelOnCategory = (channelKey, targetCategory)=>{
        setTree((prev)=>{
            const updated = prev.channels.map((ch)=>{
                if (nodeKey(ch) !== channelKey) return ch;
                var _targetCategory_id;
                return {
                    ...ch,
                    category_id: (_targetCategory_id = targetCategory === null || targetCategory === void 0 ? void 0 : targetCategory.id) !== null && _targetCategory_id !== void 0 ? _targetCategory_id : null,
                    category_temp_id: targetCategory && targetCategory.id === null ? targetCategory.temp_id : null
                };
            });
            return {
                ...prev,
                channels: updated.map((ch, idx)=>({
                        ...ch,
                        position: idx
                    }))
            };
        });
    };
    const dropChannelOnChannel = (sourceKey, targetKey)=>{
        if (sourceKey === targetKey) return;
        setTree((prev)=>{
            const list = [
                ...prev.channels
            ];
            const fromIdx = list.findIndex((c)=>nodeKey(c) === sourceKey);
            const toIdx = list.findIndex((c)=>nodeKey(c) === targetKey);
            if (fromIdx === -1 || toIdx === -1) return prev;
            const target = list[toIdx];
            const [moved] = list.splice(fromIdx, 1);
            const reassigned = {
                ...moved,
                category_id: target.category_id,
                category_temp_id: target.category_temp_id
            };
            list.splice(toIdx, 0, reassigned);
            return {
                ...prev,
                channels: list.map((c, idx)=>({
                        ...c,
                        position: idx
                    }))
            };
        });
    };
    // --- Mutations: Roles ---
    const addRole = ()=>{
        const tempId = makeTempId("role");
        const created = {
            id: null,
            temp_id: tempId,
            name: "New Role",
            color: 0x5865f2,
            permissions: "0",
            hoist: false,
            mentionable: false,
            position: 1,
            is_default: false,
            managed: false,
            protected: false,
            delete: false
        };
        setTree((prev)=>({
                ...prev,
                roles: [
                    ...prev.roles,
                    created
                ]
            }));
        setSelection({
            kind: "role",
            key: tempId
        });
    };
    const updateRole = (key, updater)=>{
        setTree((prev)=>({
                ...prev,
                roles: prev.roles.map((r)=>nodeKey(r) === key ? updater(r) : r)
            }));
    };
    const dropRoleOnRole = (sourceKey, targetKey)=>{
        if (sourceKey === targetKey) return;
        setTree((prev)=>{
            const sortedDesc = [
                ...prev.roles
            ].sort((a, b)=>b.position - a.position);
            const fromIdx = sortedDesc.findIndex((r)=>nodeKey(r) === sourceKey);
            const toIdx = sortedDesc.findIndex((r)=>nodeKey(r) === targetKey);
            if (fromIdx === -1 || toIdx === -1) return prev;
            const movable = (role)=>!role.is_default && !role.managed && !role.protected;
            if (!movable(sortedDesc[fromIdx]) || !movable(sortedDesc[toIdx])) return prev;
            const eligible = sortedDesc.filter(movable);
            const positions = eligible.map((role)=>role.position);
            const sourceIndex = eligible.findIndex((role)=>nodeKey(role) === sourceKey);
            const targetIndex = eligible.findIndex((role)=>nodeKey(role) === targetKey);
            const [movedRole] = eligible.splice(sourceIndex, 1);
            eligible.splice(targetIndex, 0, movedRole);
            const reordered = new Map(eligible.map((role, index)=>[
                    nodeKey(role),
                    {
                        ...role,
                        position: positions[index]
                    }
                ]));
            return {
                ...prev,
                roles: prev.roles.map((role)=>{
                    var _reordered_get;
                    return (_reordered_get = reordered.get(nodeKey(role))) !== null && _reordered_get !== void 0 ? _reordered_get : role;
                })
            };
        });
    };
    var _tree_categories_find;
    // --- Selected Node Lookup ---
    const selectedCategory = (selection === null || selection === void 0 ? void 0 : selection.kind) === "category" ? (_tree_categories_find = tree.categories.find((c)=>nodeKey(c) === selection.key)) !== null && _tree_categories_find !== void 0 ? _tree_categories_find : null : null;
    var _tree_channels_find;
    const selectedChannel = (selection === null || selection === void 0 ? void 0 : selection.kind) === "channel" ? (_tree_channels_find = tree.channels.find((c)=>nodeKey(c) === selection.key)) !== null && _tree_channels_find !== void 0 ? _tree_channels_find : null : null;
    var _tree_roles_find;
    const selectedRole = (selection === null || selection === void 0 ? void 0 : selection.kind) === "role" ? (_tree_roles_find = tree.roles.find((r)=>nodeKey(r) === selection.key)) !== null && _tree_roles_find !== void 0 ? _tree_roles_find : null : null;
    const uncategorizedChannels = tree.channels.filter((ch)=>ch.category_id === null && ch.category_temp_id === null);
    const rolesDesc = [
        ...tree.roles
    ].sort((a, b)=>b.position - a.position);
    var _selectedChannel_topic, _activeJob_jobId, _activeJob_wsUrl;
    return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
        className: "min-h-screen bg-surface-950 text-slate-100",
        children: [
            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("header", {
                className: "sticky top-0 z-20 border-b border-slate-800 bg-surface-900/95 backdrop-blur",
                children: /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                    className: "mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-3.5",
                    children: [
                        /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                            className: "flex items-center gap-3",
                            children: [
                                /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$client$2f$app$2d$dir$2f$link$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["default"], {
                                    href: "/dashboard",
                                    className: "rounded-lg border border-slate-700 bg-surface-800 p-1.5 text-slate-300 hover:text-white",
                                    title: "Back to servers",
                                    children: /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$arrow$2d$left$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__ArrowLeft$3e$__["ArrowLeft"], {
                                        className: "h-4 w-4"
                                    }, void 0, false, {
                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                        lineNumber: 384,
                                        columnNumber: 15
                                    }, this)
                                }, void 0, false, {
                                    fileName: "[project]/src/components/GuildWorkspace.tsx",
                                    lineNumber: 379,
                                    columnNumber: 13
                                }, this),
                                /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                    children: [
                                        /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                            className: "flex items-center gap-2",
                                            children: [
                                                /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("h1", {
                                                    className: "text-base font-bold text-white",
                                                    children: tree.guild_name
                                                }, void 0, false, {
                                                    fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                    lineNumber: 388,
                                                    columnNumber: 17
                                                }, this),
                                                isDirty && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                                    className: "rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300",
                                                    children: "Unsaved changes"
                                                }, void 0, false, {
                                                    fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                    lineNumber: 390,
                                                    columnNumber: 19
                                                }, this)
                                            ]
                                        }, void 0, true, {
                                            fileName: "[project]/src/components/GuildWorkspace.tsx",
                                            lineNumber: 387,
                                            columnNumber: 15
                                        }, this),
                                        /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("p", {
                                            className: "font-mono text-[11px] text-slate-500",
                                            children: [
                                                "Guild ID: ",
                                                tree.guild_id
                                            ]
                                        }, void 0, true, {
                                            fileName: "[project]/src/components/GuildWorkspace.tsx",
                                            lineNumber: 395,
                                            columnNumber: 15
                                        }, this)
                                    ]
                                }, void 0, true, {
                                    fileName: "[project]/src/components/GuildWorkspace.tsx",
                                    lineNumber: 386,
                                    columnNumber: 13
                                }, this)
                            ]
                        }, void 0, true, {
                            fileName: "[project]/src/components/GuildWorkspace.tsx",
                            lineNumber: 378,
                            columnNumber: 11
                        }, this),
                        /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                            className: "flex flex-wrap items-center gap-2",
                            children: [
                                /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("input", {
                                    type: "text",
                                    value: deployLabel,
                                    onChange: (e)=>setDeployLabel(e.target.value),
                                    placeholder: "Optional release note...",
                                    maxLength: 120,
                                    className: "w-44 rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:border-brand-500 focus:outline-none"
                                }, void 0, false, {
                                    fileName: "[project]/src/components/GuildWorkspace.tsx",
                                    lineNumber: 400,
                                    columnNumber: 13
                                }, this),
                                /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("button", {
                                    type: "button",
                                    onClick: ()=>setTree(baseline),
                                    disabled: controlsLocked || !isDirty,
                                    className: "inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-surface-700 disabled:opacity-40",
                                    children: [
                                        /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$rotate$2d$ccw$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__RotateCcw$3e$__["RotateCcw"], {
                                            className: "h-3.5 w-3.5"
                                        }, void 0, false, {
                                            fileName: "[project]/src/components/GuildWorkspace.tsx",
                                            lineNumber: 414,
                                            columnNumber: 15
                                        }, this),
                                        "Reset"
                                    ]
                                }, void 0, true, {
                                    fileName: "[project]/src/components/GuildWorkspace.tsx",
                                    lineNumber: 408,
                                    columnNumber: 13
                                }, this),
                                /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("button", {
                                    type: "button",
                                    onClick: refreshLiveState,
                                    disabled: controlsLocked,
                                    className: "inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-surface-700",
                                    children: [
                                        /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$refresh$2d$cw$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__RefreshCw$3e$__["RefreshCw"], {
                                            className: "h-3.5 w-3.5 ".concat(refreshing ? "animate-spin" : "")
                                        }, void 0, false, {
                                            fileName: "[project]/src/components/GuildWorkspace.tsx",
                                            lineNumber: 423,
                                            columnNumber: 15
                                        }, this),
                                        "Sync"
                                    ]
                                }, void 0, true, {
                                    fileName: "[project]/src/components/GuildWorkspace.tsx",
                                    lineNumber: 417,
                                    columnNumber: 13
                                }, this),
                                /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("button", {
                                    type: "button",
                                    onClick: handleDeploy,
                                    disabled: controlsLocked || !isDirty,
                                    className: "inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-400 disabled:opacity-50",
                                    children: [
                                        /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$rocket$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Rocket$3e$__["Rocket"], {
                                            className: "h-3.5 w-3.5"
                                        }, void 0, false, {
                                            fileName: "[project]/src/components/GuildWorkspace.tsx",
                                            lineNumber: 432,
                                            columnNumber: 15
                                        }, this),
                                        deploying ? "Enqueuing..." : "Deploy Changes"
                                    ]
                                }, void 0, true, {
                                    fileName: "[project]/src/components/GuildWorkspace.tsx",
                                    lineNumber: 426,
                                    columnNumber: 13
                                }, this)
                            ]
                        }, void 0, true, {
                            fileName: "[project]/src/components/GuildWorkspace.tsx",
                            lineNumber: 399,
                            columnNumber: 11
                        }, this)
                    ]
                }, void 0, true, {
                    fileName: "[project]/src/components/GuildWorkspace.tsx",
                    lineNumber: 377,
                    columnNumber: 9
                }, this)
            }, void 0, false, {
                fileName: "[project]/src/components/GuildWorkspace.tsx",
                lineNumber: 376,
                columnNumber: 7
            }, this),
            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("main", {
                className: "mx-auto max-w-7xl px-6 py-6",
                children: [
                    feedback && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                        className: "mb-5 rounded-xl border px-4 py-3 text-xs ".concat(feedback.kind === "error" ? "border-rose-500/40 bg-rose-950/30 text-rose-200" : "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"),
                        children: feedback.text
                    }, void 0, false, {
                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                        lineNumber: 441,
                        columnNumber: 11
                    }, this),
                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                        className: "grid gap-6 lg:grid-cols-12",
                        children: [
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                inert: controlsLocked,
                                className: "space-y-4 lg:col-span-5",
                                children: [
                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                        className: "flex items-center justify-between rounded-xl border border-slate-800 bg-surface-900 p-1.5",
                                        children: [
                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("button", {
                                                type: "button",
                                                onClick: ()=>setActiveTab("structure"),
                                                className: "flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ".concat(activeTab === "structure" ? "bg-brand-500 text-white" : "text-slate-400 hover:text-white"),
                                                children: [
                                                    "Channels & Categories (",
                                                    tree.categories.length,
                                                    "/",
                                                    tree.channels.length,
                                                    ")"
                                                ]
                                            }, void 0, true, {
                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                lineNumber: 456,
                                                columnNumber: 15
                                            }, this),
                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("button", {
                                                type: "button",
                                                onClick: ()=>setActiveTab("roles"),
                                                className: "flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ".concat(activeTab === "roles" ? "bg-brand-500 text-white" : "text-slate-400 hover:text-white"),
                                                children: [
                                                    "Roles Hierarchy (",
                                                    tree.roles.length,
                                                    ")"
                                                ]
                                            }, void 0, true, {
                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                lineNumber: 467,
                                                columnNumber: 15
                                            }, this)
                                        ]
                                    }, void 0, true, {
                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                        lineNumber: 455,
                                        columnNumber: 13
                                    }, this),
                                    activeTab === "structure" ? /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                        className: "space-y-3 rounded-xl border border-slate-800 bg-surface-900 p-4",
                                        children: [
                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                className: "flex items-center justify-between",
                                                children: [
                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                                        className: "text-xs font-semibold uppercase tracking-wider text-slate-400",
                                                        children: "Drag & Drop Tree"
                                                    }, void 0, false, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 483,
                                                        columnNumber: 19
                                                    }, this),
                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                        className: "flex gap-1.5",
                                                        children: [
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("button", {
                                                                type: "button",
                                                                onClick: addCategory,
                                                                className: "inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-surface-700",
                                                                children: [
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$plus$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Plus$3e$__["Plus"], {
                                                                        className: "h-3 w-3"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 492,
                                                                        columnNumber: 23
                                                                    }, this),
                                                                    "Category"
                                                                ]
                                                            }, void 0, true, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 487,
                                                                columnNumber: 21
                                                            }, this),
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("button", {
                                                                type: "button",
                                                                onClick: ()=>addChannel(null),
                                                                className: "inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-surface-700",
                                                                children: [
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$plus$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Plus$3e$__["Plus"], {
                                                                        className: "h-3 w-3"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 500,
                                                                        columnNumber: 23
                                                                    }, this),
                                                                    "Channel"
                                                                ]
                                                            }, void 0, true, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 495,
                                                                columnNumber: 21
                                                            }, this)
                                                        ]
                                                    }, void 0, true, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 486,
                                                        columnNumber: 19
                                                    }, this)
                                                ]
                                            }, void 0, true, {
                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                lineNumber: 482,
                                                columnNumber: 17
                                            }, this),
                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                onDragOver: (e)=>e.preventDefault(),
                                                onDrop: ()=>{
                                                    if ((dragged === null || dragged === void 0 ? void 0 : dragged.kind) === "channel") {
                                                        dropChannelOnCategory(dragged.key, null);
                                                        setDragged(null);
                                                    }
                                                },
                                                className: "space-y-1 rounded-lg border border-dashed border-slate-800 p-2",
                                                children: [
                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("p", {
                                                        className: "px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500",
                                                        children: "Uncategorized"
                                                    }, void 0, false, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 517,
                                                        columnNumber: 19
                                                    }, this),
                                                    uncategorizedChannels.map((ch)=>{
                                                        const key = nodeKey(ch);
                                                        const isSelected = (selection === null || selection === void 0 ? void 0 : selection.kind) === "channel" && selection.key === key;
                                                        return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                            draggable: true,
                                                            onDragStart: ()=>setDragged({
                                                                    kind: "channel",
                                                                    key
                                                                }),
                                                            onDragOver: (e)=>e.preventDefault(),
                                                            onDrop: (e)=>{
                                                                e.stopPropagation();
                                                                if ((dragged === null || dragged === void 0 ? void 0 : dragged.kind) === "channel") {
                                                                    dropChannelOnChannel(dragged.key, key);
                                                                    setDragged(null);
                                                                }
                                                            },
                                                            onClick: ()=>setSelection({
                                                                    kind: "channel",
                                                                    key
                                                                }),
                                                            className: "flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition ".concat(isSelected ? "bg-brand-500/20 text-white ring-1 ring-brand-500/60" : "bg-surface-950/60 text-slate-300 hover:bg-surface-800", " ").concat(ch.delete ? "line-through opacity-50" : ""),
                                                            children: [
                                                                /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                                    className: "flex items-center gap-2",
                                                                    children: [
                                                                        /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$grip$2d$vertical$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__GripVertical$3e$__["GripVertical"], {
                                                                            className: "h-3.5 w-3.5 cursor-grab text-slate-600"
                                                                        }, void 0, false, {
                                                                            fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                            lineNumber: 544,
                                                                            columnNumber: 27
                                                                        }, this),
                                                                        /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(ChannelIcon, {
                                                                            type: ch.type
                                                                        }, void 0, false, {
                                                                            fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                            lineNumber: 545,
                                                                            columnNumber: 27
                                                                        }, this),
                                                                        /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                                                            children: ch.name
                                                                        }, void 0, false, {
                                                                            fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                            lineNumber: 546,
                                                                            columnNumber: 27
                                                                        }, this)
                                                                    ]
                                                                }, void 0, true, {
                                                                    fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                    lineNumber: 543,
                                                                    columnNumber: 25
                                                                }, this),
                                                                ch.id === null && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                                                    className: "rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300",
                                                                    children: "new"
                                                                }, void 0, false, {
                                                                    fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                    lineNumber: 549,
                                                                    columnNumber: 27
                                                                }, this)
                                                            ]
                                                        }, key, true, {
                                                            fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                            lineNumber: 524,
                                                            columnNumber: 23
                                                        }, this);
                                                    })
                                                ]
                                            }, void 0, true, {
                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                lineNumber: 507,
                                                columnNumber: 17
                                            }, this),
                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                className: "space-y-2.5",
                                                children: tree.categories.map((cat)=>{
                                                    const catKey = nodeKey(cat);
                                                    const isCatSelected = (selection === null || selection === void 0 ? void 0 : selection.kind) === "category" && selection.key === catKey;
                                                    const childChannels = tree.channels.filter((ch)=>cat.id !== null && ch.category_id === cat.id || cat.id === null && ch.category_temp_id === cat.temp_id);
                                                    return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                        draggable: true,
                                                        onDragStart: ()=>setDragged({
                                                                kind: "category",
                                                                key: catKey
                                                            }),
                                                        onDragOver: (e)=>e.preventDefault(),
                                                        onDrop: (e)=>{
                                                            e.stopPropagation();
                                                            if ((dragged === null || dragged === void 0 ? void 0 : dragged.kind) === "category") {
                                                                dropCategoryOnCategory(dragged.key, catKey);
                                                            } else if ((dragged === null || dragged === void 0 ? void 0 : dragged.kind) === "channel") {
                                                                dropChannelOnCategory(dragged.key, cat);
                                                            }
                                                            setDragged(null);
                                                        },
                                                        className: "rounded-lg border border-slate-800 bg-surface-950/70 p-2 ".concat(cat.delete ? "opacity-50" : ""),
                                                        children: [
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                                onClick: ()=>setSelection({
                                                                        kind: "category",
                                                                        key: catKey
                                                                    }),
                                                                className: "mb-1.5 flex cursor-pointer items-center justify-between rounded px-2 py-1 text-xs font-semibold ".concat(isCatSelected ? "bg-brand-500/20 text-white" : "text-slate-200 hover:bg-surface-800"),
                                                                children: [
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                                        className: "flex items-center gap-1.5",
                                                                        children: [
                                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$grip$2d$vertical$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__GripVertical$3e$__["GripVertical"], {
                                                                                className: "h-3.5 w-3.5 cursor-grab text-slate-600"
                                                                            }, void 0, false, {
                                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                                lineNumber: 598,
                                                                                columnNumber: 29
                                                                            }, this),
                                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$folder$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Folder$3e$__["Folder"], {
                                                                                className: "h-3.5 w-3.5 text-brand-400"
                                                                            }, void 0, false, {
                                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                                lineNumber: 599,
                                                                                columnNumber: 29
                                                                            }, this),
                                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                                                                className: cat.delete ? "line-through" : "",
                                                                                children: cat.name
                                                                            }, void 0, false, {
                                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                                lineNumber: 600,
                                                                                columnNumber: 29
                                                                            }, this)
                                                                        ]
                                                                    }, void 0, true, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 597,
                                                                        columnNumber: 27
                                                                    }, this),
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("button", {
                                                                        type: "button",
                                                                        onClick: (e)=>{
                                                                            e.stopPropagation();
                                                                            addChannel(cat);
                                                                        },
                                                                        className: "rounded p-0.5 text-slate-400 hover:bg-surface-700 hover:text-white",
                                                                        title: "Add channel to category",
                                                                        children: /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$plus$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Plus$3e$__["Plus"], {
                                                                            className: "h-3.5 w-3.5"
                                                                        }, void 0, false, {
                                                                            fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                            lineNumber: 611,
                                                                            columnNumber: 29
                                                                        }, this)
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 602,
                                                                        columnNumber: 27
                                                                    }, this)
                                                                ]
                                                            }, void 0, true, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 589,
                                                                columnNumber: 25
                                                            }, this),
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                                className: "space-y-1 pl-4",
                                                                children: childChannels.map((ch)=>{
                                                                    const chKey = nodeKey(ch);
                                                                    const isChSelected = (selection === null || selection === void 0 ? void 0 : selection.kind) === "channel" && selection.key === chKey;
                                                                    return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                                        draggable: true,
                                                                        onDragStart: (e)=>{
                                                                            e.stopPropagation();
                                                                            setDragged({
                                                                                kind: "channel",
                                                                                key: chKey
                                                                            });
                                                                        },
                                                                        onDragOver: (e)=>e.preventDefault(),
                                                                        onDrop: (e)=>{
                                                                            e.stopPropagation();
                                                                            if ((dragged === null || dragged === void 0 ? void 0 : dragged.kind) === "channel") {
                                                                                dropChannelOnChannel(dragged.key, chKey);
                                                                                setDragged(null);
                                                                            }
                                                                        },
                                                                        onClick: ()=>setSelection({
                                                                                kind: "channel",
                                                                                key: chKey
                                                                            }),
                                                                        className: "flex cursor-pointer items-center justify-between rounded px-2 py-1.5 text-xs ".concat(isChSelected ? "bg-brand-500/20 text-white ring-1 ring-brand-500/60" : "text-slate-300 hover:bg-surface-800", " ").concat(ch.delete ? "line-through opacity-50" : ""),
                                                                        children: [
                                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                                                className: "flex items-center gap-2",
                                                                                children: [
                                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$grip$2d$vertical$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__GripVertical$3e$__["GripVertical"], {
                                                                                        className: "h-3 w-3 cursor-grab text-slate-600"
                                                                                    }, void 0, false, {
                                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                                        lineNumber: 644,
                                                                                        columnNumber: 35
                                                                                    }, this),
                                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(ChannelIcon, {
                                                                                        type: ch.type
                                                                                    }, void 0, false, {
                                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                                        lineNumber: 645,
                                                                                        columnNumber: 35
                                                                                    }, this),
                                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                                                                        children: ch.name
                                                                                    }, void 0, false, {
                                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                                        lineNumber: 646,
                                                                                        columnNumber: 35
                                                                                    }, this)
                                                                                ]
                                                                            }, void 0, true, {
                                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                                lineNumber: 643,
                                                                                columnNumber: 33
                                                                            }, this),
                                                                            ch.id === null && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                                                                className: "rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300",
                                                                                children: "new"
                                                                            }, void 0, false, {
                                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                                lineNumber: 649,
                                                                                columnNumber: 35
                                                                            }, this)
                                                                        ]
                                                                    }, chKey, true, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 621,
                                                                        columnNumber: 31
                                                                    }, this);
                                                                })
                                                            }, void 0, false, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 615,
                                                                columnNumber: 25
                                                            }, this)
                                                        ]
                                                    }, catKey, true, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 571,
                                                        columnNumber: 23
                                                    }, this);
                                                })
                                            }, void 0, false, {
                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                lineNumber: 559,
                                                columnNumber: 17
                                            }, this)
                                        ]
                                    }, void 0, true, {
                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                        lineNumber: 481,
                                        columnNumber: 15
                                    }, this) : /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                        className: "space-y-3 rounded-xl border border-slate-800 bg-surface-900 p-4",
                                        children: [
                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                className: "flex items-center justify-between",
                                                children: [
                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                                        className: "text-xs font-semibold uppercase tracking-wider text-slate-400",
                                                        children: "Role Hierarchy (Drag to Reorder)"
                                                    }, void 0, false, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 665,
                                                        columnNumber: 19
                                                    }, this),
                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("button", {
                                                        type: "button",
                                                        onClick: addRole,
                                                        className: "inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-surface-700",
                                                        children: [
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$plus$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Plus$3e$__["Plus"], {
                                                                className: "h-3 w-3"
                                                            }, void 0, false, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 673,
                                                                columnNumber: 21
                                                            }, this),
                                                            "Role"
                                                        ]
                                                    }, void 0, true, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 668,
                                                        columnNumber: 19
                                                    }, this)
                                                ]
                                            }, void 0, true, {
                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                lineNumber: 664,
                                                columnNumber: 17
                                            }, this),
                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                className: "space-y-1.5",
                                                children: rolesDesc.map((role)=>{
                                                    const rKey = nodeKey(role);
                                                    const isSelected = (selection === null || selection === void 0 ? void 0 : selection.kind) === "role" && selection.key === rKey;
                                                    return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                        draggable: !role.is_default && !role.managed && !role.protected,
                                                        onDragStart: ()=>setDragged({
                                                                kind: "role",
                                                                key: rKey
                                                            }),
                                                        onDragOver: (e)=>e.preventDefault(),
                                                        onDrop: (e)=>{
                                                            e.stopPropagation();
                                                            if ((dragged === null || dragged === void 0 ? void 0 : dragged.kind) === "role") {
                                                                dropRoleOnRole(dragged.key, rKey);
                                                                setDragged(null);
                                                            }
                                                        },
                                                        onClick: ()=>setSelection({
                                                                kind: "role",
                                                                key: rKey
                                                            }),
                                                        className: "flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-xs ".concat(isSelected ? "bg-brand-500/20 text-white ring-1 ring-brand-500/60" : "bg-surface-950/70 text-slate-300 hover:bg-surface-800", " ").concat(role.delete ? "line-through opacity-50" : ""),
                                                        children: [
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                                className: "flex items-center gap-2",
                                                                children: [
                                                                    role.is_default ? /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$lock$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Lock$3e$__["Lock"], {
                                                                        className: "h-3.5 w-3.5 text-slate-600"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 704,
                                                                        columnNumber: 29
                                                                    }, this) : /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$grip$2d$vertical$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__GripVertical$3e$__["GripVertical"], {
                                                                        className: "h-3.5 w-3.5 cursor-grab text-slate-600"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 706,
                                                                        columnNumber: 29
                                                                    }, this),
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                                                        className: "h-2.5 w-2.5 rounded-full",
                                                                        style: {
                                                                            backgroundColor: (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$permissions$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["colorIntToHex"])(role.color || 0x94a3b8)
                                                                        }
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 708,
                                                                        columnNumber: 27
                                                                    }, this),
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                                                        className: "font-medium",
                                                                        children: role.name
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 712,
                                                                        columnNumber: 27
                                                                    }, this)
                                                                ]
                                                            }, void 0, true, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 702,
                                                                columnNumber: 25
                                                            }, this),
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                                className: "flex items-center gap-1.5 text-[10px] text-slate-500",
                                                                children: [
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                                                        children: [
                                                                            "pos:",
                                                                            role.position
                                                                        ]
                                                                    }, void 0, true, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 715,
                                                                        columnNumber: 27
                                                                    }, this),
                                                                    role.managed && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                                                        className: "rounded bg-slate-800 px-1.5 py-0.5 text-slate-400",
                                                                        children: "managed"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 717,
                                                                        columnNumber: 29
                                                                    }, this)
                                                                ]
                                                            }, void 0, true, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 714,
                                                                columnNumber: 25
                                                            }, this)
                                                        ]
                                                    }, rKey, true, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 683,
                                                        columnNumber: 23
                                                    }, this);
                                                })
                                            }, void 0, false, {
                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                lineNumber: 678,
                                                columnNumber: 17
                                            }, this)
                                        ]
                                    }, void 0, true, {
                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                        lineNumber: 663,
                                        columnNumber: 15
                                    }, this)
                                ]
                            }, void 0, true, {
                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                lineNumber: 454,
                                columnNumber: 11
                            }, this),
                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                className: "space-y-5 lg:col-span-7",
                                children: [
                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("section", {
                                        inert: controlsLocked,
                                        className: "rounded-xl border border-slate-800 bg-surface-900 p-5",
                                        children: [
                                            selectedCategory && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                className: "space-y-4",
                                                children: [
                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                        className: "flex items-center justify-between",
                                                        children: [
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("h2", {
                                                                className: "text-sm font-semibold text-white",
                                                                children: "Category Inspector"
                                                            }, void 0, false, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 736,
                                                                columnNumber: 21
                                                            }, this),
                                                            selectedCategory.id !== null && !selectedCategory.protected && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("button", {
                                                                type: "button",
                                                                onClick: ()=>updateCategory(nodeKey(selectedCategory), (c)=>({
                                                                            ...c,
                                                                            delete: !c.delete
                                                                        })),
                                                                className: "inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-950/40",
                                                                children: [
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$trash$2d$2$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Trash2$3e$__["Trash2"], {
                                                                        className: "h-3.5 w-3.5"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 748,
                                                                        columnNumber: 25
                                                                    }, this),
                                                                    selectedCategory.delete ? "Undo Delete" : "Mark for Purge"
                                                                ]
                                                            }, void 0, true, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 738,
                                                                columnNumber: 23
                                                            }, this)
                                                        ]
                                                    }, void 0, true, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 735,
                                                        columnNumber: 19
                                                    }, this),
                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                        children: [
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("label", {
                                                                className: "mb-1 block text-xs text-slate-400",
                                                                children: "Category Name"
                                                            }, void 0, false, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 755,
                                                                columnNumber: 21
                                                            }, this),
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("input", {
                                                                type: "text",
                                                                value: selectedCategory.name,
                                                                onChange: (e)=>updateCategory(nodeKey(selectedCategory), (c)=>({
                                                                            ...c,
                                                                            name: e.target.value
                                                                        })),
                                                                className: "w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white focus:border-brand-500 focus:outline-none"
                                                            }, void 0, false, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 756,
                                                                columnNumber: 21
                                                            }, this)
                                                        ]
                                                    }, void 0, true, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 754,
                                                        columnNumber: 19
                                                    }, this),
                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$components$2f$OverwriteEditor$2e$tsx__$5b$app$2d$client$5d$__$28$ecmascript$29$__["OverwriteEditor"], {
                                                        overwrites: selectedCategory.overwrites,
                                                        roles: tree.roles,
                                                        onChange: (next)=>updateCategory(nodeKey(selectedCategory), (c)=>({
                                                                    ...c,
                                                                    overwrites: next
                                                                }))
                                                    }, void 0, false, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 769,
                                                        columnNumber: 19
                                                    }, this)
                                                ]
                                            }, void 0, true, {
                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                lineNumber: 734,
                                                columnNumber: 17
                                            }, this),
                                            selectedChannel && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                className: "space-y-4",
                                                children: [
                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                        className: "flex items-center justify-between",
                                                        children: [
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("h2", {
                                                                className: "text-sm font-semibold text-white",
                                                                children: "Channel Inspector"
                                                            }, void 0, false, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 785,
                                                                columnNumber: 21
                                                            }, this),
                                                            selectedChannel.id !== null && !selectedChannel.protected && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("button", {
                                                                type: "button",
                                                                onClick: ()=>updateChannel(nodeKey(selectedChannel), (c)=>({
                                                                            ...c,
                                                                            delete: !c.delete
                                                                        })),
                                                                className: "inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-950/40",
                                                                children: [
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$trash$2d$2$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Trash2$3e$__["Trash2"], {
                                                                        className: "h-3.5 w-3.5"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 797,
                                                                        columnNumber: 25
                                                                    }, this),
                                                                    selectedChannel.delete ? "Undo Delete" : "Mark for Purge"
                                                                ]
                                                            }, void 0, true, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 787,
                                                                columnNumber: 23
                                                            }, this)
                                                        ]
                                                    }, void 0, true, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 784,
                                                        columnNumber: 19
                                                    }, this),
                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                        className: "grid gap-3 sm:grid-cols-2",
                                                        children: [
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                                children: [
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("label", {
                                                                        className: "mb-1 block text-xs text-slate-400",
                                                                        children: "Channel Name"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 805,
                                                                        columnNumber: 23
                                                                    }, this),
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("input", {
                                                                        type: "text",
                                                                        value: selectedChannel.name,
                                                                        onChange: (e)=>updateChannel(nodeKey(selectedChannel), (c)=>({
                                                                                    ...c,
                                                                                    name: e.target.value
                                                                                })),
                                                                        className: "w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white focus:border-brand-500 focus:outline-none"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 806,
                                                                        columnNumber: 23
                                                                    }, this)
                                                                ]
                                                            }, void 0, true, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 804,
                                                                columnNumber: 21
                                                            }, this),
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                                children: [
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("label", {
                                                                        className: "mb-1 block text-xs text-slate-400",
                                                                        children: "Channel Type"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 820,
                                                                        columnNumber: 23
                                                                    }, this),
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("select", {
                                                                        value: selectedChannel.type,
                                                                        disabled: selectedChannel.id !== null,
                                                                        onChange: (e)=>updateChannel(nodeKey(selectedChannel), (c)=>({
                                                                                    ...c,
                                                                                    type: e.target.value
                                                                                })),
                                                                        className: "w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white disabled:opacity-50",
                                                                        children: [
                                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("option", {
                                                                                value: "text",
                                                                                children: "Text"
                                                                            }, void 0, false, {
                                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                                lineNumber: 832,
                                                                                columnNumber: 25
                                                                            }, this),
                                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("option", {
                                                                                value: "voice",
                                                                                children: "Voice"
                                                                            }, void 0, false, {
                                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                                lineNumber: 833,
                                                                                columnNumber: 25
                                                                            }, this),
                                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("option", {
                                                                                value: "announcement",
                                                                                children: "Announcement"
                                                                            }, void 0, false, {
                                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                                lineNumber: 834,
                                                                                columnNumber: 25
                                                                            }, this),
                                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("option", {
                                                                                value: "stage",
                                                                                children: "Stage"
                                                                            }, void 0, false, {
                                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                                lineNumber: 835,
                                                                                columnNumber: 25
                                                                            }, this),
                                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("option", {
                                                                                value: "forum",
                                                                                children: "Forum"
                                                                            }, void 0, false, {
                                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                                lineNumber: 836,
                                                                                columnNumber: 25
                                                                            }, this)
                                                                        ]
                                                                    }, void 0, true, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 821,
                                                                        columnNumber: 23
                                                                    }, this)
                                                                ]
                                                            }, void 0, true, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 819,
                                                                columnNumber: 21
                                                            }, this)
                                                        ]
                                                    }, void 0, true, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 803,
                                                        columnNumber: 19
                                                    }, this),
                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                        children: [
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("label", {
                                                                className: "mb-1 block text-xs text-slate-400",
                                                                children: "Topic"
                                                            }, void 0, false, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 842,
                                                                columnNumber: 21
                                                            }, this),
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("input", {
                                                                type: "text",
                                                                value: (_selectedChannel_topic = selectedChannel.topic) !== null && _selectedChannel_topic !== void 0 ? _selectedChannel_topic : "",
                                                                onChange: (e)=>updateChannel(nodeKey(selectedChannel), (c)=>({
                                                                            ...c,
                                                                            topic: e.target.value || null
                                                                        })),
                                                                className: "w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white focus:border-brand-500 focus:outline-none"
                                                            }, void 0, false, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 843,
                                                                columnNumber: 21
                                                            }, this)
                                                        ]
                                                    }, void 0, true, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 841,
                                                        columnNumber: 19
                                                    }, this),
                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                        className: "flex flex-wrap items-center gap-4 text-xs",
                                                        children: [
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("label", {
                                                                className: "inline-flex items-center gap-2 text-slate-300",
                                                                children: [
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("input", {
                                                                        type: "checkbox",
                                                                        checked: selectedChannel.nsfw,
                                                                        onChange: (e)=>updateChannel(nodeKey(selectedChannel), (c)=>({
                                                                                    ...c,
                                                                                    nsfw: e.target.checked
                                                                                }))
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 858,
                                                                        columnNumber: 23
                                                                    }, this),
                                                                    "NSFW"
                                                                ]
                                                            }, void 0, true, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 857,
                                                                columnNumber: 21
                                                            }, this),
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("label", {
                                                                className: "inline-flex items-center gap-2 text-slate-300",
                                                                children: [
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                                                        children: "Slowmode (s):"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 871,
                                                                        columnNumber: 23
                                                                    }, this),
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("input", {
                                                                        type: "number",
                                                                        min: 0,
                                                                        max: 21600,
                                                                        value: selectedChannel.slowmode_delay,
                                                                        onChange: (e)=>updateChannel(nodeKey(selectedChannel), (c)=>({
                                                                                    ...c,
                                                                                    slowmode_delay: Math.max(0, Number(e.target.value) || 0)
                                                                                })),
                                                                        className: "w-20 rounded border border-slate-700 bg-surface-950 px-2 py-1 text-xs text-white"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 872,
                                                                        columnNumber: 23
                                                                    }, this)
                                                                ]
                                                            }, void 0, true, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 870,
                                                                columnNumber: 21
                                                            }, this)
                                                        ]
                                                    }, void 0, true, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 856,
                                                        columnNumber: 19
                                                    }, this),
                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$components$2f$OverwriteEditor$2e$tsx__$5b$app$2d$client$5d$__$28$ecmascript$29$__["OverwriteEditor"], {
                                                        overwrites: selectedChannel.overwrites,
                                                        roles: tree.roles,
                                                        onChange: (next)=>updateChannel(nodeKey(selectedChannel), (c)=>({
                                                                    ...c,
                                                                    overwrites: next
                                                                }))
                                                    }, void 0, false, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 888,
                                                        columnNumber: 19
                                                    }, this)
                                                ]
                                            }, void 0, true, {
                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                lineNumber: 783,
                                                columnNumber: 17
                                            }, this),
                                            selectedRole && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                className: "space-y-4",
                                                children: [
                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                        className: "flex items-center justify-between",
                                                        children: [
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("h2", {
                                                                className: "flex items-center gap-2 text-sm font-semibold text-white",
                                                                children: [
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$shield$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Shield$3e$__["Shield"], {
                                                                        className: "h-4 w-4 text-brand-400"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 905,
                                                                        columnNumber: 23
                                                                    }, this),
                                                                    "Role Inspector"
                                                                ]
                                                            }, void 0, true, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 904,
                                                                columnNumber: 21
                                                            }, this),
                                                            selectedRole.id !== null && !selectedRole.is_default && !selectedRole.managed && !selectedRole.protected && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("button", {
                                                                type: "button",
                                                                onClick: ()=>updateRole(nodeKey(selectedRole), (r)=>({
                                                                            ...r,
                                                                            delete: !r.delete
                                                                        })),
                                                                className: "inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-950/40",
                                                                children: [
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$lucide$2d$react$2f$dist$2f$esm$2f$icons$2f$trash$2d$2$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__$3c$export__default__as__Trash2$3e$__["Trash2"], {
                                                                        className: "h-3.5 w-3.5"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 922,
                                                                        columnNumber: 27
                                                                    }, this),
                                                                    selectedRole.delete ? "Undo Delete" : "Mark for Purge"
                                                                ]
                                                            }, void 0, true, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 912,
                                                                columnNumber: 25
                                                            }, this)
                                                        ]
                                                    }, void 0, true, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 903,
                                                        columnNumber: 19
                                                    }, this),
                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                        className: "grid gap-3 sm:grid-cols-2",
                                                        children: [
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                                children: [
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("label", {
                                                                        className: "mb-1 block text-xs text-slate-400",
                                                                        children: "Role Name"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 930,
                                                                        columnNumber: 23
                                                                    }, this),
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("input", {
                                                                        type: "text",
                                                                        disabled: selectedRole.is_default || selectedRole.managed,
                                                                        value: selectedRole.name,
                                                                        onChange: (e)=>updateRole(nodeKey(selectedRole), (r)=>({
                                                                                    ...r,
                                                                                    name: e.target.value
                                                                                })),
                                                                        className: "w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-xs text-white disabled:opacity-50"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 931,
                                                                        columnNumber: 23
                                                                    }, this)
                                                                ]
                                                            }, void 0, true, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 929,
                                                                columnNumber: 21
                                                            }, this),
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                                children: [
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("label", {
                                                                        className: "mb-1 block text-xs text-slate-400",
                                                                        children: "Color"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 945,
                                                                        columnNumber: 23
                                                                    }, this),
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("input", {
                                                                        type: "color",
                                                                        disabled: selectedRole.is_default || selectedRole.managed,
                                                                        value: (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$permissions$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["colorIntToHex"])(selectedRole.color),
                                                                        onChange: (e)=>updateRole(nodeKey(selectedRole), (r)=>({
                                                                                    ...r,
                                                                                    color: (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$permissions$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["hexToColorInt"])(e.target.value)
                                                                                })),
                                                                        className: "h-9 w-full cursor-pointer rounded-lg border border-slate-700 bg-surface-950 p-1 disabled:opacity-50"
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 946,
                                                                        columnNumber: 23
                                                                    }, this)
                                                                ]
                                                            }, void 0, true, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 944,
                                                                columnNumber: 21
                                                            }, this)
                                                        ]
                                                    }, void 0, true, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 928,
                                                        columnNumber: 19
                                                    }, this),
                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                        className: "flex gap-5 text-xs text-slate-300",
                                                        children: [
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("label", {
                                                                className: "inline-flex items-center gap-2",
                                                                children: [
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("input", {
                                                                        type: "checkbox",
                                                                        disabled: selectedRole.is_default || selectedRole.managed,
                                                                        checked: selectedRole.hoist,
                                                                        onChange: (e)=>updateRole(nodeKey(selectedRole), (r)=>({
                                                                                    ...r,
                                                                                    hoist: e.target.checked
                                                                                }))
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 963,
                                                                        columnNumber: 23
                                                                    }, this),
                                                                    "Display separately (Hoist)"
                                                                ]
                                                            }, void 0, true, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 962,
                                                                columnNumber: 21
                                                            }, this),
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("label", {
                                                                className: "inline-flex items-center gap-2",
                                                                children: [
                                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("input", {
                                                                        type: "checkbox",
                                                                        disabled: selectedRole.is_default || selectedRole.managed,
                                                                        checked: selectedRole.mentionable,
                                                                        onChange: (e)=>updateRole(nodeKey(selectedRole), (r)=>({
                                                                                    ...r,
                                                                                    mentionable: e.target.checked
                                                                                }))
                                                                    }, void 0, false, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 977,
                                                                        columnNumber: 23
                                                                    }, this),
                                                                    "Mentionable"
                                                                ]
                                                            }, void 0, true, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 976,
                                                                columnNumber: 21
                                                            }, this)
                                                        ]
                                                    }, void 0, true, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 961,
                                                        columnNumber: 19
                                                    }, this),
                                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                        children: [
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("h4", {
                                                                className: "mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400",
                                                                children: "Role Permissions (BigInt Bitmask)"
                                                            }, void 0, false, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 993,
                                                                columnNumber: 21
                                                            }, this),
                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                                className: "grid gap-2 sm:grid-cols-2",
                                                                children: __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$permissions$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["PERMISSION_FLAGS"].map((flag)=>{
                                                                    const enabled = (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$permissions$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["hasBit"])(selectedRole.permissions, flag.bit);
                                                                    return /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("label", {
                                                                        className: "flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 bg-surface-950/70 px-3 py-2 text-xs",
                                                                        children: [
                                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("span", {
                                                                                className: "text-slate-200",
                                                                                children: flag.label
                                                                            }, void 0, false, {
                                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                                lineNumber: 1004,
                                                                                columnNumber: 29
                                                                            }, this),
                                                                            /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("input", {
                                                                                type: "checkbox",
                                                                                disabled: selectedRole.managed,
                                                                                checked: enabled,
                                                                                onChange: ()=>updateRole(nodeKey(selectedRole), (r)=>({
                                                                                            ...r,
                                                                                            permissions: (0, __TURBOPACK__imported__module__$5b$project$5d2f$src$2f$lib$2f$permissions$2e$ts__$5b$app$2d$client$5d$__$28$ecmascript$29$__["toggleBit"])(r.permissions, flag.bit)
                                                                                        }))
                                                                            }, void 0, false, {
                                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                                lineNumber: 1005,
                                                                                columnNumber: 29
                                                                            }, this)
                                                                        ]
                                                                    }, flag.key, true, {
                                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                        lineNumber: 1000,
                                                                        columnNumber: 27
                                                                    }, this);
                                                                })
                                                            }, void 0, false, {
                                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                                lineNumber: 996,
                                                                columnNumber: 21
                                                            }, this)
                                                        ]
                                                    }, void 0, true, {
                                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                        lineNumber: 992,
                                                        columnNumber: 19
                                                    }, this)
                                                ]
                                            }, void 0, true, {
                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                lineNumber: 902,
                                                columnNumber: 17
                                            }, this),
                                            !selectedCategory && !selectedChannel && !selectedRole && /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])("div", {
                                                className: "py-10 text-center text-xs text-slate-500",
                                                children: "Select any category, channel, or role from the left panel to inspect properties and edit BigInt permission overwrites."
                                            }, void 0, false, {
                                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                                lineNumber: 1025,
                                                columnNumber: 17
                                            }, this)
                                        ]
                                    }, void 0, true, {
                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                        lineNumber: 732,
                                        columnNumber: 13
                                    }, this),
                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$components$2f$DeployConsole$2e$tsx__$5b$app$2d$client$5d$__$28$ecmascript$29$__["DeployConsole"], {
                                        guildId: tree.guild_id,
                                        jobId: (_activeJob_jobId = activeJob === null || activeJob === void 0 ? void 0 : activeJob.jobId) !== null && _activeJob_jobId !== void 0 ? _activeJob_jobId : null,
                                        wsPath: (_activeJob_wsUrl = activeJob === null || activeJob === void 0 ? void 0 : activeJob.wsUrl) !== null && _activeJob_wsUrl !== void 0 ? _activeJob_wsUrl : null,
                                        backendToken: backendToken,
                                        onJobComplete: handleJobComplete
                                    }, void 0, false, {
                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                        lineNumber: 1032,
                                        columnNumber: 13
                                    }, this),
                                    /*#__PURE__*/ (0, __TURBOPACK__imported__module__$5b$project$5d2f$node_modules$2f$next$2f$dist$2f$compiled$2f$react$2f$jsx$2d$dev$2d$runtime$2e$js__$5b$app$2d$client$5d$__$28$ecmascript$29$__["jsxDEV"])(__TURBOPACK__imported__module__$5b$project$5d2f$src$2f$components$2f$SnapshotHistory$2e$tsx__$5b$app$2d$client$5d$__$28$ecmascript$29$__["SnapshotHistory"], {
                                        snapshots: snapshots,
                                        disabled: controlsLocked,
                                        busySnapshotId: busySnapshotId,
                                        onRollback: handleRollback
                                    }, void 0, false, {
                                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                                        lineNumber: 1040,
                                        columnNumber: 13
                                    }, this)
                                ]
                            }, void 0, true, {
                                fileName: "[project]/src/components/GuildWorkspace.tsx",
                                lineNumber: 731,
                                columnNumber: 11
                            }, this)
                        ]
                    }, void 0, true, {
                        fileName: "[project]/src/components/GuildWorkspace.tsx",
                        lineNumber: 452,
                        columnNumber: 9
                    }, this)
                ]
            }, void 0, true, {
                fileName: "[project]/src/components/GuildWorkspace.tsx",
                lineNumber: 439,
                columnNumber: 7
            }, this)
        ]
    }, void 0, true, {
        fileName: "[project]/src/components/GuildWorkspace.tsx",
        lineNumber: 375,
        columnNumber: 5
    }, this);
}
_s(GuildWorkspace, "sFOVLrkN07CzkyIMMWkHhBkLDn4=");
_c1 = GuildWorkspace;
var _c, _c1;
__turbopack_context__.k.register(_c, "ChannelIcon");
__turbopack_context__.k.register(_c1, "GuildWorkspace");
if (typeof globalThis.$RefreshHelpers$ === 'object' && globalThis.$RefreshHelpers !== null) {
    __turbopack_context__.k.registerExports(__turbopack_context__.m, globalThis.$RefreshHelpers$);
}
}),
]);

//# sourceMappingURL=src_9f3e8967._.js.map