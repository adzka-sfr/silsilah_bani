<?php

/**
 * Penyamaran data untuk pengunjung yang bukan admin. Dilakukan di server:
 * yang disamarkan tidak pernah dikirim ke browser.
 *
 *   wafat     : tampil lengkap
 *   dewasa    : nama, hubungan keluarga, tahun lahir, tempat lahir, pekerjaan, foto
 *   anak (<18): nama, jenis kelamin, hubungan keluarga, dan tahun lahir
 *   disembunyikan untuk orang yang masih hidup: tanggal dan bulan lahir, domisili, catatan, tanggal menikah
 *
 * Usia untuk pengunjung dihitung di browser dari tahun saja (tahun ini - tahun lahir). Usia tepat
 * tidak ditampilkan: usia yang berganti di hari ulang tahun akan membocorkan tanggal lahirnya.
 *
 * Orang hidup yang tanggal lahirnya belum diisi dianggap dewasa.
 */

const ADULT_AGE = 18;

function person_level(array $person): string
{
    $today = new DateTimeImmutable('today');
    $birth = empty($person['birth_date']) ? null : DateTimeImmutable::createFromFormat('!Y-m-d', $person['birth_date']);
    $age = $birth ? $birth->diff($today)->y : null;

    if (!empty($person['is_deceased']) || !empty($person['death_date']) || ($age !== null && $age > 120)) {
        return 'wafat';
    }

    return $age !== null && $age < ADULT_AGE ? 'anak' : 'dewasa';
}

function mask_for_public(array $data): array
{
    // Urutan lahir tetap bisa dipakai (urutan saudara, kakak/adik) walau tanggalnya disembunyikan.
    $dated = array_values(array_filter($data['members'], fn ($m) => !empty($m['birth_date'])));
    usort($dated, fn ($a, $b) => [$a['birth_date'], $a['id']] <=> [$b['birth_date'], $b['id']]);
    $rank = [];
    foreach ($dated as $index => $member) {
        $rank[$member['id']] = $index + 1;
    }

    $level = [];
    $members = [];
    foreach ($data['members'] as $m) {
        $level[$m['id']] = $kind = person_level($m);
        $out = [
            'id' => $m['id'], 'full_name' => $m['full_name'], 'nickname' => $m['nickname'], 'gender' => $m['gender'],
            'father_id' => $m['father_id'], 'mother_id' => $m['mother_id'],
            'is_deceased' => $m['is_deceased'], 'death_date' => $m['death_date'],
            'birth_date' => null, 'birth_year' => null, 'birth_place' => null, 'burial_place' => null,
            'birth_order' => $rank[$m['id']] ?? null,
            'occupation' => null, 'city' => null, 'notes' => null, 'photo_version' => null,
        ];
        if ($kind === 'wafat') {
            foreach (['birth_date', 'birth_place', 'burial_place', 'occupation', 'city', 'notes', 'photo_version'] as $key) {
                $out[$key] = $m[$key];
            }
        } else {
            $out['birth_year'] = empty($m['birth_date']) ? null : (int) substr($m['birth_date'], 0, 4);
            if ($kind === 'dewasa') {
                foreach (['birth_place', 'occupation', 'photo_version'] as $key) {
                    $out[$key] = $m[$key];
                }
            }
        }
        $members[] = $out;
    }

    $marriages = array_map(function ($marriage) use ($level) {
        $bothGone = ($level[$marriage['person1_id']] ?? '') === 'wafat' && ($level[$marriage['person2_id']] ?? '') === 'wafat';

        return ['marriage_date' => $bothGone ? $marriage['marriage_date'] : null] + $marriage;
    }, $data['marriages']);

    return ['members' => $members, 'marriages' => $marriages];
}
