<?php
require __DIR__ . '/lib/db.php';
require __DIR__ . '/lib/http.php';
require __DIR__ . '/lib/auth.php';
require __DIR__ . '/lib/demo.php';
require __DIR__ . '/lib/privacy.php';
require __DIR__ . '/lib/cash.php';

$nonce = base64_encode(random_bytes(16));
send_security_headers($nonce);
header('Cache-Control: no-store');
start_session();

if (empty($_SESSION['csrf_token'])) {
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
}

$isDemo = isset($_GET['contoh']);
$data = ['members' => [], 'marriages' => []];
$cash = [];
$databaseError = false;
$isAdmin = false; // mode contoh selalu hanya-lihat

if ($isDemo) {
    $data = demo_data();
    $cash = demo_cash();
} else {
    try {
        $pdo = db_connect();
        $data = fetch_data($pdo);
        $cash = fetch_cash($pdo);
        $isAdmin = is_admin($pdo);
        if (!$isAdmin) {
            $data = mask_for_public($data);
        }
    } catch (PDOException $exception) {
        error_log('silsilah_bani: ' . $exception->getMessage());
        $databaseError = true;
    }
}

$appData = [
    'csrf' => $_SESSION['csrf_token'],
    'demo' => $isDemo,
    'admin' => $isAdmin,
    'masked' => !$isAdmin && !$isDemo, // data pribadi disamarkan untuk pengunjung
    'databaseError' => $databaseError,
    'cash' => $cash,
] + $data;

