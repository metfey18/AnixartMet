const CODE_RE = /^[A-Z0-9]{4,8}$/;

function sanitizeInviteAddress(raw) {
    const val = String(raw || "").trim();
    if (!val || val.length > 256 || /[\s\u0000-\u001f]/.test(val)) return "";
    if (/^(https?|wss?):\/\//i.test(val)) {
        try {
            const parsed = new URL(val);
            if (!parsed.hostname) return "";
            return parsed.href.replace(/#.*$/, "");
        } catch {
            return "";
        }
    }
    if (/^[a-z0-9.-]+(:\d{2,5})?$/i.test(val)) {
        return val;
    }
    return "";
}

export function parseWtInvite(raw) {
    const text = String(raw || "").trim();
    if (!text) return null;

    if (/^anixartmet:\/\//i.test(text)) {
        try {
            const u = new URL(text);
            const rawAddr = u.searchParams.get("addr") || u.searchParams.get("url") || "";
            const rawCode = (u.searchParams.get("code") || u.hash.replace(/^#/, "") || "").trim().toUpperCase();
            const addr = sanitizeInviteAddress(rawAddr);
            if (addr && CODE_RE.test(rawCode)) {
                return { address: addr, roomCode: rawCode, fromDeepLink: true };
            }
        } catch {
            return null;
        }
        return null;
    }

    const hashIdx = text.lastIndexOf("#");
    if (hashIdx > 0 && hashIdx < text.length - 1) {
        const addr = sanitizeInviteAddress(text.slice(0, hashIdx));
        const code = text.slice(hashIdx + 1).trim().toUpperCase();
        if (addr && CODE_RE.test(code)) {
            return { address: addr, roomCode: code, fromDeepLink: false };
        }
    }

    return null;
}

export function buildWtDeepLink(address, roomCode) {
    const cleanAddr = sanitizeInviteAddress(address);
    const cleanCode = String(roomCode || "").trim().toUpperCase();
    if (!cleanAddr || !CODE_RE.test(cleanCode)) return "";
    return `anixartmet://wt?addr=${encodeURIComponent(cleanAddr)}&code=${encodeURIComponent(cleanCode)}`;
}
