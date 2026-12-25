<?php
/**
 * Auth: ?action=register|login|logout|me|profile|export|delete
 * Cookie HttpOnly SameSite=Lax Path=/fivem-map-studio/ (Secure si https), 30 dias.
 */

declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

$action = $_GET['action'] ?? '';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($action === 'register') {
    if ($method !== 'POST') {
        fms_fail('Method not allowed', 405);
    }
    $body = fms_body();
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $name = trim((string) ($body['name'] ?? ''));
    $password = (string) ($body['password'] ?? '');

    if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 190) {
        fms_fail('Enter a valid email address.');
    }
    if (mb_strlen($name) > 120) {
        fms_fail('That name is too long.');
    }
    if (strlen($password) < 8) {
        fms_fail('Password must be at least 8 characters.');
    }
    if (strlen($password) > 200) {
        fms_fail('That password is too long.');
    }

    $pdo = fms_db();
    $stmt = $pdo->prepare('SELECT id FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    if ($stmt->fetch() !== false) {
        fms_fail('An account with that email already exists.', 409);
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
    $user = ['id' => $userId, 'email' => $email, 'name' => $name, 'role' => $role, 'created_at' => gmdate('Y-m-d H:i:s')];
    fms_ok(['user' => fms_user_json($user), 'profile' => fms_profile_json($pdo, $user)]);
}

if ($action === 'login') {
    if ($method !== 'POST') {
        fms_fail('Method not allowed', 405);
    }
    $body = fms_body();
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $password = (string) ($body['password'] ?? '');

    if ($email === '' || $password === '') {
        fms_fail('Enter your email and password.');
    }

    $pdo = fms_db();
    $stmt = $pdo->prepare('SELECT id, email, name, role, created_at, password_hash FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $row = $stmt->fetch();

    if (!is_array($row) || !password_verify($password, (string) $row['password_hash'])) {
        fms_fail('Incorrect email or password.', 401);
    }

    fms_start_session((int) $row['id']);
    fms_ok(['user' => fms_user_json($row), 'profile' => fms_profile_json($pdo, $row)]);
}

if ($action === 'logout') {
    fms_destroy_session();
    fms_ok();
}

if ($action === 'me') {
    $user = fms_current_user();
    if ($user === null) {
        fms_fail('Not signed in', 401, 'unauthenticated');
    }
    fms_ok(['user' => fms_user_json($user), 'profile' => fms_profile_json(fms_db(), $user)]);
}

// Nombre visible y plan. Los contadores los lleva el servidor (action=export).
if ($action === 'profile') {
    if ($method !== 'POST') {
        fms_fail('Method not allowed', 405);
    }
    $user = fms_require_user();
    $pdo = fms_db();
    fms_profile($pdo, $user);
    $body = fms_body();
    if (isset($body['displayName'])) {
        $display = trim((string) $body['displayName']);
        if ($display === '' || mb_strlen($display) > 120) {
            fms_fail('Enter a name up to 120 characters long.');
        }
        $pdo->prepare('UPDATE profiles SET display_name = ? WHERE user_id = ?')->execute([$display, (int) $user['id']]);
    }
    if (isset($body['plan'])) {
        if (!array_key_exists((string) $body['plan'], FMS_PLAN_EXPORTS)) {
            fms_fail('Unknown plan');
        }
        $pdo->prepare('UPDATE profiles SET plan = ? WHERE user_id = ?')->execute([(string) $body['plan'], (int) $user['id']]);
    }
    fms_ok(['profile' => fms_profile_json($pdo, $user)]);
}

// Cuenta una exportacion contra el limite diario del plan (dia UTC, como el cliente).
if ($action === 'export') {
    if ($method !== 'POST') {
        fms_fail('Method not allowed', 405);
    }
    $user = fms_require_user();
    $pdo = fms_db();
    $limit = FMS_PLAN_EXPORTS[fms_profile($pdo, $user)['plan']] ?? null;
    $today = gmdate('Y-m-d');
    $pdo->prepare('UPDATE profiles SET exports_today = 0, last_export_date = ? WHERE user_id = ? AND (last_export_date IS NULL OR last_export_date <> ?)')
        ->execute([$today, (int) $user['id'], $today]);
    $stmt = $pdo->prepare('UPDATE profiles SET exports_today = exports_today + 1 WHERE user_id = ?' . ($limit !== null ? ' AND exports_today < ' . (int) $limit : ''));
    $stmt->execute([(int) $user['id']]);
    if ($stmt->rowCount() === 0) {
        fms_fail('Daily export limit reached.', 429, 'export_limit');
    }
    fms_ok(['profile' => fms_profile_json($pdo, $user)]);
}

if ($action === 'delete') {
    if ($method !== 'POST' && $method !== 'DELETE') {
        fms_fail('Method not allowed', 405);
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

    // history y profiles se borran en cascada; las imagenes viven en disco.
    $dir = fms_assets_dir($userId);
    foreach (is_dir($dir) ? (glob($dir . '/*') ?: []) : [] as $file) {
        if (is_file($file)) {
            unlink($file);
        }
    }

    fms_destroy_session();
    fms_ok();
}

fms_fail('Unknown action', 404);
