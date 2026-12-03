<template>
  <v-dialog :value="value" @input="$emit('input', $event)" max-width="600" content-class="share-dialog">
    <v-card class="share-dialog-card">
      <v-card-title class="headline white--text">Share Visualization</v-card-title>
      <v-card-text class="white--text pt-8">
        <div class="mb-4">
          <p class="text-body-2 mb-3">Share your visualization with others using a direct link:</p>

          <v-tabs v-model="localShareMethod" background-color="transparent" color="primary" class="mb-4 mt-8">
            <v-tab key="url">Share URL</v-tab>
            <v-tab key="file">Share File</v-tab>
          </v-tabs>

          <v-tabs-items v-model="localShareMethod">
            <v-tab-item key="url">
              <v-text-field
                :value="shareUrl"
                label="Share URL"
                readonly
                outlined
                dense
                class="mb-3 mt-6"
                append-icon="mdi-content-copy"
                @click:append="$emit('copy-url', shareUrl)"
                hide-details
                :loading="loadingInitialShare"
                :placeholder="loadingInitialShare ? 'Generating share URL...' : ''"
                :append-icon-disabled="loadingInitialShare || !shareUrl"
              />

              <div class="d-flex flex-wrap gap-2 mb-3">
                <v-btn small color="green" @click="$emit('open-in-new-tab', shareUrl)" :disabled="loadingInitialShare || !shareUrl">
                  <v-icon left small>mdi-open-in-new</v-icon>
                  Open in New Tab
                </v-btn>
              </div>
            </v-tab-item>

            <v-tab-item key="file">
              <p class="text-body-2 mb-3">Download a share file that others can import:</p>

              <v-text-field
                :value="shareFileName"
                @input="$emit('update:shareFileName', $event)"
                label="File name"
                outlined
                dense
                suffix=".json"
                class="mb-3"
                hide-details
              />

              <div class="d-flex flex-wrap gap-2 mb-3">
                <v-btn small color="success" @click="$emit('download-share-file')">
                  <v-icon left small>mdi-download</v-icon>
                  Download Share File
                </v-btn>
              </div>

              <v-alert type="info" dense text class="mb-3">
                <v-icon left small>mdi-information</v-icon>
                Recipients can import this file using the "Import" button.
              </v-alert>
            </v-tab-item>
          </v-tabs-items>

          <v-expansion-panels flat>
            <v-expansion-panel>
              <v-expansion-panel-header class="text-body-2">
                <v-icon left small>mdi-cog</v-icon>
                Advanced Settings
              </v-expansion-panel-header>
              <v-expansion-panel-content>
                <v-checkbox
                  v-model="shareSettings.includeCamera"
                  label="Include camera position"
                  dense
                  hide-details
                  class="mb-2"
                />
                <v-checkbox
                  v-model="shareSettings.includeColors"
                  label="Include custom colors"
                  dense
                  hide-details
                  class="mb-2"
                />
                <v-checkbox
                  v-model="shareSettings.includeCurrentFrame"
                  label="Start at current frame"
                  dense
                  hide-details
                  class="mb-3"
                />
                <v-btn small outlined @click="$emit('generate-share-url')" :loading="generatingShareUrl">
                  <v-icon left small>mdi-refresh</v-icon>
                  Update Share URL
                </v-btn>
              </v-expansion-panel-content>
            </v-expansion-panel>
          </v-expansion-panels>
        </div>
      </v-card-text>
      <v-card-actions>
        <v-spacer></v-spacer>
        <v-btn text @click="$emit('input', false)">Close</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
export default {
  name: 'ShareDialog',
  props: {
    value: { type: Boolean, default: false },
    shareMethod: { type: [Number, String], default: 0 },
    shareUrl: { type: String, default: '' },
    shareFileName: { type: String, default: '' },
    loadingInitialShare: { type: Boolean, default: false },
    generatingShareUrl: { type: Boolean, default: false },
    shareSettings: { type: Object, required: true },
  },
  computed: {
    localShareMethod: {
      get() {
        return this.shareMethod
      },
      set(val) {
        this.$emit('update:shareMethod', val)
      },
    },
  },
}
</script>
