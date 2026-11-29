<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/smtp.php';

$action = $_GET['action'] ?? '';
$body = read_json_body();
$pdo = db_connect();

if ($action === 'register' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');
    $fullName = trim((string)($body['full_name'] ?? ''));
    $role = in_array($body['role'] ?? '', ['student', 'instructor'], true) ? $body['role'] : 'student';
    $instType = str_ends_with($email, '.k12.tr') || str_ends_with($email, '.meb.gov.tr')
        ? 'meb_school'
        : (str_ends_with($email, '.edu.tr') ? 'university' : 'individual');

    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 8 || $fullName === '') {
        send_json(422, ['error' => 'Valid email, full_name and >=8 char password required']);
    }

    $token = bin2hex(random_bytes(16));
    $hash = password_hash($password, PASSWORD_ARGON2ID);
    $stmt = $pdo->prepare(
        'INSERT INTO users (email, password_hash, full_name, role, institution_type, verify_token)
         VALUES (:email, :hash, :name, :role, :inst, :tok)'
    );
    try {
        $stmt->execute([
            ':email' => $email,
            ':hash' => $hash,
            ':name' => $fullName,
            ':role' => $role,
            ':inst' => $instType,
            ':tok' => $token,
        ]);
    } catch (PDOException $e) {
        send_json(409, ['error' => 'Account already exists']);
    }

    $uid = (int)$pdo->lastInsertId();
    send_system_email($email, 'SILICORE LAB Hesap Doğrulama', "Doğrulama kodunuz: {$token}");
    send_json(201, [
        'token' => issue_token(['uid' => $uid, 'role' => $role, 'inst' => $instType]),
        'user' => ['id' => $uid, 'email' => $email, 'full_name' => $fullName, 'role' => $role, 'institution_type' => $instType],
    ]);
}

if ($action === 'login' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');
    $stmt = $pdo->prepare('SELECT id, email, password_hash, full_name, role, institution_type FROM users WHERE email = :email LIMIT 1');
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch();
    if (!$user || !password_verify($password, $user['password_hash'])) {
        send_json(401, ['error' => 'Invalid credentials']);
    }
    send_json(200, [
        'token' => issue_token(['uid' => (int)$user['id'], 'role' => $user['role'], 'inst' => $user['institution_type']]),
        'user' => [
            'id' => (int)$user['id'],
            'email' => $user['email'],
            'full_name' => $user['full_name'],
            'role' => $user['role'],
            'institution_type' => $user['institution_type'],
        ],
    ]);
}

send_json(400, ['error' => 'Unknown auth action']);
