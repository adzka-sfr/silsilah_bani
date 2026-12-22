<?php

/** Login admin. Pengunjung tanpa login hanya bisa melihat. */

function start_session(bool $readOnly = false): void
{
    ini_set('session.use_strict_mode', '1');
    session_set_cookie_params(['path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => is_https()]);
    session_start($readOnly ? ['read_and_close' => true] : []);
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

const LOGIN_MAX_FAILURES = 5;
const LOGIN_BLOCK_MESSAGE = 'Terlalu banyak percobaan yang salah. Coba lagi dalam 15 menit.';

/** Alamat peminta. Sengaja tidak memakai X-Forwarded-For karena mudah dipalsukan. */
function client_ip(): string
{
    return substr($_SERVER['REMOTE_ADDR'] ?? 'cli', 0, 45);
}

/** Sudah terlalu banyak kata sandi salah dari alamat ini dalam 15 menit terakhir? */
function login_is_blocked(PDO $pdo): bool
{
    $count = $pdo->prepare('SELECT COUNT(*) FROM login_attempts WHERE ip = ? AND attempted_at > NOW() - INTERVAL 15 MINUTE');
    $count->execute([client_ip()]);

    return (int) $count->fetchColumn() >= LOGIN_MAX_FAILURES;
}

function record_login_failure(PDO $pdo): void
{
    $pdo->prepare('INSERT INTO login_attempts (ip) VALUES (?)')->execute([client_ip()]);
    $pdo->exec('DELETE FROM login_attempts WHERE attempted_at < NOW() - INTERVAL 1 DAY');
    sleep(1); // memperlambat tebak-tebakan kata sandi
}

function clear_login_failures(PDO $pdo, bool $everyone = false): void
{
    if ($everyone) {
        $pdo->exec('DELETE FROM login_attempts');
    } else {
        $pdo->prepare('DELETE FROM login_attempts WHERE ip = ?')->execute([client_ip()]);
    }
}

function login_admin(PDO $pdo, string $password): bool
{
    $hash = admin_password_hash($pdo);
    if ($hash === null || !password_verify($password, $hash)) {
        record_login_failure($pdo);

        return false;
    }
    clear_login_failures($pdo);
    session_regenerate_id(true);
    $_SESSION['admin'] = hash('sha256', $hash);

    return true;
}

/** Mengganti kata sandi bila kata sandi lama benar. Sesi ini tetap masuk; sesi di perangkat lain otomatis keluar. */
function change_admin_password(PDO $pdo, string $current, string $new): bool
{
    $hash = admin_password_hash($pdo);
    if ($hash === null || !password_verify($current, $hash)) {
        record_login_failure($pdo);

        return false;
    }
    clear_login_failures($pdo);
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
