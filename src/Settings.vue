<script setup lang="ts">
import axios from '@nextcloud/axios'
import { generateOcsUrl } from '@nextcloud/router'
import NcFormBox from '@nextcloud/vue/components/NcFormBox'
import NcFormBoxSwitch from '@nextcloud/vue/components/NcFormBoxSwitch'
import { ref } from 'vue'
import type { FolderTags } from './FolderTags'

const { filter } = defineProps<{ filter: FolderTags }>()
const german = document.documentElement.lang.startsWith('de')
const enabled = ref(filter.keepTags)
const saving = ref(false)
const failed = ref(false)

async function save(value: boolean) {
    saving.value = true
    failed.value = false
    enabled.value = value
    try {
        await axios.put(generateOcsUrl('/apps/mojito_file_filters/api/v1/settings/keep-tags'), {
            enabled: value,
        })
        filter.keepTags = value
    } catch {
        enabled.value = filter.keepTags
        failed.value = true
    } finally {
        saving.value = false
    }
}
</script>

<template>
    <NcFormBox class="mojito-setting">
        <NcFormBoxSwitch :model-value="enabled" :disabled="saving"
            :label="german ? 'Schlagworte beim Ordnerwechsel beibehalten' : 'Keep tags when changing folders'"
            @update:model-value="save" />
    </NcFormBox>
    <p v-if="failed" role="alert">
        {{ german ? 'Einstellung konnte nicht gespeichert werden.' : 'Could not save setting.' }}
    </p>
</template>
