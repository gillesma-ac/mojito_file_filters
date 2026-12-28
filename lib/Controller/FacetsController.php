<?php
declare(strict_types=1);

namespace OCA\MojitoFileFilters\Controller;

use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\ApiRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCSController;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\IRequest;
use OCP\IUserSession;
use OCP\SystemTag\ISystemTagManager;
use OCP\SystemTag\ISystemTagObjectMapper;

final class FacetsController extends OCSController {
    public function __construct(
        string $appName,
        IRequest $request,
        private IUserSession $session,
        private IRootFolder $root,
        private ISystemTagManager $tags,
        private ISystemTagObjectMapper $mapper,
    ) {
        parent::__construct($appName, $request);
    }

    #[NoAdminRequired]
    #[ApiRoute(verb: 'GET', url: '/api/v1/facets')]
    public function index(int $folderId): DataResponse {
        $user = $this->session->getUser();
        if ($user === null) {
            return new DataResponse([], Http::STATUS_UNAUTHORIZED);
        }
        try {
            $home = $this->root->getUserFolder($user->getUID());
            $folder = $home->getFirstNodeById($folderId);
            if (!$folder instanceof Folder || !$folder->isReadable()) {
                return new DataResponse([], Http::STATUS_NOT_FOUND);
            }
            $ids = [];
            foreach ($folder->getDirectoryListing() as $node) {
                if ($node instanceof File && $node->isReadable()) {
                    $ids[$node->getId()] = true;
                }
            }
        } catch (NotFoundException|NotPermittedException) {
            return new DataResponse([], Http::STATUS_NOT_FOUND);
        }

        return $this->facets(array_keys($ids));
    }

    #[NoAdminRequired]
    #[ApiRoute(verb: 'POST', url: '/api/v1/list')]
    public function listFiles(array $fileIds): DataResponse {
        $user = $this->session->getUser();
        if ($user === null) {
            return new DataResponse([], Http::STATUS_UNAUTHORIZED);
        }
        if (count($fileIds) > 250) {
            return new DataResponse([], Http::STATUS_BAD_REQUEST);
        }
        $home = $this->root->getUserFolder($user->getUID());
        $ids = [];
        foreach ($fileIds as $id) {
            if (!is_int($id) || $id <= 0) {
                return new DataResponse([], Http::STATUS_BAD_REQUEST);
            }
            try {
                $node = $home->getFirstNodeById($id);
                if ($node instanceof File && $node->isReadable()) {
                    $ids[$id] = true;
                }
            } catch (NotFoundException|NotPermittedException) {
                continue;
            }
        }
        return $this->facets(array_keys($ids));
    }

    #[NoAdminRequired]
    #[ApiRoute(verb: 'GET', url: '/api/v1/catalog')]
    public function catalog(): DataResponse {
        $user = $this->session->getUser();
        if ($user === null) {
            return new DataResponse([], Http::STATUS_UNAUTHORIZED);
        }
        return $this->response(['tags' => array_values($this->visibleTags($user))]);
    }

    private function visibleTags(\OCP\IUser $user): array {
        $facets = [];
        foreach ($this->tags->getAllTags() as $tag) {
            if ($this->tags->canUserSeeTag($tag, $user)) {
                $facets[$tag->getId()] = ['id' => $tag->getId(), 'name' => $tag->getName(), 'count' => 0];
            }
        }
        return $facets;
    }

    private function facets(array $ids): DataResponse {
        $facets = $this->visibleTags($this->session->getUser());
        $files = [];
        foreach ($this->mapper->getTagIdsForObjects($ids, 'files') as $fileId => $tagIds) {
            foreach ($tagIds as $tagId) {
                if (isset($facets[$tagId])) {
                    $facets[$tagId]['count']++;
                    $files[$fileId][] = $tagId;
                }
            }
        }
        return $this->response(['tags' => array_values($facets), 'files' => (object)$files]);
    }

    private function response(array $data): DataResponse {
        $response = new DataResponse($data);
        $response->addHeader('Cache-Control', 'private, no-store');
        return $response;
    }
}
