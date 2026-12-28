<?php
declare(strict_types=1);

use OCP\Files\IRootFolder;
use OCP\IUserManager;
use OCP\IUserSession;
use OCP\Server;
use OCP\Constants;
use OCP\Share\IManager;
use OCP\Share\IShare;
use OCP\SystemTag\ISystemTagManager;
use OCP\SystemTag\ISystemTagObjectMapper;

require '/var/www/html/lib/base.php';
$user = Server::get(IUserManager::class)->get('alice');
Server::get(IUserSession::class)->setUser($user);
$home = Server::get(IRootFolder::class)->getUserFolder('alice');
if (isset($argv[1])) {
    $shares = Server::get(IManager::class);
    if (in_array($argv[1], ['share', 'preview', 'people'], true)) {
        $path = match ($argv[1]) {
            'preview' => 'Archiv',
            'people' => 'Archiv/Fahrzeuge und Mobilität/2024-07-29 BMW Kaufvertrag.pdf',
            'share' => 'Archiv/Versicherungen und Vorsorge',
        };
        $share = $shares->newShare()
            ->setNode($home->get($path))
            ->setShareType(IShare::TYPE_USER)
            ->setSharedBy('alice')
            ->setSharedWith('bob')
            ->setPermissions(Constants::PERMISSION_READ);
        file_put_contents('/tmp/share', $shares->createShare($share)->getFullId());
    } elseif ($argv[1] === 'revoke') {
        $shares->deleteShare($shares->getShareById(file_get_contents('/tmp/share')));
    } elseif ($argv[1] === 'personal') {
        $service = Server::get(\OCA\PersonalTags\Service\TagService::class);
        $cars = $home->get('Archiv/Fahrzeuge und Mobilität');
        $contract = $cars->get('2024-07-29 BMW Kaufvertrag.pdf')->getId();
        $invoice = $cars->get('2026-12-09 BMW Werkstattrechnung.pdf')->getId();
        $service->changePersonalTags('alice', $contract, ['Alice privat'], []);
        $service->changePersonalTags('bob', $contract, ['BMW', 'Offen'], []);
        $service->changePersonalTags('bob', $invoice, ['bmw'], []);
        Server::get(\OCA\PersonalTags\Service\SettingsService::class)->setUserChoice('bob', 'on');
        $manager = Server::get(ISystemTagManager::class);
        $manager->createTag('Vertrag', true, true);
        $year = $manager->createTag('2026', true, false);
        $group = Server::get(\OCP\IGroupManager::class)->createGroup('archiv');
        $group->addUser(Server::get(IUserManager::class)->get('bob'));
        $manager->setTagGroups($year, [$group->getGID()]);
        $bob = Server::get(IRootFolder::class)->getUserFolder('bob');
        $bob->newFile('Eigener Vertrag.pdf', pdf('Eigener Vertrag'));
    } elseif ($argv[1] === 'bob') {
        $shares->createShare($shares->newShare()
            ->setNode($home->get('Archiv/Versicherungen und Vorsorge/2026-01-01 Versicherungsschein.pdf'))
            ->setShareType(IShare::TYPE_USER)
            ->setSharedBy('alice')
            ->setSharedWith('bob')
            ->setPermissions(Constants::PERMISSION_READ));
        Server::get(IUserSession::class)->setUser(Server::get(IUserManager::class)->get('bob'));
        $bob = Server::get(IRootFolder::class)->getUserFolder('bob');
        $documents = $bob->nodeExists('Documents') ? $bob->get('Documents') : $bob->newFolder('Documents');
        $file = $documents->newFile('Notizen.pdf', pdf('Notizen'));
        $manager = Server::get(ISystemTagManager::class);
        $tags = array_map(fn($name) => $manager->createTag($name, true, false)->getId(),
            ['Personal Test1', 'Personal Test2', 'Personal Test3']);
        Server::get(ISystemTagObjectMapper::class)->assignTags((string)$file->getId(), 'files', $tags);
    } elseif ($argv[1] === 'load') {
        $size = (int)$argv[2];
        $base = '/data/alice/files/Lasttest';
        if ($size === 1000) {
            mkdir($base . '/Dateien', 0755, true);
            mkdir($base . '/Weitere');
            file_put_contents($base . '/Weitere/Probe-extra.txt', 'Extra');
        }
        $content = pdf('Lasttest');
        for ($i = $size === 1000 ? 0 : 1000; $i < $size; $i++) {
            $extension = $i % 4 === 0 ? 'pdf' : 'txt';
            $path = sprintf('%s/Dateien/Probe-%05d.%s', $base, $i, $extension);
            file_put_contents($path, $extension === 'pdf' ? $content : 'Test');
        }
    } elseif ($argv[1] === 'load-tags') {
        $size = (int)$argv[2];
        $manager = Server::get(ISystemTagManager::class);
        $mapper = Server::get(ISystemTagObjectMapper::class);
        $groups = ['Test-A' => [], 'Test-B' => [], 'Test-C' => []];
        $files = $home->get('Lasttest/Dateien')->getDirectoryListing();
        if (count($files) !== $size) throw new RuntimeException('Unexpected file count');
        foreach ($files as $file) {
            $n = (int)substr($file->getName(), 6, 5);
            if ($n % 2 === 0) $groups['Test-A'][] = (string)$file->getId();
            if ($n % 4 === 0) $groups['Test-B'][] = (string)$file->getId();
            if ($n % 4 === 1) $groups['Test-C'][] = (string)$file->getId();
        }
        $groups['Test-C'][] = (string)$home->get('Lasttest/Weitere/Probe-extra.txt')->getId();
        $fileIds = array_map(fn($file) => $file->getId(), $files);
        $fileIds[] = $home->get('Lasttest/Weitere/Probe-extra.txt')->getId();
        file_put_contents('/tmp/load.json', json_encode($fileIds));
        foreach ($groups as $name => $ids) {
            $tag = $size === 1000 ? $manager->createTag($name, true, false) : $manager->getTag($name, true, false);
            $mapper->setObjectIdsForTag($tag->getId(), 'files', $ids);
        }
        echo "READY: $size files, tagged\n";
    } elseif ($argv[1] === 'browser') {
        $cars = $home->get('Archiv/Fahrzeuge und Mobilität');
        $cars->newFile('Ohne Schlagwort.pdf', pdf('Ohne Schlagwort'));
        $manager = Server::get(ISystemTagManager::class);
        $mapper = Server::get(ISystemTagObjectMapper::class);
        $examples = [
            'Fahrzeugbrief' => ['Fahrzeugbrief', 'Finanzierung', 'Kauf', 'Leasing', 'Zulassung'],
            'Inspektionsbericht' => ['Inspektion', 'Ölwechsel', 'Reparatur', 'Service', 'Werkstatt'],
            'Reifenwechsel' => ['Felgen', 'Reifen', 'Sommerreifen', 'Winterreifen', 'Zubehör'],
            'Pannenhilfe' => ['Garantie', 'Mobilität', 'Pannenhilfe', 'Schutzbrief', 'Wartung'],
        ];
        foreach ($examples as $title => $names) {
            $document = $cars->newFile($title . '.pdf', pdf($title));
            $tagIds = array_map(fn($name) => $manager->createTag($name, true, false)->getId(), $names);
            $mapper->assignTags((string)$document->getId(), 'files', $tagIds);
        }
        foreach (['Arbeit', 'Finanzen', 'Bildung', 'Familie', 'Gesundheit', 'Haushalt', 'IT und Software',
            'Reisen', 'Steuern', 'Wohnen'] as $name) {
            $manager->createTag($name, true, $name === 'Finanzen');
        }
    }
    exit;
}
$archive = $home->newFolder('Archiv');
$tags = Server::get(ISystemTagManager::class);
$mapper = Server::get(ISystemTagObjectMapper::class);
$ids = [];
foreach (['BMW', 'Automobil', 'Versicherungen', 'Sport und Fitness', 'Telekommunikation', 'Energie'] as $name) {
    $ids[$name] = $tags->createTag($name, true, false)->getId();
}
$ids['Intern'] = $tags->createTag('Intern', false, false)->getId();

