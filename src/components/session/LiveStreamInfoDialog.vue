<template>
  <v-dialog :value="value" @input="$emit('input', $event)" max-width="500">
    <v-card>
      <v-card-title class="text-subtitle-1">
        Live IK Stream Setup
        <v-spacer></v-spacer>
        <v-btn icon small @click="$emit('input', false)">
          <v-icon small>mdi-close</v-icon>
        </v-btn>
      </v-card-title>
      <v-divider></v-divider>
      <v-card-text class="pa-4">
        <div class="d-flex align-center justify-center mb-4">
          <v-icon large color="info">mdi-information-outline</v-icon>
        </div>
        <p class="mb-4 text-center">
          To use the Live IK Stream feature, you need to run a Python WebSocket server locally that streams kinematics data to the visualizer.
        </p>
        <p class="mb-4 text-caption grey--text">
          The Python script connects to the visualizer via WebSocket and streams frames from a JSON file in real-time. For a fixed low-rate stream (e.g. 6 Hz) to test interpolation in the viewer, add <span class="font-weight-medium">--stream-hz 6</span>. Example:
        </p>
        <div class="code-block pa-3 mb-4" style="background-color: rgba(255, 255, 255, 0.05); border-radius: 4px; font-family: monospace; font-size: 12px;">
          python live_stream_from_json.py path/to/sample.json --stream-hz 6 --rep 3 --reps 10
        </div>
        <p class="mb-4 text-caption grey--text">
          Default pacing follows the JSON timestamps (~30 Hz cap). For sparse live streams, the visualizer eases toward the newest live pose at display rate while keeping the newest streamed frame authoritative. Optional <span class="font-weight-medium">--rep</span> / <span class="font-weight-medium">--reps</span> show a repetition counter (e.g. 3/10) in the viewer; update live with the stdin command <span class="font-weight-medium">reps 4 10</span>.
        </p>
        <p class="mb-4 text-caption grey--text">
          OpenSim segment meshes follow the same live body poses as the skeleton. For a deforming SMPL mesh with fixed shape, include <span class="font-weight-medium">smplSubjects</span> in <span class="font-weight-medium">init</span> (template vertices + faces) and per-frame <span class="font-weight-medium">vertices</span> (and optional <span class="font-weight-medium">joints</span>) in <span class="font-weight-medium">smplStreams</span> on each <span class="font-weight-medium">frame</span> message. For Meta MHR mesh motion (SAM 3D Body / Momentum Human Rig), use <span class="font-weight-medium">mhrSubjects</span> and <span class="font-weight-medium">mhrStreams</span> with the same vertex + faces layout. Add a scene-fixed reach target with <span class="font-weight-medium">target</span>: <span class="font-weight-medium">{ objectType, size, position, rotation }</span> on init, frame, or a standalone target message; run <span class="font-weight-medium">python live_stream_from_mhr.py --demo</span> to test.
        </p>
        <div class="d-flex flex-column">
          <v-btn
            color="blue darken-2"
            dark
            class="mb-3"
            @click="$emit('open-code-link')"
          >
            <v-icon left>mdi-code-tags</v-icon>
            View Sample Code on GitHub
          </v-btn>
          <v-btn
            color="grey darken-2"
            dark
            @click="$emit('input', false)"
          >
            Close
          </v-btn>
        </div>
      </v-card-text>
    </v-card>
  </v-dialog>
</template>

<script>
export default {
  name: 'LiveStreamInfoDialog',
  props: {
    value: {
      type: Boolean,
      default: false,
    },
  },
}
</script>
