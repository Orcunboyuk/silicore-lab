<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';

handle_cors();

$pdo = db_connect();
$method = (string)($_SERVER['REQUEST_METHOD'] ?? 'GET');
if ($method !== 'GET') {
    send_json(405, ['error' => 'Method not allowed']);
}

$type = trim((string)($_GET['type'] ?? ''));

if ($type !== '') {
    $stmt = $pdo->prepare(
        'SELECT id, component_type, vendor_name, part_number, datasheet_url, purchase_url, note_tr, note_en
         FROM component_sponsors WHERE component_type = :type AND active = 1 LIMIT 3'
    );
    $stmt->execute([':type' => $type]);
    $rows = $stmt->fetchAll();
} else {
    $rows = $pdo->query(
        'SELECT id, component_type, vendor_name, part_number, datasheet_url, purchase_url, note_tr, note_en
         FROM component_sponsors WHERE active = 1'
    )->fetchAll();
}

if (count($rows) > 0) {
    $ids = array_values(array_filter(array_map(static fn(array $r): int => (int)$r['id'], $rows), static fn(int $id): bool => $id > 0));
    if (count($ids) > 0) {
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $upd = $pdo->prepare("UPDATE component_sponsors SET impressions = impressions + 1 WHERE id IN ({$placeholders})");
        $upd->execute($ids);
    }
}

$sponsors = array_map(static function (array $r): array {
    unset($r['id']);
    return $r;
}, $rows);

send_json(200, ['sponsors' => $sponsors]);
