<?php

/** Pembacaan dan pemeriksaan masukan dari browser. */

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
        throw new InputError('Pilihan tidak valid.', $key);
    }

    return $id;
}

/** Mengubah data URL JPEG menjadi byte yang sudah diperiksa jenis, sisi terpanjang, dan ukurannya. */
function read_jpeg(mixed $dataUrl, int $maxSide, int $maxBytes, string $field, string $error): string
{
    $prefix = 'data:image/jpeg;base64,';
    $binary = is_string($dataUrl) && strncmp($dataUrl, $prefix, strlen($prefix)) === 0
        ? base64_decode(substr($dataUrl, strlen($prefix)), true)
        : false;
    $info = $binary === false ? false : @getimagesizefromstring($binary);
    if (!$info || $info[2] !== IMAGETYPE_JPEG || $info[0] > $maxSide || $info[1] > $maxSide || strlen($binary) > $maxBytes) {
        throw new InputError($error, $field);
    }

    return $binary;
}
