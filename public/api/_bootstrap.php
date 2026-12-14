<?php
/**
 * Bootstrap comun para la API PHP (public/api -> dist/api).
 * Credenciales SOLO del entorno: getenv()/$_SERVER (DB_*, DATABASE_URL)
 * o parseando un .env fuera de dist (raiz del proyecto o padres).
 * Nunca imprime valores de credenciales.
 */

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

// Base path de la app (subpath /fivem-map-studio). Cookie con Path correcto.
if (!defined('FMS_BASE_PATH')) {
    define('FMS_BASE_PATH', '/fivem-map-studio');
}

function fms_fail(string $message, int $status = 400): void {
    http_response_code($status);
    echo json_encode(['ok' => false, 'error' => $message]);
    exit;
}

function fms_ok(array $data = [], int $status = 200): void {
    http_response_code($status);
    echo json_encode(array_merge(['ok' => true], $data));
    exit;
}

/** Cuerpo JSON de la peticion (o array vacio). */
function fms_body(): array {
    $raw = file_get_contents('php://input');
    if (!is_string($raw) || trim($raw) === '') {
        return $_POST ?: [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

/** Lee una variable de entorno probando getenv y $_SERVER/$_ENV. */
function fms_env(string $key): ?string {
    foreach ([$key, strtoupper($key)] as $k) {
        $v = getenv($k);
        if ($v !== false && $v !== '') {
            return $v;
        }
        if (isset($_SERVER[$k]) && $_SERVER[$k] !== '') {
            return (string) $_SERVER[$k];
        }
        if (isset($_ENV[$k]) && $_ENV[$k] !== '') {
            return (string) $_ENV[$k];
        }
    }
    return null;
}

/** Parsea un archivo .env (sin imprimir valores) y devuelve clave => valor. */
function fms_parse_env_file(string $path): array {
    if (!is_file($path) || !is_readable($path)) {
        return [];
    }
    $vars = [];
    $lines = @file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if (!is_array($lines)) {
        return [];
    }
    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#' || !str_contains($line, '=')) {
            continue;
        }
        [$key, $value] = explode('=', $line, 2);
        $key = trim($key);
        $value = trim($value);
        if ($value !== '' && ($value[0] === '"' || $value[0] === "'")) {
            $quote = $value[0];
            $end = strrpos($value, $quote);
            if ($end !== false && $end > 0) {
                $value = substr($value, 1, $end - 1);
            }
        }
        if ($key !== '') {
            $vars[$key] = $value;
        }
    }
    return $vars;
}

/**
 * Devuelve [host, port, dbname, user, password] o null si no hay credenciales.
 * Orden: getenv/$_SERVER DB_* -> DATABASE_URL -> .env en raiz/padres (nunca en dist).
 */
function fms_db_credentials(): ?array {
    $host = fms_env('DB_HOST');
    $port = fms_env('DB_PORT');
    $name = fms_env('DB_NAME');
    $user = fms_env('DB_USER');
    $pass = fms_env('DB_PASSWORD');

    if ($host && $name && $user !== null) {
        return [$host, $port ?: '3306', $name, $user, (string) $pass];
    }

    $url = fms_env('DATABASE_URL');
    if ($url) {
        $parts = parse_url($url);
        if (is_array($parts) && isset($parts['host'], $parts['user'])) {
            $dbname = isset($parts['path']) ? ltrim($parts['path'], '/') : '';
            if ($dbname !== '') {
                return [
                    $parts['host'],
                    isset($parts['port']) ? (string) $parts['port'] : '3306',
                    $dbname,
                    $parts['user'],
                    isset($parts['pass']) ? $parts['pass'] : '',
                ];
            }
        }
    }

    // Fallback: .env escrito por el panel fuera de dist.
    // Desde dist/api el .env de la raiz del proyecto es ../../.env
    $candidates = [
        __DIR__ . '/../../.env',   // dist/api -> raiz del proyecto
        __DIR__ . '/../.env',      // dist -> raiz (si api no esta en dist)
        __DIR__ . '/../../../.env' // un nivel por encima del proyecto
    ];
    foreach ($candidates as $path) {
        $vars = fms_parse_env_file($path);
        if ($vars === []) {
            continue;
        }
        $get = static function (string $key) use ($vars): ?string {
            return isset($vars[$key]) && $vars[$key] !== '' ? $vars[$key] : null;
        };
        $host = $get('DB_HOST');
        $name = $get('DB_NAME');
        $user = $get('DB_USER');
        if ($host && $name && $user !== null) {
            return [
                $host,
                $get('DB_PORT') ?: '3306',
                $name,
                $user,
                (string) ($get('DB_PASSWORD') ?? ''),
            ];
        }
        $url = $get('DATABASE_URL');
        if ($url) {
            $parts = parse_url($url);
            if (is_array($parts) && isset($parts['host'], $parts['user'])) {
                $dbname = isset($parts['path']) ? ltrim($parts['path'], '/') : '';
                if ($dbname !== '') {
                    return [
                        $parts['host'],
                        isset($parts['port']) ? (string) $parts['port'] : '3306',
                        $dbname,
                        $parts['user'],
                        isset($parts['pass']) ? $parts['pass'] : '',
                    ];
                }
            }
        }
    }

    return null;
}

/** PDO MariaDB compartido (crea tablas al primer uso). */
function fms_db(): PDO {
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $creds = fms_db_credentials();
    if ($creds === null) {
        fms_fail('Base de datos no configurada: faltan credenciales en el entorno', 500);
    }
    [$host, $port, $name, $user, $pass] = $creds;

    try {
        $pdo = new PDO(
            "mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4",
            $user,
            $pass,
            [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]
        );
    } catch (PDOException $e) {
        fms_fail('Error de conexion a la base de datos', 500);
    }

    fms_create_tables($pdo);
    return $pdo;
}

function fms_create_tables(PDO $pdo): void {
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            email VARCHAR(190) NOT NULL UNIQUE,
            name VARCHAR(120) NULL,
            password_hash VARCHAR(255) NOT NULL,
            role VARCHAR(20) NOT NULL DEFAULT 'user',
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS sessions (
            token_hash CHAR(64) PRIMARY KEY,
            user_id INT NOT NULL,
            expires_at DATETIME NOT NULL,
            INDEX idx_sessions_user (user_id),
            CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS projects (
            id VARCHAR(64) PRIMARY KEY,
            user_id INT NOT NULL,
            name VARCHAR(190) NOT NULL,
            type VARCHAR(40) NOT NULL DEFAULT 'minimap',
            data LONGTEXT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_projects_user (user_id),
            CONSTRAINT fk_projects_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS user_data (
            user_id INT NOT NULL,
            k VARCHAR(120) NOT NULL,
            v LONGTEXT NULL,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (user_id, k),
            CONSTRAINT fk_userdata_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
}

/** Usuario actual por cookie fms_session (token aleatorio, sha256 en sessions) o null. */
function fms_current_user(): ?array {
    static $cached = false;
    static $user = null;
    if ($cached) {
        return $user;
    }
    $cached = true;

    $token = $_COOKIE['fms_session'] ?? '';
    if (!is_string($token) || $token === '') {
        return null;
    }
    $hash = hash('sha256', $token);
    $pdo = fms_db();
    $stmt = $pdo->prepare(
        'SELECT u.id, u.email, u.name, u.role
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > NOW()
         LIMIT 1'
    );
    $stmt->execute([$hash]);
    $row = $stmt->fetch();
    $user = is_array($row) ? $row : null;
    return $user;
}

/** Exige sesion valida o responde 401. */
function fms_require_user(): array {
    $user = fms_current_user();
    if ($user === null) {
        fms_fail('No autenticado', 401);
    }
    return $user;
}

/** Crea una sesion (30 dias) y manda la cookie HttpOnly. Devuelve el token plano. */
function fms_start_session(int $userId): string {
    $token = bin2hex(random_bytes(32));
    $hash = hash('sha256', $token);
    $pdo = fms_db();

    $stmt = $pdo->prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at < NOW()');
    $stmt->execute([$userId]);

    $stmt = $pdo->prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY))');
    $stmt->execute([$hash, $userId]);

    $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https')
        || (($_SERVER['SERVER_PORT'] ?? '') == 443);

    setcookie('fms_session', $token, [
        'expires' => time() + 2592000,
        'path' => FMS_BASE_PATH . '/',
        'domain' => '',
        'secure' => $secure,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);

    return $token;
}

/** Borra la sesion actual (por cookie) y expira la cookie. */
function fms_destroy_session(): void {
    $token = $_COOKIE['fms_session'] ?? '';
    if (is_string($token) && $token !== '') {
        $hash = hash('sha256', $token);
        $pdo = fms_db();
        $stmt = $pdo->prepare('DELETE FROM sessions WHERE token_hash = ?');
        $stmt->execute([$hash]);
    }
    setcookie('fms_session', '', [
        'expires' => time() - 3600,
        'path' => FMS_BASE_PATH . '/',
        'domain' => '',
        'secure' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

/** JSON de usuario seguro (sin hash). */
function fms_user_json(array $user): array {
    return [
        'id' => (int) $user['id'],
        'email' => (string) $user['email'],
        'name' => $user['name'] !== null ? (string) $user['name'] : '',
        'role' => (string) $user['role'],
    ];
}
