import { getFileListFilters, getFilesRegistry, registerFileListFilter, unregisterFileListFilter, type IFileListFilterWithUi } from '@nextcloud/files'
import { loadState } from '@nextcloud/initial-state'
import { defineCustomElement, markRaw } from 'vue'
import { FolderTags } from './FolderTags'
import { registerSettings } from './settings'
import Menu from './Menu.ce.vue'

function installFiles() {
    const personal = loadState('mojito_file_filters', 'personal_tags', false)
    const hasSystem = loadState('mojito_file_filters', 'systemtags', true)
    const registry = getFilesRegistry()
    const install = () => {
        const filters = getFileListFilters()
        const system = filters.find((f): f is IFileListFilterWithUi => f.id === 'systemtags:tags' && 'tagName' in f && f.tagName === 'systemtags-file-list-filter-tags')
        const own = filters.find((f): f is IFileListFilterWithUi => f.id === 'personal_tags:tags' && 'tagName' in f && f.tagName === 'personal-tags-file-list-filter')
        if ((hasSystem && !system) || (personal && !own)) return
        const original = system ?? own
        if (!original) return
        registry.removeEventListener('register:listFilter', onRegister)
        const filter = markRaw(new FolderTags(original, !!system, !!own))
        customElements.define(filter.tagName, defineCustomElement(Menu, { shadowRoot: false }))
        const replaced = filters.filter(f => f === system || f === own)
        for (const native of replaced) unregisterFileListFilter(native.id)
        try {
            registerFileListFilter(filter)
        } catch (error) {
            for (const native of replaced) registerFileListFilter(native)
            throw error
        }
        registerSettings(filter)
    }
    const onRegister = (event: CustomEvent<{ id: string }>) => {
        if (event.detail.id === 'systemtags:tags' || event.detail.id === 'personal_tags:tags') queueMicrotask(install)
    }
    registry.addEventListener('register:listFilter', onRegister)
    install()
}

installFiles()
