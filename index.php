<?php
session_start();

if (empty($_SESSION['csrf_token'])) {
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
}

function escape_html($value): string
{
    return htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
}

function display_date(?string $date): string
{
    if (!$date) {
        return '';
    }

    $timestamp = strtotime($date);
    return $timestamp ? date('d M Y', $timestamp) : '';
}

function render_family_unit(string $unitKey, array $familyUnits, array $members, array $children, array $childAnchors, array &$rendered, ?int $anchorMemberId = null): void
{
    if (!isset($familyUnits[$unitKey]) || isset($rendered[$unitKey])) {
        return;
    }

    $rendered[$unitKey] = true;
    $childCount = count($children[$unitKey] ?? []);
    $memberIds = $familyUnits[$unitKey];
    $anchorIndex = $anchorMemberId === null ? false : array_search($anchorMemberId, $memberIds, true);
    $anchorOffset = $anchorIndex === false
        ? 0
        : ($anchorIndex - ((count($memberIds) - 1) / 2)) * 313;
?>
    <li class="tree-branch" style="--anchor-offset: <?= $anchorOffset ?>px">
        <div class="family-pair <?= count($familyUnits[$unitKey]) > 1 ? 'has-spouse' : '' ?> <?= $childCount ? 'has-children' : '' ?> <?= $childCount === 1 ? 'has-one-child' : '' ?>">
            <?php foreach ($familyUnits[$unitKey] as $memberId): ?>
                <?php
                $member = $members[$memberId];
                $nameParts = preg_split('/\s+/u', trim($member['full_name'])) ?: [];
                $initials = '';
                foreach (array_slice($nameParts, 0, 2) as $part) {
                    $initials .= function_exists('mb_substr') ? mb_substr($part, 0, 1, 'UTF-8') : substr($part, 0, 1);
                }
                $birth = display_date($member['birth_date']);
                $death = display_date($member['death_date']);
                $years = $birth ? $birth . ($death ? ' - ' . $death : ' - sekarang') : ($death ? 'Wafat ' . $death : '');
                ?>
                <article class="person-card">
                    <div class="person-avatar <?= $member['gender'] === 'P' ? 'avatar-rose' : 'avatar-green' ?>"><?= escape_html($initials ?: '?') ?></div>
                    <div class="person-copy">
                        <h3><?= escape_html($member['full_name']) ?></h3>
                        <p><?= escape_html($years ?: ($member['gender'] === 'P' ? 'Perempuan' : 'Laki-laki')) ?></p>
                    </div>
                    <span class="gender-mark" aria-label="<?= $member['gender'] === 'P' ? 'Perempuan' : 'Laki-laki' ?>"><?= $member['gender'] === 'P' ? 'P' : 'L' ?></span>
                </article>
            <?php endforeach; ?>
        </div>
        <?php if (!empty($children[$unitKey])): ?>
            <ul class="tree-children <?= $childCount === 1 ? 'single-child' : '' ?>">
                <?php foreach ($children[$unitKey] as $childUnitKey): ?>
                    <?php render_family_unit($childUnitKey, $familyUnits, $members, $children, $childAnchors, $rendered, $childAnchors[$unitKey][$childUnitKey] ?? null); ?>
                <?php endforeach; ?>
            </ul>
        <?php endif; ?>
    </li>
<?php
}

$pdo = null;
$databaseError = null;
$flashMessage = '';
$formError = '';
$formData = [];
$members = [];
$roots = [];
$children = [];
$childAnchors = [];
$familyUnits = [];

