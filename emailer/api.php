<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

function respond(int $status, array $body): void
{
    http_response_code($status);
    echo json_encode($body);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    respond(405, ['error' => 'Only POST requests are accepted.']);
}

$tokenFile = __DIR__ . '/../royaladventures-mailer-token.php';
$expectedToken = false;
if (is_readable($tokenFile)) {
    if (!defined('ROYAL_ADVENTURES_MAILER_CONFIG')) {
        define('ROYAL_ADVENTURES_MAILER_CONFIG', true);
    }
    $fileToken = require $tokenFile;
    $expectedToken = is_string($fileToken) ? trim($fileToken) : false;
}
if ($expectedToken === false || $expectedToken === '') {
    $expectedToken = getenv('PHP_MAILER_TOKEN');
    if ($expectedToken === false || $expectedToken === '') {
        $expectedToken = $_SERVER['PHP_MAILER_TOKEN'] ?? $_ENV['PHP_MAILER_TOKEN'] ?? false;
    }
}
$authorization = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
if ((!is_string($authorization) || $authorization === '') && function_exists('getallheaders')) {
    foreach (getallheaders() as $name => $value) {
        if (strcasecmp((string) $name, 'Authorization') === 0 && is_string($value)) {
            $authorization = $value;
            break;
        }
    }
}
if (!is_string($expectedToken) || strlen($expectedToken) < 32) {
    respond(500, ['error' => 'Mailer token is not configured securely.']);
}
if (!is_string($authorization) || !hash_equals('Bearer ' . $expectedToken, $authorization)) {
    respond(401, ['error' => 'Not authorized.']);
}

$requestBody = file_get_contents('php://input');
if (!is_string($requestBody) || strlen($requestBody) > 250000) {
    respond(413, ['error' => 'Request body is missing or too large.']);
}

$message = json_decode($requestBody, true);
if (!is_array($message)) {
    respond(400, ['error' => 'Request body must be valid JSON.']);
}

$bookingReference = $message['bookingReference'] ?? null;
$event = $message['event'] ?? null;
$kind = $message['kind'] ?? null;
$to = $message['to'] ?? null;
$replyTo = $message['replyTo'] ?? null;
$subject = $message['subject'] ?? null;
$html = $message['html'] ?? null;

if (!is_string($bookingReference) || !preg_match('/^RA-[A-F0-9]{8}$/', $bookingReference) ||
    !is_string($event) ||
    !in_array($event, ['booking_request', 'booking_confirmed', 'payment_received', 'booking_cancelled'], true) ||
    !is_string($kind) || !in_array($kind, ['customer', 'operations'], true) ||
    !is_string($to) || filter_var($to, FILTER_VALIDATE_EMAIL) === false ||
    !is_string($replyTo) || filter_var($replyTo, FILTER_VALIDATE_EMAIL) === false ||
    !is_string($subject) || $subject === '' || strlen($subject) > 200 ||
    preg_match('/[\r\n]/', $subject) ||
    !is_string($html) || $html === '' || strlen($html) > 200000) {
    respond(400, ['error' => 'Email request is invalid.']);
}

$headers = [
    'From: Royal Adventures Cayman <developers@codemathphp.co.za>',
    'Reply-To: ' . $replyTo,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=UTF-8',
    'X-Mailer: PHP/' . phpversion(),
];

if (!mail($to, $subject, $html, implode("\r\n", $headers))) {
    error_log('Booking mailer could not queue ' . $kind . ' email for ' . $bookingReference . ' (' . $event . ').');
    respond(502, ['error' => 'PHP mail() could not queue the email.']);
}

respond(200, ['ok' => true]);
