<?php
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';
$user = fms_require_user(); $userId = (int) $user['id'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = fms_db(); fms_ensure_schema($pdo);
if ($method === 'GET') { $stmt = $pdo->prepare('SELECT id, project_id, project_name, action, at, detail FROM history WHERE owner_id = ? ORDER BY at DESC LIMIT 200'); $stmt->execute([$userId]); $rows = []; foreach ($stmt->fetchAll() as $r) $rows[] = ['id' => $r['id'], 'projectId' => $r['project_id'], 'projectName' => $r['project_name'], 'action' => $r['action'], 'at' => $r['at'], 'detail' => $r['detail']]; fms_ok(['history' => $rows]); }
if ($method === 'POST') { $b = fms_body(); $action = (string) ($b['action'] ?? ''); if (!in_array($action, ['created','exported','imported','renamed','deleted','duplicated'], true)) fms_fail('Accion de historial invalida'); fms_log_history($pdo, $userId, $b['projectId'] ?? null, (string) ($b['projectName'] ?? ''), $action, isset($b['detail']) ? (string) $b['detail'] : null); fms_ok(['recorded' => true]); }
fms_fail('Metodo no permitido', 405);
