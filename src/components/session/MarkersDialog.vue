<template>
  <v-dialog :value="value" @input="$emit('input', $event)" max-width="500" content-class="markers-dialog">
    <v-card class="markers-dialog-card">
      <v-card-title class="headline">Import Motion Capture Markers</v-card-title>
      <v-card-text>
        <div class="text-body-1 mb-4">
          Select a .trc file to visualize motion capture markers as spheres in the 3D scene.
          Markers will be positioned according to the data in the file.
        </div>

        <v-alert v-if="animations.length === 0 && smplSequences.length === 0" type="info" text dense class="mb-4">
          No animations loaded. A standalone marker visualization will be created.
        </v-alert>

        <v-alert v-if="animations.length > 0 && markersDatasets[selectedAnimationForMarkers]" type="warning" text dense class="mb-4">
          This animation already has markers loaded. Loading new markers will replace the existing ones.
        </v-alert>

        <v-alert v-if="Object.keys(markersDatasets).length > 0 && animations.length > 0" type="info" text dense class="mb-4">
          Currently loaded markers for: {{ Object.keys(markersDatasets).map(idx => animations[idx]?.trialName || `Subject ${parseInt(idx) + 1}`).join(', ') }}
        </v-alert>

        <div v-if="animations.length > 0" class="mb-4">
          <v-select
            :value="selectedAnimationForMarkers"
            @input="$emit('update:selectedAnimationForMarkers', $event)"
            :items="animationOptions"
            item-text="text"
            item-value="value"
            label="Associate with Animation"
            outlined
            dense
          ></v-select>
        </div>

        <v-file-input
          :value="markersFile"
          @input="$emit('update:markersFile', $event)"
          label="Markers File (.trc)"
          accept=".trc"
          prepend-icon="mdi-record-circle-outline"
          outlined
          show-size
          clearable
          @change="$emit('file-select', $event)"
        ></v-file-input>

        <div v-if="markersFile" class="mt-4">
          <div class="text-subtitle-2 mb-2">Marker Visualization Settings</div>

          <v-row>
            <v-col cols="6">
              <v-text-field
                :value="markerSize"
                @input="val => $emit('update:markerSize', Number(val))"
                label="Marker Size"
                type="number"
                step="1"
                min="1"
                max="20"
                dense
                outlined
              ></v-text-field>
            </v-col>
            <v-col cols="6">
              <div class="text-subtitle-2 mb-2">Marker Color</div>
              <v-menu offset-y :close-on-content-click="false">
                <template v-slot:activator="{ on, attrs }">
                  <v-btn v-bind="attrs" v-on="on" class="color-preview" :style="{ backgroundColor: getMarkerColor(selectedAnimationForMarkers || 0) }" block outlined>
                    <v-icon left>mdi-palette</v-icon>
                    Color
                  </v-btn>
                </template>
                <v-card class="color-picker pa-2">
                  <div class="d-flex align-center">
                    <v-color-picker
                      :value="getMarkerDisplayColor(selectedAnimationForMarkers || 0)"
                      :modes="['hex', 'rgba']"
                      show-swatches
                      :swatches="Array.isArray(availableColors) ? availableColors : []"
                      @input="(color) => $emit('update-marker-color', color, selectedAnimationForMarkers || 0)"
                      class="flex-grow-1"
                    ></v-color-picker>
                    <v-btn icon small @click="$emit('open-eye-dropper', 'marker', selectedAnimationForMarkers || 0)" title="Pick color from screen" class="ml-2">
                      <v-icon>mdi-eyedropper-variant</v-icon>
                    </v-btn>
                  </div>
                </v-card>
              </v-menu>
            </v-col>
          </v-row>

          <v-switch
            :input-value="showMarkers"
            @change="$emit('update:showMarkers', $event)"
            label="Show Markers"
            color="success"
          ></v-switch>
        </div>
      </v-card-text>

      <v-card-actions>
        <v-spacer></v-spacer>
        <v-btn color="grey darken-1" text @click="$emit('close')">Cancel</v-btn>
        <v-btn
          color="success"
          text
          @click="$emit('load')"
          :disabled="!markersFile || loadingMarkers"
          :loading="loadingMarkers"
        >
          Load Markers
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
export default {
  name: 'MarkersDialog',
  props: {
    value: { type: Boolean, default: false },
    animations: { type: Array, default: () => [] },
    smplSequences: { type: Array, default: () => [] },
    markersDatasets: { type: Object, default: () => ({}) },
    selectedAnimationForMarkers: { default: 0 },
    animationOptions: { type: Array, default: () => [] },
    markersFile: { default: null },
    markerSize: { type: Number, default: 5 },
    showMarkers: { type: Boolean, default: true },
    loadingMarkers: { type: Boolean, default: false },
    availableColors: { type: Array, default: () => [] },
    getMarkerColor: { type: Function, required: true },
    getMarkerDisplayColor: { type: Function, required: true },
  },
}
</script>
