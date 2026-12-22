<?php
require __DIR__ . '/lib/db.php';
require __DIR__ . '/lib/http.php';
require __DIR__ . '/lib/auth.php';
require __DIR__ . '/lib/privacy.php';
send_security_headers();

$id = filter_input(INPUT_GET, 'id', FILTER_VALIDATE_INT);
$data = false;
if ($id) {
    try {
        $pdo = db_connect();
        $statement = $pdo->prepare(
            'SELECT p.birth_date, p.death_date, p.is_deceased, f.data
             FROM persons p JOIN person_photos f ON f.person_id = p.id WHERE p.id = ?'
        );
        $statement->execute([$id]);
        $row = $statement->fetch();
        if ($row) {
            if (isset($_COOKIE[session_name()])) {
                start_session(true);
            }
            // Foto anak di bawah 18 tahun hanya untuk admin.
            if (person_level($row) !== 'anak' || is_admin($pdo)) {
                $data = $row['data'];
            }
        }
    } catch (PDOException $exception) {
        error_log('silsilah_bani: ' . $exception->getMessage());
    }
}

if ($data === false) {
    http_response_code(404);
    exit;
}

header('Content-Type: image/jpeg');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: private, max-age=31536000, immutable');
echo $data;
