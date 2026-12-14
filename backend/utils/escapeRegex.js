// Escape user text for safe embedding in a RegExp (department/register
// searches). Single copy shared by the controllers that build regexes
// from request input.
function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { escapeRegex };
