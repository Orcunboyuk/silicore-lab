<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';

$pdo = db_connect();
$claims = require_auth();
$method = $_SERVER['REQUEST_METHOD'];
$body = read_json_body();

if ($method === 'GET') {
    $cid = (int)($_GET['classroom_id'] ?? 0);
    if ($cid <= 0) send_json(422, ['error' => 'classroom_id required']);

    $roomStmt = $pdo->prepare('SELECT instructor_id FROM classrooms WHERE id = :cid LIMIT 1');
    $roomStmt->execute([':cid' => $cid]);
    $room = $roomStmt->fetch();
    if (!$room) send_json(404, ['error' => 'Classroom not found']);

    $isOwnerOrAdmin = ((int)$room['instructor_id'] === (int)$claims['uid']) || ($claims['role'] === 'admin');
    if (!$isOwnerOrAdmin) {
        $memStmt = $pdo->prepare('SELECT 1 FROM classroom_members WHERE classroom_id = :cid AND user_id = :uid LIMIT 1');
        $memStmt->execute([':cid' => $cid, ':uid' => $claims['uid']]);
        if (!$memStmt->fetch()) {
            send_json(403, ['error' => 'Forbidden']);
        }
    }

    $stmt = $pdo->prepare('SELECT * FROM assignments WHERE classroom_id = :cid ORDER BY created_at DESC');
    $stmt->execute([':cid' => $cid]);
    send_json(200, ['assignments' => $stmt->fetchAll()]);
}

if ($method === 'POST') {
    if ($claims['role'] !== 'instructor' && $claims['role'] !== 'admin') {
        send_json(403, ['error' => 'Instructor role required']);
    }
    $cid = (int)($body['classroom_id'] ?? 0);
    $title = trim((string)($body['title'] ?? ''));
    if ($cid <= 0 || $title === '') send_json(422, ['error' => 'classroom_id and title required']);

    $roomStmt = $pdo->prepare('SELECT instructor_id FROM classrooms WHERE id = :cid LIMIT 1');
    $roomStmt->execute([':cid' => $cid]);
    $room = $roomStmt->fetch();
    if (!$room) send_json(404, ['error' => 'Classroom not found']);
    if ($claims['role'] !== 'admin' && (int)$room['instructor_id'] !== (int)$claims['uid']) {
        send_json(403, ['error' => 'Forbidden: not classroom instructor']);
    }

    $stmt = $pdo->prepare(
        'INSERT INTO assignments (classroom_id, title, instructions_md, starter_diagram_json, starter_files_json, autograder_scenario_json, max_score, due_at)
         VALUES (:cid, :title, :inst, :diag, :files, :scen, :maxs, :due)'
    );
    $stmt->execute([
        ':cid' => $cid,
        ':title' => $title,
        ':inst' => (string)($body['instructions_md'] ?? ''),
        ':diag' => json_encode($body['starter_diagram'] ?? new stdClass(), JSON_UNESCAPED_UNICODE),
        ':files' => json_encode($body['starter_files'] ?? [], JSON_UNESCAPED_UNICODE),
        ':scen' => json_encode($body['autograder_scenario'] ?? new stdClass(), JSON_UNESCAPED_UNICODE),
        ':maxs' => (float)($body['max_score'] ?? 100),
        ':due' => $body['due_at'] ?? null,
    ]);
    send_json(201, ['id' => (int)$pdo->lastInsertId()]);
}

send_json(405, ['error' => 'Method not allowed']);
