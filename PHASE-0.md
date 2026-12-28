# Mojito – Advanced File Filters

## Entscheidung

Wir entwickeln eine eigenständige Files-App mit der vorläufigen ID `mojito_file_filters`. Phase 1 verwendet den vorhandenen Button „Schlagworte“. Die Unterordnersuche ist vorerst zurückgestellt. Die App verwendet öffentliche Schnittstellen und benötigt weder Paperless noch personal_tags.

## Nachweis auf Nextcloud 35.0.4

Das lokale Labor startet Nextcloud 35.0.4.3, PostgreSQL 17.12 und Redis 7.4.12. Der Prototyp wird über OCC aktiviert und deaktiviert. Er stellt einen lesenden OCS-Endpunkt für die direkten Dateien eines Ordners bereit. Der Test verwendet zwei Konten, sieben synthetische PDFs und echte System-Tags.

| Prüfung | Ergebnis |
| --- | --- |
| Fahrzeuge und Mobilität | BMW und Automobil je 3, Sport und Fitness 0 |
| Archiv ohne Rekursion | Alle Zähler 0 |
| Fremde Ordner-ID oder Datei-ID | HTTP 404 ohne Nutzdaten |
| Lesefreigabe an Bob | BMW 1, Automobil 0, unsichtbarer Tag fehlt |
| Freigabe entzogen | HTTP 404 |

Der OCS-Prototyp liefert ausschließlich direkte Facetten. Die Produktionsversion ist noch offen.

## Entwicklungsumgebung

Im Projektordner unter Windows mit Ubuntu WSL 2 ausführen.

```powershell
wsl -- python3 lab/run.py
```

Voraussetzungen sind Linux amd64, Python 3.10+, GNU tar, iproute2, util-linux und verfügbare User-Namespaces mit OverlayFS. Beim ersten Lauf lädt das Skript die offiziellen Images von Docker Hub und prüft die SHA-256-Digests. Der Cache liegt unter `~/.cache/mojito-filters` in WSL. Weitere Läufe nutzen die entpackten Images.

Das Labor verwendet eigene Benutzer-, Prozess-, Mount- und Netzwerk-Namespaces mit lokaler Loopback-Schnittstelle. Es startet PHP, PostgreSQL und Redis aus den Images ohne Docker-Daemon. Der PHP-Testserver leitet OCS-Anfragen an Nextcloud weiter. Die Datenbank und die beschreibbaren Dateisysteme sind pro Lauf temporär. Die Zugangsdaten im Testcode gelten nur innerhalb dieses Labors.

## Phase 1 – vorhandener Button „Schlagworte“

Die [Registrierung](src/init.ts) wartet auf `systemtags:tags` und prüft das erwartete Web Component. Sie ersetzt ausschließlich diesen registrierten Filter und übernimmt ID, Position, Icon und übersetzte Beschriftung. Die übrigen Funktionen der Systemtags-App bleiben aktiv. Bei einer abweichenden Registrierung bleibt der vorhandene Filter aktiv. Nach Deaktivierung und Neuladen der Dateien-App übernimmt Nextcloud wieder die Registrierung.

Das [Menü](src/Menu.ce.vue) zeigt die Zähler für die aktuelle Dateiliste. Der [Filter](src/FolderTags.ts) verwendet Datei- und Tag-IDs mit umschaltbarer UND-/ODER-Verknüpfung. Bei UND zählen nur Dateien, die alle ausgewählten Tags tragen. Bei ODER bleiben die Zähler auf die gesamte Dateiliste vor dem Tags-Filter bezogen. Beim Ordnerwechsel bricht er alte Anfragen ab. Standardmäßig setzt er die Auswahl zurück. Unter „Dateien-Einstellungen → Zusätzliche Einstellungen“ können Benutzer die Auswahl beim Ordnerwechsel beibehalten. Die [Einstellung](src/settings.ts) wird über [IUserConfig](lib/Controller/SettingsController.php) pro Konto gespeichert. Bei aktivierter Option bleiben Unterordner für die Navigation sichtbar. Ausgewählte Tags sind auch bei null Treffern abwählbar. In Ordnern zählt Mojito direkte Dateien. In der Suche und in Übersichten zählt es die Dateien der jeweiligen Ergebnisliste. Das Menü bleibt dabei aktiv. Seit 0.0.8 verwendet Mojito die sichtbaren Schlagwort-IDs aus der aktuellen WebDAV-Dateiliste. Beim Öffnen des Menüs aktualisiert der Server den sichtbaren Katalog im Hintergrund. Bei fehlenden Zuordnungen oder IDs prüft der Server die betroffenen Dateien in Blöcken zu höchstens 250 IDs. Nextcloud meldet Änderungen in der aktuellen Sitzung. Änderungen in anderen Sitzungen werden beim erneuten Laden der Dateiliste berücksichtigt. Die Tag-Übersicht enthält virtuelle Ordner. Dort sind alle Zähler null, bis eine Liste mit Dateien geöffnet wird.

