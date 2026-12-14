<?php
/**
 * CRUD de proyectos aislado por user_id.
 * GET            -> lista (id, name, type, updated_at)
 * GET ?id=       -> uno con data
 * POST           -> crea {id?, name, type, data}
 * PUT/PATCH      -> actualiza {id, name?, data?}
 * DELETE ?id=    -> borra
 */

declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

$user = fms_require_user();
$userId = (int) $user['id'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = fms_db();

function fms_project_id(array $body): string {
    $id = trim((string) ($body['id'] ?? ''));
    if ($id === '') {
        try {
            $id = bin2hex(random_bytes(12));
        } catch (Exception $e) {
            $id = bin2hex(uniqid('', true));
        }
    }
    if (!preg_match('/^[A-Za-z0-9_-]{1,64}$/', $id)) {
        fms_fail('Id de proyecto invalido (usa letras, numeros, - o _, max 64)');
    }
    return $id;
}

if ($method === 'GET') {
    $id = trim((string) ($_GET['id'] ?? ''));
    if ($id !== '') {
        if (!preg_match('/^[A-Za-z0-9_-]{1,64}$/', $id)) {
            fms_fail('Id invalido');
        }
        $stmt = $pdo->prepare('SELECT id, name, type, data, created_at, updated_at FROM projects WHERE id = ? AND user_id = ? LIMIT 1');
        $stmt->execute([$id, $userId]);
        $row = $stmt->fetch();
        if (!is_array($row)) {
            fms_fail('Proyecto no encontrado', 404);
        }
        fms_ok(['project' => $row]);
    }

    $stmt = $pdo->prepare('SELECT id, name, type, created_at, updated_at FROM projects WHERE user_id = ? ORDER BY updated_at DESC');
    $stmt->execute([$userId]);
    fms_ok(['projects' => $stmt->fetchAll()]);
}

if ($method === 'POST') {
    $body = fms_body();
    $id = fms_project_id($body);
    $name = trim((string) ($body['name'] ?? ''));
    $type = trim((string) ($body['type'] ?? 'minimap'));
    $data = $body['data'] ?? null;

    if ($name === '' || mb_strlen($name) > 190) {
        fms_fail('Nombre de proyecto requerido (max 190)');
    }
    if ($type === '' || mb_strlen($type) > 40) {
        fms_fail('Tipo invalido');
    }
    $dataJson = is_string($data) ? $data : json_encode($data);

    $stmt = $pdo->prepare('SELECT id FROM projects WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    if ($stmt->fetch() !== false) {
        fms_fail('Ya existe un proyecto con ese id', 409);
    }

    $stmt = $pdo->prepare('INSERT INTO projects (id, user_id, name, type, data) VALUES (?, ?, ?, ?, ?)');
    $stmt->execute([$id, $userId, $name, $type, $dataJson]);

    fms_ok(['project' => ['id' => $id, 'name' => $name, 'type' => $type]], 201);
}

if ($method === 'PUT' || $method === 'PATCH') {
    $body = fms_body();
    $id = trim((string) ($body['id'] ?? ''));
    if (!preg_match('/^[A-Za-z0-9_-]{1,64}$/', $id)) {
        fms_fail('Id requerido');
    }

    $stmt = $pdo->prepare('SELECT id FROM projects WHERE id = ? AND user_id = ? LIMIT 1');
    $stmt->execute([$id, $userId]);
    if ($stmt->fetch() === false) {
        fms_fail('Proyecto no encontrado', 404);
    }

    $sets = [];
    $params = [];
    if (array_key_exists('name', $body)) {
        $name = trim((string) $body['name']);
        if ($name === '' || mb_strlen($name) > 190) {
            fms_fail('Nombre invalido');
        }
        $sets[] = 'name = ?';
        $params[] = $name;
    }
    if (array_key_exists('type', $body)) {
        $type = trim((string) $body['type']);
        if ($type === '' || mb_strlen($type) > 40) {
            fms_fail('Tipo invalido');
        }
        $sets[] = 'type = ?';
        $params[] = $type;
    }
    if (array_key_exists('data', $body)) {
        $data = $body['data'];
        $sets[] = 'data = ?';
        $params[] = is_string($data) ? $data : json_encode($data);
    }
    if ($sets === []) {
        fms_fail('Nada que actualizar');
    }
    $params[] = $id;
    $params[] = $userId;

    $stmt = $pdo->prepare('UPDATE projects SET ' . implode(', ', $sets) . ' WHERE id = ? AND user_id = ?');
    $stmt->execute($params);

    fms_ok(['project' => ['id' => $id]]);
}

if ($method === 'DELETE') {
    $id = trim((string) ($_GET['id'] ?? ''));
    if (!preg_match('/^[A-Za-z0-9_-]{1,64}$/', $id)) {
        fms_fail('Id requerido');
    }
    $stmt = $pdo->prepare('DELETE FROM projects WHERE id = ? AND user_id = ?');
    $stmt->execute([$id, $userId]);
    fms_ok(['deleted' => $stmt->rowCount() > 0]);
}

fms_fail('Metodo no permitido', 405);
