<?php
// Membuat atau mengganti kata sandi admin. Hanya bisa dijalankan dari Terminal:
//   /Applications/XAMPP/xamppfiles/bin/php tools/set-admin.php

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require __DIR__ . '/../lib/db.php';
require __DIR__ . '/../lib/auth.php';

function ask_password(string $prompt): string
{
    $hide = DIRECTORY_SEPARATOR === '/' && stream_isatty(STDIN);
    echo $prompt;
    if ($hide) {
        shell_exec('stty -echo');
    }
    $line = fgets(STDIN);
    if ($hide) {
        shell_exec('stty echo');
        echo "\n";
    }

    return rtrim((string) $line, "\r\n");
}

$password = ask_password('Kata sandi admin baru (minimal 8 karakter): ');
if (strlen($password) < 8 || strlen($password) > 72) {
    fwrite(STDERR, "Gagal: kata sandi harus 8 sampai 72 karakter.\n");
    exit(1);
}
if (ask_password('Ulangi kata sandi: ') !== $password) {
    fwrite(STDERR, "Gagal: kedua kata sandi tidak sama.\n");
    exit(1);
}

$pdo = db_connect();
set_admin_password($pdo, $password);
clear_login_failures($pdo, true); // sekalian membuka semua blokir login
echo "Kata sandi admin tersimpan.\n";