try {
    $dbHost = getenv('DB_HOST') ?: 'localhost';
    $dbName = getenv('DB_NAME') ?: 'silsilah_bani';
    $dbUser = getenv('DB_USER') ?: 'root';
    $dbPassword = getenv('DB_PASSWORD') ?: '';
    $pdo = new PDO(
        "mysql:host={$dbHost};dbname={$dbName};charset=utf8mb4",
        $dbUser,
        $dbPassword,
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]
    );
} catch (PDOException $exception) {
    $databaseError = $exception->getMessage();
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['add_member'])) {
    $formData = $_POST;

    if (!$pdo) {
        $formError = 'Database belum terhubung. Jalankan schema.sql terlebih dahulu.';
    } elseif (!hash_equals($_SESSION['csrf_token'], $_POST['csrf_token'] ?? '')) {
        $formError = 'Sesi formulir tidak valid. Muat ulang halaman dan coba lagi.';
    } else {
        $fullName = trim($_POST['full_name'] ?? '');
        $gender = $_POST['gender'] ?? '';
        $birthDate = trim($_POST['birth_date'] ?? '') ?: null;
        $deathDate = trim($_POST['death_date'] ?? '') ?: null;
        $birthPlace = trim($_POST['birth_place'] ?? '') ?: null;
        $notes = trim($_POST['notes'] ?? '') ?: null;
        $fatherId = ($_POST['father_id'] ?? '') !== '' ? filter_var($_POST['father_id'], FILTER_VALIDATE_INT) : null;
        $motherId = ($_POST['mother_id'] ?? '') !== '' ? filter_var($_POST['mother_id'], FILTER_VALIDATE_INT) : null;
        $spouseId = ($_POST['spouse_id'] ?? '') !== '' ? filter_var($_POST['spouse_id'], FILTER_VALIDATE_INT) : null;

        if ($fullName === '' || strlen($fullName) > 160) {
            $formError = 'Nama wajib diisi dan maksimal 160 karakter.';
        } elseif (!in_array($gender, ['L', 'P'], true)) {
            $formError = 'Pilih jenis kelamin.';
        } elseif (($fatherId === false) || ($motherId === false) || ($spouseId === false)) {
            $formError = 'Pilihan hubungan keluarga tidak valid.';
        } elseif ($fatherId && $motherId && $fatherId === $motherId) {
            $formError = 'Ayah dan ibu harus merupakan anggota yang berbeda.';
        } else {
            foreach (['Tanggal lahir' => $birthDate, 'Tanggal wafat' => $deathDate] as $label => $dateValue) {
                if ($dateValue !== null) {
                    $date = DateTime::createFromFormat('!Y-m-d', $dateValue);
                    if (!$date || $date->format('Y-m-d') !== $dateValue) {
                        $formError = $label . ' tidak valid.';
                        break;
                    }
                }
            }
        }

        if ($formError === '') {
            try {
                $checkMember = $pdo->prepare('SELECT COUNT(*) FROM family_members WHERE id = ?');
                foreach ([$fatherId, $motherId, $spouseId] as $relatedId) {
                    if ($relatedId) {
                        $checkMember->execute([$relatedId]);
                        if ((int) $checkMember->fetchColumn() === 0) {
                            $formError = 'Anggota keluarga yang dipilih tidak ditemukan.';
                            break;
                        }
                    }
                }

                if ($formError === '') {
                    $insert = $pdo->prepare(
                        'INSERT INTO family_members (full_name, gender, birth_date, death_date, father_id, mother_id, spouse_id, birth_place, notes)
						 VALUES (:full_name, :gender, :birth_date, :death_date, :father_id, :mother_id, :spouse_id, :birth_place, :notes)'
                    );
                    $insert->execute([
                        'full_name' => $fullName,
                        'gender' => $gender,
                        'birth_date' => $birthDate,
                        'death_date' => $deathDate,
                        'father_id' => $fatherId ?: null,
                        'mother_id' => $motherId ?: null,
                        'spouse_id' => $spouseId ?: null,
                        'birth_place' => $birthPlace,
                        'notes' => $notes,
                    ]);
                    $_SESSION['flash_message'] = 'Anggota keluarga berhasil ditambahkan.';
                    header('Location: ' . strtok($_SERVER['REQUEST_URI'], '?'));
                    exit;
                }
            } catch (PDOException $exception) {
                $formError = 'Data belum berhasil disimpan. Periksa kembali koneksi database.';
            }
        }
    }
}

$flashMessage = $_SESSION['flash_message'] ?? '';
unset($_SESSION['flash_message']);

