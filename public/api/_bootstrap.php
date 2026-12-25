<?php
/**
 * Bootstrap comun para la API PHP (public/api -> dist/api).
 * Credenciales SOLO del entorno: getenv()/$_SERVER (DB_*, DATABASE_URL)
 * o parseando un .env fuera de dist (raiz del proyecto o padres).
 * Nunca imprime valores de credenciales.
 */

declare(strict_types=1);

// Los avisos de PHP romperian el JSON: van al log del servidor, nunca a la respuesta.
ini_set('display_errors', '0');

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

set_exception_handler(static function (Throwable $e): void {
    error_log('[fms] ' . get_class($e) . ': ' . $e->getMessage() . ' @ ' . basename($e->getFile()) . ':' . $e->getLine());
    // MariaDB rechaza filas mayores que max_allowed_packet (16 MB por defecto).
    $tooLarge = $e instanceof PDOException && preg_match('/max_allowed_packet|server has gone away/i', $e->getMessage());
    if (!headers_sent()) {
        http_response_code($tooLarge ? 413 : 500);
    }
    echo json_encode($tooLarge
        ? ['ok' => false, 'error' => 'This project is too large for the database (max_allowed_packet).', 'code' => 'too_large']
        : ['ok' => false, 'error' => 'Server error. Please try again.', 'code' => 'server_error']);
});

// Folder the app is served from ('' at the root of a domain): the parent of api/.
if (!defined('FMS_BASE_PATH')) {
    $script = str_replace('\\', '/', (string) ($_SERVER['SCRIPT_NAME'] ?? ''));
    define('FMS_BASE_PATH', rtrim((string) (fms_env('FMS_BASE_PATH') ?? dirname($script, 2)), '/.'));
}

/** Version del esquema; subirla cuando fms_migrate() cambie. */
const FMS_SCHEMA_VERSION = '3';

/** Exportaciones por dia de cada plan (null = sin limite). Igual que PLANS en src/lib/constants.ts. */
const FMS_PLAN_EXPORTS = ['free' => 1, 'supporter' => null];

const FMS_HISTORY_ACTIONS = ['created', 'exported', 'imported', 'renamed', 'deleted', 'duplicated'];

/** `code` permite al cliente distinguir casos (p. ej. db_not_configured) sin leer el texto. */
function fms_fail(string $message, int $status = 400, ?string $code = null): void {
    http_response_code($status);
    echo json_encode(['ok' => false, 'error' => $message] + ($code !== null ? ['code' => $code] : []));
    exit;
}

function fms_ok(array $data = [], int $status = 200): void {
    http_response_code($status);
    echo json_encode(array_merge(['ok' => true], $data));
    exit;
}

