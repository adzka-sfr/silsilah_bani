<?php

/** Keluarga rekaan untuk mode "lihat contoh". Tidak pernah ditulis ke database. */
function demo_data(): array
{
    // id, nama, L/P, lahir, wafat, ayah, ibu, pasangan, tempat, catatan
    $rows = [
        [1, 'H. Ahmad Sastrawijaya', 'L', '1925-03-14', '1998-08-02', null, null, 2, 'Surakarta', 'Guru ngaji dan petani. Perintis keluarga besar.'],
        [2, 'Hj. Siti Aminah', 'P', '1930-11-05', '2009-01-19', null, null, 1, 'Klaten', 'Dikenal dengan masakan garang asemnya.'],
        [3, 'Bambang Sastrawijaya', 'L', '1950-06-21', null, 1, 2, 4, 'Surakarta', 'Pensiunan pegawai kereta api.'],
        [4, 'Sri Wahyuni', 'P', '1954-01-09', null, null, null, 3, 'Yogyakarta', null],
        [5, 'Nur Hidayah', 'P', '1953-12-28', null, 1, 2, 6, 'Surakarta', 'Bidan desa.'],
        [6, 'Sutrisno', 'L', '1949-04-17', '2021-07-11', null, null, 5, 'Sragen', null],
        [7, 'Joko Susilo', 'L', '1958-09-30', null, 1, 2, 8, 'Surakarta', null],
        [8, 'Ratna Dewi', 'P', '1962-02-15', null, null, null, 7, 'Semarang', null],
        [9, 'Agus Prasetyo', 'L', '1976-08-17', null, 3, 4, 10, 'Jakarta', 'Arsitek.'],
        [10, 'Fitri Handayani', 'P', '1979-01-03', null, null, null, 9, 'Bandung', null],
        [11, 'Dewi Lestari', 'P', '1980-05-25', null, 3, 4, null, 'Yogyakarta', 'Dosen.'],
        [12, 'Rudi Hartono', 'L', '1975-10-12', null, 6, 5, 13, 'Sragen', null],
        [13, 'Maya Anggraini', 'P', '1978-12-23', null, null, null, 12, 'Solo', null],
        [14, 'Eko Nugroho', 'L', '1984-03-08', null, 7, 8, null, 'Semarang', null],
        [15, 'Rina Kusuma', 'P', '1987-07-19', null, 7, 8, 16, 'Semarang', null],
        [16, 'Fajar Ramadhan', 'L', '1985-05-02', null, null, null, 15, 'Surabaya', null],
        [17, 'Nabila Putri', 'P', '2004-12-30', null, 9, 10, null, 'Jakarta', 'Mahasiswi kedokteran.'],
        [18, 'Raka Aditya', 'L', '2008-02-11', null, 9, 10, null, 'Jakarta', null],
        [19, 'Dimas Saputra', 'L', '2002-09-14', null, 12, 13, null, 'Solo', null],
        [20, 'Alya Zahra', 'P', '2015-01-07', null, 16, 15, null, 'Surabaya', null],
        [21, 'Bima Sakti', 'L', '2018-06-06', null, 16, 15, null, 'Surabaya', null],
    ];
    $occupations = [3 => 'Pensiunan', 9 => 'Arsitek', 11 => 'Dosen', 12 => 'Wiraswasta', 14 => 'Petani', 17 => 'Mahasiswi'];
    $nicknames = [1 => 'Mbah Mad', 2 => 'Mbah Minah', 3 => 'Pak Bambang', 9 => 'Agus', 17 => 'Bila'];

    $members = [];
    $marriages = [];
    foreach ($rows as [$id, $name, $gender, $birth, $death, $father, $mother, $spouse, $place, $notes]) {
        $members[] = [
            'id' => $id, 'full_name' => $name, 'nickname' => $nicknames[$id] ?? null, 'gender' => $gender,
            'birth_date' => $birth, 'birth_place' => $place, 'is_deceased' => $death ? 1 : 0, 'death_date' => $death,
            'burial_place' => $death ? 'TPU Bonoloyo, Surakarta' : null, 'father_id' => $father, 'mother_id' => $mother,
            'birth_order' => null, 'occupation' => $occupations[$id] ?? null, 'city' => $death ? null : $place,
            'notes' => $notes, 'photo_version' => null,
        ];
        if ($spouse && $id < $spouse) {
            $marriages[] = [
                'person1_id' => $id, 'person2_id' => $spouse, 'status' => 'menikah',
                'marriage_date' => $id === 1 ? '1948-06-10' : ($id === 9 ? '2002-12-27' : null),
            ];
        }
    }

    return ['members' => $members, 'marriages' => $marriages];
}

/** Contoh buku kas untuk mode "lihat contoh". Tanggalnya dihitung mundur dari hari ini. */
function demo_cash(): array
{
    // hari lalu, masuk/keluar, jumlah, keterangan, kategori, dari/untuk
    $rows = [
        [200, 'masuk', 1500000, 'Saldo awal kas keluarga', 'Saldo awal', null],
        [170, 'masuk', 100000, 'Iuran bulanan', 'Iuran', 'Keluarga Bp. Bambang'],
        [170, 'masuk', 100000, 'Iuran bulanan', 'Iuran', 'Keluarga Bp. Joko'],
        [150, 'keluar', 450000, 'Konsumsi pertemuan keluarga', 'Konsumsi', 'Katering Bu Ratna'],
        [120, 'masuk', 500000, 'Sumbangan untuk acara haul', 'Donasi', 'Hamba Allah'],
        [95, 'keluar', 750000, 'Santunan keluarga yang sakit', 'Santunan', 'Bp. Sutrisno'],
        [60, 'masuk', 200000, 'Iuran bulanan', 'Iuran', 'Dua keluarga'],
        [30, 'keluar', 300000, 'Perlengkapan haul', 'Haul', null],
        [7, 'masuk', 100000, 'Iuran bulanan', 'Iuran', 'Keluarga Bp. Agus'],
    ];
    $entries = [];
    foreach ($rows as $index => [$daysAgo, $kind, $amount, $description, $category, $party]) {
        $entries[] = [
            'id' => $index + 1, 'entry_date' => date('Y-m-d', strtotime("-$daysAgo days")), 'kind' => $kind,
            'amount' => $amount, 'description' => $description, 'category' => $category, 'party' => $party,
        ];
    }

    return $entries;
}
