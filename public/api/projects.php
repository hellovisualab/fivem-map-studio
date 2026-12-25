<?php
/**
 * Proyectos, aislados por user_id.
 * GET            -> lista con miniatura y resumen, sin el documento (ProjectSummary[])
 * GET ?id=       -> uno con data
 * POST           -> crea o guarda {id?, name, type?, data, thumbnail?, summary?}
 * PUT/PATCH      -> actualiza solo los campos enviados
 * DELETE ?id=    -> borra
 */

declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

// Un mapa propio va incrustado en el documento y puede ocupar decenas de MB.
ini_set('memory_limit', '256M');

$user = fms_require_user();
$userId = (int) $user['id'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = fms_db();

function fms_valid_id(string $id): string {
    if (!preg_match('/^[A-Za-z0-9_-]{1,64}$/', $id)) {
        fms_fail('Invalid project id');
    }
    return $id;
}

/** Lo que el panel muestra de un proyecto, sacado de su documento. */
function fms_summarize(string $data): array {
    $doc = json_decode($data, true)['document'] ?? [];
    return [
        'preset' => (string) ($doc['baseMap']['preset'] ?? 'custom'),
        'cayoPerico' => !empty($doc['cayoPerico']),
        'elementCount' => is_array($doc['elements'] ?? null) ? count($doc['elements']) : 0,
    ];
}

/** Campos validados del cuerpo -> columnas. */
function fms_project_columns(array $body): array {
    $cols = [];
    if (array_key_exists('name', $body)) {
        $cols['name'] = trim((string) $body['name']);
        if ($cols['name'] === '' || mb_strlen($cols['name']) > 190) {
            fms_fail('Enter a project name up to 190 characters long.');
        }
    }
    if (array_key_exists('type', $body)) {
        $cols['type'] = trim((string) $body['type']);
        if ($cols['type'] === '' || mb_strlen($cols['type']) > 40) {
            fms_fail('Invalid project type');
        }
    }
    if (array_key_exists('data', $body)) {
        $data = $body['data'];
        $cols['data'] = is_string($data) ? $data : (string) json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        $summary = $body['summary'] ?? null;
        $cols['summary'] = json_encode(is_array($summary) && isset($summary['preset']) ? [
            'preset' => mb_substr((string) $summary['preset'], 0, 40),
            'cayoPerico' => !empty($summary['cayoPerico']),
            'elementCount' => (int) ($summary['elementCount'] ?? 0),
        ] : fms_summarize($cols['data']));
    }
    if (array_key_exists('thumbnail', $body)) {
        $thumb = $body['thumbnail'];
        $cols['thumbnail'] = is_string($thumb) && str_starts_with($thumb, 'data:image/') && strlen($thumb) < 2000000 ? $thumb : null;
    }
    return $cols;
}

function fms_update_project(PDO $pdo, string $id, int $userId, array $cols): void {
    $set = implode(', ', array_map(static fn (string $c): string => "`{$c}` = ?", array_keys($cols)));
    $pdo->prepare("UPDATE projects SET {$set}, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?")
        ->execute([...array_values($cols), $id, $userId]);
}

if ($method === 'GET') {
    $id = trim((string) ($_GET['id'] ?? ''));
    if ($id !== '') {
        $stmt = $pdo->prepare('SELECT id, name, type, data, thumbnail, created_at, updated_at FROM projects WHERE id = ? AND user_id = ? LIMIT 1');
        $stmt->execute([fms_valid_id($id), $userId]);
        $row = $stmt->fetch();
        if (!is_array($row)) {
            fms_fail('Project not found', 404);
        }
        fms_ok(['project' => array_merge($row, ['created_at' => fms_iso($row['created_at']), 'updated_at' => fms_iso($row['updated_at'])])]);
    }

    // Proyectos guardados antes de existir `summary`: se calcula una vez.
    $stmt = $pdo->prepare('SELECT id FROM projects WHERE user_id = ? AND summary IS NULL AND data IS NOT NULL');
    $stmt->execute([$userId]);
    foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $old) {
        $one = $pdo->prepare('SELECT data FROM projects WHERE id = ?');
        $one->execute([$old]);
        $data = (string) $one->fetchColumn();
        $thumb = json_decode($data, true)['thumbnail'] ?? null;
        $pdo->prepare('UPDATE projects SET summary = ?, thumbnail = COALESCE(thumbnail, ?), updated_at = updated_at WHERE id = ?')
            ->execute([json_encode(fms_summarize($data)), is_string($thumb) ? $thumb : null, $old]);
    }

    $stmt = $pdo->prepare('SELECT id, name, type, thumbnail, summary, LENGTH(data) AS size_bytes, created_at, updated_at FROM projects WHERE user_id = ? ORDER BY updated_at DESC');
    $stmt->execute([$userId]);
    fms_ok(['projects' => array_map(static fn (array $r): array => [
        'id' => $r['id'],
        'name' => $r['name'],
        'type' => $r['type'],
        'thumbnail' => $r['thumbnail'],
        'createdAt' => fms_iso($r['created_at']),
        'updatedAt' => fms_iso($r['updated_at']),
        'sizeBytes' => (int) $r['size_bytes'],
    ] + (json_decode((string) $r['summary'], true) ?: []), $stmt->fetchAll())]);
}

// Guardar es la operacion mas frecuente (autoguardado): crea el proyecto o reemplaza el propio.
if ($method === 'POST') {
    $body = fms_body();
    $id = trim((string) ($body['id'] ?? ''));
    $id = $id === '' ? bin2hex(random_bytes(12)) : fms_valid_id($id);
    $cols = fms_project_columns($body + ['name' => '', 'type' => 'minimap', 'data' => null]);

    $stmt = $pdo->prepare('SELECT user_id FROM projects WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $owner = $stmt->fetchColumn();
    if ($owner !== false && (int) $owner !== $userId) {
        fms_fail('That project id is already in use.', 409);
    }
    if ($owner !== false) {
        fms_update_project($pdo, $id, $userId, $cols);
        fms_ok(['project' => ['id' => $id]]);
    }
    $cols = ['id' => $id, 'user_id' => $userId] + $cols;
    $names = implode(', ', array_map(static fn (string $c): string => "`{$c}`", array_keys($cols)));
    $pdo->prepare("INSERT INTO projects ({$names}) VALUES (" . implode(', ', array_fill(0, count($cols), '?')) . ')')->execute(array_values($cols));
    fms_ok(['project' => ['id' => $id]], 201);
}

if ($method === 'PUT' || $method === 'PATCH') {
    $body = fms_body();
    $id = fms_valid_id(trim((string) ($body['id'] ?? '')));
    $cols = fms_project_columns($body);
    if ($cols === []) {
        fms_fail('Nothing to update');
    }
    $stmt = $pdo->prepare('SELECT 1 FROM projects WHERE id = ? AND user_id = ? LIMIT 1');
    $stmt->execute([$id, $userId]);
    if ($stmt->fetch() === false) {
        fms_fail('Project not found', 404);
    }
    fms_update_project($pdo, $id, $userId, $cols);
    fms_ok(['project' => ['id' => $id]]);
}

if ($method === 'DELETE') {
    $id = fms_valid_id(trim((string) ($_GET['id'] ?? '')));
    $stmt = $pdo->prepare('DELETE FROM projects WHERE id = ? AND user_id = ?');
    $stmt->execute([$id, $userId]);
    fms_ok(['deleted' => $stmt->rowCount() > 0]);
}

fms_fail('Method not allowed', 405);
