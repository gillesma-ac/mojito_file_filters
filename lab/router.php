<?php
// Route the local PHP test server through the real Nextcloud entry points.
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (preg_match('~^/(?:apps|core|dist|themes|custom_apps)/.+\.(?:js|mjs|css|svg|png|woff2?|gif|ico|webp|jpg|json)$~', $path)
    && !str_contains($path, '..') && is_file('/var/www/html' . $path)) {
    if (str_ends_with($path, '.mjs')) {
        header('Content-Type: text/javascript');
        readfile('/var/www/html' . $path);
        return;
    }
    return false;
}
$script = '/index.php';
foreach (['/ocs/v2.php', '/ocs/v1.php', '/remote.php', '/index.php', '/status.php', '/cron.php'] as $entry) {
    if ($path === $entry || str_starts_with($path, $entry . '/')) {
        $script = $entry;
        $path = substr($path, strlen($entry));
        break;
    }
}
$_SERVER['SCRIPT_NAME'] = $script;
$_SERVER['SCRIPT_FILENAME'] = '/var/www/html' . $script;
$_SERVER['PATH_INFO'] = $path;
require $_SERVER['SCRIPT_FILENAME'];
