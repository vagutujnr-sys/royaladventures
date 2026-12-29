<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

/*
|--------------------------------------------------------------------------
| ROYAL ADVENTURES - BOOKING MAILER
|--------------------------------------------------------------------------
| Temporary simplified configuration.
| The token is stored directly inside this file.
*/

$thetoken = 'adfkjdlkjads8u8wewdfjw9j8f3049j304frv09rk09kf9k';


function respond(int $status, array $body): void
{
    http_response_code($status);
    echo json_encode($body);
    exit;
}


/*
|--------------------------------------------------------------------------
| REQUEST METHOD
|--------------------------------------------------------------------------
*/

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    respond(405, ['error' => 'Only POST requests are accepted.']);
}


/*
|--------------------------------------------------------------------------
| AUTHENTICATION
|--------------------------------------------------------------------------
*/

if (strlen($thetoken) < 32) {
    error_log('Royal Adventures mailer: Token is missing or too short.');
    respond(500, ['error' => 'Mailer token is not configured securely.']);
}

$authorization = $_SERVER['HTTP_AUTHORIZATION'] ?? '';

if ((!is_string($authorization) || $authorization === '') &&
    function_exists('getallheaders')) {

    foreach (getallheaders() as $name => $value) {
        if (
            strcasecmp((string) $name, 'Authorization') === 0 &&
            is_string($value)
        ) {
            $authorization = $value;
            break;
        }
    }
}

$expectedAuthorization = 'Bearer ' . $thetoken;

if (
    !is_string($authorization) ||
    !hash_equals($expectedAuthorization, trim($authorization))
) {
    $headerPresent = is_string($authorization) && trim($authorization) !== '';
    error_log(
        'Royal Adventures mailer: Authorization rejected; header ' .
        ($headerPresent ? 'present.' : 'missing.')
    );
    respond(401, ['error' => 'Not authorized.']);
}


/*
|--------------------------------------------------------------------------
| READ REQUEST BODY
|--------------------------------------------------------------------------
*/

$requestBody = file_get_contents('php://input');

if (!is_string($requestBody) || strlen($requestBody) > 250000) {
    respond(413, ['error' => 'Request body is missing or too large.']);
}

$message = json_decode($requestBody, true);

if (!is_array($message)) {
    respond(400, ['error' => 'Request body must be valid JSON.']);
}


/*
|--------------------------------------------------------------------------
| EXTRACT EMAIL DATA
|--------------------------------------------------------------------------
*/

$bookingReference = $message['bookingReference'] ?? null;
$event            = $message['event'] ?? null;
$kind             = $message['kind'] ?? null;
$to               = $message['to'] ?? null;
$replyTo          = $message['replyTo'] ?? null;
$subject          = $message['subject'] ?? null;
$html             = $message['html'] ?? null;


/*
|--------------------------------------------------------------------------
| VALIDATE EMAIL REQUEST
|--------------------------------------------------------------------------
*/

if (
    !is_string($bookingReference) ||
    !preg_match('/^RA-[A-F0-9]{8}$/', $bookingReference) ||

    !is_string($event) ||
    !in_array($event, [
        'booking_request',
        'booking_confirmed',
        'payment_received',
        'booking_cancelled'
    ], true) ||

    !is_string($kind) ||
    !in_array($kind, ['customer', 'operations'], true) ||

    !is_string($to) ||
    filter_var($to, FILTER_VALIDATE_EMAIL) === false ||

    !is_string($replyTo) ||
    filter_var($replyTo, FILTER_VALIDATE_EMAIL) === false ||

    !is_string($subject) ||
    $subject === '' ||
    strlen($subject) > 200 ||
    preg_match('/[\r\n]/', $subject) ||

    !is_string($html) ||
    $html === '' ||
    strlen($html) > 200000
) {
    respond(400, ['error' => 'Email request is invalid.']);
}


/*
|--------------------------------------------------------------------------
| EMAIL HEADERS
|--------------------------------------------------------------------------
*/

$headers = [
    'From: Royal Adventures Cayman <developers@codemathphp.co.za>',
    'Reply-To: ' . $replyTo,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=UTF-8',
    'X-Mailer: PHP/' . phpversion(),
];


/*
|--------------------------------------------------------------------------
| SEND EMAIL
|--------------------------------------------------------------------------
*/

if (!mail($to, $subject, $html, implode("\r\n", $headers))) {

    error_log(
        'Booking mailer could not queue ' .
        $kind . ' email for ' .
        $bookingReference . ' (' . $event . ').'
    );

    respond(502, [
        'error' => 'PHP mail() could not queue the email.'
    ]);
}


/*
|--------------------------------------------------------------------------
| SUCCESS
|--------------------------------------------------------------------------
*/

respond(200, ['ok' => true]);
