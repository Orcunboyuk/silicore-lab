<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';

$pdo = db_connect();
$type = trim((string)($_GET['type'] ?? ''));

if ($type !== '') {
    $stmt = $pdo->prepare('SELECT vendor_name, part_number, datasheet_url, purchase_url, note_tr, note_en FROM component_sponsors WHERE component_type = :type AND active = 1 LIMIT 3');
    $stmt->execute([':type' => $type]);
    send_json(200, ['sponsors' => $stmt->fetchAll()]);
}

$rows = $pdo->query('SELECT component_type, vendor_name, part_number, datasheet_url, purchase_url, note_tr, note_en FROM component_sponsors WHERE active = 1')->fetchAll();
send_json(200, ['sponsors' => $rows]);
