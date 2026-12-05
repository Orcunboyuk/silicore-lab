<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';

handle_cors();

$pdo = db_connect();
$claims = require_auth();
$method = (string)($_SERVER['REQUEST_METHOD'] ?? 'GET');
$action = (string)($_GET['action'] ?? '');
$body = read_json_body();

if ($method === 'GET' && $action === 'submissions') {
    $assignId = (int)($_GET['assignment_id'] ?? 0);
    if ($assignId <= 0) {
        send_json(422, ['error' => 'assignment_id required']);
    }

    $assignStmt = $pdo->prepare(
        'SELECT a.id, a.classroom_id, c.instructor_id
         FROM assignments a
         INNER JOIN classrooms c ON c.id = a.classroom_id
         WHERE a.id = :aid LIMIT 1'
    );
    $assignStmt->execute([':aid' => $assignId]);
    $assign = $assignStmt->fetch();
    if (!$assign) {
        send_json(404, ['error' => 'Assignment not found']);
    }

    $isOwnerOrAdmin = ((int)$assign['instructor_id'] === (int)$claims['uid']) || ($claims['role'] === 'admin');
    if ($isOwnerOrAdmin) {
        $stmt = $pdo->prepare(
            'SELECT s.id, s.assignment_id, s.student_id, u.full_name, u.email, s.score, s.passed, s.autograder_result_json, s.submitted_at
             FROM submissions s
             INNER JOIN users u ON u.id = s.student_id
             WHERE s.assignment_id = :aid
             ORDER BY s.submitted_at DESC'
        );
        $stmt->execute([':aid' => $assignId]);
        send_json(200, ['submissions' => $stmt->fetchAll()]);
    }

    $memStmt = $pdo->prepare('SELECT 1 FROM classroom_members WHERE classroom_id = :cid AND user_id = :uid LIMIT 1');
    $memStmt->execute([':cid' => $assign['classroom_id'], ':uid' => $claims['uid']]);
    if (!$memStmt->fetch()) {
        send_json(403, ['error' => 'Forbidden']);
    }

    $stmt = $pdo->prepare(
        'SELECT id, assignment_id, student_id, score, passed, autograder_result_json, submitted_at
         FROM submissions
         WHERE assignment_id = :aid AND student_id = :uid LIMIT 1'
    );
    $stmt->execute([':aid' => $assignId, ':uid' => $claims['uid']]);
    $row = $stmt->fetch();
    send_json(200, ['submissions' => $row ? [$row] : []]);
}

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
    if ($title === '') {
        send_json(422, ['error' => 'Classroom title required']);
    }
    $maxStudents = isset($body['max_students']) ? (int)$body['max_students'] : 60;
    if ($maxStudents < 1 || $maxStudents > 2000) {
        send_json(422, ['error' => 'max_students must be between 1 and 2000']);
    }
    $code = strtoupper(substr(bin2hex(random_bytes(4)), 0, 8));
    $tier = ($claims['inst'] ?? '') === 'university' ? 'university_dept' : 'meb_free';
    $stmt = $pdo->prepare(
        'INSERT INTO classrooms (instructor_id, title, join_code, license_tier, max_students)
         VALUES (:uid, :title, :code, :tier, :maxs)'
    );
    $stmt->execute([
        ':uid' => $claims['uid'],
        ':title' => $title,
        ':code' => $code,
        ':tier' => $tier,
        ':maxs' => $maxStudents,
    ]);
    send_json(201, [
        'id' => (int)$pdo->lastInsertId(),
        'title' => $title,
        'join_code' => $code,
        'license_tier' => $tier,
        'max_students' => $maxStudents,
    ]);
}

if ($method === 'POST' && $action === 'join') {
    $code = strtoupper(trim((string)($body['join_code'] ?? '')));
    if ($code === '') {
        send_json(422, ['error' => 'join_code required']);
    }

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare(
            'SELECT id, instructor_id, title, max_students FROM classrooms WHERE join_code = :code LIMIT 1 FOR UPDATE'
        );
        $stmt->execute([':code' => $code]);
        $room = $stmt->fetch();
        if (!$room) {
            $pdo->rollBack();
            send_json(404, ['error' => 'Classroom not found']);
        }

        // Already owner or enrolled -> succeed idempotently even if classroom is at capacity
        if ((int)$room['instructor_id'] === (int)$claims['uid']) {
            $pdo->commit();
            send_json(200, [
                'joined' => true,
                'already_member' => true,
                'classroom_id' => (int)$room['id'],
                'title' => $room['title'],
            ]);
        }

        $existsStmt = $pdo->prepare(
            'SELECT 1 FROM classroom_members WHERE classroom_id = :cid AND user_id = :uid LIMIT 1'
        );
        $existsStmt->execute([':cid' => $room['id'], ':uid' => $claims['uid']]);
        if ($existsStmt->fetch()) {
            $pdo->commit();
            send_json(200, [
                'joined' => true,
                'already_member' => true,
                'classroom_id' => (int)$room['id'],
                'title' => $room['title'],
            ]);
        }

        $cntStmt = $pdo->prepare('SELECT COUNT(*) AS cnt FROM classroom_members WHERE classroom_id = :cid');
        $cntStmt->execute([':cid' => $room['id']]);
        $countRow = $cntStmt->fetch();
        if ($countRow && (int)$countRow['cnt'] >= (int)$room['max_students']) {
            $pdo->rollBack();
            send_json(409, ['error' => 'Classroom capacity reached']);
        }

        $ins = $pdo->prepare('INSERT INTO classroom_members (classroom_id, user_id) VALUES (:cid, :uid)');
        $ins->execute([':cid' => $room['id'], ':uid' => $claims['uid']]);
        $pdo->commit();
        send_json(200, [
            'joined' => true,
            'already_member' => false,
            'classroom_id' => (int)$room['id'],
            'title' => $room['title'],
        ]);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        send_json(500, ['error' => 'Failed to join classroom']);
    }
}

