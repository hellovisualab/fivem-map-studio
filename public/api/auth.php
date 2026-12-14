<?php
/**
 * Auth: ?action=register|login|logout|me|delete
 * Cookie HttpOnly SameSite=Lax Path=/fivem-map-studio/ (Secure si https), 30 dias.
 */

declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

$action = $_GET['action'] ?? '';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($action === 'register') {
    if ($method !== 'POST') {
        fms_fail('Metodo no permitido', 405);
    }
    $body = fms_body();
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $name = trim((string) ($body['name'] ?? ''));
    $password = (string) ($body['password'] ?? '');

    if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 190) {
        fms_fail('Email invalido');
    }
    if (mb_strlen($name) > 120) {
        fms_fail('Nombre demasiado largo');
    }
    if (strlen($password) < 8) {
        fms_fail('La contrasena debe tener al menos 8 caracteres');
    }
    if (strlen($password) > 200) {
        fms_fail('Contrasena demasiado larga');
    }

    $pdo = fms_db();
    $stmt = $pdo->prepare('SELECT id FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    if ($stmt->fetch() !== false) {
        fms_fail('Ese email ya esta registrado', 409);
    }

    // Primer usuario = admin si la tabla esta vacia.
    $role = 'user';
    $count = (int) $pdo->query('SELECT COUNT(*) AS c FROM users')->fetch()['c'];
    if ($count === 0) {
        $role = 'admin';
    }

    $stmt = $pdo->prepare('INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)');
    $stmt->execute([$email, $name !== '' ? $name : null, password_hash($password, PASSWORD_DEFAULT), $role]);
    $userId = (int) $pdo->lastInsertId();

    fms_start_session($userId);
    fms_ok(['user' => ['id' => $userId, 'email' => $email, 'name' => $name, 'role' => $role]]);
}

if ($action === 'login') {
    if ($method !== 'POST') {
        fms_fail('Metodo no permitido', 405);
    }
    $body = fms_body();
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $password = (string) ($body['password'] ?? '');

    if ($email === '' || $password === '') {
        fms_fail('Email y contrasena requeridos');
    }

    $pdo = fms_db();
    $stmt = $pdo->prepare('SELECT id, email, name, role, password_hash FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $row = $stmt->fetch();

    if (!is_array($row) || !password_verify($password, (string) $row['password_hash'])) {
        fms_fail('Credenciales incorrectas', 401);
    }

    fms_start_session((int) $row['id']);
    fms_ok(['user' => fms_user_json($row)]);
}

if ($action === 'logout') {
    fms_destroy_session();
    fms_ok();
}

if ($action === 'me') {
    $user = fms_current_user();
    if ($user === null) {
        fms_fail('No autenticado', 401);
    }
    fms_ok(['user' => fms_user_json($user)]);
}

if ($action === 'delete') {
    if ($method !== 'POST' && $method !== 'DELETE') {
        fms_fail('Metodo no permitido', 405);
    }
    $user = fms_require_user();
    $userId = (int) $user['id'];

    $pdo = fms_db();
    $stmt = $pdo->prepare('DELETE FROM sessions WHERE user_id = ?');
    $stmt->execute([$userId]);
    $stmt = $pdo->prepare('DELETE FROM projects WHERE user_id = ?');
    $stmt->execute([$userId]);
    $stmt = $pdo->prepare('DELETE FROM user_data WHERE user_id = ?');
    $stmt->execute([$userId]);
    $stmt = $pdo->prepare('DELETE FROM users WHERE id = ?');
    $stmt->execute([$userId]);

    fms_destroy_session();
    fms_ok();
}

fms_fail('Accion desconocida', 404);
