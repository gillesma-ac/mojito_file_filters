import { subscribe, unsubscribe } from '@nextcloud/event-bus'
import { createApp } from 'vue'
import type { FolderTags } from './FolderTags'
import Settings from './Settings.vue'

interface FilesSettings {
    Setting: new (name: string, options: { el: () => HTMLElement, close: () => void }) => object
    register(setting: object): boolean
}

export function registerSettings(filter: FolderTags) {
    const register = () => {
        const host = window as Window & { OCA?: { Files?: { Settings?: FilesSettings } } }
        const settings = host.OCA?.Files?.Settings
        if (!settings?.Setting || !settings.register) return false
        let app: ReturnType<typeof createApp> | undefined
        settings.register(new settings.Setting('Mojito', {
            el: () => {
                const element = document.createElement('div')
                app = createApp(Settings, { filter })
                app.mount(element)
                return element
            },
            close: () => app?.unmount(),
        }))
        return true
    }

    if (!register()) {
        const onReady = () => {
            unsubscribe('files:list:initialized', onReady)
            register()
        }
        subscribe('files:list:initialized', onReady)
    }
}
