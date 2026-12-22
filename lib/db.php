<?php

function db_connect(): PDO
{
    // Di hosting, pengaturan dibaca dari db-config.php di luar folder web agar tidak terhapus saat deploy.
    $file = dirname(__DIR__, 2) . '/db-config.php';
    $config = is_file($file) ? require $file : [];
    $setting = fn (string $key, string $default) => $config[$key] ?? (getenv($key) ?: $default);

    $host = $setting('DB_HOST', 'localhost');
    $name = $setting('DB_NAME', 'silsilah_bani');

    $pdo = new PDO(
        "mysql:host={$host};dbname={$name};charset=utf8mb4",
        $setting('DB_USER', 'root'),
        $setting('DB_PASSWORD', ''),
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]
    );
    ensure_schema($pdo);

    return $pdo;
}

function table_exists(PDO $pdo, string $table): bool
{
    $statement = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?'
    );
    $statement->execute([$table]);

    return (int) $statement->fetchColumn() > 0;
}

function schema_is_current(PDO $pdo): bool
{
    return table_exists($pdo, 'app_meta')
        && $pdo->query("SELECT value FROM app_meta WHERE name = 'schema_version'")->fetchColumn() === '3';
}

/**
 * Membuat tabel versi 4 dan, sekali saja, menyalin isi tabel lama (family_members).
 * Tabel lama tidak diubah maupun dihapus.
 */
function ensure_schema(PDO $pdo): void
{
    if (schema_is_current($pdo)) {
        return;
    }

    $pdo->query("SELECT GET_LOCK('silsilah_migrasi', 15)")->fetchColumn();
    try {
        if (schema_is_current($pdo)) {
            return;
        }

        foreach (explode(';', file_get_contents(__DIR__ . '/../schema.sql')) as $sql) {
            if (stripos(trim($sql), 'CREATE TABLE') === 0) {
                $pdo->exec($sql);
            }
        }

        $pdo->beginTransaction();
        if (table_exists($pdo, 'family_members') && !$pdo->query('SELECT COUNT(*) FROM persons')->fetchColumn()) {
            $pdo->exec(
                'INSERT INTO persons (id, full_name, gender, birth_date, birth_place, is_deceased, death_date, notes, created_at, updated_at)
                 SELECT id, full_name, gender, birth_date, birth_place, death_date IS NOT NULL, death_date, notes, created_at, updated_at
                 FROM family_members'
            );
            $pdo->exec(
                'UPDATE persons p JOIN family_members f ON f.id = p.id
                 SET p.father_id = f.father_id, p.mother_id = f.mother_id, p.updated_at = f.updated_at'
            );
            $pdo->exec(
                'INSERT INTO marriages (person1_id, person2_id)
                 SELECT DISTINCT LEAST(id, spouse_id), GREATEST(id, spouse_id)
                 FROM family_members WHERE spouse_id IS NOT NULL AND spouse_id <> id'
            );
        }
        $pdo->exec("REPLACE INTO app_meta (name, value) VALUES ('schema_version', '3')");
        $pdo->commit();
    } finally {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        $pdo->query("SELECT RELEASE_LOCK('silsilah_migrasi')")->fetchColumn();
    }
}

function fetch_data(PDO $pdo): array
{
    $members = $pdo->query(
        'SELECT id, full_name, nickname, gender, birth_date, birth_place, is_deceased, death_date, burial_place,
                father_id, mother_id, birth_order, occupation, city, notes, photo_version
         FROM persons ORDER BY id'
    )->fetchAll();
    $marriages = $pdo->query(
        'SELECT person1_id, person2_id, status, marriage_date FROM marriages ORDER BY id'
    )->fetchAll();

    return ['members' => $members, 'marriages' => $marriages];
}
