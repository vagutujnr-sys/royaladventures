<?php
declare(strict_types=1);

const MAX_REQUEST_BYTES = 20000;
const RATE_LIMIT_REQUESTS = 5;
const RATE_LIMIT_WINDOW_SECONDS = 600;
const OPERATIONS_EMAIL = 'adventures@royaladventurescayman.com';
const COMPANY_LOGO_URL = 'https://www.royaladventurescayman.com/assets/logo-aClRMhJc.png';
const COMPANY_WEBSITE_URL = 'https://www.royaladventurescayman.com';

function respond(int $status, array $payload): void
{
    http_response_code($status);
    if ($status !== 204) {
        echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }
    exit;
}

function cleanText($value): string
{
    if (!is_string($value)) {
        return '';
    }

    $cleaned = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', '', $value);
    return trim($cleaned ?? '');
}

function isValidDate(string $value): bool
{
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
        return false;
    }

    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value, new DateTimeZone('UTC'));
    return $date !== false && $date->format('Y-m-d') === $value;
}

function checkRateLimit(string $scope, int $maxRequests): ?bool
{
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    $filePath = sys_get_temp_dir() . DIRECTORY_SEPARATOR
        . 'royaladventures-email-' . hash('sha256', $scope . '|' . $ip) . '.json';
    $file = fopen($filePath, 'c+');

    if ($file === false || !flock($file, LOCK_EX)) {
        if ($file !== false) {
            fclose($file);
        }
        return null;
    }

    $storedContents = stream_get_contents($file);
    if ($storedContents === false) {
        flock($file, LOCK_UN);
        fclose($file);
        return null;
    }

    $stored = json_decode($storedContents !== '' ? $storedContents : '[]', true);
    if (json_last_error() !== JSON_ERROR_NONE || !is_array($stored)) {
        flock($file, LOCK_UN);
        fclose($file);
        return null;
    }

    $now = time();
    $cutoff = $now - RATE_LIMIT_WINDOW_SECONDS;
    $timestamps = array_values(array_filter(
        $stored,
        static fn($time) => is_int($time) && $time > $cutoff,
    ));

    if (count($timestamps) >= $maxRequests) {
        flock($file, LOCK_UN);
        fclose($file);
        return false;
    }

    $timestamps[] = $now;
    $encoded = json_encode($timestamps);
    if ($encoded === false) {
        flock($file, LOCK_UN);
        fclose($file);
        return null;
    }
    if (!rewind($file) || !ftruncate($file, 0)) {
        flock($file, LOCK_UN);
        fclose($file);
        return null;
    }
    $written = fwrite($file, $encoded);
    $flushed = fflush($file);
    flock($file, LOCK_UN);
    fclose($file);

    if ($written !== strlen($encoded) || !$flushed) {
        return null;
    }

    return true;
}

function isValidIsoTimestamp($value): bool
{
    if (!is_string($value)
        || !preg_match(
            '/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/D',
            $value,
        )
        || !isValidDate(substr($value, 0, 10))) {
        return false;
    }

    try {
        new DateTimeImmutable($value);
        return true;
    } catch (Exception $exception) {
        return false;
    }
}

