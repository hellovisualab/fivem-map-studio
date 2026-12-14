<?php
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';
$user = fms_require_user(); $userId = (int) $user['id'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = fms_db(); fms_profile($pdo, $user);
$base = dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'uploads' . DIRECTORY_SEPARATOR . 'assets' . DIRECTORY_SEPARATOR . $userId;
if ($method === 'GET') { $files = []; if (is_dir($base)) foreach (scandir($base) ?: [] as $f) { if ($f === '.' || $f === '..') continue; $files[] = ['name' => $f, 'size' => filesize($base . DIRECTORY_SEPARATOR . $f), 'url' => '/fivem-map-studio/uploads/assets/' . $userId . '/' . rawurlencode($f)]; } fms_ok(['assets' => $files]); }
if ($method === 'POST') {
  if (empty($_FILES['file']) || ($_FILES['file']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) fms_fail('Archivo requerido');
  $size = (int) $_FILES['file']['size']; if ($size <= 0 || $size > 10485760) fms_fail('Archivo demasiado grande (max 10MB)');
  $orig = (string) ($_FILES['file']['name'] ?? 'asset'); $ext = strtolower(pathinfo($orig, PATHINFO_EXTENSION));
  if (!in_array($ext, ['png','jpg','jpeg','webp','gif','svg'], true)) fms_fail('Tipo de archivo no permitido');
  if (!is_dir($base)) mkdir($base, 0775, true);
  $name = bin2hex(random_bytes(8)) . '-' . preg_replace('/[^A-Za-z0-9._-]/', '_', basename($orig));
  if (!move_uploaded_file($_FILES['file']['tmp_name'], $base . DIRECTORY_SEPARATOR . $name)) fms_fail('No se pudo guardar el archivo', 500);
  $pdo->prepare('UPDATE profiles SET storage_used = storage_used + ? WHERE user_id = ?')->execute([$size, $userId]);
  fms_ok(['name' => $name, 'size' => $size, 'url' => '/fivem-map-studio/uploads/assets/' . $userId . '/' . rawurlencode($name)]);
}
if ($method === 'DELETE') { $name = basename((string) ($_GET['name'] ?? '')); $path = $base . DIRECTORY_SEPARATOR . $name; if ($name === '' || !is_file($path)) fms_fail('Archivo no encontrado', 404); $size = (int) filesize($path); unlink($path); $pdo->prepare('UPDATE profiles SET storage_used = GREATEST(storage_used - ?, 0) WHERE user_id = ?')->execute([$size, $userId]); fms_ok(['deleted' => true]); }
fms_fail('Metodo no permitido', 405);
