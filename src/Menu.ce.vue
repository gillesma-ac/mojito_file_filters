<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { mdiTagOutline } from '@mdi/js'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcIconSvgWrapper from '@nextcloud/vue/components/NcIconSvgWrapper'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import type { FolderTags } from './FolderTags'
import './menu.css'

const { filter } = defineProps<{ filter: FolderTags }>()
const { state } = filter
const query = ref('')
const panel = ref<HTMLElement>()
let visible = false
const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible && !state.loading) void filter.refresh()
})
onMounted(() => observer.observe(panel.value!))
onUnmounted(() => observer.disconnect())
const german = document.documentElement.lang.startsWith('de')
const collator = new Intl.Collator(document.documentElement.lang || 'en', { sensitivity: 'base' })
const tags = computed(() => {
    const search = query.value.trim().toLocaleLowerCase()
    return filter.availableTags()
        .filter(tag => tag.name.toLocaleLowerCase().includes(search))
        .sort((a, b) => Number(b.count > 0) - Number(a.count > 0) || collator.compare(a.name, b.name))
})
watch(() => state.list?.key, () => { query.value = '' })
watch(() => state.list, () => {
    if (visible && !state.loading) void filter.refresh()
})
</script>

<template>
    <div ref="panel" class="mojito-menu">
        <NcTextField v-model="query" type="search" :label="german ? 'Schlagworte suchen' : 'Search tags'" />
        <div v-if="state.failed" role="alert">
            {{ german ? 'Schlagwörter konnten nicht geladen werden.' : 'Could not load tags.' }}
            <NcButton @click="filter.refresh()">{{ german ? 'Erneut versuchen' : 'Retry' }}</NcButton>
        </div>
        <div v-else-if="!state.list || (state.loading && (filter.personal || state.list.missing.length))" role="status">
            {{ german ? 'Schlagwörter werden geladen …' : 'Loading tags …' }}
        </div>
        <div v-else-if="!tags.length && !state.loading" role="status">{{ german ? 'Keine Schlagwörter' : 'No tags' }}</div>
        <div v-else class="mojito-tags">
            <NcButton v-for="tag in tags" :key="tag.id" alignment="start" variant="tertiary" wide
                :pressed="state.selected.includes(tag.id)"
                :disabled="!tag.count && !state.selected.includes(tag.id)"
                @update:pressed="filter.toggle(tag.id)">
                <template #icon><NcIconSvgWrapper :path="mdiTagOutline" /></template>
                <span class="mojito-tag">
                    <span>{{ tag.name }}</span>
                    <span>{{ tag.count }}</span>
                </span>
            </NcButton>
        </div>
        <div class="mojito-controls">
            <NcCheckboxRadioSwitch type="switch" :model-value="state.matchAll"
                :aria-label="german ? 'Alle Schlagworte müssen zutreffen' : 'Match all tags'"
                @update:model-value="filter.setMatchAll($event)">
                {{ state.matchAll ? (german ? 'UND' : 'AND') : (german ? 'ODER' : 'OR') }}
            </NcCheckboxRadioSwitch>
        </div>
    </div>
</template>
