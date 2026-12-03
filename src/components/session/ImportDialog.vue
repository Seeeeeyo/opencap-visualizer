<template>
  <v-dialog :value="value" @input="$emit('input', $event)" max-width="600" content-class="import-dialog">
    <v-card class="import-dialog-card">
      <v-card-title class="headline">Import Files </v-card-title>
      <v-card-text>
        <div class="import-grid">
          <div class="import-item" @click="$emit('select-file-type', 'osimMotFileInput')">
            <v-icon size="32">mdi-file-document-outline</v-icon>
            <div class="import-item-title">OpenSim</div>
            <div class="import-item-subtitle">.mot + .osim</div>
          </div>

          <div class="import-item" @click="$emit('open-forces')">
            <v-icon size="32">mdi-vector-line</v-icon>
            <div class="import-item-title">Forces</div>
            <div class="import-item-subtitle">.mot format</div>
          </div>

          <div class="import-item" @click="$emit('open-markers')">
            <v-icon size="32">mdi-record-circle-outline</v-icon>
            <div class="import-item-title">Markers</div>
            <div class="import-item-subtitle">.trc format</div>
          </div>

          <div class="import-item" @click="$emit('select-file-type', 'fileInput')">
            <v-icon size="32">mdi-file</v-icon>
            <div class="import-item-title">JSON Files</div>
            <div class="import-item-subtitle">OpenCap Format</div>
          </div>

          <div class="import-item" @click="$emit('select-file-type', 'videoFileInput')">
            <v-icon size="32">mdi-play-circle-outline</v-icon>
            <div class="import-item-title">Video</div>
            <div class="import-item-subtitle">MP4, WEBM</div>
          </div>

          <div class="import-item" @click="$emit('select-file-type', 'objFileInput')">
            <v-icon size="32">mdi-cube-outline</v-icon>
            <div class="import-item-title">3D Model</div>
            <div class="import-item-subtitle">GLTF, STL, FBX, OBJ</div>
          </div>
        </div>
      </v-card-text>
      <v-card-actions>
        <v-spacer></v-spacer>
        <v-btn text @click="$emit('input', false)">Cancel</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
export default {
  name: 'ImportDialog',
  props: {
    value: {
      type: Boolean,
      default: false,
    },
  },
}
</script>
