<?php
declare(strict_types=1);

namespace OCA\MojitoFileFilters\AppInfo;

use OCP\AppFramework\App;
use OCP\AppFramework\Bootstrap\IBootContext;
use OCP\AppFramework\Bootstrap\IBootstrap;
use OCP\AppFramework\Bootstrap\IRegistrationContext;
use OCA\Files\Event\LoadAdditionalScriptsEvent;

final class Application extends App implements IBootstrap {
    public const APP_ID = 'mojito_file_filters';
    public const KEEP_TAGS = 'keep_tags';

    public function __construct() {
        parent::__construct(self::APP_ID);
    }

    public function register(IRegistrationContext $context): void {
        $context->registerEventListener(LoadAdditionalScriptsEvent::class, FilesListener::class);
    }

    public function boot(IBootContext $context): void {
    }
}
