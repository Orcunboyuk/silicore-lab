<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';

$pdo = db_connect();
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $slug = trim((string)($_GET['slug'] ?? ''));
    if ($slug !== '') {
        $stmt = $pdo->prepare('SELECT id, slug, title, description, mcu_type, diagram_json, files_json, is_public, updated_at FROM projects WHERE slug = :slug LIMIT 1');
        $stmt->execute([':slug' => $slug]);
        $row = $stmt->fetch();
        if (!$row) send_json(404, ['error' => 'Not found']);
        if ((int)$row['is_public'] !== 1) {
            $claims = require_auth();
            $own = $pdo->prepare('SELECT id FROM projects WHERE id = :id AND user_id = :uid');
            $own->execute([':id' => $row['id'], ':uid' => $claims['uid']]);
            if (!$own->fetch()) send_json(403, ['error' => 'Forbidden']);
        }
        send_json(200, ['project' => $row]);
    }

    $claims = require_auth();
    $stmt = $pdo->prepare('SELECT id, slug, title, mcu_type, is_public, updated_at FROM projects WHERE user_id = :uid ORDER BY updated_at DESC LIMIT 100');
    $stmt->execute([':uid' => $claims['uid']]);
    send_json(200, ['projects' => $stmt->fetchAll()]);
}

if ($method === 'POST') {
    $claims = require_auth();
    $body = read_json_body();
    $slug = trim((string)($body['slug'] ?? bin2hex(random_bytes(8))));
    $title = trim((string)($body['title'] ?? 'Untitled Circuit'));
    $mcuType = trim((string)($body['mcu_type'] ?? 'arduino-uno'));
    $diagram = json_encode($body['diagram'] ?? new stdClass(), JSON_UNESCAPED_UNICODE);
    $files = json_encode($body['files'] ?? [], JSON_UNESCAPED_UNICODE);
    $isPublic = !empty($body['is_public']) ? 1 : 0;

    $stmt = $pdo->prepare('SELECT id, user_id FROM projects WHERE slug = :slug LIMIT 1');
    $stmt->execute([':slug' => $slug]);
    $existing = $stmt->fetch();

    if ($existing) {
        if ((int)$existing['user_id'] !== (int)$claims['uid']) {
            send_json(403, ['error' => 'Forbidden: project slug owned by another user']);
        }
        $upd = $pdo->prepare(
            'UPDATE projects
             SET title = :title, mcu_type = :mcu, diagram_json = :diag, files_json = :files, is_public = :pub
             WHERE id = :id AND user_id = :uid'
        );
        $upd->execute([
            ':title' => $title,
            ':mcu' => $mcuType,
            ':diag' => $diagram,
            ':files' => $files,
            ':pub' => $isPublic,
            ':id' => $existing['id'],
            ':uid' => $claims['uid'],
        ]);
    } else {
        $ins = $pdo->prepare(
            'INSERT INTO projects (user_id, slug, title, mcu_type, diagram_json, files_json, is_public)
             VALUES (:uid, :slug, :title, :mcu, :diag, :files, :pub)'
        );
        $ins->execute([
            ':uid' => $claims['uid'],
            ':slug' => $slug,
            ':title' => $title,
            ':mcu' => $mcuType,
            ':diag' => $diagram,
            ':files' => $files,
            ':pub' => $isPublic,
        ]);
    }
    send_json(200, ['slug' => $slug, 'saved' => true]);
}

send_json(405, ['error' => 'Method not allowed']);
