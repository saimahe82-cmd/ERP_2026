// Express "trust proxy" value derived from the TRUST_PROXY env var.
//
// The per-IP rate limiters read req.ip, which is the socket address unless
// Express is told to trust a proxy. Behind a reverse proxy every request would
// otherwise share the proxy's address and land in one bucket.
//
// Unset            -> false : direct connections. X-Forwarded-For is ignored,
//                             so a client cannot spoof its address.
// "1", "2", ...    -> that many proxy hops in front of the app
// "true" / "false" -> boolean (true trusts every hop; only for a locked-down
//                     network you fully control)
// anything else    -> passed through as an Express address list, e.g. "loopback"
//                     or "10.0.0.0/8,172.16.0.0/12"
function parseTrustProxy(raw) {
    if (raw === undefined || raw === null || String(raw).trim() === '') return false;

    const value = String(raw).trim();
    const lower = value.toLowerCase();
    if (lower === 'true') return true;
    if (lower === 'false') return false;
    if (/^\d+$/.test(value)) return Number(value);
    return value;
}

module.exports = { parseTrustProxy };
