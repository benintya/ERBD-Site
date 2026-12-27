<script setup>
// A ready message to the partner or speaker: edit it, then send it in WhatsApp or e-mail (or copy it).
import { ref, watch } from 'vue';
import { waLink, mailLink } from './postexp.js';
const props = defineProps({ title: String, text: String, phone: String, email: String, subject: String, noLink: String, group: Boolean });
const emit = defineEmits(['close', 'sent']);
const body = ref(props.text || ''); const copied = ref(false);
watch(() => props.text, (t) => { body.value = t || ''; });
async function copy() { try { await navigator.clipboard.writeText(body.value); copied.value = true; } catch { window.prompt('Copy this message:', body.value); } }
</script>
<template>
  <Teleport to="body">
    <div class="form-overlay small-form" id="msgOverlay" @pointerdown.self="emit('close')">
      <div class="card form-card msg-draft" role="dialog" aria-modal="true" :aria-label="title">
        <div class="form-card-head"><h2>{{ title }}</h2><button type="button" class="icon-btn" id="msgClose" aria-label="Close" @click="emit('close')">×</button></div>
        <p v-if="noLink" class="msg warn" id="msgNoLink">{{ noLink }}</p>
        <textarea v-model="body" id="msgText" rows="10" />
        <div class="actions">
          <a class="btn small" id="msgWa" :href="waLink(phone, body)" target="_blank" rel="noopener" @click="emit('sent')">Open in WhatsApp</a>
          <a class="btn ghost small" id="msgMail" :href="mailLink(email, subject || title, body)" @click="emit('sent')">Open in e-mail</a>
          <button type="button" class="btn ghost small" id="msgCopy" @click="copy(); emit('sent')">Copy</button>
          <span v-if="copied" class="hint">Copied.</span>
          <span class="hint msg-to">{{ group ? 'For your department’s group chat: copy it, or open WhatsApp and pick the group.' : phone ? `To ${phone}` : email ? `To ${email}` : 'No phone or e-mail in the Partner Database: pick the chat yourself.' }}</span>
        </div>
      </div>
    </div>
  </Teleport>
</template>