function escapeHtml(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function buildHtmlEmail(string $heading, string $intro, array $details, string $footer): string
{
    $rows = '';
    foreach ($details as $label => $value) {
        $rows .= '<tr>'
            . '<th scope="row" align="left" style="padding:12px 14px;border-bottom:1px solid #e5e7eb;color:#16324f;font-size:14px;vertical-align:top;">'
            . escapeHtml((string)$label)
            . '</th>'
            . '<td style="padding:12px 14px;border-bottom:1px solid #e5e7eb;color:#374151;font-size:14px;line-height:1.5;vertical-align:top;word-break:break-word;">'
            . nl2br(escapeHtml((string)$value), false)
            . '</td>'
            . '</tr>';
    }

    return '<!doctype html>'
        . '<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">'
        . '<title>' . escapeHtml($heading) . '</title></head>'
        . '<body style="margin:0;padding:24px 12px;background-color:#f3f6f8;font-family:Arial,Helvetica,sans-serif;">'
        . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">'
        . '<tr><td align="center">'
        . '<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;border-collapse:collapse;background:#ffffff;border-radius:12px;overflow:hidden;">'
        . '<tr><td align="center" style="padding:24px;background:#0b2942;">'
        . '<a href="' . COMPANY_WEBSITE_URL . '" style="text-decoration:none;">'
        . '<img src="' . COMPANY_LOGO_URL . '" width="184" alt="Royal Adventures Cayman" style="display:block;width:184px;max-width:100%;height:auto;border:0;">'
        . '</a></td></tr>'
        . '<tr><td style="padding:28px 24px 12px;">'
        . '<h1 style="margin:0 0 12px;color:#0b2942;font-size:24px;line-height:1.25;">'
        . escapeHtml($heading)
        . '</h1><p style="margin:0;color:#374151;font-size:15px;line-height:1.6;">'
        . escapeHtml($intro)
        . '</p></td></tr>'
        . '<tr><td style="padding:12px 24px 20px;">'
        . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1px solid #e5e7eb;">'
        . $rows
        . '</table></td></tr>'
        . '<tr><td style="padding:0 24px 24px;color:#374151;font-size:14px;line-height:1.6;">'
        . '<p style="margin:0 0 16px;">' . escapeHtml($footer) . '</p>'
        . '<a href="' . COMPANY_WEBSITE_URL . '" style="color:#087e8b;font-weight:bold;text-decoration:none;">Visit Royal Adventures Cayman</a>'
        . '</td></tr>'
        . '<tr><td align="center" style="padding:16px;background:#f3f6f8;color:#6b7280;font-size:12px;">Royal Adventures Cayman</td></tr>'
        . '</table></td></tr></table></body></html>';
}

function sendEmail(
    string $recipient,
    string $sender,
    string $subject,
    string $textBody,
    string $htmlBody,
    string $replyTo,
): bool {
    $boundary = 'ra_alt_' . bin2hex(random_bytes(16));
    $headers = [
        'From: Royal Adventures Cayman <' . $sender . '>',
        'Reply-To: ' . $replyTo,
        'MIME-Version: 1.0',
        'Content-Type: multipart/alternative; boundary="' . $boundary . '"',
        'X-Mailer: Royal Adventures Cayman Email API',
    ];
    $body = '--' . $boundary . "\r\n"
        . "Content-Type: text/plain; charset=UTF-8\r\n"
        . "Content-Transfer-Encoding: 8bit\r\n\r\n"
        . $textBody . "\r\n"
        . '--' . $boundary . "\r\n"
        . "Content-Type: text/html; charset=UTF-8\r\n"
        . "Content-Transfer-Encoding: 8bit\r\n\r\n"
        . $htmlBody . "\r\n"
        . '--' . $boundary . "--\r\n";

    return mail($recipient, $subject, $body, implode("\r\n", $headers));
}

function sendToCustomerAndOperations(
    string $customerEmail,
    string $sender,
    string $operationsText,
    string $customerText,
    string $operationsHtml,
    string $customerHtml,
): bool {
    $operationsSent = sendEmail(
        OPERATIONS_EMAIL,
        $sender,
        'New gear booking request',
        $operationsText,
        $operationsHtml,
        $customerEmail,
    );
    $customerSent = sendEmail(
        $customerEmail,
        $sender,
        'We received your gear booking request',
        $customerText,
        $customerHtml,
        OPERATIONS_EMAIL,
    );

    return $operationsSent && $customerSent;
}

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Vary: Origin');

$configuredOrigins = getenv('ROYAL_ADVENTURES_ALLOWED_ORIGINS')
    ?: 'https://royaladventurescayman.com,https://www.royaladventurescayman.com';
$allowedOrigins = array_values(array_filter(array_map('trim', explode(',', $configuredOrigins))));
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';

if ($origin === '' || !in_array($origin, $allowedOrigins, true)) {
    respond(403, ['ok' => false, 'error' => 'This website is not allowed to use the email service.']);
}

header('Access-Control-Allow-Origin: ' . $origin);
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Max-Age: 600');

$method = $_SERVER['REQUEST_METHOD'] ?? '';
if ($method === 'OPTIONS') {
    respond(204, []);
}

if ($method !== 'POST') {
    header('Allow: POST, OPTIONS');
    respond(405, ['ok' => false, 'error' => 'Use POST to send a request.']);
}

$contentType = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
if (!in_array($contentType, ['application/json', 'text/plain'], true)) {
    respond(415, ['ok' => false, 'error' => 'Send the request as JSON.']);
}

$contentLength = $_SERVER['CONTENT_LENGTH'] ?? '';
if ($contentLength !== '' && (!preg_match('/^\d+$/D', $contentLength) || (int)$contentLength > MAX_REQUEST_BYTES)) {
    respond(413, ['ok' => false, 'error' => 'The request is too large.']);
}

$rateLimit = checkRateLimit('booking_request', RATE_LIMIT_REQUESTS);
if ($rateLimit === null) {
    error_log('Royal Adventures email API: rate-limit storage is unavailable.');
    respond(503, ['ok' => false, 'error' => 'The email service is temporarily unavailable.']);
}
if ($rateLimit === false) {
    respond(429, ['ok' => false, 'error' => 'Too many requests. Please try again later.']);
}

$inputStream = fopen('php://input', 'rb');
if ($inputStream === false) {
    respond(400, ['ok' => false, 'error' => 'The request body could not be read.']);
}
$rawBody = stream_get_contents($inputStream, MAX_REQUEST_BYTES + 1);
fclose($inputStream);

if ($rawBody === false || strlen($rawBody) > MAX_REQUEST_BYTES) {
    respond(413, ['ok' => false, 'error' => 'The request is too large.']);
}

$request = json_decode($rawBody, true);
if (!is_array($request) || json_last_error() !== JSON_ERROR_NONE) {
    respond(400, ['ok' => false, 'error' => 'The request body must be valid JSON.']);
}

if (cleanText($request['website'] ?? '') !== '') {
    respond(200, ['ok' => true]);
}

if (($request['type'] ?? '') !== 'booking_request') {
    respond(422, ['ok' => false, 'error' => 'Unsupported request type.']);
}

$name = cleanText($request['name'] ?? '');
$email = cleanText($request['email'] ?? '');
$phone = cleanText($request['phone'] ?? '');
$location = cleanText($request['location'] ?? '');
$notes = cleanText($request['notes'] ?? '');
$dropoffMethod = $request['dropoffMethod'] ?? '';
$pickupMethod = $request['pickupMethod'] ?? '';
$paymentMethod = $request['paymentMethod'] ?? '';
$items = $request['items'] ?? null;

if ($name === '' || strlen($name) > 100) {
    respond(422, ['ok' => false, 'error' => 'Enter a name of 1 to 100 characters.']);
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 254) {
    respond(422, ['ok' => false, 'error' => 'Enter a valid email address.']);
}
if (strlen($phone) > 40 || strlen($location) > 500 || strlen($notes) > 2000) {
    respond(422, ['ok' => false, 'error' => 'One or more fields exceed the allowed length.']);
}
if (!in_array($dropoffMethod, ['delivery', 'customer_pickup'], true)) {
    respond(422, ['ok' => false, 'error' => 'Choose a valid gear drop-off method.']);
}
if (!in_array($pickupMethod, ['staff_pickup', 'customer_dropoff'], true)) {
    respond(422, ['ok' => false, 'error' => 'Choose a valid gear return method.']);
}
if (!in_array($paymentMethod, ['paypal', 'cash', 'card_in_person', 'bank_transfer'], true)) {
    respond(422, ['ok' => false, 'error' => 'Choose a valid payment preference.']);
}
if (($dropoffMethod === 'delivery' || $pickupMethod === 'staff_pickup') && $location === '') {
    respond(422, ['ok' => false, 'error' => 'Enter the delivery or collection address.']);
}
if (!is_array($items) || count($items) < 1 || count($items) > 10) {
    respond(422, ['ok' => false, 'error' => 'Select between 1 and 10 gear items.']);
}

$today = (new DateTimeImmutable('today', new DateTimeZone('America/Cayman')))->format('Y-m-d');
$cleanItems = [];
foreach ($items as $item) {
    if (!is_array($item)) {
        respond(422, ['ok' => false, 'error' => 'Each gear item must be an object.']);
    }

    $title = cleanText($item['title'] ?? '');
    $quantity = $item['quantity'] ?? null;
    $dropoffDate = $item['dropoffDate'] ?? '';
    $pickupDate = $item['pickupDate'] ?? '';

    if ($title === '' || strlen($title) > 100 || !is_int($quantity) || $quantity < 1 || $quantity > 100) {
        respond(422, ['ok' => false, 'error' => 'A gear item has an invalid name or quantity.']);
    }
    if (!is_string($dropoffDate) || !is_string($pickupDate)
        || !isValidDate($dropoffDate) || !isValidDate($pickupDate)
        || $dropoffDate < $today || $pickupDate < $dropoffDate) {
        respond(422, ['ok' => false, 'error' => 'Check the drop-off and pick-up dates.']);
    }

    $cleanItems[] = [
        'title' => $title,
        'quantity' => $quantity,
        'dropoffDate' => $dropoffDate,
        'pickupDate' => $pickupDate,
    ];
}

$bookingReference = cleanText($request['bookingReference'] ?? '');
$paymentDetails = null;
if ($paymentMethod === 'bank_transfer') {
    $rawPaymentDetails = $request['paymentDetails'] ?? null;
    if (!is_array($rawPaymentDetails)
        || !preg_match('/^RA-[A-Z0-9]{8}$/D', $bookingReference)) {
        respond(422, ['ok' => false, 'error' => 'Bank transfer instructions are unavailable.']);
    }

    $paymentDetails = [
        'bankName' => cleanText($rawPaymentDetails['bankName'] ?? ''),
        'accountName' => cleanText($rawPaymentDetails['accountName'] ?? ''),
        'accountNumber' => cleanText($rawPaymentDetails['accountNumber'] ?? ''),
        'branchName' => cleanText($rawPaymentDetails['branchName'] ?? ''),
        'swiftCode' => cleanText($rawPaymentDetails['swiftCode'] ?? ''),
        'instructions' => cleanText($rawPaymentDetails['instructions'] ?? ''),
    ];
    if ($paymentDetails['bankName'] === '' || strlen($paymentDetails['bankName']) > 100
        || $paymentDetails['accountName'] === '' || strlen($paymentDetails['accountName']) > 100
        || $paymentDetails['accountNumber'] === '' || strlen($paymentDetails['accountNumber']) > 64
        || strlen($paymentDetails['branchName']) > 100
        || strlen($paymentDetails['swiftCode']) > 20
        || strlen($paymentDetails['instructions']) > 500) {
        respond(422, ['ok' => false, 'error' => 'Bank transfer details are incomplete or invalid.']);
    }
}

$sender = getenv('ROYAL_ADVENTURES_EMAIL_FROM') ?: 'no-reply@royaladventurescayman.com';
if (!filter_var(OPERATIONS_EMAIL, FILTER_VALIDATE_EMAIL) || !filter_var($sender, FILTER_VALIDATE_EMAIL)) {
    error_log('Royal Adventures email API: operations recipient or sender email is invalid.');
    respond(503, ['ok' => false, 'error' => 'The email service is not configured.']);
}
if (!function_exists('mail')) {
    error_log('Royal Adventures email API: PHP mail() is unavailable.');
    respond(503, ['ok' => false, 'error' => 'The email service is not configured.']);
}

$dropoffLabels = [
    'delivery' => 'Delivery to customer location',
    'customer_pickup' => 'Customer collects gear',
];
$pickupLabels = [
    'staff_pickup' => 'Team collects gear',
    'customer_dropoff' => 'Customer returns gear',
];
$paymentLabels = [
    'paypal' => 'PayPal',
    'cash' => 'Cash at handoff',
    'card_in_person' => 'Card at handoff',
    'bank_transfer' => 'Bank transfer',
];

$gearLines = [];
foreach ($cleanItems as $item) {
    $gearLines[] = sprintf(
        '%s x %d | Drop-off: %s | Pick-up: %s',
        $item['title'],
        $item['quantity'],
        $item['dropoffDate'],
        $item['pickupDate'],
    );
}

$details = [
    'Booking reference' => $bookingReference !== '' ? $bookingReference : 'Not available',
    'Customer' => $name,
    'Email' => $email,
    'Mobile' => $phone !== '' ? $phone : 'Not provided',
    'Gear drop-off' => $dropoffLabels[$dropoffMethod],
    'Gear return' => $pickupLabels[$pickupMethod],
    'Address / location' => $location !== '' ? $location : 'Not provided',
    'Payment preference' => $paymentLabels[$paymentMethod],
    'Requested gear' => implode("\n", $gearLines),
    'Customer notes' => $notes !== '' ? $notes : 'None',
];

if ($paymentDetails !== null) {
    $transferLines = [
        'Bank: ' . $paymentDetails['bankName'],
        'Account name: ' . $paymentDetails['accountName'],
        'Account number: ' . $paymentDetails['accountNumber'],
    ];
    if ($paymentDetails['branchName'] !== '') {
        $transferLines[] = 'Branch: ' . $paymentDetails['branchName'];
    }
    if ($paymentDetails['swiftCode'] !== '') {
        $transferLines[] = 'SWIFT / BIC: ' . $paymentDetails['swiftCode'];
    }
    $transferLines[] = 'Transfer reference: ' . $bookingReference;
    if ($paymentDetails['instructions'] !== '') {
        $transferLines[] = 'Additional instructions: ' . $paymentDetails['instructions'];
    }
    $details['Bank transfer details'] = implode("\n", $transferLines);
}

$detailsText = '';
foreach ($details as $label => $value) {
    $detailsText .= $label . ":\r\n" . $value . "\r\n\r\n";
}
$operationsText = "A new gear booking request was submitted.\r\n\r\n"
    . $detailsText
    . "This is a request only; it is not a confirmed reservation or payment.";
$customerText = 'Hi ' . $name . ",\r\n\r\n"
    . "We received your gear booking request. Our team will review it and follow up.\r\n\r\n"
    . $detailsText
    . "Your request is not confirmed until staff approval or verified payment.";
$operationsHtml = buildHtmlEmail(
    'New gear booking request',
    'A new request has been submitted through the Royal Adventures Cayman website.',
    $details,
    'This is a request only; it is not a confirmed reservation or payment.',
);
$customerHtml = buildHtmlEmail(
    'We received your booking request',
    'Hi ' . $name . ', our team will review your request and follow up with you.',
    $details,
    'Your request is not confirmed until staff approval or verified payment.',
);
$emailSent = sendToCustomerAndOperations(
    $email,
    $sender,
    $operationsText,
    $customerText,
    $operationsHtml,
    $customerHtml,
);

if (!$emailSent) {
    error_log('Royal Adventures email API: PHP mail() did not accept a notification for each recipient.');
    respond(502, ['ok' => false, 'error' => 'The request could not be sent. Please try again later.']);
}

respond(200, [
    'ok' => true,
    'message' => 'Booking request notifications were submitted for the customer and team. The booking is not confirmed.',
]);
