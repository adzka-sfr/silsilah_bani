<?php
require __DIR__ . '/lib/db.php';
require __DIR__ . '/lib/auth.php';
start_session();

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

/** Kesalahan yang pesannya aman ditampilkan ke pengguna. */
class InputError extends RuntimeException
{
    public ?string $field;

    public function __construct(string $message, ?string $field = null)
    {
        parent::__construct($message);
        $this->field = $field;
    }
}

function respond(array $payload, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function text_length(string $value): int
{
    return function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : strlen($value);
}

function read_text(array $input, string $key, int $max, string $label): ?string
{
    $value = $input[$key] ?? '';
    if (!is_string($value)) {
        throw new InputError("$label tidak valid.", $key);
    }
    $value = trim($value);
    if (text_length($value) > $max) {
        throw new InputError("$label maksimal $max karakter.", $key);
    }

    return $value === '' ? null : $value;
}

function read_date(array $input, string $key, string $label): ?string
{
    $value = read_text($input, $key, 10, $label);
    if ($value === null) {
        return null;
    }
    $date = DateTime::createFromFormat('!Y-m-d', $value);
    if (!$date || $date->format('Y-m-d') !== $value) {
        throw new InputError("$label tidak valid.", $key);
    }
    if ($date > new DateTime('tomorrow')) {
        throw new InputError("$label tidak boleh di masa depan.", $key);
    }

    return $value;
}

function read_id(array $input, string $key): ?int
{
    $value = $input[$key] ?? null;
    if ($value === null || $value === '') {
        return null;
    }
    $id = filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if ($id === false) {
        throw new InputError('Pilihan hubungan keluarga tidak valid.', $key);
    }

    return $id;
}

/** Tidak boleh ada orang yang menjadi leluhur bagi dirinya sendiri. */
function assert_no_cycle(PDO $pdo): void
{
    $parents = [];
    foreach ($pdo->query('SELECT id, father_id, mother_id FROM persons') as $row) {
        $parents[(int) $row['id']] = array_filter([(int) $row['father_id'], (int) $row['mother_id']]);
    }

    $state = [];
    $visit = function (int $id) use (&$visit, &$state, $parents): void {
        if (($state[$id] ?? 0) === 2) {
            return;
        }
        if (($state[$id] ?? 0) === 1) {
            throw new InputError('Hubungan orang tua tidak boleh berputar: seseorang tidak bisa menjadi leluhur dirinya sendiri.');
        }
        $state[$id] = 1;
        foreach ($parents[$id] ?? [] as $parentId) {
            $visit($parentId);
        }
        $state[$id] = 2;
    };

    foreach (array_keys($parents) as $id) {
        $visit($id);
    }
}

/** Mengubah data URL foto menjadi byte JPEG yang sudah diperiksa. */
function read_photo(string $dataUrl): string
{
    $prefix = 'data:image/jpeg;base64,';
    $binary = strncmp($dataUrl, $prefix, strlen($prefix)) === 0
        ? base64_decode(substr($dataUrl, strlen($prefix)), true)
        : false;
    $info = $binary === false ? false : @getimagesizefromstring($binary);
    if (!$info || $info[2] !== IMAGETYPE_JPEG || $info[0] > 1000 || $info[1] > 1000 || strlen($binary) > 500000) {
        throw new InputError('Foto tidak valid atau terlalu besar.', 'photo');
    }

    return $binary;
}

function save_member(PDO $pdo, array $input): int
{
    $id = read_id($input, 'id');
    $name = read_text($input, 'full_name', 160, 'Nama');
    $nickname = read_text($input, 'nickname', 60, 'Nama panggilan');
    $gender = $input['gender'] ?? '';
    $birth = read_date($input, 'birth_date', 'Tanggal lahir');
    $birthPlace = read_text($input, 'birth_place', 120, 'Tempat lahir');
    $death = read_date($input, 'death_date', 'Tanggal wafat');
    $deceased = !empty($input['is_deceased']) || $death !== null;
    $burial = $deceased ? read_text($input, 'burial_place', 160, 'Lokasi makam') : null;
    $fatherId = read_id($input, 'father_id');
    $motherId = read_id($input, 'mother_id');
    $birthOrder = ($input['birth_order'] ?? '') === '' ? null : filter_var($input['birth_order'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 40]]);
    $occupation = read_text($input, 'occupation', 120, 'Pekerjaan');
    $city = read_text($input, 'city', 120, 'Domisili');
    $notes = read_text($input, 'notes', 2000, 'Catatan');
    $childId = $id ? null : read_id($input, 'link_child');

    if ($name === null) {
        throw new InputError('Nama wajib diisi.', 'full_name');
    }
    if (!in_array($gender, ['L', 'P'], true)) {
        throw new InputError('Pilih jenis kelamin.', 'gender');
    }
    if ($birth && $death && $death < $birth) {
        throw new InputError('Tanggal wafat tidak boleh sebelum tanggal lahir.', 'death_date');
    }
    if ($birthOrder === false) {
        throw new InputError('Urutan anak harus angka 1 sampai 40.', 'birth_order');
    }
    if ($id && in_array($id, [$fatherId, $motherId], true)) {
        throw new InputError('Seseorang tidak bisa menjadi orang tua dirinya sendiri.');
    }

    $find = $pdo->prepare('SELECT * FROM persons WHERE id = ? FOR UPDATE');
    $lookup = function (?int $memberId, string $field) use ($find): ?array {
        if (!$memberId) {
            return null;
        }
        $find->execute([$memberId]);
        $row = $find->fetch();
        if (!$row) {
            throw new InputError('Anggota yang dipilih tidak ditemukan. Muat ulang halaman.', $field);
        }

        return $row;
    };

    $current = $lookup($id, 'id');
    $father = $lookup($fatherId, 'father_id');
    $mother = $lookup($motherId, 'mother_id');
    $child = $lookup($childId, 'link_child');

    if ($father && $father['gender'] !== 'L') {
        throw new InputError('Ayah harus anggota laki-laki.', 'father_id');
    }
    if ($mother && $mother['gender'] !== 'P') {
        throw new InputError('Ibu harus anggota perempuan.', 'mother_id');
    }
    if ($id) {
        $column = $gender === 'L' ? 'mother_id' : 'father_id';
        $used = $pdo->prepare("SELECT COUNT(*) FROM persons WHERE $column = ?");
        $used->execute([$id]);
        if ((int) $used->fetchColumn() > 0) {
            throw new InputError('Jenis kelamin tidak bisa diubah karena orang ini sudah tercatat sebagai ' . ($gender === 'L' ? 'ibu.' : 'ayah.'), 'gender');
        }
    }

    $childColumn = $gender === 'L' ? 'father_id' : 'mother_id';
    if ($child && $child[$childColumn]) {
        throw new InputError($child['full_name'] . ' sudah memiliki ' . ($gender === 'L' ? 'ayah.' : 'ibu.'), 'gender');
    }

    $marriages = [];
    foreach (is_array($input['marriages'] ?? null) ? $input['marriages'] : [] as $marriage) {
        if (!is_array($marriage) || !($partnerId = read_id($marriage, 'partner_id'))) {
            continue;
        }
        $partner = $lookup($partnerId, 'marriages');
        if ($partnerId === $id || $partner['gender'] === $gender) {
            throw new InputError('Pasangan harus anggota lain dengan jenis kelamin berbeda.', 'marriages');
        }
        $marriages[$partnerId] = [
            ($marriage['status'] ?? '') === 'cerai' ? 'cerai' : 'menikah',
            read_date($marriage, 'marriage_date', 'Tanggal menikah'),
        ];
    }

    $values = [$name, $nickname, $gender, $birth, $birthPlace, (int) $deceased, $death, $burial, $fatherId, $motherId, $birthOrder, $occupation, $city, $notes];
    if ($current) {
        $pdo->prepare(
            'UPDATE persons SET full_name = ?, nickname = ?, gender = ?, birth_date = ?, birth_place = ?, is_deceased = ?,
             death_date = ?, burial_place = ?, father_id = ?, mother_id = ?, birth_order = ?, occupation = ?, city = ?,
             notes = ? WHERE id = ?'
        )->execute([...$values, $id]);
    } else {
        $pdo->prepare(
            'INSERT INTO persons (full_name, nickname, gender, birth_date, birth_place, is_deceased, death_date,
             burial_place, father_id, mother_id, birth_order, occupation, city, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute($values);
        $id = (int) $pdo->lastInsertId();
    }

    $pdo->prepare('DELETE FROM marriages WHERE person1_id = ? OR person2_id = ?')->execute([$id, $id]);
    $insertMarriage = $pdo->prepare('INSERT INTO marriages (person1_id, person2_id, status, marriage_date) VALUES (?, ?, ?, ?)');
    foreach ($marriages as $partnerId => [$status, $date]) {
        $insertMarriage->execute([min($id, $partnerId), max($id, $partnerId), $status, $date]);
    }

    // photo: tidak dikirim = tetap, "" = hapus, data URL = ganti.
    if (isset($input['photo']) && is_string($input['photo'])) {
        if ($input['photo'] === '') {
            $pdo->prepare('DELETE FROM person_photos WHERE person_id = ?')->execute([$id]);
            $pdo->prepare('UPDATE persons SET photo_version = NULL WHERE id = ?')->execute([$id]);
        } else {
            $pdo->prepare('REPLACE INTO person_photos (person_id, data) VALUES (?, ?)')
                ->execute([$id, read_photo($input['photo'])]);
            $pdo->prepare('UPDATE persons SET photo_version = ? WHERE id = ?')->execute([time(), $id]);
        }
    }

    if ($child) {
        $pdo->prepare("UPDATE persons SET $childColumn = ? WHERE id = ?")->execute([$id, $childId]);
    }

    assert_no_cycle($pdo);

    return $id;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(['ok' => false, 'error' => 'Metode tidak diizinkan.'], 405);
}
if (empty($_SESSION['csrf_token']) || !hash_equals($_SESSION['csrf_token'], $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) {
    respond(['ok' => false, 'error' => 'Sesi sudah berakhir. Muat ulang halaman lalu coba lagi.'], 403);
}

$input = json_decode(file_get_contents('php://input') ?: '', true);
if (!is_array($input)) {
    respond(['ok' => false, 'error' => 'Permintaan tidak valid.'], 400);
}

$pdo = null;
try {
    $pdo = db_connect();
    $action = $input['action'] ?? '';

    if ($action === 'login') {
        $password = $input['password'] ?? '';
        if (admin_password_hash($pdo) === null) {
            throw new InputError('Kata sandi admin belum dibuat. Jalankan tools/set-admin.php di Terminal.');
        }
        if (!is_string($password) || !login_admin($pdo, $password)) {
            throw new InputError('Kata sandi salah.', 'password');
        }
        respond(['ok' => true]);
    }
    if ($action === 'logout') {
        logout_admin();
        respond(['ok' => true]);
    }
    if (!is_admin($pdo)) {
        respond(['ok' => false, 'error' => 'Hanya admin yang bisa mengubah data. Muat ulang halaman lalu masuk sebagai admin.'], 403);
    }

    if ($action === 'change_password') {
        $current = $input['current_password'] ?? '';
        $new = $input['new_password'] ?? '';
        if (!is_string($current) || !is_string($new)) {
            throw new InputError('Permintaan tidak valid.');
        }
        if (strlen($new) < 8 || strlen($new) > 72) {
            throw new InputError('Kata sandi baru harus 8 sampai 72 karakter.', 'new_password');
        }
        if (!change_admin_password($pdo, $current, $new)) {
            throw new InputError('Kata sandi saat ini salah.', 'current_password');
        }
        respond(['ok' => true]);
    }

    $pdo->beginTransaction();

    switch ($action) {
        case 'save':
            $id = save_member($pdo, $input);
            break;
        case 'delete':
            $id = read_id($input, 'id');
            $delete = $pdo->prepare('DELETE FROM persons WHERE id = ?');
            $delete->execute([$id]);
            if ($delete->rowCount() === 0) {
                throw new InputError('Anggota tidak ditemukan. Muat ulang halaman.');
            }
            break;
        default:
            throw new InputError('Aksi tidak dikenal.');
    }

    $pdo->commit();
    respond(['ok' => true, 'id' => $id] + fetch_data($pdo));
} catch (InputError $error) {
    if ($pdo && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    respond(['ok' => false, 'error' => $error->getMessage(), 'field' => $error->field], 422);
} catch (Throwable $error) {
    if ($pdo && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('silsilah_bani: ' . $error->getMessage());
    respond(['ok' => false, 'error' => 'Data belum berhasil disimpan. Periksa koneksi database.'], 500);
}
