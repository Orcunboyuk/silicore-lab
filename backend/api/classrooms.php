<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';

$pdo = db_connect();
$claims = require_auth();
$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$body = read_json_body();

if ($method === 'GET') {
    if ($claims['role'] === 'instructor' || $claims['role'] === 'admin') {
        $stmt = $pdo->prepare('SELECT * FROM classrooms WHERE instructor_id = :uid ORDER BY created_at DESC');
        $stmt->execute([':uid' => $claims['uid']]);
        send_json(200, ['classrooms' => $stmt->fetchAll()]);
    }
    $stmt = $pdo->prepare(
        'SELECT c.* FROM classrooms c
         INNER JOIN classroom_members m ON m.classroom_id = c.id
         WHERE m.user_id = :uid ORDER BY c.created_at DESC'
    );
    $stmt->execute([':uid' => $claims['uid']]);
    send_json(200, ['classrooms' => $stmt->fetchAll()]);
}

if ($method === 'POST' && $action === 'create') {
    if ($claims['role'] !== 'instructor' && $claims['role'] !== 'admin') {
        send_json(403, ['error' => 'Instructor role required']);
    }
    $title = trim((string)($body['title'] ?? ''));
    if ($title === '') send_json(422, ['error' => 'Classroom title required']);
    $code = strtoupper(substr(bin2hex(random_bytes(4)), 0, 8));
    $tier = ($claims['inst'] ?? '') === 'university' ? 'university_dept' : 'meb_free';
    $stmt = $pdo->prepare('INSERT INTO classrooms (instructor_id, title, join_code, license_tier) VALUES (:uid, :title, :code, :tier)');
    $stmt->execute([':uid' => $claims['uid'], ':title' => $title, ':code' => $code, ':tier' => $tier]);
    send_json(201, ['id' => (int)$pdo->lastInsertId(), 'join_code' => $code, 'license_tier' => $tier]);
}

if ($method === 'POST' && $action === 'join') {
    $code = strtoupper(trim((string)($body['join_code'] ?? '')));
    $stmt = $pdo->prepare('SELECT id FROM classrooms WHERE join_code = :code LIMIT 1');
    $stmt->execute([':code' => $code]);
    $room = $stmt->fetch();
    if (!$room) send_json(404, ['error' => 'Classroom not found']);
    $ins = $pdo->prepare('INSERT IGNORE INTO classroom_members (classroom_id, user_id) VALUES (:cid, :uid)');
    $ins->execute([':cid' => $room['id'], ':uid' => $claims['uid']]);
    send_json(200, ['joined' => true, 'classroom_id' => (int)$room['id']]);
}

if ($method === 'POST' && $action === 'submit') {
    $assignId = (int)($body['assignment_id'] ?? 0);
    $result = $body['autograder_result'] ?? [];
    $score = (float)($result['score'] ?? 0);
    $passed = !empty($result['passed']) ? 1 : 0;

    $stmt = $pdo->prepare(
        'INSERT INTO submissions (assignment_id, student_id, diagram_json, files_json, autograder_result_json, score, passed)
         VALUES (:aid, :uid, :diag, :files, :res, :score, :passed)
         ON DUPLICATE KEY UPDATE diagram_json = VALUES(diagram_json), files_json = VALUES(files_json), autograder_result_json = VALUES(autograder_result_json), score = VALUES(score), passed = VALUES(passed)'
    );
    $stmt->execute([
        ':aid' => $assignId,
        ':uid' => $claims['uid'],
        ':diag' => json_encode($body['diagram'] ?? new stdClass(), JSON_UNESCAPED_UNICODE),
        ':files' => json_encode($body['files'] ?? [], JSON_UNESCAPED_UNICODE),
        ':res' => json_encode($result, JSON_UNESCAPED_UNICODE),
        ':score' => $score,
        ':passed' => $passed,
    ]);
    send_json(200, ['submitted' => true, 'score' => $score, 'passed' => (bool)$passed]);
}

send_json(400, ['error' => 'Invalid classroom request']);
