<?php
declare(strict_types=1);

/**
 * SILICORE LAB — Web Eko Kurumsal SMTP E-Posta Yardımcı Modülü
 * Öğrenci/eğitmen doğrulama, şifre sıfırlama ve üniversite lisans bildirimleri.
 */

function smtp_read_response($fp): array {
    $lastLine = '';
    while (($line = fgets($fp, 515)) !== false) {
        $lastLine = $line;
        if (strlen($line) < 4 || $line[3] !== '-') {
            break;
        }
    }
    $code = strlen($lastLine) >= 3 && ctype_digit(substr($lastLine, 0, 3))
        ? (int)substr($lastLine, 0, 3)
        : 0;
    return [$code, $lastLine];
}

function send_system_email(string $toEmail, string $subject, string $bodyText): bool {
    $toEmail = str_replace(["\r", "\n"], '', trim($toEmail));
    $subject = str_replace(["\r", "\n"], '', trim($subject));
    $safeBody = str_replace(["\r\n.", "\n."], ["\r\n..", "\n.."], $bodyText);
    if (!filter_var($toEmail, FILTER_VALIDATE_EMAIL)) {
        return false;
    }

    $smtpHost = str_replace(["\r", "\n"], '', trim((string)(getenv('SILICORE_SMTP_HOST') ?: 'mail.example.edu.tr')));
    $smtpPort = (int)(getenv('SILICORE_SMTP_PORT') ?: 587);
    $smtpUser = str_replace(["\r", "\n"], '', trim((string)(getenv('SILICORE_SMTP_USER') ?: 'noreply@example.edu.tr')));
    $smtpPass = (string)(getenv('SILICORE_SMTP_PASS') ?: '');

    if ($smtpHost === '' || !filter_var($smtpUser, FILTER_VALIDATE_EMAIL)) {
        return false;
    }

    // PHP mail() fallback when SMTP credentials are not configured
    if ($smtpPass === '') {
        $headers = "From: SILICORE LAB <{$smtpUser}>\r\nContent-Type: text/plain; charset=UTF-8\r\n";
        return @mail($toEmail, $subject, $safeBody, $headers);
    }

    $useImplicitTls = ($smtpPort === 465);
    $remote = ($useImplicitTls ? 'tls://' : 'tcp://') . "{$smtpHost}:{$smtpPort}";
    $context = stream_context_create([
        'ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true,
            'allow_self_signed' => false,
            'peer_name' => $smtpHost,
        ],
    ]);

    $fp = @stream_socket_client($remote, $errno, $errstr, 8, STREAM_CLIENT_CONNECT, $context);
    if (!$fp) {
        return false;
    }
    stream_set_timeout($fp, 8);

    $write = static function (string $cmd) use ($fp): bool {
        return fwrite($fp, $cmd . "\r\n") !== false;
    };
    $fail = static function () use ($fp): bool {
        fclose($fp);
        return false;
    };

    [$code] = smtp_read_response($fp);
    if ($code !== 220) {
        return $fail();
    }

    if (!$write('EHLO silicore-lab.local')) return $fail();
    [$code] = smtp_read_response($fp);
    if ($code !== 250) {
        return $fail();
    }

    if (!$useImplicitTls) {
        if (!$write('STARTTLS')) return $fail();
        [$code] = smtp_read_response($fp);
        if ($code !== 220) {
            return $fail();
        }
        $cryptoMethod = STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT;
        if (defined('STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT')) {
            $cryptoMethod |= STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT;
        }
        $cryptoOk = @stream_socket_enable_crypto($fp, true, $cryptoMethod);
        if ($cryptoOk !== true) {
            return $fail();
        }
        if (!$write('EHLO silicore-lab.local')) return $fail();
        [$code] = smtp_read_response($fp);
        if ($code !== 250) {
            return $fail();
        }
    }

    if (!$write('AUTH LOGIN')) return $fail();
    [$code] = smtp_read_response($fp);
    if ($code !== 334) return $fail();

    if (!$write(base64_encode($smtpUser))) return $fail();
    [$code] = smtp_read_response($fp);
    if ($code !== 334) return $fail();

    if (!$write(base64_encode($smtpPass))) return $fail();
    [$code] = smtp_read_response($fp);
    if ($code !== 235) return $fail();

    if (!$write("MAIL FROM:<{$smtpUser}>")) return $fail();
    [$code] = smtp_read_response($fp);
    if ($code !== 250) return $fail();

    if (!$write("RCPT TO:<{$toEmail}>")) return $fail();
    [$code] = smtp_read_response($fp);
    if ($code !== 250 && $code !== 251) return $fail();

    if (!$write('DATA')) return $fail();
    [$code] = smtp_read_response($fp);
    if ($code !== 354) return $fail();

    $msg = "From: SILICORE LAB <{$smtpUser}>\r\nTo: <{$toEmail}>\r\nSubject: =?UTF-8?B?"
        . base64_encode($subject)
        . "?=\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n{$safeBody}\r\n.";
    if (!$write($msg)) return $fail();
    [$code] = smtp_read_response($fp);
    $ok = ($code === 250);
    $write('QUIT');
    fclose($fp);
    return $ok;
}
