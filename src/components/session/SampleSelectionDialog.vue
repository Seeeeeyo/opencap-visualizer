<template>
  <v-dialog :value="value" @input="$emit('input', $event)" max-width="600" content-class="sample-selection-dialog">
    <v-card class="sample-selection-dialog-card">
      <v-card-title class="headline white--text">
        <v-icon left color="primary">mdi-play-circle</v-icon>
        Choose Sample Motion Set
      </v-card-title>
      <v-card-text class="white--text pt-8">
        <div class="text-body-2 mb-4">
          Select a motion capture set to explore the visualizer's capabilities:
        </div>

        <v-row>
          <v-col
            v-for="sampleSet in availableSampleSets"
            :key="sampleSet.id"
            cols="12"
            md="6"
            class="sample-option-col"
          >
            <v-card
              class="sample-option-card sample-option-hover"
              @click="$emit('select-sample-set', sampleSet.id)"
              dark
              outlined
            >
              <v-card-text class="pa-4 text-center">
                <div class="text-h6 mb-2">{{ sampleSet.name }}</div>
                <div class="text-caption grey--text">{{ sampleSet.description }}</div>
              </v-card-text>
            </v-card>
          </v-col>
        </v-row>

        <div class="text-caption grey--text mt-4 text-center">
          <v-icon small class="mr-1">mdi-information-outline</v-icon>
          Each set contains multiple motion capture files with different analysis methods capture methods (Motion Capture, WHAM, and OpenCap Monocular)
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
  name: 'SampleSelectionDialog',
  props: {
    value: {
      type: Boolean,
      default: false,
    },
    availableSampleSets: {
      type: Array,
      default: () => [],
    },
  },
}
</script>
