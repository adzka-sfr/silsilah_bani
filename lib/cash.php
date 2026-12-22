<?php

/** Kas keluarga: pemasukan dan pengeluaran. Semua orang boleh melihat; hanya admin yang boleh mencatat. */

const CASH_MAX_AMOUNT = 9999999999; // rupiah, tanpa pecahan

/** Seluruh catatan, dari yang terlama. Saldo tidak disimpan; selalu dihitung dari catatan. */
function fetch_cash(PDO $pdo): array
{
    $rows = $pdo->query(
        'SELECT id, entry_date, kind, amount, description, category, party FROM cash_entries ORDER BY entry_date, id'
    )->fetchAll();
    foreach ($rows as &$row) {
        $row['id'] = (int) $row['id'];
        $row['amount'] = (int) $row['amount'];
    }

    return $rows;
}

function read_amount(array $input): int
{
    $value = $input['amount'] ?? null;
    if (is_string($value) && preg_match('/^\d{1,10}$/', trim($value))) {
        $value = (int) trim($value);
    }
    if (!is_int($value) || $value < 1 || $value > CASH_MAX_AMOUNT) {
        throw new InputError('Jumlah harus angka rupiah bulat, antara 1 dan ' . number_format(CASH_MAX_AMOUNT, 0, ',', '.') . '.', 'amount');
    }

    return $value;
}

function save_cash(PDO $pdo, array $input): int
{
    $id = read_id($input, 'id');
    $kind = $input['kind'] ?? '';
    if (!in_array($kind, ['masuk', 'keluar'], true)) {
        throw new InputError('Pilih uang masuk atau uang keluar.', 'kind');
    }
    $amount = read_amount($input);
    $date = read_date($input, 'entry_date', 'Tanggal');
    $description = read_text($input, 'description', 200, 'Keterangan');
    $category = read_text($input, 'category', 60, 'Kategori');
    $party = read_text($input, 'party', 120, 'Dari/untuk');
    if ($date === null) {
        throw new InputError('Tanggal wajib diisi.', 'entry_date');
    }
    if ($description === null) {
        throw new InputError('Keterangan wajib diisi.', 'description');
    }

    if ($id) {
        $exists = $pdo->prepare('SELECT id FROM cash_entries WHERE id = ? FOR UPDATE');
        $exists->execute([$id]);
        if (!$exists->fetchColumn()) {
            throw new InputError('Catatan tidak ditemukan. Muat ulang halaman.');
        }
        $pdo->prepare('UPDATE cash_entries SET entry_date = ?, kind = ?, amount = ?, description = ?, category = ?, party = ? WHERE id = ?')
            ->execute([$date, $kind, $amount, $description, $category, $party, $id]);

        return $id;
    }

    $pdo->prepare('INSERT INTO cash_entries (entry_date, kind, amount, description, category, party) VALUES (?, ?, ?, ?, ?, ?)')
        ->execute([$date, $kind, $amount, $description, $category, $party]);

    return (int) $pdo->lastInsertId();
}

function delete_cash(PDO $pdo, array $input): int
{
    $id = read_id($input, 'id');
    $delete = $pdo->prepare('DELETE FROM cash_entries WHERE id = ?');
    $delete->execute([$id]);
    if (!$id || $delete->rowCount() === 0) {
        throw new InputError('Catatan tidak ditemukan. Muat ulang halaman.');
    }

    return $id;
}
