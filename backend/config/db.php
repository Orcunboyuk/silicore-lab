<?php
declare(strict_types=1);

/**
 * SILICORE LAB — Web Eko PDO MySQL & Auth Config
 * Üretim ortamında env değişkenlerini cPanel / LiteSpeed üzerinden tanımlayın.
 */

set_exception_handler(static function (Throwable $e): void {
    error_log('[SILICORE LAB] Unhandled exception: ' . $e->getMessage());
    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
        header('X-Content-Type-Options: nosniff');
    }
    echo json_encode(['error' => 'Internal server error'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
});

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

function handle_cors(): void {
    $origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
    $allowedRaw = (string)(getenv('SILICORE_CORS_ORIGIN') ?: '');
    $allowedOrigins = array_values(array_filter(array_map('trim', explode(',', $allowedRaw))));

    if ($origin !== '') {
        $isAllowed = in_array($origin, $allowedOrigins, true);
        if (!$isAllowed && getenv('SILICORE_APP_ENV') === 'development') {
            $parsed = parse_url($origin);
            $host = is_array($parsed) ? (string)($parsed['host'] ?? '') : '';
            if ($host === 'localhost' || $host === '127.0.0.1') {
                $isAllowed = true;
            }
        }
        if ($isAllowed) {
            header("Access-Control-Allow-Origin: {$origin}");
            header('Vary: Origin');
        }
    }

    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
    header('Access-Control-Max-Age: 600');

    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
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
    if (PHP_SAPI === 'cli') {
        return 'dev-only-silicore-local-jwt-secret-change-in-prod';
    }
    $appEnv = strtolower(trim((string)(getenv('SILICORE_APP_ENV') ?: '')));
    $remoteAddr = (string)($_SERVER['REMOTE_ADDR'] ?? '');
    $serverAddr = (string)($_SERVER['SERVER_ADDR'] ?? '');
    $isLoopback = in_array($remoteAddr, ['127.0.0.1', '::1'], true)
        && in_array($serverAddr, ['127.0.0.1', '::1', ''], true);
    if ($appEnv === 'development' && $isLoopback) {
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
    $decoded = base64_decode(strtr($data, '-_', '+/'), true);
    return is_string($decoded) ? $decoded : '';
}

function issue_token(array $claims): string {
    $now = time();
    $header = b64url_encode(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
    $claims['iat'] = $now;
    $claims['exp'] = $now + 86400 * 7;
    $body = b64url_encode(json_encode($claims));
    $sig = b64url_encode(hash_hmac('sha256', "$header.$body", jwt_secret(), true));
    return "$header.$body.$sig";
}

function extract_authorization_header(): string {
    if (!empty($_SERVER['HTTP_AUTHORIZATION'])) {
        return (string)$_SERVER['HTTP_AUTHORIZATION'];
    }
    if (!empty($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
        return (string)$_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
    }
    if (function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $k => $v) {
                if (strtolower((string)$k) === 'authorization') {
                    return (string)$v;
                }
            }
        }
    }
    return '';
}

function require_auth(): array {
    $hdr = extract_authorization_header();
    if (!preg_match('/^Bearer\s+(\S+)$/i', trim($hdr), $m)) {
        send_json(401, ['error' => 'Unauthorized']);
    }
    $parts = explode('.', $m[1]);
    if (count($parts) !== 3) {
        send_json(401, ['error' => 'Invalid token']);
    }
    [$h, $b, $s] = $parts;
    $header = json_decode(b64url_decode($h), true);
    if (!is_array($header) || ($header['alg'] ?? null) !== 'HS256' || (($header['typ'] ?? 'JWT') !== 'JWT')) {
        send_json(401, ['error' => 'Unsupported token algorithm']);
    }
    $expected = b64url_encode(hash_hmac('sha256', "$h.$b", jwt_secret(), true));
    if (!hash_equals($expected, $s)) {
        send_json(401, ['error' => 'Invalid signature']);
    }
    $claims = json_decode(b64url_decode($b), true);
    if (
        !is_array($claims)
        || !isset($claims['exp'])
        || !is_int($claims['exp'])
        || $claims['exp'] <= time()
        || !isset($claims['uid'])
        || !is_int($claims['uid'])
        || $claims['uid'] <= 0
        || !isset($claims['role'])
        || !in_array($claims['role'], ['student', 'instructor', 'admin'], true)
    ) {
        send_json(401, ['error' => 'Invalid or expired token']);
    }
    return $claims;
}