if ($method === 'POST' && $action === 'submit') {
    $assignId = (int)($body['assignment_id'] ?? 0);
    if ($assignId <= 0) {
        send_json(422, ['error' => 'assignment_id required']);
    }

    $assignStmt = $pdo->prepare(
        'SELECT a.id, a.classroom_id, a.max_score, a.due_at, a.autograder_scenario_json, c.instructor_id
         FROM assignments a
         INNER JOIN classrooms c ON c.id = a.classroom_id
         WHERE a.id = :aid LIMIT 1'
    );
    $assignStmt->execute([':aid' => $assignId]);
    $assign = $assignStmt->fetch();
    if (!$assign) {
        send_json(404, ['error' => 'Assignment not found']);
    }

    $isOwnerOrAdmin = ((int)$assign['instructor_id'] === (int)$claims['uid']) || ($claims['role'] === 'admin');
    if (!$isOwnerOrAdmin) {
        $memStmt = $pdo->prepare('SELECT 1 FROM classroom_members WHERE classroom_id = :cid AND user_id = :uid LIMIT 1');
        $memStmt->execute([':cid' => $assign['classroom_id'], ':uid' => $claims['uid']]);
        if (!$memStmt->fetch()) {
            send_json(403, ['error' => 'Forbidden: not enrolled in classroom']);
        }
        if ($assign['due_at'] !== null && (string)$assign['due_at'] !== '') {
            $dueTs = strtotime((string)$assign['due_at'] . ' UTC');
            if ($dueTs !== false && $dueTs < time()) {
                send_json(403, ['error' => 'Assignment deadline has passed']);
            }
        }
    }

    if (!is_array($body['diagram'] ?? null) || !is_array($body['files'] ?? null)) {
        send_json(422, ['error' => 'diagram and files payloads are required']);
    }

    $result = is_array($body['autograder_result'] ?? null) ? $body['autograder_result'] : [];
    $maxScore = max(0.0, (float)($assign['max_score'] ?? 100.0));
    $scenario = json_decode((string)($assign['autograder_scenario_json'] ?? '{}'), true);
    $expectedAssertions = is_array($scenario) && is_array($scenario['assertions'] ?? null)
        ? $scenario['assertions']
        : [];
    $expectedScenarioId = is_array($scenario) && isset($scenario['id']) ? (string)$scenario['id'] : '';

    if ($expectedScenarioId !== '' && isset($result['scenarioId']) && (string)$result['scenarioId'] !== $expectedScenarioId) {
        send_json(422, ['error' => 'AutoGrader result scenarioId does not match assignment']);
    }

    $checks = is_array($result['checks'] ?? null) ? $result['checks'] : [];
    $score = 0.0;
    $passed = 0;

    if (count($expectedAssertions) > 0) {
        $checkById = [];
        foreach ($checks as $chk) {
            if (is_array($chk) && isset($chk['assertionId']) && is_string($chk['assertionId'])) {
                $checkById[$chk['assertionId']] = $chk;
            }
        }
        $passedCount = 0;
        $totalExpected = 0;
        foreach ($expectedAssertions as $assertion) {
            if (!is_array($assertion) || !isset($assertion['id'])) {
                continue;
            }
            $totalExpected += 1;
            $aidKey = (string)$assertion['id'];
            if (isset($checkById[$aidKey]) && !empty($checkById[$aidKey]['passed'])) {
                $passedCount += 1;
            }
        }
        if ($totalExpected > 0) {
            $score = round(($passedCount / $totalExpected) * $maxScore, 2);
            $passed = ($passedCount === $totalExpected) ? 1 : 0;
        }
    } else {
        $rawScore = (float)($result['score'] ?? 0.0);
        if (!is_finite($rawScore)) {
            $rawScore = 0.0;
        }
        $score = round(max(0.0, min($maxScore, $rawScore)), 2);
        $passed = (!empty($result['passed']) && $score >= $maxScore) ? 1 : 0;
    }

    $storedResult = [
        'scenarioId' => (string)($result['scenarioId'] ?? $expectedScenarioId),
        'durationMs' => max(0, (int)($result['durationMs'] ?? 0)),
        'checks' => $checks,
        'score' => $score,
        'maxScore' => $maxScore,
        'passed' => (bool)$passed,
        'verificationMode' => 'client_rubric_verified_pending_review',
        'recordedAt' => gmdate('c'),
    ];

    $stmt = $pdo->prepare(
        'INSERT INTO submissions (assignment_id, student_id, diagram_json, files_json, autograder_result_json, score, passed)
         VALUES (:aid, :uid, :diag, :files, :res, :score, :passed)
         ON DUPLICATE KEY UPDATE
           diagram_json = VALUES(diagram_json),
           files_json = VALUES(files_json),
           autograder_result_json = VALUES(autograder_result_json),
           score = VALUES(score),
           passed = VALUES(passed)'
    );
    $stmt->execute([
        ':aid' => $assignId,
        ':uid' => $claims['uid'],
        ':diag' => json_encode($body['diagram'] ?? new stdClass(), JSON_UNESCAPED_UNICODE),
        ':files' => json_encode($body['files'] ?? [], JSON_UNESCAPED_UNICODE),
        ':res' => json_encode($storedResult, JSON_UNESCAPED_UNICODE),
        ':score' => $score,
        ':passed' => $passed,
    ]);
    send_json(200, [
        'submitted' => true,
        'score' => $score,
        'max_score' => $maxScore,
        'passed' => (bool)$passed,
    ]);
}

send_json(400, ['error' => 'Invalid classroom request']);
