import axios from '@nextcloud/axios'
import { subscribe } from '@nextcloud/event-bus'
import { FileListFilter, FileType, getFileListFilters, type IFileListFilterWithUi, type IFolder, type INode, type IView } from '@nextcloud/files'
import { loadState } from '@nextcloud/initial-state'
import { generateOcsUrl } from '@nextcloud/router'
import { shallowReactive } from 'vue'
import { loadPersonalTags } from './personal'

interface Tag {
    id: string
    name: string
    count: number
}

interface Facets {
    tags: Tag[]
    files: Record<string, string[]>
}

interface FileList {
    key: string
    nodes: Map<number, INode>
    local: Facets
    missing: number[]
}

// DAV supplies empty properties for untagged files. A missing property, or a
// name without an ID after editing, needs a server lookup.
function nodeTags(node: INode): Tag[] | undefined {
    const property = node.attributes['system-tags']
    if (property === undefined) return
    const entries = property?.['system-tag']
    if (entries == null) return []
    const tags: Tag[] = []
    for (const entry of [entries].flat()) {
        const id = entry?.['@id']
        if (!id || typeof entry.text !== 'string') return
        tags.push({ id: String(id), name: entry.text, count: 0 })
    }
    return tags
}

function snapshot(key: string, nodes: Map<number, INode>, hasSystem: boolean): FileList {
    const tags = new Map<string, Tag>()
    const files: Record<string, string[]> = {}
    const missing: number[] = []
    if (!hasSystem) return { key, nodes, local: { tags: [], files }, missing }
    for (const [id, node] of nodes) {
        const entries = nodeTags(node)
        if (!entries) {
            missing.push(id)
            continue
        }
        for (const tag of entries) tags.set(tag.id, tag)
        files[id] = entries.map(tag => tag.id)
    }
    return { key, nodes, local: { tags: [...tags.values()], files }, missing }
}

function fileIds(nodes: INode[]): number[] {
    const ids = new Set<number>()
    for (const node of nodes) {
        if (node.type === FileType.File && node.fileid) ids.add(node.fileid)
    }
    return [...ids]
}

declare module '@nextcloud/event-bus' {
    interface NextcloudEvents {
        'files:list:updated': { view: IView, folder: IFolder, contents: INode[] }
        'files:node:updated': INode
        'systemtags:node:updated': INode
        'systemtags:tag:created': unknown
        'systemtags:tag:updated': unknown
        'systemtags:tag:deleted': unknown
    }
}

export class FolderTags extends FileListFilter implements IFileListFilterWithUi {
    keepTags = loadState('mojito_file_filters', 'keep_tags', false)
    readonly tagName = 'mojito-folder-tags'
    readonly displayName: string
    readonly iconSvgInline: string
    readonly state = shallowReactive({
        facets: null as Facets | null,
        selected: [] as string[],
        loading: false,
        failed: false,
        list: null as FileList | null,
        visibleIds: [] as number[],
        matchAll: true,
    })
    private request?: AbortController
    private catalog: Tag[] = []

    constructor(original: IFileListFilterWithUi, readonly hasSystem: boolean, readonly personal: boolean) {
        super(original.id, original.order)
        this.displayName = original.displayName
        this.iconSvgInline = original.iconSvgInline
        subscribe('files:list:updated', ({ view, folder, contents }) => {
            const key = view.id + ':' + folder.source
            const nodes = new Map<number, INode>()
            for (const node of contents) {
                if (node.type === FileType.File && node.fileid) nodes.set(node.fileid, node)
            }
            this.setList(snapshot(key, nodes, this.hasSystem))
        })
        const changed = (node: INode) => {
            const list = this.state.list
            if (!list || !node.fileid || !list.nodes.has(node.fileid)) return
            list.nodes.set(node.fileid, node)
            this.setList(snapshot(list.key, list.nodes, this.hasSystem))
        }
        subscribe('files:node:updated', changed)
        subscribe('systemtags:node:updated', changed)
        if (this.hasSystem) {
            const refreshCatalog = () => { void this.refresh() }
            subscribe('systemtags:tag:created', refreshCatalog)
            subscribe('systemtags:tag:updated', refreshCatalog)
            subscribe('systemtags:tag:deleted', refreshCatalog)
        }
    }