if ($pdo) {
    try {
        $statement = $pdo->query(
            'SELECT member.id, member.full_name, member.gender, member.birth_date, member.death_date,
					member.father_id, member.mother_id, member.spouse_id, member.birth_place, member.notes
			 FROM family_members AS member
			 ORDER BY COALESCE(member.birth_date, "9999-12-31"), member.full_name'
        );
        foreach ($statement as $member) {
            $members[(int) $member['id']] = $member;
        }

        $spouseByMember = [];
        foreach ($members as $id => $member) {
            $spouseId = (int) ($member['spouse_id'] ?? 0);
            if ($spouseId && isset($members[$spouseId]) && $spouseId !== $id) {
                $spouseByMember[$id] ??= $spouseId;
                $spouseByMember[$spouseId] ??= $id;
            }
        }

        foreach ($members as $id => $member) {
            $partnerId = $spouseByMember[$id] ?? 0;
            $memberIds = $partnerId && isset($members[$partnerId])
                ? [min($id, $partnerId), max($id, $partnerId)]
                : [$id];
            $unitKey = implode('-', $memberIds);
            $familyUnits[$unitKey] = $memberIds;
        }

        $unitByMember = [];
        foreach ($familyUnits as $unitKey => $memberIds) {
            foreach ($memberIds as $memberId) {
                $unitByMember[$memberId] = $unitKey;
            }
        }

        $hasParents = [];
        foreach ($members as $id => $member) {
            $fatherId = (int) ($member['father_id'] ?? 0);
            $motherId = (int) ($member['mother_id'] ?? 0);

            if ($fatherId && !$motherId && isset($spouseByMember[$fatherId])) {
                $motherId = $spouseByMember[$fatherId];
            } elseif ($motherId && !$fatherId && isset($spouseByMember[$motherId])) {
                $fatherId = $spouseByMember[$motherId];
            }

            $parentId = $fatherId ?: $motherId;
            if ($parentId && isset($unitByMember[$parentId], $unitByMember[$id])) {
                $parentUnitKey = $unitByMember[$parentId];
                $childUnitKey = $unitByMember[$id];
                if ($parentUnitKey !== $childUnitKey) {
                    $children[$parentUnitKey] ??= [];
                    if (!in_array($childUnitKey, $children[$parentUnitKey], true)) {
                        $children[$parentUnitKey][] = $childUnitKey;
                    }
                    $childAnchors[$parentUnitKey][$childUnitKey] ??= $id;
                    $hasParents[$childUnitKey] = true;
                }
            }
        }

        foreach (array_keys($familyUnits) as $unitKey) {
            if (!isset($hasParents[$unitKey])) {
                $roots[] = $unitKey;
            }
        }
    } catch (PDOException $exception) {
        $databaseError = 'Tabel family_members belum tersedia. Jalankan schema.sql terlebih dahulu.';
    }
}

