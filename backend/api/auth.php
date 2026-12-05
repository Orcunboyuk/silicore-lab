<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/smtp.php';

handle_cors();

$action = (string)($_GET['action'] ?? '');
$method = (string)($_SERVER['REQUEST_METHOD'] ?? 'GET');
$body = read_json_body();
$pdo = db_connect();

$hashAlgo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT;

if ($action === 'me' && $method === 'GET') {
    $claims = require_auth();
    $stmt = $pdo->prepare(
        'SELECT id, email, full_name, role, institution_name, institution_type, email_verified, created_at
         FROM users WHERE id = :id LIMIT 1'
    );
    $stmt->execute([':id' => $claims['uid']]);
    $user = $stmt->fetch();
    if (!$user) {
        send_json(401, ['error' => 'Account not found']);
    }
    send_json(200, [
        'user' => [
            'id' => (int)$user['id'],
            'email' => $user['email'],
            'full_name' => $user['full_name'],
            'role' => $user['role'],
            'institution_name' => $user['institution_name'],
            'institution_type' => $user['institution_type'],
            'email_verified' => (bool)$user['email_verified'],
        ],
    ]);
}

if ($action === 'register' && $method === 'POST') {
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');
    $fullName = trim((string)($body['full_name'] ?? ''));
    $institutionName = trim((string)($body['institution_name'] ?? ''));
    $requestedRole = trim((string)($body['role'] ?? 'student'));
    $inviteCode = trim((string)($body['invite_code'] ?? ''));

    $role = 'student';
    if ($requestedRole === 'instructor') {
        $expectedInvite = (string)(getenv('SILICORE_INSTRUCTOR_INVITE_CODE') ?: '');
        if ($expectedInvite === '' || $inviteCode === '' || !hash_equals($expectedInvite, $inviteCode)) {
            send_json(403, ['error' => 'Instructor registration requires a valid institutional invite code']);
        }
        $role = 'instructor';
    } elseif ($requestedRole !== '' && $requestedRole !== 'student') {
        send_json(422, ['error' => 'Invalid role requested']);
    }

    $instType = str_ends_with($email, '.k12.tr') || str_ends_with($email, '.meb.gov.tr')
        ? 'meb_school'
        : (str_ends_with($email, '.edu.tr') ? 'university' : 'individual');

    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 8 || $fullName === '') {
        send_json(422, ['error' => 'Valid email, full_name and >=8 char password required']);
    }

    $token = bin2hex(random_bytes(16));
    $hash = password_hash($password, $hashAlgo);
    $stmt = $pdo->prepare(
        'INSERT INTO users (email, password_hash, full_name, role, institution_name, institution_type, verify_token)
         VALUES (:email, :hash, :name, :role, :instName, :instType, :tok)'
    );
    try {
        $stmt->execute([
            ':email' => $email,
            ':hash' => $hash,
            ':name' => $fullName,
            ':role' => $role,
            ':instName' => $institutionName !== '' ? $institutionName : null,
            ':instType' => $instType,
            ':tok' => $token,
        ]);
    } catch (PDOException $e) {
        $sqlState = (string)$e->getCode();
        $driverCode = (int)($e->errorInfo[1] ?? 0);
        if ($sqlState === '23000' || $driverCode === 1062) {
            send_json(409, ['error' => 'Account already exists']);
        }
        send_json(500, ['error' => 'Database error during registration']);
    }

    $uid = (int)$pdo->lastInsertId();
    send_system_email($email, 'SILICORE LAB Hesap Doğrulama', "Doğrulama kodunuz: {$token}");
    send_json(201, [
        'token' => issue_token(['uid' => $uid, 'role' => $role, 'inst' => $instType]),
        'user' => [
            'id' => $uid,
            'email' => $email,
            'full_name' => $fullName,
            'role' => $role,
            'institution_name' => $institutionName !== '' ? $institutionName : null,
            'institution_type' => $instType,
            'email_verified' => false,
        ],
    ]);
}

