<template>
  <v-dialog :value="value" @input="$emit('input', $event)" max-width="500">
    <v-card class="recording-settings-dialog">
      <v-card-title>Timelapse Settings</v-card-title>
      <v-card-text>
        <v-row>
          <v-col cols="12">
            <div class="text-subtitle-2 mb-2">Frame Interval</div>
            <v-slider
              :value="timelapseInterval"
              @input="val => { $emit('update:timelapseInterval', val); $emit('update-timelapse') }"
              min="1"
              max="30"
              step="1"
              thumb-label
              thumb-size="24"
              hide-details
              class="mb-4"
            >
              <template v-slot:thumb-label="{ value: thumbVal }">
                {{ thumbVal }}
              </template>
              <template v-slot:prepend>
                <div class="text-caption grey--text">1</div>
              </template>
              <template v-slot:append>
                <div class="text-caption grey--text">30</div>
              </template>
            </v-slider>
          </v-col>

          <v-col cols="12">
            <div class="text-subtitle-2 mb-2">Model Transparency</div>
            <v-slider
              :value="timelapseOpacity * 100"
              @input="val => $emit('update:timelapseOpacity', val / 100)"
              min="0"
              max="100"
              step="1"
              thumb-label
              thumb-size="24"
              @change="$emit('update-timelapse-opacity')"
              hide-details
              class="mb-4"
            >
              <template v-slot:thumb-label="{ value: thumbVal }">
                {{ Math.round(thumbVal) }}%
              </template>
              <template v-slot:prepend>
                <div class="text-caption grey--text">0%</div>
              </template>
              <template v-slot:append>
                <div class="text-caption grey--text">100%</div>
              </template>
            </v-slider>
          </v-col>

          <v-col cols="12">
            <div class="info-box pa-3 mt-2">
              <div class="d-flex align-center mb-2">
                <v-icon small color="info" class="mr-2">mdi-information-outline</v-icon>
                <span class="subtitle-2">Timelapse Tips</span>
              </div>
              <ul class="pl-4 mb-0 text-caption">
                <li class="mb-1">Frame Interval determines how often timelapse captures are taken</li>
                <li class="mb-1">Lower opacity values help distinguish between different timelapse frames</li>
                <li>Use the Manage Models button to selectively delete timelapse frames</li>
              </ul>
            </div>
          </v-col>
        </v-row>
      </v-card-text>
      <v-card-actions>
        <v-spacer></v-spacer>
        <v-btn color="primary" text @click="$emit('input', false)">Close</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
export default {
  name: 'TimelapseSettingsDialog',
  props: {
    value: { type: Boolean, default: false },
    timelapseInterval: { type: Number, default: 10 },
    timelapseOpacity: { type: Number, default: 0.5 },
  },
}
</script>
