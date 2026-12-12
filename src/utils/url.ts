const ABSOLUTE_SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const DUMMY_ORIGIN = "http://pixi-live2d.local";

/**
 * Resolves a relative URL/path against a base URL/path.
 *
 * This is a small replacement for Pixi v7's deprecated `utils.url.resolve`.
 * Absolute URLs (`https:`, `blob:`, `data:`, etc.) are returned as full URLs. Otherwise it
 * intentionally preserves "path-like" inputs by returning a path instead of a full URL with an
 * origin: scheme-relative inputs (`//host/...`) stay scheme-relative, rooted inputs
 * (`/foo/bar.json`) stay rooted, and relative inputs stay relative.
 */
export function resolveUrl(base: string, path: string): string {
    if (ABSOLUTE_SCHEME.test(path)) {
        return new URL(path).toString();
    }

    if (ABSOLUTE_SCHEME.test(base)) {
        return new URL(path, base).toString();
    }

    // A synthetic root would clamp leading ".." segments. Give relative paths
    // enough directory depth to preserve every traversal, then strip the padding.
    const relative = !base.startsWith("/") && !path.startsWith("/");
    const parts = relative ? [base, path].flatMap((value) => value.split(/[\\/]/)) : [];
    const depth = parts.length;
    let marker = "_";
    while (parts.includes(marker)) marker += "_";
    const origin = DUMMY_ORIGIN + "/" + (marker + "/").repeat(depth);
    const resolved = new URL(path, new URL(base, origin));
    const resolvedPath = `${resolved.pathname}${resolved.search}${resolved.hash}`;

    if (base.startsWith("//") || path.startsWith("//")) {
        return `//${resolved.host}${resolvedPath}`;
    }

    if (base.startsWith("/") || path.startsWith("/")) {
        return resolvedPath;
    }

    const segments = resolved.pathname.slice(1).split("/");
    let kept = 0;
    while (kept < depth && segments[kept] === marker) kept++;
    return (
        "../".repeat(depth - kept) +
        segments.slice(kept).join("/") +
        resolved.search +
        resolved.hash
    );
}

/**
 * Normalizes a raw file path (e.g. an uploaded file's `webkitRelativePath` or a ZIP entry name)
 * into the same form that {@link resolveUrl} produces, so both can be compared directly.
 */
export function normalizePath(path: string): string {
    return resolveUrl("", path);
}