if ($action === 'login' && $method === 'POST') {
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');
    if ($email === '' || $password === '') {
        send_json(422, ['error' => 'Email and password required']);
    }
    $stmt = $pdo->prepare(
        'SELECT id, email, password_hash, full_name, role, institution_name, institution_type, email_verified
         FROM users WHERE email = :email LIMIT 1'
    );
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch();
    if (!$user || !password_verify($password, (string)$user['password_hash'])) {
        send_json(401, ['error' => 'Invalid credentials']);
    }
    send_json(200, [
        'token' => issue_token(['uid' => (int)$user['id'], 'role' => $user['role'], 'inst' => $user['institution_type']]),
        'user' => [
            'id' => (int)$user['id'],
            'email' => $user['email'],
            'full_name' => $user['full_name'],
            'role' => $user['role'],
            'institution_name' => $user['institution_name'],
            'institution_type' => $user['institution_type'],
            'email_verified' => (bool)$user['email_verified'],
        ],
    ]);
}

if ($action === 'verify' && $method === 'POST') {
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $token = trim((string)($body['token'] ?? ''));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $token === '') {
        send_json(422, ['error' => 'Valid email and verification token required']);
    }
    $stmt = $pdo->prepare('SELECT id, email_verified, verify_token FROM users WHERE email = :email LIMIT 1');
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch();
    if (!$user) {
        send_json(400, ['error' => 'Invalid verification token']);
    }
    if ((int)$user['email_verified'] === 1) {
        send_json(200, ['verified' => true, 'already_verified' => true]);
    }
    $storedToken = (string)($user['verify_token'] ?? '');
    if ($storedToken === '' || !hash_equals($storedToken, $token)) {
        send_json(400, ['error' => 'Invalid verification token']);
    }
    $upd = $pdo->prepare('UPDATE users SET email_verified = 1, verify_token = NULL WHERE id = :id');
    $upd->execute([':id' => $user['id']]);
    send_json(200, ['verified' => true]);
}

if ($action === 'request_reset' && $method === 'POST') {
    $email = strtolower(trim((string)($body['email'] ?? '')));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        send_json(422, ['error' => 'Valid email required']);
    }
    $stmt = $pdo->prepare('SELECT id FROM users WHERE email = :email LIMIT 1');
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch();
    if ($user) {
        $resetToken = bin2hex(random_bytes(16));
        $upd = $pdo->prepare(
            'UPDATE users
             SET reset_token = :tok, reset_expires_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR)
             WHERE id = :id'
        );
        $upd->execute([':tok' => $resetToken, ':id' => $user['id']]);
        send_system_email(
            $email,
            'SILICORE LAB Şifre Sıfırlama',
            "Şifre sıfırlama kodunuz (1 saat geçerli): {$resetToken}"
        );
    }
    // Always return 200 to avoid account enumeration
    send_json(200, ['sent' => true]);
}

if ($action === 'reset_password' && $method === 'POST') {
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $token = trim((string)($body['token'] ?? ''));
    $newPassword = (string)($body['new_password'] ?? '');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $token === '' || strlen($newPassword) < 8) {
        send_json(422, ['error' => 'Valid email, token and >=8 char new_password required']);
    }
    $stmt = $pdo->prepare(
        'SELECT id, reset_token, reset_expires_at FROM users WHERE email = :email LIMIT 1'
    );
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch();
    $storedToken = is_array($user) ? (string)($user['reset_token'] ?? '') : '';
    $expiresAt = is_array($user) ? (string)($user['reset_expires_at'] ?? '') : '';
    $expiresTs = $expiresAt !== '' ? strtotime($expiresAt . ' UTC') : false;

    if (
        !$user
        || $storedToken === ''
        || !hash_equals($storedToken, $token)
        || $expiresTs === false
        || $expiresTs < time()
    ) {
        send_json(400, ['error' => 'Invalid or expired reset token']);
    }

    $hash = password_hash($newPassword, $hashAlgo);
    $upd = $pdo->prepare(
        'UPDATE users SET password_hash = :hash, reset_token = NULL, reset_expires_at = NULL WHERE id = :id'
    );
    $upd->execute([':hash' => $hash, ':id' => $user['id']]);
    send_json(200, ['reset' => true]);
}

send_json(400, ['error' => 'Unknown auth action']);