$totalMembers = count($members);
$livingMembers = count(array_filter($members, static fn($member) => empty($member['death_date'])));
$rootCount = count($roots);
?>
<!DOCTYPE html>
<html lang="id">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#173d35">
    <title>Silsilah Bani | Arsip Keluarga</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=DM+Serif+Display&display=swap" rel="stylesheet">
    <style>
        :root {
            color-scheme: light;
            --ink: #173d35;
            --ink-soft: #54706a;
            --paper: #f5f7f2;
            --surface: #fffefa;
            --line: #dce5dc;
            --green: #2e705d;
            --green-light: #e4f0e9;
            --rose: #a6534b;
            --rose-light: #f7e9e5;
            --gold: #c39042;
            --shadow: 0 16px 42px rgba(23, 61, 53, .07);
        }

        * {
            box-sizing: border-box;
        }

        html {
            scroll-behavior: smooth;
        }

        body {
            margin: 0;
            color: var(--ink);
            background-color: var(--paper);
            background-image: radial-gradient(rgba(46, 112, 93, .10) .7px, transparent .7px);
            background-size: 15px 15px;
            font-family: 'DM Sans', sans-serif;
        }

        button,
        input,
        select,
        textarea {
            font: inherit;
        }

        .site-header {
            background: var(--ink);
            color: #f8f6ed;
        }

        .header-inner,
        .page-shell {
            width: min(1380px, calc(100% - 48px));
            margin: 0 auto;
        }

        .header-inner {
            min-height: 82px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 20px;
        }

        .brand {
            display: flex;
            align-items: center;
            gap: 13px;
        }

        .brand-mark {
            width: 42px;
            height: 42px;
            border: 1px solid rgba(243, 224, 172, .65);
            border-radius: 50%;
            display: grid;
            place-items: center;
            color: #f0d99c;
            font-family: 'DM Serif Display', Georgia, serif;
            font-size: 21px;
        }

        .brand-name {
            font-family: 'DM Serif Display', Georgia, serif;
            font-size: 22px;
            line-height: 1.05;
        }

        .brand-caption {
            margin-top: 4px;
            color: #b7c8bd;
            font-size: 10px;
            letter-spacing: 1.4px;
            text-transform: uppercase;
        }

        .header-note {
            color: #c5d3c9;
            font-size: 13px;
        }

        .page-shell {
            padding: 38px 0 60px;
        }

        .page-heading {
            display: flex;
            justify-content: space-between;
            align-items: end;
            gap: 24px;
            margin-bottom: 25px;
        }

        .eyebrow {
            color: var(--green);
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 1.7px;
            text-transform: uppercase;
        }

        h1,
        h2,
        h3,
        p {
            margin-top: 0;
        }

        h1 {
            margin: 8px 0 7px;
            font-family: 'DM Serif Display', Georgia, serif;
            font-size: clamp(32px, 4vw, 46px);
            font-weight: 400;
            line-height: 1.05;
        }

        .page-heading p {
            max-width: 550px;
            margin: 0;
            color: var(--ink-soft);
            font-size: 14px;
            line-height: 1.6;
        }

        .text-link {
            color: var(--green);
            font-size: 13px;
            font-weight: 700;
            text-decoration: none;
            white-space: nowrap;
        }

        .text-link:hover {
            text-decoration: underline;
        }

        .stats {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 12px;
            margin-bottom: 18px;
        }

        .stat {
            display: flex;
            align-items: center;
            gap: 13px;
            min-height: 76px;
            padding: 14px 18px;
            border: 1px solid var(--line);
            background: rgba(255, 254, 250, .88);
        }

        .stat-icon {
            width: 36px;
            height: 36px;
            flex: 0 0 36px;
            display: grid;
            place-items: center;
            border-radius: 50%;
            background: var(--green-light);
            color: var(--green);
            font-family: 'DM Serif Display', Georgia, serif;
            font-size: 19px;
        }

        .stat strong {
            display: block;
            font-family: 'DM Serif Display', Georgia, serif;
            font-size: 23px;
            font-weight: 400;
            line-height: 1;
        }

        .stat span:last-child {
            display: block;
            margin-top: 5px;
            color: var(--ink-soft);
            font-size: 11px;
        }

        .workspace {
            display: grid;
            grid-template-columns: minmax(0, 1fr) 370px;
            align-items: start;
            gap: 18px;
        }

        .panel {
            border: 1px solid var(--line);
            background: var(--surface);
            box-shadow: var(--shadow);
        }

        .tree-panel {
            min-height: 470px;
            overflow: hidden;
        }

        .panel-heading {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 20px;
            padding: 21px 24px;
            border-bottom: 1px solid var(--line);
        }

        .panel-heading h2 {
            margin: 0;
            font-family: 'DM Serif Display', Georgia, serif;
            font-size: 23px;
            font-weight: 400;
        }

        .panel-kicker {
            margin-top: 4px;
            color: var(--ink-soft);
            font-size: 12px;
        }

        .tree-count {
            padding: 7px 10px;
            background: var(--green-light);
            color: var(--green);
            font-size: 11px;
            font-weight: 700;
            white-space: nowrap;
        }

        .tree-scroll {
            padding: 27px 24px 35px;
            overflow-x: auto;
        }

        .family-tree,
        .tree-children {
            margin: 0;
            padding: 0;
            list-style: none;
        }

        .family-tree {
            min-width: max-content;
        }

        .family-tree>.tree-branch {
            display: inline-block;
            vertical-align: top;
            margin-right: 28px;
        }

        .tree-branch {
            position: relative;
            padding-top: 17px;
        }

        .family-tree>.tree-branch {
            padding-top: 0;
        }

        .family-pair {
            position: relative;
            left: 50%;
            display: flex;
            align-items: center;
            width: max-content;
            transform: translateX(-50%);
        }

        .family-pair.has-children {
            padding-bottom: 18px;
        }

        .family-pair.has-children::after {
            position: absolute;
            bottom: 0;
            left: 50%;
            height: 18px;
            border-left: 2px solid #8da99a;
            content: '';
        }

        .family-pair.has-one-child.has-children::after {
            bottom: -17px;
            height: 35px;
        }

        .family-pair.has-spouse.has-children::after {
            top: 38px;
            bottom: 0;
            height: auto;
        }

        .family-pair.has-spouse.has-one-child.has-children::after {
            bottom: -17px;
        }

        .family-pair.has-spouse .person-card+.person-card {
            margin-left: 68px;
        }

        .family-pair.has-spouse::before {
            position: absolute;
            top: 38px;
            left: 245px;
            width: 68px;
            border-top: 2px solid #8da99a;
            content: '';
        }

        .tree-children {
            position: relative;
            display: flex;
            align-items: flex-start;
            gap: 18px;
            left: 50%;
            width: max-content;
            margin: 0;
            padding-top: 0;
            transform: translateX(-50%);
        }

        .tree-children::before {
            position: absolute;
            top: 0;
            left: 122px;
            width: calc(100% - 244px);
            border-top: 1px solid #b9c9bd;
            content: '';
        }

        .tree-children.single-child::before {
            display: none;
        }

        .tree-children.single-child>.tree-branch::before {
            display: none;
        }

        .tree-children>.tree-branch::before {
            position: absolute;
            top: 0;
            left: calc(50% + var(--anchor-offset, 0px));
            height: 17px;
            border-left: 2px solid #8da99a;
            content: '';
            transform: translateX(-50%);
        }

        .person-card {
            position: relative;
            display: flex;
            align-items: center;
            gap: 11px;
            width: 245px;
            min-height: 77px;
            padding: 12px;
            border: 1px solid var(--line);
            background: #fff;
            transition: border-color .18s ease, transform .18s ease;
        }

        .person-card:hover {
            border-color: #82a895;
            transform: translateY(-2px);
        }

        .person-avatar {
            width: 42px;
            height: 42px;
            flex: 0 0 42px;
            display: grid;
            place-items: center;
            border-radius: 50%;
            font-family: 'DM Serif Display', Georgia, serif;
            font-size: 15px;
        }

        .avatar-green {
            background: var(--green-light);
            color: var(--green);
        }

        .avatar-rose {
            background: var(--rose-light);
            color: var(--rose);
        }

        .person-copy {
            min-width: 0;
            flex: 1;
        }

        .person-copy h3 {
            margin: 0 0 4px;
            overflow: hidden;
            color: var(--ink);
            font-size: 13px;
            font-weight: 700;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        .person-copy p {
            margin: 0;
            color: var(--ink-soft);
            font-size: 11px;
        }

        .gender-mark {
            position: absolute;
            top: 7px;
            right: 8px;
            color: #98a9a0;
            font-size: 9px;
            font-weight: 700;
        }

        .empty-tree {
            display: grid;
            min-height: 350px;
            place-content: center;
            padding: 40px;
            text-align: center;
        }

        .empty-tree-mark {
            width: 62px;
            height: 62px;
            display: grid;
            place-items: center;
            margin: 0 auto 15px;
            border: 1px solid #c5d7ca;
            border-radius: 50%;
            color: var(--green);
            font-family: 'DM Serif Display', Georgia, serif;
            font-size: 29px;
        }

        .empty-tree h3 {
            margin-bottom: 7px;
            font-family: 'DM Serif Display', Georgia, serif;
            font-size: 22px;
            font-weight: 400;
        }

        .empty-tree p {
            max-width: 320px;
            margin: 0;
            color: var(--ink-soft);
            font-size: 13px;
            line-height: 1.6;
        }

        .form-panel {
            position: sticky;
            top: 20px;
        }

        .form-panel .panel-heading {
            align-items: flex-start;
        }

        .form-body {
            padding: 20px 22px 23px;
        }

        .form-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 13px 12px;
        }

        .field {
            min-width: 0;
        }

        .field-wide {
            grid-column: 1 / -1;
        }

        label {
            display: block;
            margin-bottom: 6px;
            color: #36564d;
            font-size: 11px;
            font-weight: 700;
        }

        .required {
            color: var(--rose);
        }

        input,
        select,
        textarea {
            width: 100%;
            min-height: 40px;
            padding: 9px 10px;
            border: 1px solid #d5dfd6;
            border-radius: 0;
            outline: none;
            background: #fff;
            color: var(--ink);
            font-size: 12px;
        }

        textarea {
            min-height: 74px;
            resize: vertical;
        }

        input:focus,
        select:focus,
        textarea:focus {
            border-color: var(--green);
            box-shadow: 0 0 0 3px rgba(46, 112, 93, .12);
        }

        input::placeholder,
        textarea::placeholder {
            color: #96a59c;
        }

        .form-actions {
            margin-top: 17px;
        }

        .submit-button {
            width: 100%;
            min-height: 44px;
            border: 0;
            background: var(--green);
            color: #fff;
            cursor: pointer;
            font-size: 13px;
            font-weight: 700;
            transition: background .18s ease;
        }

        .submit-button:hover {
            background: #235847;
        }

        .alert {
            margin-bottom: 15px;
            padding: 11px 12px;
            border-left: 3px solid var(--green);
            background: var(--green-light);
            color: #245844;
            font-size: 12px;
            line-height: 1.5;
        }

        .alert-error {
            border-color: var(--rose);
            background: var(--rose-light);
            color: #813d37;
        }

        .database-notice {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 15px;
            margin-bottom: 17px;
            padding: 14px 17px;
            border: 1px solid #e6c982;
            background: #fff8e6;
            color: #6d5526;
            font-size: 12px;
            line-height: 1.55;
        }

        .database-notice strong {
            display: block;
            margin-bottom: 2px;
        }

        .database-notice code {
            font-size: 11px;
        }

        .site-footer {
            display: flex;
            justify-content: space-between;
            gap: 15px;
            padding-top: 22px;
            color: #75877d;
            font-size: 11px;
        }

        @media (max-width: 980px) {
            .workspace {
                grid-template-columns: minmax(0, 1fr) 330px;
            }

            .header-inner,
            .page-shell {
                width: min(100% - 32px, 1380px);
            }
        }

        @media (max-width: 760px) {
            .header-inner {
                min-height: 70px;
            }

            .header-note {
                display: none;
            }

            .page-shell {
                padding-top: 27px;
            }

            .page-heading {
                align-items: flex-start;
                flex-direction: column;
                gap: 12px;
            }

            .stats {
                gap: 7px;
            }

            .stat {
                min-height: 71px;
                gap: 8px;
                padding: 10px;
            }

            .stat-icon {
                width: 30px;
                height: 30px;
                flex-basis: 30px;
                font-size: 16px;
            }

            .stat strong {
                font-size: 20px;
            }

            .stat span:last-child {
                font-size: 10px;
            }

            .workspace {
                grid-template-columns: 1fr;
            }

            .form-panel {
                position: static;
                grid-row: 1;
            }

            .tree-panel {
                grid-row: 2;
            }
        }

        @media (max-width: 440px) {

            .header-inner,
            .page-shell {
                width: calc(100% - 24px);
            }

            .brand-name {
                font-size: 19px;
            }

            .brand-mark {
                width: 38px;
                height: 38px;
            }

            .stats {
                grid-template-columns: 1fr 1fr;
            }

            .stat:last-child {
                display: none;
            }

            .panel-heading {
                padding: 17px;
            }

            .form-body {
                padding: 17px;
            }

            .tree-scroll {
                padding: 20px 16px 28px;
            }

            .site-footer {
                flex-direction: column;
            }
        }

        @media (prefers-reduced-motion: reduce) {

            *,
            *::before,
            *::after {
                scroll-behavior: auto !important;
                transition-duration: .01ms !important;
            }
        }
    </style>