/** Tambahkan waktu ubah berkas supaya browser tidak memakai versi lama. */
function asset(string $path): string
{
    return $path . '?v=' . filemtime(__DIR__ . '/' . $path);
}
?>
<!DOCTYPE html>
<html lang="id">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#0f3b34">
    <meta name="robots" content="noindex, nofollow">
    <title>Silsilah Bani · Pohon Keluarga</title>
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='16' fill='%230f3b34'/%3E%3Cg fill='%23e8bf6a'%3E%3Cellipse cx='16' cy='9' rx='4' ry='6'/%3E%3Cellipse cx='16' cy='23' rx='4' ry='6'/%3E%3Cellipse cx='9' cy='16' rx='6' ry='4'/%3E%3Cellipse cx='23' cy='16' rx='6' ry='4'/%3E%3C/g%3E%3C/svg%3E">
    <script nonce="<?= $nonce ?>">
        try {
            const theme = localStorage.getItem('sb-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
            document.documentElement.dataset.theme = theme;
        } catch (e) {}
    </script>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="<?= asset('assets/css/app.css') ?>">
</head>

<body class="<?= $isAdmin ? 'is-admin' : '' ?>">
    <a class="skip-link" href="#main">Langsung ke isi</a>

    <header class="topbar">
        <a class="brand" href="#pohon">
            <span class="brand-mark" data-icon="kawung"></span>
            <span>
                <strong>Silsilah Bani</strong>
                <small>Merawat cerita, menyambung generasi</small>
            </span>
        </a>

        <nav class="tabs" aria-label="Menu utama">
            <a href="#pohon" data-view="pohon"><span data-icon="tree"></span>Pohon</a>
            <a href="#anggota" data-view="anggota"><span data-icon="people"></span>Anggota</a>
            <a href="#haul" data-view="haul"><span data-icon="calendar"></span>Haul</a>
            <a href="#kas" data-view="kas"><span data-icon="wallet"></span>Kas</a>
            <a href="#hubungan" data-view="hubungan"><span data-icon="link"></span>Hubungan</a>
        </nav>

        <div class="top-actions">
            <div class="global-search" id="global-search"></div>
            <button class="icon-btn" type="button" id="theme-toggle" aria-label="Ganti tema terang atau gelap" title="Ganti tema"><span data-icon="moon"></span></button>
            <button class="btn btn-gold" type="button" id="add-button"><span data-icon="plus"></span><span class="btn-label">Tambah anggota</span></button>
            <?php if ($isAdmin): ?>
                <button class="icon-btn" type="button" id="password-button" aria-label="Ganti kata sandi" title="Ganti kata sandi"><span data-icon="key"></span></button>
                <button class="icon-btn" type="button" id="logout-button" aria-label="Keluar dari mode admin" title="Keluar dari mode admin"><span data-icon="logout"></span></button>
            <?php elseif (!$isDemo): ?>
                <button class="icon-btn" type="button" id="login-button" aria-label="Masuk sebagai admin" title="Masuk sebagai admin"><span data-icon="lock"></span></button>
            <?php endif; ?>
        </div>
    </header>

    <?php if ($isDemo): ?>
        <div class="banner">Anda sedang melihat <strong>data contoh</strong> (keluarga rekaan). Tidak ada yang disimpan. <a href="?">Kembali ke keluarga saya</a></div>
    <?php elseif ($databaseError): ?>
        <div class="banner banner-warn" role="alert"><strong>Database belum siap.</strong> Nyalakan MySQL di XAMPP, impor <code>schema.sql</code>, lalu muat ulang halaman.</div>
    <?php endif; ?>

    <main id="main">
        <noscript><p class="banner banner-warn">Aplikasi ini memerlukan JavaScript.</p></noscript>

        <section class="view view-tree" id="view-pohon" aria-label="Pohon keluarga">
            <div class="viewport" id="viewport">
                <div class="world" id="world"></div>
            </div>
            <div class="gen-rail" id="gen-rail" aria-hidden="true"></div>

            <div class="tree-info" id="tree-info"></div>

            <div class="tree-tools" role="toolbar" aria-label="Kontrol pohon">
                <button type="button" data-tool="zoom-in" title="Perbesar" aria-label="Perbesar"><span data-icon="plus"></span></button>
                <button type="button" data-tool="zoom-out" title="Perkecil" aria-label="Perkecil"><span data-icon="minus"></span></button>
                <button type="button" data-tool="fit" title="Tampilkan semua" aria-label="Tampilkan semua"><span data-icon="fit"></span></button>
                <button type="button" data-tool="expand" title="Buka semua cabang" aria-label="Buka semua cabang"><span data-icon="expand"></span></button>
                <button type="button" data-tool="print" title="Cetak pohon" aria-label="Cetak pohon"><span data-icon="print"></span></button>
            </div>

            <p class="tree-hint">Geser untuk berpindah · Cubit atau Ctrl + gulir untuk zoom · Klik kartu untuk detail</p>
            <div class="empty" id="tree-empty" hidden></div>
        </section>

        <section class="view view-page" id="view-anggota" aria-label="Daftar anggota" hidden></section>
        <section class="view view-page" id="view-haul" aria-label="Haul keluarga" hidden></section>
        <section class="view view-page" id="view-kas" aria-label="Kas keluarga" hidden></section>
        <section class="view view-page" id="view-hubungan" aria-label="Cek hubungan keluarga" hidden></section>
    </main>

    <aside class="drawer" id="drawer" aria-label="Detail anggota" hidden></aside>

    <dialog class="modal" id="form-dialog" aria-labelledby="form-title"></dialog>
    <dialog class="modal modal-small" id="cash-dialog" aria-labelledby="cash-title"></dialog>
    <dialog class="modal modal-small" id="confirm-dialog" aria-labelledby="confirm-title"></dialog>
    <dialog class="lightbox" id="photo-dialog" aria-labelledby="photo-caption">
        <form method="dialog">
            <button class="icon-btn" aria-label="Tutup foto"><span data-icon="close"></span></button>
            <img alt="">
            <p id="photo-caption"></p>
        </form>
    </dialog>
    <dialog class="modal modal-small" id="login-dialog" aria-labelledby="login-title">
        <form method="dialog">
            <div class="modal-body">
                <h2 id="login-title">Masuk sebagai admin</h2>
                <p class="form-error" role="alert" hidden></p>
                <label class="field"><span>Kata sandi</span><input type="password" name="password" autocomplete="current-password" required></label>
            </div>
            <footer class="modal-foot"><button type="button" class="btn btn-text" data-cancel>Batal</button><button class="btn btn-primary">Masuk</button></footer>
        </form>
    </dialog>

    <dialog class="modal modal-small" id="password-dialog" aria-labelledby="password-title">
        <form method="dialog">
            <div class="modal-body">
                <h2 id="password-title">Ganti kata sandi</h2>
                <p class="form-error" role="alert" hidden></p>
                <div class="grid grid-one">
                    <label class="field"><span>Kata sandi saat ini</span><input type="password" name="current_password" autocomplete="current-password" required></label>
                    <label class="field"><span>Kata sandi baru <small class="muted">(8 sampai 72 karakter)</small></span><input type="password" name="new_password" autocomplete="new-password" minlength="8" maxlength="72" required></label>
                    <label class="field"><span>Ulangi kata sandi baru</span><input type="password" name="repeat_password" autocomplete="new-password" required></label>
                </div>
            </div>
            <footer class="modal-foot"><button type="button" class="btn btn-text" data-cancel>Batal</button><button class="btn btn-primary">Simpan kata sandi</button></footer>
        </form>
    </dialog>

    <div class="toasts" id="toasts" aria-live="polite"></div>

    <script type="application/json" id="app-data"><?= json_encode($appData, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE) ?></script>
    <script type="module" src="<?= asset('assets/js/app.js') ?>"></script>
</body>

</html>
