<?php
require __DIR__ . '/lib/db.php';

$id = filter_input(INPUT_GET, 'id', FILTER_VALIDATE_INT);
$data = false;
if ($id) {
    try {
        $statement = db_connect()->prepare('SELECT data FROM person_photos WHERE person_id = ?');
        $statement->execute([$id]);
        $data = $statement->fetchColumn();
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
