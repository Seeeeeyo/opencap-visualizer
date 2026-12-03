<template>
  <v-dialog :value="value" @input="$emit('input', $event)" max-width="500" persistent>
    <v-card class="import-dialog-card">
      <v-card-title class="headline">Select Model</v-card-title>
      <v-card-text>
        <div class="text-body-2 mb-4">
          Choose which geometry model folder to use for this import.
        </div>
        <v-select
          :value="selectedModelFolder"
          @input="$emit('update:selectedModelFolder', $event)"
          :items="modelChoices.filter(m => m.enabled)"
          item-text="name"
          item-value="folder_name"
          label="Model"
          outlined
          dense
          hide-details
        />
        <div v-if="selectedModelFolder === customGeometryModelKey" class="mt-4">
          <v-btn outlined color="primary" @click="$emit('select-geometry-folder')">
            <v-icon left small>mdi-folder-upload-outline</v-icon>
            Upload Geometry Folder
          </v-btn>
          <div class="text-caption mt-2 grey--text text--lighten-1">
            Folder: {{ customGeometryFolderName || 'None selected' }}
          </div>
          <div class="text-caption grey--text text--lighten-1">
            OBJ files found: {{ customGeometryFileCount }}
          </div>
        </div>
      </v-card-text>
      <v-card-actions>
        <v-spacer></v-spacer>
        <v-btn text @click="$emit('cancel')">Cancel</v-btn>
        <v-btn color="primary" text @click="$emit('confirm', modelChoices.find(m => m.folder_name === selectedModelFolder))">Confirm</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
export default {
  name: 'ModelSelectionDialog',
  props: {
    value: {
      type: Boolean,
      default: false,
    },
    selectedModelFolder: {
      type: String,
      default: '',
    },
    modelChoices: {
      type: Array,
      default: () => [],
    },
    customGeometryModelKey: {
      type: String,
      default: '',
    },
    customGeometryFolderName: {
      type: String,
      default: '',
    },
    customGeometryFileCount: {
      type: Number,
      default: 0,
    },
  },
}
</script>
