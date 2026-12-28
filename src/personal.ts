import axios from '@nextcloud/axios'
import type { INode } from '@nextcloud/files'
import { generateOcsUrl } from '@nextcloud/router'

export interface PersonalTag {
    name: string
    variants: string[]
}

export function readPersonalTags(node: INode): string[] | undefined {
    const raw = node.attributes['personal-tags']
    if (raw === undefined) return
    try {
        const values: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw
        if (Array.isArray(values) && values.every(value => typeof value === 'string')) return values
    } catch {
        // A missing or malformed DAV property requires a fresh lookup.
    }
}

export async function loadPersonalTags(nodes: Map<number, INode>, signal: AbortSignal) {
    const url = generateOcsUrl('/apps/personal_tags/api/v1')
    const { data } = await axios.get<{ ocs: { data: { tags: PersonalTag[] } } }>(url + '/tags', { signal })
    const tags = data.ocs.data.tags
    const names = new Map<string, string>()
    for (const tag of tags) {
        for (const variant of tag.variants) names.set(variant, 'personal:' + tag.name)
    }

    const files: Record<string, string[]> = {}
    const missing: number[] = []
    const assign = (id: number, values: string[]) => {
        const ids = new Set<string>()
        for (const value of values) {
            const tag = names.get(value)
            if (tag) ids.add(tag)
        }
        files[id] = [...ids]
    }
    for (const [id, node] of nodes) {
        const values = readPersonalTags(node)
        if (values) assign(id, values)
        else missing.push(id)
    }
    for (let start = 0; start < missing.length; start += 1000) {
        const fileIds = missing.slice(start, start + 1000)
        const { data } = await axios.post<{ ocs: { data: { files: { fileId: number, tags: string[] }[] } } }>(
            url + '/files/tags', { fileIds }, { signal })
        for (const file of data.ocs.data.files) assign(file.fileId, file.tags)
    }
    return {
        tags: tags.map(tag => ({ id: 'personal:' + tag.name, name: tag.name, count: 0 })),
        files,
    }
}