function pdf(string $title): string {
    $text = 'BT /F1 14 Tf 40 700 Td (' . iconv('UTF-8', 'Windows-1252', $title) . ') Tj ET';
    $objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
        "<< /Length " . strlen($text) . " >>\nstream\n$text\nendstream",
    ];
    $data = "%PDF-1.4\n";
    $xref = "0000000000 65535 f \n";
    foreach ($objects as $i => $object) {
        $xref .= sprintf("%010d 00000 n \n", strlen($data));
        $data .= ($i + 1) . " 0 obj\n$object\nendobj\n";
    }
    return $data . "xref\n0 6\n$xref" . "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" . strlen($data) . "\n%%EOF\n";
}

$folders = [];
foreach ([
    ['Fahrzeuge und Mobilität', '2024-07-29 BMW Kaufvertrag', 'Automobil', 'BMW'],
    ['Fahrzeuge und Mobilität', '2026-12-09 BMW Werkstattrechnung', 'Automobil', 'BMW'],
    ['Fahrzeuge und Mobilität', '2026-06-18 TÜV Prüfbericht', 'Automobil', 'BMW'],
    ['Versicherungen und Vorsorge', '2026-01-01 Versicherungsschein', 'Versicherungen', 'BMW', 'Intern'],
    ['Freizeit und Alltag', '2026-12-13 Rühl24 Rechnung', 'Sport und Fitness'],
    ['Technik und Kommunikation', '2026-11-01 Telekom Rechnung', 'Telekommunikation'],
    ['Wohnen und Haushalt', '2026-08-15 Stadtwerke Abrechnung', 'Energie'],
] as $record) {
    [$area, $title] = $record;
    $names = array_slice($record, 2);
    $folder = $folders[$area] ??= $archive->newFolder($area);
    $file = $folder->newFile($title . '.pdf', pdf($title));
    $mapper->assignTags((string)$file->getId(), 'files', array_map(fn($name) => $ids[$name], $names));
}
file_put_contents('/tmp/fixtures.json', json_encode([
    'insurance' => $folders['Versicherungen und Vorsorge']->getId(),
    'insuranceFile' => $home->get('Archiv/Versicherungen und Vorsorge/2026-01-01 Versicherungsschein.pdf')->getId(),
    'archive' => $archive->getId(),
    'cars' => $folders['Fahrzeuge und Mobilität']->getId(),
    'file' => $file->getId(),
]));
