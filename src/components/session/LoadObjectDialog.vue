<template>
  <v-dialog :value="value" @input="$emit('input', $event)" max-width="500">
    <v-card>
      <v-card-title>Load 3D Object</v-card-title>
      <v-card-text>
        <v-file-input
          :value="objFile"
          @change="$emit('update:objFile', $event)"
          label="Select OBJ file"
          accept=".obj"
          prepend-icon="mdi-cube-outline"
          outlined
          dense
          show-size
        ></v-file-input>

        <div class="mt-4">
          <div class="text-subtitle-1 mb-2">Position</div>
          <div class="d-flex">
            <v-text-field
              v-model="objPosition.x"
              label="X"
              type="number"
              step="0.1"
              class="mr-2"
              dense
            ></v-text-field>
            <v-text-field
              v-model="objPosition.y"
              label="Y"
              type="number"
              step="0.1"
              class="mr-2"
              dense
            ></v-text-field>
            <v-text-field
              v-model="objPosition.z"
              label="Z"
              type="number"
              step="0.1"
              dense
            ></v-text-field>
          </div>
        </div>

        <div class="mt-4">
          <div class="text-subtitle-1 mb-2">Scale</div>
          <v-slider
            :value="objScale"
            @input="$emit('update:objScale', $event)"
            label="Scale"
            min="0.1"
            max="5"
            step="0.1"
            thumb-label
          ></v-slider>
        </div>

        <div class="mt-4">
          <div class="text-subtitle-1 mb-2">Color</div>
          <div class="d-flex flex-wrap">
            <v-btn
              v-for="color in availableColors.filter(c => c !== 'original')"
              :key="color"
              small
              icon
              class="ma-1"
              @click="$emit('update:objColor', color)"
            >
              <div
                class="color-sample"
                :style="{
                  backgroundColor: color,
                  border: objColor === color ? '2px solid white' : 'none'
                }"
              ></div>
            </v-btn>
          </div>
        </div>
      </v-card-text>
      <v-card-actions>
        <v-spacer></v-spacer>
        <v-btn text @click="$emit('input', false)">Cancel</v-btn>
        <v-btn color="indigo" text @click="$emit('load')">Load</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
export default {
  name: 'LoadObjectDialog',
  props: {
    value: { type: Boolean, default: false },
    objFile: { default: null },
    objPosition: { type: Object, required: true },
    objScale: { type: Number, default: 1 },
    objColor: { type: String, default: '' },
    availableColors: { type: Array, default: () => [] },
  },
}
</script>
