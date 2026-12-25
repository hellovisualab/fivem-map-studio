<?php
/**
 * Imagenes subidas (capas e iconos). Se guardan en uploads/ fuera de dist y se sirven por aqui,
 * porque esa carpeta no es accesible por URL.
 * GET ?u=&f=       -> la imagen (publica: el nombre lleva 64 bits aleatorios)
 * GET              -> {assets: [{name, size, url}]} del usuario
 * POST file        -> sube una imagen
 * DELETE ?name=    -> la borra
 */

declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

/** Formatos que el editor sabe dibujar. Sin SVG: puede llevar scripts y se serviria desde este origen. */
const FMS_IMAGE_TYPES = ['image/png' => 'png', 'image/jpeg' => 'jpg', 'image/webp' => 'webp', 'image/gif' => 'gif'];
const FMS_MAX_IMAGE_BYTES = 10485760;

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if (($method === 'GET' || $method === 'HEAD') && isset($_GET['f'])) {
    $name = (string) $_GET['f'];
    $path = fms_assets_dir((int) ($_GET['u'] ?? 0)) . '/' . $name;
    $type = array_search(strtolower(pathinfo($name, PATHINFO_EXTENSION)), FMS_IMAGE_TYPES, true);
    if (!preg_match('/^[a-f0-9]{16}-[A-Za-z0-9_-]{1,80}\.[a-z]{3,4}$/', $name) || $type === false || !is_file($path)) {
        fms_fail('File not found', 404);
    }
    header('Content-Type: ' . $type);
    header('Content-Length: ' . filesize($path));
    header('Cache-Control: public, max-age=31536000, immutable');
    readfile($path);
    exit;
}

$user = fms_require_user();
$userId = (int) $user['id'];
$pdo = fms_db();
fms_profile($pdo, $user);
$dir = fms_assets_dir($userId);
$url = static fn (string $name): string => FMS_BASE_PATH . '/api/assets.php?u=' . $userId . '&f=' . rawurlencode($name);

if ($method === 'GET') {
    $files = [];
    foreach (is_dir($dir) ? (scandir($dir) ?: []) : [] as $f) {
        if (is_file($dir . '/' . $f)) {
            $files[] = ['name' => $f, 'size' => filesize($dir . '/' . $f), 'url' => $url($f)];
        }
    }
    fms_ok(['assets' => $files]);
}

if ($method === 'POST') {
    $file = $_FILES['file'] ?? null;
    $error = is_array($file) ? (int) $file['error'] : UPLOAD_ERR_NO_FILE;
    if ($error === UPLOAD_ERR_INI_SIZE || ($file === null && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > fms_ini_bytes((string) ini_get('post_max_size')))) {
        fms_fail('This image is larger than the server accepts (upload_max_filesize = ' . ini_get('upload_max_filesize') . ').', 413, 'too_large');
    }
    if ($error !== UPLOAD_ERR_OK) {
        fms_fail('No image was received.');
    }
    $size = (int) $file['size'];
    if ($size <= 0 || $size > FMS_MAX_IMAGE_BYTES) {
        fms_fail('Images can be up to 10 MB.', 413, 'too_large');
    }
    // El tipo sale del contenido: el nombre puede venir sin extension o mentir.
    $info = @getimagesize($file['tmp_name']);
    $ext = is_array($info) ? (FMS_IMAGE_TYPES[$info['mime']] ?? null) : null;
    if ($ext === null) {
        fms_fail('Use a PNG, JPG, WebP or GIF image.', 415);
    }
    if (!is_dir($dir) && !mkdir($dir, 0775, true) && !is_dir($dir)) {
        fms_fail('The server cannot write to its uploads folder.', 500, 'uploads_not_writable');
    }
    $stem = substr((string) preg_replace('/[^A-Za-z0-9_-]+/', '_', pathinfo((string) $file['name'], PATHINFO_FILENAME)), 0, 60);
    $name = bin2hex(random_bytes(8)) . '-' . ($stem !== '' ? $stem : 'image') . '.' . $ext;
    if (!@move_uploaded_file($file['tmp_name'], $dir . '/' . $name)) {
        fms_fail('The server cannot write to its uploads folder.', 500, 'uploads_not_writable');
    }
    $pdo->prepare('UPDATE profiles SET storage_used = storage_used + ? WHERE user_id = ?')->execute([$size, $userId]);
    fms_ok(['name' => $name, 'size' => $size, 'url' => $url($name)]);
}

if ($method === 'DELETE') {
    $name = basename((string) ($_GET['name'] ?? ''));
    $path = $dir . '/' . $name;
    if ($name === '' || !is_file($path)) {
        fms_fail('File not found', 404);
    }
    $size = (int) filesize($path);
    unlink($path);
    $pdo->prepare('UPDATE profiles SET storage_used = GREATEST(storage_used - ?, 0) WHERE user_id = ?')->execute([$size, $userId]);
    fms_ok(['deleted' => true]);
}

fms_fail('Method not allowed', 405);