/** Cuerpo JSON de la peticion (o array vacio). */
function fms_body(): array {
    // PHP descarta el cuerpo cuando supera post_max_size; avisar en vez de fallar por "campo vacio".
    $limit = fms_ini_bytes((string) ini_get('post_max_size'));
    if ($limit > 0 && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > $limit) {
        fms_fail('This project is too large for the server (post_max_size = ' . ini_get('post_max_size') . ').', 413, 'too_large');
    }
    $raw = file_get_contents('php://input');
    if (!is_string($raw) || trim($raw) === '') {
        return $_POST ?: [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

/** "64M" -> bytes. */
function fms_ini_bytes(string $value): int {
    $value = trim($value);
    $n = (int) $value;
    return match (strtolower(substr($value, -1))) {
        'g' => $n * 1073741824,
        'm' => $n * 1048576,
        'k' => $n * 1024,
        default => $n,
    };
}

/** "2026-12-13 23:02:14" (UTC) -> ISO 8601, lo que espera el cliente. */
function fms_iso(?string $utc): string {
    $t = $utc ? strtotime($utc . ' UTC') : false;
    return gmdate('Y-m-d\TH:i:s\Z', $t === false ? time() : $t);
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
        fms_fail('The database is not configured on this server.', 503, 'db_not_configured');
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
        error_log('[fms] db: ' . $e->getMessage());
        fms_fail('Could not connect to the database.', 503, 'db_unreachable');
    }

    // Fechas siempre en UTC, sea cual sea la zona del servidor.
    $pdo->exec("SET time_zone = '+00:00'");
    fms_ensure_schema($pdo);
    return $pdo;
}

/** Crea o actualiza las tablas una sola vez por version del esquema. */
function fms_ensure_schema(PDO $pdo): void {
    static $done = false;
    if ($done) {
        return;
    }
    $done = true;
    try {
        $row = $pdo->query("SELECT v FROM fms_meta WHERE k = 'schema'")->fetch();
        if (is_array($row) && $row['v'] === FMS_SCHEMA_VERSION) {
            return;
        }
    } catch (PDOException $e) {
        // Primera ejecucion: fms_meta aun no existe.
    }
    fms_create_tables($pdo);
    fms_migrate($pdo);
    $pdo->prepare("INSERT INTO fms_meta (k, v) VALUES ('schema', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)")->execute([FMS_SCHEMA_VERSION]);
}

/** Anade una columna si la tabla (de una version anterior) no la tiene. */
function fms_add_column(PDO $pdo, string $table, string $column, string $definition): void {
    $stmt = $pdo->prepare('SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?');
    $stmt->execute([$table, $column]);
    if ($stmt->fetch() === false) {
        $pdo->exec("ALTER TABLE `{$table}` ADD COLUMN `{$column}` {$definition}");
    }
}

function fms_migrate(PDO $pdo): void {
    fms_add_column($pdo, 'projects', 'thumbnail', 'MEDIUMTEXT NULL');
    fms_add_column($pdo, 'projects', 'summary', 'TEXT NULL');
    fms_add_column($pdo, 'profiles', 'display_name', 'VARCHAR(120) NULL');
    fms_add_column($pdo, 'profiles', 'plan', "VARCHAR(20) NOT NULL DEFAULT 'free'");
    fms_add_column($pdo, 'profiles', 'exports_today', 'INT NOT NULL DEFAULT 0');
    fms_add_column($pdo, 'profiles', 'last_export_date', 'DATE NULL');
    fms_add_column($pdo, 'profiles', 'storage_used', 'BIGINT NOT NULL DEFAULT 0');
}

function fms_create_tables(PDO $pdo): void {
    $pdo->exec('CREATE TABLE IF NOT EXISTS fms_meta (k VARCHAR(60) PRIMARY KEY, v VARCHAR(190) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci');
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
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS profiles (
            user_id INT PRIMARY KEY,
            display_name VARCHAR(120) NULL,
            plan VARCHAR(20) NOT NULL DEFAULT 'free',
            exports_today INT NOT NULL DEFAULT 0,
            last_export_date DATE NULL,
            storage_used BIGINT NOT NULL DEFAULT 0,
            CONSTRAINT fk_profiles_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS history (
            id VARCHAR(64) PRIMARY KEY,
            owner_id INT NOT NULL,
            project_id VARCHAR(64) NULL,
            project_name VARCHAR(190) NOT NULL DEFAULT '',
            action VARCHAR(20) NOT NULL,
            at DATETIME NOT NULL,
            detail VARCHAR(255) NULL,
            INDEX idx_history_owner (owner_id, at),
            CONSTRAINT fk_history_user FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
}

/** Fila de profiles del usuario; se crea en el primer uso. storage_used cuenta los archivos subidos. */
function fms_profile(PDO $pdo, array $user): array {
    $userId = (int) $user['id'];
    $pdo->prepare('INSERT IGNORE INTO profiles (user_id, display_name) VALUES (?, ?)')
        ->execute([$userId, ($user['name'] ?? '') !== '' ? $user['name'] : strstr((string) $user['email'], '@', true)]);
    $stmt = $pdo->prepare('SELECT * FROM profiles WHERE user_id = ?');
    $stmt->execute([$userId]);
    return (array) $stmt->fetch();
}

/** Perfil en el formato de UserProfile (src/types.ts). */
function fms_profile_json(PDO $pdo, array $user): array {
    $p = fms_profile($pdo, $user);
    $stmt = $pdo->prepare('SELECT COALESCE(SUM(LENGTH(data)), 0) AS n FROM projects WHERE user_id = ?');
    $stmt->execute([(int) $user['id']]);
    $today = gmdate('Y-m-d');
    return [
        'id' => (string) $user['id'],
        'email' => (string) $user['email'],
        'displayName' => (string) ($p['display_name'] ?: ($user['name'] ?? '') ?: 'Player'),
        'plan' => $p['plan'] === 'supporter' ? 'supporter' : 'free',
        'createdAt' => fms_iso($user['created_at'] ?? null),
        'exportsToday' => $p['last_export_date'] === $today ? (int) $p['exports_today'] : 0,
        'lastExportDate' => $today,
        'storageUsed' => (int) $p['storage_used'] + (int) $stmt->fetch()['n'],
    ];
}

function fms_log_history(PDO $pdo, int $userId, ?string $projectId, string $projectName, string $action, ?string $detail = null): void {
    $pdo->prepare('INSERT INTO history (id, owner_id, project_id, project_name, action, at, detail) VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(), ?)')
        ->execute([
            bin2hex(random_bytes(12)),
            $userId,
            $projectId !== null ? mb_substr($projectId, 0, 64) : null,
            mb_substr($projectName, 0, 190),
            $action,
            $detail !== null ? mb_substr($detail, 0, 255) : null,
        ]);
}

/** Carpeta de imagenes subidas: fuera de dist para que un deploy nuevo no las borre. */
function fms_assets_dir(int $userId): string {
    $root = fms_env('FMS_UPLOADS_DIR') ?? dirname(__DIR__, 2) . '/uploads';
    return rtrim($root, '/\\') . '/assets/' . $userId;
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
        'SELECT u.id, u.email, u.name, u.role, u.created_at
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
        fms_fail('Please sign in again.', 401, 'unauthenticated');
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
