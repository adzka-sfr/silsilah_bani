<?php

/** Pengaturan keamanan HTTP yang dipakai semua halaman. */

function is_https(): bool
{
    return ($_SERVER['HTTPS'] ?? '') === 'on' || strtolower($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
}

/**
 * Kirim header keamanan. $nonce hanya untuk halaman HTML yang memuat skrip inline;
 * tanpa $nonce, kebijakan paling ketat dipakai (cocok untuk JSON dan gambar).
 */
function send_security_headers(?string $nonce = null): void
{
    // Galat dicatat di log server, tidak pernah ditampilkan ke pengunjung.
    ini_set('display_errors', '0');
    ini_set('log_errors', '1');

    header_remove('X-Powered-By');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header('Referrer-Policy: same-origin');
    header('X-Robots-Tag: noindex, nofollow, noarchive');
    header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
    if (is_https()) {
        header('Strict-Transport-Security: max-age=31536000');
    }

    if ($nonce === null) {
        header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");

        return;
    }
    header('Content-Security-Policy: ' . implode('; ', [
        "default-src 'self'",
        "script-src 'self' 'nonce-{$nonce}'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", // 'unsafe-inline': kartu pohon memakai style="left:…"
        "font-src https://fonts.gstatic.com",
        "img-src 'self' data: blob:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
    ]));
}
