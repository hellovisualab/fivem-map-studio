<?php
/**
 * user_data por usuario (borradores/ajustes de herramientas).
 * GET ?k=      -> {value: <v parseado o null>}
 * GET          -> {data: {k: v, ...}}
 * PUT/POST     -> upsert {k, v}
 * DELETE ?k=   -> borra clave
 */

declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

$user = fms_require_user();
$userId = (int) $user['id'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = fms_db();

if ($method === 'GET') {
    $k = trim((string) ($_GET['k'] ?? ''));
    if ($k !== '') {
        if (mb_strlen($k) > 120) {
            fms_fail('Clave demasiado larga');
        }
        $stmt = $pdo->prepare('SELECT v FROM user_data WHERE user_id = ? AND k = ? LIMIT 1');
        $stmt->execute([$userId, $k]);
        $row = $stmt->fetch();
        $raw = is_array($row) ? (string) $row['v'] : null;
        $value = $raw !== null && $raw !== '' ? json_decode($raw, true) : null;
        fms_ok(['key' => $k, 'value' => $value]);
    }

    $stmt = $pdo->prepare('SELECT k, v FROM user_data WHERE user_id = ?');
    $stmt->execute([$userId]);
    $map = [];
    foreach ($stmt->fetchAll() as $row) {
        $raw = (string) $row['v'];
        $map[(string) $row['k']] = $raw !== '' ? json_decode($raw, true) : null;
    }
    fms_ok(['data' => $map]);
}

if ($method === 'PUT' || $method === 'POST') {
    $body = fms_body();
    $k = trim((string) ($body['k'] ?? ''));
    if ($k === '' || mb_strlen($k) > 120) {
        fms_fail('Clave requerida (max 120)');
    }
    if (!array_key_exists('v', $body)) {
        fms_fail('Falta el valor v');
    }
    $v = $body['v'];
    $vJson = is_string($v) ? $v : json_encode($v);
    if ($vJson === false || strlen($vJson) > 16777215) {
        fms_fail('Valor demasiado grande');
    }

    $stmt = $pdo->prepare(
        'INSERT INTO user_data (user_id, k, v) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE v = VALUES(v)'
    );
    $stmt->execute([$userId, $k, $vJson]);

    fms_ok(['key' => $k]);
}

if ($method === 'DELETE') {
    $k = trim((string) ($_GET['k'] ?? ''));
    if ($k === '') {
        fms_fail('Clave requerida');
    }
    $stmt = $pdo->prepare('DELETE FROM user_data WHERE user_id = ? AND k = ?');
    $stmt->execute([$userId, $k]);
    fms_ok(['deleted' => $stmt->rowCount() > 0]);
}

fms_fail('Metodo no permitido', 405);