</head>

<body>
    <header class="site-header">
        <div class="header-inner">
            <div class="brand">
                <div class="brand-mark" aria-hidden="true">B</div>
                <div>
                    <div class="brand-name">Silsilah Bani</div>
                    <div class="brand-caption">Arsip keluarga</div>
                </div>
            </div>
            <div class="header-note">Merawat cerita, menyambung generasi</div>
        </div>
    </header>

    <main class="page-shell">
        <section class="page-heading" aria-labelledby="page-title">
            <div>
                <div class="eyebrow">Catatan keluarga</div>
                <h1 id="page-title">Jejak keluarga kita</h1>
                <p>Kenali hubungan keluarga dan tambahkan kisah setiap generasi dalam satu arsip yang mudah dirawat.</p>
            </div>
            <a class="text-link" href="#input-anggota">+ Tambah anggota</a>
        </section>

        <?php if ($databaseError): ?>
            <div class="database-notice" role="status">
                <div><strong>Database belum siap</strong>Impor file <code>schema.sql</code> ke MySQL XAMPP, lalu muat ulang halaman. Koneksi bawaan memakai <code>localhost</code>, user <code>root</code>, tanpa password.</div>
            </div>
        <?php endif; ?>

        <section class="stats" aria-label="Ringkasan keluarga">
            <div class="stat"><span class="stat-icon" aria-hidden="true">人</span>
                <div><strong><?= $totalMembers ?></strong><span>Anggota tercatat</span></div>
            </div>
            <div class="stat"><span class="stat-icon" aria-hidden="true">+</span>
                <div><strong><?= $livingMembers ?></strong><span>Masih bersama kita</span></div>
            </div>
            <div class="stat"><span class="stat-icon" aria-hidden="true">Y</span>
                <div><strong><?= $rootCount ?></strong><span>Cabang keluarga</span></div>
            </div>
        </section>

        <div class="workspace">
            <section class="panel tree-panel" aria-labelledby="tree-title">
                <div class="panel-heading">
                    <div>
                        <h2 id="tree-title">Pohon keluarga</h2>
                        <div class="panel-kicker">Susunan anggota berdasarkan hubungan orang tua</div>
                    </div>
                    <span class="tree-count"><?= $totalMembers ?> orang</span>
                </div>
                <?php if ($members): ?>
                    <div class="tree-scroll">
                        <ul class="family-tree">
                            <?php $renderedFamilyUnits = []; ?>
                            <?php foreach ($roots as $rootUnitKey): ?>
                                <?php render_family_unit($rootUnitKey, $familyUnits, $members, $children, $childAnchors, $renderedFamilyUnits); ?>
                            <?php endforeach; ?>
                        </ul>
                    </div>
                <?php else: ?>
                    <div class="empty-tree">
                        <div class="empty-tree-mark" aria-hidden="true">B</div>
                        <h3>Mulai dari satu nama</h3>
                        <p>Masukkan anggota keluarga tertua yang diketahui. Hubungan generasi berikutnya bisa ditambahkan setelahnya.</p>
                    </div>
                <?php endif; ?>
            </section>

            <aside class="panel form-panel" id="input-anggota" aria-labelledby="form-title">
                <div class="panel-heading">
                    <div>
                        <div class="eyebrow">Data baru</div>
                        <h2 id="form-title">Tambah anggota</h2>
                        <div class="panel-kicker">Lengkapi informasi yang diketahui</div>
                    </div>
                </div>
                <form class="form-body" method="post" action="#input-anggota">
                    <?php if ($flashMessage): ?><div class="alert" role="status"><?= escape_html($flashMessage) ?></div><?php endif; ?>
                    <?php if ($formError): ?><div class="alert alert-error" role="alert"><?= escape_html($formError) ?></div><?php endif; ?>
                    <input type="hidden" name="csrf_token" value="<?= escape_html($_SESSION['csrf_token']) ?>">
                    <div class="form-grid">
                        <div class="field field-wide">
                            <label for="full_name">Nama lengkap <span class="required">*</span></label>
                            <input id="full_name" name="full_name" maxlength="160" placeholder="Nama sesuai panggilan keluarga" value="<?= escape_html($formData['full_name'] ?? '') ?>" required>
                        </div>
                        <div class="field">
                            <label for="gender">Jenis kelamin <span class="required">*</span></label>
                            <select id="gender" name="gender" required>
                                <option value="">Pilih</option>
                                <option value="L" <?= ($formData['gender'] ?? '') === 'L' ? 'selected' : '' ?>>Laki-laki</option>
                                <option value="P" <?= ($formData['gender'] ?? '') === 'P' ? 'selected' : '' ?>>Perempuan</option>
                            </select>
                        </div>
                        <div class="field">
                            <label for="birth_place">Tempat lahir</label>
                            <input id="birth_place" name="birth_place" maxlength="120" placeholder="Kota / daerah" value="<?= escape_html($formData['birth_place'] ?? '') ?>">
                        </div>
                        <div class="field">
                            <label for="birth_date">Tanggal lahir</label>
                            <input id="birth_date" name="birth_date" type="date" value="<?= escape_html($formData['birth_date'] ?? '') ?>">
                        </div>
                        <div class="field">
                            <label for="death_date">Tanggal wafat</label>
                            <input id="death_date" name="death_date" type="date" value="<?= escape_html($formData['death_date'] ?? '') ?>">
                        </div>
                        <div class="field">
                            <label for="father_id">Ayah</label>
                            <select id="father_id" name="father_id">
                                <option value="">Belum diketahui</option>
                                <?php foreach ($members as $id => $member): ?>
                                    <?php if ($member['gender'] === 'L'): ?><option value="<?= (int) $id ?>" <?= (string) ($formData['father_id'] ?? '') === (string) $id ? 'selected' : '' ?>><?= escape_html($member['full_name']) ?></option><?php endif; ?>
                                <?php endforeach; ?>
                            </select>
                        </div>
                        <div class="field">
                            <label for="mother_id">Ibu</label>
                            <select id="mother_id" name="mother_id">
                                <option value="">Belum diketahui</option>
                                <?php foreach ($members as $id => $member): ?>
                                    <?php if ($member['gender'] === 'P'): ?><option value="<?= (int) $id ?>" <?= (string) ($formData['mother_id'] ?? '') === (string) $id ? 'selected' : '' ?>><?= escape_html($member['full_name']) ?></option><?php endif; ?>
                                <?php endforeach; ?>
                            </select>
                        </div>
                        <div class="field field-wide">
                            <label for="spouse_id">Pasangan</label>
                            <select id="spouse_id" name="spouse_id">
                                <option value="">Belum diketahui</option>
                                <?php foreach ($members as $id => $member): ?>
                                    <option value="<?= (int) $id ?>" <?= (string) ($formData['spouse_id'] ?? '') === (string) $id ? 'selected' : '' ?>><?= escape_html($member['full_name']) ?></option>
                                <?php endforeach; ?>
                            </select>
                        </div>
                        <div class="field field-wide">
                            <label for="notes">Catatan keluarga</label>
                            <textarea id="notes" name="notes" maxlength="2000" placeholder="Cerita singkat, pekerjaan, atau informasi penting"><?= escape_html($formData['notes'] ?? '') ?></textarea>
                        </div>
                    </div>
                    <div class="form-actions">
                        <button class="submit-button" type="submit" name="add_member" value="1">Simpan anggota</button>
                    </div>
                </form>
            </aside>
        </div>

        <footer class="site-footer">
            <span>Silsilah Bani · Arsip keluarga</span>
            <span>Informasi keluarga dikelola oleh pemilik arsip.</span>
        </footer>
    </main>
</body>

</html>