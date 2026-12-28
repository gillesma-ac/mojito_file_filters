# Mojito – Tag Filters

Mojito adds file counts and an AND/OR switch to the **Tags** menu in Nextcloud Files. It runs on Nextcloud 35 without changes to the Nextcloud core.

## Before and after

Both screenshots show the same folder in Nextcloud 35. Mojito shows that three files have the **BMW** tag and one has the **Invoices** tag. Tags with zero matches, such as **Travel**, move to the bottom.

| Before · Nextcloud Files | After · Nextcloud Files with Mojito |
| --- | --- |
| ![The standard Tags menu in Nextcloud Files](docs/images/tags-before.png) | ![The Tags menu with a search field, file counts and an AND switch](docs/images/tags-after.png) |

## Using the filters

- **Find a tag** by typing part of its name. Tags with matches appear first.
- **Combine tags** with AND to find files that have every selected tag. Switch to OR to include files that have any of them.
- **Keep your selection** across folders by enabling **Keep tags when changing folders** in Files settings.

Counts reflect the current file list, including your file search and the Type, Modified and People filters. In a folder, Mojito counts files directly inside it. In search results and other views, it counts files in that view.

With the optional [Personal Tags](https://apps.nextcloud.com/apps/personal_tags) app, you can filter by personal and system tags in the same menu. If two tags share a name, you can select each one separately.

## Development

Use Node.js 24 and npm to build the frontend.

```sh
npm ci
npm run typecheck
npm run build
```

The build writes JavaScript and CSS to `build/`. The [development notes](PHASE-0.md) (in German) cover the isolated Nextcloud environment, browser tests and optional Personal Tags integration tests.
