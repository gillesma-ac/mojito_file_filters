# Mojito – Advanced File Filters

Mojito erweitert das Schlagwortmenü der Dateien-App in Nextcloud 35. Die App zeigt, wie viele Dateien der aktuellen Liste zu jedem Schlagwort passen. Sie berücksichtigt die Dateisuche sowie die Filter für Typ, Änderungsdatum und Personen.

- Schlagwörter suchen und nach Treffern sortieren
- Mehrere Schlagwörter mit UND oder ODER verknüpfen
- Die Auswahl beim Ordnerwechsel optional beibehalten
- Persönliche Schlagwörter aus `personal_tags` im selben Menü verwenden, sofern die App installiert ist

In einem Ordner zählt Mojito die direkt enthaltenen Dateien. In der Nextcloud-Suche und in Übersichten zählt es die jeweiligen Ergebnisse. Gleichnamige persönliche und gemeinsame Schlagwörter bleiben getrennt auswählbar.

## Entwicklung

Für den Frontend-Build werden Node.js 24 und npm verwendet.

```sh
npm ci
npm run typecheck
npm run build
```

Das Build erzeugt JavaScript und CSS unter `build/`. Die [Entwicklungsnotizen](PHASE-0.md) beschreiben die isolierte Nextcloud-Testumgebung, die Browserprüfungen und den optionalen Test mit `personal_tags`.