Für den Browserlauf mit dem bereits erzeugten Bundle im Projektordner unter Windows ausführen.

```powershell
wsl -- python3 lab/run.py --browser
```

Der Browserlauf lädt bei Bedarf lokale Testwerkzeuge in den WSL-Cache. Er verwendet Chromium ohne sichtbares Fenster. Für den Filtertest ergänzt er eine PDF ohne Tags und vier weitere Testdateien mit je fünf Tags. Im Fahrzeugordner sind 22 Tags mit Treffern auswählbar. Das Testkonto Bob sieht zusätzlich 14 Tags ohne Treffer. Der Test prüft die scrollbare Liste, Tastaturbedienung und Suche. Mit `wsl -- python3 lab/run.py --browser --screenshots` speichert er Bildschirmaufnahmen unter `.lab/preview`. Bei einem frischen Checkout oder Änderungen am Frontend zuerst mit Node.js 24 und npm `npm ci`, `npm run typecheck` und `npm run build` ausführen.

## Schnittstellen

**Files.** Der [Release 35.0.4](https://github.com/nextcloud/server/tree/35fbfa08a0a68ab6eb940aaec12356160acebf82) bindet [@nextcloud/files 4.1.1](https://github.com/nextcloud/server/blob/v35.0.4/package-lock.json) ein. Die [Bibliothek](https://nextcloud-libraries.github.io/nextcloud-files/) stellt `registerFileListFilter` für eigene Web Components bereit. `getFileListFilters` und `unregisterFileListFilter` verwalten ganze Filter. Eine öffentliche Erweiterungsstelle für einzelne Optionen im [Standardmenü](https://github.com/nextcloud/server/blob/v35.0.4/apps/systemtags/src/components/FileListFilterTags.vue) ist in dieser Version nicht vorhanden. Der [Standardfilter](https://github.com/nextcloud/server/blob/v35.0.4/apps/systemtags/src/files_filters/TagsFilter.ts) vergleicht Namen mit ODER. Die [Systemtags-App](https://github.com/nextcloud/server/blob/v35.0.4/apps/systemtags/src/init.ts) registriert die DAV-Eigenschaft `nc:system-tags`.

**Ordner und Navigation.** [Files.ts](https://github.com/nextcloud/server/blob/v35.0.4/apps/files/src/services/Files.ts) holt den Ordner und seine direkten Kinder per WebDAV. Ab drei Suchzeichen kann die Liste rekursive Suchtreffer enthalten. [FilesList.vue](https://github.com/nextcloud/server/blob/v35.0.4/apps/files/src/views/FilesList.vue) ruft Filter nacheinander auf. Jeder Filter darf nur eine Teilmenge seiner Eingabe zurückgeben. [FilesListHeader.vue](https://github.com/nextcloud/server/blob/v35.0.4/apps/files/src/components/FilesListHeader.vue) übergibt Ordner und Ansicht über `render` und `updated`. In Phase 1 prüfen wir diesen Weg für die Ordner-ID und die Abgrenzung zur laufenden Dateisuche.

**Berechtigungen.** Der [Prototyp](lib/Controller/FacetsController.php) verwendet das Sitzungskonto, dessen Benutzerordner und lesbare direkte Dateien. Er dedupliziert Datei-IDs und prüft die Sichtbarkeit jedes Tags über `canUserSeeTag`. Der [Mapper](https://github.com/nextcloud/server/blob/v35.0.4/lib/private/SystemTag/SystemTagObjectMapper.php) liest Zuordnungen in Blöcken zu 900 IDs. Die Abfrage liest Metadaten des gesamten direkten Ordners. Das ist bei großen Ordnern zu messen.

**Persönliche Tags.** [personal_tags 0.1.1](https://apps.nextcloud.com/apps/personal_tags) unterstützt laut App Store Nextcloud 35. Der [geprüfte Stand](https://github.com/michael-markl/advanced-tags-for-nextcloud/tree/c7fe7afbf808e11e5fde2036595890b8e4dd2daa/server_apps/personal_tags) speichert die Zuordnungen pro Nutzer und Datei-ID. [TagService](https://github.com/michael-markl/advanced-tags-for-nextcloud/blob/personal_tags-v0.1.1/server_apps/personal_tags/lib/Service/TagService.php) zählt zugängliche Dateien pro Nutzer. [FilesController](https://github.com/michael-markl/advanced-tags-for-nextcloud/blob/personal_tags-v0.1.1/server_apps/personal_tags/lib/Controller/FilesController.php) liefert über `POST /files/tags` bis zu 1.000 IDs pro Anfrage. Die Antwort enthält `files` mit Tag-Namen je zugänglicher ID. Für Mojito müssen wir daraus die lokalen Zähler separat bilden. Die Integration folgt nach Tests mit geteilten Dateien und dem Sync-Lebenszyklus.

### Kombinierte Filter

Nextcloud wendet Dateiname, Typ und Änderungsdatum vor Mojito an. Der Filter „Personen“ folgt danach. Für die Zähler nutzt Mojito deshalb zusätzlich die Auswahl des registrierten Nextcloud-Filters `files_sharing:account`. Die Reihenfolge der Schaltflächen bleibt erhalten. Der [Browsertest](lab/browser.mjs) prüft beide Reihenfolgen der Auswahl. Von drei BMW-Dateien ist eine mit Bob geteilt. Mit Bob ausgewählt zeigt der Zähler 1, mit dem zusätzlichen Typ „Bilder“ 0.

### Lasttest

Mit `wsl -- python3 lab/run.py --load` erzeugt das isolierte Labor zunächst 1.000 und dann 10.000 Dateien in einem Ordner. Eine weitere Datei liegt im Nachbarordner. Der [Browsertest](lab/load.mjs) prüft die Tag-Zähler, UND, die Kombination mit dem PDF-Filter und einen Ordnerwechsel mit verzögerter Antwort. Die Zeitmessung beginnt vor dem Klick auf „Tags“ und endet nach Prüfung der Zähler. Die Suche prüft die tatsächlich von Nextcloud gelieferten Treffer. Die vollständige Liste wird zusätzlich über die API in Blöcken zu 250 IDs gemessen.

### Persönliche Tags

Mit `personal_tags` zeigt Mojito persönliche und gemeinsame Schlagworte im selben Menü an. Gleichnamige Tags bleiben getrennt auswählbar. Die Zuordnungen bleiben in den jeweiligen Apps. Nextcloud verwaltet seine System-Schlagworte weiterhin selbst.

Der isolierte [Browsertest](lab/personal.mjs) läuft mit `wsl -- python3 lab/run.py --personal`. Er benötigt das [Release 0.1.1](https://github.com/michael-markl/advanced-tags-for-nextcloud/releases/download/personal_tags-v0.1.1/personal_tags-0.1.1.tar.gz) in `.lab/personal_tags-0.1.1.tar.gz`. Das Labor prüft den SHA-256-Wert vor der Installation. Die Option `--personal` ist auch beim Windows-Startprogramm verfügbar.

## Nächste Schritte

1. Die Laufzeit der Listenabfrage bei großen Dateimengen verbessern und die Berechtigungsprüfungen erneut testen.
2. Paperless-Schlagworte als System-Tags nutzen und die private Zuordnung von Personennamen über `personal_tags` prüfen.
3. Dokumentdatum und Dokumenttyp über eine verlässliche Metadatenquelle ergänzen. Paperless bleibt optional.
4. Vor einer Installation auf TrueNAS die Zielversion lesend verifizieren, Tests und Rückbau auf einer isolierten Instanz durchführen, Backup und Rollback prüfen und die Freigabe einholen. Die Projektlizenz ist noch zu bestätigen.
