<?php

/** Login admin. Pengunjung tanpa login hanya bisa melihat. */

function start_session(): void
{
    ini_set('session.use_strict_mode', '1');
    session_set_cookie_params(['path' => '/', 'httponly' => true, 'samesite' => 'Lax']);
    session_start();
}

function admin_password_hash(PDO $pdo): ?string
{
    $hash = $pdo->query("SELECT value FROM app_meta WHERE name = 'admin_password_hash'")->fetchColumn();

    return $hash === false ? null : $hash;
}

function set_admin_password(PDO $pdo, string $password): void
{
    $pdo->prepare("REPLACE INTO app_meta (name, value) VALUES ('admin_password_hash', ?)")
        ->execute([password_hash($password, PASSWORD_DEFAULT)]);
}

/** Sesi terikat ke kata sandi saat login: ganti kata sandi = semua admin otomatis keluar. */
function is_admin(PDO $pdo): bool
{
    $hash = admin_password_hash($pdo);

    return $hash !== null && hash_equals(hash('sha256', $hash), (string) ($_SESSION['admin'] ?? ''));
}

function login_admin(PDO $pdo, string $password): bool
{
    $hash = admin_password_hash($pdo);
    if ($hash === null || !password_verify($password, $hash)) {
        sleep(1); // memperlambat tebak-tebakan kata sandi

        return false;
    }
    session_regenerate_id(true);
    $_SESSION['admin'] = hash('sha256', $hash);

    return true;
}

/** Mengganti kata sandi bila kata sandi lama benar. Sesi ini tetap masuk; sesi di perangkat lain otomatis keluar. */
function change_admin_password(PDO $pdo, string $current, string $new): bool
{
    $hash = admin_password_hash($pdo);
    if ($hash === null || !password_verify($current, $hash)) {
        sleep(1);

        return false;
    }
    set_admin_password($pdo, $new);
    session_regenerate_id(true);
    $_SESSION['admin'] = hash('sha256', admin_password_hash($pdo));

    return true;
}

function logout_admin(): void
{
    unset($_SESSION['admin']);
    session_regenerate_id(true);
}
