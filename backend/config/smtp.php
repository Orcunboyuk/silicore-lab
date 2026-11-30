<?php
declare(strict_types=1);

/**
 * SILICORE LAB — Web Eko Kurumsal SMTP E-Posta Yardımcı Modülü
 * Öğrenci/eğitmen doğrulama, şifre sıfırlama ve üniversite lisans bildirimleri.
 */

function send_system_email(string $toEmail, string $subject, string $bodyText): bool {
    $toEmail = str_replace(["\r", "\n"], '', trim($toEmail));
    $subject = str_replace(["\r", "\n"], '', trim($subject));
    $safeBody = str_replace(["\r\n.", "\n."], ["\r\n..", "\n.."], $bodyText);
    if (!filter_var($toEmail, FILTER_VALIDATE_EMAIL)) {
        return false;
    }

    $smtpHost = getenv('SILICORE_SMTP_HOST') ?: 'mail.example.edu.tr';
    $smtpPort = (int)(getenv('SILICORE_SMTP_PORT') ?: 587);
    $smtpUser = getenv('SILICORE_SMTP_USER') ?: 'noreply@example.edu.tr';
    $smtpPass = getenv('SILICORE_SMTP_PASS') ?: '';

    // PHP mail() fallback or direct socket STARTTLS SMTP when configured
    if ($smtpPass === '') {
        $headers = "From: SILICORE LAB <{$smtpUser}>\r\nContent-Type: text/plain; charset=UTF-8\r\n";
        return @mail($toEmail, $subject, $safeBody, $headers);
    }

    $fp = @fsockopen($smtpHost, $smtpPort, $errno, $errstr, 8);
    if (!$fp) {
        return false;
    }

    $read = static fn() => fgets($fp, 515) ?: '';
    $write = static function (string $cmd) use ($fp): void {
        fwrite($fp, $cmd . "\r\n");
    };

    $read();
    $write('EHLO silicore-lab.local');
    while (($line = $read()) && substr($line, 3, 1) === '-') {}

    if ($smtpPort === 587) {
        $write('STARTTLS');
        $read();
        @stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLS_CLIENT);
        $write('EHLO silicore-lab.local');
        while (($line = $read()) && substr($line, 3, 1) === '-') {}
    }

    $write('AUTH LOGIN');
    $read();
    $write(base64_encode($smtpUser));
    $read();
    $write(base64_encode($smtpPass));
    $authResp = $read();
    if (!str_starts_with($authResp, '235')) {
        fclose($fp);
        return false;
    }

    $write("MAIL FROM:<{$smtpUser}>");
    $read();
    $write("RCPT TO:<{$toEmail}>");
    $read();
    $write('DATA');
    $read();
    $msg = "From: SILICORE LAB <{$smtpUser}>\r\nTo: <{$toEmail}>\r\nSubject: =?UTF-8?B?"
        . base64_encode($subject)
        . "?=\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n{$safeBody}\r\n.";
    $write($msg);
    $ok = str_starts_with($read(), '250');
    $write('QUIT');
    fclose($fp);
    return $ok;
}