    private setList(list: FileList) {
        this.request?.abort()
        this.state.loading = false
        this.state.failed = false
        const keep = this.keepTags || list.key === this.state.list?.key
        this.state.list = list
        const tags = new Map(list.local.tags.map(tag => [tag.id, tag]))
        for (const tag of this.catalog) tags.set(tag.id, tag)
        this.state.facets = { tags: [...tags.values()], files: list.local.files }
        if (!keep && this.state.selected.length) this.reset()
        if (this.state.selected.length) void this.refresh()
    }

    private async loadSystemTags(list: FileList, signal: AbortSignal): Promise<Facets> {
        const url = generateOcsUrl('/apps/mojito_file_filters/api/v1')
        const options = { params: { format: 'json' }, signal }
        if (!list.missing.length) {
            const { data } = await axios.get(url + '/catalog', options)
            return { tags: data.ocs.data.tags, files: list.local.files }
        }

        const result: Facets = { tags: [], files: { ...list.local.files } }
        for (let start = 0; start < list.missing.length; start += 250) {
            const fileIds = list.missing.slice(start, start + 250)
            const { data } = await axios.post(url + '/list', { fileIds }, options)
            result.tags = data.ocs.data.tags
            Object.assign(result.files, data.ocs.data.files)
        }
        return result
    }

    private async loadFacets(list: FileList, signal: AbortSignal): Promise<Facets> {
        if (!this.personal) return this.loadSystemTags(list, signal)
        if (!this.hasSystem) return loadPersonalTags(list.nodes, signal)
        const [system, personal] = await Promise.all([
            this.loadSystemTags(list, signal),
            loadPersonalTags(list.nodes, signal),
        ])
        const files = { ...system.files }
        for (const [id, assigned] of Object.entries(personal.files)) {
            files[id] = [...(files[id] ?? []), ...assigned]
        }
        return { tags: [...system.tags, ...personal.tags], files }
    }

    async refresh() {
        const list = this.state.list
        if (!list) return
        this.request?.abort()
        const request = new AbortController()
        this.request = request
        this.state.loading = true
        this.state.failed = false
        try {
            const facets = await this.loadFacets(list, request.signal)
            if (request.signal.aborted) return
            this.catalog = facets.tags
            this.state.facets = facets
            if (this.state.selected.length) this.updateSelection(this.state.selected)
        } catch {
            if (request.signal.aborted) return
            this.state.failed = true
            if (list.missing.length || this.personal) {
                this.state.facets = null
                this.updateSelection([])
            }
        } finally {
            if (request === this.request) this.state.loading = false
        }
    }

    private matches(tags: string[]) {
        const { selected, matchAll } = this.state
        if (!selected.length) return true
        return matchAll ? selected.every(id => tags.includes(id)) : selected.some(id => tags.includes(id))
    }

    availableTags(): Tag[] {
        const { facets, matchAll, visibleIds } = this.state
        if (!facets) return []
        const counts = new Map<string, number>()
        for (const fileId of visibleIds) {
            const ids = facets.files[fileId] ?? []
            if (matchAll && !this.matches(ids)) continue
            for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
        }
        return facets.tags.map(tag => ({ ...tag, count: counts.get(tag.id) ?? 0 }))
    }

    filter(nodes: INode[]): INode[] {
        // Nextcloud applies People after Tags. Use its own matching rules for the
        // counters while leaving the order of the toolbar and file filters intact.
        const people = getFileListFilters().find(filter => filter.id === 'files_sharing:account')
        this.state.visibleIds = fileIds(people ? people.filter(nodes) : nodes)
        if (!this.state.facets || !this.state.selected.length) return nodes
        return nodes.filter(node => {
            if (node.type === FileType.Folder && this.keepTags) return true
            return this.matches(this.state.facets?.files[String(node.fileid)] ?? [])
        })
    }

    private updateSelection(ids: string[]) {
        const tags = this.state.facets?.tags.filter(tag => ids.includes(tag.id)) ?? []
        this.state.selected = tags.map(tag => tag.id)
        this.updateChips(tags.map(tag => ({
            icon: this.iconSvgInline,
            text: tag.name,
            onclick: () => this.toggle(tag.id),
        })))
        this.filterUpdated()
    }

    toggle(id: string) {
        const selected = this.state.selected
        this.updateSelection(selected.includes(id) ? selected.filter(value => value !== id) : [...selected, id])
    }

    setMatchAll(value: boolean) {
        this.state.matchAll = value
        this.filterUpdated()
    }

    reset() {
        this.updateSelection([])
    }
}
