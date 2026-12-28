<?php
declare(strict_types=1);

namespace OCA\MojitoFileFilters\Controller;

use OCA\MojitoFileFilters\AppInfo\Application;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\ApiRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCSController;
use OCP\Config\IUserConfig;
use OCP\IRequest;
use OCP\IUserSession;

final class SettingsController extends OCSController {
    public function __construct(
        string $appName,
        IRequest $request,
        private IUserSession $session,
        private IUserConfig $config,
    ) {
        parent::__construct($appName, $request);
    }

    #[NoAdminRequired]
    #[ApiRoute(verb: 'PUT', url: '/api/v1/settings/keep-tags')]
    public function update(mixed $enabled): DataResponse {
        $user = $this->session->getUser();
        if ($user === null) {
            return new DataResponse([], Http::STATUS_UNAUTHORIZED);
        }
        if (!is_bool($enabled)) {
            return new DataResponse([], Http::STATUS_BAD_REQUEST);
        }
        $this->config->setValueBool($user->getUID(), Application::APP_ID, Application::KEEP_TAGS, $enabled);
        return new DataResponse(['enabled' => $enabled]);
    }
}
