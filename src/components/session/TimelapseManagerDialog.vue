<template>
  <v-dialog :value="value" @input="$emit('input', $event)" max-width="500">
    <v-card>
      <v-card-title>Manage Timelapse Models</v-card-title>
      <v-card-text>
        <div v-for="(group, animIndex) in timelapseGroups" :key="animIndex" class="mb-4">
          <div class="d-flex align-center justify-space-between mb-2">
            <div class="subtitle-1">{{ animations[animIndex]?.trialName || `Subject ${animIndex + 1}` }}</div>
            <v-btn small text color="error" @click="$emit('delete-group', animIndex)">
              Delete All
            </v-btn>
          </div>
          <v-list dense>
            <v-list-item v-for="frame in group" :key="frame" class="mb-1">
              <v-list-item-content>
                <v-list-item-title>
                  Frame {{ frame }}
                  <span class="text-caption grey--text ml-2">
                    (Mesh ID: {{ getMeshIdForFrame(animIndex, frame) }})
                  </span>
                </v-list-item-title>
              </v-list-item-content>
              <v-list-item-action>
                <v-btn small icon color="error" @click="$emit('delete-frame', animIndex, frame)">
                  <v-icon small>mdi-delete</v-icon>
                </v-btn>
              </v-list-item-action>
            </v-list-item>
          </v-list>
        </div>
        <div v-if="Object.keys(timelapseGroups).length === 0" class="text-center grey--text">
          No timelapse models created yet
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
  name: 'TimelapseManagerDialog',
  props: {
    value: { type: Boolean, default: false },
    timelapseGroups: { type: Object, default: () => ({}) },
    animations: { type: Array, default: () => [] },
    getMeshIdForFrame: { type: Function, required: true },
  },
}
</script>
