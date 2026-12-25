<?php
/**
 * Historial de actividad del usuario.
 * GET  -> ultimas 200 entradas (HistoryEntry[])
 * POST -> anota {projectId, projectName, action, detail?}
 */

declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

$user = fms_require_user();
$userId = (int) $user['id'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = fms_db();

if ($method === 'GET') {
    $stmt = $pdo->prepare('SELECT id, project_id, project_name, action, at, detail FROM history WHERE owner_id = ? ORDER BY at DESC LIMIT 200');
    $stmt->execute([$userId]);
    fms_ok(['history' => array_map(static fn (array $r): array => [
        'id' => (string) $r['id'],
        'projectId' => (string) ($r['project_id'] ?? ''),
        'projectName' => (string) $r['project_name'],
        'action' => (string) $r['action'],
        'at' => fms_iso($r['at']),
        'detail' => $r['detail'],
    ], $stmt->fetchAll())]);
}

if ($method === 'POST') {
    $body = fms_body();
    $action = (string) ($body['action'] ?? '');
    if (!in_array($action, FMS_HISTORY_ACTIONS, true)) {
        fms_fail('Unknown history action');
    }
    fms_log_history(
        $pdo,
        $userId,
        isset($body['projectId']) ? (string) $body['projectId'] : null,
        (string) ($body['projectName'] ?? ''),
        $action,
        isset($body['detail']) ? (string) $body['detail'] : null
    );
    fms_ok(['recorded' => true]);
}

fms_fail('Method not allowed', 405);
