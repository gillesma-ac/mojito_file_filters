<?php
declare(strict_types=1);

namespace OCA\MojitoFileFilters\AppInfo;

use OCA\Files\Event\LoadAdditionalScriptsEvent;
use OCP\AppFramework\Services\IInitialState;
use OCP\App\IAppManager;
use OCP\Config\IUserConfig;
use OCP\EventDispatcher\Event;
use OCP\EventDispatcher\IEventListener;
use OCP\IUserSession;
use OCP\Util;

/** @implements IEventListener<LoadAdditionalScriptsEvent> */
final class FilesListener implements IEventListener {
    public function __construct(
        private IInitialState $initialState,
        private IUserConfig $config,
        private IUserSession $session,
        private IAppManager $apps,
    ) {
    }

    public function handle(Event $event): void {
        $user = $this->session->getUser();
        if (!$event instanceof LoadAdditionalScriptsEvent || $user === null) {
            return;
        }
        $this->initialState->provideInitialState(Application::KEEP_TAGS,
            $this->config->getValueBool($user->getUID(), Application::APP_ID, Application::KEEP_TAGS));
        $this->initialState->provideInitialState('personal_tags', $this->apps->isEnabledForUser('personal_tags', $user));
        $this->initialState->provideInitialState('systemtags', $this->apps->isEnabledForUser('systemtags', $user));
        Util::addInitScript(Application::APP_ID, 'mojito_file_filters-init');
        Util::addStyle(Application::APP_ID, 'mojito_file_filters');
    }
}
