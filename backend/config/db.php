<?php
declare(strict_types=1);

/**
 * SILICORE LAB — Web Eko PDO MySQL & Auth Config
 * Üretim ortamında env değişkenlerini cPanel / LiteSpeed üzerinden tanımlayın.
 */

function db_connect(): PDO {
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $host = getenv('SILICORE_DB_HOST') ?: '127.0.0.1';
    $name = getenv('SILICORE_DB_NAME') ?: 'silicore_lab';
    $user = getenv('SILICORE_DB_USER') ?: 'root';
    $pass = getenv('SILICORE_DB_PASS') ?: '';

    $dsn = "mysql:host={$host};dbname={$name};charset=utf8mb4";
    $pdo = new PDO($dsn, $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    return $pdo;
}

function send_json(int $status, array $payload): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function read_json_body(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function jwt_secret(): string {
    $envSecret = getenv('SILICORE_JWT_SECRET');
    if (is_string($envSecret) && strlen($envSecret) >= 32) {
        return $envSecret;
    }
    $host = (string)($_SERVER['HTTP_HOST'] ?? 'localhost');
    if (PHP_SAPI === 'cli' || str_starts_with($host, '127.0.0.1') || str_starts_with($host, 'localhost')) {
        return 'dev-only-silicore-local-jwt-secret-change-in-prod';
    }
    send_json(500, ['error' => 'Server misconfiguration: SILICORE_JWT_SECRET unset']);
}

function b64url_encode(string $data): string {
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function b64url_decode(string $data): string {
    $pad = strlen($data) % 4;
    if ($pad > 0) {
        $data .= str_repeat('=', 4 - $pad);
    }
    return base64_decode(strtr($data, '-_', '+/')) ?: '';
}

function issue_token(array $claims): string {
    $header = b64url_encode(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
    $claims['exp'] = time() + 86400 * 7;
    $body = b64url_encode(json_encode($claims));
    $sig = b64url_encode(hash_hmac('sha256', "$header.$body", jwt_secret(), true));
    return "$header.$body.$sig";
}

function require_auth(): array {
    $hdr = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (!preg_match('/Bearer\s+(\S+)/i', $hdr, $m)) {
        send_json(401, ['error' => 'Unauthorized']);
    }
    $parts = explode('.', $m[1]);
    if (count($parts) !== 3) {
        send_json(401, ['error' => 'Invalid token']);
    }
    [$h, $b, $s] = $parts;
    $expected = b64url_encode(hash_hmac('sha256', "$h.$b", jwt_secret(), true));
    if (!hash_equals($expected, $s)) {
        send_json(401, ['error' => 'Invalid signature']);
    }
    $claims = json_decode(b64url_decode($b), true);
    if (!is_array($claims) || ($claims['exp'] ?? 0) < time()) {
        send_json(401, ['error' => 'Token expired']);
    }
    return $claims;
}
